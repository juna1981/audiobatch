/** Traduce los fallos a los códigos de `ConversionTask.errorCode`. */
import type { ConversionErrorCode } from '../../../../shared/ipc-contract';

/** Fallo de análisis con su motivo. */
export class ProbeError extends Error {
  constructor(readonly code: 'UNREADABLE' | 'ACCESS_DENIED') {
    super(code);
    this.name = 'ProbeError';
  }
}

const FFMPEG_MESSAGES: readonly [RegExp, ConversionErrorCode][] = [
  [/No space left on device/i, 'DISK_FULL'],
  [/Permission denied/i, 'ACCESS_DENIED'],
  [/Invalid data found|moov atom not found/i, 'UNREADABLE'],
  [/matches no streams/i, 'NO_AUDIO'],
  [
    /Could not find tag for codec|not currently supported in container/i,
    'COPY_INCOMPATIBLE',
  ],
  [/No such file or directory/i, 'SOURCE_MISSING'],
];

/** Motivo según las últimas líneas de error de FFmpeg. */
export function classifyFfmpegError(errorTail: string): ConversionErrorCode {
  const match = FFMPEG_MESSAGES.find(([pattern]) => pattern.test(errorTail));
  return match?.[1] ?? 'UNKNOWN';
}

const FS_CODES: Partial<Record<string, ConversionErrorCode>> = {
  ENOSPC: 'DISK_FULL',
  EACCES: 'ACCESS_DENIED',
  EPERM: 'ACCESS_DENIED',
  EBUSY: 'ACCESS_DENIED',
  ENOENT: 'DESTINATION_UNAVAILABLE',
  ENODEV: 'DESTINATION_UNAVAILABLE',
  ENXIO: 'DESTINATION_UNAVAILABLE',
};

/** Motivo de un fallo al escribir en el destino. */
export function classifyFsError(error: unknown): ConversionErrorCode {
  const code = (error as { code?: unknown } | null)?.code;
  return (typeof code === 'string' && FS_CODES[code]) || 'UNKNOWN';
}
