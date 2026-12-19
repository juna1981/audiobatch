import { join } from 'node:path';

export interface Binaries {
  ffmpeg: string;
  ffprobe: string;
}

export interface BinariesLocation {
  packaged: boolean;
  /** `process.resourcesPath`, usado en la app empaquetada. */
  resourcesPath: string;
  /** Carpeta del paquete de Electron, usada en desarrollo. */
  projectDir: string;
}

/** Rutas de FFmpeg y ffprobe: `vendor/ffmpeg` en desarrollo, `resources/ffmpeg` empaquetada. */
export function resolveBinaries(location: BinariesLocation): Binaries {
  const directory = location.packaged
    ? join(location.resourcesPath, 'ffmpeg')
    : join(location.projectDir, 'vendor', 'ffmpeg');
  return {
    ffmpeg: join(directory, 'ffmpeg.exe'),
    ffprobe: join(directory, 'ffprobe.exe'),
  };
}
