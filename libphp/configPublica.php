<?php
// Configuración pública ligera (nombre, corto y logo) para arranque/login/portal.
require_once("datos_conexion.php");
require_once(__DIR__ . '/configuracion_unica.php');

// Siempre la fila única con id = 1 (normaliza si hubiera duplicados).
$fila = configuracionFila($mysqli, 'nombreLaboratorio, nombreCorto, urlLogoLaboratorio');
if ($fila) {
    echo json_encode(["msg" => true, "data" => $fila]);
} else {
    echo json_encode(["msg" => false]);
}
$mysqli->close();
