# Tasks: Conversión por lotes a audio

**Input**: documentos de `specs/001-batch-audio-conversion/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: incluidos. La constitución (principio V) exige pruebas de la lógica de conversión y
SC-008 exige comprobar la accesibilidad.

**Organization**: por historia de usuario, en orden de prioridad.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin depender de tareas sin terminar)
- **[Story]**: historia de `spec.md` a la que pertenece

## Convenciones para todas las tareas

- `ELECTRON/` abrevia `electron/mi-electron/`.
- Rigen `CLAUDE.md` (Angular) y `.specify/memory/constitution.md`: TypeScript estricto sin `any`,
  JSDoc en los métodos públicos y textos de interfaz en español.
- `ELECTRON/src/core/` no importa `electron`, Angular ni el DOM, y accede a disco y procesos solo
  a través de `ELECTRON/src/core/ports.ts`.
- En cada historia, las pruebas se escriben antes que el código que prueban.

---

## Phase 1: Setup

- [X] T001 Limpiar la plantilla de Forge: borrar `ELECTRON/src/renderer.ts`, `ELECTRON/src/index.html`, `ELECTRON/src/index.css`, `ELECTRON/src/declarations.d.ts` y `ELECTRON/webpack.renderer.config.ts`; en `ELECTRON/forge.config.mts` dejar solo `MakerSquirrel` y una entrada de renderer solo con preload (`name: 'main_window'`), con la configuración webpack mínima que necesite (research.md §1)
- [X] T002 Actualizar `ELECTRON/package.json`: `productName` "Conversor de audio" y descripción; añadir `koffi` (dependencia) y `vitest` (desarrollo); quitar `css-loader`, `style-loader` y los makers deb, rpm y zip; añadir los scripts `test` y `fetch:ffmpeg`
- [X] T003 Activar `strict: true` en `tsconfig.json` y `ELECTRON/tsconfig.json`, e incluir `shared/**/*.ts` en ambas compilaciones (`tsconfig.app.json`, `tsconfig.spec.json`, `ELECTRON/tsconfig.json`); incluir también `ELECTRON/tests/**/*.ts` en `ELECTRON/tsconfig.json`
- [X] T004 [P] En `angular.json`, desactivar `inlineCritical` en producción (research.md §2); añadir `axe-core` a las dependencias de desarrollo de `package.json`
- [X] T005 [P] Crear `ELECTRON/scripts/fetch-ffmpeg.mjs`: descarga la release fijada en research.md §3, verifica su SHA-256 (si no coincide, falla sin extraer) y deja `ffmpeg.exe`, `ffprobe.exe`, las DLL y la licencia en `ELECTRON/vendor/ffmpeg/`; añadir `vendor/` a `ELECTRON/.gitignore`
- [X] T006 [P] Crear `ELECTRON/vitest.config.mts` con las carpetas `ELECTRON/tests/unit/` y `ELECTRON/tests/integration/`

---

## Phase 2: Foundational (bloquea todas las historias)

- [X] T007 Crear `shared/ipc-contract.ts` con los canales, la interfaz de `window.audioBatch`, `CommandResult` y sus errores (contracts/ipc.md) y todos los tipos de data-model.md: `AppState.phase`, `AppState.source`, `AppState.destination`, `AppState.estimate`, `AppState.batch`, `SourceSelection.kind`, `MediaFile.kind`, `MediaFile.durationSec`, `MediaFile.probeError`, `DestinationSelection.status`, `ConversionSettings.format`, `ConversionSettings.bitrateKbps`, `ConversionSettings.mode`, `ConversionSettings.channels`, `ConversionSettings.sampleRateHz`, `ConversionSettings.normalize`, `ConversionSettings.includeSubfolders`, `ConversionSettings.keepStructure`, `ConversionSettings.onExisting`, `Estimate.savedBytes`, `Batch.status`, `ConversionTask.status`, `ConversionTask.progress`, `ConversionTask.outputBytes`, `ConversionTask.errorCode`, `LogEntry.taskId` y `LogEntry.level`
- [X] T008 Crear `ELECTRON/src/core/ports.ts` con las interfaces de sistema de archivos, analizador (ffprobe), convertidor (ffmpeg, con suspender, reanudar y matar) y reloj
- [X] T009 [P] Escribir `ELECTRON/tests/unit/profiles.test.ts`: límites por formato de contracts/ffmpeg.md, normalización de valores no válidos y detección del ajuste preparado (con `copy`, solo por el formato)
- [X] T010 Crear `ELECTRON/src/core/profiles.ts`: valores por defecto de data-model.md, ajustes preparados (FR-011), tabla de límites de contracts/ffmpeg.md y `normalizeSettings` para `ConversionSettings.format`, `ConversionSettings.bitrateKbps`, `ConversionSettings.mode`, `ConversionSettings.channels`, `ConversionSettings.sampleRateHz` y `ConversionSettings.normalize` (data-model.md)
- [X] T011 [P] Escribir `ELECTRON/tests/unit/ffmpeg-args.test.ts`: argumentos de contracts/ffmpeg.md para cada formato, CBR, VBR, normalización, copia y pista elegida
- [X] T012 Crear `ELECTRON/src/core/ffmpeg-args.ts`, que construye la lista de argumentos de contracts/ffmpeg.md
- [X] T013 [P] Crear `ELECTRON/src/adapters/binaries.ts` (ruta de FFmpeg y ffprobe: `vendor/ffmpeg` en desarrollo, `resources/ffmpeg` empaquetada) y `ELECTRON/tests/helpers/fixtures.ts` (genera con FFmpeg audios y vídeos cortos, con y sin pista de audio)
- [X] T014 Crear `ELECTRON/tests/integration/formats.test.ts`, que ejecuta con el FFmpeg real cada combinación permitida por `profiles.ts` y comprueba con ffprobe códec, canales y frecuencia; si alguna falla, corregir `ELECTRON/src/core/profiles.ts`, su prueba y `specs/001-batch-audio-conversion/contracts/ffmpeg.md`
- [X] T015 [P] Crear `ELECTRON/src/adapters/suspend.ts` (`NtSuspendProcess` y `NtResumeProcess` con `koffi`, research.md §4) y `ELECTRON/tests/integration/suspend.test.ts`, que comprueba que una conversión suspendida no avanza y que al reanudarla termina bien
- [X] T016 Crear `ELECTRON/src/window/app-protocol.ts`: protocolo `app://` estándar y seguro que sirve el build de Angular, devuelve `index.html` para las rutas de la app, impide salir de la carpeta servida y añade la cabecera CSP (research.md §2)
- [X] T072 [P] Escribir `ELECTRON/tests/unit/session.test.ts`, antes de T017: estado inicial, cambios de `AppState.phase`, suscripción y avisos agrupados, con reloj simulado
- [X] T017 Crear `ELECTRON/src/core/session.ts`: estado `AppState` inicial, cambio de `AppState.phase` (data-model.md), suscripción y avisos agrupados cada 500 ms como máximo
- [X] T018 Reescribir `ELECTRON/src/preload.ts`: exponer con `contextBridge` solo la API de `shared/ipc-contract.ts`
- [X] T019 Crear `ELECTRON/src/ipc.ts`: registro de `getState` y del evento de estado, validación del emisor y de los argumentos, y conversión de fallos en `CommandResult`
- [X] T020 Reescribir `ELECTRON/src/main.ts`: ventana redimensionable (inicial 1100×720, mínima 900×600) con `titleBarOverlay` de 32 px (research.md §8), `contextIsolation` y `sandbox` activos, `nodeIntegration` desactivado, sin navegación ni ventanas nuevas, una sola instancia, sin abrir DevTools, conservando el manejo de `electron-squirrel-startup`, y carga de `AUDIOBATCH_DEV_URL` (solo sin empaquetar) o de `app://`
- [X] T021 [P] Crear `src/app/core/desktop-api.ts` (token de inyección sobre `window.audioBatch`), `src/app/core/app-store.ts` (estado en signals) y `src/app/core/testing/fake-desktop-api.ts`
- [X] T022 Crear componentes provisionales en `src/app/features/prepare/prepare.ts`, `src/app/features/converting/converting.ts` y `src/app/features/summary/summary.ts`; configurar en `src/app/app.routes.ts` las rutas diferidas `preparar`, `convirtiendo` y `resumen`, y en `src/app/app.ts` y `src/app/app.html` la navegación según `AppState.phase`, la zona arrastrable de la barra de título y el foco al encabezado al cambiar de pantalla; colores y tipografía del diseño en `src/styles.scss`; `lang="es"` y título en `src/index.html`; actualizar `src/app/app.spec.ts`
- [X] T023 Completar el empaquetado en `ELECTRON/forge.config.mts` (`extraResource` para FFmpeg; copiar `dist/AudioBatch/browser` y `koffi` al paquete) y en `ELECTRON/webpack.main.config.ts` (`koffi` externo)
- [X] T024 Empaquetar con `npm run package` y comprobar que la app abre, carga Angular desde `app://` y puede suspender un proceso con `koffi` (con una comprobación temporal en `ELECTRON/src/main.ts` que suspende y reanuda una conversión de prueba, y que se retira después); anotar el resultado en `specs/001-batch-audio-conversion/research.md` §4

**Checkpoint**: la app empaquetada abre una pantalla de Angular conectada con main, y los
formatos y la pausa están comprobados con los binarios reales.

---

## Phase 3: User Story 1 - Convertir un archivo o una carpeta (P1) 🎯 MVP

**Goal**: elegir origen y destino y convertir con el ajuste por defecto sin tocar los originales.

**Independent Test**: escenarios 1 a 4 de quickstart.md: un audio por original (carpeta y archivo
suelto), destinos no válidos rechazados y huellas de los originales sin cambios.

### Tests

- [X] T025 [P] [US1] Escribir `ELECTRON/tests/unit/paths.test.ts`: destinos válidos y no válidos para origen carpeta y archivo (FR-006), prefijos parecidos, mayúsculas y alias resueltos
- [X] T026 [P] [US1] Escribir `ELECTRON/tests/unit/plan.test.ts`: las cinco reglas de destino de data-model.md, con y sin estructura y las tres políticas; `TARGET_IS_SOURCE` con las tres políticas y numeración que no coincide con otros destinos del lote
- [X] T027 [P] [US1] Escribir `ELECTRON/tests/unit/progress-parser.test.ts` (salida de `-progress`, también troceada) y `ELECTRON/tests/unit/errors.test.ts` (mensajes de FFmpeg a `errorCode`)
- [X] T028 [P] [US1] Escribir `ELECTRON/tests/unit/queue.test.ts`: dos en paralelo, transiciones de estado, un fallo no detiene el resto, temporal borrado al fallar, errores previos (`NO_AUDIO`, `UNREADABLE`, `SOURCE_MISSING`), creación de subcarpetas y dos tareas en curso que nunca renombran al mismo destino
- [X] T029 [P] [US1] Escribir `ELECTRON/tests/integration/convert.test.ts`: carpeta real con subcarpetas, nombres con acentos, ruta de más de 260 caracteres y vídeo mudo; comprobar salidas, ausencia de `.audiobatch-part` y originales intactos
- [X] T073 [P] [US1] Ampliar `ELECTRON/tests/unit/session.test.ts`: elección de origen y destino, nuevo origen durante un análisis, `NOT_READY` mientras analiza, revalidación del destino, paso a `summary` y `reset` conservando destino y ajustes

### Implementation

- [X] T030 [P] [US1] Crear `ELECTRON/src/core/media-types.ts`: extensiones de FR-003 y clasificación según `MediaFile.kind` (data-model.md)
- [X] T031 [P] [US1] Crear `ELECTRON/src/core/paths.ts`: validación de `DestinationSelection.status` según `SourceSelection.kind` (data-model.md) con la comparación por identidad de research.md §7
- [X] T032 [P] [US1] Crear `ELECTRON/src/core/progress-parser.ts` y `ELECTRON/src/core/errors.ts` (valores de `ConversionTask.errorCode`, data-model.md)
- [X] T033 [US1] Crear `ELECTRON/src/core/plan.ts`: reglas de destino de data-model.md según `ConversionSettings.keepStructure` y `ConversionSettings.onExisting`, con `TARGET_IS_SOURCE` antes de aplicar la política y los destinos del lote reservados al numerar
- [X] T034 [US1] Crear `ELECTRON/src/core/queue.ts`: dos conversiones a la vez, `ConversionTask.status`, `ConversionTask.progress`, `ConversionTask.outputBytes` y `Batch.status` (data-model.md), temporal `.audiobatch-part`, renombrado al terminar y borrado de restos del mismo destino (research.md §6); antes de cada tarea, comprobar `NO_AUDIO`, `UNREADABLE` y `SOURCE_MISSING`, crear la subcarpeta de destino y reservar el nombre si se renombra
- [X] T035 [P] [US1] Crear `ELECTRON/src/adapters/file-system.ts`: recorrido del origen sin seguir enlaces ni uniones, `realpath.native`, identidad `dev`+`ino`, espacio libre, unidad, permiso de escritura, creación de carpetas, renombrado y borrado
- [X] T036 [P] [US1] Crear `ELECTRON/src/adapters/ffprobe.ts` (rellena `MediaFile.durationSec`, pistas y `MediaFile.probeError` de data-model.md; 4 análisis a la vez) y `ELECTRON/src/adapters/ffmpeg.ts` (lanza el proceso sin intérprete, emite progreso, conserva las últimas líneas de error y permite matarlo)
- [X] T037 [US1] Añadir a `ELECTRON/src/core/session.ts` la elección de origen (con análisis, contador y totales) y de destino, los ajustes `ConversionSettings.includeSubfolders` (vuelve a analizar), `ConversionSettings.keepStructure` y `ConversionSettings.onExisting` (data-model.md), la revalidación al cambiar y al empezar (FR-007), el paso a `summary` al terminar y `reset` (conserva destino y ajustes, sin origen); elegir otro origen cancela el análisis en curso y no se puede empezar mientras se analiza
- [X] T038 [US1] Crear `ELECTRON/src/adapters/dialogs.ts` y añadir a `ELECTRON/src/ipc.ts` `chooseSourceFolder`, `chooseSourceFile`, `chooseDestination`, `updateSettings`, `start` y `reset`
- [X] T039 [US1] En `ELECTRON/src/main.ts`, conectar los adaptadores con la sesión y, al salir, matar los procesos de FFmpeg y borrar sus temporales
- [X] T040 [P] [US1] Crear `src/app/features/prepare/source-card.ts` (botones "Elegir carpeta…" y "Elegir archivo…", "Incluir subcarpetas" desactivada con un archivo, totales, recuento por extensión como "MP4 22 · MKV 2", primeros archivos y avisos de análisis o de origen sin archivos) y `src/app/ui/file-list-dialog.ts` ("Ver lista", `<dialog>`)
- [X] T041 [P] [US1] Crear `src/app/features/prepare/destination-card.ts`: carpeta, unidad y espacio libre, mensaje para cada `DestinationSelection.status` no válido (data-model.md), "Mantener estructura de carpetas" (desactivada con un archivo) y "Si el archivo ya existe"
- [X] T042 [US1] Crear `src/app/features/prepare/convert-card.ts` (botón "Convertir N archivos", motivo cuando está desactivado y aviso de que los originales no se modifican) y componer las tarjetas en `src/app/features/prepare/prepare.ts`
- [X] T043 [P] [US1] Crear `src/app/ui/progress-bar.ts` (`role="progressbar"`) y una primera versión de `src/app/features/converting/converting.ts` con el avance total y por archivo
- [X] T044 [P] [US1] Crear una primera versión de `src/app/features/summary/summary.ts` con archivos convertidos, saltados y con error, y el botón "Nueva conversión"
- [X] T045 [US1] Escribir `src/app/features/prepare/prepare.spec.ts` con el doble de la API: botón desactivado sin destino, mensajes de destino no válido, opciones desactivadas con un archivo y axe sin incidencias

**Checkpoint**: MVP utilizable. Pasar los escenarios 1 a 4 de quickstart.md.

---

## Phase 4: User Story 2 - Formato, calidad y previsión (P2)

**Goal**: elegir ajustes y ver antes de empezar tamaño, ahorro, tiempo y si cabe.

**Independent Test**: escenario 5 de quickstart.md.

### Tests

- [X] T046 [P] [US2] Escribir `ELECTRON/tests/unit/estimate.test.ts`: fórmulas de research.md §10, resultado mayor que el original y aviso de espacio; ampliar `ELECTRON/tests/unit/session.test.ts` con el recálculo de `AppState.estimate`
- [X] T047 [P] [US2] Escribir `src/app/features/prepare/format-card.spec.ts`: ajustes preparados, controles desactivados por formato, selección deducida y axe

### Implementation

- [X] T048 [P] [US2] Crear `ELECTRON/src/core/estimate.ts`: `outputBytes`, `savedBytes` (`Estimate.savedBytes`, data-model.md), `seconds` y `fitsInDestination`
- [X] T049 [US2] En `ELECTRON/src/core/session.ts`, aplicar `normalizeSettings` en `updateSettings` y recalcular `AppState.estimate` al cambiar archivos, destino o ajustes
- [X] T050 [US2] En `ELECTRON/src/core/plan.ts` y `ELECTRON/tests/unit/plan.test.ts`, extensión según `ConversionSettings.format` y error `COPY_INCOMPATIBLE` para orígenes que no sean AAC o ALAC
- [X] T051 [P] [US2] Crear `src/app/features/prepare/format-card.ts` con Signal Forms: cuatro ajustes preparados con `aria-pressed`, `ConversionSettings.format`, `bitrateKbps`, `channels`, `sampleRateHz`, `mode` y `normalize` (data-model.md), opciones no válidas desactivadas según contracts/ffmpeg.md y texto orientativo del diseño
- [X] T052 [US2] En `src/app/features/prepare/convert-card.ts` y `src/app/features/prepare/prepare.ts`, añadir el resumen estimado (tamaño, ahorro o aumento, tiempo, aviso de que puede no caber) y colocar la tarjeta de formato

**Checkpoint**: historias 1 y 2 funcionan.

---

## Phase 5: User Story 3 - Seguir y controlar la conversión (P3)

**Goal**: ver el detalle del avance, pausar, cancelar, reintentar y consultar el registro.

**Independent Test**: escenarios 6 a 8 de quickstart.md y el registro del escenario 9.

### Tests

- [X] T053 [P] [US3] Ampliar `ELECTRON/tests/unit/queue.test.ts`: pausa sin arrancar archivos nuevos, reanudación, cancelación en marcha y en pausa, reintento, velocidad y tiempo restante sin contar pausas, `activeElapsedSec` acumulado tras reintentar, y sobrescritura cancelada con el archivo anterior intacto; ampliar `ELECTRON/tests/unit/session.test.ts` con el registro, la vuelta a `preparing` al cancelar y el reintento desde `summary`
- [X] T054 [P] [US3] Escribir `src/app/features/converting/converting.spec.ts`: contadores, estados con texto además de icono, botones, anuncios `aria-live` y axe

### Implementation

- [X] T055 [US3] Añadir a `ELECTRON/src/core/queue.ts` pausa, reanudación, cancelación, reintento (`'all-failed'` o una tarea) y `processedSec`, `totalSec`, `speed`, `etaSec` y `activeElapsedSec` (acumulado entre reintentos) de `Batch` (data-model.md)
- [X] T056 [US3] Añadir a `ELECTRON/src/core/session.ts` el registro (`LogEntry.taskId`, `LogEntry.level`), la vuelta a `preparing` al cancelar conservando origen, destino y ajustes, y el reintento desde `summary` con revalidación del destino
- [X] T057 [US3] Añadir a `ELECTRON/src/ipc.ts` `pause`, `resume`, `cancel` (con confirmación de `ELECTRON/src/adapters/dialogs.ts`), `retry` y `getLog`, y conectar `ELECTRON/src/adapters/suspend.ts` en `ELECTRON/src/main.ts`
- [X] T058 [US3] En `ELECTRON/src/main.ts`, pedir confirmación al cerrar durante una conversión y, si se acepta, cancelar antes de cerrar
- [X] T059 [P] [US3] Crear `src/app/ui/status-icon.ts` y `src/app/features/converting/task-list.ts`: tabla con archivo, estado, progreso, duración y resultado, motivo del error y "Reintentar"
- [X] T060 [P] [US3] Crear `src/app/features/converting/log-dialog.ts` ("Ver registro", `<dialog>`)
- [X] T061 [US3] Completar `src/app/features/converting/converting.ts`: cabecera con formato y destino, porcentaje, duración procesada, tiempo restante, velocidad, contadores (incluidos los saltados si los hay), "Pausar"/"Reanudar", "Cancelar", registro y anuncios `aria-live` de contadores y errores

**Checkpoint**: historias 1 a 3 funcionan.

---

## Phase 6: User Story 4 - Revisar el resultado (P4)

**Goal**: comprobar cifras y errores, abrir la salida, guardar el informe y empezar otra.

**Independent Test**: escenario 9 de quickstart.md con al menos un error.

**Depende de**: US3, por el reintento (T055 y T056).

### Tests

- [X] T062 [P] [US4] Escribir `ELECTRON/tests/unit/report-csv.test.ts`: contracts/report-csv.md, escapado y neutralización de fórmulas; ampliar `ELECTRON/tests/unit/session.test.ts`: `saveReport` añade `.csv` y no escribe sobre un archivo de origen
- [X] T063 [P] [US4] Escribir `src/app/features/summary/summary.spec.ts`: cifras (tamaños solo de los convertidos y tiempo acumulado), ahorro o aumento, errores, acciones y axe

### Implementation

- [X] T064 [P] [US4] Crear `ELECTRON/src/core/report-csv.ts` según contracts/report-csv.md
- [X] T065 [US4] Añadir `openOutputFolder` y `saveReport` en `ELECTRON/src/core/session.ts`, `ELECTRON/src/adapters/dialogs.ts` y `ELECTRON/src/ipc.ts`; `saveReport` fuerza la extensión `.csv` y no escribe si la ruta es, por identidad, un archivo de origen (contracts/report-csv.md)
- [X] T066 [US4] Completar `src/app/features/summary/summary.ts`: tiempo empleado (acumulado), tamaño original y final y diferencia (solo de los archivos convertidos), bloque de errores con "Reintentar", formato, carpetas y los botones "Abrir carpeta de salida", "Guardar informe (CSV)" y "Nueva conversión"

**Checkpoint**: las cuatro historias funcionan.

---

## Phase 7: Polish

- [X] T067 [P] Sustituir `README.md` (ahora en UTF-16 parcial y con el texto de Angular CLI) por uno en UTF-8 con preparación, ejecución, pruebas, empaquetado y licencia de FFmpeg
- [ ] T068 Revisar las tres pantallas en la app real según el escenario 10 de quickstart.md (teclado, Narrador, contraste con axe DevTools, zoom al 200 %) y corregir en `src/app/` (2026-12-19: axe, teclado, foco y zoom al 200 % comprobados en la app sin empaquetar; faltan el Narrador y axe DevTools)
- [X] T069 Medir con 500 archivos (SC-005), comprobar SC-007 y completar un lote de 24 archivos y 38 horas con uno defectuoso (SC-004; vale audio sintético); calibrar los factores de tiempo en `ELECTRON/src/core/estimate.ts`
- [X] T070 Ejecutar todas las comprobaciones de `specs/001-batch-audio-conversion/quickstart.md` (incluido `npm run lint` en `ELECTRON/`) y corregir lo que falle (2026-12-19: escenarios 1 a 9 comprobados; el 10 queda en T068)
- [ ] T071 Compilar Angular con `npm run build` en la raíz, generar el instalador con `npm run make` en `ELECTRON/`, instalarlo en un equipo sin FFmpeg y repetir los escenarios 1 y 6 (2026-12-19: instalador generado y app empaquetada arranca; falta instalarlo y repetir los escenarios 1 y 6)

---

## Dependencies & Execution Order

```text
Setup ──► Foundational ──► US1 (MVP) ──┬──► US2 ──┐
                                       └──► US3 ──┴──► US4 ──► Polish
```

- US2 y US3 son independientes entre sí. Ambas tocan `session.ts`, así que si se hacen a la vez
  hay que coordinar ese archivo.
- US4 necesita el reintento de US3.
- Dentro de Foundational: T007 antes que T008, T010, T017, T018, T019, T021 y T072; T008 antes
  que T072; T072 antes que T017; T005, T006, T012 y T013 antes que T014; T005 y T013 antes que
  T015; T016 a T023 antes que T024.
- Dentro de cada historia: pruebas → core → adaptadores → sesión e IPC → interfaz.

## Parallel Examples

```text
US1: T025, T026, T027, T028, T029 y T073 (pruebas); después T030, T031, T032, T035 y T036;
     y en la interfaz T040, T041, T043 y T044.
US2: T046 y T047; después T048 y T051.
US3: T053 y T054; después T059 y T060.
US4: T062 y T063; después T064.
```

## Implementation Strategy

1. **MVP**: fases 1, 2 y 3 (T001 a T045, más T072 y T073). Parar y validar los escenarios 1 a 4.
2. **Entregas**: añadir US2, US3 y US4, validando cada checkpoint antes de seguir.
3. **Cierre**: fase 7.

El MVP no permite cancelar ni pausar (llegan con US3); cerrar la ventana detiene la conversión
sin dejar archivos a medias, pero sin pedir confirmación.

## Notes

- Confirmar cambios al terminar cada tarea o grupo lógico.
- Si T014 o T024 contradicen el plan, actualizar `plan.md`, `research.md` o `contracts/` antes de
  continuar.
