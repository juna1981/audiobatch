# Contrato IPC

Definido en `shared/ipc-contract.ts`, que importan main, preload y renderer. El preload expone
`window.audioBatch`; no hay ningún envío genérico.

## Órdenes (renderer → main, `invoke`)

Todas devuelven `CommandResult`: `{ ok: true }` o `{ ok: false, error }`, salvo las indicadas.
Canales con el prefijo `audiobatch:`.

| Método | Fase válida | Efecto |
|---|---|---|
| `getState()` → `AppState` | cualquiera | Estado inicial |
| `chooseSourceFolder()` | `preparing` | Selector de carpeta y análisis |
| `chooseSourceFile()` | `preparing` | Selector de archivo y análisis |
| `chooseDestination()` | `preparing` | Selector de carpeta y validación |
| `updateSettings(changes)` | `preparing` | Recibe solo los ajustes que cambian; normaliza y recalcula la estimación |
| `start()` | `preparing` | Revalida y empieza el lote |
| `pause()` / `resume()` | `converting` | Suspende o reanuda |
| `cancel()` | `converting` | Pide confirmación nativa; si acepta, cancela |
| `retry(target)` | `converting`, `summary` | `target`: id de tarea o `'all-failed'` |
| `reset()` | `summary` | "Nueva conversión": conserva destino y ajustes, sin origen |
| `openOutputFolder()` | `summary` | Abre el Explorador en el destino del lote |
| `saveReport()` → `{ saved }` | `summary` | Diálogo de guardar y CSV; nunca sobre un archivo de origen |
| `getLog()` → `LogEntry[]` | `converting`, `summary` | Registro detallado |

Errores: `WRONG_PHASE`, `INVALID_ARGUMENT`, `NOT_READY` (falta origen, destino válido o
archivos, o análisis en curso), `IO_ERROR`. Cerrar un selector sin elegir devuelve
`{ ok: true }` sin cambios. Elegir otro origen cancela el análisis en curso.

## Eventos (main → renderer)

| Método | Carga | Frecuencia |
|---|---|---|
| `onStateChanged(callback)` → función para darse de baja | `AppState` completo | En cada cambio; durante análisis y conversión, como mucho cada 500 ms |

## Reglas

- El renderer **nunca envía rutas**: todas se eligen en diálogos de main.
- Main valida el emisor y los argumentos de cada orden.
- El cierre de la ventana durante una conversión lo gestiona main: confirmar, cancelar, cerrar.
