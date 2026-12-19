import { Component, computed, inject, linkedSignal } from '@angular/core';
import { disabled, form, FormField } from '@angular/forms/signals';
import type {
  BitrateKbps,
  BitrateMode,
  ChannelCount,
  OutputFormat,
  SampleRateHz,
} from '../../../../shared/ipc-contract';
import {
  BITRATES,
  detectPreset,
  formatLimits,
  maxBitrate,
  PRESETS,
  type PresetId,
  SAMPLE_RATES,
} from '../../../../shared/profiles';
import { AppStore } from '../../core/app-store';

/** Valores de los controles: los selects trabajan con texto, no con números. */
interface Draft {
  format: OutputFormat;
  bitrateKbps: string;
  channels: string;
  sampleRateHz: string;
  normalize: boolean;
}

const PRESET_BUTTONS: { id: PresetId; name: string; detail: string }[] = [
  { id: 'voice', name: 'Voz / clase', detail: 'MP3 · 64 kbps mono' },
  { id: 'balanced', name: 'Equilibrado', detail: 'MP3 · 128 kbps estéreo' },
  { id: 'high', name: 'Alta calidad', detail: 'MP3 · 256 kbps estéreo' },
  { id: 'copy', name: 'Copiar audio', detail: 'Sin recodificar · M4A' },
];

const FORMAT_OPTIONS: { value: OutputFormat; label: string }[] = [
  { value: 'mp3', label: 'MP3' },
  { value: 'm4a', label: 'M4A (AAC)' },
  { value: 'opus', label: 'Opus' },
  { value: 'ogg', label: 'OGG Vorbis' },
  { value: 'flac', label: 'FLAC' },
  { value: 'wav', label: 'WAV' },
  { value: 'copy', label: 'Sin recodificar (M4A)' },
];

const SAMPLE_RATE_LABELS: Record<SampleRateHz, string> = {
  22050: '22,05 kHz',
  44100: '44,1 kHz',
  48000: '48 kHz',
};

function selectValue(event: Event): string {
  return (event.target as HTMLSelectElement).value;
}

@Component({
  selector: 'app-format-card',
  imports: [FormField],
  template: `
    <section class="card" aria-labelledby="format-title">
      <h2 id="format-title" class="step"><span aria-hidden="true">2</span> Formato y calidad</h2>

      <div class="presets" role="group" aria-label="Ajustes preparados">
        @for (item of presets; track item.id) {
          <button
            type="button"
            class="preset"
            [class.selected]="active() === item.id"
            [attr.aria-pressed]="active() === item.id"
            (click)="choosePreset(item.id)"
          >
            <span>{{ item.name }}</span>
            <small>{{ item.detail }}</small>
          </button>
        }
      </div>

      <div class="fields">
        <label class="field">
          Formato
          <select data-field="format" [formField]="form.format" (change)="setFormat($event)">
            @for (option of formats; track option.value) {
              <option [value]="option.value">{{ option.label }}</option>
            }
          </select>
        </label>

        <label class="field">
          Bitrate
          <select
            data-field="bitrateKbps"
            [formField]="form.bitrateKbps"
            (change)="setBitrate($event)"
          >
            @for (bitrate of bitrates; track bitrate) {
              <option [value]="bitrate" [disabled]="bitrate > maxBit()">{{ bitrate }} kbps</option>
            }
          </select>
        </label>

        <label class="field">
          Canales
          <select data-field="channels" [formField]="form.channels" (change)="setChannels($event)">
            <option value="1" [disabled]="!limits().channels.includes(1)">Mono</option>
            <option value="2" [disabled]="!limits().channels.includes(2)">Estéreo</option>
          </select>
        </label>

        <label class="field">
          Frecuencia de muestreo
          <select
            data-field="sampleRateHz"
            [formField]="form.sampleRateHz"
            (change)="setSampleRate($event)"
          >
            @for (rate of sampleRates; track rate) {
              <option [value]="rate" [disabled]="!limits().sampleRates.includes(rate)">
                {{ rateLabel[rate] }}
              </option>
            }
          </select>
        </label>
      </div>

      <fieldset class="modes">
        <legend class="visually-hidden">Tipo de bitrate</legend>
        <label class="check">
          <input
            type="radio"
            name="mode"
            value="cbr"
            [checked]="store.settings().mode === 'cbr'"
            [disabled]="!limits().modes.includes('cbr')"
            (change)="setMode('cbr')"
          />
          Bitrate constante (CBR)
        </label>
        <label class="check">
          <input
            type="radio"
            name="mode"
            value="vbr"
            [checked]="store.settings().mode === 'vbr'"
            [disabled]="!limits().modes.includes('vbr')"
            (change)="setMode('vbr')"
          />
          Variable (VBR)
        </label>
      </fieldset>

      <label class="check">
        <input
          type="checkbox"
          data-field="normalize"
          [formField]="form.normalize"
          (change)="setNormalize($event)"
        />
        Normalizar volumen
      </label>

      <p class="note">
        Para voz, 64 kbps mono suena claro y pesa unos 58 MB por cada 2 horas. 128 kbps ya es muy
        fiel para casi cualquier uso; 256 kbps solo compensa con música.
      </p>
    </section>
  `,
  styles: `
    h2 {
      margin: 0 0 12px;
      font-size: 16px;
    }
    .presets {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .preset {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 8px 10px;
      border: 1px solid var(--control-border);
      border-radius: 6px;
      background: var(--surface);
      text-align: left;
      cursor: pointer;

      small {
        color: var(--muted);
        font-size: 12px;
      }

      &.selected {
        /* Dos píxeles más de borde, compensados con padding: no se mueve el contenido. */
        padding: 7px 9px;
        border: 2px solid var(--primary);
      }
    }
    .fields {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0 12px;
    }
    .fields .field {
      min-width: 0;
    }
    .modes {
      margin: 12px 0 0;
      padding: 0;
      border: 0;
    }
    .note {
      margin: 12px 0 0;
      font-size: 12px;
      color: var(--muted);
    }
  `,
})
export class FormatCard {
  protected readonly store = inject(AppStore);

  protected readonly presets = PRESET_BUTTONS;
  protected readonly formats = FORMAT_OPTIONS;
  protected readonly bitrates = BITRATES;
  protected readonly sampleRates = SAMPLE_RATES;
  protected readonly rateLabel = SAMPLE_RATE_LABELS;

  /** Ajuste preparado que coincide con los ajustes, o `null`. */
  protected readonly active = computed(() => detectPreset(this.store.settings()));

  /** Copia de los ajustes en forma de texto; se rehace cada vez que cambia el estado. */
  private readonly draft = linkedSignal<Draft>(() => {
    const settings = this.store.settings();
    return {
      format: settings.format,
      bitrateKbps: String(settings.bitrateKbps),
      channels: String(settings.channels),
      sampleRateHz: String(settings.sampleRateHz),
      normalize: settings.normalize,
    };
  });

  protected readonly form = form(this.draft, (path) => {
    disabled(path.bitrateKbps, {
      when: () => formatLimits(this.draft().format).bitrates.length === 0,
    });
    disabled(path.channels, {
      when: () => formatLimits(this.draft().format).channels.length === 0,
    });
    disabled(path.sampleRateHz, {
      when: () => formatLimits(this.draft().format).sampleRates.length === 0,
    });
    disabled(path.normalize, {
      when: () => !formatLimits(this.draft().format).normalize,
    });
  });

  protected readonly limits = computed(() => formatLimits(this.draft().format));

  /** Bitrate más alto que admite la combinación actual. */
  protected readonly maxBit = computed<BitrateKbps>(() =>
    maxBitrate(
      this.draft().format,
      Number(this.draft().channels) as ChannelCount,
      Number(this.draft().sampleRateHz) as SampleRateHz,
    ),
  );

  protected choosePreset(id: PresetId): void {
    const changes = id === 'copy' ? { format: 'copy' as const } : PRESETS[id];
    void this.store.updateSettings(changes);
  }

  protected setFormat(event: Event): void {
    void this.store.updateSettings({ format: selectValue(event) as OutputFormat });
  }

  protected setBitrate(event: Event): void {
    void this.store.updateSettings({ bitrateKbps: Number(selectValue(event)) as BitrateKbps });
  }

  protected setChannels(event: Event): void {
    void this.store.updateSettings({ channels: Number(selectValue(event)) as ChannelCount });
  }

  protected setSampleRate(event: Event): void {
    void this.store.updateSettings({
      sampleRateHz: Number(selectValue(event)) as SampleRateHz,
    });
  }

  protected setMode(mode: BitrateMode): void {
    void this.store.updateSettings({ mode });
  }

  protected setNormalize(event: Event): void {
    const { checked } = event.target as HTMLInputElement;
    void this.store.updateSettings({ normalize: checked });
  }
}
