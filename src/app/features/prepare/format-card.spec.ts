import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ConversionSettings } from '../../../../shared/ipc-contract';
import { DEFAULT_SETTINGS, PRESETS } from '../../../../shared/profiles';
import { DESKTOP_API } from '../../core/desktop-api';
import { accessibilityViolations } from '../../core/testing/axe';
import { FakeDesktopApi } from '../../core/testing/fake-desktop-api';
import { FormatCard } from './format-card';

describe('FormatCard', () => {
  let api: FakeDesktopApi;
  let fixture: ComponentFixture<FormatCard>;
  let element: HTMLElement;

  async function publish(settings: Partial<ConversionSettings>) {
    api.publish({ settings: { ...DEFAULT_SETTINGS, ...settings } });
    await fixture.whenStable();
  }

  const preset = (text: string) =>
    [...element.querySelectorAll('button')].find((item) => item.textContent?.includes(text));

  const field = (name: string) =>
    element.querySelector(`[data-field="${name}"]`) as HTMLSelectElement & HTMLInputElement;

  const radio = (value: string) =>
    element.querySelector(`input[name="mode"][value="${value}"]`) as HTMLInputElement;

  /** Cambia un select como lo haría una persona: asigna el valor y despacha los eventos. */
  function choose(name: string, value: string) {
    const select = field(name);
    select.value = value;
    select.dispatchEvent(new Event('input'));
    select.dispatchEvent(new Event('change'));
  }

  beforeEach(async () => {
    api = new FakeDesktopApi();
    TestBed.configureTestingModule({
      providers: [{ provide: DESKTOP_API, useValue: api }],
    });
    fixture = TestBed.createComponent(FormatCard);
    element = fixture.nativeElement;
    document.body.appendChild(element);
    await fixture.whenStable();
  });

  it('marca el ajuste preparado que coincide con los ajustes', async () => {
    await publish(PRESETS.balanced);
    expect(preset('Equilibrado')?.getAttribute('aria-pressed')).toBe('true');
    expect(preset('Voz / clase')?.getAttribute('aria-pressed')).toBe('false');
    expect(preset('Alta calidad')?.getAttribute('aria-pressed')).toBe('false');
    expect(preset('Copiar audio')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('no marca ningún ajuste preparado si los ajustes no coinciden', async () => {
    await publish({ format: 'wav' });
    const pressed = [...element.querySelectorAll('button')].map((item) =>
      item.getAttribute('aria-pressed'),
    );
    expect(pressed).toEqual(['false', 'false', 'false', 'false']);
  });

  it('"Alta calidad" aplica el ajuste preparado completo', async () => {
    await publish({});
    preset('Alta calidad')?.click();
    expect(api.calls).toEqual([['updateSettings', PRESETS.high]]);
  });

  it('"Copiar audio" envía solo el formato copia', async () => {
    await publish({});
    preset('Copiar audio')?.click();
    expect(api.calls).toEqual([['updateSettings', { format: 'copy' }]]);
  });

  it.each([
    ['al arrancar', {}, ['mp3', '64', '1', '44100']],
    ['con "Alta calidad"', PRESETS.high, ['mp3', '256', '2', '44100']],
    ['con Opus', { format: 'opus', sampleRateHz: 48000 }, ['opus', '64', '1', '48000']],
  ] as const)('los selects muestran los ajustes %s', async (_case, settings, expected) => {
    await publish(settings);
    const names = ['format', 'bitrateKbps', 'channels', 'sampleRateHz'];
    expect(names.map((name) => field(name).value)).toEqual(expected);
  });

  it('un select envía su valor como número', async () => {
    await publish({});
    choose('bitrateKbps', '256');
    choose('channels', '2');
    choose('sampleRateHz', '48000');
    expect(api.calls).toEqual([
      ['updateSettings', { bitrateKbps: 256 }],
      ['updateSettings', { channels: 2 }],
      ['updateSettings', { sampleRateHz: 48000 }],
    ]);
  });

  it('el select de formato envía el texto del formato', async () => {
    await publish({});
    choose('format', 'opus');
    expect(api.calls).toEqual([['updateSettings', { format: 'opus' }]]);
  });

  it('el radio y el checkbox envían su cambio', async () => {
    await publish({});
    radio('vbr').click();
    field('normalize').click();
    expect(api.calls).toEqual([
      ['updateSettings', { mode: 'vbr' }],
      ['updateSettings', { normalize: true }],
    ]);
  });

  it('con FLAC desactiva bitrate, modo y normalización no disponible', async () => {
    await publish({ format: 'flac' });
    expect(field('bitrateKbps').disabled).toBe(true);
    expect(radio('cbr').disabled).toBe(true);
    expect(radio('vbr').disabled).toBe(true);
    expect(field('normalize').disabled).toBe(false);
    expect(field('sampleRateHz').disabled).toBe(false);
  });

  it('con Opus solo deja 48 kHz y el modo ya no restringe', async () => {
    await publish({ format: 'opus', sampleRateHz: 48000 });
    expect(field('bitrateKbps').disabled).toBe(false);
    expect(radio('cbr').disabled).toBe(false);
    const rates = [...field('sampleRateHz').options].map((option) => option.disabled);
    expect(rates).toEqual([true, true, false]);
  });

  it('desactiva los bitrates por encima del máximo de la combinación', async () => {
    await publish({ format: 'mp3', sampleRateHz: 22050, bitrateKbps: 64 });
    const options = [...field('bitrateKbps').options];
    expect(options.find((option) => option.value === '128')?.disabled).toBe(false);
    expect(options.find((option) => option.value === '192')?.disabled).toBe(true);
  });

  it('con copia desactiva todos los ajustes de audio', async () => {
    await publish({ format: 'copy' });
    expect(field('format').disabled).toBe(false);
    expect(field('bitrateKbps').disabled).toBe(true);
    expect(field('channels').disabled).toBe(true);
    expect(field('sampleRateHz').disabled).toBe(true);
    expect(field('normalize').disabled).toBe(true);
    expect(radio('cbr').disabled).toBe(true);
    expect(radio('vbr').disabled).toBe(true);
  });

  it('muestra la nota sobre la calidad de la voz', () => {
    expect(element.textContent).toContain('58 MB por cada 2 horas');
  });

  it('no tiene incidencias de accesibilidad', async () => {
    expect(await accessibilityViolations(element)).toEqual([]);
    await publish({ format: 'copy' });
    expect(await accessibilityViolations(element)).toEqual([]);
  });
});
