<?php
/**
 * insumos_db.php
 * Tablas del módulo de insumos (gastos de materias primas por examen).
 * Se crean solas la primera vez (idempotente) para no depender de una migración
 * manual, igual que hace `migracion_indices.php`.
 *
 *   insumos                   catálogo de materias primas (nombre, unidad, costo)
 *   insumo_procedimiento      receta: cuánto insumo consume cada examen (codexamen)
 *   insumo_examen_excluido    marcas manuales «sin insumo gastado» por registro
 *                             (p. ej. examen remitido a un laboratorio foráneo)
 */

function insumosEsc($mysqli, $v) {
    return $mysqli->real_escape_string((string)$v);
}

/**
 * Errores no capturados → respuesta JSON.
 * En PHP 8.1+ mysqli lanza excepciones (p. ej. nombre duplicado), así que sin
 * esto un `execute()` fallido devolvía un fatal con HTML en vez de JSON.
 */
function insumosManejadorErrores() {
    set_exception_handler(function ($e) {
        if (!headers_sent()) header('Content-Type: application/json; charset=UTF-8');
        $msg = $e->getMessage();
        if (stripos($msg, 'Duplicate') !== false) $msg = 'Ya existe un registro con ese nombre.';
        echo json_encode(["msg" => false, "error" => $msg], JSON_UNESCAPED_UNICODE);
    });
}

/** Crea las tablas del módulo si no existen. Devuelve los errores encontrados. */
function asegurarTablasInsumos($mysqli) {
    $errores = [];
    $sql = [
        "CREATE TABLE IF NOT EXISTS `insumos` (
            `id` INT NOT NULL AUTO_INCREMENT,
            `nombre` VARCHAR(120) NOT NULL,
            `unidad` VARCHAR(30) NOT NULL DEFAULT '',
            `costo` DECIMAL(12,4) NOT NULL DEFAULT 0,
            `activo` TINYINT(1) NOT NULL DEFAULT 1,
            `notas` VARCHAR(255) NOT NULL DEFAULT '',
            `fechahora` DATETIME NULL,
            PRIMARY KEY (`id`),
            UNIQUE KEY `uq_insumo_nombre` (`nombre`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS `insumo_procedimiento` (
            `id` INT NOT NULL AUTO_INCREMENT,
            `codexamen` VARCHAR(12) NOT NULL,
            `insumo_id` INT NOT NULL,
            `cantidad` DECIMAL(12,4) NOT NULL DEFAULT 1,
            `notas` VARCHAR(255) NOT NULL DEFAULT '',
            `fechahora` DATETIME NULL,
            PRIMARY KEY (`id`),
            UNIQUE KEY `uq_receta` (`codexamen`, `insumo_id`),
            KEY `ix_receta_codexamen` (`codexamen`),
            KEY `ix_receta_insumo` (`insumo_id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",

        "CREATE TABLE IF NOT EXISTS `insumo_examen_excluido` (
            `id` INT NOT NULL AUTO_INCREMENT,
            `identificacion` VARCHAR(50) NOT NULL,
            `fecha` DATE NOT NULL,
            `codexamen` VARCHAR(12) NOT NULL,
            `motivo` VARCHAR(160) NOT NULL DEFAULT '',
            `fechahora` DATETIME NULL,
            PRIMARY KEY (`id`),
            UNIQUE KEY `uq_excluido` (`identificacion`, `fecha`, `codexamen`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
    ];
    foreach ($sql as $sentencia) {
        if (!$mysqli->query($sentencia)) $errores[] = $mysqli->error;
    }
    return $errores;
}
