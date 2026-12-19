import type { Configuration } from 'webpack';

import { rules } from './webpack.rules';
import { plugins } from './webpack.plugins';

export const mainConfig: Configuration = {
  /**
   * This is the main entry point for your application, it's the first file
   * that runs in the main process.
   */
  entry: './src/main.ts',
  // Put your normal webpack config below here
  module: {
    rules,
  },
  plugins,
  // Binario nativo: se copia al paquete tal cual (forge.config.mts).
  externals: { koffi: 'commonjs koffi' },
  resolve: {
    extensions: ['.js', '.ts', '.json'],
  },
};
