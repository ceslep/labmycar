<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
// Sin caché: el tab Firmas y los reportes deben leer siempre el firmas.json actual
// (si el navegador cachea la respuesta, un cambio de periodos no se refleja al imprimir).
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit(); }

$file = __DIR__ . '/firmas.json';
if (file_exists($file)) {
    echo file_get_contents($file);
} else {
    echo '[]';
}
