/** Cola de conversión: dos archivos a la vez y escritura segura (research.md §6). */
import { win32 } from 'node:path';
import { ERROR_MESSAGES } from '../../../../shared/error-messages';
import type {
  Batch,
  ConversionErrorCode,
  ConversionSettings,
  ConversionTask,
  LogEntry,
  MediaFile,
  RetryTarget,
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
import type {
  ClockPort,
  ConvertProcess,
  ConverterPort,
  FileSystemPort,
} from './ports';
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
  clock: ClockPort;
  onChange: () => void;
  onLog: (entry: QueueLogEntry) => void;
}

/** Entrada del registro sin la hora, que pone la sesión. */
export type QueueLogEntry = Omit<LogEntry, 'time'>;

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
  /** Tareas que ya ha tomado un hueco de conversión. */
  private readonly active = new Map<Job, Promise<void>>();
  /** Conversiones que esperan a que se reanude el lote para arrancar. */
  private waiting: (() => void)[] = [];
  private status: Batch['status'] = 'running';
  private stopped = false;
  private prepared = false;
  private running: Promise<void> = Promise.resolve();
  private settle: () => void = () => {};
  /** Milisegundos de tramos ya cerrados y comienzo del tramo en marcha. */
  private elapsedMs = 0;
  private since: number | null = null;
  /** Segundos de audio que ha procesado FFmpeg, para medir la velocidad. */
  private convertedSec = 0;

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

  /** Si el lote ha terminado: para seguir tras un reintento hay que llamar a `run`. */
  get isFinished(): boolean {
    return this.status === 'finished';
  }

  /** Convierte lo que haya en cola; se resuelve al terminar o al detenerlo. */
  run(): Promise<void> {
    this.status = 'running';
    this.since = this.options.clock.now();
    this.running = new Promise((resolve) => {
      this.settle = resolve;
    });
    this.prepared = false;
    void this.collectSources().then(() => {
      this.prepared = true;
      this.fill();
    });
    this.options.onChange();
    return this.running;
  }

  /** Suspende lo que está en curso y no arranca archivos nuevos. */
  pause(): void {
    if (this.stopped || this.status !== 'running') return;
    this.status = 'paused';
    this.stopTiming();
    this.processes.forEach((child) => child.suspend());
    this.options.onChange();
  }

  /** Continúa donde se pausó. */
  resume(): void {
    if (this.stopped || this.status !== 'paused') return;
    this.status = 'running';
    this.since = this.options.clock.now();
    this.processes.forEach((child) => child.resume());
    this.release();
    this.options.onChange();
    this.fill();
  }

  /**
   * Devuelve a la cola una tarea con error, o todas con `'all-failed'`.
   * Devuelve si había alguna.
   */
  retry(target: RetryTarget): boolean {
    if (this.stopped) return false;
    const failed = this.jobs.filter(
      ({ task }) =>
        task.status === 'error' &&
        (target === 'all-failed' || task.id === target),
    );
    for (const job of failed) {
      const planned = job.target.targetPath;
      // Se libera el número que se hubiera reservado al renombrar.
      if (job.task.targetPath !== planned) {
        this.reserved.delete(job.task.targetPath.toLowerCase());
      }
      Object.assign(job.task, {
        targetPath: planned,
        status: 'queued',
        progress: 0,
        processedSec: 0,
        outputBytes: null,
        errorCode: null,
      } satisfies Partial<ConversionTask>);
      this.log(job, 'info', 'Se reintenta');
    }
    if (failed.length) {
      this.options.onChange();
      this.fill();
    }
    return failed.length > 0;
  }

  /** Mata las conversiones en curso y borra sus temporales. */
  async stop(): Promise<void> {
    this.stopped = true;
    this.stopTiming();
    this.processes.forEach((child) => child.kill());
    this.release();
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
    const current =
      this.since === null ? 0 : this.options.clock.now() - this.since;
    const activeElapsedSec = (this.elapsedMs + current) / 1000;
    const speed =
      activeElapsedSec > 0 && this.convertedSec > 0
        ? this.convertedSec / activeElapsedSec
        : null;
    const remaining = totalSec - processedSec;
    return {
      status: this.status,
      settings: { ...this.options.settings },
      tasks: this.jobs.map(({ task }) => ({ ...task })),
      processedSec,
      totalSec,
      speed,
      etaSec: speed && this.status !== 'finished' ? remaining / speed : null,
      activeElapsedSec,
    };
  }

  /** Identidades de los originales, que nunca se sobrescriben. */
  private async collectSources(): Promise<void> {
    for (const { file } of this.jobs) {
      const stat = await this.options.fs
        .stat(this.sourcePath(file))
        .catch(() => null);
      if (stat) this.sources.add(stat.identity);
    }
  }

  /** Ocupa los huecos libres y cierra el lote cuando no queda nada. */
  private fill(): void {
    if (!this.prepared) return;
    while (
      !this.stopped &&
      this.status === 'running' &&
      this.active.size < PARALLEL_CONVERSIONS
    ) {
      const job = this.nextJob();
      if (!job) break;
      const work = this.convert(job)
        .catch((error: unknown) => this.fail(job, classifyFsError(error)))
        .finally(() => {
          this.active.delete(job);
          this.fill();
        });
      this.active.set(job, work);
    }
    if (this.active.size) return;
    if (!this.stopped) {
      if (this.status === 'finished' || this.nextJob()) return;
      this.status = 'finished';
      this.stopTiming();
      this.options.onChange();
    }
    this.settle();
  }

  private nextJob(): Job | undefined {
    return this.jobs.find(
      (job) => job.task.status === 'queued' && !this.active.has(job),
    );
  }

  private stopTiming(): void {
    if (this.since === null) return;
    this.elapsedMs += this.options.clock.now() - this.since;
    this.since = null;
  }

  private release(): void {
    this.waiting.splice(0).forEach((resolve) => resolve());
  }

  /** Espera mientras el lote está en pausa. */
  private async whileResumable(): Promise<void> {
    while (this.status === 'paused' && !this.stopped) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
  }

  private log(job: Job, level: LogEntry['level'], message: string): void {
    this.options.onLog({
      taskId: job.task.id,
      level,
      message: `${message} «${job.file.relativePath}»`,
    });
  }

  private sourcePath(file: MediaFile): string {
    return win32.join(this.options.sourceRoot, file.relativePath);
  }

  private update(job: Job, changes: Partial<ConversionTask>): void {
    Object.assign(job.task, changes);
    this.options.onChange();
  }

  private fail(job: Job, errorCode: ConversionErrorCode, detail = ''): void {
    this.update(job, { status: 'error', errorCode });
    const tail = detail.trim();
    this.options.onLog({
      taskId: job.task.id,
      level: 'error',
      message: `Error en «${job.file.relativePath}»: ${ERROR_MESSAGES[errorCode]}${tail ? `\n${tail}` : ''}`,
    });
  }

  private skip(job: Job): void {
    this.update(job, { status: 'skipped', progress: 0 });
    this.log(job, 'info', 'Saltado');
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
    // Puede haber vuelto a aparecer desde que empezó el lote.
    this.sources.add(stat.identity);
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
    if (decision.action === 'skip') return this.skip(job);
    if (decision.action === 'source') return this.fail(job, 'TARGET_IS_SOURCE');

    const { targetPath } = decision;
    await fs.makeDirectory(win32.dirname(targetPath));
    await this.removeLeftovers(targetPath);
    await this.whileResumable();
    if (this.stopped) return;

    const temporary = `${targetPath}.${this.options.createId()}${TEMPORARY_SUFFIX}`;
    this.update(job, { status: 'converting', targetPath });
    this.log(job, 'info', 'Convirtiendo');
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
        this.convertedSec += Math.max(0, done - job.task.processedSec);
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
      return this.fail(job, code, exit.errorTail);
    }
    this.convertedSec += Math.max(0, duration - job.task.processedSec);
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
    if (decision.action === 'skip') return this.skip(job);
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
    this.log(job, 'info', 'Terminado');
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
