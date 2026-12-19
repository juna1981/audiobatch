/** Estimación de tamaño y tiempo del lote antes de empezar (sin tocar el disco). */
import type {
  ConversionSettings,
  Estimate,
  MediaFile,
  OutputFormat,
} from '../../../../shared/ipc-contract';
import { canCopy, selectTrack } from './plan';

/** Veces el tiempo real a las que va una conversión de cada formato (orientativo, ver T069). */
export const SPEED_FACTORS: Readonly<Record<OutputFormat, number>> = {
  mp3: 40,
  m4a: 60,
  opus: 40,
  ogg: 30,
  flac: 150,
  wav: 300,
  copy: 500,
};

/** Factor que se aplica al normalizar el volumen. */
const NORMALIZE_SLOWDOWN = 3;
/** FLAC ocupa aproximadamente este porcentaje del WAV equivalente. */
const FLAC_RATIO = 0.55;
/** Bytes por muestra del WAV de salida (PCM de 16 bits). */
const WAV_BYTES_PER_SAMPLE = 2;
/** Conversiones simultáneas de la cola. */
const PARALLEL_CONVERSIONS = 2;

export interface EstimateInput {
  files: readonly MediaFile[];
  settings: ConversionSettings;
  /** Espacio libre del destino, o `null` si no se conoce. */
  freeBytes: number | null;
}

/** Si el archivo entra en la conversión, según su análisis y el formato. */
function isConvertible(file: MediaFile, format: OutputFormat): boolean {
  if (file.probeError !== null || file.durationSec === null) return false;
  if (!file.audio.length) return false;
  return format !== 'copy' || canCopy(file);
}

/** Bytes que ocupará un archivo ya convertido, redondeados. */
function outputBytesOf(file: MediaFile, settings: ConversionSettings): number {
  const duration = file.durationSec ?? 0;
  const bytesAt = (bitrateKbps: number) => (duration * bitrateKbps * 1000) / 8;
  switch (settings.format) {
    case 'mp3':
    case 'm4a':
    case 'opus':
    case 'ogg':
      return Math.round(bytesAt(settings.bitrateKbps));
    case 'wav':
      return Math.round(wavBytes(duration, settings));
    case 'flac':
      return Math.round(wavBytes(duration, settings) * FLAC_RATIO);
    case 'copy': {
      const bitrateKbps = selectTrack(file.audio)?.bitrateKbps;
      return bitrateKbps == null
        ? file.sizeBytes
        : Math.round(bytesAt(bitrateKbps));
    }
  }
}

function wavBytes(duration: number, settings: ConversionSettings): number {
  return (
    duration * settings.sampleRateHz * settings.channels * WAV_BYTES_PER_SAMPLE
  );
}

/**
 * Calcula el tamaño de salida, el ahorro, el tiempo y si cabe en el destino.
 * Solo cuentan los archivos convertibles; devuelve `null` si no queda ninguno.
 */
export function estimate(input: EstimateInput): Estimate | null {
  const { files, settings, freeBytes } = input;
  const convertible = files.filter((file) =>
    isConvertible(file, settings.format),
  );
  if (!convertible.length) return null;

  const outputBytes = convertible.reduce(
    (sum, file) => sum + outputBytesOf(file, settings),
    0,
  );
  const originalBytes = convertible.reduce(
    (sum, file) => sum + file.sizeBytes,
    0,
  );
  const durations = convertible.map((file) => file.durationSec ?? 0);
  const longest = Math.max(...durations);
  const total = durations.reduce((sum, duration) => sum + duration, 0);

  let factor = SPEED_FACTORS[settings.format];
  if (settings.normalize) factor /= NORMALIZE_SLOWDOWN;

  return {
    outputBytes,
    savedBytes: originalBytes - outputBytes,
    seconds: Math.max(longest, total / PARALLEL_CONVERSIONS) / factor,
    fitsInDestination: freeBytes === null || outputBytes <= freeBytes,
  };
}
