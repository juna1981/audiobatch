/** Argumentos de FFmpeg (contracts/ffmpeg.md). */
import type {
  BitrateKbps,
  ConversionSettings,
  OutputFormat,
} from '../../../../shared/ipc-contract';

const MP3_QUALITY: Record<BitrateKbps, number> = {
  64: 9,
  96: 7,
  128: 5,
  192: 2,
  256: 0,
  320: 0,
};

const VORBIS_QUALITY: Record<BitrateKbps, number> = {
  64: 0,
  96: 2,
  128: 4,
  192: 6,
  256: 8,
  320: 9,
};

const CONTAINERS: Record<OutputFormat, string> = {
  mp3: 'mp3',
  m4a: 'ipod',
  opus: 'opus',
  ogg: 'ogg',
  flac: 'flac',
  wav: 'wav',
  copy: 'ipod',
};

export interface FfmpegJob {
  input: string;
  output: string;
  /** Flujo de audio que se convierte. */
  streamIndex: number;
  /** Ajustes ya normalizados. */
  settings: ConversionSettings;
}

function codecArgs(settings: ConversionSettings): string[] {
  const { format, bitrateKbps, mode } = settings;
  const bitrate = ['-b:a', `${bitrateKbps}k`];
  switch (format) {
    case 'mp3':
      return [
        'libmp3lame',
        ...(mode === 'vbr'
          ? ['-q:a', String(MP3_QUALITY[bitrateKbps])]
          : bitrate),
      ];
    case 'm4a':
      return ['aac', ...bitrate];
    case 'opus':
      return ['libopus', ...bitrate, '-vbr', mode === 'vbr' ? 'on' : 'off'];
    case 'ogg':
      return ['libvorbis', '-q:a', String(VORBIS_QUALITY[bitrateKbps])];
    case 'flac':
      return ['flac'];
    case 'wav':
      return ['pcm_s16le', '-rf64', 'auto'];
    case 'copy':
      return ['copy'];
  }
}

/** Lista de argumentos para convertir un archivo; se pasa a FFmpeg sin intérprete. */
export function buildFfmpegArgs(job: FfmpegJob): string[] {
  const { settings } = job;
  const reencode = settings.format !== 'copy';
  return [
    '-hide_banner',
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-progress',
    'pipe:1',
    '-nostats',
    '-i',
    job.input,
    '-map',
    `0:${job.streamIndex}`,
    '-vn',
    '-sn',
    '-dn',
    '-map_metadata',
    '0',
    '-c:a',
    ...codecArgs(settings),
    ...(reencode && settings.normalize
      ? ['-af', 'loudnorm=I=-16:TP=-1.5:LRA=11']
      : []),
    ...(reencode
      ? ['-ar', String(settings.sampleRateHz), '-ac', String(settings.channels)]
      : []),
    '-f',
    CONTAINERS[settings.format],
    job.output,
  ];
}
