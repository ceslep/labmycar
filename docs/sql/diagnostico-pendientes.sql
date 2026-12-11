-- ============================================================================
-- Diagnóstico de PENDIENTES en `examenes` (solo lectura: no modifica nada)
-- ============================================================================
-- Ejecutar en phpMyAdmin (pestaña SQL) sobre la base del laboratorio.
-- Sirve para saber por qué una consulta de pendientes sale vacía y qué hay
-- realmente en la tabla. Recuerda: en este proyecto "pendiente" es
-- `realizado IS NULL OR realizado <> 'S'`.
--
-- Ejecuta el archivo completo o consulta por consulta. Ninguna de estas
-- sentencias cambia datos.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) Total, realizados y pendientes + rango de fechas
-- ---------------------------------------------------------------------------
SELECT
  COUNT(*)                                                     AS examenes_totales,
  SUM(CASE WHEN `realizado` = 'S' THEN 1 ELSE 0 END)           AS realizados,
  SUM(CASE WHEN `realizado` IS NULL OR `realizado` <> 'S' THEN 1 ELSE 0 END) AS pendientes,
  MIN(`fecha`)                                                 AS primera_fecha,
  MAX(`fecha`)                                                 AS ultima_fecha
FROM `examenes`;

-- ---------------------------------------------------------------------------
-- 2) Qué valores trae la columna `realizado` (para descartar valores raros)
-- ---------------------------------------------------------------------------
SELECT `realizado`, COUNT(*) AS veces
  FROM `examenes`
 GROUP BY `realizado`
 ORDER BY veces DESC;

-- ---------------------------------------------------------------------------
-- 3) Todo por mes y estado (aquí se ve dónde están los pendientes de verdad)
-- ---------------------------------------------------------------------------
SELECT DATE_FORMAT(`fecha`, '%Y-%m') AS mes,
       SUM(CASE WHEN `realizado` = 'S' THEN 1 ELSE 0 END) AS realizados,
       SUM(CASE WHEN `realizado` IS NULL OR `realizado` <> 'S' THEN 1 ELSE 0 END) AS pendientes,
       COUNT(*) AS total
  FROM `examenes`
 GROUP BY mes
 ORDER BY mes;

-- ---------------------------------------------------------------------------
-- 4) Pendientes ANTERIORES al corte, por mes (fecha literal, sin variables)
--    Si esto sale con filas, la consulta del script SÍ tiene datos:
--    el problema era `@fecha_corte` (una variable sin definir vale NULL y
--    `fecha < NULL` nunca devuelve filas).
-- ---------------------------------------------------------------------------
SELECT DATE_FORMAT(`fecha`, '%Y-%m') AS mes, COUNT(*) AS pendientes
  FROM `examenes`
 WHERE (`realizado` IS NULL OR `realizado` <> 'S')
   AND `fecha` IS NOT NULL
   AND `fecha` < '2026-06-01'
 GROUP BY mes
 ORDER BY mes;

-- ---------------------------------------------------------------------------
-- 5) Cuántos se archivarían y cuántos quedarían como pendientes
-- ---------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM `examenes`
    WHERE (`realizado` IS NULL OR `realizado` <> 'S')
      AND `fecha` IS NOT NULL AND `fecha` < '2026-06-01')  AS se_archivarian,
  (SELECT COUNT(*) FROM `examenes`
    WHERE (`realizado` IS NULL OR `realizado` <> 'S')
      AND `fecha` IS NOT NULL AND `fecha` >= '2026-06-01') AS pendientes_quedan,
  (SELECT COUNT(*) FROM `examenes`
    WHERE (`realizado` IS NULL OR `realizado` <> 'S')
      AND `fecha` IS NULL)                                 AS pendientes_sin_fecha;

-- ---------------------------------------------------------------------------
-- 6) ¿Existe ya la tabla de archivo? (0 = todavía no se ha ejecutado el script)
--    Si existe y quieres el número exacto:
--        SELECT COUNT(*) FROM `examenes_pendientes_archivo`;
-- ---------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'examenes_pendientes_archivo') AS tabla_existe,
  (SELECT COALESCE(TABLE_ROWS, 0) FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'examenes_pendientes_archivo') AS filas_aprox;

-- ---------------------------------------------------------------------------
-- 7) Estructura de la tabla (tipo de `fecha` y de `realizado`)
-- ---------------------------------------------------------------------------
SHOW COLUMNS FROM `examenes`;
