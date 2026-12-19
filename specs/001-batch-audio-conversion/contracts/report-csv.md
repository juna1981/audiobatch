# Informe CSV

- UTF-8 con BOM, separador `;`, fin de línea CRLF (se abre bien en Excel en español).
- Nombre propuesto: `informe-conversion-AAAA-MM-DD-HHmm.csv`.
- Una fila por archivo, en el orden del lote.
- La extensión es siempre `.csv` (se añade si falta).
- Si la ruta elegida es, por identidad, un archivo de origen, no se escribe y se devuelve
  `IO_ERROR`.

| Columna | Contenido |
|---|---|
| `origen` | ruta completa |
| `destino` | ruta completa; vacío si no se generó |
| `resultado` | `Listo`, `Saltado` o `Error` |
| `motivo` | mensaje del error; vacío si no hay |
| `duracion_segundos` | entero; vacío si se desconoce |
| `tamano_origen_bytes` | entero |
| `tamano_salida_bytes` | entero; vacío si no se generó |

- Los campos con `;`, comillas o saltos de línea van entre comillas, con las comillas dobladas.
- Un texto que empiece por `=`, `+`, `-` o `@` se precede de `'` para que Excel no lo ejecute
  como fórmula.
