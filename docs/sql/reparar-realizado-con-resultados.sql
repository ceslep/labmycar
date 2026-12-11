-- ============================================================================
-- Reparar `examenes.realizado` cuando el resultado SÍ existe en la tabla de detalle
-- ============================================================================
-- Ejecutar en phpMyAdmin (pestaña SQL) sobre la base del laboratorio.
-- Es un script de MANTENIMIENTO: primero muestra, luego respalda y al final
-- actualiza. Revisa el paso 2 antes de ejecutar el paso 5.
--
-- POR QUÉ PASA
--   Al guardar un resultado la aplicación hace dos pasos:
--     1) guardarExamen.php -> escribe la fila en la tabla de detalle
--     2) updateExamen.php  -> marca examenes.realizado = 'S'
--   Si el paso 2 falla o no llega a ejecutarse (corte de red, token vencido,
--   guardado desde el sistema viejo, importación del analizador Rayto, etc.)
--   el resultado queda guardado pero el examen sigue figurando "Pendiente".
--   Este script pone realizado = 'S' en esos casos.
--
-- CÓMO SE EMPAREJA CADA DETALLE (igual que lo lee la aplicación)
--   · examen_tipo_1, examen_tipo_2, examen_tipo_3, examen_tipo_4,
--     examen_tipo_5, examen_tipo_7
--        -> por identificacion + fecha + examen (= codexamen)
--        (tipo 3/4/5/7 son tablas viejas: si el laboratorio guardó ahí,
--         también cuentan como resultado existente)
--   · parcialOrina, coprologico, hemogramaRayto, frotisVaginal, perfilLipidico
--        -> por identificacion + fecha (una sola fila por visita), y el
--           procedimiento se identifica con `procedimientos.tabla` (o su `tipo`)
--   · examenesold -> se informa aparte, solo como pista (no se usa para marcar)
--
-- ⚠ REVISA EL PASO 2 ANTES DE EJECUTAR EL PASO 5.
--   En las tablas "por visita" (parcialOrina, coprologico, hemogramaRayto,
--   frotisVaginal, perfilLipidico) puede existir la fila de la visita y, aun
--   así, no haberse hecho ESE examen concreto: en ese caso se marcaría como
--   realizado sin resultado real. Si tienes dudas, en el paso 5 comenta los
--   UPDATE de esas tablas y deja solo los de tipo 1/2/3/4/5/7 (por código).
--
-- Nunca toca filas ya realizadas (`realizado = 'S'`), ni sus resultados.
-- ============================================================================


-- ############################################################################
-- PASO 1 — Preparar el análisis (tablas auxiliares, se pueden borrar después)
-- ############################################################################

-- Candidatos: los exámenes PENDIENTES de `examenes` (ind + su clave lógica).
DROP TABLE IF EXISTS `aux_pendientes`;
CREATE TABLE `aux_pendientes` (
  `ind` bigint(20) UNSIGNED NOT NULL,
  `identificacion` varchar(50) COLLATE utf8_spanish2_ci NOT NULL,
  `fecha` date NOT NULL,
  `codexamen` varchar(12) COLLATE utf8_spanish2_ci NOT NULL,
  PRIMARY KEY (`ind`),
  KEY `clave` (`identificacion`,`fecha`,`codexamen`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO `aux_pendientes` (`ind`, `identificacion`, `fecha`, `codexamen`)
SELECT e.`ind`, e.`identificacion`, e.`fecha`, e.`codexamen`
  FROM `examenes` e
 WHERE (e.`realizado` IS NULL OR e.`realizado` <> 'S')
   AND e.`identificacion` IS NOT NULL
   AND e.`fecha` IS NOT NULL
   AND e.`codexamen` IS NOT NULL;

-- Qué pendientes tienen resultado guardado (y en qué tabla se encontró).
DROP TABLE IF EXISTS `aux_realizado_con_resultado`;
CREATE TABLE `aux_realizado_con_resultado` (
  `ind` bigint(20) UNSIGNED NOT NULL,
  `origen` varchar(40) COLLATE utf8_spanish2_ci NOT NULL,
  PRIMARY KEY (`ind`,`origen`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- --- Tablas que se emparejan por CÓDIGO de examen (identificacion+fecha+examen)
INSERT IGNORE INTO `aux_realizado_con_resultado` (`ind`, `origen`)
SELECT p.`ind`, 'examen_tipo_1'
  FROM `aux_pendientes` p
  JOIN `examen_tipo_1` d
    ON d.`identificacion` = p.`identificacion` AND d.`fecha` = p.`fecha` AND d.`examen` = p.`codexamen`;

INSERT IGNORE INTO `aux_realizado_con_resultado` (`ind`, `origen`)
SELECT p.`ind`, 'examen_tipo_2'
  FROM `aux_pendientes` p
  JOIN `examen_tipo_2` d
    ON d.`identificacion` = p.`identificacion` AND d.`fecha` = p.`fecha` AND d.`examen` = p.`codexamen`;

INSERT IGNORE INTO `aux_realizado_con_resultado` (`ind`, `origen`)
SELECT p.`ind`, 'examen_tipo_3'
  FROM `aux_pendientes` p
  JOIN `examen_tipo_3` d
    ON d.`identificacion` = p.`identificacion` AND d.`fecha` = p.`fecha` AND d.`examen` = p.`codexamen`;

INSERT IGNORE INTO `aux_realizado_con_resultado` (`ind`, `origen`)
SELECT p.`ind`, 'examen_tipo_4'
  FROM `aux_pendientes` p
  JOIN `examen_tipo_4` d
    ON d.`identificacion` = p.`identificacion` AND d.`fecha` = p.`fecha` AND d.`examen` = p.`codexamen`;

INSERT IGNORE INTO `aux_realizado_con_resultado` (`ind`, `origen`)
SELECT p.`ind`, 'examen_tipo_5'
  FROM `aux_pendientes` p
  JOIN `examen_tipo_5` d
    ON d.`identificacion` = p.`identificacion` AND d.`fecha` = p.`fecha` AND d.`examen` = p.`codexamen`;

INSERT IGNORE INTO `aux_realizado_con_resultado` (`ind`, `origen`)
SELECT p.`ind`, 'examen_tipo_7'
  FROM `aux_pendientes` p
  JOIN `examen_tipo_7` d
    ON d.`identificacion` = p.`identificacion` AND d.`fecha` = p.`fecha` AND d.`examen` = p.`codexamen`;

-- --- Tablas que se emparejan por VISITA (identificacion+fecha) -----------------
--     El examen debe pertenecer a esa tabla según el catálogo de procedimientos
--     (`tabla` es obligatorio en el formulario; `tipo` se usa como respaldo).
INSERT IGNORE INTO `aux_realizado_con_resultado` (`ind`, `origen`)
SELECT p.`ind`, 'parcialOrina'
  FROM `aux_pendientes` p
  JOIN `procedimientos` pr
    ON pr.`codigo` = p.`codexamen`
   AND (pr.`tabla` = 'parcialOrina' OR CAST(pr.`tipo` AS UNSIGNED) = 3)
  JOIN `parcialOrina` d
    ON d.`identificacion` = p.`identificacion` AND d.`fecha` = p.`fecha`;

INSERT IGNORE INTO `aux_realizado_con_resultado` (`ind`, `origen`)
SELECT p.`ind`, 'coprologico'
  FROM `aux_pendientes` p
  JOIN `procedimientos` pr
    ON pr.`codigo` = p.`codexamen`
   AND (pr.`tabla` = 'coprologico' OR CAST(pr.`tipo` AS UNSIGNED) = 4)
  JOIN `coprologico` d
    ON d.`identificacion` = p.`identificacion` AND d.`fecha` = p.`fecha`;

INSERT IGNORE INTO `aux_realizado_con_resultado` (`ind`, `origen`)
SELECT p.`ind`, 'hemogramaRayto'
  FROM `aux_pendientes` p
  JOIN `procedimientos` pr
    ON pr.`codigo` = p.`codexamen`
   AND (pr.`tabla` = 'hemogramaRayto' OR CAST(pr.`tipo` AS UNSIGNED) = 5)
  JOIN `hemogramaRayto` d
    ON d.`identificacion` = p.`identificacion` AND d.`fecha` = p.`fecha`;

-- frotisVaginal tiene columna `examen`, pero la app lee por identificacion+fecha:
-- si la fila trae un código distinto, se respeta y no se marca este examen.
INSERT IGNORE INTO `aux_realizado_con_resultado` (`ind`, `origen`)
SELECT p.`ind`, 'frotisVaginal'
  FROM `aux_pendientes` p
  JOIN `procedimientos` pr
    ON pr.`codigo` = p.`codexamen`
   AND (pr.`tabla` = 'frotisVaginal' OR CAST(pr.`tipo` AS UNSIGNED) = 6)
  JOIN `frotisVaginal` d
    ON d.`identificacion` = p.`identificacion` AND d.`fecha` = p.`fecha`
   AND (d.`examen` IS NULL OR d.`examen` = '' OR d.`examen` = p.`codexamen`);

INSERT IGNORE INTO `aux_realizado_con_resultado` (`ind`, `origen`)
SELECT p.`ind`, 'perfilLipidico'
  FROM `aux_pendientes` p
  JOIN `procedimientos` pr
    ON pr.`codigo` = p.`codexamen`
   AND (pr.`tabla` = 'perfilLipidico' OR CAST(pr.`tipo` AS UNSIGNED) = 8)
  JOIN `perfilLipidico` d
    ON d.`identificacion` = p.`identificacion` AND d.`fecha` = p.`fecha`;


-- ############################################################################
-- PASO 2 — REVISAR: cuántos y cuáles se corregirían (no modifica nada)
-- ############################################################################

-- 2a) Totales por tabla de detalle.
SELECT `origen` AS tabla_detalle, COUNT(*) AS pendientes_con_resultado
  FROM `aux_realizado_con_resultado`
 GROUP BY `origen`
 ORDER BY pendientes_con_resultado DESC;

-- 2b) Total de exámenes distintos que se corregirían y pendientes que quedarían.
--     `pendientes_analizables` = pendientes con identificación, fecha y código
--     (los que se pueden emparejar; los pendientes sin fecha no entran aquí).
SELECT
  (SELECT COUNT(DISTINCT `ind`) FROM `aux_realizado_con_resultado`) AS se_corregirian,
  (SELECT COUNT(*) FROM `aux_pendientes`)                          AS pendientes_analizables,
  (SELECT COUNT(*) FROM `aux_pendientes` p
    WHERE NOT EXISTS (SELECT 1 FROM `aux_realizado_con_resultado` r WHERE r.`ind` = p.`ind`)) AS seguirian_pendientes,
  (SELECT COUNT(*) FROM `examenes` e
    WHERE (e.`realizado` IS NULL OR e.`realizado` <> 'S')
      AND (e.`identificacion` IS NULL OR e.`fecha` IS NULL OR e.`codexamen` IS NULL)) AS pendientes_sin_clave;

-- 2c) Listado para revisar caso por caso (máx. 500).
SELECT r.`origen` AS tabla_detalle,
       e.`identificacion`,
       COALESCE(NULLIF(TRIM(p.`nombres`), ''), TRIM(CONCAT_WS(' ', p.`nombre1`, p.`nombre2`))) AS nombres,
       COALESCE(NULLIF(TRIM(p.`apellidos`), ''), TRIM(CONCAT_WS(' ', p.`apellido1`, p.`apellido2`))) AS apellidos,
       e.`fecha`,
       e.`codexamen`,
       pr.`nombre` AS examen,
       e.`entidad`
  FROM `aux_realizado_con_resultado` r
  JOIN `examenes` e ON e.`ind` = r.`ind`
  LEFT JOIN `paciente` p ON p.`identificacion` = e.`identificacion`
  LEFT JOIN `procedimientos` pr ON pr.`codigo` = e.`codexamen`
 ORDER BY e.`fecha`, e.`identificacion`, e.`codexamen`
 LIMIT 500;


-- ############################################################################
-- PASO 3 — RESPALDO antes de tocar nada (todos los pendientes actuales)
-- ############################################################################

CREATE TABLE IF NOT EXISTS `examenes_realizado_backup` (
  `ind` bigint(20) UNSIGNED NOT NULL,
  `identificacion` varchar(50) COLLATE utf8_spanish2_ci DEFAULT NULL,
  `fecha` date DEFAULT NULL,
  `codexamen` varchar(12) COLLATE utf8_spanish2_ci DEFAULT NULL,
  `realizado_antes` char(1) DEFAULT NULL,
  `respaldado_en` datetime NOT NULL,
  PRIMARY KEY (`ind`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO `examenes_realizado_backup`
  (`ind`, `identificacion`, `fecha`, `codexamen`, `realizado_antes`, `respaldado_en`)
SELECT e.`ind`, e.`identificacion`, e.`fecha`, e.`codexamen`, e.`realizado`, NOW()
  FROM `examenes` e
 WHERE e.`realizado` IS NULL OR e.`realizado` <> 'S';


-- ############################################################################
-- PASO 4 — ¿Coinciden también con `examenesold`? (solo informativo)
-- ############################################################################

SELECT COUNT(*) AS pendientes_ya_marcados_en_examenesold
  FROM `aux_pendientes` p
  JOIN `examenesold` o
    ON o.`identificacion` = p.`identificacion`
   AND o.`fecha` = p.`fecha`
   AND o.`codexamen` = p.`codexamen`
 WHERE o.`realizado` = 'S';


-- ############################################################################
-- PASO 5 — APLICAR: marcar como realizados los que sí tienen resultado
--          (ejecútalo solo después de revisar el paso 2)
-- ############################################################################

UPDATE `examenes` e
  JOIN (SELECT DISTINCT `ind` FROM `aux_realizado_con_resultado`) r ON r.`ind` = e.`ind`
   SET e.`realizado` = 'S'
 WHERE e.`realizado` IS NULL OR e.`realizado` <> 'S';


-- ############################################################################
-- PASO 6 — COMPROBAR
-- ############################################################################

SELECT
  (SELECT COUNT(DISTINCT r.`ind`) FROM `aux_realizado_con_resultado` r
     JOIN `examenes` e ON e.`ind` = r.`ind` AND e.`realizado` = 'S') AS corregidos,
  (SELECT COUNT(*) FROM `examenes` WHERE `realizado` IS NULL OR `realizado` <> 'S') AS pendientes_totales,
  (SELECT COUNT(*) FROM `examenes`) AS examenes_totales,
  (SELECT COUNT(*) FROM `examenes_realizado_backup`) AS respaldados;

-- Detalle de los corregidos.
SELECT e.`ind`, e.`identificacion`, e.`fecha`, e.`codexamen`, e.`realizado`
  FROM `examenes` e
  JOIN `examenes_realizado_backup` b ON b.`ind` = e.`ind`
 WHERE e.`realizado` = 'S'
 ORDER BY e.`fecha`
 LIMIT 500;


-- ############################################################################
-- PASO 7 — DESHACER (solo si algo salió mal)
-- ############################################################################
-- Devuelve a "pendiente" exactamente las filas respaldadas en el paso 3.
--
-- UPDATE `examenes` e
--   JOIN `examenes_realizado_backup` b ON b.`ind` = e.`ind`
--    SET e.`realizado` = b.`realizado_antes`;
--
-- (El respaldo guarda el valor anterior, así que también sirve si algún examen
--  ya estaba marcado y quieres volver al estado exacto previo.)


-- ############################################################################
-- PASO 8 — OPCIONAL: los que ya archivaste y también tienen resultado
-- ############################################################################
-- Solo tiene sentido si ejecutaste `archivar-pendientes-antes-2026-06-01.sql`.
-- Si no lo hiciste, este bloque no encuentra nada (y la tabla se crea vacía).
-- Criterio: si el examen tiene resultado guardado, NO era realmente un
-- pendiente antiguo; devolverlo a `examenes` como realizado permite ver e
-- imprimir su resultado, y no vuelve a contarse como pendiente.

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

DROP TABLE IF EXISTS `aux_archivados_con_resultado`;
CREATE TABLE `aux_archivados_con_resultado` (
  `ind` bigint(20) UNSIGNED NOT NULL,
  `origen` varchar(40) COLLATE utf8_spanish2_ci NOT NULL,
  PRIMARY KEY (`ind`,`origen`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO `aux_archivados_con_resultado` (`ind`, `origen`)
SELECT a.`ind`, 'examen_tipo_1' FROM `examenes_pendientes_archivo` a
  JOIN `examen_tipo_1` d ON d.`identificacion`=a.`identificacion` AND d.`fecha`=a.`fecha` AND d.`examen`=a.`codexamen`;
INSERT IGNORE INTO `aux_archivados_con_resultado` (`ind`, `origen`)
SELECT a.`ind`, 'examen_tipo_2' FROM `examenes_pendientes_archivo` a
  JOIN `examen_tipo_2` d ON d.`identificacion`=a.`identificacion` AND d.`fecha`=a.`fecha` AND d.`examen`=a.`codexamen`;
INSERT IGNORE INTO `aux_archivados_con_resultado` (`ind`, `origen`)
SELECT a.`ind`, 'examen_tipo_3' FROM `examenes_pendientes_archivo` a
  JOIN `examen_tipo_3` d ON d.`identificacion`=a.`identificacion` AND d.`fecha`=a.`fecha` AND d.`examen`=a.`codexamen`;
INSERT IGNORE INTO `aux_archivados_con_resultado` (`ind`, `origen`)
SELECT a.`ind`, 'examen_tipo_4' FROM `examenes_pendientes_archivo` a
  JOIN `examen_tipo_4` d ON d.`identificacion`=a.`identificacion` AND d.`fecha`=a.`fecha` AND d.`examen`=a.`codexamen`;
INSERT IGNORE INTO `aux_archivados_con_resultado` (`ind`, `origen`)
SELECT a.`ind`, 'examen_tipo_5' FROM `examenes_pendientes_archivo` a
  JOIN `examen_tipo_5` d ON d.`identificacion`=a.`identificacion` AND d.`fecha`=a.`fecha` AND d.`examen`=a.`codexamen`;
INSERT IGNORE INTO `aux_archivados_con_resultado` (`ind`, `origen`)
SELECT a.`ind`, 'examen_tipo_7' FROM `examenes_pendientes_archivo` a
  JOIN `examen_tipo_7` d ON d.`identificacion`=a.`identificacion` AND d.`fecha`=a.`fecha` AND d.`examen`=a.`codexamen`;
INSERT IGNORE INTO `aux_archivados_con_resultado` (`ind`, `origen`)
SELECT a.`ind`, 'parcialOrina' FROM `examenes_pendientes_archivo` a
  JOIN `procedimientos` pr ON pr.`codigo`=a.`codexamen` AND (pr.`tabla`='parcialOrina' OR CAST(pr.`tipo` AS UNSIGNED)=3)
  JOIN `parcialOrina` d ON d.`identificacion`=a.`identificacion` AND d.`fecha`=a.`fecha`;
INSERT IGNORE INTO `aux_archivados_con_resultado` (`ind`, `origen`)
SELECT a.`ind`, 'coprologico' FROM `examenes_pendientes_archivo` a
  JOIN `procedimientos` pr ON pr.`codigo`=a.`codexamen` AND (pr.`tabla`='coprologico' OR CAST(pr.`tipo` AS UNSIGNED)=4)
  JOIN `coprologico` d ON d.`identificacion`=a.`identificacion` AND d.`fecha`=a.`fecha`;
INSERT IGNORE INTO `aux_archivados_con_resultado` (`ind`, `origen`)
SELECT a.`ind`, 'hemogramaRayto' FROM `examenes_pendientes_archivo` a
  JOIN `procedimientos` pr ON pr.`codigo`=a.`codexamen` AND (pr.`tabla`='hemogramaRayto' OR CAST(pr.`tipo` AS UNSIGNED)=5)
  JOIN `hemogramaRayto` d ON d.`identificacion`=a.`identificacion` AND d.`fecha`=a.`fecha`;
INSERT IGNORE INTO `aux_archivados_con_resultado` (`ind`, `origen`)
SELECT a.`ind`, 'frotisVaginal' FROM `examenes_pendientes_archivo` a
  JOIN `procedimientos` pr ON pr.`codigo`=a.`codexamen` AND (pr.`tabla`='frotisVaginal' OR CAST(pr.`tipo` AS UNSIGNED)=6)
  JOIN `frotisVaginal` d ON d.`identificacion`=a.`identificacion` AND d.`fecha`=a.`fecha`
   AND (d.`examen` IS NULL OR d.`examen`='' OR d.`examen`=a.`codexamen`);
INSERT IGNORE INTO `aux_archivados_con_resultado` (`ind`, `origen`)
SELECT a.`ind`, 'perfilLipidico' FROM `examenes_pendientes_archivo` a
  JOIN `procedimientos` pr ON pr.`codigo`=a.`codexamen` AND (pr.`tabla`='perfilLipidico' OR CAST(pr.`tipo` AS UNSIGNED)=8)
  JOIN `perfilLipidico` d ON d.`identificacion`=a.`identificacion` AND d.`fecha`=a.`fecha`;

-- 8a) Cuántos archivados tienen resultado guardado.
SELECT (SELECT COUNT(DISTINCT `ind`) FROM `aux_archivados_con_resultado`) AS archivados_con_resultado;

-- 8b) Devolverlos a `examenes` ya marcados como realizados (descomenta para aplicar).
--     Se quitan del archivo porque dejan de ser "pendientes antiguos".
--
-- INSERT IGNORE INTO `examenes` (`ind`,`codexamen`,`identificacion`,`fecha`,`realizado`,`entidad`)
-- SELECT a.`ind`, a.`codexamen`, a.`identificacion`, a.`fecha`, 'S', a.`entidad`
--   FROM `examenes_pendientes_archivo` a
--   JOIN (SELECT DISTINCT `ind` FROM `aux_archivados_con_resultado`) r ON r.`ind` = a.`ind`;
--
-- DELETE a FROM `examenes_pendientes_archivo` a
--   JOIN (SELECT DISTINCT `ind` FROM `aux_archivados_con_resultado`) r ON r.`ind` = a.`ind`;


-- ############################################################################
-- PASO 9 — Limpieza (opcional): borra las tablas auxiliares cuando termines
-- ############################################################################
-- DROP TABLE IF EXISTS `aux_pendientes`;
-- DROP TABLE IF EXISTS `aux_realizado_con_resultado`;
-- DROP TABLE IF EXISTS `aux_archivados_con_resultado`;
-- (El respaldo `examenes_realizado_backup` es mejor conservarlo unos días.)
