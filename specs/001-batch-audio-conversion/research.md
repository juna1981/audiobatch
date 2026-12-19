# Research: Conversión por lotes a audio

Fecha: 2026-12-19. Cada apartado indica si está **verificado** o **por verificar**.

## 1. Integrar Angular con la base de Electron

- **Decision**: mantener Forge y su plugin webpack solo para main y preload (entrada
  "preload only"); Angular compila el renderer con `ng build`.
- **Rationale**: cambia lo mínimo y no añade herramientas. Verificado en el código de
  `@electron-forge/plugin-webpack` 8.1.2: admite entradas solo con preload y define
  `MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY`. En desarrollo hay que desactivar `hot` y `client` del
  `devServer`: el cliente que inyecta hace `require('events')` y el preload con `sandbox` falla.
- **Alternatives considered**: compilar Angular con el webpack de Forge (duplica la compilación y
  pierde el builder de Angular); un solo `package.json` con esbuild (reestructura sin necesidad).

## 2. Cargar el renderer

- **Decision**: protocolo propio `app://` registrado como estándar y seguro, que sirve los
  archivos de Angular y devuelve `index.html` para las rutas de la app. En desarrollo, main carga
  `AUDIOBATCH_DEV_URL` si la app no está empaquetada.
- **Rationale**: es la recomendación de seguridad de Electron frente a `file://` y permite CSP.
- **Detalle**: desactivar `inlineCritical` en el build de Angular; su manejador en línea choca
  con `script-src 'self'`.
- **Alternatives considered**: `loadFile` con `base href="./"`.

## 3. FFmpeg

- **Decision**: build `win64-lgpl-shared` 9.1 de BtbN/FFmpeg-Builds, fijada a la release mensual
  `autobuild-2026-11-30-12-45`, archivo `ffmpeg-n9.1-7-gb19b76de55-win64-lgpl-shared-9.1.zip`,
  SHA-256 `6a8af335105d39a89a4314b03d913e5e2d37a54301ba3c88e9d4a02b04fdced7`.
  Un script la descarga y verifica; viaja en `resources/ffmpeg`.
- **Rationale**: LGPL (sin obligaciones GPL), sin dependencia npm con descargas en
  `postinstall`. La build compartida ocupa unos 155 MB sin `ffplay`.
- **Verificado**: la descarga, la suma y el contenido del zip. La política del repositorio
  conserva la última build de cada mes durante dos años.
- **Verificado al implementar**: incluye `libmp3lame`, `libopus` y `libvorbis`, y acepta todas
  las combinaciones de [contracts/ffmpeg.md](./contracts/ffmpeg.md)
  (`tests/integration/formats.test.ts`).
- **Alternatives considered**: `ffmpeg-static`/`ffprobe-static` (GPL, versiones desfasadas);
  build estática (el doble de tamaño o más); que la persona lo instale (contradice la spec).
- **Mantenimiento**: a los dos años la release desaparece; habrá que actualizar la versión
  fijada o guardar una copia del zip.

## 4. Pausar y reanudar

- **Decision**: `NtSuspendProcess`/`NtResumeProcess` de `ntdll` mediante `koffi`.
- **Rationale**: Windows no admite `SIGSTOP`. Suspender conserva el trabajo hecho y responde al
  instante. `koffi` (MIT, 3.5.1) trae binarios precompilados.
- **Verificado** (T015 y T024, 2026-12-19): un FFmpeg suspendido no avanza y al reanudarlo
  termina con código 0, también dentro de la app empaquetada. Al empaquetar hay que copiar
  `koffi` y `@koromix/koffi-win32-x64`, donde está el binario.
- **Alternatives considered**: dejar terminar los archivos en curso (no detiene el avance, contra
  el escenario 3.3); trocear y unir (cortes audibles y mucha complejidad); PowerShell auxiliar
  (frágil).

## 5. Progreso

- **Decision**: `-progress pipe:1 -nostats` y lectura de `out_time_us` y `speed`; duración total
  con `ffprobe -print_format json`.
- **Rationale**: salida estable pensada para programas, a diferencia del texto de `stderr`.

## 6. Escritura segura

- **Decision**: convertir a `<nombre>.<id>.audiobatch-part` en la carpeta destino, con el
  contenedor indicado por `-f`, y renombrar al nombre final solo si FFmpeg termina bien.
- **Rationale**: en el mismo volumen el renombrado es atómico y sustituye el existente solo al
  final, así que un fallo no daña el archivo anterior. Un resto tras un apagón no tiene
  extensión de audio; se borra al volver a convertir ese mismo destino.
- **Alternatives considered**: temporales en `%TEMP%` (mover entre volúmenes no es atómico).
- **Cierre inesperado**: los procesos hijos no separados mueren con la app en Windows; se
  comprueba en `quickstart.md`.

## 7. Comparar rutas

- **Decision**: resolver con `fs.realpath.native` (enlaces, uniones, unidades `subst` y de red) y
  comparar la identidad (`dev`+`ino`) de cada carpeta antecesora del destino con la carpeta de
  origen. No se siguen uniones ni enlaces al recorrer el origen.
- **Rationale**: comparar texto falla con alias, mayúsculas y prefijos parecidos.
- **Límite conocido**: un recurso compartido de la propia máquina que apunte a una subcarpeta del
  origen (`\\equipo\recurso`) puede no detectarse como "dentro". Los originales siguen
  protegidos porque cada destino existente se compara por identidad antes de sustituirlo.

## 8. Barra de título

- **Decision**: `titleBarStyle: 'hidden'` con `titleBarOverlay` de 32 px y colores del diseño.
- **Rationale**: botones nativos accesibles, con Snap Layouts y sin canales IPC.
- **Alternatives considered**: botones HTML propios.

## 9. Interfaz

- **Decision**: rutas diferidas `preparar`, `convirtiendo` y `resumen`, elegidas por la fase del
  estado; Signal Forms para los ajustes; `<dialog>` nativo para la lista y el registro; sin
  librerías de componentes.
- **Accesibilidad**: foco al encabezado al cambiar de pantalla, `role="progressbar"`, avisos
  `aria-live` en cambios de contadores y errores (no en cada porcentaje). El contraste se revisa
  en la app real porque las pruebas sin navegador no lo calculan.

## 10. Estimaciones

- **Decision**: tamaño = duración × bitrate (WAV: datos PCM; FLAC: 55 % de PCM; copia: bitrate
  del original). Tiempo previo con un factor de velocidad fijo por formato; durante la conversión
  se usa la velocidad medida.
- **Rationale**: sencillo y suficiente para SC-006 con bitrate constante. Los factores de tiempo
  son orientativos: un 70 % de lo medido el 2026-12-19 con dos conversiones a la vez en un equipo
  de 12 hilos, a 192 kbps estéreo (MP3 165×, M4A 100×, Opus 131×, OGG 91×, FLAC 708×, WAV 1230×, copia 2844×; MP3
  normalizado 30×).
