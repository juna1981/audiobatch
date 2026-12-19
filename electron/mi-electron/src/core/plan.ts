/** Reglas de destino de data-model.md. */
import { win32 } from 'node:path';
import type {
  AudioTrack,
  ExistingFilePolicy,
  MediaFile,
} from '../../../../shared/ipc-contract';
import type { FileSystemPort } from './ports';

export interface PlanInput {
  id: string;
  relativePath: string;
}

export interface PlannedTarget {
  fileId: string;
  targetPath: string;
  /** Destino sin número ni extensión, base para renombrar. */
  stem: string;
}

export interface PlanOptions {
  destination: string;
  keepStructure: boolean;
  /** Con el punto. */
  extension: string;
}

/** Orden repetible entre ejecuciones, independiente del idioma del sistema. */
export function compareRelativePaths(a: string, b: string): number {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  if (x !== y) return x < y ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Pista que se convierte: la predeterminada o, si no hay, la primera. */
export function selectTrack(
  audio: readonly AudioTrack[],
): AudioTrack | undefined {
  return audio.find((track) => track.isDefault) ?? audio[0];
}

const COPYABLE_CODECS: readonly string[] = ['aac', 'alac'];

/** Si la pista elegida se puede copiar tal cual al contenedor m4a. */
export function canCopy(file: Pick<MediaFile, 'audio'>): boolean {
  const track = selectTrack(file.audio);
  return track !== undefined && COPYABLE_CODECS.includes(track.codec);
}

const numbered = (stem: string, number: number, extension: string) =>
  `${stem} (${number})${extension}`;

/** Reglas 1 a 3: orden, ruta de destino y números para los destinos repetidos. */
export function planTargets(
  files: readonly PlanInput[],
  options: PlanOptions,
): PlannedTarget[] {
  const { destination, keepStructure, extension } = options;
  const bases = [...files]
    .sort((a, b) => compareRelativePaths(a.relativePath, b.relativePath))
    .map((file) => {
      const parsed = win32.parse(file.relativePath);
      const stem = win32.join(
        destination,
        keepStructure ? parsed.dir : '',
        parsed.name,
      );
      return { fileId: file.id, stem, targetPath: stem + extension };
    });

  const all = new Set(bases.map((base) => base.targetPath.toLowerCase()));
  const taken = new Set<string>();
  return bases.map((base) => {
    let { targetPath } = base;
    if (taken.has(targetPath.toLowerCase())) {
      let number = 2;
      do {
        targetPath = numbered(base.stem, number++, extension);
      } while (
        taken.has(targetPath.toLowerCase()) ||
        all.has(targetPath.toLowerCase())
      );
    }
    taken.add(targetPath.toLowerCase());
    return { ...base, targetPath };
  });
}

export interface TargetRequest {
  targetPath: string;
  stem: string;
  policy: ExistingFilePolicy;
  /** Identidades de todos los archivos de origen. */
  sources: ReadonlySet<string>;
  /** Destinos del lote, en minúsculas. Al renombrar se añade el elegido. */
  reserved: Set<string>;
}

export type TargetDecision =
  | { action: 'convert'; targetPath: string }
  | { action: 'skip' }
  | { action: 'source' };

/** Reglas 4 y 5, al empezar cada tarea. */
export async function resolveTarget(
  fs: FileSystemPort,
  request: TargetRequest,
): Promise<TargetDecision> {
  const { targetPath, stem, policy, sources, reserved } = request;
  const existing = await fs.stat(targetPath);
  if (existing && sources.has(existing.identity)) return { action: 'source' };
  if (!existing || policy === 'overwrite') {
    return { action: 'convert', targetPath };
  }
  if (policy === 'skip') return { action: 'skip' };

  const { ext } = win32.parse(targetPath);
  for (let number = 2; ; number++) {
    const candidate = numbered(stem, number, ext);
    const key = candidate.toLowerCase();
    if (reserved.has(key)) continue;
    // Se reserva antes de mirar el disco para que otra tarea no lo tome a la vez.
    reserved.add(key);
    if (!(await fs.stat(candidate))) {
      return { action: 'convert', targetPath: candidate };
    }
    reserved.delete(key);
  }
}
