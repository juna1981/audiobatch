import { Component, computed, inject } from '@angular/core';
import type { ConversionTask, TaskStatus } from '../../../../shared/ipc-contract';
import { AppStore } from '../../core/app-store';
import { ERROR_MESSAGES, formatDuration, formatSettings } from '../../ui/format';
import { ProgressBar } from '../../ui/progress-bar';

const STATUS_LABELS: Record<TaskStatus, string> = {
  queued: 'En cola',
  converting: 'Convirtiendo',
  done: 'Listo',
  skipped: 'Saltado',
  error: 'Con error',
};

@Component({
  selector: 'app-converting',
  imports: [ProgressBar],
  template: `
    @if (store.batch(); as batch) {
      <section class="card">
        <h1 tabindex="-1">Convirtiendo… {{ finished() }} de {{ batch.tasks.length }} archivos</h1>
        <p class="note">{{ format() }} → {{ store.destination()?.path }}</p>
        <app-progress-bar class="total" [value]="total()" label="Avance total" />
        <p class="note">{{ detail() }}</p>
      </section>

      <section class="card">
        <table aria-label="Archivos">
          <thead>
            <tr>
              <th scope="col">Archivo</th>
              <th scope="col">Estado</th>
              <th scope="col">Progreso</th>
            </tr>
          </thead>
          <tbody>
            @for (task of batch.tasks; track task.id) {
              <tr>
                <td>{{ name(task) }}</td>
                <td [class.error]="task.status === 'error'">{{ status(task) }}</td>
                <td>
                  <app-progress-bar [value]="task.progress" [label]="'Avance de ' + name(task)" />
                </td>
              </tr>
            }
          </tbody>
        </table>
      </section>
    }
  `,
  styleUrl: './converting.scss',
})
export class Converting {
  protected readonly store = inject(AppStore);

  private readonly names = computed(
    () => new Map(this.store.source()?.files.map((file) => [file.id, file.relativePath])),
  );

  protected readonly finished = computed(
    () =>
      this.store.batch()?.tasks.filter((task) => !['queued', 'converting'].includes(task.status))
        .length ?? 0,
  );

  /** Por duración; si no se conoce ninguna, por número de archivos. */
  protected readonly total = computed(() => {
    const batch = this.store.batch();
    if (!batch) return 0;
    return batch.totalSec
      ? batch.processedSec / batch.totalSec
      : this.finished() / batch.tasks.length;
  });

  protected readonly format = computed(() => {
    const settings = this.store.batch()?.settings;
    return settings ? formatSettings(settings) : '';
  });

  protected readonly detail = computed(() => {
    const batch = this.store.batch();
    const percent = `${Math.floor(this.total() * 100)} % del total`;
    return batch?.totalSec
      ? `${percent} · ${formatDuration(batch.processedSec)} de ${formatDuration(batch.totalSec)} procesados`
      : percent;
  });

  protected name(task: ConversionTask): string {
    return this.names().get(task.fileId) ?? task.targetPath;
  }

  protected status(task: ConversionTask): string {
    const label = STATUS_LABELS[task.status];
    return task.errorCode ? `${label}: ${ERROR_MESSAGES[task.errorCode]}` : label;
  }
}
