import { Component, computed, inject, signal } from '@angular/core';
import { AppStore } from '../../core/app-store';
import { ERROR_MESSAGES, formatBytes, formatDuration, formatSettings } from '../../ui/format';

@Component({
  selector: 'app-summary',
  template: `
    <section class="card">
      <h1 tabindex="-1">Conversión terminada</h1>
      <dl>
        <div>
          <dt>Convertidos</dt>
          <dd>{{ counts().done }}</dd>
        </div>
        <div>
          <dt>Saltados</dt>
          <dd>{{ counts().skipped }}</dd>
        </div>
        <div>
          <dt>Con error</dt>
          <dd [class.error]="counts().errors.length">{{ counts().errors.length }}</dd>
        </div>
        <div>
          <dt>Tiempo empleado</dt>
          <dd>{{ duration() }}</dd>
        </div>
        @if (sizes(); as size) {
          <div>
            <dt>Tamaño original</dt>
            <dd>{{ size.original }}</dd>
          </div>
          <div>
            <dt>Tamaño final</dt>
            <dd>{{ size.final }}</dd>
          </div>
          <div>
            <dt>Diferencia</dt>
            <dd>{{ size.difference }}</dd>
          </div>
        }
      </dl>

      <p class="note">Formato: {{ format() }}</p>
      <p class="note">Carpeta de origen: {{ sourcePath() }}</p>
      <p class="note">Carpeta de salida: {{ destinationPath() }}</p>

      @if (counts().errors.length) {
        <div class="heading">
          <h2>Errores</h2>
          <button type="button" class="button" (click)="store.retry('all-failed')">
            Reintentar todos
          </button>
        </div>
        <ul>
          @for (failure of counts().errors; track failure.id) {
            <li>
              <span>{{ failure.name }}: {{ failure.message }}</span>
              <button
                type="button"
                class="link"
                [attr.aria-label]="'Reintentar ' + failure.name"
                (click)="store.retry(failure.id)"
              >
                Reintentar
              </button>
            </li>
          }
        </ul>
      }

      <div class="row actions">
        <button type="button" class="button" (click)="store.openOutputFolder()">
          Abrir carpeta de salida
        </button>
        <button type="button" class="button" (click)="saveReport()">Guardar informe (CSV)</button>
        <button type="button" class="button primary" (click)="store.reset()">
          Nueva conversión
        </button>
      </div>
    </section>
    <p role="status" class="note">{{ reportSaved() ? 'Informe guardado' : '' }}</p>
    <p role="alert" class="error">{{ failure() }}</p>
  `,
  styles: `
    h1 {
      margin: 0 0 16px;
      font-size: 20px;
    }
    h2 {
      margin: 0;
      font-size: 16px;
    }
    .heading {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 16px;
    }
    dl {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
      gap: 12px;
      margin: 0;
    }
    dl div {
      display: flex;
      flex-direction: column-reverse;
      justify-content: flex-end;
      padding: 8px 12px;
      border: 1px solid var(--border);
      border-radius: 6px;
    }
    dt {
      font-size: 12px;
      color: var(--muted);
    }
    dd {
      margin: 0;
      font-size: 22px;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    ul {
      margin: 8px 0 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 0;
      border-top: 1px solid var(--border);
      font-size: 13px;
      overflow-wrap: anywhere;
    }
    .note {
      margin: 8px 0 0;
      font-size: 13px;
      overflow-wrap: anywhere;
    }
    .actions {
      justify-content: flex-end;
      margin-top: 20px;
    }
  `,
})
export class Summary {
  protected readonly store = inject(AppStore);

  /** Se activa al guardar el informe; la región de estado lo anuncia. */
  protected readonly reportSaved = signal(false);

  protected readonly counts = computed(() => {
    const names = new Map(this.store.source()?.files.map((file) => [file.id, file.relativePath]));
    const tasks = this.store.batch()?.tasks ?? [];
    return {
      done: tasks.filter((task) => task.status === 'done').length,
      skipped: tasks.filter((task) => task.status === 'skipped').length,
      errors: tasks
        .filter((task) => task.status === 'error')
        .map((task) => ({
          id: task.id,
          name: names.get(task.fileId) ?? task.targetPath,
          message: ERROR_MESSAGES[task.errorCode ?? 'UNKNOWN'],
        })),
    };
  });

  protected readonly duration = computed(() =>
    formatDuration(this.store.batch()?.activeElapsedSec ?? 0),
  );

  /** Solo cuentan los archivos convertidos; sin ninguno, no hay tamaños que mostrar. */
  protected readonly sizes = computed(() => {
    const sizeOf = new Map(this.store.source()?.files.map((file) => [file.id, file.sizeBytes]));
    const converted = (this.store.batch()?.tasks ?? []).filter((task) => task.status === 'done');
    if (!converted.length) return null;
    const original = converted.reduce((sum, task) => sum + (sizeOf.get(task.fileId) ?? 0), 0);
    const final = converted.reduce((sum, task) => sum + (task.outputBytes ?? 0), 0);
    const saved = original - final;
    return {
      original: formatBytes(original),
      final: formatBytes(final),
      difference:
        saved >= 0 ? `Ahorro de ${formatBytes(saved)}` : `Ocupa ${formatBytes(-saved)} más`,
    };
  });

  protected readonly format = computed(() => {
    const settings = this.store.batch()?.settings;
    return settings ? formatSettings(settings) : '';
  });

  protected readonly sourcePath = computed(() => this.store.source()?.path ?? '—');

  protected readonly destinationPath = computed(() => this.store.destination()?.path ?? '—');

  protected readonly failure = computed(() =>
    this.store.lastError()
      ? 'No se ha podido completar la acción. Revisa la carpeta de salida e inténtalo de nuevo.'
      : '',
  );

  protected saveReport(): void {
    // Se vacía la región para que un segundo guardado se vuelva a anunciar.
    this.reportSaved.set(false);
    void this.store.saveReport().then((saved) => this.reportSaved.set(saved));
  }
}
