/**
 * Lo único por lo que `core/` llega al disco, a los procesos y al reloj.
 */
import type { AudioTrack } from '../../../../shared/ipc-contract';

export interface FileStat {
  kind: 'file' | 'directory' | 'other';
  sizeBytes: number;
  /** Identidad del archivo en disco (`dev` e `ino`), igual para cualquier ruta que llegue a él. */
  identity: string;
}

export interface WalkedFile {
  /** Relativa a la carpeta recorrida, con los separadores de Windows. */
  relativePath: string;
  sizeBytes: number;
}

export interface FileSystemPort {
  /** Archivos de una carpeta, sin seguir enlaces ni uniones. */
  walk(
    root: string,
    options: { recursive: boolean; signal?: AbortSignal },
  ): Promise<WalkedFile[]>;
  /** Nombres de lo que hay directamente en una carpeta. */
  listNames(directory: string): Promise<string[]>;
  /** Datos de lo que hay en la ruta (siguiendo enlaces), o `null` si no existe. */
  stat(path: string): Promise<FileStat | null>;
  /** Ruta real, resueltos enlaces, uniones y unidades asignadas. */
  realPath(path: string): Promise<string>;
  /** Bytes libres en el volumen de la carpeta. */
  freeSpace(directory: string): Promise<number>;
  /** Nombre de la unidad para mostrarlo, por ejemplo "Unidad E:". */
  driveLabel(path: string): string;
  /** Si se puede crear un archivo en la carpeta. */
  canWrite(directory: string): Promise<boolean>;
  /** Si se puede abrir el archivo para leerlo. */
  canRead(path: string): Promise<boolean>;
  /** Crea la carpeta y las que falten por encima. */
  makeDirectory(directory: string): Promise<void>;
  /** Renombra dentro del mismo volumen, sustituyendo el destino si existe. */
  rename(from: string, to: string): Promise<void>;
  /** Borra un archivo; no falla si no existe. */
  remove(path: string): Promise<void>;
  /** Escribe un texto en UTF-8, sustituyendo el archivo si existe. */
  writeText(path: string, content: string): Promise<void>;
}

export interface ProbeResult {
  durationSec: number | null;
  audio: AudioTrack[];
}

export interface ProberPort {
  /** Analiza un archivo. Falla si no es un medio legible. */
  probe(path: string, signal?: AbortSignal): Promise<ProbeResult>;
}

export interface ConvertProgress {
  processedSec: number;
  /** Veces el tiempo real, si FFmpeg la da. */
  speed: number | null;
}

export interface ConvertExit {
  /** `null` si el proceso terminó por una señal o no pudo arrancar. */
  code: number | null;
  /** Últimas líneas de error. */
  errorTail: string;
}

export interface ConvertProcess {
  /** Se resuelve cuando el proceso ha terminado; nunca se rechaza. */
  done: Promise<ConvertExit>;
  /** Detiene el proceso sin perder el trabajo hecho. */
  suspend(): void;
  /** Reanuda un proceso suspendido. */
  resume(): void;
  /** Mata el proceso. */
  kill(): void;
}

export interface ConverterPort {
  /** Lanza una conversión con la lista de argumentos dada. */
  start(
    args: string[],
    onProgress: (progress: ConvertProgress) => void,
  ): ConvertProcess;
}

export interface ClockPort {
  /** Milisegundos desde la época. */
  now(): number;
  /** Programa una llamada y devuelve la función para anularla. */
  schedule(callback: () => void, delayMs: number): () => void;
}
