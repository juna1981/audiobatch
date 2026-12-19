import { Component, computed, inject } from '@angular/core';
import type { ExistingFilePolicy } from '../../../../shared/ipc-contract';
import { AppStore } from '../../core/app-store';
import { formatBytes } from '../../ui/format';

@Component({
  selector: 'app-destination-card',
  template: `
    <section class="card" aria-labelledby="destination-title">
      <h2 id="destination-title" class="step"><span aria-hidden="true">3</span> Destino</h2>
      <div class="row">
        <output class="path" aria-label="Carpeta de salida">
          {{ destination()?.path ?? 'Ninguna carpeta de salida' }}
        </output>
        <button type="button" class="button" (click)="store.chooseDestination()">
          {{ destination() ? 'Cambiar…' : 'Elegir carpeta de salida…' }}
        </button>
      </div>
      <p class="drive">{{ drive() }}</p>
      <p role="alert" class="error">{{ problem() }}</p>
      <label class="check">
        <input
          type="checkbox"
          [checked]="store.settings().keepStructure"
          [disabled]="store.source()?.kind === 'file'"
          (change)="setKeepStructure($event)"
        />
        Mantener estructura de carpetas
      </label>
      <label class="field">
        Si el archivo ya existe
        <select (change)="setPolicy($event)">
          @for (policy of policies; track policy.value) {
            <option
              [value]="policy.value"
              [selected]="policy.value === store.settings().onExisting"
            >
              {{ policy.label }}
            </option>
          }
        </select>
      </label>
    </section>
  `,
  styles: `
    .drive,
    .error {
      margin: 0;
    }
    .drive {
      font-size: 12px;
      color: var(--muted);
    }
    .error {
      font-size: 13px;
    }
    .drive:not(:empty),
    .error:not(:empty) {
      margin-top: 8px;
    }
  `,
})
export class DestinationCard {
  protected readonly store = inject(AppStore);
  protected readonly destination = this.store.destination;

  protected readonly policies: { value: ExistingFilePolicy; label: string }[] = [
    { value: 'skip', label: 'Saltar' },
    { value: 'overwrite', label: 'Sobrescribir' },
    { value: 'rename', label: 'Renombrar' },
  ];

  /** "Unidad E: · 412 GB libres". */
  protected readonly drive = computed(() => {
    const destination = this.destination();
    return destination && destination.status !== 'missing'
      ? `${destination.driveLabel} · ${formatBytes(destination.freeBytes)} libres`
      : '';
  });

  /** Por qué no vale la carpeta elegida; vacío si vale. */
  protected readonly problem = computed(() => {
    const isFile = this.store.source()?.kind === 'file';
    switch (this.destination()?.status) {
      case 'same-as-source':
        return isFile
          ? 'No se puede escribir en la misma carpeta que contiene el archivo. Elige otra.'
          : 'No se puede escribir en la carpeta de origen: los originales podrían sobrescribirse.';
      case 'inside-source':
        return 'La carpeta de salida no puede estar dentro de la de origen: los audios se mezclarían con los originales.';
      case 'missing':
        return 'La carpeta no existe o no se puede acceder a ella.';
      case 'not-writable':
        return 'No se puede escribir en esta carpeta. Elige otra.';
      default:
        return '';
    }
  });

  protected setKeepStructure(event: Event): void {
    const { checked } = event.target as HTMLInputElement;
    void this.store.updateSettings({ keepStructure: checked });
  }

  protected setPolicy(event: Event): void {
    const { value } = event.target as HTMLSelectElement;
    void this.store.updateSettings({ onExisting: value as ExistingFilePolicy });
  }
}
