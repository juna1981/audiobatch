import { Component, computed, inject } from '@angular/core';
import { AppStore } from '../../core/app-store';
import { ERROR_MESSAGES } from '../../ui/format';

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
      </dl>
      @if (counts().errors.length) {
        <h2>Errores</h2>
        <ul>
          @for (failure of counts().errors; track failure.id) {
            <li>{{ failure.name }}: {{ failure.message }}</li>
          }
        </ul>
      }
      <p class="note">Carpeta de salida: {{ store.destination()?.path }}</p>
      <button type="button" class="button primary" (click)="store.reset()">Nueva conversión</button>
    </section>
  `,
  styles: `
    h1 {
      margin: 0 0 16px;
      font-size: 20px;
    }
    h2 {
      font-size: 16px;
    }
    dl {
      display: flex;
      gap: 12px;
      margin: 0;
    }
    dl div {
      display: flex;
      flex: 1;
      flex-direction: column-reverse;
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
    }
    li,
    .note {
      font-size: 13px;
      overflow-wrap: anywhere;
    }
  `,
})
export class Summary {
  protected readonly store = inject(AppStore);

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
}
