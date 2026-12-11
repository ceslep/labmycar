# Gráficas del hemograma en el reporte PDF

El procedimiento **3001** (`HEMOGRAMA IV…`, tabla `hemogramaRayto`) guarda en la
columna **`json`** la respuesta cruda del analizador (valores + curvas de
distribución). El reporte del paciente ahora dibuja esas curvas (WBC, RBC y PLT)
dentro del mismo PDF, debajo de la tabla de resultados.

## Dónde está implementado

| Archivo | Responsabilidad |
|---|---|
| `src/lib/reportes/hemograma.ts` | Lee el JSON, detecta las series y genera SVG imprimible. |
| `src/lib/reportes/print.ts` | Inserta el bloque «Gráficas del analizador» en el reporte de la SPA (individual y conjunto). |
| `libphp/printphp/graficas_hemograma.php` | Genera las mismas curvas en SVG para el PDF del servidor (dompdf). |
| `libphp/printphp/print_examen.php` y `imprimirTodo.php` | Incluyen las gráficas en el PDF del servidor. |
| `src/routes/RegistroExamen.svelte` | Al usar **Importar (LAN)** guarda la respuesta completa del equipo en `hemogramaRayto.json`; al guardar conserva el JSON existente. |
| `src/lib/schemas/resultados.ts` | Mantiene `json` entre las columnas que se conservan al guardar (tipo 5). |
| `libphp/printphp/print_examen.php` y variantes | Ya no imprimen la columna `json` como si fuera un resultado. |

## Formatos de JSON reconocidos

La estructura real del equipo (Aquarius 3 / Rayto) es la que se usa como
preferente:

```json
{
  "graphs": {
    "WBC": {
      "name": "WBC",
      "points": [0, 0, 186, 174, "..."],
      "Channels": 256,
      "WMarker1": 22,
      "WMarker2": 92,
      "WMarker3": 122,
      "Scale(fl)": 400
    },
    "RBC": { "name": "RBC", "points": ["..."], "Channels": 256, "RMarker1": 43, "Scale(fl)": 200 },
    "PLT": { "name": "PLT", "points": ["..."], "Channels": 256, "PMarker1": 11, "PMarker2": 171, "Scale(fl)": 50 }
  },
  "params": { "WBC": { "value": "16.14", "unit": "10^9/l", "flags": "H" } },
  "header": { "Patient Name": "..." },
  "raw_text": "..."
}
```

Para cada serie:

- **Eje X en fL:** `x = canal * Scale(fl) / Channels` (WBC 0–400 fL, RBC 0–200 fL,
  PLT 0–50 fL). El eje se rotula con `0` y la escala del equipo.
- **Marcadores:** `WMarker1..3`, `RMarker1`, `PMarker1..2` se convierten con el
  mismo factor y se dibujan como líneas verticales punteadas (umbrales de las
  poblaciones).
- **`params`, `header`, `raw_text`, `flags`, `device`:** no se grafican; la tabla
  de resultados sigue tomando los valores de las columnas de `hemogramaRayto`.

También se aceptan estructuras alternativas, entre otras:

```json
{ "WBC": [1, 4, 9, 12, 9, 4, 1], "RBC": [...], "PLT": [...] }
```

```json
{ "histogramas": { "WBC": { "x": [35, 40, 45], "y": [1, 3, 9] } } }
```

```json
{ "WBC_HIST": "1,4,9,12,9,4,1", "RBC_HIST": "..." }
```

```json
{ "histogramas": [
  { "nombre": "WBC", "datos": [ ... ] },
  { "nombre": "RBC", "datos": [ ... ] },
  { "nombre": "PLT", "datos": [ ... ] }
] }
```

También se toleran:

- JSON dentro de otro JSON (doble codificación) y BOM.
- Pares `[x, y]` o `[{ "x": 35, "y": 2 }, ...]`.
- Claves en mayúsculas/minúsculas y en español: `WBC`, `Leucocitos`,
  `RBC`, `Eritrocitos`, `PLT`, `Plaquetas`, `WBC_HIST`, `histWBC`, etc.
- Tres arreglos de números sin nombre: se asignan en orden **WBC, RBC, PLT**.
- Estados con `hist`, `curva`, `canales`, `distribución`, `frecuencia`, etc.

Las listas de menos de 24 valores que no parezcan histogramas se ignoran, para
no graficar por error listas de parámetros. Si el JSON está vacío o no contiene
curvas, el reporte sale exactamente como antes.

## Cómo comprobarlo con un registro real

```sql
SELECT id, identificacion, fecha, json
FROM hemogramaRayto
WHERE id = 2053;
```

Luego, en la app: paciente → examen de hemograma → **Imprimir / ver reporte**.
La vista previa (y el PDF que se guarda desde el navegador) muestra el bloque
«Histogramas del analizador». El botón **Ver PDF del servidor** también las incluye
(`printphp/print_examen.php` e `imprimirTodo.php`).

> En este despliegue la API está en `/libphp/` pero los reportes del servidor
> están en la raíz `/printphp/`; `getPrintBaseUrl()` quita `/libphp/` para que el
> botón abra esa copia, que es la que tiene los histogramas.

> En el PDF del servidor, el hemograma usa márgenes, tabla y firma compactos
> para que la tabla, los tres histogramas y la firma quepan en **una sola
> página** (la firma ya no se parte a una segunda hoja).

## Poblar la columna `json`

1. **Desde la app:** en el registro del hemograma, **Importar (LAN)** toma la
   respuesta del servicio `http://127.0.0.1:3000/dataHemat`, llena los 20
   parámetros y guarda la respuesta completa en `json` al guardar.
2. **Desde el middleware/equipo:** puede escribir directamente en
   `hemogramaRayto.json`; el `SELECT *` de `getHemogramaRaytoNew.php` ya la
   devuelve y el reporte la interpreta.

La migración idempotente para crear la columna (si aún no existe) está en
`docs/sql/hemograma-json.sql`.
