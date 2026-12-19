import { describe, expect, it } from 'vitest';
import { validateDestination } from '../../src/core/paths';
import { FakeFs } from '../helpers/fakes';

const fs = new FakeFs(
  ['D:\\Clases\\a.mp4'],
  ['D:\\Clases\\sub\\mas', 'D:\\Clases-audio', 'E:\\salida\\protegida'],
);
fs.addAlias('X:\\', 'D:\\Clases');
fs.addAlias('E:\\union', 'D:\\Clases\\sub');
fs.makeReadOnly('E:\\salida\\protegida');

const folder = { kind: 'folder', rootPath: 'D:\\Clases' } as const;
const file = { kind: 'file', rootPath: 'D:\\Clases' } as const;

describe('validateDestination con origen carpeta', () => {
  it.each([
    ['D:\\Clases', 'same-as-source'],
    ['d:\\clases\\', 'same-as-source'],
    ['X:\\', 'same-as-source'],
    ['D:\\Clases\\sub', 'inside-source'],
    ['D:\\Clases\\sub\\mas', 'inside-source'],
    ['E:\\union', 'inside-source'],
    ['X:\\sub', 'inside-source'],
    ['D:\\Clases-audio', 'ok'],
    ['D:\\', 'ok'],
    ['E:\\salida', 'ok'],
    ['E:\\no-existe', 'missing'],
    ['D:\\Clases\\a.mp4', 'missing'],
    ['E:\\salida\\protegida', 'not-writable'],
  ])('%s → %s', async (path, status) => {
    expect(await validateDestination(fs, path, folder)).toBe(status);
  });
});

describe('validateDestination con origen archivo', () => {
  it.each([
    ['D:\\Clases', 'same-as-source'],
    ['X:\\', 'same-as-source'],
    ['D:\\Clases\\sub', 'ok'],
    ['D:\\', 'ok'],
  ])('%s → %s', async (path, status) => {
    expect(await validateDestination(fs, path, file)).toBe(status);
  });
});

describe('validateDestination sin origen', () => {
  it('solo comprueba que exista y se pueda escribir', async () => {
    expect(await validateDestination(fs, 'D:\\Clases', null)).toBe('ok');
    expect(await validateDestination(fs, 'E:\\no-existe', null)).toBe(
      'missing',
    );
  });
});
