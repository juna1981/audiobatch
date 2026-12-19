import { describe, expect, it } from 'vitest';
import type { ConvertProgress } from '../../src/core/ports';
import { createProgressParser } from '../../src/core/progress-parser';

function parse(...chunks: string[]): ConvertProgress[] {
  const seen: ConvertProgress[] = [];
  const feed = createProgressParser((value) => seen.push(value));
  chunks.forEach(feed);
  return seen;
}

describe('createProgressParser', () => {
  it('lee el tiempo procesado y la velocidad de cada bloque', () => {
    expect(
      parse(
        'out_time_us=1500000\nspeed=18.3x\nprogress=continue\n',
        'out_time_us=3000000\nspeed=N/A\nprogress=end\n',
      ),
    ).toEqual([
      { processedSec: 1.5, speed: 18.3 },
      { processedSec: 3, speed: null },
    ]);
  });

  it('admite líneas troceadas y finales de Windows', () => {
    expect(
      parse('out_time_', 'us=2000000\r\nspe', 'ed= 2x\r\nprogress=end\r\n'),
    ).toEqual([{ processedSec: 2, speed: 2 }]);
  });

  it('ignora tiempos desconocidos o negativos', () => {
    expect(
      parse(
        'out_time_us=N/A\nprogress=continue\n',
        'out_time_us=-9223372\nprogress=continue\n',
      ),
    ).toEqual([
      { processedSec: 0, speed: null },
      { processedSec: 0, speed: null },
    ]);
  });
});
