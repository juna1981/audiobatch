/** Expone al renderer únicamente la API de `shared/ipc-contract.ts`. */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import {
  IPC_CHANNELS,
  type AppState,
  type AudioBatchApi,
} from '../../../shared/ipc-contract';

const api: AudioBatchApi = {
  getState: () => ipcRenderer.invoke(IPC_CHANNELS.getState),
  chooseSourceFolder: () => ipcRenderer.invoke(IPC_CHANNELS.chooseSourceFolder),
  chooseSourceFile: () => ipcRenderer.invoke(IPC_CHANNELS.chooseSourceFile),
  chooseDestination: () => ipcRenderer.invoke(IPC_CHANNELS.chooseDestination),
  updateSettings: (changes) =>
    ipcRenderer.invoke(IPC_CHANNELS.updateSettings, changes),
  start: () => ipcRenderer.invoke(IPC_CHANNELS.start),
  pause: () => ipcRenderer.invoke(IPC_CHANNELS.pause),
  resume: () => ipcRenderer.invoke(IPC_CHANNELS.resume),
  cancel: () => ipcRenderer.invoke(IPC_CHANNELS.cancel),
  retry: (target) => ipcRenderer.invoke(IPC_CHANNELS.retry, target),
  reset: () => ipcRenderer.invoke(IPC_CHANNELS.reset),
  openOutputFolder: () => ipcRenderer.invoke(IPC_CHANNELS.openOutputFolder),
  saveReport: () => ipcRenderer.invoke(IPC_CHANNELS.saveReport),
  getLog: () => ipcRenderer.invoke(IPC_CHANNELS.getLog),
  onStateChanged: (callback) => {
    const listener = (_event: IpcRendererEvent, state: AppState) =>
      callback(state);
    ipcRenderer.on(IPC_CHANNELS.stateChanged, listener);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.stateChanged, listener);
    };
  },
};

contextBridge.exposeInMainWorld('audioBatch', api);
