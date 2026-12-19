/** Selectores de Windows. Devuelven `null` si se cierran sin elegir. */
import { dialog, type BrowserWindow, type OpenDialogOptions } from 'electron';
import { AUDIO_EXTENSIONS, VIDEO_EXTENSIONS } from '../core/media-types';

async function choose(
  window: BrowserWindow,
  options: OpenDialogOptions,
): Promise<string | null> {
  const result = await dialog.showOpenDialog(window, options);
  return result.canceled ? null : (result.filePaths[0] ?? null);
}

/** Selector de la carpeta de origen. */
export function chooseSourceFolder(
  window: BrowserWindow,
): Promise<string | null> {
  return choose(window, {
    title: 'Elegir carpeta de origen',
    properties: ['openDirectory'],
  });
}

/** Selector de un archivo de origen. */
export function chooseSourceFile(
  window: BrowserWindow,
): Promise<string | null> {
  return choose(window, {
    title: 'Elegir archivo de origen',
    properties: ['openFile'],
    filters: [
      {
        name: 'Vídeos y audios',
        extensions: [...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS],
      },
      { name: 'Todos los archivos', extensions: ['*'] },
    ],
  });
}

/** Selector de la carpeta de salida. */
export function chooseDestination(
  window: BrowserWindow,
): Promise<string | null> {
  return choose(window, {
    title: 'Elegir carpeta de salida',
    properties: ['openDirectory', 'createDirectory'],
  });
}
