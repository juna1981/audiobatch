# Implementation Plan: Conversión por lotes a audio

**Branch**: `001-batch-audio-conversion` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

## Summary

Aplicación de escritorio para Windows que convierte un archivo o una carpeta de vídeos y audios a
audio en otra carpeta. Angular dibuja las tres pantallas del diseño; el proceso principal de
Electron guarda todo el estado, analiza los archivos con ffprobe y los convierte con FFmpeg
(dos a la vez). El renderer solo envía intenciones y muestra el estado que recibe: nunca maneja
rutas ni accede a Node. La lógica de rutas, cola, progreso y estimación es TypeScript puro y se
prueba sin interfaz.

## Technical Context

**Language/Version**: TypeScript 6.0 en modo estricto; Node 24 para las herramientas

**Primary Dependencies**: Angular 22.2; Electron 45.8 con Electron Forge 8.1 (ya presentes).
Nuevas: FFmpeg y ffprobe (build LGPL 9.1 incluida con la app), `koffi` (pausa), `vitest` en el
paquete de Electron y `axe-core` en la raíz

**Storage**: N/A. No se guarda nada entre sesiones; solo archivos de audio y el informe CSV

**Testing**: Vitest (lógica y adaptadores en Electron), `ng test` (componentes) con axe-core

**Target Platform**: Windows x64

**Project Type**: aplicación de escritorio

**Performance Goals**: 500 archivos analizados en menos de 30 s; progreso al menos cada segundo
(se emite cada 500 ms); pausar y cancelar en menos de 2 s

**Constraints**: sin conexión; originales solo en lectura; sin salidas a medias; WCAG AA

**Scale/Scope**: una persona usuaria, 3 pantallas, lotes de hasta unos cientos de archivos

## Constitution Check

*Comprobado antes de la investigación y de nuevo tras el diseño.*

| Principio | Cómo se cumple | Estado |
|---|---|---|
| I. Originales intocables | Entradas solo con `-i`. Antes de escribir, el destino se compara por identidad de archivo con todos los orígenes (`data-model.md`, reglas de destino) | Cumple |
| II. Sin salidas a medias | Se escribe en un temporal `.audiobatch-part` en la carpeta destino y se renombra al terminar; fallo o cancelación lo borran | Cumple |
| III. Aislamiento de procesos | FFmpeg y ffprobe solo en main; `contextIsolation` y `sandbox` activos, `nodeIntegration` desactivado, CSP | Cumple |
| IV. Contrato IPC | Un único módulo `shared/` y [contracts/ipc.md](./contracts/ipc.md); sin envío genérico; el renderer no pasa rutas | Cumple |
| V. Lógica testeable | `src/core/` sin Electron, Angular ni DOM; disco y procesos tras interfaces | Cumple |
| VI. TypeScript estricto | `strict: true` explícito en ambos `tsconfig`; sin `any`; JSDoc en métodos públicos | Cumple |
| VII. Simplicidad | Se reutiliza la base de Forge; sin librerías de UI ni de estado; dependencias justificadas abajo | Cumple |

**Dependencias nuevas**

| Dependencia | Para qué | Por qué no basta lo que hay |
|---|---|---|
| FFmpeg + ffprobe (binarios, LGPL) | Analizar y convertir | No hay alternativa en Node ni en Chromium |
| `koffi` | Suspender y reanudar FFmpeg al pausar (FR-019) | Node no puede suspender procesos en Windows |
| `vitest` (Electron) | Probar la lógica de conversión (principio V) | El paquete de Electron no tiene ejecutor de pruebas |
| `axe-core` (desarrollo) | Comprobar accesibilidad (SC-008) | No hay comprobación automática |

**Desviaciones respecto al diseño** (además de las tres de FR-025):

- El destino muestra la unidad y el espacio libre ("Unidad E: · 412 GB libres"), no el tipo de
  disco: saberlo exigiría consultas al sistema que no aportan a la decisión.
- Los botones de la barra de título son los nativos de Windows con los colores del diseño.
- El diseño es de 1100×720 fijo; la ventana real se puede redimensionar y tiene desplazamiento,
  para admitir zoom y pantallas pequeñas.

## Project Structure

### Documentation (this feature)

```text
specs/001-batch-audio-conversion/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── ipc.md
│   ├── ffmpeg.md
│   └── report-csv.md
└── tasks.md             # lo genera /speckit-tasks
```

### Source Code (repository root)

```text
shared/                          # tipos, canales y perfiles de conversión; sin dependencias
├── ipc-contract.ts
├── profiles.ts                  # límites por formato y ajustes preparados, para main y renderer
└── error-messages.ts            # texto de cada error, para la interfaz y el registro

src/app/                         # renderer (Angular)
├── core/                        # acceso a window.audioBatch y estado en signals
├── features/
│   ├── prepare/                 # Preparar conversión
│   ├── converting/              # Convirtiendo
│   └── summary/                 # Resumen final
└── ui/                          # barra de progreso, icono de estado, diálogos

electron/mi-electron/            # proceso principal (Forge)
├── src/
│   ├── main.ts                  # ventana, protocolo app://, seguridad
│   ├── preload.ts               # expone la API tipada
│   ├── ipc.ts                   # manejadores
│   ├── core/                    # puro: rutas, plan, perfiles, argumentos, progreso,
│   │                            #       cola, estimación, informe
│   └── adapters/                # disco, ffprobe, ffmpeg, suspensión, diálogos
├── tests/
├── scripts/fetch-ffmpeg.mjs     # descarga la versión fijada y verifica su SHA-256
└── vendor/ffmpeg/               # binarios; fuera de git
```

**Structure Decision**: se mantienen los dos paquetes que ya existen (Angular en la raíz,
Electron en `electron/mi-electron/`) y se añade `shared/` para el contrato. El plugin webpack de
Forge compila solo main y preload; el renderer lo compila Angular y se copia al paquete. La
plantilla de ejemplo (`renderer.ts`, `index.html`, `index.css`) y los makers que no son de
Windows se eliminan.

## Orden de construcción

1. **Base**: carga de Angular en Electron, seguridad, contrato IPC y descarga de FFmpeg.
2. **Verificación temprana** de lo no probado: tabla de formatos con el FFmpeg real y
   suspensión con `koffi` dentro de la app empaquetada.
3. **Historia 1**: rutas, análisis, cola y conversión segura, con sus pruebas.
4. **Historias 2 a 4**, en orden de prioridad.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Las opciones por formato de [contracts/ffmpeg.md](./contracts/ffmpeg.md) no se han probado | Prueba de integración en el paso 2; ajustar la tabla si falla |
| `koffi` puede no empaquetarse bien con webpack | Declararlo externo y copiarlo al paquete; probarlo en el paso 2 |
| `NtSuspendProcess` no es una API documentada de Windows | Aislada en un adaptador; alternativa: pausar sin empezar archivos nuevos |
| El instalador crece unos 150 MB por FFmpeg | Build compartida (no estática) y sin `ffplay` |
