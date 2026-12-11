<?php
/**
 * entidadesDatos.php
 * Datos para el módulo Entidades: filtrado por entidad(es) y rango de fechas,
 * resumen por entidad, desglose por tipo de examen y detalle paginado.
 *
 * Criterios (JSON del cliente, todos opcionales):
 *   fecha_inicio, fecha_fin      YYYY-MM-DD
 *   entidades                    array de nombres exactos (o `entidad` suelto)
 *   sin_entidad                  '1' → solo exámenes sin entidad asignada
 *   estado                       '' | 'S' (realizados) | 'P' (pendientes)
 *   buscar                       identificación, nombre del paciente, código o nombre del examen
 *   incluir_tipos                '1' → desglose por tipo de examen (tabla de procedimientos)
 *   page, per_page               detalle paginado (máx. 100)
 *
 * La entidad vive en `examenes.entidad` (una por registro de examen), por lo que
 * todo el módulo trabaja a nivel de registro, no de paciente.
 */

require_once("datos_conexion.php");
require_once('api_guard.php');
exigirToken();

$fecha_inicio = trim((string)($datos->fecha_inicio ?? ''));
$fecha_fin = trim((string)($datos->fecha_fin ?? ''));
$estado = trim((string)($datos->estado ?? ''));
$buscar = trim((string)($datos->buscar ?? ''));
$sin_entidad = ((string)($datos->sin_entidad ?? '0')) === '1';
$incluir_tipos = ((string)($datos->incluir_tipos ?? '0')) === '1';
$page = max(1, intval($datos->page ?? 1));
$per_page = min(max(1, intval($datos->per_page ?? 25)), 100);
$offset = ($page - 1) * $per_page;

$entidades = [];
if (isset($datos->entidades) && is_array($datos->entidades)) {
    foreach ($datos->entidades as $e) {
        $t = trim((string)$e);
        if ($t !== '') $entidades[] = $t;
    }
} elseif (isset($datos->entidad) && trim((string)$datos->entidad) !== '') {
    $entidades[] = trim((string)$datos->entidad);
}

/** Escapa un valor para SQL (los criterios vienen del cliente). */
function entEsc($mysqli, $v) {
    return $mysqli->real_escape_string((string)$v);
}

/**
 * ¿Sirve como nombre de entidad para sugerir? Se descartan los valores
 * numéricos de relleno ("0", "001", "12"): no son entidades reales. Un nombre
 * con letras se conserva aunque lleve números ("EPS 1", "S.A.S 2026").
 */
function entNombreValido($nombre) {
    $t = trim((string)$nombre);
    if ($t === '') return false;
    if (!preg_match('/[0-9]/', $t)) return true;
    return (bool)preg_match('/[a-záéíóúüñ]/iu', $t);
}

/** Condiciones comunes de la selección de exámenes. */
function entCondiciones($mysqli, $fecha_inicio, $fecha_fin, $entidades, $sin_entidad, $estado, $buscar) {
    $w = [];
    if ($fecha_inicio !== '') $w[] = "e.fecha >= '" . entEsc($mysqli, $fecha_inicio) . "'";
    if ($fecha_fin !== '') $w[] = "e.fecha <= '" . entEsc($mysqli, $fecha_fin) . "'";
    if ($sin_entidad) {
        $w[] = "(e.entidad IS NULL OR TRIM(e.entidad) = '')";
    } elseif (!empty($entidades)) {
        $lista = array_map(function ($x) use ($mysqli) { return "'" . entEsc($mysqli, $x) . "'"; }, $entidades);
        $w[] = "TRIM(e.entidad) IN (" . implode(',', $lista) . ")";
    }
    if ($estado === 'S') $w[] = "e.realizado = 'S'";
    elseif ($estado === 'P') $w[] = "(e.realizado IS NULL OR e.realizado <> 'S')";
    if ($buscar !== '') {
        $q = "'%" . entEsc($mysqli, $buscar) . "%'";
        $w[] = "(e.identificacion LIKE $q OR e.codexamen LIKE $q OR pr.nombre LIKE $q
                 OR CONCAT_WS(' ', p.apellidos, p.nombres) LIKE $q OR CONCAT_WS(' ', p.nombres, p.apellidos) LIKE $q
                 OR e.entidad LIKE $q)";
    }
    return $w ? (' WHERE ' . implode(' AND ', $w)) : '';
}

$joins = " FROM examenes e
    LEFT JOIN paciente p ON p.identificacion = e.identificacion
    LEFT JOIN procedimientos pr ON pr.codigo = e.codexamen ";
$where = entCondiciones($mysqli, $fecha_inicio, $fecha_fin, $entidades, $sin_entidad, $estado, $buscar);

// --- Catálogo de entidades: las usadas en exámenes + el catálogo `entidades` ---
// (sin nombres numéricos: se usan como sugerencia en desplegables y autocompletado)
$catalogo = [];
$res_cat = $mysqli->query("SELECT DISTINCT TRIM(entidad) AS nombre FROM examenes WHERE entidad IS NOT NULL AND TRIM(entidad) <> '' ORDER BY nombre ASC");
if ($res_cat) { while ($r = $res_cat->fetch_assoc()) if (entNombreValido($r['nombre'])) $catalogo[$r['nombre']] = true; }
$res_tabla = $mysqli->query("SHOW TABLES LIKE 'entidades'");
if ($res_tabla && $res_tabla->num_rows > 0) {
    $res_nom = $mysqli->query("SELECT TRIM(nombre) AS nombre FROM entidades WHERE nombre IS NOT NULL AND TRIM(nombre) <> ''");
    if ($res_nom) { while ($r = $res_nom->fetch_assoc()) if (entNombreValido($r['nombre'])) $catalogo[$r['nombre']] = true; }
}
$lista_entidades = array_keys($catalogo);
sort($lista_entidades, SORT_NATURAL | SORT_FLAG_CASE);

// --- Faceta de entidades: cuántos exámenes tiene cada una en el rango ---
// Respeta fecha/estado/búsqueda pero NO la selección de entidad: así se pueden
// marcar varias sin que las demás desaparezcan del filtro, y las que quedan en
// 0 para el rango (p. ej. otra fecha) no se muestran.
$faceta = [];
$where_faceta = entCondiciones($mysqli, $fecha_inicio, $fecha_fin, [], false, $estado, $buscar);
$sql_fac = "SELECT COALESCE(NULLIF(TRIM(e.entidad),''),'') entidad,
        COUNT(DISTINCT e.ind) total" . $joins . $where_faceta . "
        GROUP BY entidad ORDER BY total DESC, entidad ASC";
$res_fac = $mysqli->query($sql_fac);
if ($res_fac) {
    while ($r = $res_fac->fetch_assoc()) {
        $faceta[] = ['entidad' => $r['entidad'], 'total' => (int)$r['total']];
    }
}

// --- Totales de la selección ---
// Los exámenes se cuentan por su clave primaria (e.ind): así el join no infla
// las cifras aunque un código de examen esté repetido en `procedimientos`.
$totales = ['examenes' => 0, 'realizados' => 0, 'pendientes' => 0, 'pacientes' => 0, 'visitas' => 0, 'tasa' => 0];
$sql_tot = "SELECT COUNT(DISTINCT e.ind) examenes,
        COUNT(DISTINCT CASE WHEN e.realizado='S' THEN e.ind END) realizados,
        COUNT(DISTINCT e.identificacion) pacientes,
        COUNT(DISTINCT CONCAT(COALESCE(e.identificacion,''),'|',COALESCE(e.fecha,''))) visitas" . $joins . $where;
$res_tot = $mysqli->query($sql_tot);
if ($res_tot && $r = $res_tot->fetch_assoc()) {
    $exam = (int)$r['examenes'];
    $real = (int)$r['realizados'];
    $totales = [
        'examenes' => $exam,
        'realizados' => $real,
        'pendientes' => max(0, $exam - $real),
        'pacientes' => (int)$r['pacientes'],
        'visitas' => (int)$r['visitas'],
        'tasa' => $exam > 0 ? round($real * 100 / $exam, 1) : 0
    ];
}

// --- Resumen por entidad ---
$resumen = [];
$sql_res = "SELECT COALESCE(NULLIF(TRIM(e.entidad),''),'') entidad,
        COUNT(DISTINCT e.ind) examenes,
        COUNT(DISTINCT CASE WHEN e.realizado='S' THEN e.ind END) realizados,
        COUNT(DISTINCT e.identificacion) pacientes,
        COUNT(DISTINCT CONCAT(COALESCE(e.identificacion,''),'|',COALESCE(e.fecha,''))) visitas,
        MIN(e.fecha) primera,
        MAX(e.fecha) ultima" . $joins . $where . "
        GROUP BY entidad ORDER BY examenes DESC, entidad ASC";
$res_res = $mysqli->query($sql_res);
if ($res_res) {
    while ($r = $res_res->fetch_assoc()) {
        $exam = (int)$r['examenes'];
        $real = (int)$r['realizados'];
        $resumen[] = [
            'entidad' => $r['entidad'],
            'examenes' => $exam,
            'realizados' => $real,
            'pendientes' => max(0, $exam - $real),
            'pacientes' => (int)$r['pacientes'],
            'visitas' => (int)$r['visitas'],
            'tasa' => $exam > 0 ? round($real * 100 / $exam, 1) : 0,
            'primera' => $r['primera'],
            'ultima' => $r['ultima']
        ];
    }
}

// --- Desglose por tipo de examen (para el informe) ---
$tipos = [];
if ($incluir_tipos) {
    $etiquetas = [
        'examen_tipo_1' => 'General', 'examen_tipo_2' => 'Química', 'examen_tipo_3' => 'Parcial de Orina',
        'examen_tipo_4' => 'Coprológico', 'examen_tipo_5' => 'Hemograma', 'examen_tipo_6' => 'Frotis Vaginal',
        'examen_tipo_7' => 'Tiempo de Protrombina', 'examen_tipo_8' => 'Perfil Lipídico',
        'perfilLipidico' => 'Perfil Lipídico', 'hemogramaRayto' => 'Hemograma'
    ];
    $sql_tip = "SELECT COALESCE(NULLIF(TRIM(e.entidad),''),'') entidad, pr.tabla, pr.nombre, COUNT(*) total" . $joins . $where . "
        GROUP BY entidad, pr.tabla, pr.nombre ORDER BY entidad ASC, total DESC";
    $res_tip = $mysqli->query($sql_tip);
    if ($res_tip) {
        while ($r = $res_tip->fetch_assoc()) {
            $tabla = (string)($r['tabla'] ?? '');
            $tipos[] = [
                'entidad' => $r['entidad'],
                'tabla' => $tabla,
                'tipo' => $etiquetas[$tabla] ?? ($r['nombre'] ?: ($tabla ?: 'Sin tipo')),
                'examen' => $r['nombre'] ?? '',
                'total' => (int)$r['total']
            ];
        }
    }
}

// --- Detalle paginado ---
$filas = [];
$total_filas = 0;
$res_cnt = $mysqli->query("SELECT COUNT(*)" . $joins . $where);
if ($res_cnt && $r = $res_cnt->fetch_assoc()) $total_filas = (int)array_values($r)[0];

$sql_det = "SELECT e.identificacion,
        CONCAT_WS(' ', p.apellidos, p.nombres) paciente,
        p.genero, p.edad,
        e.fecha, e.codexamen, e.realizado,
        COALESCE(NULLIF(TRIM(e.entidad),''),'') entidad,
        pr.nombre examen, pr.tabla, pr.tipo" . $joins . $where . "
        ORDER BY e.fecha DESC, paciente ASC, pr.nombre ASC
        LIMIT $per_page OFFSET $offset";
$res_det = $mysqli->query($sql_det);
if ($res_det) {
    while ($r = $res_det->fetch_assoc()) {
        $filas[] = [
            'identificacion' => $r['identificacion'],
            'paciente' => trim((string)$r['paciente']),
            'genero' => $r['genero'],
            'edad' => $r['edad'],
            'fecha' => $r['fecha'],
            'codexamen' => $r['codexamen'],
            'realizado' => $r['realizado'],
            'entidad' => $r['entidad'],
            'examen' => $r['examen'],
            'tabla' => $r['tabla'],
            'tipo' => $r['tipo']
        ];
    }
}

echo json_encode([
    'success' => true,
    'entidades' => $lista_entidades,
    'faceta' => $faceta,
    'totales' => $totales,
    'resumen' => $resumen,
    'tipos' => $tipos,
    'filas' => $filas,
    'total' => $total_filas,
    'page' => $page,
    'pages' => $per_page > 0 ? (int)ceil($total_filas / $per_page) : 1,
    'per_page' => $per_page
]);
$mysqli->close();
