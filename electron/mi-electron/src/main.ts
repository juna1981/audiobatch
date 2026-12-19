import { app, BrowserWindow, Menu } from 'electron';
import started from 'electron-squirrel-startup';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { resolveBinaries } from './adapters/binaries';
import { confirmQuit } from './adapters/dialogs';
import { FfmpegConverter } from './adapters/ffmpeg';
import { FfprobeProber } from './adapters/ffprobe';
import { NodeFileSystem } from './adapters/file-system';
import { resumeProcess, suspendProcess } from './adapters/suspend';
import { Session } from './core/session';
import { registerIpc } from './ipc';
import { APP_URL, registerAppScheme, serveApp } from './window/app-protocol';
import { guardClose } from './window/close-guard';

declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;

/** Servidor de `ng serve`; solo se admite sin empaquetar. */
const devUrl = app.isPackaged ? undefined : process.env['AUDIOBATCH_DEV_URL'];
const startUrl = devUrl || APP_URL;

let mainWindow: BrowserWindow | null = null;

const isAppUrl = (url: string) =>
  devUrl
    ? URL.canParse(url) && new URL(url).origin === new URL(devUrl).origin
    : url.startsWith(APP_URL);

/** Sin barra visible, pero con los atajos de edición y zoom. */
function setMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'editMenu' },
      {
        label: 'Ver',
        submenu: [
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomIn', accelerator: 'CommandOrControl+=', visible: false },
          { role: 'zoomOut' },
          ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const }]),
        ],
      },
    ]),
  );
}

function createWindow(session: Session): void {
  const window = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 900,
    minHeight: 600,
    title: 'Conversor de audio',
    backgroundColor: '#f3f3f3',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#ffffff',
      symbolColor: '#1b1b1b',
      height: 32,
    },
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  mainWindow = window;
  guardClose(window, {
    busy: () => session.getState().phase === 'converting',
    confirm: () => confirmQuit(window),
    cancel: () => session.cancel(),
  });
  window.on('closed', () => {
    mainWindow = null;
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  void window.loadURL(startUrl);
}

function createSession(): Session {
  const binaries = resolveBinaries({
    packaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    projectDir: app.getAppPath(),
  });
  return new Session({
    fs: new NodeFileSystem(),
    prober: new FfprobeProber(binaries.ffprobe),
    converter: new FfmpegConverter(binaries.ffmpeg, {
      suspendProcess,
      resumeProcess,
    }),
    clock: {
      now: () => Date.now(),
      schedule: (callback, delayMs) => {
        const timer = setTimeout(callback, delayMs);
        return () => clearTimeout(timer);
      },
    },
    createId: () => randomUUID().slice(0, 8),
  });
}

function start(): void {
  registerAppScheme();

  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });

  void app.whenReady().then(() => {
    // Empaquetada, Angular va dentro del paquete; en desarrollo, en `dist/` de la raíz.
    serveApp(
      app.isPackaged
        ? join(app.getAppPath(), 'renderer')
        : join(app.getAppPath(), '../../dist/AudioBatch/browser'),
    );
    setMenu();

    const session = createSession();
    registerIpc({ session, window: () => mainWindow, isAppUrl });

    // Antes de salir se matan los FFmpeg en marcha y se borran sus temporales.
    let cleaned = false;
    app.on('before-quit', (event) => {
      if (cleaned) return;
      event.preventDefault();
      void session.shutdown().finally(() => {
        cleaned = true;
        app.quit();
      });
    });

    createWindow(session);
  });

  app.on('window-all-closed', () => app.quit());
}

// `started`: Squirrel está creando o quitando accesos directos al instalar.
if (started || !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  start();
}
