import { describe, expect, it } from 'vitest';
import type {
  AudioTrack,
  ConversionSettings,
  MediaFile,
} from '../../../../shared/ipc-contract';
import { estimate } from '../../src/core/estimate';
import { DEFAULT_SETTINGS } from '../../src/core/profiles';

const track = (changes: Partial<AudioTrack> = {}): AudioTrack => ({
  index: 1,
  codec: 'aac',
  bitrateKbps: 128,
  isDefault: true,
  ...changes,
});

const media = (changes: Partial<MediaFile> = {}): MediaFile => ({
  id: 'f1',
  relativePath: 'a.mp4',
  name: 'a.mp4',
  kind: 'video',
  sizeBytes: 1000,
  durationSec: 10,
  audio: [track()],
  probeError: null,
  ...changes,
});

const run = (
  files: MediaFile[],
  changes: Partial<ConversionSettings> = {},
  freeBytes: number | null = null,
) =>
  estimate({
    files,
    settings: { ...DEFAULT_SETTINGS, ...changes },
    freeBytes,
  });

describe('estimate: archivos que cuentan', () => {
  it('devuelve null si no hay nada que convertir', () => {
    expect(run([])).toBeNull();
  });

  it('ignora los archivos con error, sin audio o sin duración', () => {
    expect(run([media({ probeError: 'UNREADABLE' })])).toBeNull();
    expect(run([media({ audio: [] })])).toBeNull();
    expect(run([media({ durationSec: null })])).toBeNull();
  });

  it('con copia, ignora los que no admiten copiar', () => {
    const files = [media({ audio: [track({ codec: 'mp3' })] })];
    expect(run(files, { format: 'copy' })).toBeNull();
    expect(run(files, { format: 'mp3' })).not.toBeNull();
  });

  it('los archivos que no cuentan no suman a los bytes de origen', () => {
    const result = run([
      media({ sizeBytes: 3000 }),
      media({ id: 'f2', sizeBytes: 9000, probeError: 'UNREADABLE' }),
    ]);
    expect(result?.savedBytes).toBe(3000 - 160000 / 2);
  });
});

describe('estimate: bytes de salida', () => {
  it('mp3 y similares: duración × bitrate', () => {
    expect(run([media()], { bitrateKbps: 64 })?.outputBytes).toBe(80000);
  });

  it.each(['m4a', 'opus', 'ogg'] as const)(
    '%s también usa duración × bitrate',
    (format) => {
      expect(run([media()], { format, bitrateKbps: 128 })?.outputBytes).toBe(
        160000,
      );
    },
  );

  it('wav: duración × frecuencia × canales × 2', () => {
    const result = run([media()], {
      format: 'wav',
      sampleRateHz: 44100,
      channels: 2,
    });
    expect(result?.outputBytes).toBe(1_764_000);
  });

  it('flac: el 55 % de wav', () => {
    const result = run([media()], {
      format: 'flac',
      sampleRateHz: 44100,
      channels: 2,
    });
    expect(result?.outputBytes).toBe(970_200);
  });

  it('copia: duración × bitrate de la pista elegida', () => {
    const audio = [
      track({ bitrateKbps: 64, isDefault: false }),
      track({ index: 2, codec: 'alac', bitrateKbps: 320, isDefault: true }),
    ];
    expect(run([media({ audio })], { format: 'copy' })?.outputBytes).toBe(
      400_000,
    );
  });

  it('copia sin bitrate conocido: el tamaño del archivo', () => {
    const audio = [track({ codec: 'alac', bitrateKbps: null })];
    const result = run([media({ audio, sizeBytes: 1234 })], {
      format: 'copy',
    });
    expect(result).toMatchObject({ outputBytes: 1234, savedBytes: 0 });
  });

  it('redondea a entero por archivo', () => {
    const result = run([media({ durationSec: 1.23456 })], { bitrateKbps: 64 });
    expect(result?.outputBytes).toBe(9876);
  });

  it('suma los archivos y calcula el ahorro', () => {
    const result = run([
      media({ sizeBytes: 1000 }),
      media({ id: 'f2', sizeBytes: 3000 }),
    ]);
    expect(result).toMatchObject({
      outputBytes: 160000,
      savedBytes: 4000 - 160000,
    });
  });
});

describe('estimate: tiempo', () => {
  it('son los segundos de la duración más larga o la mitad del total', () => {
    const one = run([
      media({ durationSec: 100 }),
      media({ id: 'f2', durationSec: 10 }),
    ]);
    expect(one?.seconds).toBeCloseTo(100 / 120);
    const many = run(
      ['f1', 'f2', 'f3', 'f4'].map((id) => media({ id, durationSec: 100 })),
    );
    expect(many?.seconds).toBeCloseTo(200 / 120);
  });

  it.each([
    ['mp3', 120],
    ['m4a', 70],
    ['opus', 90],
    ['ogg', 60],
    ['flac', 500],
    ['wav', 800],
    ['copy', 1500],
  ] as const)('el factor de %s es %d', (format, factor) => {
    const result = run([media({ durationSec: 300 })], { format });
    expect(result?.seconds).toBeCloseTo(300 / factor);
  });

  it('normalizar divide el factor entre 5', () => {
    const result = run([media({ durationSec: 120 })], { normalize: true });
    expect(result?.seconds).toBeCloseTo(120 / (120 / 5));
  });
});

describe('estimate: espacio', () => {
  it('cabe si no se conoce el espacio libre', () => {
    expect(run([media()], {}, null)?.fitsInDestination).toBe(true);
  });

  it('cabe justo hasta el espacio libre', () => {
    expect(run([media()], {}, 80000)?.fitsInDestination).toBe(true);
    expect(run([media()], {}, 79999)?.fitsInDestination).toBe(false);
  });
});
