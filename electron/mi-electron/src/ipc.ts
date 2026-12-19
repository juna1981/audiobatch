/** Manejadores de las órdenes del renderer (contracts/ipc.md). */
import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { win32 } from 'node:path';
import {
  IPC_CHANNELS,
  type CommandError,
  type CommandResult,
  type SaveReportResult,
} from '../../../shared/ipc-contract';
import * as dialogs from './adapters/dialogs';
import type { Session } from './core/session';
import { parseSettingsChanges } from './core/settings-changes';

export interface IpcOptions {
  session: Session;
  window: () => BrowserWindow | null;
  /** Si la URL es la de la propia aplicación. */
  isAppUrl: (url: string) => boolean;
}

const failure = (error: CommandError): CommandResult => ({ ok: false, error });

export function registerIpc({ session, window, isAppUrl }: IpcOptions): void {
  const isTrusted = (event: IpcMainInvokeEvent) =>
    event.sender === window()?.webContents &&
    isAppUrl(event.senderFrame?.url ?? '');

  const command = (
    channel: string,
    run: (...args: unknown[]) => Promise<CommandResult>,
  ) => {
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      if (!isTrusted(event)) return failure('INVALID_ARGUMENT');
      try {
        return await run(...args);
      } catch (error) {
        console.error(channel, error);
        return failure('IO_ERROR');
      }
    });
  };

  /** Orden que primero pide una ruta con un selector. */
  const pick = (
    channel: string,
    ask: (parent: BrowserWindow) => Promise<string | null>,
    use: (path: string) => Promise<CommandResult>,
  ) => {
    command(channel, async () => {
      const parent = window();
      if (!parent || session.getState().phase !== 'preparing') {
        return failure('WRONG_PHASE');
      }
      const path = await ask(parent);
      return path ? use(path) : { ok: true };
    });
  };

  ipcMain.handle(IPC_CHANNELS.getState, (event) => {
    if (!isTrusted(event)) throw new Error('Emisor no permitido');
    return session.getState();
  });

  ipcMain.handle(IPC_CHANNELS.getLog, (event) => {
    if (!isTrusted(event)) throw new Error('Emisor no permitido');
    return session.getLog();
  });

  pick(IPC_CHANNELS.chooseSourceFolder, dialogs.chooseSourceFolder, (path) =>
    session.selectSource('folder', path),
  );
  pick(IPC_CHANNELS.chooseSourceFile, dialogs.chooseSourceFile, (path) =>
    session.selectSource('file', path),
  );
  pick(IPC_CHANNELS.chooseDestination, dialogs.chooseDestination, (path) =>
    session.selectDestination(path),
  );

  command(IPC_CHANNELS.updateSettings, async (value) => {
    const changes = parseSettingsChanges(value);
    return changes
      ? session.updateSettings(changes)
      : failure('INVALID_ARGUMENT');
  });
  command(IPC_CHANNELS.start, () => session.start());
  command(IPC_CHANNELS.reset, () => session.reset());
  command(IPC_CHANNELS.pause, () => session.pause());
  command(IPC_CHANNELS.resume, () => session.resume());
  command(IPC_CHANNELS.cancel, async () => {
    const parent = window();
    if (!parent || session.getState().phase !== 'converting') {
      return failure('WRONG_PHASE');
    }
    return (await dialogs.confirmCancel(parent))
      ? session.cancel()
      : { ok: true };
  });
  command(IPC_CHANNELS.retry, async (target) =>
    typeof target === 'string'
      ? session.retry(target)
      : failure('INVALID_ARGUMENT'),
  );
  command(IPC_CHANNELS.openOutputFolder, async () => {
    const folder = session.outputFolder();
    if (!folder) return failure('WRONG_PHASE');
    return (await dialogs.openFolder(folder))
      ? { ok: true }
      : failure('IO_ERROR');
  });
  command(IPC_CHANNELS.saveReport, async (): Promise<SaveReportResult> => {
    const parent = window();
    const folder = session.outputFolder();
    if (!parent || !folder) return { ok: false, error: 'WRONG_PHASE' };
    const path = await dialogs.chooseReportPath(
      parent,
      win32.join(folder, session.reportName()),
    );
    return path ? session.saveReport(path) : { ok: true, saved: false };
  });

  session.subscribe((state) => {
    const target = window();
    if (target && !target.isDestroyed()) {
      target.webContents.send(IPC_CHANNELS.stateChanged, state);
    }
  });
}
