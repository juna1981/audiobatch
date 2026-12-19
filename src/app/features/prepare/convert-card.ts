import { Component, computed, inject } from '@angular/core';
import { AppStore } from '../../core/app-store';
import { formatSettings } from '../../ui/format';

@Component({
  selector: 'app-convert-card',
  template: `
    <section class="card" aria-labelledby="convert-title">
      <h2 id="convert-title">Conversión</h2>
      <p class="format">Formato: {{ format() }}</p>
      <button
        type="button"
        class="button primary"
        [disabled]="!!reason()"
        [attr.aria-describedby]="reason() ? 'convert-reason' : null"
        (click)="store.start()"
      >
        {{ label() }}
      </button>
      @if (reason()) {
        <p id="convert-reason" class="note">{{ reason() }}</p>
      }
      <p role="alert" class="error">{{ failure() }}</p>
      <p class="note">Los archivos originales no se modifican.</p>
    </section>
  `,
  styles: `
    h2 {
      margin: 0 0 8px;
      font-size: 16px;
    }
    .format {
      margin: 0 0 12px;
      font-size: 13px;
    }
    .primary {
      width: 100%;
      height: 44px;
    }
    .note {
      margin: 8px 0 0;
      font-size: 12px;
      color: var(--muted);
      text-align: center;
    }
    .error {
      margin: 0;
      font-size: 13px;
    }
  `,
})
export class ConvertCard {
  protected readonly store = inject(AppStore);

  protected readonly format = computed(() => formatSettings(this.store.settings()));

  protected readonly label = computed(() => {
    const total = this.store.source()?.files.length ?? 0;
    if (!total) return 'Convertir';
    return total === 1 ? 'Convertir 1 archivo' : `Convertir ${total} archivos`;
  });

  /** Lo que falta para poder convertir; vacío si no falta nada. */
  protected readonly reason = computed(() => {
    const source = this.store.source();
    const destination = this.store.destination();
    if (!source) return 'Elige un origen.';
    if (source.scanning) return 'Espera a que termine el análisis.';
    if (!source.files.length) return 'El origen no tiene archivos que convertir.';
    if (!destination) return 'Falta la carpeta de salida.';
    return destination.status === 'ok' ? '' : 'La carpeta de salida no es válida.';
  });

  protected readonly failure = computed(() =>
    this.store.lastError() === 'IO_ERROR'
      ? 'No se ha podido completar la operación. Comprueba la carpeta e inténtalo de nuevo.'
      : '',
  );
}
