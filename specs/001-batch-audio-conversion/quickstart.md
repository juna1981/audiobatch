# Quickstart: validar la conversión por lotes

Las órdenes marcadas con (nueva) las crea la implementación.

## Preparación

```powershell
npm install
cd electron/mi-electron
npm install
npm run fetch:ffmpeg      # (nueva)
```

## Ejecutar

```powershell
# Terminal 1, en la raíz
npm start

# Terminal 2
cd electron/mi-electron
$env:AUDIOBATCH_DEV_URL = 'http://localhost:4200'
npm start
```

## Comprobaciones automáticas

```powershell
npm test                  # raíz: componentes y axe
npm run build
cd electron/mi-electron
npm run typecheck
npm test                  # (nueva)
npm run lint
```

## Datos de prueba

Una carpeta con dos vídeos, un audio, un vídeo sin pista de audio, una subcarpeta, dos archivos
con el mismo nombre y distinta extensión, y nombres con acentos. Guardar antes sus huellas:

```powershell
Get-ChildItem -Recurse -File <origen> | Get-FileHash
```

## Escenarios

| # | Hacer | Esperado |
|---|---|---|
| 1 | Elegir la carpeta y un destino vacío; convertir | Un audio por original, estructura replicada, el vídeo mudo con error, resumen automático |
| 2 | Elegir como destino el origen, una subcarpeta y una unión (`mklink /J`) que apunte dentro | Rechazados con mensaje |
| 3 | Elegir un solo archivo; destino su carpeta y luego una subcarpeta | Rechazado; aceptado |
| 4 | Convertir dos veces con "Saltar", "Renombrar" y "Sobrescribir" | Según [data-model.md](./data-model.md), reglas de destino |
| 5 | Probar cada ajuste preparado y comparar con `ffprobe` | Coincide; tamaño CBR a menos del 10 % del estimado |
| 6 | Con un lote largo: pausar, reanudar y cancelar | Efecto en menos de 2 s; ningún `.audiobatch-part` |
| 7 | Sobrescribir un archivo existente y cancelar a mitad | El archivo anterior sigue intacto |
| 8 | Cerrar la ventana a mitad; repetir matando la app desde el Administrador de tareas | Sin procesos `ffmpeg.exe`; sin audios incompletos |
| 9 | Ver lista, ver registro, reintentar, abrir carpeta, guardar CSV | Según [contracts/](./contracts/) |
| 10 | Recorrer las tres pantallas solo con teclado y con el Narrador; zoom al 200 %; axe DevTools | Sin incidencias |

Al terminar, las huellas de los originales son las mismas.

## Paquete

```powershell
npm run build
cd electron/mi-electron
npm run make
```

Instalar en un equipo sin FFmpeg y repetir los escenarios 1 y 6.
