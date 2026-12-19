/** Estado de la aplicación y órdenes que lo cambian. */
import { win32 } from 'node:path';
import type {
  AppState,
  CommandError,
  CommandResult,
  ConversionSettings,
  LogEntry,
  MediaFile,
  RetryTarget,
  SaveReportResult,
  SourceKind,
  SourceSelection,
} from '../../../../shared/ipc-contract';
import { ProbeError } from './errors';
import { estimate } from './estimate';
import { mediaKind } from './media-types';
import { validateDestination } from './paths';
import { compareRelativePaths } from './plan';
import type {
  ClockPort,
  ConverterPort,
  FileSystemPort,
  ProberPort,
  WalkedFile,
} from './ports';
import { DEFAULT_SETTINGS, normalizeSettings } from './profiles';
import { BatchQueue } from './queue';
import { buildReportCsv, reportFileName } from './report-csv';

const NOTIFY_INTERVAL_MS = 500;
const PARALLEL_PROBES = 4;

export interface SessionDependencies {
  fs: FileSystemPort;
  prober: ProberPort;
  converter: ConverterPort;
  clock: ClockPort;
  /** Identificador único, sin puntos. */
  createId: () => string;
}

type Listener = (state: AppState) => void;

const OK: CommandResult = { ok: true };
const failure = (error: CommandError): CommandResult => ({ ok: false, error });
const saveFailure = (error: CommandError): SaveReportResult => ({
  ok: false,
  error,
});

export class Session {
  private state: AppState = {
    phase: 'preparing',
    source: null,
    destination: null,
    settings: { ...DEFAULT_SETTINGS },
    estimate: null,
    batch: null,
  };
  private readonly listeners = new Set<Listener>();
  private lastNotice = Number.NEGATIVE_INFINITY;
  private cancelNotice: (() => void) | null = null;
  private scan: AbortController | null = null;
  private queue: BatchQueue | null = null;
  private batchDone: Promise<void> = Promise.resolve();
  private starting = false;
  private log: LogEntry[] = [];

  constructor(private readonly dependencies: SessionDependencies) {}

  /** Estado actual. */
  getState(): AppState {
    return this.state;
  }

  /** Recibe el estado tras cada cambio. Devuelve la función para darse de baja. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Elige el origen y lo analiza. Se resuelve al terminar el análisis. */
  async selectSource(kind: SourceKind, path: string): Promise<CommandResult> {
    if (this.state.phase !== 'preparing') return failure('WRONG_PHASE');
    this.scan?.abort();
    const scan = new AbortController();
    this.scan = scan;
    const rootPath = kind === 'folder' ? path : win32.dirname(path);
    this.setSource({
      kind,
      path,
      rootPath,
      scanning: { found: 0 },
      files: [],
      totalBytes: 0,
      totalDurationSec: 0,
    });
    try {
      await this.revalidateDestination();
      await this.analyze(scan.signal);
      return OK;
    } catch {
      if (scan.signal.aborted) return OK;
      this.setSource(null);
      return failure('IO_ERROR');
    } finally {
      if (this.scan === scan) this.scan = null;
    }
  }

  /** Elige la carpeta de salida y la valida. */
  async selectDestination(path: string): Promise<CommandResult> {
    if (this.state.phase !== 'preparing') return failure('WRONG_PHASE');
    await this.checkDestination(path);
    return OK;
  }

  /** Cambia algunos ajustes. */
  async updateSettings(
    changes: Partial<ConversionSettings>,
  ): Promise<CommandResult> {
    if (this.state.phase !== 'preparing') return failure('WRONG_PHASE');
    const previous = this.state.settings;
    const settings = normalizeSettings({ ...previous, ...changes });
    this.setState({ settings });
    const { source } = this.state;
    if (
      source?.kind === 'folder' &&
      settings.includeSubfolders !== previous.includeSubfolders
    ) {
      return this.selectSource('folder', source.path);
    }
    return OK;
  }

  /** Revalida el destino y empieza el lote. */
  async start(): Promise<CommandResult> {
    if (this.state.phase !== 'preparing') return failure('WRONG_PHASE');
    if (this.starting) return failure('NOT_READY');
    this.starting = true;
    try {
      await this.revalidateDestination();
      const { source, destination, settings } = this.state;
      if (
        !source ||
        source.scanning ||
        !source.files.length ||
        destination?.status !== 'ok'
      ) {
        return failure('NOT_READY');
      }
      const { fs, converter, createId } = this.dependencies;
      const queue = new BatchQueue({
        files: source.files,
        sourceRoot: source.rootPath,
        destination: destination.path,
        settings: { ...settings },
        fs,
        converter,
        createId,
        clock: this.dependencies.clock,
        onChange: () => this.onQueueChange(queue),
        onLog: (entry) => this.addLog(entry.message, entry),
      });
      this.queue = queue;
      this.log = [];
      this.addLog(`Empieza la conversión de ${source.files.length} archivos`);
      this.setState({ phase: 'converting', batch: queue.snapshot() });
      this.batchDone = queue.run();
      return OK;
    } finally {
      this.starting = false;
    }
  }

  /** Suspende el lote en marcha. */
  async pause(): Promise<CommandResult> {
    if (!this.queue || this.state.phase !== 'converting') {
      return failure('WRONG_PHASE');
    }
    if (this.state.batch?.status === 'running') {
      this.queue.pause();
      this.addLog('En pausa');
    }
    return OK;
  }

  /** Reanuda un lote en pausa. */
  async resume(): Promise<CommandResult> {
    if (!this.queue || this.state.phase !== 'converting') {
      return failure('WRONG_PHASE');
    }
    if (this.state.batch?.status === 'paused') {
      this.addLog('Se reanuda');
      this.queue.resume();
    }
    return OK;
  }

  /**
   * Detiene el lote, descarta lo que está a medias y vuelve a preparar con el mismo
   * origen, destino y ajustes. La confirmación la pide quien llama.
   */
  async cancel(): Promise<CommandResult> {
    const queue = this.queue;
    if (!queue || this.state.phase !== 'converting') {
      return failure('WRONG_PHASE');
    }
    await queue.stop();
    // Otra orden de cancelar puede haber llegado antes.
    if (this.queue !== queue) return OK;
    this.queue = null;
    this.log = [];
    this.setState({ phase: 'preparing', batch: null });
    await this.revalidateDestination();
    return OK;
  }

  /** Vuelve a poner en cola una tarea con error, o todas con `'all-failed'`. */
  async retry(target: RetryTarget): Promise<CommandResult> {
    const queue = this.queue;
    if (!queue || this.state.phase === 'preparing') {
      return failure('WRONG_PHASE');
    }
    await this.revalidateDestination();
    if (this.queue !== queue) return failure('WRONG_PHASE');
    if (this.state.destination?.status !== 'ok') return failure('NOT_READY');
    if (!queue.retry(target)) return failure('INVALID_ARGUMENT');
    if (queue.isFinished) this.batchDone = queue.run();
    return OK;
  }

  /** Registro detallado del lote actual. */
  getLog(): LogEntry[] {
    return [...this.log];
  }

  /** "Nueva conversión": conserva destino y ajustes, sin origen. */
  async reset(): Promise<CommandResult> {
    if (this.state.phase !== 'summary') return failure('WRONG_PHASE');
    this.queue = null;
    this.log = [];
    this.setState({ phase: 'preparing', source: null, batch: null });
    await this.revalidateDestination();
    return OK;
  }

  /** Carpeta de salida del lote; solo en el resumen, si no `null`. */
  outputFolder(): string | null {
    if (this.state.phase !== 'summary') return null;
    return this.state.destination?.path ?? null;
  }

  /** Nombre sugerido para el informe, con la hora del reloj. */
  reportName(): string {
    return reportFileName(this.dependencies.clock.now());
  }

  /**
   * Guarda el informe CSV del lote en `path`, añadiendo `.csv` si falta. Nunca escribe
   * sobre un archivo de origen, aunque se llegue a él por otra ruta.
   */
  async saveReport(path: string): Promise<SaveReportResult> {
    const { source, batch } = this.state;
    if (this.state.phase !== 'summary' || !source || !batch) {
      return saveFailure('WRONG_PHASE');
    }
    const target = /\.csv$/i.test(path) ? path : `${path}.csv`;
    try {
      if (await this.isSourceFile(target, source)) {
        return saveFailure('IO_ERROR');
      }
      const csv = buildReportCsv(source.files, batch.tasks, source.rootPath);
      await this.dependencies.fs.writeText(target, csv);
      return { ok: true, saved: true };
    } catch {
      return saveFailure('IO_ERROR');
    }
  }

  /** Se resuelve cuando no queda ningún lote en marcha. */
  whenIdle(): Promise<void> {
    return this.batchDone;
  }

  /** Detiene todo sin dejar archivos a medias; para cerrar la aplicación. */
  async shutdown(): Promise<void> {
    this.scan?.abort();
    await this.queue?.stop();
    this.cancelNotice?.();
    this.cancelNotice = null;
  }

  private onQueueChange(queue: BatchQueue): void {
    if (this.queue !== queue) return;
    const batch = queue.snapshot();
    if (batch.status === 'finished' && this.state.phase === 'converting') {
      this.addLog('Conversión terminada');
    }
    this.setState({
      batch,
      phase: batch.status === 'finished' ? 'summary' : 'converting',
    });
  }

  private addLog(
    message: string,
    { taskId = null, level = 'info' }: Partial<LogEntry> = {},
  ): void {
    const time = this.dependencies.clock.now();
    this.log.push({ time, taskId, level, message });
  }

  private async analyze(signal: AbortSignal): Promise<void> {
    const source = this.state.source as SourceSelection;
    const found = await this.findFiles(source, signal);
    if (signal.aborted) return;

    const files: MediaFile[] = [];
    let next = 0;
    const worker = async () => {
      while (!signal.aborted && next < found.length) {
        const index = next++;
        const file = await this.probe(source.rootPath, found[index], signal);
        if (signal.aborted) return;
        files.push({ ...file, id: `f${index + 1}` });
        this.setSource({ ...source, scanning: { found: files.length } });
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_PROBES }, worker));
    if (signal.aborted) return;

    files.sort((a, b) => compareRelativePaths(a.relativePath, b.relativePath));
    this.setSource({
      ...source,
      scanning: null,
      files,
      totalBytes: files.reduce((sum, file) => sum + file.sizeBytes, 0),
      totalDurationSec: files.reduce(
        (sum, file) => sum + (file.durationSec ?? 0),
        0,
      ),
    });
  }

  private async findFiles(
    source: SourceSelection,
    signal: AbortSignal,
  ): Promise<WalkedFile[]> {
    const { fs } = this.dependencies;
    if (source.kind === 'file') {
      const stat = await fs.stat(source.path);
      if (!stat) throw new Error('El archivo ya no existe');
      const name = win32.basename(source.path);
      return mediaKind(name)
        ? [{ relativePath: name, sizeBytes: stat.sizeBytes }]
        : [];
    }
    const all = await fs.walk(source.path, {
      recursive: this.state.settings.includeSubfolders,
      signal,
    });
    return all
      .filter((file) => mediaKind(file.relativePath))
      .sort((a, b) => compareRelativePaths(a.relativePath, b.relativePath));
  }

  private async probe(
    rootPath: string,
    found: WalkedFile,
    signal: AbortSignal,
  ): Promise<Omit<MediaFile, 'id'>> {
    const { relativePath, sizeBytes } = found;
    const name = win32.basename(relativePath);
    const file = {
      relativePath,
      name,
      sizeBytes,
      kind: mediaKind(name) ?? 'audio',
    };
    try {
      const result = await this.dependencies.prober.probe(
        win32.join(rootPath, relativePath),
        signal,
      );
      return { ...file, ...result, probeError: null };
    } catch (error) {
      return {
        ...file,
        durationSec: null,
        audio: [],
        probeError: error instanceof ProbeError ? error.code : 'UNREADABLE',
      };
    }
  }

  /** Si la ruta es, por identidad en disco, uno de los archivos de origen. */
  private async isSourceFile(
    path: string,
    source: SourceSelection,
  ): Promise<boolean> {
    const { fs } = this.dependencies;
    const target = await fs.stat(path);
    if (!target) return false;
    for (const file of source.files) {
      const original = await fs.stat(
        win32.join(source.rootPath, file.relativePath),
      );
      if (original?.identity === target.identity) return true;
    }
    return false;
  }

  private async revalidateDestination(): Promise<void> {
    const path = this.state.destination?.path;
    if (path) await this.checkDestination(path);
  }

  private async checkDestination(path: string): Promise<void> {
    const { fs } = this.dependencies;
    // Si el origen cambia mientras se valida, se vuelve a validar.
    let source: SourceSelection | null;
    let status;
    do {
      source = this.state.source;
      status = await validateDestination(fs, path, source);
    } while (source?.path !== this.state.source?.path);
    const freeBytes =
      status === 'missing' ? 0 : await fs.freeSpace(path).catch(() => 0);
    this.setState({
      destination: { path, driveLabel: fs.driveLabel(path), freeBytes, status },
    });
  }

  private setSource(source: SourceSelection | null): void {
    this.setState({ source });
  }

  private setState(changes: Partial<AppState>): void {
    // Un cambio de pantalla o una pausa se notan al momento.
    const urgent =
      (changes.phase !== undefined && changes.phase !== this.state.phase) ||
      (!!changes.batch && changes.batch.status !== this.state.batch?.status);
    this.state = { ...this.state, ...changes };
    if (
      'source' in changes ||
      'destination' in changes ||
      'settings' in changes
    ) {
      this.state = { ...this.state, estimate: this.estimateOf(this.state) };
    }
    const busy =
      this.state.phase === 'converting' || !!this.state.source?.scanning;
    if (urgent || !busy) this.notify();
    else this.notifyLater();
  }

  /** Estimación del estado; `null` sin origen o mientras analiza. */
  private estimateOf(state: AppState): AppState['estimate'] {
    const { source, destination, settings } = state;
    if (!source || source.scanning) return null;
    return estimate({
      files: source.files,
      settings,
      freeBytes: destination?.status === 'ok' ? destination.freeBytes : null,
    });
  }

  private notify(): void {
    this.cancelNotice?.();
    this.cancelNotice = null;
    this.lastNotice = this.dependencies.clock.now();
    this.listeners.forEach((listener) => listener(this.state));
  }

  /** Agrupa los avisos para no enviar más de uno cada 500 ms. */
  private notifyLater(): void {
    const { clock } = this.dependencies;
    const wait = this.lastNotice + NOTIFY_INTERVAL_MS - clock.now();
    if (wait <= 0) this.notify();
    else this.cancelNotice ??= clock.schedule(() => this.notify(), wait);
  }
}
