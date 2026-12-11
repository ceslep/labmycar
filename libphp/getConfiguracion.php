<?php
require_once("datos_conexion.php");
require_once(__DIR__ . '/configuracion_unica.php');

// Configuración del laboratorio: SIEMPRE la fila única con id = 1.
// `configuracionFila()` normaliza la tabla antes de leer (ver configuracion_unica.php),
// así una base con filas duplicadas se corrige sola en la primera carga.
$fila = configuracionFila($mysqli, '*');
if ($fila) {
    echo json_encode(["msg" => true, "data" => $fila]);
} else {
    echo json_encode(["msg" => false]);
}
$mysqli->close();
