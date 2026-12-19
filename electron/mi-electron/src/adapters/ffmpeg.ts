/** `ConverterPort` sobre FFmpeg. */
import { spawn } from 'node:child_process';
import type {
  ConvertExit,
  ConvertProcess,
  ConvertProgress,
  ConverterPort,
} from '../core/ports';
import { createProgressParser } from '../core/progress-parser';

const ERROR_TAIL_LINES = 20;

export interface Suspension {
  suspendProcess(pid: number): void;
  resumeProcess(pid: number): void;
}

export class FfmpegConverter implements ConverterPort {
  constructor(
    private readonly ffmpeg: string,
    private readonly suspension: Suspension,
  ) {}

  /** Lanza FFmpeg sin intérprete de órdenes. */
  start(
    args: string[],
    onProgress: (progress: ConvertProgress) => void,
  ): ConvertProcess {
    const child = spawn(this.ffmpeg, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout
      .setEncoding('utf8')
      .on('data', createProgressParser(onProgress));

    let errorTail = '';
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      errorTail = (errorTail + chunk)
        .split('\n')
        .slice(-ERROR_TAIL_LINES)
        .join('\n');
    });

    const done = new Promise<ConvertExit>((resolve) => {
      child.on('error', (error) =>
        resolve({ code: null, errorTail: error.message }),
      );
      child.on('close', (code) => resolve({ code, errorTail }));
    });

    const alive = () => child.exitCode === null && child.pid !== undefined;
    return {
      done,
      suspend: () => {
        if (alive()) this.suspension.suspendProcess(child.pid as number);
      },
      resume: () => {
        if (alive()) this.suspension.resumeProcess(child.pid as number);
      },
      kill: () => {
        child.kill();
      },
    };
  }
}
