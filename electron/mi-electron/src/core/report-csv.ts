/** Informe CSV del lote (contracts/report-csv.md). Funciones puras, sin disco. */
import { win32 } from 'node:path';
import type {
  ConversionTask,
  MediaFile,
  TaskStatus,
} from '../../../../shared/ipc-contract';
import { ERROR_MESSAGES } from '../../../../shared/error-messages';

const BOM = '\uFEFF';
const NEWLINE = '\r\n';
const SEPARATOR = ';';
const HEADER = [
  'origen',
  'destino',
  'resultado',
  'motivo',
  'duracion_segundos',
  'tamano_origen_bytes',
  'tamano_salida_bytes',
];

const RESULTS: Readonly<Record<TaskStatus, string>> = {
  done: 'Listo',
  skipped: 'Saltado',
  error: 'Error',
  queued: 'Error',
  converting: 'Error',
};

/** Evita que Excel ejecute como fórmula un texto que empiece por un operador. */
const neutralize = (text: string): string =>
  /^[=+\-@]/.test(text) ? `'${text}` : text;

/** Entrecomilla el campo si hace falta, doblando sus comillas. */
function escapeField(text: string): string {
  const safe = neutralize(text);
  return /[;"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const row = (fields: string[]): string =>
  fields.map(escapeField).join(SEPARATOR) + NEWLINE;

/** Un número como texto entero, o vacío si no hay número. */
const whole = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(Math.round(value));

/**
 * Informe del lote: una fila por tarea, en el orden de `tasks`. Compatible con Excel en
 * español (BOM, `;` y CRLF).
 */
export function buildReportCsv(
  files: MediaFile[],
  tasks: ConversionTask[],
  sourceRoot: string,
): string {
  const byId = new Map(files.map((file) => [file.id, file]));
  const lines = tasks.map((task) => {
    const file = byId.get(task.fileId);
    const done = task.status === 'done';
    const origin = file ? win32.join(sourceRoot, file.relativePath) : '';
    const reason =
      task.status === 'error' && task.errorCode
        ? ERROR_MESSAGES[task.errorCode]
        : '';
    const output =
      done && task.outputBytes !== null ? String(task.outputBytes) : '';
    return row([
      origin,
      done ? task.targetPath : '',
      RESULTS[task.status],
      reason,
      whole(file?.durationSec),
      whole(file?.sizeBytes),
      output,
    ]);
  });
  return BOM + row(HEADER) + lines.join('');
}

/** Nombre sugerido para el informe, con la fecha y hora locales. */
export function reportFileName(time: number): string {
  const date = new Date(time);
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-');
  const clock = `${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `informe-conversion-${day}-${clock}.csv`;
}
