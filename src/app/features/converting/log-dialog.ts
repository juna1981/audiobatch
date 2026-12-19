import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import type { LogEntry } from '../../../../shared/ipc-contract';
import { AppStore } from '../../core/app-store';

const TIME = new Intl.DateTimeFormat('es-ES', { timeStyle: 'medium' });

@Component({
  selector: 'app-log-dialog',
  template: `
    <dialog #dialog aria-labelledby="log-title">
      <h2 id="log-title">Registro</h2>
      <div class="scroll" tabindex="0" role="region" aria-labelledby="log-title">
        @if (entries().length) {
          <ol>
            @for (entry of entries(); track $index) {
              <li [class.error]="entry.level === 'error'">
                <span class="time">{{ time(entry.time) }}</span>
                <span class="message">{{ entry.message }}</span>
              </li>
            }
          </ol>
        } @else {
          <p>Todavía no hay nada registrado.</p>
        }
      </div>
      <form method="dialog">
        <button type="submit" class="button">Cerrar</button>
      </form>
    </dialog>
  `,
  styles: `
    dialog {
      width: min(720px, 90vw);
      padding: 16px 20px;
      border: 1px solid var(--border);
      border-radius: 8px;
    }
    h2 {
      margin: 0 0 12px;
      font-size: 16px;
    }
    .scroll {
      max-height: 60vh;
      overflow: auto;
      margin-bottom: 12px;
    }
    ol {
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 13px;
    }
    li {
      display: flex;
      gap: 12px;
      padding: 6px 0;
      border-top: 1px solid var(--border);
    }
    .time {
      flex: none;
      color: var(--muted);
    }
    .message {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    form {
      text-align: right;
    }
  `,
})
export class LogDialog {
  private readonly store = inject(AppStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly entries = signal<LogEntry[]>([]);

  /** Muestra el registro tal como está; al cerrar, el foco vuelve a quien lo abrió. */
  async open(): Promise<void> {
    this.entries.set(await this.store.getLog());
    this.dialog().nativeElement.showModal();
  }

  protected time(value: number): string {
    return TIME.format(value);
  }
}
