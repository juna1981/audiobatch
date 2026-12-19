/** Genera con FFmpeg audios y vídeos cortos para las pruebas. */
import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';
import { resolveBinaries } from '../../src/adapters/binaries';

const run = promisify(execFile);

export const BINARIES = resolveBinaries({
  packaged: false,
  resourcesPath: '',
  projectDir: resolve(__dirname, '../..'),
});

const sine = (seconds: number) => [
  '-f',
  'lavfi',
  '-i',
  `sine=frequency=440:sample_rate=44100:duration=${seconds}`,
];

async function generate(path: string, args: string[]): Promise<string> {
  await mkdir(dirname(path), { recursive: true });
  await run(BINARIES.ffmpeg, ['-v', 'error', '-y', ...args, path]);
  return path;
}

/** Audio de prueba; el códec lo decide la extensión. */
export function createAudio(path: string, seconds = 1): Promise<string> {
  return generate(path, sine(seconds));
}

/** Vídeo MP4 o MKV con audio AAC. */
export function createVideo(path: string, seconds = 1): Promise<string> {
  return generate(path, [
    '-f',
    'lavfi',
    '-i',
    `testsrc=size=160x120:rate=10:duration=${seconds}`,
    ...sine(seconds),
    '-c:v',
    'mpeg4',
    '-c:a',
    'aac',
    '-shortest',
  ]);
}

/** Vídeo sin pista de audio. */
export function createSilentVideo(path: string, seconds = 1): Promise<string> {
  return generate(path, [
    '-f',
    'lavfi',
    '-i',
    `testsrc=size=160x120:rate=10:duration=${seconds}`,
    '-c:v',
    'mpeg4',
  ]);
}

export interface StreamInfo {
  codec_name: string;
  channels: number;
  sample_rate: string;
}

/** Primer flujo de audio según ffprobe. */
export async function audioStream(path: string): Promise<StreamInfo> {
  const { stdout } = await run(BINARIES.ffprobe, [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_streams',
    '-select_streams',
    'a:0',
    path,
  ]);
  return (JSON.parse(stdout) as { streams: StreamInfo[] }).streams[0];
}
