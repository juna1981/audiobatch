import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-progress-bar',
  template: `<div class="fill" [style.width.%]="percent()"></div>`,
  styles: `
    :host {
      display: block;
      height: 8px;
      border-radius: 4px;
      background: var(--track);
      overflow: hidden;
    }
    .fill {
      height: 100%;
      background: var(--primary);
    }
  `,
  host: {
    role: 'progressbar',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    '[attr.aria-valuenow]': 'percent()',
    '[attr.aria-label]': 'label()',
  },
})
export class ProgressBar {
  /** De 0 a 1. */
  readonly value = input.required<number>();
  readonly label = input.required<string>();

  protected readonly percent = computed(() =>
    Math.floor(Math.min(1, Math.max(0, this.value())) * 100),
  );
}
