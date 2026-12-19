/** Cola de conversión: dos archivos a la vez y escritura segura (research.md §6). */
import { win32 } from 'node:path';
import type {
  Batch,
  ConversionErrorCode,
  ConversionSettings,
  ConversionTask,
  MediaFile,
} from '../../../../shared/ipc-contract';
import { classifyFfmpegError, classifyFsError } from './errors';
import { buildFfmpegArgs } from './ffmpeg-args';
import {
  canCopy,
  planTargets,
  resolveTarget,
  selectTrack,
  type PlannedTarget,
} from './plan';
import type { ConvertProcess, ConverterPort, FileSystemPort } from './ports';
import { outputExtension } from './profiles';

const PARALLEL_CONVERSIONS = 2;
const TEMPORARY_SUFFIX = '.audiobatch-part';

export interface QueueOptions {
  files: readonly MediaFile[];
  sourceRoot: string;
  destination: string;
  settings: ConversionSettings;
  fs: FileSystemPort;
  converter: ConverterPort;
  /** Identificador único, sin puntos, para nombrar los temporales. */
  createId: () => string;
  onChange: () => void;
}

interface Job {
  task: ConversionTask;
  file: MediaFile;
  target: PlannedTarget;
}

export class BatchQueue {
  private readonly jobs: Job[];
  private readonly reserved: Set<string>;
  private readonly sources = new Set<string>();
  private readonly processes = new Set<ConvertProcess>();
  private status: Batch['status'] = 'running';
  private stopped = false;
  private running: Promise<void> = Promise.resolve();

  constructor(private readonly options: QueueOptions) {
    const { files, destination, settings } = options;
    const byId = new Map(files.map((file) => [file.id, file]));
    const targets = planTargets(files, {
      destination,
      keepStructure: settings.keepStructure,
      extension: outputExtension(settings.format),
    });
    this.reserved = new Set(targets.map((t) => t.targetPath.toLowerCase()));
    this.jobs = targets.map((target, index) => ({
      target,
      file: byId.get(target.fileId) as MediaFile,
      task: {
        id: `t${index + 1}`,
        fileId: target.fileId,
        targetPath: target.targetPath,
        status: 'queued',
        progress: 0,
        processedSec: 0,
        outputBytes: null,
        errorCode: null,
      },
    }));
  }

  /** Convierte todo el lote; se resuelve al terminar o al detenerlo. */
  run(): Promise<void> {
    this.running = this.process();
    return this.running;
  }

  /** Mata las conversiones en curso y borra sus temporales. */
  async stop(): Promise<void> {
    this.stopped = true;
    this.processes.forEach((child) => child.kill());
    await this.running;
  }

  /** Copia del estado del lote. */
  snapshot(): Batch {
    let processedSec = 0;
    let totalSec = 0;
    for (const { task, file } of this.jobs) {
      const duration = file.durationSec ?? 0;
      totalSec += duration;
      const pending = task.status === 'queued' || task.status === 'converting';
      processedSec += pending ? task.processedSec : duration;
    }
    return {
      status: this.status,
      settings: { ...this.options.settings },
      tasks: this.jobs.map(({ task }) => ({ ...task })),
      processedSec,
      totalSec,
      speed: null,
      etaSec: null,
      activeElapsedSec: 0,
    };
  }

  private async process(): Promise<void> {
    for (const { file } of this.jobs) {
      const stat = await this.options.fs.stat(this.sourcePath(file));
      if (stat) this.sources.add(stat.identity);
    }
    let next = 0;
    const worker = async () => {
      while (!this.stopped && next < this.jobs.length) {
        const job = this.jobs[next++];
        await this.convert(job).catch((error: unknown) =>
          this.fail(job, classifyFsError(error)),
        );
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_CONVERSIONS }, worker));
    if (!this.stopped) {
      this.status = 'finished';
      this.options.onChange();
    }
  }

  private sourcePath(file: MediaFile): string {
    return win32.join(this.options.sourceRoot, file.relativePath);
  }

  private update(job: Job, changes: Partial<ConversionTask>): void {
    Object.assign(job.task, changes);
    this.options.onChange();
  }

  private fail(job: Job, errorCode: ConversionErrorCode): void {
    this.update(job, { status: 'error', errorCode });
  }

  /** Lo que impide convertir un archivo, antes de lanzar FFmpeg. */
  private async sourceProblem(
    file: MediaFile,
  ): Promise<ConversionErrorCode | null> {
    if (file.probeError) return file.probeError;
    if (!file.audio.length) return 'NO_AUDIO';
    if (this.options.settings.format === 'copy' && !canCopy(file)) {
      return 'COPY_INCOMPATIBLE';
    }
    const path = this.sourcePath(file);
    const stat = await this.options.fs.stat(path);
    if (!stat || stat.sizeBytes !== file.sizeBytes) return 'SOURCE_MISSING';
    return (await this.options.fs.canRead(path)) ? null : 'ACCESS_DENIED';
  }

  private async convert(job: Job): Promise<void> {
    const { fs, settings } = this.options;
    const problem = await this.sourceProblem(job.file);
    if (problem) return this.fail(job, problem);

    const decision = await resolveTarget(fs, {
      targetPath: job.target.targetPath,
      stem: job.target.stem,
      policy: settings.onExisting,
      sources: this.sources,
      reserved: this.reserved,
    });
    if (decision.action === 'skip') {
      return this.update(job, { status: 'skipped' });
    }
    if (decision.action === 'source') return this.fail(job, 'TARGET_IS_SOURCE');

    const { targetPath } = decision;
    await fs.makeDirectory(win32.dirname(targetPath));
    await this.removeLeftovers(targetPath);
    if (this.stopped) return;

    const temporary = `${targetPath}.${this.options.createId()}${TEMPORARY_SUFFIX}`;
    this.update(job, { status: 'converting', targetPath });
    try {
      await this.runFfmpeg(job, temporary);
    } finally {
      // Tras renombrar ya no existe; en cualquier otro caso es un resto.
      await fs.remove(temporary).catch(() => {});
    }
  }

  private async runFfmpeg(job: Job, temporary: string): Promise<void> {
    const { fs, converter, settings } = this.options;
    const input = this.sourcePath(job.file);
    const duration = job.file.durationSec ?? 0;
    const track = selectTrack(job.file.audio);
    if (!track) return this.fail(job, 'NO_AUDIO');

    const child = converter.start(
      buildFfmpegArgs({
        input,
        output: temporary,
        streamIndex: track.index,
        settings,
      }),
      ({ processedSec }) => {
        const done = duration ? Math.min(processedSec, duration) : processedSec;
        this.update(job, {
          processedSec: done,
          // El 100 % se reserva para cuando el archivo ya tiene su nombre.
          progress: duration ? Math.min(done / duration, 0.99) : 0,
        });
      },
    );
    this.processes.add(child);
    const exit = await child.done;
    this.processes.delete(child);
    if (this.stopped) return;

    if (exit.code !== 0) {
      let code = classifyFfmpegError(exit.errorTail);
      // "No existe" puede referirse al origen o a la carpeta de salida.
      if (code === 'SOURCE_MISSING' && (await fs.stat(input))) {
        code = 'DESTINATION_UNAVAILABLE';
      }
      return this.fail(job, code);
    }
    await this.publish(job, temporary);
  }

  /** Da al temporal su nombre definitivo. */
  private async publish(job: Job, temporary: string): Promise<void> {
    const { fs, settings } = this.options;
    // El destino puede haber aparecido mientras se convertía.
    const decision = await resolveTarget(fs, {
      targetPath: job.task.targetPath,
      stem: job.target.stem,
      policy: settings.onExisting,
      sources: this.sources,
      reserved: this.reserved,
    });
    if (decision.action === 'skip') {
      return this.update(job, { status: 'skipped', progress: 0 });
    }
    if (decision.action === 'source') return this.fail(job, 'TARGET_IS_SOURCE');

    await fs.rename(temporary, decision.targetPath);
    const stat = await fs.stat(decision.targetPath);
    this.update(job, {
      status: 'done',
      targetPath: decision.targetPath,
      progress: 1,
      processedSec: job.file.durationSec ?? job.task.processedSec,
      outputBytes: stat?.sizeBytes ?? null,
    });
  }

  /** Borra temporales que dejara un cierre brusco para este mismo destino. */
  private async removeLeftovers(targetPath: string): Promise<void> {
    const directory = win32.dirname(targetPath);
    const prefix = `${win32.basename(targetPath).toLowerCase()}.`;
    for (const name of await this.options.fs.listNames(directory)) {
      const lower = name.toLowerCase();
      if (!lower.startsWith(prefix) || !lower.endsWith(TEMPORARY_SUFFIX)) {
        continue;
      }
      const id = lower.slice(prefix.length, -TEMPORARY_SUFFIX.length);
      if (/^[0-9a-z-]+$/.test(id)) {
        await this.options.fs.remove(win32.join(directory, name));
      }
    }
  }
}
