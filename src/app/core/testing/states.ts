import type {
  DestinationSelection,
  MediaFile,
  SourceSelection,
} from '../../../../shared/ipc-contract';

export function mediaFile(name: string): MediaFile {
  return {
    id: name,
    relativePath: name,
    name,
    kind: 'video',
    sizeBytes: 700 * 1024 * 1024,
    durationSec: 7451,
    audio: [],
    probeError: null,
  };
}

export function source(changes: Partial<SourceSelection> = {}): SourceSelection {
  const files = changes.files ?? [mediaFile('Clase01.mp4'), mediaFile('Clase02.mkv')];
  return {
    kind: 'folder',
    path: 'D:\\Clases',
    rootPath: 'D:\\Clases',
    scanning: null,
    files,
    totalBytes: files.reduce((sum, file) => sum + file.sizeBytes, 0),
    totalDurationSec: files.reduce((sum, file) => sum + (file.durationSec ?? 0), 0),
    ...changes,
  };
}

export function destination(changes: Partial<DestinationSelection> = {}): DestinationSelection {
  return {
    path: 'E:\\Audios',
    driveLabel: 'Unidad E:',
    freeBytes: 412 * 1024 ** 3,
    status: 'ok',
    ...changes,
  };
}
