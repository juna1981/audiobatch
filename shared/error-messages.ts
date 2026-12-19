/** Texto de cada motivo de error, común a la interfaz y al registro. */
import type { ConversionErrorCode } from './ipc-contract';

export const ERROR_MESSAGES: Readonly<Record<ConversionErrorCode, string>> = {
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
