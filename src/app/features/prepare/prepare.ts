import { Component } from '@angular/core';
import { ConvertCard } from './convert-card';
import { DestinationCard } from './destination-card';
import { FormatCard } from './format-card';
import { SourceCard } from './source-card';

@Component({
  selector: 'app-prepare',
  imports: [SourceCard, FormatCard, DestinationCard, ConvertCard],
  template: `
    <h1 class="visually-hidden" tabindex="-1">Preparar conversión</h1>
    <div class="columns">
      <div class="main">
        <app-source-card />
        <app-format-card />
      </div>
      <div class="side">
        <app-destination-card />
        <app-convert-card />
      </div>
    </div>
  `,
  styles: `
    .columns {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 16px;
    }
    .main {
      display: flex;
      flex: 1 1 420px;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }
    .side {
      display: flex;
      flex: 1 1 340px;
      max-width: 420px;
      flex-direction: column;
      gap: 16px;
    }
  `,
})
export class Prepare {}
