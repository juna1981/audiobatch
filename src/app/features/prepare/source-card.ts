import { Component, computed, inject } from '@angular/core';
import { AppStore } from '../../core/app-store';
import { FileListDialog } from '../../ui/file-list-dialog';
import { formatBytes, formatClock, formatDuration } from '../../ui/format';

const PREVIEW = 2;

@Component({
  selector: 'app-source-card',
  imports: [FileListDialog],
  template: `
    <section class="card" aria-labelledby="source-title">
      <h2 id="source-title" class="step"><span aria-hidden="true">1</span> Origen</h2>
      <div class="row">
        <button type="button" class="button" (click)="store.chooseSourceFolder()">
          Elegir carpeta…
        </button>
        <button type="button" class="button" (click)="store.chooseSourceFile()">
          Elegir archivo…
        </button>
        <output class="path" aria-label="Origen elegido">
          {{ source()?.path ?? 'Ningún origen elegido' }}
        </output>
      </div>
      <label class="check">
        <input
          type="checkbox"
          [checked]="store.settings().includeSubfolders"
          [disabled]="source()?.kind === 'file'"
          (change)="setSubfolders($event)"
        />
        Incluir subcarpetas
      </label>

      <p role="status" class="status">{{ notice() }}</p>

      @if (source(); as selected) {
        @if (!selected.scanning && selected.files.length) {
          <div class="files">
            <div class="summary">
              <span>{{ count() }}</span>
              <span>{{ totals() }}</span>
            </div>
            <ul>
              @for (file of preview(); track file.id) {
                <li>
                  <span>{{ file.relativePath }}</span>
                  <span class="muted">
                    {{ clock(file.durationSec) }} · {{ bytes(file.sizeBytes) }}
                  </span>
                </li>
              }
              <li>
                <span class="muted">
                  @if (selected.files.length > preview().length) {
                    y {{ selected.files.length - preview().length }} más…
                  }
                </span>
                <button type="button" class="link" (click)="list.open()">Ver lista</button>
              </li>
            </ul>
          </div>
          <app-file-list-dialog #list [files]="selected.files" />
        }
      }
    </section>
  `,
  styles: `
    .status {
      margin: 0;
      font-size: 13px;
    }
    .status:not(:empty) {
      margin-top: 12px;
    }
    .files {
      margin-top: 12px;
      border: 1px solid var(--border);
      border-radius: 6px;
      font-size: 13px;
      overflow: hidden;
    }
    .summary,
    li {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding: 7px 12px;
    }
    .summary {
      background: var(--subtle);
      color: var(--muted);
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      border-top: 1px solid var(--border);
      overflow-wrap: anywhere;
    }
  `,
})
export class SourceCard {
  protected readonly store = inject(AppStore);
  protected readonly source = this.store.source;
  protected readonly clock = formatClock;
  protected readonly bytes = formatBytes;

  protected readonly preview = computed(() => this.source()?.files.slice(0, PREVIEW) ?? []);

  /** Análisis en curso, o por qué no hay nada que convertir. */
  protected readonly notice = computed(() => {
    const source = this.source();
    if (!source) return '';
    if (source.scanning) return `Analizando… ${source.scanning.found} archivos`;
    if (source.files.length) return '';
    return source.kind === 'file'
      ? 'El archivo elegido no es un vídeo ni un audio reconocido.'
      : 'No hay vídeos ni audios reconocidos en la carpeta.';
  });

  /** "24 archivos encontrados · MP4 22 · MKV 2". */
  protected readonly count = computed(() => {
    const files = this.source()?.files ?? [];
    const byExtension = new Map<string, number>();
    for (const file of files) {
      const extension = file.name.slice(file.name.lastIndexOf('.') + 1).toUpperCase();
      byExtension.set(extension, (byExtension.get(extension) ?? 0) + 1);
    }
    const detail = [...byExtension]
      .sort(([, a], [, b]) => b - a)
      .map(([extension, total]) => `${extension} ${total}`);
    const found =
      files.length === 1 ? '1 archivo encontrado' : `${files.length} archivos encontrados`;
    return [found, ...detail].join(' · ');
  });

  protected readonly totals = computed(() => {
    const source = this.source();
    return source
      ? `${formatBytes(source.totalBytes)} · ${formatDuration(source.totalDurationSec)}`
      : '';
  });

  protected setSubfolders(event: Event): void {
    const { checked } = event.target as HTMLInputElement;
    void this.store.updateSettings({ includeSubfolders: checked });
  }
}
