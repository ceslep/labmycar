<?php
/**
 * insumosDatos.php
 * Cálculo de insumos (materias primas) consumidos por los exámenes, para
 * seguimiento y control del gasto.
 *
 * Criterios (JSON del cliente, opcionales):
 *   fecha_inicio, fecha_fin     YYYY-MM-DD
 *   entidades                   array de nombres exactos (o `entidad` suelto)
 *   sin_entidad                 '1' → solo exámenes sin entidad
 *   estado                      'S' (realizados, por defecto) | 'P' (pendientes) | 'T' (todos)
 *   buscar                      identificación, paciente, código o nombre del examen
 *   codexamen                   limita a un examen concreto
 *   page, per_page              detalle paginado (máx. 100)
 *
 * El gasto se estima como Σ (cantidad de la receta × costo unitario) de los
 * exámenes REALIZADOS, excluyendo los marcados manualmente como «sin insumo
 * gastado» (insumo_examen_excluido: remitidos a laboratorio foráneo, etc.).
 */

require_once("datos_conexion.php");
require_once('api_guard.php');
require_once('insumos_db.php');
insumosManejadorErrores();
exigirToken();

$errores_tablas = asegurarTablasInsumos($mysqli);
if ($errores_tablas) {
    echo json_encode(["msg" => false, "error" => "No se pudieron crear las tablas: " . implode(' / ', $errores_tablas)]);
    $mysqli->close();
    exit;
}

$fecha_inicio = trim((string)($datos->fecha_inicio ?? ''));
$fecha_fin = trim((string)($datos->fecha_fin ?? ''));
$estado = trim((string)($datos->estado ?? 'S'));
$buscar = trim((string)($datos->buscar ?? ''));
$codexamen = trim((string)($datos->codexamen ?? ''));
$sin_entidad = ((string)($datos->sin_entidad ?? '0')) === '1';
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

/** Condiciones de la selección de exámenes (mismos criterios en todas las consultas). */
function condInsumos($mysqli, $fecha_inicio, $fecha_fin, $entidades, $sin_entidad, $estado, $buscar, $codexamen, $aliasExamen) {
    $w = [];
    if ($fecha_inicio !== '') $w[] = "$aliasExamen.fecha >= '" . insumosEsc($mysqli, $fecha_inicio) . "'";
    if ($fecha_fin !== '') $w[] = "$aliasExamen.fecha <= '" . insumosEsc($mysqli, $fecha_fin) . "'";
    if ($sin_entidad) {
        $w[] = "($aliasExamen.entidad IS NULL OR TRIM($aliasExamen.entidad) = '')";
    } elseif (!empty($entidades)) {
        $lista = array_map(function ($x) use ($mysqli) { return "'" . insumosEsc($mysqli, $x) . "'"; }, $entidades);
        $w[] = "TRIM($aliasExamen.entidad) IN (" . implode(',', $lista) . ")";
    }
    if ($estado === 'S') $w[] = "$aliasExamen.realizado = 'S'";
    elseif ($estado === 'P') $w[] = "($aliasExamen.realizado IS NULL OR $aliasExamen.realizado <> 'S')";
    if ($codexamen !== '') $w[] = "$aliasExamen.codexamen = '" . insumosEsc($mysqli, $codexamen) . "'";
    if ($buscar !== '') {
        $q = "'%" . insumosEsc($mysqli, $buscar) . "%'";
        $w[] = "($aliasExamen.identificacion LIKE $q OR $aliasExamen.codexamen LIKE $q
                 OR p.nombre LIKE $q OR TRIM($aliasExamen.entidad) LIKE $q
                 OR CONCAT_WS(' ', pa.apellidos, pa.nombres) LIKE $q)";
    }
    return $w;
}

/** Une condiciones en un WHERE aunque no haya ninguna previa. */
function whereCon($condiciones, $extra = []) {
    $todas = array_merge($condiciones, $extra);
    return $todas ? (' WHERE ' . implode(' AND ', $todas)) : '';
}

// El detalle necesita paciente y procedimiento; se usan alias fijos: e / pa / p.
$where = condInsumos($mysqli, $fecha_inicio, $fecha_fin, $entidades, $sin_entidad, $estado, $buscar, $codexamen, 'e');
$where_sql = whereCon($where);

$joins = " FROM examenes e
    LEFT JOIN paciente pa ON pa.identificacion = e.identificacion
    LEFT JOIN procedimientos p ON p.codigo = e.codexamen
    LEFT JOIN insumo_examen_excluido x
        ON x.identificacion = e.identificacion AND x.fecha = e.fecha AND x.codexamen = e.codexamen ";

// --- Totales ---
$totales = [
    'examenes' => 0,
    'realizados' => 0,
    'con_receta' => 0,
    'sin_receta' => 0,
    'excluidos' => 0,
    'gasto' => 0.0,
    'insumos_distintos' => 0,
    'cobertura' => 0.0,
    'por_dia' => 0.0
];

$sql_tot = "SELECT COUNT(DISTINCT CONCAT(e.identificacion,'|',e.fecha,'|',e.codexamen)) examenes,
        COUNT(DISTINCT CASE WHEN e.realizado='S' THEN CONCAT(e.identificacion,'|',e.fecha,'|',e.codexamen) END) realizados,
        COUNT(DISTINCT CASE WHEN x.id IS NOT NULL THEN CONCAT(e.identificacion,'|',e.fecha,'|',e.codexamen) END) excluidos" . $joins . $where_sql;
$r = $mysqli->query($sql_tot);
if ($r && $t = $r->fetch_assoc()) {
    $totales['examenes'] = (int)$t['examenes'];
    $totales['realizados'] = (int)$t['realizados'];
    $totales['excluidos'] = (int)$t['excluidos'];
}

// Exámenes con receta definida (y no excluidos) y gasto estimado
$sql_rec = "SELECT COUNT(DISTINCT CASE WHEN r.id IS NOT NULL AND x.id IS NULL THEN CONCAT(e.identificacion,'|',e.fecha,'|',e.codexamen) END) con_receta,
        COUNT(DISTINCT CASE WHEN r.id IS NULL AND x.id IS NULL THEN CONCAT(e.identificacion,'|',e.fecha,'|',e.codexamen) END) sin_receta,
        COUNT(DISTINCT CASE WHEN r.id IS NOT NULL AND x.id IS NULL THEN i.id END) insumos_distintos,
        COALESCE(SUM(CASE WHEN x.id IS NULL THEN r.cantidad * i.costo ELSE 0 END), 0) gasto
    FROM examenes e
    LEFT JOIN paciente pa ON pa.identificacion = e.identificacion
    LEFT JOIN procedimientos p ON p.codigo = e.codexamen
    LEFT JOIN insumo_examen_excluido x
        ON x.identificacion = e.identificacion AND x.fecha = e.fecha AND x.codexamen = e.codexamen
    LEFT JOIN insumo_procedimiento r ON r.codexamen = e.codexamen
    LEFT JOIN insumos i ON i.id = r.insumo_id" . $where_sql;
$r = $mysqli->query($sql_rec);
if ($r && $t = $r->fetch_assoc()) {
    $totales['con_receta'] = (int)$t['con_receta'];
    $totales['sin_receta'] = (int)$t['sin_receta'];
    $totales['insumos_distintos'] = (int)$t['insumos_distintos'];
    $totales['gasto'] = round((float)$t['gasto'], 2);
}
$base_cobertura = $totales['con_receta'] + $totales['sin_receta'];
$totales['cobertura'] = $base_cobertura > 0 ? round($totales['con_receta'] * 100 / $base_cobertura, 1) : 0.0;

// Días del período con actividad (para el promedio diario)
$sql_dias = "SELECT COUNT(DISTINCT e.fecha) dias" . $joins . $where_sql;
$r = $mysqli->query($sql_dias);
if ($r && $t = $r->fetch_assoc()) {
    $dias = max(1, (int)$t['dias']);
    $totales['por_dia'] = round($totales['gasto'] / $dias, 2);
}

// --- Gasto por insumo ---
$por_insumo = [];
$where_consumo = whereCon($where, ['x.id IS NULL']);
$sql_ins = "SELECT i.id, i.nombre, i.unidad, i.costo,
        COALESCE(SUM(r.cantidad), 0) cantidad,
        COALESCE(SUM(r.cantidad * i.costo), 0) costo_total,
        COUNT(DISTINCT CONCAT(e.identificacion,'|',e.fecha,'|',e.codexamen)) examenes
    FROM examenes e
    LEFT JOIN paciente pa ON pa.identificacion = e.identificacion
    LEFT JOIN procedimientos p ON p.codigo = e.codexamen
    LEFT JOIN insumo_examen_excluido x
        ON x.identificacion = e.identificacion AND x.fecha = e.fecha AND x.codexamen = e.codexamen
    INNER JOIN insumo_procedimiento r ON r.codexamen = e.codexamen
    INNER JOIN insumos i ON i.id = r.insumo_id" . $where_consumo . "
    GROUP BY i.id, i.nombre, i.unidad, i.costo
    ORDER BY costo_total DESC, i.nombre ASC";
$r = $mysqli->query($sql_ins);
if ($r) {
    while ($x = $r->fetch_assoc()) {
        $costo = round((float)$x['costo_total'], 2);
        $por_insumo[] = [
            'insumo_id' => (int)$x['id'],
            'nombre' => $x['nombre'],
            'unidad' => $x['unidad'],
            'costo_unitario' => (float)$x['costo'],
            'cantidad' => round((float)$x['cantidad'], 3),
            'costo_total' => $costo,
            'examenes' => (int)$x['examenes'],
            'pct' => $totales['gasto'] > 0 ? round($costo * 100 / $totales['gasto'], 1) : 0.0
        ];
    }
}

// --- Gasto por examen ---
$por_examen = [];
$sql_ex = "SELECT e.codexamen, COALESCE(p.nombre, e.codexamen) examen,
        COUNT(DISTINCT CONCAT(e.identificacion,'|',e.fecha,'|',e.codexamen)) examenes,
        COUNT(DISTINCT r.id) lineas,
        COALESCE(SUM(r.cantidad * i.costo), 0) costo_total
    FROM examenes e
    LEFT JOIN paciente pa ON pa.identificacion = e.identificacion
    LEFT JOIN procedimientos p ON p.codigo = e.codexamen
    LEFT JOIN insumo_examen_excluido x
        ON x.identificacion = e.identificacion AND x.fecha = e.fecha AND x.codexamen = e.codexamen
    INNER JOIN insumo_procedimiento r ON r.codexamen = e.codexamen
    INNER JOIN insumos i ON i.id = r.insumo_id" . $where_consumo . "
    GROUP BY e.codexamen, examen
    ORDER BY costo_total DESC, examen ASC";
$r = $mysqli->query($sql_ex);
if ($r) {
    while ($x = $r->fetch_assoc()) {
        $n = (int)$x['examenes'];
        $costo = round((float)$x['costo_total'], 2);
        $por_examen[] = [
            'codexamen' => $x['codexamen'],
            'examen' => $x['examen'],
            'examenes' => $n,
            'lineas' => (int)$x['lineas'],
            'costo_total' => $costo,
            'costo_promedio' => $n > 0 ? round($costo / $n, 2) : 0.0
        ];
    }
}

// --- Exámenes realizados SIN receta (para completar el catálogo) ---
$sin_receta = [];
$joins_sr = $joins . "LEFT JOIN insumo_procedimiento r_sin ON r_sin.codexamen = e.codexamen ";
$where_sr = whereCon($where, ['r_sin.id IS NULL']);
$sql_sr = "SELECT e.codexamen, COALESCE(p.nombre, e.codexamen) examen,
        COUNT(DISTINCT CONCAT(e.identificacion,'|',e.fecha,'|',e.codexamen)) examenes" . $joins_sr . $where_sr . "
    GROUP BY e.codexamen, examen
    ORDER BY examenes DESC, examen ASC";
$r = $mysqli->query($sql_sr);
if ($r) {
    while ($x = $r->fetch_assoc()) {
        $sin_receta[] = [
            'codexamen' => $x['codexamen'],
            'examen' => $x['examen'],
            'examenes' => (int)$x['examenes']
        ];
    }
}

// --- Detalle por registro de examen (paginado) ---
$detalle = [];
$total_filas = 0;
$sql_cnt = "SELECT COUNT(*) c FROM (SELECT 1" . $joins . $where_sql . "
    GROUP BY e.identificacion, e.fecha, e.codexamen) t";
$r = $mysqli->query($sql_cnt);
if ($r && $t = $r->fetch_assoc()) $total_filas = (int)$t['c'];

$sql_det = "SELECT e.identificacion, e.fecha, e.codexamen, e.realizado,
        COALESCE(NULLIF(TRIM(e.entidad),''),'') entidad,
        COALESCE(p.nombre, e.codexamen) examen,
        CONCAT_WS(' ', pa.apellidos, pa.nombres) paciente,
        MAX(CASE WHEN x.id IS NOT NULL THEN 1 ELSE 0 END) excluido,
        MAX(COALESCE(x.motivo,'')) motivo,
        COUNT(DISTINCT r.id) lineas,
        COALESCE(SUM(r.cantidad * i.costo), 0) costo" . $joins . "
    LEFT JOIN insumo_procedimiento r ON r.codexamen = e.codexamen
    LEFT JOIN insumos i ON i.id = r.insumo_id" . $where_sql . "
    GROUP BY e.identificacion, e.fecha, e.codexamen, e.realizado, entidad, examen, paciente
    ORDER BY e.fecha DESC, paciente ASC, examen ASC
    LIMIT $per_page OFFSET $offset";
$r = $mysqli->query($sql_det);
if ($r) {
    while ($x = $r->fetch_assoc()) {
        $excluido = ((int)$x['excluido']) === 1;
        $detalle[] = [
            'identificacion' => $x['identificacion'],
            'fecha' => $x['fecha'],
            'codexamen' => $x['codexamen'],
            'realizado' => $x['realizado'],
            'entidad' => $x['entidad'],
            'examen' => $x['examen'],
            'paciente' => trim((string)$x['paciente']),
            'excluido' => $excluido,
            'motivo' => $x['motivo'],
            'lineas' => (int)$x['lineas'],
            'costo' => $excluido ? 0.0 : round((float)$x['costo'], 2)
        ];
    }
}

// --- Faceta de entidades (para el filtro): sin aplicar el filtro de entidad ---
$where_faceta = condInsumos($mysqli, $fecha_inicio, $fecha_fin, [], false, $estado, $buscar, $codexamen, 'e');
$where_faceta_sql = whereCon($where_faceta);
$faceta = [];
$sql_fac = "SELECT COALESCE(NULLIF(TRIM(e.entidad),''),'') entidad,
        COUNT(DISTINCT CONCAT(e.identificacion,'|',e.fecha,'|',e.codexamen)) total" . $joins . $where_faceta_sql . "
    GROUP BY entidad ORDER BY total DESC, entidad ASC";
$r = $mysqli->query($sql_fac);
if ($r) {
    while ($x = $r->fetch_assoc()) $faceta[] = ['entidad' => $x['entidad'], 'total' => (int)$x['total']];
}

// --- Catálogo de entidades (sin nombres numéricos) ---
$catalogo = [];
$rc = $mysqli->query("SELECT DISTINCT TRIM(entidad) nombre FROM examenes WHERE entidad IS NOT NULL AND TRIM(entidad) <> '' ORDER BY nombre ASC");
if ($rc) {
    while ($x = $rc->fetch_assoc()) {
        $n = $x['nombre'];
        if (!preg_match('/[0-9]/', $n) || preg_match('/[a-záéíóúüñ]/iu', $n)) $catalogo[$n] = true;
    }
}
$rt = $mysqli->query("SHOW TABLES LIKE 'entidades'");
if ($rt && $rt->num_rows > 0) {
    $rn = $mysqli->query("SELECT TRIM(nombre) nombre FROM entidades WHERE nombre IS NOT NULL AND TRIM(nombre) <> ''");
    if ($rn) {
        while ($x = $rn->fetch_assoc()) {
            $n = $x['nombre'];
            if ($n !== '' && (!preg_match('/[0-9]/', $n) || preg_match('/[a-záéíóúüñ]/iu', $n))) $catalogo[$n] = true;
        }
    }
}
$lista_entidades = array_keys($catalogo);
sort($lista_entidades, SORT_NATURAL | SORT_FLAG_CASE);

echo json_encode([
    'success' => true,
    'totales' => $totales,
    'por_insumo' => $por_insumo,
    'por_examen' => $por_examen,
    'sin_receta' => $sin_receta,
    'detalle' => $detalle,
    'faceta' => $faceta,
    'entidades' => $lista_entidades,
    'total' => $total_filas,
    'page' => $page,
    'pages' => $per_page > 0 ? (int)ceil($total_filas / $per_page) : 1,
    'per_page' => $per_page
], JSON_UNESCAPED_UNICODE);
$mysqli->close();
