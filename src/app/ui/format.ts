/** Textos en español para cifras, duraciones y errores. */
import type { ConversionErrorCode, ConversionSettings } from '../../../shared/ipc-contract';

const NUMBER = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** Tamaño en unidades binarias, como lo muestra Windows. */
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${NUMBER.format(value)} ${UNITS[unit]}`;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Duración de un archivo: "2:04:11" o "4:05". */
export function formatClock(seconds: number | null): string {
  if (seconds === null) return '—';
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
}

/** Duración de un lote: "38 h 10 min", "4 min" o "20 s". */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

/** "MP3 · 64 kbps mono". */
export function formatSettings(settings: ConversionSettings): string {
  if (settings.format === 'copy') return 'M4A sin recodificar';
  const name = settings.format.toUpperCase();
  const channels = settings.channels === 1 ? 'mono' : 'estéreo';
  const lossless = settings.format === 'flac' || settings.format === 'wav';
  return lossless ? `${name} ${channels}` : `${name} · ${settings.bitrateKbps} kbps ${channels}`;
}

export const ERROR_MESSAGES: Record<ConversionErrorCode, string> = {
  NO_AUDIO: 'No tiene pista de audio',
  UNREADABLE: 'El archivo está dañado o no se puede leer',
  ACCESS_DENIED: 'Sin permiso, o el archivo está en uso',
  SOURCE_MISSING: 'El archivo ha cambiado o ya no existe',
  COPY_INCOMPATIBLE: 'Su audio no se puede copiar a M4A: elige otro ajuste',
  TARGET_IS_SOURCE: 'El destino es un archivo original y no se sobrescribe',
  DISK_FULL: 'No queda espacio en el disco de destino',
  DESTINATION_UNAVAILABLE: 'La carpeta de salida ya no está disponible',
  UNKNOWN: 'No se ha podido convertir',
};
