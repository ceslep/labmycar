<?php
require_once("datos_conexion.php");
require_once('api_guard.php');
require_once(__DIR__ . '/configuracion_unica.php');
exigirToken();

// Este endpoint guarda SIEMPRE la configuración del laboratorio: una única fila
// con id = 1 (ver configuracion_unica.php). La tabla NO se toma del cliente.

// Fila vigente (normalizada a id = 1) para los valores derivados/de respaldo.
$datas = configuracionFila($mysqli, '*');
$nombreBacteriologo = (string) ($datos->bacteriologoLaboratorio ?? ($datas['bacteriologoLaboratorio'] ?? ''));
$tarjetaBacteriologo = (string) ($datos->tarjetaPLaboratorio ?? ($datas['tarjetaPLaboratorio'] ?? ''));
$bacteriologo = $nombreBacteriologo . ":T.P. " . $tarjetaBacteriologo;

$colsAllow = configuracionColumnas($mysqli);
$plan = configuracionSqlGuardar($datos, $colsAllow, $bacteriologo);

$ok = false;
if ($plan) {
    $stmt2 = $mysqli->prepare($plan['sql']);
    if ($stmt2) {
        $stmt2->bind_param($plan['types'], ...$plan['params']);
        $ok = $stmt2->execute();
        $stmt2->close();
    }
}

// Fila única: se descartan los registros que hayan dejado los guardados viejos.
if ($ok) {
    $mysqli->query("DELETE FROM configuracion WHERE id <> " . CONFIGURACION_ID);
}

$imageData = base64_decode((string) ($datos->urFirmaLaboratorio ?? ''));
file_put_contents("./printphp/firma.png", $imageData);
$imageDataP = base64_decode((string) ($datos->urlLogoLaboratorio ?? ''));
file_put_contents("./printphp/logo.png", $imageDataP);
file_put_contents("./firma.png", $imageData);

echo json_encode(["msg" => $ok]);
$mysqli->close();
