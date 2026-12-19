import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { Batch, ConversionTask, MediaFile } from '../../../../shared/ipc-contract';
import { DEFAULT_SETTINGS } from '../../../../shared/profiles';
import { DESKTOP_API } from '../../core/desktop-api';
import { accessibilityViolations } from '../../core/testing/axe';
import { FakeDesktopApi } from '../../core/testing/fake-desktop-api';
import { destination, mediaFile, source } from '../../core/testing/states';
import { Summary } from './summary';

const MIB = 1024 ** 2;
const GIB = 1024 ** 3;

const file = (name: string, sizeBytes: number): MediaFile => ({ ...mediaFile(name), sizeBytes });

const FILES = [
  file('a.mp4', GIB),
  file('b.mp4', 512 * MIB),
  file('c.mp4', 9 * GIB),
  file('d.mkv', 3 * GIB),
  file('e.mkv', 4 * GIB),
];

const task = (index: number, changes: Partial<ConversionTask> = {}): ConversionTask => ({
  id: `t${index + 1}`,
  fileId: FILES[index].id,
  targetPath: `E:\\Audios\\${FILES[index].name}.mp3`,
  status: 'done',
  progress: 1,
  processedSec: 0,
  outputBytes: null,
  errorCode: null,
  ...changes,
});

/** a y b convertidos; c con error sin pista; d saltado; e con error de disco. */
const TASKS = [
  task(0, { outputBytes: 512 * MIB }),
  task(1, { outputBytes: 512 * MIB }),
  task(2, { status: 'error', errorCode: 'NO_AUDIO' }),
  task(3, { status: 'skipped' }),
  task(4, { status: 'error', errorCode: 'DISK_FULL' }),
];

const batch = (changes: Partial<Batch> = {}): Batch => ({
  status: 'finished',
  settings: DEFAULT_SETTINGS,
  tasks: TASKS,
  processedSec: 0,
  totalSec: 0,
  speed: null,
  etaSec: null,
  activeElapsedSec: 3725,
  ...changes,
});

describe('Summary', () => {
  let api: FakeDesktopApi;
  let fixture: ComponentFixture<Summary>;
  let element: HTMLElement;

  const text = () => element.textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (name: string) =>
    [...element.querySelectorAll('button')].find((item) => item.textContent?.trim() === name);
  const counters = () =>
    Object.fromEntries(
      [...element.querySelectorAll('dl div')].map((item) => [
        item.querySelector('dt')?.textContent?.trim(),
        item.querySelector('dd')?.textContent?.trim(),
      ]),
    );
  const errors = () =>
    [...element.querySelectorAll('li > span')].map((item) => item.textContent?.trim());
  const announcement = () =>
    element.querySelector('[role="status"]')?.textContent?.replace(/\s+/g, ' ').trim();

  async function publish(changes: Partial<Batch> = {}) {
    api.publish({ batch: batch(changes) });
    await fixture.whenStable();
  }

  beforeEach(async () => {
    api = new FakeDesktopApi();
    TestBed.configureTestingModule({
      providers: [{ provide: DESKTOP_API, useValue: api }],
    });
    fixture = TestBed.createComponent(Summary);
    element = fixture.nativeElement;
    document.body.appendChild(element);
    api.publish({
      phase: 'summary',
      source: source({ files: FILES }),
      destination: destination(),
    });
    await publish();
  });

  afterEach(() => element.remove());

  it('muestra el encabezado enfocable y las cifras de archivos y tiempo', () => {
    const heading = element.querySelector('h1');
    expect(heading?.textContent).toContain('Conversión terminada');
    expect(heading?.getAttribute('tabindex')).toBe('-1');
    expect(counters()).toEqual(
      expect.objectContaining({
        Convertidos: '2',
        Saltados: '1',
        'Con error': '2',
        'Tiempo empleado': '1 h 2 min',
      }),
    );
  });

  it('suma los tamaños solo de los archivos convertidos y dice el ahorro', () => {
    expect(counters()).toEqual(
      expect.objectContaining({
        'Tamaño original': '1,5 GB',
        'Tamaño final': '1 GB',
        Diferencia: 'Ahorro de 512 MB',
      }),
    );
  });

  it('dice el aumento cuando el resultado ocupa más', async () => {
    await publish({
      tasks: [task(0, { outputBytes: (3 * GIB) / 2 }), task(1, { outputBytes: 512 * MIB })],
    });
    expect(counters()['Diferencia']).toBe('Ocupa 512 MB más');
  });

  it('sin archivos convertidos no muestra tamaños', async () => {
    await publish({ tasks: [task(2, { status: 'error', errorCode: 'NO_AUDIO' })] });
    expect(counters()['Tamaño original']).toBeUndefined();
    expect(counters()['Tamaño final']).toBeUndefined();
    expect(counters()['Diferencia']).toBeUndefined();
    expect(counters()['Convertidos']).toBe('0');
  });

  it('muestra formato, carpeta de origen y carpeta de salida', () => {
    expect(text()).toContain('MP3 · 64 kbps mono');
    expect(text()).toContain('Carpeta de origen: D:\\Clases');
    expect(text()).toContain('Carpeta de salida: E:\\Audios');
  });

  it('lista cada error con su archivo y su motivo', () => {
    expect(text()).toContain('Errores');
    expect(errors()).toEqual([
      'c.mp4: No tiene pista de audio',
      'e.mkv: No queda espacio en el disco de destino',
    ]);
  });

  it('sin errores no muestra el bloque de errores', async () => {
    await publish({ tasks: [TASKS[0], TASKS[1], TASKS[3]] });
    expect(element.querySelector('h2')).toBeNull();
    expect(button('Reintentar todos')).toBeUndefined();
  });

  it('"Reintentar" de cada archivo reintenta esa tarea', () => {
    const retry = element.querySelector(
      'button[aria-label="Reintentar c.mp4"]',
    ) as HTMLButtonElement;
    expect(retry).not.toBeNull();
    retry.click();
    expect(api.calls).toEqual([['retry', 't3']]);
  });

  it('"Reintentar todos" reintenta los fallidos', () => {
    button('Reintentar todos')?.click();
    expect(api.calls).toEqual([['retry', 'all-failed']]);
  });

  it('"Abrir carpeta de salida" abre la carpeta', () => {
    button('Abrir carpeta de salida')?.click();
    expect(api.calls).toEqual([['openOutputFolder']]);
  });

  it('"Nueva conversión" vuelve a empezar', () => {
    button('Nueva conversión')?.click();
    expect(api.calls).toEqual([['reset']]);
  });

  it('tras guardar el informe, lo confirma en la región de estado', async () => {
    expect(element.querySelector('[role="status"]')).not.toBeNull();
    expect(announcement()).toBe('');
    api.saveResult = { ok: true, saved: true };
    button('Guardar informe (CSV)')?.click();
    await fixture.whenStable();
    expect(api.calls).toEqual([['saveReport']]);
    expect(announcement()).toBe('Informe guardado');
  });

  it('si se cancela el guardado, no dice que se guardó', async () => {
    api.saveResult = { ok: true, saved: false };
    button('Guardar informe (CSV)')?.click();
    await fixture.whenStable();
    expect(announcement()).toBe('');
  });

  it('si el informe no se puede guardar, lo dice con una alerta', async () => {
    api.saveResult = { ok: false, error: 'IO_ERROR' };
    button('Guardar informe (CSV)')?.click();
    await fixture.whenStable();
    expect(announcement()).toBe('');
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'No se ha podido completar la acción',
    );
  });

  it('no tiene incidencias de accesibilidad', async () => {
    expect(await accessibilityViolations(element)).toEqual([]);
    api.result = { ok: false, error: 'NOT_READY' };
    button('Reintentar todos')?.click();
    await fixture.whenStable();
    expect(await accessibilityViolations(element)).toEqual([]);
  });
});
