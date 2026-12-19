import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { AppState } from '../../../../shared/ipc-contract';
import { DESKTOP_API } from '../../core/desktop-api';
import { accessibilityViolations } from '../../core/testing/axe';
import { FakeDesktopApi } from '../../core/testing/fake-desktop-api';
import { destination, mediaFile, source } from '../../core/testing/states';
import { Prepare } from './prepare';

describe('Prepare', () => {
  let api: FakeDesktopApi;
  let fixture: ComponentFixture<Prepare>;
  let element: HTMLElement;

  async function publish(changes: Partial<AppState>) {
    api.publish(changes);
    await fixture.whenStable();
  }

  const button = (text: string) =>
    [...element.querySelectorAll('button')].find((item) => item.textContent?.includes(text));

  const checkbox = (text: string) =>
    [...element.querySelectorAll('label')]
      .find((item) => item.textContent?.includes(text))
      ?.querySelector('input') as HTMLInputElement;

  beforeEach(async () => {
    api = new FakeDesktopApi();
    TestBed.configureTestingModule({
      providers: [{ provide: DESKTOP_API, useValue: api }],
    });
    fixture = TestBed.createComponent(Prepare);
    element = fixture.nativeElement;
    document.body.appendChild(element);
    await fixture.whenStable();
  });

  it('desactiva "Convertir" y dice que falta la carpeta de salida', async () => {
    await publish({ source: source() });
    expect(button('Convertir 2 archivos')?.disabled).toBe(true);
    expect(element.textContent).toContain('Falta la carpeta de salida.');
  });

  it('convierte con origen y destino válidos', async () => {
    await publish({ source: source(), destination: destination() });
    button('Convertir 2 archivos')?.click();
    expect(api.calls).toEqual([['start']]);
  });

  it.each([
    ['same-as-source', 'No se puede escribir en la carpeta de origen'],
    ['inside-source', 'no puede estar dentro de la de origen'],
    ['missing', 'La carpeta no existe'],
    ['not-writable', 'No se puede escribir en esta carpeta'],
  ] as const)('explica un destino "%s" y no deja convertir', async (status, message) => {
    await publish({ source: source(), destination: destination({ status }) });
    expect(element.querySelector('app-destination-card [role="alert"]')?.textContent).toContain(
      message,
    );
    expect(button('Convertir 2 archivos')?.disabled).toBe(true);
  });

  it('con un archivo desactiva subcarpetas y estructura', async () => {
    await publish({ source: source({ kind: 'file', files: [mediaFile('Clase01.mp4')] }) });
    expect(checkbox('Incluir subcarpetas').disabled).toBe(true);
    expect(checkbox('Mantener estructura').disabled).toBe(true);
    expect(button('Convertir 1 archivo')).toBeDefined();
  });

  it('muestra el recuento por extensión, los totales y los primeros archivos', async () => {
    const files = ['a.mp4', 'b.mp4', 'c.mkv'].map(mediaFile);
    await publish({ source: source({ files }) });
    expect(element.textContent).toContain('3 archivos encontrados · MP4 2 · MKV 1');
    expect(element.textContent).toContain('2,1 GB · 6 h 13 min');
    expect(element.textContent).toContain('y 1 más…');
  });

  it('avisa del análisis en curso y del origen sin archivos', async () => {
    await publish({ source: source({ scanning: { found: 7 } }) });
    expect(element.textContent).toContain('Analizando… 7 archivos');
    await publish({ source: source({ files: [] }) });
    expect(element.textContent).toContain('No hay vídeos ni audios reconocidos');
  });

  it('envía los cambios de opciones', async () => {
    await publish({ source: source() });
    checkbox('Incluir subcarpetas').click();
    const select = element.querySelector('app-destination-card select') as HTMLSelectElement;
    select.value = 'rename';
    select.dispatchEvent(new Event('change'));
    expect(api.calls).toEqual([
      ['updateSettings', { includeSubfolders: false }],
      ['updateSettings', { onExisting: 'rename' }],
    ]);
  });

  describe('resumen estimado', () => {
    const GB = 1024 ** 3;
    const summaryText = () => element.querySelector('app-convert-card')?.textContent ?? '';

    it('muestra el ahorro y el tamaño desde el original', async () => {
      await publish({
        source: source(),
        destination: destination(),
        estimate: { outputBytes: GB, savedBytes: 3 * GB, seconds: 14400, fitsInDestination: true },
      });
      expect(summaryText()).toContain('~1 GB');
      expect(summaryText()).toContain('desde 4 GB');
      expect(summaryText()).toContain('Ahorro aproximado del 75 % · tiempo estimado 4 h 0 min');
      expect(summaryText()).not.toContain('Puede que no quepa');
    });

    it('avisa de que el resultado ocupa más que el original', async () => {
      await publish({
        source: source(),
        destination: destination(),
        estimate: { outputBytes: 5 * GB, savedBytes: -GB, seconds: 600, fitsInDestination: true },
      });
      expect(summaryText()).toContain('desde 4 GB');
      expect(summaryText()).toContain('Ocupará un 25 % más · tiempo estimado 10 min');
    });

    it('avisa de que puede que no quepa en el destino', async () => {
      await publish({
        source: source(),
        destination: destination(),
        estimate: { outputBytes: GB, savedBytes: GB, seconds: 60, fitsInDestination: false },
      });
      expect(summaryText()).toContain('Puede que no quepa: quedan 412 GB libres en el destino.');
    });

    it('sin estimación no muestra cifras', async () => {
      await publish({ source: source(), destination: destination(), estimate: null });
      expect(element.querySelector('app-convert-card h2')?.textContent).toContain(
        'Resumen estimado',
      );
      expect(summaryText()).not.toContain('~');
      expect(summaryText()).not.toContain('Ahorro aproximado');
    });
  });

  it('no tiene incidencias de accesibilidad', async () => {
    expect(await accessibilityViolations(element)).toEqual([]);
    const files = ['a.mp4', 'b.mp4', 'c.mkv'].map(mediaFile);
    await publish({
      source: source({ files }),
      destination: destination({ status: 'inside-source' }),
    });
    expect(await accessibilityViolations(element)).toEqual([]);
  });
});
