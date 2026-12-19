import { Component, computed, input, output } from '@angular/core';
import type { ConversionTask, MediaFile, TaskStatus } from '../../../../shared/ipc-contract';
import { ERROR_MESSAGES, formatBytes, formatClock } from '../../ui/format';
import { ProgressBar } from '../../ui/progress-bar';
import { StatusIcon } from '../../ui/status-icon';

const STATUS_LABELS: Record<TaskStatus, string> = {
  queued: 'En cola',
  converting: 'Convirtiendo',
  done: 'Listo',
  skipped: 'Saltado',
  error: 'Con error',
};

function statusText(task: ConversionTask, paused: boolean): string {
  if (task.status === 'converting') {
    const label = paused ? 'En pausa' : STATUS_LABELS.converting;
    return `${label} · ${Math.floor(task.progress * 100)} %`;
  }
  const label = STATUS_LABELS[task.status];
  return task.errorCode ? `${label}: ${ERROR_MESSAGES[task.errorCode]}` : label;
}

function resultText(task: ConversionTask, file: MediaFile | undefined): string {
  const duration = formatClock(file?.durationSec ?? null);
  if (task.status === 'converting') return `${formatClock(task.processedSec)} de ${duration}`;
  if (task.status === 'done' && task.outputBytes !== null) {
    return `${duration} · ${formatBytes(task.outputBytes)}`;
  }
  return duration;
}

@Component({
  selector: 'app-task-list',
  imports: [ProgressBar, StatusIcon],
  template: `
    <table aria-label="Archivos">
      <thead>
        <tr>
          <th scope="col">Archivo</th>
          <th scope="col">Estado</th>
          <th scope="col">Progreso</th>
          <th scope="col" class="result">Duración y resultado</th>
        </tr>
      </thead>
      <tbody>
        @for (row of rows(); track row.id) {
          <tr #line tabindex="-1">
            <td>
              <span class="name">
                <app-status-icon [status]="row.status" />
                {{ row.name }}
              </span>
            </td>
            <td [class.error]="row.status === 'error'">{{ row.state }}</td>
            <td class="progress">
              @if (row.status === 'converting') {
                <app-progress-bar [value]="row.progress" [label]="'Avance de ' + row.name" />
              }
            </td>
            <td class="result">
              @if (row.status === 'error') {
                <button
                  type="button"
                  class="link"
                  [attr.aria-label]="'Reintentar ' + row.name"
                  (click)="retryTask(row.id, line)"
                >
                  Reintentar
                </button>
              } @else {
                {{ row.result }}
              }
            </td>
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: `
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th,
    td {
      padding: 10px 8px;
      border-top: 1px solid var(--border);
      text-align: left;
      overflow-wrap: anywhere;
    }
    th {
      border-top: 0;
      font-size: 12px;
      color: var(--muted);
    }
    .name {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .progress {
      width: 25%;
    }
    .result {
      text-align: right;
      white-space: nowrap;
    }
  `,
})
export class TaskList {
  readonly tasks = input.required<ConversionTask[]>();
  readonly files = input.required<MediaFile[]>();
  readonly paused = input(false);
  /** Id de la tarea que se quiere reintentar. */
  readonly retry = output<string>();

  private readonly byId = computed(() => new Map(this.files().map((file) => [file.id, file])));

  protected readonly rows = computed(() =>
    this.tasks().map((task) => {
      const file = this.byId().get(task.fileId);
      return {
        id: task.id,
        status: task.status,
        progress: task.progress,
        name: file?.relativePath ?? task.targetPath,
        state: statusText(task, this.paused()),
        result: resultText(task, file),
      };
    }),
  );

  /** El botón desaparece al volver a la cola: el foco se queda en su fila. */
  protected retryTask(id: string, row: HTMLTableRowElement): void {
    row.focus();
    this.retry.emit(id);
  }
}
