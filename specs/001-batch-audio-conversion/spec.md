# Feature Specification: Conversión por lotes a audio

**Feature Branch**: `001-batch-audio-conversion`

**Created**: 2026-12-19

**Status**: Draft

**Input**: User description: "App de escritorio para Windows que convierte por lotes los vídeos y audios de una carpeta a audio en otra carpeta, siguiendo el diseño de template/Conversor de audio.html. La carpeta de salida es obligatoria y distinta de la de origen: se elimina la opción "Junto a cada original" del diseño. La carpeta de salida tampoco puede estar dentro de la de origen."

**Aclaración (2026-12-19)**: la persona usuaria elige el origen, que puede ser un archivo o una carpeta, y también el destino.

**Diseño de referencia**: `template/Conversor de audio.html`, con las pantallas *Preparar conversión*, *Convirtiendo* y *Resumen final*.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Convertir un archivo o una carpeta (Priority: P1)

Una persona tiene una carpeta con grabaciones (por ejemplo, clases en vídeo) y quiere obtener el audio de todas en otra carpeta. Elige como origen una carpeta o un solo archivo, ve qué se va a convertir, elige una carpeta de salida y pulsa "Convertir". La aplicación convierte lo elegido con el ajuste por defecto ("Voz / clase") sin tocar los originales.

**Why this priority**: es la razón de ser de la aplicación. Con solo esta historia ya se obtiene el resultado buscado.

**Independent Test**: preparar una carpeta con vídeos y audios, convertirla a una carpeta vacía y comprobar que hay un audio reproducible por cada original y que los originales no han cambiado. Repetirlo eligiendo un solo archivo y comprobar que solo se genera su audio.

**Acceptance Scenarios**:

1. **Given** la aplicación recién abierta, **When** la persona elige una carpeta de origen con vídeos y audios, **Then** ve cuántos archivos hay, cuántos de cada extensión, el tamaño y la duración totales, y los primeros nombres con su duración y tamaño.
2. **Given** una carpeta de origen elegida y ninguna carpeta de salida, **When** la persona mira la pantalla de preparación, **Then** el botón de convertir está desactivado y se indica que falta la carpeta de salida.
3. **Given** una carpeta de origen elegida, **When** la persona elige como salida esa misma carpeta, **Then** la elección se rechaza con un mensaje que explica por qué y no se puede convertir.
4. **Given** una carpeta de origen elegida, **When** la persona elige como salida una carpeta situada dentro de la de origen, a cualquier profundidad, **Then** la elección se rechaza con un mensaje que explica por qué y no se puede convertir.
5. **Given** una carpeta de salida válida ya elegida, **When** la persona cambia la carpeta de origen y la salida pasa a ser igual a ella o a estar dentro, **Then** la salida se marca como no válida y no se puede convertir hasta elegir otra.
6. **Given** origen y salida válidos, **When** la persona pulsa "Convertir", **Then** se genera un audio por cada archivo en la carpeta de salida, se muestra el avance y al terminar aparece el resumen final.
7. **Given** la opción "Incluir subcarpetas" activada y "Mantener estructura de carpetas" activada, **When** termina la conversión, **Then** la carpeta de salida reproduce las subcarpetas del origen.
8. **Given** cualquier conversión, **When** termina, falla o se cancela, **Then** los archivos de origen siguen idénticos, en el mismo sitio y con el mismo nombre.
9. **Given** la aplicación en la pantalla de preparación, **When** la persona elige como origen un solo archivo, **Then** ve su nombre, duración y tamaño, las opciones de subcarpetas y estructura aparecen desactivadas y solo se convierte ese archivo.
10. **Given** un solo archivo como origen, **When** la persona elige como salida la carpeta que lo contiene, **Then** se muestra un mensaje que explica que no se puede escribir en la misma carpeta y no se puede convertir.
11. **Given** un solo archivo como origen, **When** la persona elige como salida una subcarpeta de la que lo contiene, **Then** la elección se acepta.

---

### User Story 2 - Elegir formato y calidad y prever el resultado (Priority: P2)

Antes de convertir, la persona elige uno de los ajustes preparados ("Voz / clase", "Equilibrado", "Alta calidad", "Copiar audio") o ajusta formato, bitrate, canales, frecuencia, bitrate constante o variable y normalización de volumen. Ve cuánto ocupará aproximadamente el resultado, cuánto ahorrará, cuánto tardará y si cabe en el destino.

**Why this priority**: permite adaptar el resultado al contenido (voz o música), pero el ajuste por defecto ya cubre el caso principal.

**Independent Test**: convertir la misma carpeta con distintos ajustes y comprobar que las características de los audios obtenidos coinciden con lo elegido y que el tamaño se acerca al estimado.

**Acceptance Scenarios**:

1. **Given** la pantalla de preparación, **When** la persona elige un ajuste preparado, **Then** los controles de formato, bitrate, canales y frecuencia muestran sus valores y la estimación se actualiza.
2. **Given** un ajuste preparado elegido, **When** la persona cambia un control a mano, **Then** ningún ajuste preparado aparece como seleccionado, salvo que la combinación coincida con uno.
3. **Given** un formato sin pérdida (FLAC o WAV) o la opción "Copiar audio", **When** se muestran los controles, **Then** los que no se aplican aparecen desactivados.
4. **Given** archivos de origen y unos ajustes elegidos, **When** cambia cualquiera de ellos, **Then** se actualizan el tamaño estimado, el ahorro, el tiempo estimado y el número de archivos del botón de convertir.
5. **Given** un tamaño estimado mayor que el espacio libre del destino, **When** se muestra el resumen estimado, **Then** se avisa de que puede no caber antes de empezar.

---

### User Story 3 - Seguir y controlar la conversión (Priority: P3)

Durante la conversión, la persona ve el avance total y por archivo, cuántos hay terminados, en curso, en cola y con error, y el tiempo restante. Puede pausar, reanudar, cancelar, reintentar un archivo con error y consultar el registro detallado.

**Why this priority**: con lotes de muchas horas es importante saber cómo va y poder detenerlo, pero la conversión funciona sin estos controles.

**Independent Test**: lanzar un lote largo que incluya un archivo sin pista de audio; pausar, reanudar, reintentar y cancelar, y comprobar en cada paso el estado mostrado y el contenido de la carpeta de salida.

**Acceptance Scenarios**:

1. **Given** una conversión en marcha, **When** la persona observa la pantalla, **Then** ve el porcentaje total, la duración procesada sobre la total, el tiempo restante, la velocidad y, por cada archivo, su estado y avance.
2. **Given** un archivo que no se puede convertir, **When** le llega el turno, **Then** se marca "Con error" con un motivo comprensible y el resto del lote continúa.
3. **Given** una conversión en marcha, **When** la persona pulsa "Pausar", **Then** el avance se detiene; **When** pulsa "Reanudar", **Then** continúa sin repetir lo ya convertido.
4. **Given** una conversión en marcha, **When** la persona pulsa "Cancelar" y lo confirma, **Then** se detiene, se borran los archivos a medias, se conservan los ya terminados y se vuelve a la preparación con los ajustes anteriores.
5. **Given** un archivo con error, **When** la persona pulsa "Reintentar", **Then** ese archivo vuelve a la cola sin afectar a los demás.
6. **Given** una conversión en marcha, **When** la persona intenta cerrar la aplicación, **Then** se pide confirmación y, si acepta, no queda ningún archivo a medias.

---

### User Story 4 - Revisar el resultado (Priority: P4)

Al terminar, la persona ve cuántos archivos se convirtieron y en cuánto tiempo, el tamaño original y final, el espacio ahorrado, los errores, el formato y las carpetas usadas. Puede abrir la carpeta de salida, guardar un informe, reintentar los fallidos o empezar otra conversión.

**Why this priority**: facilita comprobar el trabajo, pero los audios ya están en la carpeta de salida sin necesidad de esta pantalla.

**Independent Test**: completar un lote con al menos un error, comprobar que las cifras coinciden con el contenido real de las carpetas y probar cada acción.

**Acceptance Scenarios**:

1. **Given** un lote terminado, **When** aparece el resumen, **Then** las cifras de archivos, tamaños y ahorro coinciden con los archivos reales, y los tamaños y el ahorro cuentan solo los archivos convertidos.
2. **Given** el resumen, **When** la persona pulsa "Abrir carpeta de salida", **Then** se abre esa carpeta en el Explorador de Windows.
3. **Given** el resumen, **When** la persona pulsa "Guardar informe (CSV)" y elige dónde, **Then** se guarda una fila por archivo con su origen, destino, resultado, motivo del error, duración y tamaños.
4. **Given** el resumen con errores, **When** la persona pulsa "Reintentar", **Then** se vuelven a convertir solo los archivos fallidos.
5. **Given** el resumen, **When** la persona pulsa "Nueva conversión", **Then** vuelve a la pantalla de preparación sin origen elegido y conserva la carpeta de salida y los ajustes.

### Edge Cases

- La carpeta de origen no contiene ningún vídeo ni audio reconocido, o el archivo elegido no es de un tipo reconocido: se indica y no se puede convertir.
- La carpeta de salida se escribe de otra forma que señala al mismo sitio que el origen o a su interior (mayúsculas distintas, barra final, acceso mediante enlace o unión de carpetas, unidad asignada a una ruta de red): se rechaza igualmente.
- La carpeta de salida tiene un nombre que empieza igual que el origen (`D:\Clases` y `D:\Clases-audio`): es válida, porque no está dentro.
- La carpeta de salida contiene a la de origen: se permite, pero ningún archivo se escribe sobre un original; el que coincidiría se marca con error.
- Dos originales producen el mismo nombre de salida (`clase.mp4` y `clase.mkv`, o nombres iguales de subcarpetas distintas sin mantener la estructura): ambos se convierten, el segundo con un nombre distinto, sea cual sea la opción elegida para archivos existentes.
- Un archivo no tiene pista de audio, está dañado, está en uso o no se tiene permiso para leerlo: se marca con error y el lote continúa.
- Un archivo tiene varias pistas de audio: se convierte la pista predeterminada.
- "Copiar audio" con un original cuyo audio no puede guardarse en M4A sin recodificar: ese archivo se marca con error y se sugiere elegir otro ajuste.
- El disco de destino se llena, se desconecta o deja de admitir escritura durante la conversión: los archivos afectados se marcan con error y no quedan a medias.
- Los archivos de origen cambian o desaparecen entre el análisis y la conversión: el archivo afectado se marca con error.
- La aplicación se interrumpe de golpe (apagado, fallo): ningún archivo incompleto queda con apariencia de resultado válido.
- El resultado ocupa más que el original (por ejemplo, con WAV): el resumen muestra el aumento en lugar de un ahorro.
- Nombres con acentos u otros caracteres no latinos, y rutas muy largas: se tratan correctamente.
- La persona elige un archivo de origen como destino del informe CSV: no se escribe y se muestra un error.

## Requirements *(mandatory)*

### Functional Requirements

**Origen**

- **FR-001**: La persona usuaria DEBE poder elegir como origen una carpeta o un solo archivo, con los selectores de Windows. Elegir uno sustituye al anterior.
- **FR-002**: La aplicación DEBE ofrecer "Incluir subcarpetas", activada por defecto, y desactivarla cuando el origen sea un archivo.
- **FR-003**: La aplicación DEBE reconocer como mínimo los vídeos MP4, MKV, MOV, AVI, WMV, WEBM, M4V, FLV y TS, y los audios MP3, M4A, AAC, WAV, FLAC, OGG, OPUS y WMA, e ignorar el resto.
- **FR-004**: La aplicación DEBE mostrar el número de archivos encontrados, en total y por extensión (por ejemplo, "MP4 22 · MKV 2"), el tamaño y la duración totales, los primeros archivos y, bajo demanda ("Ver lista"), todos ellos.

**Destino**

- **FR-005**: La carpeta de salida es obligatoria: la aplicación NO DEBE permitir convertir sin ella. No existe ninguna opción para escribir junto a cada original.
- **FR-006**: La aplicación DEBE rechazar, con un mensaje que explique el motivo, una carpeta de salida no válida. Si el origen es una carpeta, no es válida esa misma carpeta ni ninguna de su interior, a cualquier profundidad y con independencia de "Incluir subcarpetas". Si el origen es un archivo, no es válida la carpeta que lo contiene; sus subcarpetas sí se admiten. La comparación DEBE hacerse por la ubicación real y no solo por el texto de la ruta.
- **FR-007**: La comprobación de FR-006 DEBE repetirse al cambiar el origen o la salida y justo antes de empezar.
- **FR-008**: La aplicación DEBE mostrar el espacio libre del destino y avisar si el tamaño estimado lo supera.
- **FR-009**: La aplicación DEBE ofrecer "Mantener estructura de carpetas", activada por defecto, y desactivarla cuando el origen sea un archivo.
- **FR-010**: La aplicación DEBE permitir elegir qué hacer si el archivo ya existe: Saltar (por defecto), Sobrescribir o Renombrar.

**Formato y calidad**

- **FR-011**: La aplicación DEBE ofrecer los ajustes preparados "Voz / clase" (por defecto: MP3, 64 kbps, mono), "Equilibrado" (MP3, 128 kbps, estéreo), "Alta calidad" (MP3, 256 kbps, estéreo) y "Copiar audio" (sin recodificar, M4A).
- **FR-012**: La aplicación DEBE permitir elegir formato (MP3, M4A/AAC, Opus, OGG Vorbis, FLAC, WAV), bitrate (64, 96, 128, 192, 256 o 320 kbps), canales (mono o estéreo), frecuencia (22,05, 44,1 o 48 kHz), bitrate constante o variable y normalización de volumen (desactivada por defecto).
- **FR-013**: La aplicación DEBE desactivar las opciones que no sean válidas para el formato elegido, de modo que no se pueda iniciar una combinación imposible.
- **FR-014**: La aplicación DEBE mostrar, antes de empezar, el tamaño estimado, el ahorro aproximado y el tiempo estimado, además de una orientación breve sobre la calidad.

**Conversión**

- **FR-015**: La aplicación NUNCA DEBE modificar, mover, borrar ni sobrescribir un archivo de origen.
- **FR-016**: Un archivo de salida solo DEBE aparecer con su nombre definitivo cuando esté completo. Los fallos y cancelaciones NO DEBEN dejar restos ni dañar un archivo que ya existiera en el destino.
- **FR-017**: La aplicación DEBE convertir varios archivos a la vez (dos en paralelo) y seguir con el resto cuando uno falle.
- **FR-018**: La aplicación DEBE mostrar el avance total y por archivo, los contadores de terminados, en curso, en cola y con error, los saltados si los hay, el tiempo restante y la velocidad.
- **FR-019**: La persona usuaria DEBE poder pausar y reanudar la conversión.
- **FR-020**: La persona usuaria DEBE poder cancelar la conversión, con confirmación previa.
- **FR-021**: La persona usuaria DEBE poder reintentar los archivos con error, durante la conversión y desde el resumen.
- **FR-022**: La aplicación DEBE ofrecer un registro detallado ("Ver registro") con lo ocurrido en cada archivo.

**Resumen**

- **FR-023**: Al terminar el lote, la aplicación DEBE mostrar automáticamente el resumen con archivos convertidos, saltados y con error, tiempo empleado, tamaño original y final, diferencia de espacio, formato y carpetas usadas. El tamaño original, el final y la diferencia DEBEN contar solo los archivos convertidos. El tiempo empleado DEBE acumular los reintentos, sin contar las pausas ni el tiempo detenido en el resumen.
- **FR-024**: Desde el resumen, la persona usuaria DEBE poder abrir la carpeta de salida, guardar un informe CSV y empezar una nueva conversión.

**Interfaz**

- **FR-025**: La interfaz DEBE estar en español y seguir las tres pantallas del diseño de referencia, incluida la barra de título con minimizar, maximizar y cerrar, con estas desviaciones: (a) se elimina "Junto a cada original" y la elección de destino queda como un único campo obligatorio; (b) se elimina el botón "Ver resumen final", porque el resumen aparece solo al terminar; (c) en "Origen" se añade "Elegir archivo…" junto a "Elegir carpeta…".
- **FR-026**: La interfaz DEBE cumplir WCAG AA: uso completo con teclado, foco visible, estados que no dependan solo del color y avance y errores anunciados a lectores de pantalla. Si el diseño de referencia no lo cumple, prevalece la accesibilidad.

### Key Entities

- **Lote de conversión**: una ejecución con su origen (archivo o carpeta), carpeta de salida, ajustes, lista de archivos, estado (preparado, en marcha, en pausa, terminado, cancelado) y totales.
- **Archivo de origen**: vídeo o audio elegido o encontrado en la carpeta, con nombre, ubicación relativa al origen, tipo, duración y tamaño. Solo se lee.
- **Tarea de conversión**: la conversión de un archivo de origen, con destino, estado (en cola, convirtiendo, listo, saltado, con error), avance, motivo del error y tamaño resultante.
- **Ajustes de conversión**: formato, bitrate, modo, canales, frecuencia, normalización, inclusión de subcarpetas, mantenimiento de la estructura y política para archivos existentes.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una persona que usa la aplicación por primera vez puede lanzar una conversión con el ajuste por defecto en menos de 1 minuto y sin instrucciones.
- **SC-002**: En el 100 % de las pruebas (éxito, error, cancelación y cierre), los archivos de origen quedan sin cambios y no queda ningún archivo de salida incompleto.
- **SC-003**: El 100 % de los intentos de usar una carpeta de salida no válida según FR-006 se rechazan con un mensaje antes de convertir.
- **SC-004**: Un lote de 24 archivos y 38 horas de duración se completa sin intervención, y un solo archivo defectuoso no impide convertir los otros 23.
- **SC-005**: Para una carpeta de 500 archivos, la lista y los totales aparecen en menos de 30 segundos, sin que la ventana deje de responder.
- **SC-006**: Con bitrate constante, el tamaño final difiere del estimado en menos de un 10 %.
- **SC-007**: El avance mostrado se actualiza al menos una vez por segundo, y pausar o cancelar surte efecto en menos de 2 segundos.
- **SC-008**: Las tres pantallas superan las comprobaciones de accesibilidad de AXE sin incidencias.

## Assumptions

- La usan una sola persona en su propio equipo con Windows; no hay cuentas, permisos ni conexión a internet.
- La aplicación incluye todo lo necesario para convertir: la persona usuaria no instala nada aparte.
- Cada ejecución empieza con los ajustes por defecto y sin carpetas elegidas; recordar preferencias queda fuera de esta versión.
- El número de conversiones en paralelo es fijo (dos) y no se configura.
- "Renombrar" añade un número al nombre, por ejemplo `clase (2).mp3`.
- "Saltar" cuenta el archivo como saltado, no como error.
- Los ajustes preparados usan 44,1 kHz.
- Fuera de alcance: convertir a vídeo, recortar o unir archivos, editar etiquetas, programar conversiones, elegir varios archivos sueltos a la vez, arrastrar y soltar, y reanudar un lote tras cerrar la aplicación.
