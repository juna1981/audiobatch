import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { Batch, ConversionTask } from '../../../../shared/ipc-contract';
import { DEFAULT_SETTINGS } from '../../../../shared/profiles';
import { DESKTOP_API } from '../../core/desktop-api';
import { accessibilityViolations } from '../../core/testing/axe';
import { FakeDesktopApi } from '../../core/testing/fake-desktop-api';
import { destination, mediaFile, source } from '../../core/testing/states';
import { Converting } from './converting';

const NAMES = ['a.mp4', 'b.mp4', 'c.mp4', 'd.mp4', 'e.mkv'];

const task = (index: number, changes: Partial<ConversionTask> = {}): ConversionTask => ({
  id: `t${index + 1}`,
  fileId: NAMES[index],
  targetPath: `E:\\Audios\\${NAMES[index]}.mp3`,
  status: 'queued',
  progress: 0,
  processedSec: 0,
  outputBytes: null,
  errorCode: null,
  ...changes,
});

const TASKS = [
  task(0, { status: 'done', progress: 1, processedSec: 7451, outputBytes: 60 * 1024 * 1024 }),
  task(1, { status: 'error', errorCode: 'NO_AUDIO' }),
  task(2, { status: 'converting', progress: 0.82, processedSec: 6110 }),
  task(3, { status: 'converting', progress: 0.35, processedSec: 2482 }),
  task(4),
];

const batch = (changes: Partial<Batch> = {}): Batch => ({
  status: 'running',
  settings: DEFAULT_SETTINGS,
  tasks: TASKS,
  processedSec: 17 * 3600 + 40 * 60,
  totalSec: 38 * 3600 + 10 * 60,
  speed: 18.2,
  etaSec: 8 * 60,
  activeElapsedSec: 600,
  ...changes,
});

describe('Converting', () => {
  let api: FakeDesktopApi;
  let fixture: ComponentFixture<Converting>;
  let element: HTMLElement;

  async function publish(changes: Partial<Batch> = {}) {
    api.publish({ batch: batch(changes) });
    await fixture.whenStable();
  }

  const text = () => element.textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (name: string) =>
    [...element.querySelectorAll('button')].find((item) => item.textContent?.trim() === name);
  const rows = () => [...element.querySelectorAll('tbody tr')] as HTMLTableRowElement[];
  const announcement = () =>
    element.querySelector('[role="status"]')?.textContent?.replace(/\s+/g, ' ').trim();
  const counters = () =>
    Object.fromEntries(
      [...element.querySelectorAll('dl div')].map((item) => [
        item.querySelector('dt')?.textContent?.trim(),
        item.querySelector('dd')?.textContent?.trim(),
      ]),
    );

  beforeEach(async () => {
    // jsdom no implementa los diálogos.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    api = new FakeDesktopApi();
    TestBed.configureTestingModule({
      providers: [{ provide: DESKTOP_API, useValue: api }],
    });
    fixture = TestBed.createComponent(Converting);
    element = fixture.nativeElement;
    document.body.appendChild(element);
    api.publish({
      phase: 'converting',
      source: source({ files: NAMES.map(mediaFile) }),
      destination: destination(),
    });
    await publish();
  });

  afterEach(() => element.remove());

  it('muestra la cabecera, el avance, el tiempo restante y la velocidad', () => {
    expect(element.querySelector('h1')?.textContent).toContain('Convirtiendo… 2 de 5 archivos');
    expect(text()).toContain('MP3 · 64 kbps mono → E:\\Audios');
    expect(text()).toContain('46 % del total · 17 h 40 min de 38 h 10 min procesados');
    expect(text()).toContain('Quedan unos 8 min · 18× tiempo real');
  });

  it('con un minuto restante, lo dice en singular', async () => {
    await publish({ speed: 18, etaSec: 60 });
    expect(text()).toContain('Queda 1 min · 18× tiempo real');
  });

  it('sin velocidad medida, lo dice', async () => {
    await publish({ speed: null, etaSec: null });
    expect(text()).toContain('Calculando el tiempo restante');
  });

  it('cuenta los archivos por estado y los saltados solo si los hay', async () => {
    expect(counters()).toEqual({
      Terminados: '1',
      'En curso': '2',
      'En cola': '1',
      'Con error': '1',
    });
    await publish({ tasks: [...TASKS.slice(0, 4), task(4, { status: 'skipped' })] });
    expect(counters()['Saltados']).toBe('1');
  });

  it('cada estado se dice con texto además del icono', () => {
    const states = rows().map((row) => row.cells[1].textContent?.trim());
    expect(states).toEqual([
      'Listo',
      'Con error: No tiene pista de audio',
      'Convirtiendo · 82 %',
      'Convirtiendo · 35 %',
      'En cola',
    ]);
    expect(element.querySelectorAll('tbody svg[aria-hidden="true"]').length).toBe(5);
    expect(rows()[2].cells[3].textContent).toContain('1:41:50 de 2:04:11');
  });

  it('"Reintentar" reintenta esa tarea y deja el foco en su fila', () => {
    const retry = rows()[1].querySelector('button') as HTMLButtonElement;
    expect(retry.getAttribute('aria-label')).toBe('Reintentar b.mp4');
    retry.click();
    expect(api.calls).toEqual([['retry', 't2']]);
    expect(document.activeElement).toBe(rows()[1]);
  });

  it('pausa, reanuda y cancela', async () => {
    button('Pausar')?.click();
    button('Cancelar')?.click();
    await publish({ status: 'paused' });
    expect(element.querySelector('h1')?.textContent).toContain('En pausa: 2 de 5 archivos');
    expect(rows()[2].cells[1].textContent?.trim()).toBe('En pausa · 82 %');
    expect(button('Pausar')).toBeUndefined();
    button('Reanudar')?.click();
    expect(api.calls).toEqual([['pause'], ['cancel'], ['resume']]);
  });

  it('anuncia los contadores, la pausa y cada error nuevo', async () => {
    expect(announcement()).toBe(
      '2 de 5 archivos procesados, 1 con error. Error en b.mp4: No tiene pista de audio.',
    );
    await publish({ status: 'paused' });
    expect(announcement()).toContain('Conversión en pausa.');
    await publish({
      tasks: [...TASKS.slice(0, 4), task(4, { status: 'error', errorCode: 'DISK_FULL' })],
    });
    expect(announcement()).toContain('2 con error. Error en e.mkv: No queda espacio');
  });

  it('el porcentaje no se anuncia', async () => {
    const before = announcement();
    await publish({ processedSec: 30 * 3600 });
    expect(announcement()).toBe(before);
  });

  it('"Ver registro" muestra las entradas', async () => {
    api.log = [
      { time: 0, taskId: null, level: 'info', message: 'Empieza la conversión' },
      { time: 1000, taskId: 't2', level: 'error', message: 'Error en «b.mp4»' },
    ];
    button('Ver registro')?.click();
    await fixture.whenStable();
    const dialog = element.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    expect(dialog.querySelectorAll('li').length).toBe(2);
    expect(dialog.textContent).toContain('Empieza la conversión');
    expect(dialog.textContent).toContain('Error en «b.mp4»');
  });

  it('avisa si no se puede completar una orden', async () => {
    api.result = { ok: false, error: 'NOT_READY' };
    rows()[1].querySelector('button')?.click();
    await fixture.whenStable();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'revisa la carpeta de salida',
    );
  });

  it('no tiene incidencias de accesibilidad', async () => {
    expect(await accessibilityViolations(element)).toEqual([]);
    button('Ver registro')?.click();
    await fixture.whenStable();
    expect(await accessibilityViolations(element)).toEqual([]);
  });
});
