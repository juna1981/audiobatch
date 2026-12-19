import { Component, computed, inject, linkedSignal } from '@angular/core';
import type { ConversionTask, TaskStatus } from '../../../../shared/ipc-contract';
import { AppStore } from '../../core/app-store';
import { ERROR_MESSAGES, formatDuration, formatSettings } from '../../ui/format';
import { ProgressBar } from '../../ui/progress-bar';
import { LogDialog } from './log-dialog';
import { TaskList } from './task-list';

const SPEED = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

@Component({
  selector: 'app-converting',
  imports: [LogDialog, ProgressBar, TaskList],
  template: `
    @if (store.batch(); as batch) {
      <section class="card">
        <div class="heading">
          <h1 tabindex="-1">
            {{ paused() ? 'En pausa:' : 'Convirtiendo…' }} {{ finished() }} de
            {{ batch.tasks.length }} archivos
          </h1>
          <p class="note">{{ format() }} → {{ store.destination()?.path }}</p>
        </div>
        <app-progress-bar class="total" [value]="total()" label="Avance total" />
        <div class="details">
          <p class="note">{{ detail() }}</p>
          <p class="note">{{ pace() }}</p>
        </div>
        <dl>
          <div>
            <dt>Terminados</dt>
            <dd>{{ counts().done }}</dd>
          </div>
          <div>
            <dt>En curso</dt>
            <dd class="active">{{ counts().converting }}</dd>
          </div>
          <div>
            <dt>En cola</dt>
            <dd>{{ counts().queued }}</dd>
          </div>
          <div>
            <dt>Con error</dt>
            <dd [class.error]="counts().error">{{ counts().error }}</dd>
          </div>
          @if (counts().skipped) {
            <div>
              <dt>Saltados</dt>
              <dd>{{ counts().skipped }}</dd>
            </div>
          }
        </dl>
      </section>

      <section class="card list">
        <app-task-list
          [tasks]="batch.tasks"
          [files]="store.source()?.files ?? []"
          [paused]="paused()"
          (retry)="store.retry($event)"
        />
      </section>

      <p role="alert" class="error">{{ failure() }}</p>

      <div class="actions">
        <button type="button" class="link" (click)="log.open()">Ver registro</button>
        <div class="row">
          <button type="button" class="button" (click)="togglePause()">
            {{ paused() ? 'Reanudar' : 'Pausar' }}
          </button>
          <button type="button" class="button" (click)="store.cancel()">Cancelar</button>
        </div>
      </div>

      <app-log-dialog #log />
    }
    <p role="status" class="visually-hidden">{{ announcement() }}</p>
  `,
  styleUrl: './converting.scss',
})
export class Converting {
  protected readonly store = inject(AppStore);

  private readonly tasks = computed(() => this.store.batch()?.tasks ?? []);

  protected readonly paused = computed(() => this.store.batch()?.status === 'paused');

  protected readonly counts = computed(() => {
    const counts: Record<TaskStatus, number> = {
      queued: 0,
      converting: 0,
      done: 0,
      skipped: 0,
      error: 0,
    };
    this.tasks().forEach((task) => counts[task.status]++);
    return counts;
  });

  protected readonly finished = computed(() => {
    const { done, skipped, error } = this.counts();
    return done + skipped + error;
  });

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

  /** Tiempo restante y velocidad medida. */
  protected readonly pace = computed(() => {
    const batch = this.store.batch();
    if (!batch) return '';
    if (batch.speed === null || batch.etaSec === null) return 'Calculando el tiempo restante…';
    const speed = SPEED.format(batch.speed >= 10 ? Math.round(batch.speed) : batch.speed);
    const left = formatDuration(batch.etaSec);
    const prefix = /^1 (s|min)$/.test(left) ? 'Queda' : 'Quedan unos';
    return `${prefix} ${left} · ${speed}× tiempo real`;
  });

  private readonly failed = computed(() => this.tasks().filter((task) => task.status === 'error'));

  /** El último error que ha aparecido, para anunciarlo. */
  private readonly latestError = linkedSignal<ConversionTask[], ConversionTask | undefined>({
    source: this.failed,
    computation: (failed, previous) =>
      failed.find((task) => !previous?.source.some((old) => old.id === task.id)) ??
      failed.find((task) => task.id === previous?.value?.id),
  });

  /** Lo que se lee al lector de pantalla: cambia con los contadores, no con el porcentaje. */
  protected readonly announcement = computed(() => {
    const total = this.tasks().length;
    if (!total) return '';
    const parts = [
      `${this.finished()} de ${total} archivos procesados, ${this.counts().error} con error.`,
    ];
    if (this.paused()) parts.unshift('Conversión en pausa.');
    const latest = this.latestError();
    if (latest) {
      const file = this.store.source()?.files.find((item) => item.id === latest.fileId);
      const reason = ERROR_MESSAGES[latest.errorCode ?? 'UNKNOWN'];
      parts.push(`Error en ${file?.relativePath ?? latest.targetPath}: ${reason}.`);
    }
    return parts.join(' ');
  });

  protected readonly failure = computed(() => {
    const error = this.store.lastError();
    if (!error) return '';
    return error === 'NOT_READY'
      ? 'No se puede reintentar: revisa la carpeta de salida.'
      : 'No se ha podido completar la acción.';
  });

  protected togglePause(): void {
    void (this.paused() ? this.store.resume() : this.store.pause());
  }
}
