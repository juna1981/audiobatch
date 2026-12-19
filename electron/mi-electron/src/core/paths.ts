/** Validación de la carpeta de salida (data-model.md y research.md §7). */
import { win32 } from 'node:path';
import type {
  DestinationStatus,
  SourceKind,
} from '../../../../shared/ipc-contract';
import type { FileSystemPort } from './ports';

export interface SourceLocation {
  kind: SourceKind;
  /** La carpeta elegida, o la que contiene el archivo elegido. */
  rootPath: string;
}

/**
 * Estado de una carpeta de salida. Compara por identidad en disco, no por texto,
 * así que las mayúsculas, las uniones y las unidades asignadas no la engañan.
 */
export async function validateDestination(
  fs: FileSystemPort,
  destination: string,
  source: SourceLocation | null,
): Promise<DestinationStatus> {
  const stat = await fs.stat(destination).catch(() => null);
  if (stat?.kind !== 'directory') return 'missing';

  const root = source && (await fs.stat(source.rootPath).catch(() => null));
  if (source && root) {
    let current = await fs.realPath(destination);
    if (stat.identity === root.identity) return 'same-as-source';
    // Con un archivo como origen solo invalida su propia carpeta.
    while (source.kind === 'folder' && win32.dirname(current) !== current) {
      current = win32.dirname(current);
      const ancestor = await fs.stat(current).catch(() => null);
      if (ancestor?.identity === root.identity) {
        return 'inside-source';
      }
    }
  }

  return (await fs.canWrite(destination)) ? 'ok' : 'not-writable';
}
