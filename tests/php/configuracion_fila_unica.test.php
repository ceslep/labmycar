<?php
/**
 * Prueba de la fila única de `configuracion` (id = 1).
 *
 * Verifica el comportamiento de libphp/configuracion_unica.php:
 *   1. Al leer, la tabla con filas duplicadas se normaliza a una sola fila id = 1
 *      conservando los datos de la fila más reciente.
 *   2. Al guardar, siempre se escribe/actualiza la fila id = 1 y se descartan
 *      las demás (el REPLACE viejo acumulaba una fila por cada cambio de
 *      nit/nombreLaboratorio).
 *   3. La tabla vacía no rompe las lecturas.
 *
 * Ejecutar (necesita un MySQL/MariaDB local; crea y borra su propia base):
 *     php tests/php/configuracion_fila_unica.test.php
 * Parámetros por variable de entorno: CFG_TEST_HOST, CFG_TEST_USER,
 * CFG_TEST_PASS, CFG_TEST_DB (por defecto 127.0.0.1 / root / vacío /
 * labmycar_cfg_test).
 */

require_once __DIR__ . '/../../libphp/configuracion_unica.php';

$host = getenv('CFG_TEST_HOST') ?: '127.0.0.1';
$user = getenv('CFG_TEST_USER') ?: 'root';
$pass = getenv('CFG_TEST_PASS') ?: '';
$db   = getenv('CFG_TEST_DB') ?: 'labmycar_cfg_test';

$fallos = 0;
function ok($cond, $msg)
{
    global $fallos;
    echo ($cond ? 'PASS  ' : 'FAIL  ') . $msg . "\n";
    if (!$cond) {
        $fallos++;
    }
}

$mysqli = @new mysqli($host, $user, $pass);
if ($mysqli->connect_errno) {
    echo "SALTADO: no se pudo conectar a MySQL ({$host}): " . $mysqli->connect_error . "\n";
    exit(0);
}

$mysqli->query("DROP DATABASE IF EXISTS `$db`");
if (!$mysqli->query("CREATE DATABASE `$db` DEFAULT CHARSET utf8 COLLATE utf8_spanish2_ci")) {
    echo "No se pudo crear la base de prueba: " . $mysqli->error . "\n";
    exit(1);
}
$mysqli->select_db($db);
$mysqli->query("
CREATE TABLE `configuracion` (
  `id` bigint(1) NOT NULL AUTO_INCREMENT,
  `nit` varchar(50) COLLATE utf8_spanish2_ci NOT NULL,
  `nombreLaboratorio` varchar(100) COLLATE utf8_spanish2_ci NOT NULL,
  `nombreCorto` varchar(20) COLLATE utf8_spanish2_ci NOT NULL,
  `direccionLaboratorio` varchar(100) COLLATE utf8_spanish2_ci NOT NULL,
  `telefonosLaboratorio` varchar(30) COLLATE utf8_spanish2_ci NOT NULL,
  `correoLaboratorio` varchar(50) COLLATE utf8_spanish2_ci NOT NULL,
  `webLaboratorio` varchar(50) COLLATE utf8_spanish2_ci NOT NULL,
  `bacteriologoLaboratorio` varchar(50) COLLATE utf8_spanish2_ci NOT NULL,
  `usuario` varchar(50) COLLATE utf8_spanish2_ci NOT NULL,
  `tarjetaPLaboratorio` varchar(20) COLLATE utf8_spanish2_ci NOT NULL,
  `urFirmaLaboratorio` longtext COLLATE utf8_spanish2_ci NOT NULL,
  `urlLogoLaboratorio` longtext COLLATE utf8_spanish2_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nit` (`nit`,`nombreLaboratorio`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_spanish2_ci");

/** Duplicados tal como los dejaba el guardado antiguo (REPLACE sin id). */
function sembrarDuplicados($mysqli)
{
    $mysqli->query('DELETE FROM configuracion');
    $mysqli->query("INSERT INTO configuracion VALUES (1,'900111','LAB VIEJO','LV','Calle 1','111','a@a.co','w.co','BACT UNO','labviejo','1111','','')");
    $mysqli->query("INSERT INTO configuracion VALUES (2,'900222','LAB MEDIO','LM','Calle 2','222','b@b.co','w2.co','BACT DOS','labmedio','2222','','')");
    $mysqli->query("INSERT INTO configuracion VALUES (5,'900333','LAB NUEVO','LN','Calle 3','333','c@c.co','w3.co','BACT TRES','labnuevo','3333','','')");
}

function filas($mysqli)
{
    $out = [];
    $r = $mysqli->query('SELECT * FROM configuracion ORDER BY id');
    while ($f = $r->fetch_assoc()) {
        $out[] = $f;
    }
    return $out;
}

/** Réplica del guardado de guardarConfiguracion.php. */
function guardar($mysqli, $payload, $bacteriologo = '')
{
    $plan = configuracionSqlGuardar($payload, configuracionColumnas($mysqli), $bacteriologo);
    if (!$plan) {
        return false;
    }
    $stmt = $mysqli->prepare($plan['sql']);
    if (!$stmt) {
        return false;
    }
    $stmt->bind_param($plan['types'], ...$plan['params']);
    $ok = $stmt->execute();
    $stmt->close();
    if ($ok) {
        $mysqli->query('DELETE FROM configuracion WHERE id <> ' . CONFIGURACION_ID);
    }
    return $ok;
}

echo "-- Lectura: normaliza duplicados y conserva la fila vigente --\n";
sembrarDuplicados($mysqli);
ok(count(filas($mysqli)) === 3, 'parte de 3 filas duplicadas');
$fila = configuracionFila($mysqli, '*');
ok($fila !== null, 'configuracionFila() devuelve datos');
ok((int) ($fila['id'] ?? 0) === 1, 'la fila devuelta tiene id = 1');
ok(($fila['nombreLaboratorio'] ?? '') === 'LAB NUEVO', 'conserva la configuración más reciente');
ok(($fila['tarjetaPLaboratorio'] ?? '') === '3333', 'conserva la T.P. vigente');
$filas = filas($mysqli);
ok(count($filas) === 1 && (int) $filas[0]['id'] === 1, 'la tabla queda con una sola fila id = 1');

echo "\n-- Guardado: siempre la fila 1, sin acumular registros --\n";
$payload = (object) [
    'id' => '999', // si el cliente mandara un id, se ignora
    'tabla' => 'configuracion',
    'nit' => '900444',
    'nombreLaboratorio' => 'LAB GUARDADO',
    'nombreCorto' => 'LG',
    'direccionLaboratorio' => 'Calle 4',
    'telefonosLaboratorio' => '444',
    'correoLaboratorio' => 'd@d.co',
    'webLaboratorio' => 'w4.co',
    'bacteriologoLaboratorio' => 'BACT CUATRO',
    'tarjetaPLaboratorio' => '4444',
    'urFirmaLaboratorio' => '',
    'urlLogoLaboratorio' => ''
];
ok(guardar($mysqli, $payload), 'primer guardado ejecutado');
$filas = filas($mysqli);
ok(count($filas) === 1 && (int) $filas[0]['id'] === 1, 'sigue habiendo una sola fila con id = 1');
ok($filas[0]['nombreLaboratorio'] === 'LAB GUARDADO', 'se guardaron los datos nuevos');

$payload2 = clone $payload;
$payload2->nit = '900555';
$payload2->nombreLaboratorio = 'LAB GUARDADO 2';
$payload2->tarjetaPLaboratorio = '5555';
ok(guardar($mysqli, $payload2), 'segundo guardado (cambia nit y nombre) ejecutado');
$filas = filas($mysqli);
ok(count($filas) === 1, 'tras varios guardados NO se acumulan filas');
ok((int) $filas[0]['id'] === 1, 'la fila sigue siendo id = 1');
ok($filas[0]['nombreLaboratorio'] === 'LAB GUARDADO 2' && $filas[0]['nit'] === '900555', 'los datos son los del último guardado');

echo "\n-- SQL generado --\n";
$plan = configuracionSqlGuardar($payload2, configuracionColumnas($mysqli), 'BACT:T.P. 5555');
ok(strpos($plan['sql'], 'INSERT INTO `configuracion` (`id`') === 0, 'el id va primero (forzado por el servidor)');
ok(strpos($plan['sql'], 'ON DUPLICATE KEY UPDATE') !== false, 'usa ON DUPLICATE KEY UPDATE en vez de REPLACE');
ok(strpos($plan['sql'], '`bacteriologo`') === false, 'no inventa la columna `bacteriologo` si no existe');

echo "\n-- Idempotencia y tabla vacía --\n";
ok(configuracionAsegurarFilaUnica($mysqli) === true, 'normalizar de nuevo no falla');
ok(count(filas($mysqli)) === 1, 'sigue habiendo una sola fila');
$mysqli->query('DELETE FROM configuracion');
ok(configuracionAsegurarFilaUnica($mysqli) === true, 'tabla vacía: no falla');
ok(configuracionFila($mysqli, '*') === null, 'tabla vacía: devuelve null (sin configuración)');

$mysqli->query("DROP DATABASE IF EXISTS `$db`");
$mysqli->close();

echo "\n" . ($fallos === 0 ? 'TODO OK' : "$fallos FALLOS") . "\n";
exit($fallos === 0 ? 0 : 1);
