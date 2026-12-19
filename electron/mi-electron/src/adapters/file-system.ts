/** `FileSystemPort` sobre el disco real. */
import { randomUUID } from 'node:crypto';
import { realpath } from 'node:fs';
import {
  lstat,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  stat,
  statfs,
  writeFile,
} from 'node:fs/promises';
import { join, parse, relative } from 'node:path';
import { promisify } from 'node:util';
import type { FileStat, FileSystemPort, WalkedFile } from '../core/ports';

const nativeRealPath = promisify(realpath.native);

const isMissing = (error: unknown) =>
  ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');

export class NodeFileSystem implements FileSystemPort {
  /** Recorre una carpeta sin seguir enlaces ni uniones. */
  async walk(
    root: string,
    options: { recursive: boolean; signal?: AbortSignal },
  ): Promise<WalkedFile[]> {
    const files: WalkedFile[] = [];
    const pending = [root];
    while (pending.length) {
      options.signal?.throwIfAborted();
      const directory = pending.pop() as string;
      let entries;
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error) {
        // La carpeta elegida tiene que poder leerse; una subcarpeta sin permiso se omite.
        if (directory === root) throw error;
        continue;
      }
      for (const entry of entries) {
        const path = join(directory, entry.name);
        // Windows marca como enlace cualquier punto de reanálisis, también los archivos
        // de la nube bajo demanda; `lstat` distingue los enlaces y uniones de verdad.
        const kind = entry.isSymbolicLink()
          ? await lstat(path).catch(() => null)
          : entry;
        if (!kind || kind.isSymbolicLink()) continue;
        if (kind.isDirectory()) {
          if (options.recursive) pending.push(path);
        } else if (kind.isFile()) {
          const size = await stat(path).then(
            (value) => value.size,
            () => 0,
          );
          files.push({
            relativePath: relative(root, path),
            sizeBytes: size,
          });
        }
      }
    }
    return files;
  }

  async listNames(directory: string): Promise<string[]> {
    return readdir(directory);
  }

  async stat(path: string): Promise<FileStat | null> {
    try {
      const value = await stat(path, { bigint: true });
      return {
        kind: value.isFile()
          ? 'file'
          : value.isDirectory()
            ? 'directory'
            : 'other',
        sizeBytes: Number(value.size),
        // Algunos volúmenes de red no dan índice de archivo: se usa la ruta real.
        identity: value.ino
          ? `${value.dev}:${value.ino}`
          : `path:${(await this.realPath(path)).toLowerCase()}`,
      };
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  realPath(path: string): Promise<string> {
    return nativeRealPath(path);
  }

  async freeSpace(directory: string): Promise<number> {
    const { bavail, bsize } = await statfs(directory);
    return bavail * bsize;
  }

  driveLabel(path: string): string {
    const root = parse(path).root.replace(/\\$/, '');
    return /^[a-z]:$/i.test(root)
      ? `Unidad ${root.toUpperCase()}`
      : `Red ${root}`;
  }

  /** Prueba a crear un archivo: en Windows los permisos no se ven de otra forma. */
  async canWrite(directory: string): Promise<boolean> {
    const probe = join(directory, `.audiobatch-${randomUUID()}.tmp`);
    try {
      await (await open(probe, 'wx')).close();
      await rm(probe, { force: true });
      return true;
    } catch {
      return false;
    }
  }

  async canRead(path: string): Promise<boolean> {
    try {
      await (await open(path, 'r')).close();
      return true;
    } catch {
      return false;
    }
  }

  async makeDirectory(directory: string): Promise<void> {
    await mkdir(directory, { recursive: true });
  }

  rename(from: string, to: string): Promise<void> {
    return rename(from, to);
  }

  remove(path: string): Promise<void> {
    return rm(path, { force: true });
  }

  writeText(path: string, content: string): Promise<void> {
    return writeFile(path, content, 'utf8');
  }
}
