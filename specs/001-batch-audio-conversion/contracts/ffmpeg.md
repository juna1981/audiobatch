# Contrato con FFmpeg

> **Por verificar**: esta tabla se basa en la documentación y el comportamiento conocido de los
> codificadores; no se ha probado con el binario fijado. La implementación debe incluir una
> prueba que ejecute cada combinación permitida.

## Análisis

```text
ffprobe -v error -print_format json -show_format -show_streams <origen>
```

## Conversión

```text
ffmpeg -hide_banner -nostdin -v error -y -progress pipe:1 -nostats
       -i <origen> -map 0:<pista> -vn -sn -dn -map_metadata 0
       <códec> [-af loudnorm=I=-16:TP=-1.5:LRA=11] [-ar N] [-ac N]
       -f <contenedor> <destino>.<id>.audiobatch-part
```

- Los argumentos se pasan como lista, sin intérprete de órdenes.
- `<pista>`: la de audio marcada como predeterminada o, si no, la primera.
- `-y` solo afecta al temporal, cuyo nombre es único.

## Opciones por formato

| `format` | Extensión / `-f` | Códec | Bitrate | Modo | Frecuencia | Límites |
|---|---|---|---|---|---|---|
| `mp3` | `.mp3` / `mp3` | `libmp3lame` | CBR `-b:a`; VBR `-q:a` | CBR, VBR | las tres | a 22,05 kHz, hasta 128 kbps |
| `m4a` | `.m4a` / `ipod` | `aac` | `-b:a` | CBR | las tres | mono a 22,05 kHz, hasta 128 kbps |
| `opus` | `.opus` / `opus` | `libopus` | `-b:a` | CBR (`-vbr off`), VBR (`-vbr on`) | solo 48 kHz | mono, hasta 256 kbps |
| `ogg` | `.ogg` / `ogg` | `libvorbis` | `-q:a` | VBR | las tres | — |
| `flac` | `.flac` / `flac` | `flac` | no | no | las tres | — |
| `wav` | `.wav` / `wav` | `pcm_s16le`, `-rf64 auto` | no | no | las tres | — |
| `copy` | `.m4a` / `ipod` | `-c:a copy` | no | no | la del origen | solo origen AAC o ALAC; sin normalizar ni canales |

Equivalencia de calidad variable:

| kbps elegidos | 64 | 96 | 128 | 192 | 256 | 320 |
|---|---|---|---|---|---|---|
| `libmp3lame -q:a` | 9 | 7 | 5 | 2 | 0 | 0 |
| `libvorbis -q:a` | 0 | 2 | 4 | 6 | 8 | 9 |

Lo que no se aplica se muestra desactivado; si el valor actual deja de ser válido, se baja al
máximo permitido.

## Resultado

| Situación | Tarea |
|---|---|
| Código de salida 0 | renombrar el temporal → `done` |
| Sin pista de audio (detectado antes) | `error` `NO_AUDIO` |
| `copy` con otro códec (detectado antes) | `error` `COPY_INCOMPATIBLE` |
| Código distinto de 0 | borrar el temporal → `error` según el mensaje, o `UNKNOWN` |
