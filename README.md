# LabMyCar — SPA de Laboratorio Clínico (Svelte 5 + TypeScript + Tailwind)

Migración de la aplicación Flutter **"mycar"** (gestión de laboratorio clínico) a una SPA
de escritorio-first responsive, consumiendo el backend PHP existente en
`https://mycar.iedeoccidente.com/libphp/`.

## Comandos

| Tarea | Comando |
|---|---|
| Desarrollo | `npm run dev` |
| Verificación (tipos) | `npm run check` |
| Build producción (raíz) | `npm run build` |
| Build para servirse bajo `/libphp/app/` | `npm run build:app` |
| Build para servirse bajo `/new/` | `npm run build:new` |
| Build en otra ruta cualquiera | `$env:APP_BASE='/otra/'; npm run build` |
| Vista previa del build | `npm run preview` |

## Módulos (rutas con hash)

- `/login` — acceso del laboratorio (clave T.P. de `configuracion`).
- `/inicio` · `/pacientes` · `/pacientes/nuevo` · `/paciente/:id/editar` · `/paciente/:id/examenes`
- `/crear-examen` — asistente 3 pasos (paciente+fecha → catálogo → guardar `guardarExamenes.php`).
- `/registro/:id/:codexamen/:fecha/:tipo` — registro de resultados (tipos 1,2,3,4,5,6,8) con esquema declarativo.
- `/resultados` · `/configuracion` (Laboratorio + Procedimientos + opciones) · `/procedimiento/:codigo`
- `/panel` — gestión por fecha y búsqueda de pacientes con exámenes.
- `/entidades` — **módulo de entidades**: filtros por rango de fechas (presets), entidad(es), estado y
  búsqueda; resumen por entidad con tasa de realización, desglose por tipo de examen, detalle paginado con
  reasignación de la entidad **por registro** (`examenes`), exportación CSV e **informe profesional** imprimible.
- `/portal` — consulta pública de resultados (identificación + número verificador).
- `/insumos` — **módulo de insumos**: catálogo de materias primas con costo unitario, receta de consumo por
  examen, cálculo del gasto estimado de los exámenes realizados, marcas «sin insumo gastado» por registro
  (remitidos a laboratorio foráneo), CSV e informe imprimible. Tablas propias: `insumos`,
  `insumo_procedimiento` e `insumo_examen_excluido` (se crean solas la primera vez).
- **Análisis de salud** (tarjeta en `/paciente/:id/examenes` y en el portal): hallazgos por examen y
  **posibles enfermedades compatibles** con el patrón de resultados (orientativas, nunca un diagnóstico),
  cada una con su sustento y los exámenes sugeridos para confirmar/descartar.

## Arquitectura

```
src/
├─ App.svelte            # Sesión, banner de conexión y despacho de rutas
├─ lib/
│  ├─ api/laboratorio.ts # Cliente HTTP tipado de los endpoints PHP
│  ├─ core/              # config (URL base), http (fetch + serverDown + CORS text/plain)
│  ├─ models/            # Tipos 1:1 con bd.sql y respuestas del servidor
│  ├─ schemas/resultados.ts  # Esquemas declarativos de los formularios de examen
│  ├─ salud/             # valores.ts (helpers puros) · analisis.ts (hallazgos por examen)
│  │                     # enfermedades.ts (reglas de posibles enfermedades)
│  ├─ entidades/         # resumen.ts (informe/CSV) · filtros.ts (presets de fechas)
│  ├─ insumos/           # calc.ts (gasto, cobertura, CSV) del módulo de insumos
│  ├─ reportes/print.ts  # Generación de reportes HTML imprimibles (PDF en cliente)
│  ├─ stores/            # Sesión y toasts (runes)
│  └─ ui/                # Iconos, campos, estados, tarjetas, toasts…
└─ routes/               # Páginas (una por módulo)
```

### Notas técnicas
- **CORS**: el backend responde `Access-Control-Allow-Origin: *` pero no completa
  preflight OPTIONS; el cliente envía el JSON sin `Content-Type` explícito
  (`text/plain`, exento de preflight), igual que el cliente Dart original.
- **PDF**: los reportes se generan en el navegador (HTML + CSS de impresión) y se
  imprimen/guardan como PDF con el diálogo nativo. No dependen de `printphp/`.
  El hemograma (código 3001) incluye las **curvas del analizador** (WBC/RBC/PLT)
  leídas de `hemogramaRayto.json`, tanto en el reporte de la SPA como en el PDF
  del servidor (`printphp/print_examen.php`); ver `docs/hemograma-graficas.md`.
- **Despliegue**: `npm run build:app` genera `dist/` con base `/libphp/app/`;
  súbalo a `https://mycar.iedeoccidente.com/libphp/app/` (mismo origen que la API,
  sin CORS) mediante tu sincronización WinSCP.
  - **Otra ruta** (p. ej. `https://mycar.iedeoccidente.com/new`): `npm run build:new`
    deja el build en `dist-new/` con base `/new/`; suba su **contenido** a `public_html/new/`.
    Para cualquier otra ruta: `$env:APP_BASE='/otra/'; npm run build`.
  - La ruta de la carpeta **no** afecta a la API: el cliente usa la URL absoluta
    `https://mycar.iedeoccidente.com/libphp/` (editable en `localStorage` con la clave
    `labmycar:base_url`). El router es por **hash** (`#/configuracion`), así que no hace
    falta ninguna regla de reescritura ni `index.php` de respaldo.
  - Los recursos se resuelven con `import.meta.env.BASE_URL` (imágenes `thiings/`,
    assets). Si añade rutas absolutas nuevas tipo `/imagen.png`, romperán fuera de la raíz.
- La carpeta `libphp/` es el espejo del backend; **no** es parte del build de la SPA.
