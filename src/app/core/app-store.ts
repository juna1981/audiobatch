import { computed, DestroyRef, inject, Service, signal } from '@angular/core';
import type {
  AppState,
  CommandError,
  CommandResult,
  ConversionSettings,
} from '../../../shared/ipc-contract';
import { DESKTOP_API } from './desktop-api';

/** Lo que se muestra hasta que llega el primer estado de main. */
export const EMPTY_STATE: AppState = {
  phase: 'preparing',
  source: null,
  destination: null,
  settings: {
    format: 'mp3',
    bitrateKbps: 64,
    mode: 'cbr',
    channels: 1,
    sampleRateHz: 44100,
    normalize: false,
    includeSubfolders: true,
    keepStructure: true,
    onExisting: 'skip',
  },
  estimate: null,
  batch: null,
};

/** Copia en signals del estado que guarda el proceso principal. */
@Service()
export class AppStore {
  private readonly api = inject(DESKTOP_API);
  private readonly current = signal(EMPTY_STATE);
  private readonly error = signal<CommandError | null>(null);

  readonly phase = computed(() => this.current().phase);
  readonly source = computed(() => this.current().source);
  readonly destination = computed(() => this.current().destination);
  readonly settings = computed(() => this.current().settings);
  readonly batch = computed(() => this.current().batch);
  readonly estimate = computed(() => this.current().estimate);
  /** Fallo de la última orden, si lo hubo. */
  readonly lastError = this.error.asReadonly();

  constructor() {
    let received = false;
    const unsubscribe = this.api.onStateChanged((state) => {
      received = true;
      this.current.set(state);
    });
    // Un aviso que llegue antes es más reciente que la respuesta inicial.
    void this.api.getState().then((state) => {
      if (!received) this.current.set(state);
    });
    inject(DestroyRef).onDestroy(unsubscribe);
  }

  /** Abre el selector de carpeta de origen. */
  chooseSourceFolder(): Promise<void> {
    return this.run(this.api.chooseSourceFolder());
  }

  /** Abre el selector de archivo de origen. */
  chooseSourceFile(): Promise<void> {
    return this.run(this.api.chooseSourceFile());
  }

  /** Abre el selector de carpeta de salida. */
  chooseDestination(): Promise<void> {
    return this.run(this.api.chooseDestination());
  }

  /** Cambia algunos ajustes. */
  updateSettings(changes: Partial<ConversionSettings>): Promise<void> {
    return this.run(this.api.updateSettings(changes));
  }

  /** Empieza la conversión. */
  start(): Promise<void> {
    return this.run(this.api.start());
  }

  /** "Nueva conversión". */
  reset(): Promise<void> {
    return this.run(this.api.reset());
  }

  private async run(command: Promise<CommandResult>): Promise<void> {
    this.error.set(null);
    const result = await command;
    this.error.set(result.ok ? null : result.error);
  }
}
