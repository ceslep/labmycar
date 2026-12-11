<?php
require_once("datos_conexion.php");
require_once("api_guard.php");

// Usuario: nombre corto de la tabla configuracion. Contraseña: T.P. tal como viene.
$clave = (string)($datos->clave ?? $datos->password ?? '');
$usuario = trim((string)($datos->usuario ?? ''));

/** minúsculas seguras (UTF-8 si mbstring está disponible). */
function minusLogin($s) {
    $s = trim((string)$s);
    return function_exists('mb_strtolower') ? mb_strtolower($s, 'UTF-8') : strtolower($s);
}

$stmt = $mysqli->prepare("SELECT tarjetaPLaboratorio, nombreLaboratorio, nombreCorto FROM configuracion ORDER BY id DESC LIMIT 1");
$ok = false;
$token = '';
$nombre = '';
if ($stmt) {
    $stmt->execute();
    $res = $stmt->get_result();
    if ($row = $res->fetch_assoc()) {
        $claveOk = hash_equals((string)$row['tarjetaPLaboratorio'], $clave);
        // El usuario debe coincidir con el nombre corto configurado (sin distinguir mayúsculas).
        // Si no hay nombre corto configurado se usa el mismo valor por defecto del resto del sistema ('LAB').
        $usuarioEsperado = trim((string)($row['nombreCorto'] ?? ''));
        if ($usuarioEsperado === '') $usuarioEsperado = 'LAB';
        $usuarioOk = ($usuario !== '') && hash_equals(minusLogin($usuarioEsperado), minusLogin($usuario));
        if ($claveOk && $usuarioOk) {
            $ok = true;
            $token = apiTokenEsperado();
            $nombre = $row['nombreLaboratorio'] ?? '';
        }
    }
    $stmt->close();
}
echo json_encode(["msg" => $ok, "token" => $token, "nombre" => $nombre]);
$mysqli->close();
