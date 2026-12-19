/** `ProberPort` sobre ffprobe (contracts/ffmpeg.md, "Análisis"). */
import { execFile } from 'node:child_process';
import { open } from 'node:fs/promises';
import { promisify } from 'node:util';
import { ProbeError } from '../core/errors';
import type { ProbeResult, ProberPort } from '../core/ports';

const run = promisify(execFile);

const TIMEOUT_MS = 60_000;

interface FfprobeOutput {
  format?: { duration?: string };
  streams?: {
    index: number;
    codec_type?: string;
    codec_name?: string;
    bit_rate?: string;
    disposition?: { default?: number };
  }[];
}

export class FfprobeProber implements ProberPort {
  constructor(private readonly ffprobe: string) {}

  async probe(path: string, signal?: AbortSignal): Promise<ProbeResult> {
    try {
      await (await open(path, 'r')).close();
    } catch {
      throw new ProbeError('ACCESS_DENIED');
    }

    let output: FfprobeOutput;
    try {
      const { stdout } = await run(
        this.ffprobe,
        [
          '-v',
          'error',
          '-print_format',
          'json',
          '-show_format',
          '-show_streams',
          path,
        ],
        {
          signal,
          timeout: TIMEOUT_MS,
          maxBuffer: 16 * 1024 * 1024,
          windowsHide: true,
        },
      );
      output = JSON.parse(stdout) as FfprobeOutput;
    } catch {
      throw new ProbeError('UNREADABLE');
    }
    if (!output.streams?.length) throw new ProbeError('UNREADABLE');

    const duration = Number(output.format?.duration);
    return {
      durationSec: Number.isFinite(duration) && duration > 0 ? duration : null,
      audio: output.streams
        .filter((stream) => stream.codec_type === 'audio')
        .map((stream) => ({
          index: stream.index,
          codec: stream.codec_name ?? '',
          bitrateKbps: stream.bit_rate
            ? Math.round(Number(stream.bit_rate) / 1000)
            : null,
          isDefault: stream.disposition?.default === 1,
        })),
    };
  }
}
