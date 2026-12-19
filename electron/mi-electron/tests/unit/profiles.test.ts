import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  PRESETS,
  detectPreset,
  formatLimits,
  normalizeSettings,
  outputExtension,
} from '../../src/core/profiles';

const settings = (changes: object) => ({ ...DEFAULT_SETTINGS, ...changes });

describe('profiles', () => {
  it('usa "Voz / clase" como ajuste por defecto', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      format: 'mp3',
      bitrateKbps: 64,
      mode: 'cbr',
      channels: 1,
      sampleRateHz: 44100,
      normalize: false,
      includeSubfolders: true,
      keepStructure: true,
      onExisting: 'skip',
    });
    expect(detectPreset(DEFAULT_SETTINGS)).toBe('voice');
  });

  it('define los cuatro ajustes preparados de FR-011', () => {
    expect(PRESETS.balanced).toMatchObject({
      format: 'mp3',
      bitrateKbps: 128,
      channels: 2,
    });
    expect(PRESETS.high).toMatchObject({
      format: 'mp3',
      bitrateKbps: 256,
      channels: 2,
    });
    expect(PRESETS.copy).toMatchObject({ format: 'copy' });
  });

  it('limita MP3 a 128 kbps a 22,05 kHz', () => {
    const result = normalizeSettings(
      settings({ sampleRateHz: 22050, bitrateKbps: 320 }),
    );
    expect(result.bitrateKbps).toBe(128);
  });

  it('limita M4A mono a 22,05 kHz a 128 kbps, pero no en estéreo', () => {
    const base = { format: 'm4a', sampleRateHz: 22050, bitrateKbps: 256 };
    expect(normalizeSettings(settings(base)).bitrateKbps).toBe(128);
    expect(
      normalizeSettings(settings({ ...base, channels: 2 })).bitrateKbps,
    ).toBe(256);
  });

  it('fuerza Opus a 48 kHz y limita el mono a 256 kbps', () => {
    const result = normalizeSettings(
      settings({ format: 'opus', bitrateKbps: 320, sampleRateHz: 44100 }),
    );
    expect(result).toMatchObject({ sampleRateHz: 48000, bitrateKbps: 256 });
  });

  it('fuerza el modo que admite cada formato', () => {
    expect(
      normalizeSettings(settings({ format: 'm4a', mode: 'vbr' })).mode,
    ).toBe('cbr');
    expect(
      normalizeSettings(settings({ format: 'ogg', mode: 'cbr' })).mode,
    ).toBe('vbr');
    expect(
      normalizeSettings(settings({ format: 'mp3', mode: 'vbr' })).mode,
    ).toBe('vbr');
  });

  it('no permite normalizar al copiar', () => {
    expect(
      normalizeSettings(settings({ format: 'copy', normalize: true }))
        .normalize,
    ).toBe(false);
  });

  it('sustituye los valores no válidos', () => {
    const result = normalizeSettings(
      settings({
        format: 'aiff',
        bitrateKbps: 100,
        mode: 'x',
        channels: 6,
        sampleRateHz: 8000,
        normalize: 'sí',
      }),
    );
    expect(result).toEqual(DEFAULT_SETTINGS);
  });

  it('deduce el ajuste preparado; con copia basta el formato', () => {
    expect(detectPreset(settings({ format: 'copy', bitrateKbps: 320 }))).toBe(
      'copy',
    );
    expect(detectPreset(settings({ bitrateKbps: 128, channels: 2 }))).toBe(
      'balanced',
    );
    expect(detectPreset(settings({ bitrateKbps: 96 }))).toBeNull();
  });

  it('declara lo que no se aplica en cada formato', () => {
    expect(formatLimits('flac')).toMatchObject({ bitrates: [], modes: [] });
    expect(formatLimits('copy')).toMatchObject({
      sampleRates: [],
      channels: [],
      normalize: false,
    });
  });

  it('da la extensión de salida', () => {
    expect(outputExtension('copy')).toBe('.m4a');
    expect(outputExtension('ogg')).toBe('.ogg');
  });
});
