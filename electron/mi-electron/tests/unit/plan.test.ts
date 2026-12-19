import { describe, expect, it } from 'vitest';
import { planTargets, resolveTarget } from '../../src/core/plan';
import { FakeFs } from '../helpers/fakes';

const files = (...paths: string[]) =>
  paths.map((relativePath, index) => ({ id: `f${index}`, relativePath }));

const plan = (paths: string[], keepStructure = true) =>
  planTargets(files(...paths), {
    destination: 'E:\\out',
    keepStructure,
    extension: '.mp3',
  }).map((target) => target.targetPath);

describe('planTargets', () => {
  it('ordena por ruta relativa, sea cual sea el orden de entrada', () => {
    expect(plan(['b.mp4', 'A.mp4'])).toEqual([
      'E:\\out\\A.mp3',
      'E:\\out\\b.mp3',
    ]);
  });

  it('mantiene o no la estructura de carpetas', () => {
    expect(plan(['sub\\a.mp4'])).toEqual(['E:\\out\\sub\\a.mp3']);
    expect(plan(['sub\\a.mp4'], false)).toEqual(['E:\\out\\a.mp3']);
  });

  it('numera los destinos repetidos sin distinguir mayúsculas', () => {
    expect(plan(['clase.mkv', 'Clase.mp4'])).toEqual([
      'E:\\out\\clase.mp3',
      'E:\\out\\Clase (2).mp3',
    ]);
  });

  it('no asigna un número que ya es el destino de otro archivo', () => {
    expect(plan(['a (2).mp4', 'a.mkv', 'a.mp4'])).toEqual([
      'E:\\out\\a (2).mp3',
      'E:\\out\\a.mp3',
      'E:\\out\\a (3).mp3',
    ]);
  });

  it('numera al juntar nombres iguales de subcarpetas distintas', () => {
    expect(plan(['x\\a.mp4', 'y\\a.mp4'], false)).toEqual([
      'E:\\out\\a.mp3',
      'E:\\out\\a (2).mp3',
    ]);
  });
});

describe('resolveTarget', () => {
  const fs = new FakeFs(['D:\\in\\a.mp3', 'E:\\out\\a.mp3']);
  const sources = new Set([fs.identityOf('D:\\in\\a.mp3') as string]);

  const resolve = (
    targetPath: string,
    policy: 'skip' | 'overwrite' | 'rename',
    reserved = new Set<string>(),
  ) =>
    resolveTarget(fs, {
      targetPath,
      stem: targetPath.replace(/\.mp3$/, ''),
      policy,
      sources,
      reserved,
    });

  it.each(['skip', 'overwrite', 'rename'] as const)(
    'nunca escribe sobre un origen (%s)',
    async (policy) => {
      expect(await resolve('D:\\in\\a.mp3', policy)).toEqual({
        action: 'source',
      });
    },
  );

  it('convierte si no existe', async () => {
    expect(await resolve('E:\\out\\b.mp3', 'skip')).toEqual({
      action: 'convert',
      targetPath: 'E:\\out\\b.mp3',
    });
  });

  it('salta o sobrescribe el existente según la política', async () => {
    expect(await resolve('E:\\out\\a.mp3', 'skip')).toEqual({
      action: 'skip',
    });
    expect(await resolve('E:\\out\\a.mp3', 'overwrite')).toEqual({
      action: 'convert',
      targetPath: 'E:\\out\\a.mp3',
    });
  });

  it('renombra al siguiente número libre y no reservado, y lo reserva', async () => {
    const reserved = new Set(['e:\\out\\a (2).mp3']);
    expect(await resolve('E:\\out\\a.mp3', 'rename', reserved)).toEqual({
      action: 'convert',
      targetPath: 'E:\\out\\a (3).mp3',
    });
    expect(reserved.has('e:\\out\\a (3).mp3')).toBe(true);
  });
});
