import type {
  AppState,
  AudioBatchApi,
  CommandResult,
  ConversionSettings,
  LogEntry,
  SaveReportResult,
} from '../../../../shared/ipc-contract';
import { EMPTY_STATE } from '../app-store';

/** Doble de `window.audioBatch`: anota las órdenes y deja publicar estados. */
export class FakeDesktopApi implements AudioBatchApi {
  readonly calls: [string, ...unknown[]][] = [];
  private state: AppState = EMPTY_STATE;
  private readonly listeners = new Set<(state: AppState) => void>();
  /** Lo que devolverá `getLog`. */
  log: LogEntry[] = [];
  /** Lo que devolverán las órdenes. */
  result: CommandResult = { ok: true };
  /** Lo que devolverá `saveReport`. */
  saveResult: SaveReportResult = { ok: true, saved: false };

  /** Cambia el estado y avisa, como haría main. */
  publish(changes: Partial<AppState>): void {
    this.state = { ...this.state, ...changes };
    this.listeners.forEach((listener) => listener(this.state));
  }

  getState(): Promise<AppState> {
    return Promise.resolve(this.state);
  }

  onStateChanged(callback: (state: AppState) => void): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  chooseSourceFolder = () => this.record('chooseSourceFolder');
  chooseSourceFile = () => this.record('chooseSourceFile');
  chooseDestination = () => this.record('chooseDestination');
  updateSettings = (changes: Partial<ConversionSettings>) => this.record('updateSettings', changes);
  start = () => this.record('start');
  pause = () => this.record('pause');
  resume = () => this.record('resume');
  cancel = () => this.record('cancel');
  retry = (target: string) => this.record('retry', target);
  reset = () => this.record('reset');
  openOutputFolder = () => this.record('openOutputFolder');

  saveReport = (): Promise<SaveReportResult> => {
    this.calls.push(['saveReport']);
    return Promise.resolve(this.saveResult);
  };

  getLog(): Promise<LogEntry[]> {
    return Promise.resolve(this.log);
  }

  private record(name: string, ...args: unknown[]): Promise<CommandResult> {
    this.calls.push([name, ...args]);
    return Promise.resolve(this.result);
  }
}
