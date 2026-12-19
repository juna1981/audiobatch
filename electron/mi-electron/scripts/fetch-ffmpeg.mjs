// Descarga la build de FFmpeg fijada en research.md §3, comprueba su SHA-256 y deja
// ffmpeg.exe, ffprobe.exe, las DLL y la licencia en vendor/ffmpeg/.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const RELEASE = 'autobuild-2026-11-30-12-45';
const FILE_NAME = 'ffmpeg-n9.1-7-gb19b76de55-win64-lgpl-shared-9.1.zip';
const SHA256 =
  '6a8af335105d39a89a4314b03d913e5e2d37a54301ba3c88e9d4a02b04fdced7';
const URL_ZIP = `https://github.com/BtbN/FFmpeg-Builds/releases/download/${RELEASE}/${FILE_NAME}`;

const targetDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'vendor',
  'ffmpeg',
);
const stampFile = join(targetDir, `${SHA256}.sha256`);

if (existsSync(stampFile)) {
  console.log('FFmpeg ya está descargado.');
  process.exit(0);
}

const workDir = await mkdtemp(join(tmpdir(), 'audiobatch-ffmpeg-'));
try {
  const zipPath = join(workDir, FILE_NAME);
  console.log(`Descargando ${URL_ZIP}`);
  const response = await fetch(URL_ZIP);
  if (!response.ok || !response.body) {
    throw new Error(`Descarga fallida: HTTP ${response.status}`);
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(zipPath));

  const hash = createHash('sha256');
  await pipeline(createReadStream(zipPath), hash);
  const actual = hash.digest('hex');
  if (actual !== SHA256) {
    throw new Error(
      `SHA-256 no coincide.\n  esperado: ${SHA256}\n  obtenido: ${actual}`,
    );
  }

  // El tar de Windows (bsdtar) sí lee zip; el de Git Bash no.
  const tar = join(
    process.env['SystemRoot'] ?? 'C:\\Windows',
    'System32',
    'tar.exe',
  );
  execFileSync(tar, ['-xf', zipPath, '-C', workDir], { stdio: 'inherit' });

  const rootDir = join(workDir, FILE_NAME.replace(/\.zip$/, ''));
  const binDir = join(rootDir, 'bin');
  await rm(targetDir, { recursive: true, force: true });
  await mkdir(targetDir, { recursive: true });
  for (const name of await readdir(binDir)) {
    if (
      name === 'ffmpeg.exe' ||
      name === 'ffprobe.exe' ||
      name.endsWith('.dll')
    ) {
      await copyFile(join(binDir, name), join(targetDir, name));
    }
  }
  await copyFile(join(rootDir, 'LICENSE.txt'), join(targetDir, 'LICENSE.txt'));
  await writeFile(stampFile, `${SHA256}  ${FILE_NAME}\n`);
  console.log(`FFmpeg listo en ${targetDir}`);
} finally {
  await rm(workDir, { recursive: true, force: true });
}
