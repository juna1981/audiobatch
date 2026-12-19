/** Ejecuta con el FFmpeg real cada combinación que permite `profiles.ts`. */
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ConversionSettings } from '../../../../shared/ipc-contract';
import { buildFfmpegArgs } from '../../src/core/ffmpeg-args';
import {
  BITRATES,
  CHANNELS,
  DEFAULT_SETTINGS,
  FORMATS,
  SAMPLE_RATES,
  normalizeSettings,
  outputExtension,
} from '../../src/core/profiles';
import { BINARIES, audioStream, createVideo } from '../helpers/fixtures';

const run = promisify(execFile);

const CODECS = {
  mp3: 'mp3',
  m4a: 'aac',
  opus: 'opus',
  ogg: 'vorbis',
  flac: 'flac',
  wav: 'pcm_s16le',
  copy: 'aac',
} as const;

/** Combinaciones distintas que quedan tras normalizar todas las posibles. */
function allowedCombinations(format: string): ConversionSettings[] {
  const unique = new Map<string, ConversionSettings>();
  for (const bitrateKbps of BITRATES) {
    for (const mode of ['cbr', 'vbr'] as const) {
      for (const channels of CHANNELS) {
        for (const sampleRateHz of SAMPLE_RATES) {
          const settings = normalizeSettings({
            ...DEFAULT_SETTINGS,
            format: format as ConversionSettings['format'],
            bitrateKbps,
            mode,
            channels,
            sampleRateHz,
          });
          unique.set(JSON.stringify(settings), settings);
        }
      }
    }
  }
  return [...unique.values()];
}

let directory: string;
let input: string;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'audiobatch-formats-'));
  input = await createVideo(join(directory, 'origen.mp4'));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function convert(
  settings: ConversionSettings,
  name: string,
): Promise<string> {
  const output = join(directory, name + outputExtension(settings.format));
  const args = buildFfmpegArgs({ input, output, streamIndex: 1, settings });
  await run(BINARIES.ffmpeg, args);
  return output;
}

describe.each(FORMATS)('formato %s', (format) => {
  it('convierte todas sus combinaciones permitidas', async () => {
    const failures: string[] = [];
    let index = 0;
    for (const settings of allowedCombinations(format)) {
      const label = `${settings.bitrateKbps} ${settings.mode} ${settings.channels}ch ${settings.sampleRateHz}`;
      try {
        const output = await convert(settings, `${format}-${index++}`);
        const stream = await audioStream(output);
        const actual = [
          stream.codec_name,
          stream.channels,
          Number(stream.sample_rate),
        ];
        // La copia conserva canales (mono) y frecuencia (44,1 kHz) del origen.
        const expected =
          format === 'copy'
            ? [CODECS.copy, 1, 44100]
            : [CODECS[format], settings.channels, settings.sampleRateHz];
        if (String(actual) !== String(expected)) {
          failures.push(`${label}: ${actual} en vez de ${expected}`);
        }
      } catch (error) {
        failures.push(`${label}: ${(error as Error).message.split('\n')[1]}`);
      }
    }
    expect(failures).toEqual([]);
  }, 300_000);
});

describe('normalización de volumen', () => {
  it('termina y respeta la frecuencia elegida', async () => {
    const output = await convert(
      { ...DEFAULT_SETTINGS, normalize: true },
      'normalizado',
    );
    expect((await audioStream(output)).sample_rate).toBe('44100');
  });
});
