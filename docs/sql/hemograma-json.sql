-- Columna `json` de `hemogramaRayto`: respuesta cruda del analizador
-- (valores + curvas WBC/RBC/PLT) que usa el reporte para dibujar las gráficas.
--
-- Idempotente: si la columna ya existe no hace nada. Funciona en MySQL 5.7+
-- y MariaDB (no depende de `ADD COLUMN IF NOT EXISTS`).

SET @existe := (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'hemogramaRayto'
      AND COLUMN_NAME = 'json'
);

SET @sql := IF(
    @existe = 0,
    'ALTER TABLE `hemogramaRayto` ADD COLUMN `json` LONGTEXT NULL DEFAULT NULL AFTER `fechaResultados`',
    'SELECT 1'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Verificación rápida del registro de referencia.
-- SELECT id, identificacion, fecha, LEFT(`json`, 200) AS inicio_json
-- FROM `hemogramaRayto` WHERE id = 2053;
