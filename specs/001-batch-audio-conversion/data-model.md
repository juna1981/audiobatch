# Data Model: Conversión por lotes a audio

Todo vive en memoria en el proceso principal. El renderer recibe una copia (`AppState`).

## AppState

| Campo | Tipo | Notas |
|---|---|---|
| `phase` | `preparing` \| `converting` \| `summary` | Decide la pantalla |
| `source` | `SourceSelection \| null` | |
| `destination` | `DestinationSelection \| null` | |
| `settings` | `ConversionSettings` | |
| `estimate` | `Estimate \| null` | Derivado |
| `batch` | `Batch \| null` | Fuera de `preparing` |

## SourceSelection

`kind` (`folder` \| `file`), `path` (lo elegido), `rootPath` (la carpeta, o la que contiene el
archivo), `scanning` (con contador), `files: MediaFile[]`, `totalBytes`, `totalDurationSec`.

El recuento por extensión de la pantalla se deriva de `files`. Elegir otro origen cancela el
análisis en curso, y mientras se analiza no se puede empezar (`NOT_READY`).

## MediaFile (solo lectura)

`id`, `relativePath`, `name`, `kind` (`video` \| `audio`, por extensión según FR-003),
`sizeBytes`, `durationSec | null`, `audio` (índice, códec, bitrate y disposición de cada pista),
`probeError | null`.

## DestinationSelection

`path`, `driveLabel`, `freeBytes`, `status`: `ok` \| `same-as-source` \| `inside-source` \|
`missing` \| `not-writable`.

- Origen carpeta: `same-as-source` y `inside-source` invalidan.
- Origen archivo: solo invalida `same-as-source`.
- Se recalcula al cambiar origen o destino y al pulsar "Convertir" o "Reintentar" (FR-007).

## ConversionSettings

| Campo | Valores | Por defecto |
|---|---|---|
| `format` | `mp3`, `m4a`, `opus`, `ogg`, `flac`, `wav`, `copy` | `mp3` |
| `bitrateKbps` | 64, 96, 128, 192, 256, 320 | 64 |
| `mode` | `cbr`, `vbr` | `cbr` |
| `channels` | 1, 2 | 1 |
| `sampleRateHz` | 22050, 44100, 48000 | 44100 |
| `normalize` | boolean | false |
| `includeSubfolders` | boolean | true |
| `keepStructure` | boolean | true |
| `onExisting` | `skip`, `overwrite`, `rename` | `skip` |

Una función pura `normalizeSettings` ajusta los valores no válidos según la tabla de
[contracts/ffmpeg.md](./contracts/ffmpeg.md). El ajuste preparado seleccionado se deduce
comparando formato, bitrate, modo, canales y frecuencia (con `copy`, solo el formato, porque el
resto no se aplica); no se guarda.

Cambiar `includeSubfolders` vuelve a analizar el origen.

## Estimate

`outputBytes`, `savedBytes` (negativo si el resultado ocupa más), `seconds`, `fitsInDestination`.

## Batch

`status` (`running` \| `paused` \| `finished`), `settings` (copia al empezar), `tasks`,
`processedSec`, `totalSec`, `speed`, `etaSec`, `activeElapsedSec` (sin contar pausas).

## ConversionTask

`id`, `fileId`, `targetPath`, `status`, `progress` (0 a 1), `processedSec`, `outputBytes | null`,
`errorCode | null`.

```text
queued ──► converting ──► done
  │             └───────► error ──(reintentar)──► queued
  ├──► skipped  (existe y la política es "saltar")
  └──► error    (no se puede convertir)
```

La pausa es un estado del lote; las tareas en curso siguen en `converting`. Cancelar mata los
procesos, borra los temporales, descarta el lote y vuelve a `preparing` con origen, destino y
ajustes intactos. Reintentar desde el resumen vuelve a `converting`.

"Nueva conversión" (`reset`) descarta el lote y el origen, conserva el destino y los ajustes y
vuelve a `preparing`. El destino se revalida al elegir el nuevo origen.

**Totales del resumen**: el tamaño original, el final y la diferencia suman solo las tareas en
`done`. `activeElapsedSec` se acumula entre reintentos y no cuenta las pausas ni el tiempo
detenido en el resumen.

`errorCode`: `NO_AUDIO`, `UNREADABLE`, `ACCESS_DENIED`, `SOURCE_MISSING`, `COPY_INCOMPATIBLE`,
`TARGET_IS_SOURCE`, `DISK_FULL`, `DESTINATION_UNAVAILABLE`, `UNKNOWN`. La interfaz los traduce.

## Reglas de destino

1. Los archivos se ordenan por `relativePath`; el resultado es repetible entre ejecuciones.
2. Destino = salida + ruta relativa (si se mantiene la estructura) + nombre + extensión nueva.
3. Si dos orígenes del lote dan el mismo destino (sin distinguir mayúsculas), el segundo recibe
   ` (2)` (o el siguiente número que no coincida con ningún otro destino del lote), sea cual sea
   `onExisting`.
4. Al empezar la tarea, si el destino es, por identidad, cualquiera de los orígenes →
   `TARGET_IS_SOURCE`, sea cual sea `onExisting`.
5. En otro caso, si el destino existe: `skip` → `skipped`; `rename` → siguiente número que no
   exista ni esté asignado a otra tarea del lote, y que queda reservado en ese momento;
   `overwrite` → se sustituye al terminar.

## LogEntry

`time`, `taskId | null`, `level` (`info` \| `error`), `message`. En los fallos incluye las
últimas líneas de FFmpeg.
