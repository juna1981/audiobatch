/** Conversión de una carpeta real con FFmpeg, disco y ffprobe de verdad. */
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FfmpegConverter } from '../../src/adapters/ffmpeg';
import { FfprobeProber } from '../../src/adapters/ffprobe';
import { NodeFileSystem } from '../../src/adapters/file-system';
import { resumeProcess, suspendProcess } from '../../src/adapters/suspend';
import { Session } from '../../src/core/session';
import {
  BINARIES,
  audioStream,
  createAudio,
  createSilentVideo,
  createVideo,
} from '../helpers/fixtures';

/** Carpetas cuyo nombre hace que la ruta pase de 260 caracteres. */
const LONG_FOLDER = join('x'.repeat(100), 'y'.repeat(100), 'z'.repeat(60));

let root: string;
let source: string;
let destination: string;

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)))
    .sort();
}

async function fingerprints(directory: string): Promise<string[]> {
  return Promise.all(
    (await listFiles(directory)).map(async (path) => {
      const data = await readFile(join(directory, path));
      return `${path} ${createHash('sha256').update(data).digest('hex')}`;
    }),
  );
}

function createSession() {
  let id = 0;
  return new Session({
    fs: new NodeFileSystem(),
    prober: new FfprobeProber(BINARIES.ffprobe),
    converter: new FfmpegConverter(BINARIES.ffmpeg, {
      suspendProcess,
      resumeProcess,
    }),
    clock: {
      now: () => Date.now(),
      schedule: (callback, delayMs) => {
        const timer = setTimeout(callback, delayMs);
        return () => clearTimeout(timer);
      },
    },
    createId: () => `i${++id}`,
  });
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'audiobatch-convert-'));
  source = join(root, 'Clases ñandú');
  destination = join(root, 'salida');
  await mkdir(destination);
  await createVideo(join(source, 'Introducción.mp4'));
  await createVideo(join(source, 'repetido.mkv'));
  await createAudio(join(source, 'repetido.mp3'));
  await createSilentVideo(join(source, 'mudo.mp4'));
  await createAudio(join(source, 'sub', 'Lección 2.wav'));
  await writeFile(join(source, 'roto.mp4'), 'esto no es un vídeo');
  await writeFile(join(source, 'apuntes.txt'), 'nada');
  await mkdir(join(source, LONG_FOLDER), { recursive: true });
  // FFmpeg crea el archivo corto y Node lo copia a la ruta larga.
  const short = await createAudio(join(root, 'corto.mp3'));
  await writeFile(
    join(source, LONG_FOLDER, 'profundo.mp3'),
    await readFile(short),
  );
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('conversión de una carpeta real', () => {
  it('genera un audio por original sin tocar los originales', async () => {
    const before = await fingerprints(source);
    const session = createSession();
    await session.selectSource('folder', source);
    await session.selectDestination(destination);
    expect(session.getState().destination?.status).toBe('ok');
    expect(await session.start()).toEqual({ ok: true });
    await session.whenIdle();

    const { batch, source: scanned } = session.getState();
    const name = (fileId: string) =>
      scanned?.files.find((file) => file.id === fileId)?.relativePath;
    expect(
      Object.fromEntries(
        (batch?.tasks ?? []).map((task) => [
          name(task.fileId),
          task.errorCode ?? task.status,
        ]),
      ),
    ).toEqual({
      'Introducción.mp4': 'done',
      'mudo.mp4': 'NO_AUDIO',
      'repetido.mkv': 'done',
      'repetido.mp3': 'done',
      'roto.mp4': 'UNREADABLE',
      [join('sub', 'Lección 2.wav')]: 'done',
      [join(LONG_FOLDER, 'profundo.mp3')]: 'done',
    });

    const outputs = await listFiles(destination);
    expect(outputs).toEqual(
      [
        'Introducción.mp3',
        'repetido (2).mp3',
        'repetido.mp3',
        join('sub', 'Lección 2.mp3'),
        join(LONG_FOLDER, 'profundo.mp3'),
      ].sort(),
    );
    for (const output of outputs) {
      const stream = await audioStream(join(destination, output));
      expect([stream.codec_name, stream.channels]).toEqual(['mp3', 1]);
    }
    expect(await fingerprints(source)).toEqual(before);
  });

  it('rechaza una unión que apunta dentro del origen y no la recorre', async () => {
    const junction = join(root, 'union');
    await symlink(join(source, 'sub'), junction, 'junction');
    await symlink(destination, join(source, 'enlace'), 'junction');
    const session = createSession();
    await session.selectSource('folder', source);
    await session.selectDestination(junction);
    expect(session.getState().destination?.status).toBe('inside-source');
    expect(
      session
        .getState()
        .source?.files.some((file) => file.relativePath.startsWith('enlace')),
    ).toBe(false);
    await rm(join(source, 'enlace'));
  });

  it('al cerrar a mitad no quedan archivos a medias', async () => {
    const long = join(root, 'largo');
    const out = join(root, 'salida-larga');
    await mkdir(out);
    await createAudio(join(long, 'una-hora.wav'), 3600);
    const session = createSession();
    await session.selectSource('folder', long);
    await session.selectDestination(out);
    await session.start();
    while ((await readdir(out)).length === 0) {
      await new Promise((done) => setTimeout(done, 10));
    }
    await session.shutdown();
    expect(await readdir(out)).toEqual([]);
  });
});
