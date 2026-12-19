<!--
Sync Impact Report (quitar antes de hacer commit)

- Versión: plantilla sin rellenar → 1.0.0 (primera ratificación)
- Principios añadidos:
  I. Originales intocables
  II. Sin salidas a medias
  III. Aislamiento de procesos
  IV. Contrato IPC tipado y documentado
  V. Lógica de conversión testeable sin interfaz
  VI. TypeScript estricto y convenciones
  VII. Simplicidad y dependencias mínimas
- Secciones añadidas: Restricciones técnicas y de diseño; Flujo de desarrollo y puertas de
  calidad; Governance
- Secciones eliminadas: ninguna
- TODOs pendientes: ninguno
-->

# AudioBatch Constitution

AudioBatch es una aplicación de escritorio, solo para Windows, que convierte por lotes los
archivos de vídeo y audio de una carpeta en archivos de audio en una carpeta de salida.

## Core Principles

### I. Originales intocables

- La aplicación NUNCA DEBE modificar, mover ni borrar un archivo de origen.
- Los archivos de origen se abren solo para lectura.
- La ruta de un archivo de salida NUNCA DEBE coincidir con la de un archivo de origen, tampoco
  cuando el usuario elige sobrescribir los archivos existentes.

**Motivo**: perder un original es un daño que la aplicación no puede deshacer.

### II. Sin salidas a medias

- Ninguna operación DEBE dejar un archivo de salida incompleto.
- Si una conversión falla o se cancela, el archivo parcial DEBE borrarse.
- Si una conversión no llega a completarse, un archivo que ya existía en el destino NO DEBE
  quedar dañado.

**Motivo**: un archivo parcial parece válido y puede usarse o conservarse por error.

### III. Aislamiento de procesos

- FFmpeg y ffprobe DEBEN ejecutarse solo en el proceso principal de Electron.
- El renderer NUNCA DEBE acceder a Node directamente.
- `contextIsolation` DEBE estar activado y `nodeIntegration` desactivado.
- El renderer DEBE usar únicamente la API tipada que expone el preload.

**Motivo**: la interfaz no necesita acceso al sistema, y no dárselo limita el alcance de un fallo.

### IV. Contrato IPC tipado y documentado

- Toda comunicación entre main y renderer DEBE pasar por un contrato IPC tipado y documentado.
- Los canales y sus datos DEBEN definirse en un único sitio, compartido por ambos procesos.
- NO se permite exponer al renderer un envío genérico de mensajes a canales arbitrarios.

**Motivo**: un solo contrato evita que los dos procesos se desincronicen.

### V. Lógica de conversión testeable sin interfaz

- La cola, los estados y el cálculo de progreso DEBEN poder probarse sin interfaz.
- Esa lógica NO DEBE depender de Angular, de ventanas de Electron ni del DOM.
- Cada funcionalidad que la cambie DEBE incluir sus pruebas automáticas.

**Motivo**: es donde se concentran los errores y debe poder verificarse de forma rápida.

### VI. TypeScript estricto y convenciones

- TypeScript DEBE compilar en modo estricto y NO se permite `any`; si el tipo es desconocido se
  usa `unknown`.
- Todos los métodos públicos DEBEN tener JSDoc.
- Variables, funciones y métodos en camelCase; clases en PascalCase; constantes en
  UPPER_SNAKE_CASE.

**Motivo**: los tipos y un estilo único permiten retomar el código tras meses sin tocarlo.

### VII. Simplicidad y dependencias mínimas

- Ante dos soluciones válidas se DEBE elegir la más simple.
- NO se permiten abstracciones especulativas para necesidades que la aplicación aún no tiene.
- Cada dependencia nueva DEBE justificarse en el plan de la funcionalidad.

**Motivo**: es una aplicación de uso esporádico y su mantenimiento debe costar poco.

## Restricciones técnicas y de diseño

- **Plataforma**: solo Windows. No se da soporte a otros sistemas operativos.
- **Tecnología**: Angular para la interfaz (renderer) y Electron para el proceso principal.
- **Diseño de referencia**: `template/Conversor de audio.html`, con las pantallas Preparar
  conversión, Convirtiendo y Resumen final. La interfaz DEBE seguirlo; las desviaciones se
  justifican en la especificación o en el plan.
- **Accesibilidad**: la interfaz DEBE cumplir WCAG AA y superar las comprobaciones de AXE. Si el
  diseño de referencia no las cumple, prevalece la accesibilidad.
- **Guía de Angular**: las buenas prácticas de `CLAUDE.md` se aplican a todo el código Angular.

## Flujo de desarrollo y puertas de calidad

- Cada funcionalidad sigue el orden: especificación, plan, tareas e implementación.
- Cada plan DEBE comprobar el cumplimiento de estos principios y justificar las dependencias
  nuevas.
- Antes de dar una funcionalidad por terminada, la comprobación de tipos y las pruebas DEBEN
  pasar.
- Los cambios en la cancelación, los errores o la escritura de archivos DEBEN verificar los
  principios I y II.

## Governance

- Esta constitución prevalece sobre las demás prácticas del proyecto.
- **Enmiendas**: se hacen en este archivo, indicando qué cambia y por qué.
- **Versionado semántico**: MAJOR si se elimina o redefine un principio de forma incompatible;
  MINOR si se añade un principio o una sección, o se amplía de forma sustancial; PATCH para
  aclaraciones y correcciones de redacción.
- **Cumplimiento**: cada plan y cada revisión de código DEBEN comprobarlo. Una excepción solo es
  válida si queda escrita y justificada en el plan.

**Version**: 1.0.0 | **Ratified**: 2026-12-19 | **Last Amended**: 2026-12-19
