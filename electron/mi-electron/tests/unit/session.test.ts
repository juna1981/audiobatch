import { describe, expect, it } from 'vitest';
import type { AppState } from '../../../../shared/ipc-contract';
import { ProbeError } from '../../src/core/errors';
import { Session } from '../../src/core/session';
import {
  FakeClock,
  FakeConverter,
  FakeFs,
  FakeProber,
  flush,
  probeResult,
} from '../helpers/fakes';

function setup() {
  const fs = new FakeFs(
    [
      'D:\\in\\b.mp4',
      'D:\\in\\a.mp3',
      'D:\\in\\notas.txt',
      'D:\\in\\sub\\c.mkv',
    ],
    ['E:\\out'],
  );
  const prober = new FakeProber();
  const converter = new FakeConverter(fs);
  const clock = new FakeClock();
  let id = 0;
  const session = new Session({
    fs,
    prober,
    converter,
    clock,
    createId: () => `x${++id}`,
  });
  const seen: AppState[] = [];
  session.subscribe((state) => seen.push(state));
  return { fs, prober, converter, clock, session, seen };
}

async function finishAll(converter: FakeConverter): Promise<void> {
  await flush();
  while (converter.running.length) {
    converter.running[0].succeed();
    await flush();
  }
}

async function ready() {
  const context = setup();
  await context.session.selectSource('folder', 'D:\\in');
  await context.session.selectDestination('E:\\out');
  return context;
}

describe('Session: estado y avisos', () => {
  it('empieza en preparación, sin nada elegido', () => {
    expect(setup().session.getState()).toMatchObject({
      phase: 'preparing',
      source: null,
      destination: null,
      estimate: null,
      batch: null,
      settings: { format: 'mp3', bitrateKbps: 64 },
    });
  });

  it('avisa de cada cambio hasta que se da de baja', async () => {
    const { session, seen } = setup();
    let count = 0;
    const unsubscribe = session.subscribe(() => count++);
    await session.updateSettings({ keepStructure: false });
    unsubscribe();
    await session.updateSettings({ keepStructure: true });
    expect(count).toBe(1);
    expect(seen.map((state) => state.settings.keepStructure)).toEqual([
      false,
      true,
    ]);
  });

  it('agrupa los avisos de la conversión cada 500 ms como máximo', async () => {
    const { session, converter, clock, seen } = await ready();
    await session.start();
    await flush();
    clock.advance(500);
    seen.length = 0;
    clock.advance(500);
    converter.running[0].progress({ processedSec: 1, speed: 1 });
    converter.running[0].progress({ processedSec: 2, speed: 1 });
    converter.running[0].progress({ processedSec: 3, speed: 1 });
    expect(seen.length).toBe(1);
    clock.advance(499);
    expect(seen.length).toBe(1);
    clock.advance(1);
    expect(seen.length).toBe(2);
    expect(seen[1].batch?.tasks[0].processedSec).toBe(3);
    await session.shutdown();
  });
});

describe('Session: origen y destino', () => {
  it('analiza la carpeta, ordena y suma totales', async () => {
    const { session } = setup();
    await session.selectSource('folder', 'D:\\in');
    const { source } = session.getState();
    expect(source).toMatchObject({
      kind: 'folder',
      rootPath: 'D:\\in',
      scanning: null,
      totalBytes: 3000,
      totalDurationSec: 30,
    });
    expect(source?.files.map((file) => file.relativePath)).toEqual([
      'a.mp3',
      'b.mp4',
      'sub\\c.mkv',
    ]);
    expect(source?.files.map((file) => file.kind)).toEqual([
      'audio',
      'video',
      'video',
    ]);
  });

  it('con un archivo, la carpeta raíz es la que lo contiene', async () => {
    const { session } = setup();
    await session.selectSource('file', 'D:\\in\\b.mp4');
    expect(session.getState().source).toMatchObject({
      kind: 'file',
      path: 'D:\\in\\b.mp4',
      rootPath: 'D:\\in',
      files: [{ name: 'b.mp4', relativePath: 'b.mp4' }],
    });
  });

  it('un archivo de tipo no reconocido no da nada que convertir', async () => {
    const { session } = setup();
    await session.selectSource('file', 'D:\\in\\notas.txt');
    await session.selectDestination('E:\\out');
    expect(session.getState().source?.files).toEqual([]);
    expect(await session.start()).toEqual({ ok: false, error: 'NOT_READY' });
  });

  it('guarda el motivo si un análisis falla', async () => {
    const { session, prober } = setup();
    prober.results.set('a.mp3', new ProbeError('ACCESS_DENIED'));
    prober.results.set('b.mp4', new Error('roto'));
    await session.selectSource('folder', 'D:\\in');
    expect(
      session.getState().source?.files.map((file) => file.probeError),
    ).toEqual(['ACCESS_DENIED', 'UNREADABLE', null]);
  });

  it('no deja empezar mientras analiza', async () => {
    const { session, prober } = setup();
    await session.selectDestination('E:\\out');
    prober.hold = true;
    const scanning = session.selectSource('folder', 'D:\\in');
    await flush();
    expect(session.getState().source?.scanning).toEqual({ found: 0 });
    expect(await session.start()).toEqual({ ok: false, error: 'NOT_READY' });
    prober.release();
    await scanning;
  });

  it('un origen nuevo cancela el análisis en curso', async () => {
    const { session, prober } = setup();
    prober.hold = true;
    const first = session.selectSource('folder', 'D:\\in');
    await flush();
    const second = session.selectSource('file', 'D:\\in\\b.mp4');
    await flush();
    prober.release();
    await Promise.all([first, second]);
    expect(session.getState().source).toMatchObject({
      kind: 'file',
      scanning: null,
      totalBytes: 1000,
    });
  });

  it('vuelve a analizar al cambiar "Incluir subcarpetas"', async () => {
    const { session } = await ready();
    await session.updateSettings({ includeSubfolders: false });
    expect(session.getState().source?.files.length).toBe(2);
  });

  it('revalida el destino al cambiar de origen', async () => {
    const { session } = setup();
    await session.selectDestination('D:\\in\\sub');
    expect(session.getState().destination?.status).toBe('ok');
    await session.selectSource('folder', 'D:\\in');
    expect(session.getState().destination?.status).toBe('inside-source');
    await session.selectSource('file', 'D:\\in\\b.mp4');
    expect(session.getState().destination?.status).toBe('ok');
  });

  it('muestra la unidad y el espacio libre del destino', async () => {
    const { session } = setup();
    await session.selectDestination('E:\\out');
    expect(session.getState().destination).toEqual({
      path: 'E:\\out',
      driveLabel: 'Unidad E:',
      freeBytes: 1_000_000_000,
      status: 'ok',
    });
  });

  it('revalida el destino justo antes de empezar', async () => {
    const { session, fs, converter } = await ready();
    fs.delete('E:\\out');
    expect(await session.start()).toEqual({ ok: false, error: 'NOT_READY' });
    expect(session.getState().destination?.status).toBe('missing');
    expect(converter.processes).toEqual([]);
  });
});

describe('Session: lote', () => {
  it('pasa a convertir y, al terminar, al resumen', async () => {
    const { session, converter } = await ready();
    expect(await session.start()).toEqual({ ok: true });
    expect(session.getState().phase).toBe('converting');
    await finishAll(converter);
    await session.whenIdle();
    expect(session.getState()).toMatchObject({
      phase: 'summary',
      batch: { status: 'finished' },
    });
  });

  it('solo admite cada orden en su fase', async () => {
    const { session } = await ready();
    const wrongPhase = { ok: false, error: 'WRONG_PHASE' };
    expect(await session.reset()).toEqual(wrongPhase);
    await session.start();
    expect(await session.start()).toEqual(wrongPhase);
    expect(await session.selectSource('folder', 'D:\\in')).toEqual(wrongPhase);
    expect(await session.selectDestination('E:\\out')).toEqual(wrongPhase);
    expect(await session.updateSettings({ keepStructure: false })).toEqual(
      wrongPhase,
    );
    await session.shutdown();
  });

  it('no empieza dos lotes con dos órdenes seguidas', async () => {
    const { session, converter } = await ready();
    const results = await Promise.all([session.start(), session.start()]);
    expect(results.filter((result) => result.ok).length).toBe(1);
    await flush();
    expect(converter.processes.length).toBe(2);
    await session.shutdown();
  });

  it('reset conserva destino y ajustes, sin origen', async () => {
    const { session, converter } = await ready();
    await session.updateSettings({ onExisting: 'rename' });
    await session.start();
    await finishAll(converter);
    await session.whenIdle();
    expect(await session.reset()).toEqual({ ok: true });
    expect(session.getState()).toMatchObject({
      phase: 'preparing',
      source: null,
      batch: null,
      destination: { path: 'E:\\out', status: 'ok' },
      settings: { onExisting: 'rename' },
    });
  });
});

describe('Session: estimación', () => {
  it('es null sin origen y mientras analiza', async () => {
    const { session, prober } = setup();
    prober.hold = true;
    const scanning = session.selectSource('folder', 'D:\\in');
    await flush();
    expect(session.getState().estimate).toBeNull();
    prober.release();
    await scanning;
    expect(session.getState().estimate).not.toBeNull();
  });

  it('se recalcula al elegir archivos', async () => {
    const { session } = setup();
    await session.selectSource('file', 'D:\\in\\b.mp4');
    expect(session.getState().estimate).toMatchObject({
      outputBytes: 80000,
      savedBytes: -79000,
      fitsInDestination: true,
    });
  });

  it('se recalcula al cambiar los ajustes', async () => {
    const { session } = await ready();
    expect(session.getState().estimate?.outputBytes).toBe(240000);
    await session.updateSettings({ bitrateKbps: 128 });
    expect(session.getState().estimate?.outputBytes).toBe(480000);
  });

  it('se recalcula al elegir destino y compara con su espacio libre', async () => {
    const { session, prober } = setup();
    prober.results.set('b.mp4', probeResult(1_000_000));
    await session.selectSource('file', 'D:\\in\\b.mp4');
    expect(session.getState().estimate?.fitsInDestination).toBe(true);
    await session.selectDestination('E:\\out');
    expect(session.getState().estimate).toMatchObject({
      outputBytes: 8_000_000_000,
      fitsInDestination: false,
    });
  });

  it('sin destino válido no compara con el espacio libre', async () => {
    const { session, prober } = setup();
    prober.results.set('b.mp4', probeResult(1_000_000));
    await session.selectSource('file', 'D:\\in\\b.mp4');
    await session.selectDestination('D:\\in');
    expect(session.getState().destination?.status).toBe('same-as-source');
    expect(session.getState().estimate?.fitsInDestination).toBe(true);
  });

  it('se borra al quitar el origen', async () => {
    const { session, converter } = await ready();
    await session.start();
    await finishAll(converter);
    await session.whenIdle();
    await session.reset();
    expect(session.getState().estimate).toBeNull();
  });
});
