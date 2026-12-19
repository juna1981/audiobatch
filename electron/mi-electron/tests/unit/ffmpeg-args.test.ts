import { describe, expect, it } from 'vitest';
import { buildFfmpegArgs } from '../../src/core/ffmpeg-args';
import { DEFAULT_SETTINGS } from '../../src/core/profiles';
import type { ConversionSettings } from '../../../../shared/ipc-contract';

const args = (changes: Partial<ConversionSettings> = {}, streamIndex = 1) =>
  buildFfmpegArgs({
    input: 'C:\\in\\a.mp4',
    output: 'C:\\out\\a.x.audiobatch-part',
    streamIndex,
    settings: { ...DEFAULT_SETTINGS, ...changes },
  });

/** Los argumentos entre `-map_metadata 0` y `-f`: los propios del audio. */
const audioArgs = (changes: Partial<ConversionSettings>) => {
  const all = args(changes);
  return all.slice(all.indexOf('-map_metadata') + 2, all.indexOf('-f'));
};

describe('buildFfmpegArgs', () => {
  it('construye la orden completa por defecto', () => {
    expect(args()).toEqual([
      '-hide_banner',
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-progress',
      'pipe:1',
      '-nostats',
      '-i',
      'C:\\in\\a.mp4',
      '-map',
      '0:1',
      '-vn',
      '-sn',
      '-dn',
      '-map_metadata',
      '0',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '64k',
      '-ar',
      '44100',
      '-ac',
      '1',
      '-f',
      'mp3',
      'C:\\out\\a.x.audiobatch-part',
    ]);
  });

  it('usa la pista elegida', () => {
    expect(args({}, 3)).toContain('0:3');
  });

  it.each([
    [{ format: 'mp3', mode: 'vbr', bitrateKbps: 128 }, 'libmp3lame -q:a 5'],
    [{ format: 'm4a', bitrateKbps: 96 }, 'aac -b:a 96k'],
    [{ format: 'opus', bitrateKbps: 96 }, 'libopus -b:a 96k -vbr off'],
    [{ format: 'opus', mode: 'vbr' }, 'libopus -b:a 64k -vbr on'],
    [{ format: 'ogg', mode: 'vbr', bitrateKbps: 320 }, 'libvorbis -q:a 9'],
    [{ format: 'flac' }, 'flac'],
    [{ format: 'wav' }, 'pcm_s16le -rf64 auto'],
  ] as const)('codifica %o', (changes, expected) => {
    expect(audioArgs(changes).join(' ')).toBe(
      `-c:a ${expected} -ar 44100 -ac 1`,
    );
  });

  it('copia sin recodificar, sin frecuencia, canales ni filtros', () => {
    expect(audioArgs({ format: 'copy', normalize: true })).toEqual([
      '-c:a',
      'copy',
    ]);
  });

  it('añade la normalización antes de la frecuencia', () => {
    expect(audioArgs({ normalize: true }).join(' ')).toContain(
      '-af loudnorm=I=-16:TP=-1.5:LRA=11 -ar 44100',
    );
  });

  it.each([
    ['m4a', 'ipod'],
    ['copy', 'ipod'],
    ['opus', 'opus'],
    ['ogg', 'ogg'],
    ['flac', 'flac'],
    ['wav', 'wav'],
  ] as const)('usa el contenedor de %s', (format, container) => {
    const all = args({ format });
    expect(all[all.indexOf('-f') + 1]).toBe(container);
  });
});
