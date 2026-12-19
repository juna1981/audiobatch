/** Una conversión suspendida no avanza y, al reanudarla, termina bien. */
import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { resumeProcess, suspendProcess } from '../../src/adapters/suspend';
import { BINARIES } from '../helpers/fixtures';

const delay = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe('suspensión de procesos', () => {
  it('detiene y reanuda FFmpeg', async () => {
    // `-re` lee a velocidad real: la conversión dura unos 4 segundos.
    const child = spawn(BINARIES.ffmpeg, [
      '-v',
      'error',
      '-nostats',
      '-progress',
      'pipe:1',
      '-re',
      '-f',
      'lavfi',
      '-i',
      'sine=duration=4',
      '-f',
      'null',
      '-',
    ]);
    let processedUs = 0;
    child.stdout.on('data', (chunk: Buffer) => {
      for (const match of chunk.toString().matchAll(/out_time_us=(\d+)/g)) {
        processedUs = Number(match[1]);
      }
    });
    const exit = new Promise<number | null>((done) => child.on('close', done));

    await delay(1500);
    const pid = child.pid as number;
    suspendProcess(pid);
    await delay(200);
    const frozen = processedUs;
    expect(frozen).toBeGreaterThan(0);
    await delay(1500);
    expect(processedUs).toBe(frozen);

    resumeProcess(pid);
    expect(await exit).toBe(0);
    expect(processedUs).toBeGreaterThan(frozen);
  });
});
