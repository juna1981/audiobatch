/** Pausa y cancelación con la sesión, el disco y FFmpeg reales (quickstart, 6 y 7). */
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FfmpegConverter } from '../../src/adapters/ffmpeg';
import { FfprobeProber } from '../../src/adapters/ffprobe';
import { NodeFileSystem } from '../../src/adapters/file-system';
import { resumeProcess, suspendProcess } from '../../src/adapters/suspend';
import type { ConverterPort } from '../../src/core/ports';
import { Session } from '../../src/core/session';
import { BINARIES, createAudio } from '../helpers/fixtures';

const delay = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** `-re` lee a velocidad real, para que dé tiempo a pausar y cancelar. */
function realTime(converter: ConverterPort): ConverterPort {
  return {
    start: (args, onProgress) => converter.start(['-re', ...args], onProgress),
  };
}

describe('control del lote con FFmpeg', () => {
  let root: string;
  let output: string;
  let session: Session;
  let id = 0;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'audiobatch-control-'));
    output = join(root, 'salida');
    await mkdir(output);
    await createAudio(join(root, 'origen', 'a.wav'), 6);
    await createAudio(join(root, 'origen', 'b.wav'), 6);
    session = new Session({
      fs: new NodeFileSystem(),
      prober: new FfprobeProber(BINARIES.ffprobe),
      converter: realTime(
        new FfmpegConverter(BINARIES.ffmpeg, { suspendProcess, resumeProcess }),
      ),
      clock: {
        now: () => Date.now(),
        schedule: (callback, delayMs) => {
          const timer = setTimeout(callback, delayMs);
          return () => clearTimeout(timer);
        },
      },
      createId: () => `x${++id}`,
    });
    await session.selectSource('folder', join(root, 'origen'));
    await session.selectDestination(output);
  });

  afterEach(async () => {
    await session.shutdown();
    await rm(root, { recursive: true, force: true });
  });

  const processed = () => session.getState().batch?.processedSec ?? 0;

  it('en pausa no avanza y al reanudar termina', async () => {
    await session.start();
    await delay(2000);
    await session.pause();
    await delay(300);
    const frozen = processed();
    expect(frozen).toBeGreaterThan(0);
    await delay(1500);
    expect(processed()).toBe(frozen);

    await session.resume();
    await session.whenIdle();
    expect(session.getState().phase).toBe('summary');
    expect((await readdir(output)).sort()).toEqual(['a.mp3', 'b.mp3']);
  }, 30_000);

  it('cancelar en pausa no deja restos ni toca el archivo que había', async () => {
    const previous = join(output, 'a.mp3');
    await writeFile(previous, 'archivo anterior');
    await session.updateSettings({ onExisting: 'overwrite' });
    await session.start();
    await delay(2000);
    await session.pause();

    const before = Date.now();
    expect(await session.cancel()).toEqual({ ok: true });
    expect(Date.now() - before).toBeLessThan(2000);
    expect(session.getState().phase).toBe('preparing');
    expect(await readdir(output)).toEqual(['a.mp3']);
    expect(await readFile(previous, 'utf8')).toBe('archivo anterior');
  }, 30_000);
});
