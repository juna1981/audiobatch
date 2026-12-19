import { describe, expect, it } from 'vitest';
import type {
  ConversionSettings,
  MediaFile,
} from '../../../../shared/ipc-contract';
import { DEFAULT_SETTINGS } from '../../src/core/profiles';
import { BatchQueue } from '../../src/core/queue';
import { FakeConverter, FakeFs, flush, probeResult } from '../helpers/fakes';

const media = (name: string, changes: Partial<MediaFile> = {}): MediaFile => ({
  id: name,
  relativePath: name,
  name,
  kind: 'video',
  sizeBytes: 1000,
  durationSec: 10,
  audio: probeResult().audio,
  probeError: null,
  ...changes,
});

function setup(
  files: MediaFile[],
  settings: Partial<ConversionSettings> = {},
  existing: string[] = [],
  destination = 'E:\\out',
) {
  const fs = new FakeFs(
    [...files.map((file) => `D:\\in\\${file.relativePath}`), ...existing],
    ['E:\\out'],
  );
  const converter = new FakeConverter(fs);
  let id = 0;
  const queue = new BatchQueue({
    files,
    sourceRoot: 'D:\\in',
    destination,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    fs,
    converter,
    createId: () => `x${++id}`,
    onChange: () => {},
  });
  return { fs, converter, queue };
}

const statuses = (queue: BatchQueue) =>
  queue.snapshot().tasks.map((task) => task.status);

/** Termina bien cada conversión en cuanto arranca. */
async function finishAll(converter: FakeConverter): Promise<void> {
  await flush();
  while (converter.running.length) {
    converter.running[0].succeed();
    await flush();
  }
}

describe('BatchQueue', () => {
  it('convierte dos a la vez y recorre los estados', async () => {
    const { queue, converter } = setup([
      media('a.mp4'),
      media('b.mp4'),
      media('c.mp4'),
    ]);
    const done = queue.run();
    await flush();
    expect(statuses(queue)).toEqual(['converting', 'converting', 'queued']);
    expect(queue.snapshot().status).toBe('running');

    converter.running[0].succeed(321);
    await flush();
    expect(statuses(queue)).toEqual(['done', 'converting', 'converting']);
    expect(queue.snapshot().tasks[0]).toMatchObject({
      progress: 1,
      outputBytes: 321,
    });

    await finishAll(converter);
    await done;
    expect(statuses(queue)).toEqual(['done', 'done', 'done']);
    expect(queue.snapshot().status).toBe('finished');
  });

  it('escribe en un temporal y renombra al terminar', async () => {
    const { queue, converter, fs } = setup([media('a.mp4')]);
    const done = queue.run();
    await flush();
    const temporary = converter.running[0].output;
    expect(temporary).toMatch(/^E:\\out\\a\.mp3\.x\d+\.audiobatch-part$/);
    expect(fs.has('E:\\out\\a.mp3')).toBe(false);

    await finishAll(converter);
    await done;
    expect(fs.has('E:\\out\\a.mp3')).toBe(true);
    expect(fs.has(temporary)).toBe(false);
  });

  it('actualiza el avance del archivo y del lote', async () => {
    const { queue, converter } = setup([media('a.mp4'), media('b.mp4')]);
    const done = queue.run();
    await flush();
    converter.running[0].progress({ processedSec: 5, speed: 3 });
    expect(queue.snapshot().tasks[0].progress).toBe(0.5);
    expect(queue.snapshot()).toMatchObject({ processedSec: 5, totalSec: 20 });
    await finishAll(converter);
    await done;
    expect(queue.snapshot().processedSec).toBe(20);
  });

  it('un fallo borra el temporal y no detiene el resto', async () => {
    const { queue, converter, fs } = setup([media('a.mp4'), media('b.mp4')]);
    const done = queue.run();
    await flush();
    const failed = converter.running[0];
    failed.fail('Invalid data found when processing input');
    await finishAll(converter);
    await done;
    expect(queue.snapshot().tasks[0]).toMatchObject({
      status: 'error',
      errorCode: 'UNREADABLE',
    });
    expect(statuses(queue)[1]).toBe('done');
    expect(fs.has(failed.output)).toBe(false);
    expect(fs.has('E:\\out\\a.mp3')).toBe(false);
  });

  it('al fallar una sobrescritura, el archivo anterior sigue intacto', async () => {
    const { queue, converter, fs } = setup(
      [media('a.mp4')],
      { onExisting: 'overwrite' },
      ['E:\\out\\a.mp3'],
    );
    const before = fs.identityOf('E:\\out\\a.mp3');
    const done = queue.run();
    await flush();
    converter.running[0].fail();
    await done;
    expect(fs.identityOf('E:\\out\\a.mp3')).toBe(before);
  });

  it('marca los errores previos sin lanzar FFmpeg', async () => {
    const { queue, converter, fs } = setup([
      media('a.mp4', { audio: [] }),
      media('b.mp4', { probeError: 'UNREADABLE' }),
      media('c.mp4'),
      media('d.mp4'),
      media('e.mp4', { sizeBytes: 5 }),
    ]);
    fs.delete('D:\\in\\c.mp4');
    fs.makeUnreadable('D:\\in\\d.mp4');
    await queue.run();
    expect(queue.snapshot().tasks.map((task) => task.errorCode)).toEqual([
      'NO_AUDIO',
      'UNREADABLE',
      'SOURCE_MISSING',
      'ACCESS_DENIED',
      // Ha cambiado desde el análisis.
      'SOURCE_MISSING',
    ]);
    expect(converter.processes).toEqual([]);
  });

  it.each([
    ['mp3', '.mp3'],
    ['m4a', '.m4a'],
    ['opus', '.opus'],
    ['ogg', '.ogg'],
    ['flac', '.flac'],
    ['wav', '.wav'],
    ['copy', '.m4a'],
  ] as const)('la extensión de %s es %s', (format, extension) => {
    const { queue } = setup([media('a.mp4')], { format });
    expect(queue.snapshot().tasks[0].targetPath).toBe(`E:\\out\\a${extension}`);
  });

  it('con copia, marca como incompatibles las pistas que no son AAC ni ALAC', async () => {
    const { queue, converter } = setup(
      [
        media('a.mp4', {
          audio: [
            { index: 1, codec: 'mp3', bitrateKbps: 128, isDefault: true },
          ],
        }),
      ],
      { format: 'copy' },
    );
    await queue.run();
    expect(queue.snapshot().tasks[0]).toMatchObject({
      status: 'error',
      errorCode: 'COPY_INCOMPATIBLE',
    });
    expect(converter.processes).toEqual([]);
  });

  it('con copia, convierte las pistas AAC sin cambiar nada', async () => {
    const { queue, converter } = setup([media('a.mp4')], { format: 'copy' });
    const done = queue.run();
    await finishAll(converter);
    await done;
    expect(statuses(queue)).toEqual(['done']);
    expect(converter.processes[0].args).toContain('copy');
  });

  it('sin audio se informa NO_AUDIO antes que COPY_INCOMPATIBLE', async () => {
    const { queue } = setup([media('a.mp4', { audio: [] })], {
      format: 'copy',
    });
    await queue.run();
    expect(queue.snapshot().tasks[0].errorCode).toBe('NO_AUDIO');
  });

  it('usa la pista predeterminada para el mapeo', async () => {
    const { queue, converter } = setup([
      media('a.mp4', {
        audio: [
          { index: 1, codec: 'aac', bitrateKbps: 128, isDefault: false },
          { index: 2, codec: 'aac', bitrateKbps: 128, isDefault: true },
        ],
      }),
    ]);
    const done = queue.run();
    await finishAll(converter);
    await done;
    expect(converter.processes[0].args).toContain('0:2');
  });

  it('salta los que ya existen', async () => {
    const { queue, converter } = setup([media('a.mp4')], {}, [
      'E:\\out\\a.mp3',
    ]);
    await queue.run();
    expect(statuses(queue)).toEqual(['skipped']);
    expect(converter.processes).toEqual([]);
  });

  it('no escribe sobre un original aunque se pida sobrescribir', async () => {
    const { queue, converter } = setup(
      [media('a.mp3', { kind: 'audio' })],
      { onExisting: 'overwrite' },
      [],
      'D:\\in',
    );
    await queue.run();
    expect(queue.snapshot().tasks[0].errorCode).toBe('TARGET_IS_SOURCE');
    expect(converter.processes).toEqual([]);
  });

  it('crea las subcarpetas de destino', async () => {
    const { queue, converter, fs } = setup([media('sub\\a.mp4')]);
    const done = queue.run();
    await finishAll(converter);
    await done;
    expect(fs.has('E:\\out\\sub\\a.mp3')).toBe(true);
  });

  it('borra los restos de una ejecución anterior del mismo destino', async () => {
    const rest = 'E:\\out\\a.mp3.viejo.audiobatch-part';
    const other = 'E:\\out\\b.mp3.viejo.audiobatch-part';
    const { queue, converter, fs } = setup([media('a.mp4')], {}, [rest, other]);
    const done = queue.run();
    await finishAll(converter);
    await done;
    expect(fs.has(rest)).toBe(false);
    expect(fs.has(other)).toBe(true);
  });

  it('dos tareas en curso nunca renombran al mismo destino', async () => {
    const { queue, converter, fs } = setup(
      [media('a.mkv'), media('a.mp4')],
      { onExisting: 'rename' },
      ['E:\\out\\a.mp3', 'E:\\out\\a (2).mp3'],
    );
    const done = queue.run();
    await finishAll(converter);
    await done;
    const targets = queue.snapshot().tasks.map((task) => task.targetPath);
    expect(new Set(targets).size).toBe(2);
    expect(targets).not.toContain('E:\\out\\a.mp3');
    targets.forEach((target) => expect(fs.has(target)).toBe(true));
  });

  it('no pisa un archivo aparecido durante la conversión si la política es saltar', async () => {
    const { queue, converter, fs } = setup([media('a.mp4')]);
    const done = queue.run();
    await flush();
    fs.addFile('E:\\out\\a.mp3');
    const appeared = fs.identityOf('E:\\out\\a.mp3');
    converter.running[0].succeed();
    await done;
    expect(statuses(queue)).toEqual(['skipped']);
    expect(fs.identityOf('E:\\out\\a.mp3')).toBe(appeared);
  });

  it('stop mata los procesos y borra sus temporales', async () => {
    const { queue, converter, fs } = setup([
      media('a.mp4'),
      media('b.mp4'),
      media('c.mp4'),
    ]);
    void queue.run();
    await flush();
    await queue.stop();
    expect(converter.processes.map((child) => child.killed)).toEqual([
      true,
      true,
    ]);
    expect(fs.files().filter((path) => path.startsWith('E:'))).toEqual([]);
  });
});
