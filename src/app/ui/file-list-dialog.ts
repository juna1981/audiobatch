import { Component, ElementRef, input, viewChild } from '@angular/core';
import type { MediaFile } from '../../../shared/ipc-contract';
import { ERROR_MESSAGES, formatBytes, formatClock } from './format';

@Component({
  selector: 'app-file-list-dialog',
  template: `
    <dialog #dialog aria-labelledby="file-list-title">
      <h2 id="file-list-title">Archivos encontrados ({{ files().length }})</h2>
      <div class="scroll" tabindex="0" role="region" aria-labelledby="file-list-title">
        <table>
          <thead>
            <tr>
              <th scope="col">Archivo</th>
              <th scope="col">Duración</th>
              <th scope="col">Tamaño</th>
            </tr>
          </thead>
          <tbody>
            @for (file of files(); track file.id) {
              <tr>
                <td>
                  {{ file.relativePath }}
                  @if (file.probeError) {
                    <span class="error">— {{ messages[file.probeError] }}</span>
                  }
                </td>
                <td>{{ clock(file.durationSec) }}</td>
                <td>{{ bytes(file.sizeBytes) }}</td>
              </tr>
            }
          </tbody>
        </table>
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
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th,
    td {
      padding: 6px 8px;
      border-top: 1px solid var(--border);
      text-align: left;
    }
    td:not(:first-child) {
      white-space: nowrap;
    }
    form {
      text-align: right;
    }
  `,
})
export class FileListDialog {
  readonly files = input.required<MediaFile[]>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly messages = ERROR_MESSAGES;
  protected readonly clock = formatClock;
  protected readonly bytes = formatBytes;

  /** Muestra la lista; al cerrarla el foco vuelve a quien la abrió. */
  open(): void {
    this.dialog().nativeElement.showModal();
  }
}
