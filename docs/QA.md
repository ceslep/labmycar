# QA — Guía de aceptación (SPA LabMyCar)

Pruebas manuales contra el backend real (`https://mycar.iedeoccidente.com/libphp`).
Cada caso debe cumplirse para considerar migrado el flujo equivalente de la app Flutter
y del manual `manual_usuario.html`.

## 1. Acceso y sesión
- [ ] `/login` muestra "Laboratorio MyCar IPS" y pide la clave T.P.
- [ ] Clave correcta → entra a Inicio; clave incorrecta → mensaje; vacía → "Ingrese la clave".
- [ ] Con la red del servidor caída (o URL errónea) aparece el banner "Sin conexión" y en el
      login se ve el motivo técnico (URL + detalle) con "Probar servidor".
- [ ] Si aparece el banner sin motivo claro, reportar el detalle del banner (clic en el texto)
      y las líneas `[API] …` de la consola.

## 2. Pacientes
- [ ] Listado con buscador (≥3 caracteres consulta toda la base) y tarjeta por paciente.
- [ ] Cada tarjeta muestra el icono de género: **hombre** (masculino), **mujer** (femenino) o el genérico
      atenuado si `genero` no está registrado; el globo del icono indica el género.
- [ ] Listado con 200+ pacientes, búsqueda por identificación/nombre/teléfono.
- [ ] "Nuevo paciente": validaciones (id ≥6, nombres ≥3, apellidos ≥5, tel ≥10 si se indica,
      correo con formato, fecha no futura).
- [ ] Guardar crea el paciente (reaparece en el listado al volver).
- [ ] Editar (lápiz) → cambia datos → guardar → listado actualizado.

## 3. Asignación de exámenes
- [ ] `/crear-examen`: buscar paciente inexistente avisa y permite registrarlo.
- [ ] Paciente no encontrado → **Registrar paciente** abre el formulario con la **identificación ya escrita**
      (la que se digitó en la búsqueda) y conserva la fecha elegida.
- [ ] Al guardar ese paciente se **vuelve a «Nuevo examen»** con el paciente ya buscado y la misma fecha;
      desde ahí se continúa con «Asignar exámenes».
- [ ] Catálogo cargado (~250+), filtro por texto, preselección de exámenes ya asignados.
- [ ] Al pulsar **Asignar exámenes** se abre el diálogo «Confirmar entidad de la asignación» con la entidad
      propuesta (la del paciente) y se puede **cambiar** antes de continuar (o dejar «Sin entidad», que avisa).
- [ ] La entidad aparece en el paso 2 y en el resumen del paso 3 con botón **Cambiar**, y se guarda en cada
      registro de `examenes` asignado (comprobable en `/entidades` o en el desplegable de cada examen).
- [ ] Guardar reemplaza las asignaciones del paciente+fecha (DELETE+INSERT) y el paciente
      queda con sus exámenes en "Pendiente"; los ya realizados de esa fecha conservan su entidad salvo que se
      marque «Aplicar también a los exámenes ya realizados».

## 4. Registro de resultados (por tipo)
Para al menos un paciente de prueba, registrar y guardar cada tipo y verificar que pasa a "Realizado":
- [ ] Tipo 1 y Tipo 2 (valoración + observaciones, dropdown si el examen tiene opciones).
- [ ] Tipo 3 Parcial de orina (27 parámetros).
- [ ] Tipo 4 Coprológico (macroscópico, parásitos quistes/trofozoítos, helmintos, sangre oculta).
- [ ] Tipo 5 Hemograma (20 parámetros + observaciones). Validar guardado; probar botón LAN con el equipo Rayto.
- [ ] Tipo 5: con `hemogramaRayto.json` poblado, el reporte (**Imprimir / ver reporte**) muestra el bloque
      «Gráficas del analizador» con las curvas WBC/RBC/PLT; sin JSON el reporte sale igual que antes.
- [ ] Tipo 5: el **PDF del servidor** (botón «Ver PDF del servidor») también incluye las tres curvas,
      con eje en fL y líneas de umbral, y cabe en **una sola página** (tabla + histogramas + firma).
- [ ] Tipo 5: el botón LAN guarda la respuesta del equipo en `json` y la conserva al reguardar.
- [ ] Tipo 6 Frotis vaginal · Tipo 8 Perfil lipídico.
- [ ] Reguardar el mismo examen (REPLACE) no duplica resultados visibles.

## 4.1 Análisis de salud del paciente
- [ ] En `/paciente/:id/examenes` (y en el portal) aparece la tarjeta "Análisis de salud" con los
      hallazgos por examen y el botón **Recalcular**.
- [ ] Con un hemograma de HGB baja + MCV bajo, la tarjeta muestra en **Posibles enfermedades compatibles**
      «Anemia microcítica hipocrómica (sugiere ferropenia)» con su sustento y «Para confirmar o descartar».
- [ ] Con nitritos positivos en orina sugiere ITU bacteriana (compatibilidad alta) y con glucosa + cetonas
      en orina sugiere descartar cetoacidosis diabética.
- [ ] Con VIH/VDRL/dengue **reactivos** en una valoración (tipo 1/2) aparece la sospecha correspondiente;
      con el resultado **negativo** no aparece.
- [ ] Con resultados normales, ni hallazgos ni posibles enfermedades.
- [ ] El aviso «No es un diagnóstico» y la sugerencia de exámenes confirmatorios se ven siempre.

## 5. Reportes / PDF
- [ ] Imprimir un examen y "Imprimir todos" abren la **vista previa en un modal** (escritorio: visor centrado
      tipo PDF con botón Imprimir/PDF y Cerrar; móvil: pantalla completa con el resultado y botón Imprimir).
- [ ] "Imprimir / PDF" abre el diálogo del navegador (Guardar como PDF correcto); Esc o clic fuera cierran el modal.
- [ ] Comparar formato con los PDF actuales de `printphp` (A/B): valores de referencia de
      `constante2` aún pendientes de replicar si el laboratorio los usa.

## 6. Configuración y catálogo
- [ ] Guardar datos del laboratorio sin vaciar la T.P. (evita bloqueo de acceso).
- [ ] Subir/ver logo y firma; verificar que `printphp/firma.png` y `logo.png` se actualizan.
- [ ] Editar un procedimiento y guardar; eliminar uno de prueba con confirmación.
- [ ] Opciones de valoración: agregar/quitar/guardar items para un examen tipo 1/2 y
      verlas en el registro.
- [ ] Tab **Firmas**: agregar un bacteriólogo con nombre, T.P., imagen y periodo de trabajo. Un periodo que
      se solape (con otra firma o dentro de la misma) **bloquea** el guardado e indica el solape.
- [ ] Una firma sin periodos solo se admite si es la única; con más firmas el sistema pide fechas.
- [ ] Guardar y comprobar que `printphp/firmas.json` cambia (queda respaldo en `firmas.json.bak`) y que el
      reporte de una fecha del nuevo periodo imprime **esa** firma (vista del sistema **y** PDF del servidor:
      `printphp/print_examen.php?identificacion=…&fecha=…`).
- [ ] Firma equivocada: revisar que ninguna firma tenga fechas ilegibles (aparecen en rojo en el tab, p. ej.
      `"hasta": "..."`); el tab no deja guardar hasta corregirlas, pero mientras tanto el servidor las trata
      como periodo abierto y la firma sale mal en el reporte.
- [ ] Fecha del reporte en el **último día** de un periodo (p. ej. `hasta` 2026-04-17 con examen del 2026-04-17)
      imprime la firma de ese periodo, incluso si la fecha trae hora.
- [ ] Las fechas sin ninguna firma se avisan como "Fechas sin firma asignada" (aviso, no bloquea).

## 7. Panel y portal
- [ ] Panel "Por fecha": resumen del día correcto; enlace a paciente. **Consultar un rango que incluya
      días sin exámenes no debe dar error de consola (listas vacías normalizadas).**
- [ ] Panel "Buscar paciente": resultados por id/nombre (búsqueda avanzada y estadísticas).
- [ ] Resumen "Por entidad" clicable, Hoy/Ayer, "Mostrar más", exportar CSV.
- [ ] Cambiar entidad de un examen desde el desplegable (requiere `setEntidad.php` sincronizado).
- [ ] **Resultados** (`/resultados`): filtro por entidad en "Hoy" y en "Días con resultados"; en la lista de
      exámenes del día, el botón de entidad permite cambiarla y se guarda **solo ese registro**
      (`examenes.identificacion + fecha + codexamen`), sin afectar los demás exámenes del paciente.
- [ ] **Resultados**: el nombre del paciente va acompañado del icono de género (hombre/mujer) tanto en las
      tarjetas de "Hoy" como en el detalle de "Días con resultados" (que ahora muestra el nombre y no solo la CC).
- [ ] Portal `/portal` (sin login): consultar con identificación + año de nacimiento o 4
      últimos del teléfono; solo se imprime reportes "Realizado".

## 7.1 Módulo Entidades (`/entidades`)
- [ ] Presets de fecha (hoy, ayer, 7/30 días, mes actual, mes anterior, año, todo) y rango manual.
- [ ] Filtros combinados: una o varias entidades, "Sin entidad", estado y búsqueda por paciente,
      identificación o examen; los totales y el resumen responden a los filtros.
- [ ] Los chips de entidad muestran `ENTIDAD (n)` según el rango de fechas y **no aparecen** las que están
      en 0 ni las que tienen nombre numérico (p. ej. `0`).
- [ ] El resumen por entidad cuadra con el detalle (exámenes = realizados + pendientes por entidad) y el
      botón "Sin entidad" encuentra los registros sin asignar.
- [ ] Cambiar la entidad de un registro desde el detalle; "Todo el día" aplica el cambio a los exámenes de
      ese paciente en esa fecha.
- [ ] Exportar CSV de resumen y de detalle (se abren bien en Excel, con acentos).
- [ ] **Informe profesional**: vista previa con la cabecera del laboratorio, período, resumen por entidad,
      desglose por tipo de examen, detalle y firma del bacteriólogo vigente a la fecha final; se imprime o
      se guarda en PDF.
- [ ] Requiere subir `libphp/entidadesDatos.php` y que el token de sesión esté vigente (si caduca: 403).

## 7.2 Módulo Insumos (`/insumos`)
- [ ] **Catálogo**: crear insumos con unidad y costo unitario; editar, desactivar y eliminar (al eliminar
      se quitan también de las recetas). Un nombre repetido avisa «Ya existe un registro con ese nombre».
- [ ] Definir la receta de un examen (insumos + cantidad) y ver el «costo estimado por examen» en pantalla.
- [ ] **Resumen**: con un período y entidad, el gasto total = Σ (cantidad × costo) de los exámenes
      **realizados**; comprobar a mano con un examen de costo conocido.
- [ ] La tabla por insumo cuadra con la de por examen, y el `% del gasto` suma ~100%.
- [ ] **Exámenes**: marcar un registro como «Sin insumo» (p. ej. remitido a laboratorio foráneo) → su costo
      pasa a 0 y baja el gasto total; quitar la marca lo restaura. Probar «Marcar sin insumo» en lote.
- [ ] Con `Exámenes: Pendientes` avisa que el gasto es **proyectado**.
- [ ] Los exámenes sin receta aparecen listados para completarla (y bajan la «cobertura de recetas»).
- [ ] CSV de consumo, por examen y detalle; informe imprimible con cabecera del laboratorio y firma vigente.
- [ ] La primera vez, los endpoints crean solos `insumos`, `insumo_procedimiento` e `insumo_examen_excluido`
      (requiere subir `libphp/insumos.php`, `libphp/insumosDatos.php` y `libphp/insumos_db.php`).

## 8. Bloqueo normativo de resultados emitidos
- [ ] Guardar un resultado pendiente → el examen pasa a "Realizado" y al abrirlo queda **solo lectura**
      (campos deshabilitados, candado, sin Guardar).
- [ ] Intentar re-guardar por la SPA no debe funcionar; el servidor responde "Resultado ya realizado".
- [ ] "Imprimir" de un resultado emitido funciona sin intentar guardar.

## 9. Build / despliegue
- [ ] `npm run check` → 0 errores/0 warnings.
- [ ] `npm run build` → OK.
- [ ] `npm run build:app` y subir `dist/` a `/libphp/app/`; abrir la URL pública y repetir
      las pruebas 1–8 (sin CORS, mismo origen).
- [ ] Responsive: ≥900 px barra lateral; <900 px barra inferior móvil.
