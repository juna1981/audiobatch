/** Selectores de Windows. Devuelven `null` si se cierran sin elegir. */
import {
  dialog,
  shell,
  type BrowserWindow,
  type OpenDialogOptions,
} from 'electron';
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

/** Diálogo para guardar el informe CSV. Devuelve `null` si se cierra sin elegir. */
export async function chooseReportPath(
  window: BrowserWindow,
  defaultPath: string,
): Promise<string | null> {
  const result = await dialog.showSaveDialog(window, {
    title: 'Guardar informe de conversión',
    defaultPath,
    filters: [{ name: 'Informe CSV', extensions: ['csv'] }],
  });
  return result.canceled ? null : result.filePath || null;
}

/** Abre una carpeta en el Explorador. Devuelve `true` si se abrió. */
export async function openFolder(path: string): Promise<boolean> {
  return (await shell.openPath(path)) === '';
}

/** Pregunta con dos botones; por defecto, no detener la conversión. */
async function confirmStop(
  window: BrowserWindow,
  message: string,
  accept: string,
): Promise<boolean> {
  const { response } = await dialog.showMessageBox(window, {
    type: 'warning',
    title: 'Conversor de audio',
    message,
    detail:
      'Se borrarán los archivos a medias y se conservarán los ya terminados.',
    buttons: ['Seguir convirtiendo', accept],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return response === 1;
}

/** Confirmación de "Cancelar". */
export function confirmCancel(window: BrowserWindow): Promise<boolean> {
  return confirmStop(
    window,
    '¿Cancelar la conversión?',
    'Cancelar la conversión',
  );
}

/** Confirmación al cerrar la aplicación durante una conversión. */
export function confirmQuit(window: BrowserWindow): Promise<boolean> {
  return confirmStop(
    window,
    'Hay una conversión en marcha. ¿Salir de todos modos?',
    'Salir',
  );
}
