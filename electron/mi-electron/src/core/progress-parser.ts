/** Lee la salida de `ffmpeg -progress pipe:1` (research.md §5). */
import type { ConvertProgress } from './ports';

/** Devuelve la función que recibe los trozos de la salida, tal como llegan. */
export function createProgressParser(
  onProgress: (progress: ConvertProgress) => void,
): (chunk: string) => void {
  let pending = '';
  let processedSec = 0;
  let speed: number | null = null;

  return (chunk) => {
    const lines = (pending + chunk).split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) {
      const [key, value = ''] = line.trim().split('=');
      if (key === 'out_time_us') {
        processedSec = Math.max(0, Number(value) / 1_000_000 || 0);
      } else if (key === 'speed') {
        speed = Number.parseFloat(value) || null;
      } else if (key === 'progress') {
        // Cada bloque termina con `progress=continue` o `progress=end`.
        onProgress({ processedSec, speed });
      }
    }
  };
}
