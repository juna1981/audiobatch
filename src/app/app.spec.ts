import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { EMPTY_STATE } from './core/app-store';
import { DESKTOP_API } from './core/desktop-api';
import { accessibilityViolations } from './core/testing/axe';
import { FakeDesktopApi } from './core/testing/fake-desktop-api';
import { destination, source } from './core/testing/states';

describe('App', () => {
  let api: FakeDesktopApi;

  async function render() {
    const fixture = TestBed.createComponent(App);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    return fixture;
  }

  beforeEach(() => {
    api = new FakeDesktopApi();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: DESKTOP_API, useValue: api }],
    });
  });

  it('muestra la pantalla que corresponde a la fase', async () => {
    const fixture = await render();
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/preparar');

    api.publish({
      phase: 'converting',
      source: source(),
      destination: destination(),
      batch: {
        status: 'running',
        settings: EMPTY_STATE.settings,
        tasks: [],
        processedSec: 0,
        totalSec: 0,
        speed: null,
        etaSec: null,
        activeElapsedSec: 0,
      },
    });
    await fixture.whenStable();
    expect(router.url).toBe('/convirtiendo');

    api.publish({ phase: 'summary' });
    await fixture.whenStable();
    expect(router.url).toBe('/resumen');
  });

  it('lleva el foco al encabezado al cambiar de pantalla', async () => {
    const fixture = await render();
    api.publish({ phase: 'summary' });
    await fixture.whenStable();
    expect(document.activeElement?.textContent).toContain('Conversión terminada');
  });

  it('no tiene incidencias de accesibilidad', async () => {
    const fixture = await render();
    expect(await accessibilityViolations(fixture.nativeElement)).toEqual([]);
  });
});
