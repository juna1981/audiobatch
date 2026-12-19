/**
 * Contrato entre main, preload y renderer (specs/001-batch-audio-conversion/contracts/ipc.md).
 * Solo tipos y constantes: sin dependencias.
 */

export const IPC_CHANNELS = {
  getState: 'audiobatch:getState',
  chooseSourceFolder: 'audiobatch:chooseSourceFolder',
  chooseSourceFile: 'audiobatch:chooseSourceFile',
  chooseDestination: 'audiobatch:chooseDestination',
  updateSettings: 'audiobatch:updateSettings',
  start: 'audiobatch:start',
  pause: 'audiobatch:pause',
  resume: 'audiobatch:resume',
  cancel: 'audiobatch:cancel',
  retry: 'audiobatch:retry',
  reset: 'audiobatch:reset',
  openOutputFolder: 'audiobatch:openOutputFolder',
  saveReport: 'audiobatch:saveReport',
  getLog: 'audiobatch:getLog',
  stateChanged: 'audiobatch:stateChanged',
} as const;

export type AppPhase = 'preparing' | 'converting' | 'summary';

export type OutputFormat = 'mp3' | 'm4a' | 'opus' | 'ogg' | 'flac' | 'wav' | 'copy';
export type BitrateKbps = 64 | 96 | 128 | 192 | 256 | 320;
export type BitrateMode = 'cbr' | 'vbr';
export type ChannelCount = 1 | 2;
export type SampleRateHz = 22050 | 44100 | 48000;
export type ExistingFilePolicy = 'skip' | 'overwrite' | 'rename';

export interface ConversionSettings {
  format: OutputFormat;
  bitrateKbps: BitrateKbps;
  mode: BitrateMode;
  channels: ChannelCount;
  sampleRateHz: SampleRateHz;
  normalize: boolean;
  includeSubfolders: boolean;
  keepStructure: boolean;
  onExisting: ExistingFilePolicy;
}

export type ConversionErrorCode =
  | 'NO_AUDIO'
  | 'UNREADABLE'
  | 'ACCESS_DENIED'
  | 'SOURCE_MISSING'
  | 'COPY_INCOMPATIBLE'
  | 'TARGET_IS_SOURCE'
  | 'DISK_FULL'
  | 'DESTINATION_UNAVAILABLE'
  | 'UNKNOWN';

export interface AudioTrack {
  /** Índice del flujo dentro del archivo, para `-map 0:<index>`. */
  index: number;
  codec: string;
  bitrateKbps: number | null;
  isDefault: boolean;
}

export type MediaKind = 'video' | 'audio';

export interface MediaFile {
  id: string;
  relativePath: string;
  name: string;
  kind: MediaKind;
  sizeBytes: number;
  durationSec: number | null;
  audio: AudioTrack[];
  probeError: ConversionErrorCode | null;
}

export type SourceKind = 'folder' | 'file';

export interface SourceSelection {
  kind: SourceKind;
  /** Lo que eligió la persona. */
  path: string;
  /** La carpeta elegida, o la que contiene el archivo elegido. */
  rootPath: string;
  /** Presente mientras se analiza; `found` cuenta los archivos ya analizados. */
  scanning: { found: number } | null;
  files: MediaFile[];
  totalBytes: number;
  totalDurationSec: number;
}

export type DestinationStatus =
  'ok' | 'same-as-source' | 'inside-source' | 'missing' | 'not-writable';

export interface DestinationSelection {
  path: string;
  driveLabel: string;
  freeBytes: number;
  status: DestinationStatus;
}

export interface Estimate {
  outputBytes: number;
  /** Negativo si el resultado ocupa más que el original. */
  savedBytes: number;
  seconds: number;
  fitsInDestination: boolean;
}

export type BatchStatus = 'running' | 'paused' | 'finished';
export type TaskStatus = 'queued' | 'converting' | 'done' | 'skipped' | 'error';

export interface ConversionTask {
  id: string;
  fileId: string;
  targetPath: string;
  status: TaskStatus;
  /** De 0 a 1. */
  progress: number;
  processedSec: number;
  outputBytes: number | null;
  errorCode: ConversionErrorCode | null;
}

export interface Batch {
  status: BatchStatus;
  /** Copia de los ajustes al empezar. */
  settings: ConversionSettings;
  tasks: ConversionTask[];
  processedSec: number;
  totalSec: number;
  speed: number | null;
  etaSec: number | null;
  /** Segundos de conversión, sin contar las pausas. */
  activeElapsedSec: number;
}

export interface AppState {
  phase: AppPhase;
  source: SourceSelection | null;
  destination: DestinationSelection | null;
  settings: ConversionSettings;
  estimate: Estimate | null;
  batch: Batch | null;
}

export interface LogEntry {
  /** Milisegundos desde la época. */
  time: number;
  taskId: string | null;
  level: 'info' | 'error';
  message: string;
}

export type CommandError =
  'WRONG_PHASE' | 'INVALID_ARGUMENT' | 'NOT_READY' | 'IO_ERROR';

export type CommandResult = { ok: true } | { ok: false; error: CommandError };

export type SaveReportResult =
  { ok: true; saved: boolean } | { ok: false; error: CommandError };

/** Id de una tarea, o `'all-failed'`. */
export type RetryTarget = string;

/** API que el preload expone como `window.audioBatch`. */
export interface AudioBatchApi {
  getState(): Promise<AppState>;
  chooseSourceFolder(): Promise<CommandResult>;
  chooseSourceFile(): Promise<CommandResult>;
  chooseDestination(): Promise<CommandResult>;
  updateSettings(changes: Partial<ConversionSettings>): Promise<CommandResult>;
  start(): Promise<CommandResult>;
  pause(): Promise<CommandResult>;
  resume(): Promise<CommandResult>;
  cancel(): Promise<CommandResult>;
  retry(target: RetryTarget): Promise<CommandResult>;
  reset(): Promise<CommandResult>;
  openOutputFolder(): Promise<CommandResult>;
  saveReport(): Promise<SaveReportResult>;
  getLog(): Promise<LogEntry[]>;
  /** Devuelve la función para darse de baja. */
  onStateChanged(callback: (state: AppState) => void): () => void;
}
