import { InjectionToken } from '@angular/core';
import type { AudioBatchApi } from '../../../shared/ipc-contract';

declare global {
  interface Window {
    audioBatch: AudioBatchApi;
  }
}

/** La API que expone el preload de Electron. */
export const DESKTOP_API = new InjectionToken<AudioBatchApi>('DESKTOP_API', {
  providedIn: 'root',
  factory: () => window.audioBatch,
});
