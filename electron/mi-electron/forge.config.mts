import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { AutoUnpackNativesPlugin } from '@electron-forge/plugin-auto-unpack-natives';
import { WebpackPlugin } from '@electron-forge/plugin-webpack';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';
import { existsSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { mainConfig } from './webpack.main.config';
import { rules } from './webpack.rules';

const RENDERER_BUILD = resolve('../../dist/AudioBatch/browser');
const FFMPEG_DIR = resolve('vendor/ffmpeg');
/** Dependencias que webpack deja fuera y hay que copiar tal cual. */
const EXTERNAL_MODULES = ['koffi', '@koromix/koffi-win32-x64'];

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    extraResource: [FFMPEG_DIR],
  },
  rebuildConfig: {},
  makers: [new MakerSquirrel({})],
  hooks: {
    prePackage: async () => {
      if (!existsSync(join(RENDERER_BUILD, 'index.html'))) {
        throw new Error(
          'Falta el build de Angular: ejecuta `npm run build` en la raíz.',
        );
      }
      if (!existsSync(join(FFMPEG_DIR, 'ffmpeg.exe'))) {
        throw new Error('Falta FFmpeg: ejecuta `npm run fetch:ffmpeg`.');
      }
    },
    packageAfterCopy: async (_config, buildPath) => {
      await cp(RENDERER_BUILD, join(buildPath, 'renderer'), {
        recursive: true,
      });
      for (const name of EXTERNAL_MODULES) {
        await cp(
          resolve('node_modules', name),
          join(buildPath, 'node_modules', name),
          { recursive: true },
        );
      }
    },
  },
  plugins: [
    new AutoUnpackNativesPlugin({}),
    new WebpackPlugin({
      mainConfig,
      // El cliente de recarga hace `require('events')` y un preload con sandbox no puede.
      devServer: { hot: false, client: false, liveReload: false },
      // Angular compila el renderer; Forge solo compila el preload (research.md §1).
      renderer: {
        config: {
          module: { rules },
          resolve: { extensions: ['.js', '.ts'] },
        },
        entryPoints: [
          {
            name: 'main_window',
            preload: {
              js: './src/preload.ts',
            },
          },
        ],
      },
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;
