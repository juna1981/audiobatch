import { describe, expect, it } from 'vitest';
import type {
  ConversionSettings,
  MediaFile,
} from '../../../../shared/ipc-contract';
import { DEFAULT_SETTINGS } from '../../src/core/profiles';
import { BatchQueue } from '../../src/core/queue';
import {
  FakeClock,
  FakeConverter,
  FakeFs,
  flush,
  probeResult,
} from '../helpers/fakes';
import type { QueueLogEntry } from '../../src/core/queue';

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
  const clock = new FakeClock();
  const log: QueueLogEntry[] = [];
  let id = 0;
  const queue = new BatchQueue({
    files,
    sourceRoot: 'D:\\in',
    destination,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    fs,
    converter,
    createId: () => `x${++id}`,
    clock,
    onChange: () => {},
    onLog: (entry) => log.push(entry),
  });
  return { fs, converter, queue, clock, log };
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

const temporaries = (fs: FakeFs) =>
  fs.files().filter((path) => path.endsWith('.audiobatch-part'));

const three = () => [media('a.mp4'), media('b.mp4'), media('c.mp4')];

describe('BatchQueue: pausa y cancelación', () => {
  it('al pausar suspende lo que está en curso y no arranca archivos nuevos', async () => {
    const { queue, converter } = setup(three());
    void queue.run();
    await flush();
    queue.pause();
    expect(queue.snapshot().status).toBe('paused');
    expect(converter.running.map((child) => child.suspended)).toEqual([
      true,
      true,
    ]);
    // Un proceso que ya había acabado al pausar no deja sitio a otro.
    converter.running[0].succeed();
    await flush();
    expect(converter.processes.length).toBe(2);
    expect(statuses(queue)).toEqual(['done', 'converting', 'queued']);
    await queue.stop();
  });

  it('al reanudar continúa sin repetir lo ya convertido', async () => {
    const { queue, converter } = setup(three());
    const done = queue.run();
    await flush();
    queue.pause();
    queue.resume();
    expect(queue.snapshot().status).toBe('running');
    expect(converter.running.map((child) => child.suspended)).toEqual([
      false,
      false,
    ]);
    await finishAll(converter);
    await done;
    expect(converter.processes.length).toBe(3);
  });

  it('pausar antes de que arranque FFmpeg lo retiene hasta reanudar', async () => {
    const { queue, converter } = setup(three());
    const done = queue.run();
    queue.pause();
    await flush();
    expect(converter.processes).toEqual([]);
    queue.resume();
    await finishAll(converter);
    await done;
    expect(statuses(queue)).toEqual(['done', 'done', 'done']);
  });

  it('cancelar en marcha conserva lo terminado y borra lo que está a medias', async () => {
    const { queue, converter, fs } = setup(three());
    void queue.run();
    await flush();
    converter.running[0].succeed();
    await flush();
    await queue.stop();
    expect(fs.files().filter((path) => path.startsWith('E:'))).toEqual([
      'E:\\out\\a.mp3',
    ]);
    expect(converter.processes.slice(1).every((child) => child.killed)).toBe(
      true,
    );
  });

  it('cancelar en pausa mata los procesos suspendidos y no deja restos', async () => {
    const { queue, converter, fs } = setup(three());
    void queue.run();
    await flush();
    queue.pause();
    await queue.stop();
    expect(converter.processes.map((child) => child.killed)).toEqual([
      true,
      true,
    ]);
    expect(temporaries(fs)).toEqual([]);
  });

  it('cancelar una sobrescritura deja intacto el archivo anterior', async () => {
    const { queue, fs } = setup([media('a.mp4')], { onExisting: 'overwrite' }, [
      'E:\\out\\a.mp3',
    ]);
    const before = fs.identityOf('E:\\out\\a.mp3');
    void queue.run();
    await flush();
    await queue.stop();
    expect(fs.identityOf('E:\\out\\a.mp3')).toBe(before);
    expect(temporaries(fs)).toEqual([]);
  });
});

describe('BatchQueue: reintento', () => {
  it('"all-failed" vuelve a convertir solo los que fallaron', async () => {
    const { queue, converter } = setup(three());
    const done = queue.run();
    await flush();
    converter.running[0].fail();
    await finishAll(converter);
    await done;
    expect(queue.retry('all-failed')).toBe(true);
    expect(queue.snapshot().tasks[0]).toMatchObject({
      status: 'queued',
      progress: 0,
      errorCode: null,
    });
    const again = queue.run();
    expect(queue.snapshot().status).toBe('running');
    await finishAll(converter);
    await again;
    expect(statuses(queue)).toEqual(['done', 'done', 'done']);
    expect(converter.processes.length).toBe(4);
  });

  it('con el lote en marcha, el reintentado entra al quedar un hueco', async () => {
    const { queue, converter } = setup(three());
    const done = queue.run();
    await flush();
    converter.running[0].fail();
    await flush();
    queue.retry('t1');
    await flush();
    expect(converter.running.length).toBe(2);
    await finishAll(converter);
    await done;
    expect(statuses(queue)).toEqual(['done', 'done', 'done']);
  });

  it('no reintenta una tarea que no ha fallado ni una que no existe', async () => {
    const { queue, converter } = setup([media('a.mp4')]);
    const done = queue.run();
    await finishAll(converter);
    await done;
    expect(queue.retry('t1')).toBe(false);
    expect(queue.retry('t9')).toBe(false);
    expect(queue.retry('all-failed')).toBe(false);
  });

  it('al renombrar, el reintento no gasta un número nuevo', async () => {
    const { queue, converter } = setup(
      [media('a.mp4')],
      { onExisting: 'rename' },
      ['E:\\out\\a.mp3'],
    );
    const done = queue.run();
    await flush();
    converter.running[0].fail();
    await done;
    queue.retry('t1');
    const again = queue.run();
    await finishAll(converter);
    await again;
    expect(queue.snapshot().tasks[0].targetPath).toBe('E:\\out\\a (2).mp3');
  });
});

describe('BatchQueue: velocidad y tiempo', () => {
  const long = () => [
    media('a.mp4', { durationSec: 100 }),
    media('b.mp4', { durationSec: 100 }),
  ];

  it('mide la velocidad y el tiempo restante sin contar las pausas', async () => {
    const { queue, converter, clock } = setup(long());
    void queue.run();
    await flush();
    expect(queue.snapshot()).toMatchObject({ speed: null, etaSec: null });
    clock.advance(10_000);
    converter.running[0].progress({ processedSec: 30, speed: 3 });
    converter.running[1].progress({ processedSec: 30, speed: 3 });
    expect(queue.snapshot()).toMatchObject({
      activeElapsedSec: 10,
      speed: 6,
    });
    expect(queue.snapshot().etaSec).toBeCloseTo(140 / 6);

    queue.pause();
    clock.advance(60_000);
    expect(queue.snapshot()).toMatchObject({ activeElapsedSec: 10, speed: 6 });
    queue.resume();
    clock.advance(5_000);
    expect(queue.snapshot()).toMatchObject({ activeElapsedSec: 15, speed: 4 });
    await queue.stop();
  });

  it('lo que no se convierte no infla la velocidad', async () => {
    const { queue, converter, clock } = setup([
      media('a.mp4', { audio: [], durationSec: 1000 }),
      media('b.mp4', { durationSec: 100 }),
    ]);
    void queue.run();
    await flush();
    clock.advance(10_000);
    converter.running[0].progress({ processedSec: 20, speed: 2 });
    expect(queue.snapshot()).toMatchObject({ processedSec: 1020, speed: 2 });
    await queue.stop();
  });

  it('activeElapsedSec se acumula al reintentar, sin el tiempo detenido', async () => {
    const { queue, converter, clock } = setup([media('a.mp4')]);
    const done = queue.run();
    await flush();
    clock.advance(4_000);
    converter.running[0].fail();
    await done;
    clock.advance(100_000);
    expect(queue.snapshot()).toMatchObject({
      activeElapsedSec: 4,
      etaSec: null,
    });
    queue.retry('all-failed');
    const again = queue.run();
    await flush();
    clock.advance(6_000);
    converter.running[0].succeed();
    await again;
    expect(queue.snapshot().activeElapsedSec).toBe(10);
  });
});

describe('BatchQueue: registro', () => {
  it('anota el fallo con las últimas líneas de FFmpeg', async () => {
    const { queue, converter, log } = setup([media('a.mp4')]);
    const done = queue.run();
    await flush();
    converter.running[0].fail('línea uno\nInvalid data found');
    await done;
    expect(log.map((entry) => [entry.taskId, entry.level])).toEqual([
      ['t1', 'info'],
      ['t1', 'error'],
    ]);
    expect(log[1].message).toContain('a.mp4');
    expect(log[1].message).toContain('Invalid data found');
  });

  it('anota los terminados y los saltados', async () => {
    const { queue, converter, log } = setup(
      [media('a.mp4'), media('b.mp4')],
      {},
      ['E:\\out\\a.mp3'],
    );
    const done = queue.run();
    await finishAll(converter);
    await done;
    expect(log.map((entry) => entry.message)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Saltado «a.mp4»'),
        expect.stringContaining('Terminado «b.mp4»'),
      ]),
    );
  });
});
