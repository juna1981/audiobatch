import {
  afterNextRender,
  Component,
  effect,
  ElementRef,
  inject,
  Injector,
  viewChild,
} from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import type { AppPhase } from '../../shared/ipc-contract';
import { AppStore } from './core/app-store';

const ROUTES: Record<AppPhase, string> = {
  preparing: '/preparar',
  converting: '/convirtiendo',
  summary: '/resumen',
};

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  private readonly injector = inject(Injector);
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
  private firstScreen = true;

  constructor() {
    const store = inject(AppStore);
    const router = inject(Router);
    effect(() => {
      void router.navigateByUrl(ROUTES[store.phase()], { replaceUrl: true });
    });
  }

  /** Al cambiar de pantalla, el foco pasa a su encabezado. */
  protected onScreenChange(): void {
    if (this.firstScreen) {
      this.firstScreen = false;
      return;
    }
    afterNextRender(() => this.main().nativeElement.querySelector<HTMLElement>('h1')?.focus(), {
      injector: this.injector,
    });
  }
}
