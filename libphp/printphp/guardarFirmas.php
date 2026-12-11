<?php
/**
 * guardarFirmas.php
 * Guarda printphp/firmas.json: la firma del bacteriólogo que sale impresa en los
 * reportes de resultados, con sus periodos de trabajo (rangos de fechas).
 *
 * Cuerpo aceptado:
 *   { "firmas": [ ... ], "token": "..." }   (SPA; exige token de sesión)
 *   [ ... ]                                 (cliente legado; exige token igualmente)
 *
 * Las reglas de validación (periodos sin solapes, fechas ISO, imagen válida)
 * están en firmas_validacion.php.
 */

require_once __DIR__ . '/../datos_conexion.php';
require_once __DIR__ . '/../api_guard.php';
require_once __DIR__ . '/firmas_validacion.php';

$data = json_decode(file_get_contents('php://input'), true);

if (!is_array($data)) {
    echo json_encode(["msg" => false, "error" => "JSON inválido"]);
    exit;
}

// El token viaja en el cuerpo JSON, ya decodificado en $datos por datos_conexion.php.
exigirToken();

if (array_key_exists('firmas', $data) && !is_array($data['firmas'])) {
    echo json_encode(["msg" => false, "error" => "El campo firmas debe ser una lista."]);
    exit;
}

$firmas = array_key_exists('firmas', $data) ? $data['firmas'] : $data;

[$limpias, $errores] = normalizarFirmas($firmas);

if ($errores) {
    http_response_code(400);
    echo json_encode(["msg" => false, "error" => implode(' ', $errores)], JSON_UNESCAPED_UNICODE);
    exit;
}

$file = __DIR__ . '/firmas.json';
$json = json_encode($limpias, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if ($json === false) {
    echo json_encode(["msg" => false, "error" => "No se pudieron serializar las firmas."]);
    exit;
}

// Respaldo de la versión anterior: este archivo alimenta los reportes impresos.
if (is_file($file)) {
    @copy($file, __DIR__ . '/firmas.json.bak');
}

$tmp = $file . '.tmp';
if (@file_put_contents($tmp, $json, LOCK_EX) === false || !@rename($tmp, $file)) {
    @unlink($tmp);
    echo json_encode(["msg" => false, "error" => "Error al escribir firmas.json (permisos del servidor)."]);
    exit;
}

echo json_encode(["msg" => true, "total" => count($limpias)]);
