/** Extensiones reconocidas (FR-003). */
import type { MediaKind } from '../../../../shared/ipc-contract';

export const VIDEO_EXTENSIONS: readonly string[] = [
  'mp4',
  'mkv',
  'mov',
  'avi',
  'wmv',
  'webm',
  'm4v',
  'flv',
  'ts',
];

export const AUDIO_EXTENSIONS: readonly string[] = [
  'mp3',
  'm4a',
  'aac',
  'wav',
  'flac',
  'ogg',
  'opus',
  'wma',
];

/** Clase de un archivo según su extensión, o `null` si no se reconoce. */
export function mediaKind(name: string): MediaKind | null {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return null;
  const extension = name.slice(dot + 1).toLowerCase();
  if (VIDEO_EXTENSIONS.includes(extension)) return 'video';
  return AUDIO_EXTENSIONS.includes(extension) ? 'audio' : null;
}
