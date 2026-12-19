import { describe, expect, it } from 'vitest';
import type {
  ConversionTask,
  MediaFile,
} from '../../../../shared/ipc-contract';
import { buildReportCsv, reportFileName } from '../../src/core/report-csv';

const HEADER =
  'origen;destino;resultado;motivo;duracion_segundos;tamano_origen_bytes;tamano_salida_bytes';

function file(
  id: string,
  relativePath: string,
  overrides: Partial<MediaFile> = {},
): MediaFile {
  return {
    id,
    relativePath,
    name: relativePath.split('\\').at(-1) ?? relativePath,
    kind: 'audio',
    sizeBytes: 1000,
    durationSec: 10,
    audio: [],
    probeError: null,
    ...overrides,
  };
}

function task(
  id: string,
  fileId: string,
  overrides: Partial<ConversionTask> = {},
): ConversionTask {
  return {
    id,
    fileId,
    targetPath: `E:\\out\\${id}.mp3`,
    status: 'done',
    progress: 1,
    processedSec: 10,
    outputBytes: 500,
    errorCode: null,
    ...overrides,
  };
}

const files = [
  file('f1', 'a.mp3', { durationSec: 10.4, sizeBytes: 1000 }),
  file('f2', 'sub\\b.mp4', { durationSec: null, sizeBytes: 3000 }),
  file('f3', 'c.wav', { durationSec: 7.6, sizeBytes: 2000 }),
];

const tasks = [
  task('t1', 'f1'),
  task('t2', 'f2', {
    targetPath: 'E:\\out\\sub\\b.mp3',
    status: 'error',
    outputBytes: null,
    errorCode: 'NO_AUDIO',
  }),
  task('t3', 'f3', {
    targetPath: 'E:\\out\\c.mp3',
    status: 'skipped',
    outputBytes: null,
  }),
];

describe('buildReportCsv: formato', () => {
  it('empieza con BOM, usa cabecera y acaba con CRLF', () => {
    const csv = buildReportCsv(files, tasks, 'D:\\in');
    expect(csv.startsWith('\uFEFF' + HEADER + '\r\n')).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.includes('\n') && !csv.replace(/\r\n/g, '').includes('\n')).toBe(
      true,
    );
  });

  it('escribe una fila por tarea en el orden de las tareas, con cada resultado', () => {
    const lines = buildReportCsv(files, tasks, 'D:\\in').slice(1).split('\r\n');
    expect(lines).toEqual([
      HEADER,
      'D:\\in\\a.mp3;E:\\out\\t1.mp3;Listo;;10;1000;500',
      'D:\\in\\sub\\b.mp4;;Error;No tiene pista de audio;;3000;',
      'D:\\in\\c.wav;;Saltado;;8;2000;',
      '',
    ]);
  });

  it('el destino solo aparece si la tarea está terminada', () => {
    const csv = buildReportCsv(files, tasks, 'D:\\in');
    expect(csv).not.toContain('E:\\out\\sub\\b.mp3');
    expect(csv).not.toContain('E:\\out\\c.mp3');
  });

  it('une la carpeta de origen con la ruta relativa', () => {
    const csv = buildReportCsv(files, tasks, 'D:\\in');
    expect(csv).toContain('D:\\in\\sub\\b.mp4;');
  });

  it('un lote vacío solo tiene cabecera', () => {
    expect(buildReportCsv([], [], 'D:\\in')).toBe('\uFEFF' + HEADER + '\r\n');
  });
});

describe('buildReportCsv: escapado', () => {
  it('entrecomilla los campos con ; o comillas y dobla las comillas', () => {
    const csv = buildReportCsv(
      [file('f1', 'a;"b".mp3')],
      [task('t1', 'f1')],
      'D:\\in',
    );
    expect(csv).toContain('"D:\\in\\a;""b"".mp3";E:\\out\\t1.mp3;');
  });

  it('entrecomilla los saltos de línea dentro del campo', () => {
    const csv = buildReportCsv(
      [file('f1', 'a.mp3')],
      [task('t1', 'f1')],
      'D:\\multi\nlinea',
    );
    expect(csv).toContain('"D:\\multi\nlinea\\a.mp3";');
  });

  it('precede de apóstrofe los textos que empiezan por = + - o @', () => {
    for (const root of ['=D', '+D', '-D', '@D']) {
      const csv = buildReportCsv(
        [file('f1', 'a.mp3')],
        [task('t1', 'f1')],
        root,
      );
      expect(csv).toContain(`'${root}\\a.mp3;`);
    }
  });

  it('no altera los textos que no empiezan por esos caracteres', () => {
    const csv = buildReportCsv(
      [file('f1', 'a.mp3')],
      [task('t1', 'f1')],
      'D:\\in',
    );
    expect(csv).not.toContain("'D:");
  });
});

describe('buildReportCsv: columnas numéricas y motivos', () => {
  it('redondea la duración a segundos enteros y la deja vacía si se desconoce', () => {
    const csv = buildReportCsv(
      [
        file('f1', 'a.mp3', { durationSec: 10.6 }),
        file('f2', 'b.mp3', { durationSec: null }),
      ],
      [task('t1', 'f1'), task('t2', 'f2')],
      'D:\\in',
    );
    const rows = csv.split('\r\n');
    expect(rows[1].split(';')[4]).toBe('11');
    expect(rows[2].split(';')[4]).toBe('');
  });

  it('el motivo solo aparece en las tareas con error', () => {
    const csv = buildReportCsv(
      [file('f1', 'a.mp3')],
      [
        task('t1', 'f1', {
          status: 'error',
          outputBytes: null,
          errorCode: 'DISK_FULL',
        }),
      ],
      'D:\\in',
    );
    expect(csv.split('\r\n')[1]).toBe(
      'D:\\in\\a.mp3;;Error;No queda espacio en el disco de destino;10;1000;',
    );
  });
});

describe('reportFileName', () => {
  it('usa la fecha y hora locales en el formato del informe', () => {
    const time = new Date(2026, 0, 5, 9, 7, 30).getTime();
    expect(reportFileName(time)).toBe('informe-conversion-2026-01-05-0907.csv');
  });

  it('rellena con ceros y usa 24 horas', () => {
    const time = new Date(2026, 11, 31, 23, 59).getTime();
    expect(reportFileName(time)).toBe('informe-conversion-2026-12-31-2359.csv');
  });
});
