<?php
/**
 * Configuración del laboratorio como FILA ÚNICA con `id = 1`.
 *
 * La tabla `configuracion` guarda un solo juego de datos (nombre, logo, firma,
 * T.P. de acceso...). El guardado antiguo usaba `REPLACE INTO` sin `id`, y como
 * la tabla tiene la clave única `(nit, nombreLaboratorio)`, cada vez que se
 * cambiaba el nombre/NIT se insertaba una fila NUEVA (id 2, 3, 4...) en lugar de
 * actualizar la existente. Resultado: varias filas y lecturas ambiguas según el
 * orden (`ORDER BY id DESC LIMIT 1` devolvía la última guardada).
 *
 * Aquí se centraliza la regla: siempre una sola fila, siempre con `id = 1`.
 *   - Escritura: `guardarConfiguracion.php` fuerza `id = 1` y borra el resto.
 *   - Lectura: `getConfiguracion.php` / `configPublica.php` normalizan antes de
 *     leer, así una base con duplicados se corrige sola en la primera carga.
 *
 * La normalización conserva SIEMPRE los datos de la fila más reciente (la que
 * hoy se está usando) y solo elimina las filas viejas, así que no se pierde la
 * configuración vigente.
 */

if (!defined('CONFIGURACION_ID')) {
    /** Id fijo de la fila de configuración. */
    define('CONFIGURACION_ID', 1);
}

/**
 * Deja la tabla `configuracion` con una sola fila, con id = 1.
 *
 * Es idempotente y barata cuando ya está bien (una sola consulta).
 * No usa transacción a propósito: el orden (borrar las viejas y luego renombrar
 * la más reciente a 1) nunca deja la tabla vacía, así que si algo fallara a
 * mitad, la configuración se sigue leyendo y la siguiente llamada reintenta.
 *
 * @param mysqli|null $mysqli Conexión ya abierta (datos_conexion.php).
 * @return bool true si la tabla quedó (o ya estaba) con una única fila id = 1.
 */
function configuracionAsegurarFilaUnica($mysqli): bool
{
    if (!$mysqli) {
        return false;
    }

    $res = $mysqli->query("SELECT COUNT(*) AS total, MAX(id) AS maxid FROM configuracion");
    if (!$res) {
        return false;
    }
    $fila = $res->fetch_assoc();
    $total = (int) ($fila['total'] ?? 0);
    $maxid = (int) ($fila['maxid'] ?? 0);

    // Sin configuración no hay nada que normalizar (la creará el guardado).
    if ($total === 0) {
        return true;
    }
    // Camino rápido: ya hay exactamente una fila y es la 1.
    if ($total === CONFIGURACION_ID && $maxid === CONFIGURACION_ID) {
        return true;
    }

    // Se conserva la fila más reciente y se descartan las anteriores.
    if (!$mysqli->query("DELETE FROM configuracion WHERE id <> $maxid")) {
        return false;
    }
    if (!$mysqli->query("UPDATE configuracion SET id = " . CONFIGURACION_ID . " WHERE id = $maxid")) {
        return false;
    }

    return true;
}

/**
 * Claves del cuerpo JSON que NUNCA son columnas de configuración.
 * (Las mismas que ignoraba el guardado histórico.)
 */
function configuracionClavesIgnoradas(): array
{
    return ['id', 'fechahora', 'tabla', 'ind', 'nombreExamen', 'constant', 'unidades', 'bacteriologo', 'doctor', 'hora', 'exportar'];
}

/**
 * Mapa de columnas reales de `configuracion`: minúsculas => nombre en la BD.
 * Sirve para aceptar de la tabla solo las columnas que existen de verdad.
 *
 * @param mysqli|null $mysqli
 * @return array<string,string>
 */
function configuracionColumnas($mysqli): array
{
    $cols = [];
    if (!$mysqli) {
        return $cols;
    }
    $res = $mysqli->query("DESCRIBE configuracion");
    if ($res) {
        while ($col = $res->fetch_assoc()) {
            $cols[strtolower($col['Field'])] = $col['Field'];
        }
    }
    return $cols;
}

/**
 * Construye el guardado de la configuración como fila única con id = 1:
 * `INSERT ... ON DUPLICATE KEY UPDATE` sobre la clave primaria `id`, así el
 * segundo guardado ACTUALIZA la fila 1 en vez de crear otra (el `REPLACE INTO`
 * antiguo acumulaba filas cada vez que cambiaba el nit/nombre).
 *
 * @param object|null          $datos       Cuerpo JSON recibido ($datos).
 * @param array<string,string> $colsAllow   Mapa columna(minúsculas) => nombre real.
 * @param string               $bacteriologo Valor derivado para `bacteriologo` si existe.
 * @return array{sql:string,types:string,params:array<int,mixed>}|null
 */
function configuracionSqlGuardar($datos, array $colsAllow, string $bacteriologo = ''): ?array
{
    if (!$datos || !is_object($datos)) {
        return null;
    }

    $ignoradas = configuracionClavesIgnoradas();
    $fields = [];
    $values = [];
    $updates = [];
    $types = '';
    $params = [];

    foreach ($datos as $key => $value) {
        if (in_array($key, $ignoradas, true)) {
            continue;
        }
        $k = strtolower((string) $key);
        if (!isset($colsAllow[$k])) {
            continue;
        }
        $col = $colsAllow[$k];
        if ($col === 'id') {
            continue; // el id lo fija el servidor
        }
        $fields[] = "`$col`";
        $values[] = '?';
        $updates[] = "`$col`=VALUES(`$col`)";
        $types .= 's';
        $params[] = $value;
    }

    // Solo añadir la columna bacteriologo si existe en la tabla.
    if (isset($colsAllow['bacteriologo'])) {
        $col = $colsAllow['bacteriologo'];
        $fields[] = "`$col`";
        $values[] = '?';
        $updates[] = "`$col`=VALUES(`$col`)";
        $types .= 's';
        $params[] = $bacteriologo;
    }

    // El id va primero y siempre vale 1.
    array_unshift($fields, '`id`');
    array_unshift($values, '?');
    array_unshift($params, CONFIGURACION_ID);
    $types = 'i' . $types;

    $sql = 'INSERT INTO `configuracion` (' . implode(',', $fields) . ') VALUES (' . implode(',', $values) . ')';
    $sql .= ' ON DUPLICATE KEY UPDATE ' . ($updates ? implode(',', $updates) : '`id`=`id`');

    return ['sql' => $sql, 'types' => $types, 'params' => $params];
}

/**
 * Fila vigente de configuración (la de id = 1) o null si no hay ninguna.
 *
 * Normaliza la tabla antes de leer. Si la normalización no pudiera aplicarse
 * (por ejemplo, base de solo lectura), cae al comportamiento histórico
 * (la fila más reciente) en lugar de devolver "sin configuración".
 *
 * @param mysqli|null $mysqli  Conexión ya abierta.
 * @param string      $columnas Lista de columnas ya validada por el llamador.
 * @return array<string,mixed>|null
 */
function configuracionFila($mysqli, string $columnas = '*'): ?array
{
    if (!$mysqli) {
        return null;
    }

    configuracionAsegurarFilaUnica($mysqli);

    $res = $mysqli->query("SELECT $columnas FROM configuracion WHERE id = " . CONFIGURACION_ID . " LIMIT 1");
    if ($res && ($fila = $res->fetch_assoc())) {
        return $fila;
    }

    // Respaldo para bases que aún no se pudieron normalizar.
    $res = $mysqli->query("SELECT $columnas FROM configuracion ORDER BY id DESC LIMIT 1");
    if ($res && ($fila = $res->fetch_assoc())) {
        return $fila;
    }

    return null;
}
