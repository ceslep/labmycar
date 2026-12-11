-- ============================================================================
-- Configuración del laboratorio: fila única con id = 1
-- ============================================================================
-- Ejecutar UNA VEZ en phpMyAdmin (pestaña SQL) sobre la base del laboratorio.
-- Es idempotente: si ya está normalizada, no cambia nada.
--
-- Qué hace:
--   Conserva los datos de la fila MÁS RECIENTE (la que la aplicación usa hoy:
--   `ORDER BY id DESC LIMIT 1`) y elimina las filas duplicadas que dejó el
--   guardado antiguo (`REPLACE INTO` sin id + clave única nit/nombreLaboratorio),
--   dejando esa configuración vigente con id = 1.
--
-- Nota: el backend ya se auto-corrige (libphp/configuracion_unica.php se ejecuta
-- al leer/guardar la configuración), así que este script es para dejar la base
-- limpia de una vez o para revisarla manualmente.
-- ============================================================================

-- 1) Respaldo (recomendado). Si la tabla ya existe, no se toca.
CREATE TABLE IF NOT EXISTS `configuracion_backup_filaunica` AS SELECT * FROM `configuracion`;

-- 2) Borrar todas las filas menos la más reciente.
--    (El subselect envuelto en una tabla derivada evita el error 1093 de MySQL.)
DELETE FROM `configuracion`
 WHERE `id` <> (SELECT * FROM (SELECT MAX(`id`) FROM `configuracion`) AS t);

-- 3) La fila vigente pasa a ser la número 1.
UPDATE `configuracion` SET `id` = 1 WHERE `id` <> 1;

-- 4) El próximo id que se genere a mano será 2, para que no choque con el 1.
ALTER TABLE `configuracion` AUTO_INCREMENT = 2;

-- 5) Comprobación: debe devolver filas = 1, id_min = 1, id_max = 1.
SELECT COUNT(*) AS filas, MIN(`id`) AS id_min, MAX(`id`) AS id_max FROM `configuracion`;
