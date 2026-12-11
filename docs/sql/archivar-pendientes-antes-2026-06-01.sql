-- ============================================================================
-- Archivar los exámenes PENDIENTES anteriores al 01/06/2026
-- ============================================================================
-- Ejecutar en phpMyAdmin (pestaña SQL) sobre la base del laboratorio.
--
-- ⚠ IMPORTANTE (por esto salía vacío): el corte va ESCRITO LITERAL
--    ('2026-06-01') en cada consulta, no en una variable @tipo_variable.
--    Si se usa `SET @fecha_corte = ...` y luego se ejecuta una consulta suelta
--    en otra pestaña/sesión, la variable no existe (vale NULL), y
--    `fecha < NULL` no devuelve NUNCA filas: parece que no hay pendientes
--    cuando sí los hay. Para otro corte, usa Buscar y reemplazar:
--        2026-06-01  ->  tu fecha (formato AAAA-MM-DD)
--    (y el texto "01/06/2026" del motivo, si quieres).
--
-- Qué hace:
--   1. Copia a `examenes_pendientes_archivo` los exámenes PENDIENTES
--      (`realizado` IS NULL o distinto de 'S') con fecha ANTERIOR al corte.
--   2. Los borra de la tabla `examenes`.
--   3. Comprueba el resultado.
--
-- Efecto en la aplicación: al dejar de existir esas filas en `examenes`, ya no
-- se cuentan ni se muestran como pendientes en Panel, Admin, Entidades,
-- Resultados, Insumos ni en la ficha del paciente. Los pendientes desde el
-- 01/06/2026 en adelante se siguen informando exactamente igual.
-- (En el código, "pendiente" siempre es `realizado IS NULL OR realizado <> 'S'`
--  sobre `examenes`; no hay contadores guardados aparte que actualizar.)
--
-- Es IDEMPOTENTE: si se vuelve a ejecutar no archiva ni borra nada de nuevo.
--
-- ⚠ Antes de ejecutar: haz respaldo de la base (o al menos de `examenes`).
-- ⚠ `examenes` es MyISAM (sin transacciones). Por eso el script INSERTA PRIMERO
--    en el archivo y solo después borra: si algo se corta a mitad, no se pierde
--    nada y basta con volver a ejecutarlo.
-- ⚠ Ejecútalo en un momento de poco uso: recorre la tabla completa.
-- Si el paso 0 sale vacío, NO significa que no haya datos: ejecuta
-- `docs/sql/diagnostico-pendientes.sql` para ver qué hay realmente en la tabla.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0) Informativo: cuántos pendientes hay por mes antes del corte
-- ---------------------------------------------------------------------------
SELECT DATE_FORMAT(e.fecha, '%Y-%m') AS mes, COUNT(*) AS pendientes
  FROM `examenes` e
 WHERE (e.realizado IS NULL OR e.realizado <> 'S')
   AND e.fecha IS NOT NULL
   AND e.fecha < '2026-06-01'
 GROUP BY mes
 ORDER BY mes;

-- ---------------------------------------------------------------------------
-- 1) Tabla de archivo: misma estructura que `examenes` + datos del archivado.
--    (Se conserva el `ind` original para poder identificar/restaurar cada fila.)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `examenes_pendientes_archivo` (
  `ind` bigint(20) UNSIGNED NOT NULL,
  `codexamen` varchar(12) CHARACTER SET utf8 COLLATE utf8_spanish2_ci DEFAULT NULL,
  `identificacion` varchar(50) CHARACTER SET utf8 COLLATE utf8_spanish2_ci DEFAULT NULL,
  `fecha` date DEFAULT NULL,
  `realizado` char(1) DEFAULT NULL,
  `entidad` varchar(100) DEFAULT NULL,
  `archivado_en` datetime NOT NULL,
  `motivo` varchar(100) NOT NULL,
  PRIMARY KEY (`ind`),
  KEY `identificacion` (`identificacion`),
  KEY `fecha` (`fecha`),
  KEY `codexamen` (`codexamen`),
  KEY `archivado_en` (`archivado_en`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- 2) Copiar al archivo los pendientes anteriores al corte.
--    INSERT IGNORE + PRIMARY KEY (`ind`) = idempotente: si una fila ya está
--    archivada se salta, así que el script se puede repetir sin duplicar.
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO `examenes_pendientes_archivo`
  (`ind`, `codexamen`, `identificacion`, `fecha`, `realizado`, `entidad`, `archivado_en`, `motivo`)
SELECT e.`ind`, e.`codexamen`, e.`identificacion`, e.`fecha`, e.`realizado`, e.`entidad`, NOW(),
       'Pendiente anterior al 01/06/2026'
  FROM `examenes` e
 WHERE (e.`realizado` IS NULL OR e.`realizado` <> 'S')
   AND e.`fecha` IS NOT NULL
   AND e.`fecha` < '2026-06-01';

-- ---------------------------------------------------------------------------
-- 3) Comprobación PREVIA al borrado: debe devolver 0.
--    Si devuelve algo distinto de 0, NO ejecutes el paso 4 y revisa el paso 2.
-- ---------------------------------------------------------------------------
SELECT COUNT(*) AS pendientes_antiguos_sin_archivar
  FROM `examenes` e
 WHERE (e.`realizado` IS NULL OR e.`realizado` <> 'S')
   AND e.`fecha` IS NOT NULL
   AND e.`fecha` < '2026-06-01'
   AND NOT EXISTS (SELECT 1 FROM `examenes_pendientes_archivo` a WHERE a.`ind` = e.`ind`);

-- ---------------------------------------------------------------------------
-- 4) Borrar de `examenes` (solo lo que ya está en el archivo).
-- ---------------------------------------------------------------------------
DELETE e
  FROM `examenes` e
 WHERE (e.`realizado` IS NULL OR e.`realizado` <> 'S')
   AND e.`fecha` IS NOT NULL
   AND e.`fecha` < '2026-06-01'
   AND EXISTS (SELECT 1 FROM `examenes_pendientes_archivo` a WHERE a.`ind` = e.`ind`);

-- ---------------------------------------------------------------------------
-- 5) Comprobación final:
--    en_archivo ................. total de pendientes antiguos archivados
--    pendientes_antiguos_restantes debe ser 0
--    pendientes_totales .......... pendientes que la app sigue informando
-- ---------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM `examenes_pendientes_archivo`) AS en_archivo,
  (SELECT COUNT(*) FROM `examenes` e
    WHERE (e.`realizado` IS NULL OR e.`realizado` <> 'S')
      AND e.`fecha` IS NOT NULL AND e.`fecha` < '2026-06-01') AS pendientes_antiguos_restantes,
  (SELECT COUNT(*) FROM `examenes` e
    WHERE (e.`realizado` IS NULL OR e.`realizado` <> 'S')) AS pendientes_totales,
  (SELECT COUNT(*) FROM `examenes`) AS examenes_totales;

-- ---------------------------------------------------------------------------
-- 6) (Opcional) recuperar el espacio liberado en la tabla MyISAM.
--    Puede tardar y bloquea la tabla mientras se ejecuta.
-- ---------------------------------------------------------------------------
-- OPTIMIZE TABLE `examenes`;

-- ============================================================================
-- DESHACER (solo si hiciera falta): devolver a `examenes` lo archivado hoy
-- ============================================================================
-- INSERT IGNORE INTO `examenes` (`ind`, `codexamen`, `identificacion`, `fecha`, `realizado`, `entidad`)
-- SELECT `ind`, `codexamen`, `identificacion`, `fecha`, `realizado`, `entidad`
--   FROM `examenes_pendientes_archivo`
--  WHERE `archivado_en` >= CURDATE();
--
-- DELETE FROM `examenes_pendientes_archivo` WHERE `archivado_en` >= CURDATE();

-- ============================================================================
-- NOTAS
-- ============================================================================
-- - Los pendientes SIN fecha (`fecha` IS NULL) NO se tocan: no se puede afirmar
--   que sean anteriores al corte. Si también quieres archivarlos, agrega
--     OR e.`fecha` IS NULL
--   a las condiciones de los pasos 0, 2, 3 y 4.
-- - Los exámenes ya realizados (`realizado = 'S'`) no se tocan nunca, ni sus
--   resultados en las tablas de detalle.
-- - Tras el borrado, si se vuelve a asignar un examen en una de esas fechas
--   antiguas (Crear examen → fecha vieja), se creará de nuevo como pendiente:
--   es una asignación nueva, no un error.
-- - El bloque "Pendientes recientes" de la ficha del paciente sigue mostrando
--   los pendientes del día o de hasta 8 días atrás, como siempre.
