import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveAppFile } from '../../src/window/resolve-app-file';

const root = resolve('C:\\app\\renderer');

describe('resolveAppFile', () => {
  it('sirve los archivos del build', () => {
    expect(resolveAppFile(root, 'app://bundle/main-AB.js')).toBe(
      join(root, 'main-AB.js'),
    );
  });

  it.each(['app://bundle/', 'app://bundle/preparar', 'app://bundle/resumen'])(
    'devuelve index.html para %s',
    (url) => {
      expect(resolveAppFile(root, url)).toBe(join(root, 'index.html'));
    },
  );

  it.each([
    'app://bundle/%2e%2e%2fsecreto.txt',
    'app://bundle/..%5c..%5csecreto.txt',
    'app://otro/index.html',
    'app://bundle/a%00.js',
    'app://bundle/%zz',
  ])('rechaza %s', (url) => {
    expect(resolveAppFile(root, url)).toBeNull();
  });
});
