import { Component, input } from '@angular/core';
import type { TaskStatus } from '../../../shared/ipc-contract';

/** Icono decorativo: el estado se dice siempre además con texto. */
@Component({
  selector: 'app-status-icon',
  template: `
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      @switch (status()) {
        @case ('done') {
          <circle cx="9" cy="9" r="9" fill="#107c10" />
          <path d="M5 9.5l2.5 2.5L13 6.5" class="mark" />
        }
        @case ('error') {
          <circle cx="9" cy="9" r="9" fill="#c42b1c" />
          <path d="M6 6l6 6M12 6l-6 6" class="mark" />
        }
        @case ('converting') {
          <circle cx="9" cy="9" r="7.5" class="line" stroke="#0f6cbd" stroke-width="2" />
          <path d="M9 4.5V9l3 2" class="line" stroke="#0f6cbd" stroke-width="1.8" />
        }
        @case ('skipped') {
          <circle cx="9" cy="9" r="7.5" class="line" stroke="#6b6b6b" stroke-width="1.5" />
          <path d="M5.5 9h7" class="line" stroke="#6b6b6b" stroke-width="1.8" />
        }
        @default {
          <circle
            cx="9"
            cy="9"
            r="7.5"
            class="line"
            stroke="#6b6b6b"
            stroke-width="1.5"
            stroke-dasharray="3 3"
          />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    .line {
      fill: none;
      stroke-linecap: round;
    }
    .mark {
      fill: none;
      stroke: #fff;
      stroke-width: 1.8;
      stroke-linecap: round;
    }
  `,
})
export class StatusIcon {
  readonly status = input.required<TaskStatus>();
}
