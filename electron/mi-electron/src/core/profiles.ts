/**
 * Ajustes por defecto, ajustes preparados y límites de cada formato
 * (contracts/ffmpeg.md, "Opciones por formato").
 */
import type {
  BitrateKbps,
  BitrateMode,
  ChannelCount,
  ConversionSettings,
  OutputFormat,
  SampleRateHz,
} from '../../../../shared/ipc-contract';

export const BITRATES: readonly BitrateKbps[] = [64, 96, 128, 192, 256, 320];
export const SAMPLE_RATES: readonly SampleRateHz[] = [22050, 44100, 48000];
export const CHANNELS: readonly ChannelCount[] = [1, 2];
export const FORMATS: readonly OutputFormat[] = [
  'mp3',
  'm4a',
  'opus',
  'ogg',
  'flac',
  'wav',
  'copy',
];

export const DEFAULT_SETTINGS: ConversionSettings = {
  format: 'mp3',
  bitrateKbps: 64,
  mode: 'cbr',
  channels: 1,
  sampleRateHz: 44100,
  normalize: false,
  includeSubfolders: true,
  keepStructure: true,
  onExisting: 'skip',
};

export type PresetId = 'voice' | 'balanced' | 'high' | 'copy';

type AudioSettings = Pick<
  ConversionSettings,
  'format' | 'bitrateKbps' | 'mode' | 'channels' | 'sampleRateHz'
>;

export const PRESETS: Record<PresetId, AudioSettings> = {
  voice: {
    format: 'mp3',
    bitrateKbps: 64,
    mode: 'cbr',
    channels: 1,
    sampleRateHz: 44100,
  },
  balanced: {
    format: 'mp3',
    bitrateKbps: 128,
    mode: 'cbr',
    channels: 2,
    sampleRateHz: 44100,
  },
  high: {
    format: 'mp3',
    bitrateKbps: 256,
    mode: 'cbr',
    channels: 2,
    sampleRateHz: 44100,
  },
  copy: {
    format: 'copy',
    bitrateKbps: 64,
    mode: 'cbr',
    channels: 1,
    sampleRateHz: 44100,
  },
};

/** Lo que admite un formato. Una lista vacía significa que la opción no se aplica. */
export interface FormatLimits {
  bitrates: readonly BitrateKbps[];
  modes: readonly BitrateMode[];
  sampleRates: readonly SampleRateHz[];
  channels: readonly ChannelCount[];
  normalize: boolean;
}

const LOSSLESS: FormatLimits = {
  bitrates: [],
  modes: [],
  sampleRates: SAMPLE_RATES,
  channels: CHANNELS,
  normalize: true,
};

const LIMITS: Record<OutputFormat, FormatLimits> = {
  mp3: { ...LOSSLESS, bitrates: BITRATES, modes: ['cbr', 'vbr'] },
  m4a: { ...LOSSLESS, bitrates: BITRATES, modes: ['cbr'] },
  opus: {
    ...LOSSLESS,
    bitrates: BITRATES,
    modes: ['cbr', 'vbr'],
    sampleRates: [48000],
  },
  ogg: { ...LOSSLESS, bitrates: BITRATES, modes: ['vbr'] },
  flac: LOSSLESS,
  wav: LOSSLESS,
  copy: {
    bitrates: [],
    modes: [],
    sampleRates: [],
    channels: [],
    normalize: false,
  },
};

/** Límites del formato, sin tener en cuenta los que dependen de canales o frecuencia. */
export function formatLimits(format: OutputFormat): FormatLimits {
  return LIMITS[format];
}

/** Bitrate más alto que admite la combinación de formato, canales y frecuencia. */
export function maxBitrate(
  format: OutputFormat,
  channels: ChannelCount,
  sampleRateHz: SampleRateHz,
): BitrateKbps {
  if (format === 'mp3' && sampleRateHz === 22050) return 128;
  if (format === 'm4a' && sampleRateHz === 22050 && channels === 1) return 128;
  if (format === 'opus' && channels === 1) return 256;
  return 320;
}

function oneOf<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Sustituye los valores de audio no válidos por los más cercanos permitidos. */
export function normalizeSettings(
  settings: ConversionSettings,
): ConversionSettings {
  const format = oneOf(settings.format, FORMATS, DEFAULT_SETTINGS.format);
  const limits = LIMITS[format];
  const channels = oneOf(
    settings.channels,
    CHANNELS,
    DEFAULT_SETTINGS.channels,
  );

  let sampleRateHz = oneOf(
    settings.sampleRateHz,
    SAMPLE_RATES,
    DEFAULT_SETTINGS.sampleRateHz,
  );
  if (limits.sampleRates.length && !limits.sampleRates.includes(sampleRateHz)) {
    sampleRateHz = limits.sampleRates[0];
  }

  let mode = oneOf<BitrateMode>(
    settings.mode,
    ['cbr', 'vbr'],
    DEFAULT_SETTINGS.mode,
  );
  if (limits.modes.length && !limits.modes.includes(mode)) {
    mode = limits.modes[0];
  }

  let bitrateKbps = oneOf(
    settings.bitrateKbps,
    BITRATES,
    DEFAULT_SETTINGS.bitrateKbps,
  );
  const max = maxBitrate(format, channels, sampleRateHz);
  if (limits.bitrates.length && bitrateKbps > max) bitrateKbps = max;

  return {
    ...settings,
    format,
    bitrateKbps,
    mode,
    channels,
    sampleRateHz,
    normalize: limits.normalize && settings.normalize === true,
  };
}

/** Ajuste preparado que coincide con los ajustes, o `null`. */
export function detectPreset(settings: ConversionSettings): PresetId | null {
  if (settings.format === 'copy') return 'copy';
  const match = (Object.keys(PRESETS) as PresetId[]).find((id) => {
    const preset = PRESETS[id];
    return (
      preset.format === settings.format &&
      preset.bitrateKbps === settings.bitrateKbps &&
      preset.mode === settings.mode &&
      preset.channels === settings.channels &&
      preset.sampleRateHz === settings.sampleRateHz
    );
  });
  return match ?? null;
}

/** Extensión del archivo de salida, con el punto. */
export function outputExtension(format: OutputFormat): string {
  return format === 'copy' ? '.m4a' : `.${format}`;
}
