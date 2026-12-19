/** Qué archivo sirve cada URL de `app://`. */
import { extname, isAbsolute, join, relative, resolve } from 'node:path';

export const APP_HOST = 'bundle';

/**
 * Ruta del archivo que corresponde a la URL, o `null` si se sale de la carpeta servida.
 * Las rutas de la aplicación (sin extensión) reciben `index.html`.
 */
export function resolveAppFile(root: string, url: string): string | null {
  let pathname: string;
  try {
    const parsed = new URL(url);
    if (parsed.host !== APP_HOST) return null;
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\0')) return null;

  const file = resolve(root, `.${pathname}`);
  const inside = relative(resolve(root), file);
  if (inside.startsWith('..') || isAbsolute(inside)) return null;
  return extname(file) ? file : join(root, 'index.html');
}
