<?php
/**
 * insumos.php
 * Administración del módulo de insumos:
 *   - catálogo de insumos (materias primas) con su costo unitario
 *   - receta de consumo por examen (codexamen → insumos y cantidades)
 *   - marcas manuales «sin insumo gastado» por registro de examen
 *     (para los remitidos a un laboratorio foráneo, por ejemplo)
 *
 * Acciones (JSON del cliente):
 *   listar
 *   guardar_insumo   { id?, nombre, unidad, costo, activo, notas }
 *   eliminar_insumo  { id }
 *   guardar_receta   { codexamen, insumos: [{ insumo_id, cantidad }] }
 *   eliminar_receta  { codexamen }            (o { id } para una sola línea)
 *   marcar_examen    { identificacion, fecha, codexamen, sin_insumo, motivo }
 *   marcar_lote      { registros: [{identificacion, fecha, codexamen}], sin_insumo, motivo }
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

$accion = trim((string)($datos->accion ?? 'listar'));
$ahora = date('Y-m-d H:i:s');

/** Respuesta JSON y fin. */
function responder($data) {
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
}

switch ($accion) {
    // ------------------------------------------------------------------ listar
    case 'listar': {
        $insumos = [];
        $r = $mysqli->query("SELECT id, nombre, unidad, costo, activo, notas FROM insumos ORDER BY activo DESC, nombre ASC");
        if ($r) {
            while ($x = $r->fetch_assoc()) {
                $insumos[] = [
                    'id' => (int)$x['id'],
                    'nombre' => $x['nombre'],
                    'unidad' => $x['unidad'],
                    'costo' => (float)$x['costo'],
                    'activo' => ((int)$x['activo']) === 1,
                    'notas' => $x['notas']
                ];
            }
        }

        // Recetas agrupadas por examen
        $recetas = [];
        $r2 = $mysqli->query("SELECT r.id, r.codexamen, r.insumo_id, r.cantidad, r.notas,
                COALESCE(p.nombre, r.codexamen) examen
            FROM insumo_procedimiento r
            LEFT JOIN procedimientos p ON p.codigo = r.codexamen
            ORDER BY examen ASC, r.id ASC");
        if ($r2) {
            while ($x = $r2->fetch_assoc()) {
                $code = $x['codexamen'];
                if (!isset($recetas[$code])) {
                    $recetas[$code] = ['codexamen' => $code, 'examen' => $x['examen'], 'items' => []];
                }
                $recetas[$code]['items'][] = [
                    'id' => (int)$x['id'],
                    'insumo_id' => (int)$x['insumo_id'],
                    'cantidad' => (float)$x['cantidad'],
                    'notas' => $x['notas']
                ];
            }
        }

        $excluidos = 0;
        $rc = $mysqli->query("SELECT COUNT(*) c FROM insumo_examen_excluido");
        if ($rc && $xc = $rc->fetch_assoc()) $excluidos = (int)$xc['c'];

        responder([
            'msg' => true,
            'insumos' => $insumos,
            'recetas' => array_values($recetas),
            'excluidos' => $excluidos
        ]);
        break;
    }

    // --------------------------------------------------------- guardar insumo
    case 'guardar_insumo': {
        $id = (int)($datos->id ?? 0);
        $nombre = trim((string)($datos->nombre ?? ''));
        $unidad = trim((string)($datos->unidad ?? ''));
        $costo = (float)($datos->costo ?? 0);
        $activo = ((string)($datos->activo ?? '1')) === '0' ? 0 : 1;
        $notas = trim((string)($datos->notas ?? ''));
        if ($nombre === '') {
            responder(["msg" => false, "error" => "El nombre del insumo es obligatorio."]);
            break;
        }
        if ($costo < 0) $costo = 0;

        if ($id > 0) {
            $st = $mysqli->prepare("UPDATE insumos SET nombre=?, unidad=?, costo=?, activo=?, notas=?, fechahora=? WHERE id=?");
            $st->bind_param("ssdissi", $nombre, $unidad, $costo, $activo, $notas, $ahora, $id);
        } else {
            $st = $mysqli->prepare("INSERT INTO insumos (nombre, unidad, costo, activo, notas, fechahora) VALUES (?,?,?,?,?,?)");
            $st->bind_param("ssdiss", $nombre, $unidad, $costo, $activo, $notas, $ahora);
        }
        if (!$st) { responder(["msg" => false, "error" => $mysqli->error]); break; }
        $ok = $st->execute();
        $nuevo = $id > 0 ? $id : $st->insert_id;
        $err = $st->error;
        $st->close();
        if (!$ok) {
            responder(["msg" => false, "error" => strpos($err, 'Duplicate') !== false ? "Ya existe un insumo con ese nombre." : $err]);
            break;
        }
        responder(["msg" => true, "id" => (int)$nuevo]);
        break;
    }

    // -------------------------------------------------------- eliminar insumo
    case 'eliminar_insumo': {
        $id = (int)($datos->id ?? 0);
        if ($id <= 0) { responder(["msg" => false, "error" => "Falta el insumo."]); break; }
        $st = $mysqli->prepare("DELETE FROM insumo_procedimiento WHERE insumo_id=?");
        $st->bind_param("i", $id); $st->execute(); $st->close();
        $st = $mysqli->prepare("DELETE FROM insumos WHERE id=?");
        $st->bind_param("i", $id);
        $ok = $st->execute();
        $st->close();
        responder(["msg" => (bool)$ok]);
        break;
    }

    // ---------------------------------------------------------- guardar receta
    case 'guardar_receta': {
        $codexamen = trim((string)($datos->codexamen ?? ''));
        if ($codexamen === '') { responder(["msg" => false, "error" => "Falta el código del examen."]); break; }
        $items = isset($datos->insumos) && is_array($datos->insumos) ? $datos->insumos : [];

        // Se reemplaza la receta completa del examen.
        $st = $mysqli->prepare("DELETE FROM insumo_procedimiento WHERE codexamen=?");
        $st->bind_param("s", $codexamen);
        $st->execute();
        $st->close();

        $st = $mysqli->prepare("INSERT INTO insumo_procedimiento (codexamen, insumo_id, cantidad, notas, fechahora) VALUES (?,?,?,?,?)");
        if (!$st) { responder(["msg" => false, "error" => $mysqli->error]); break; }
        $guardados = 0;
        $vistos = [];
        foreach ($items as $it) {
            $insumo_id = (int)($it->insumo_id ?? 0);
            $cantidad = (float)($it->cantidad ?? 0);
            $notas = trim((string)($it->notas ?? ''));
            if ($insumo_id <= 0 || isset($vistos[$insumo_id])) continue;
            if ($cantidad <= 0) continue;
            $vistos[$insumo_id] = true;
            $st->bind_param("sidss", $codexamen, $insumo_id, $cantidad, $notas, $ahora);
            if ($st->execute()) $guardados++;
        }
        $st->close();
        responder(["msg" => true, "guardados" => $guardados]);
        break;
    }

    // --------------------------------------------------------- eliminar receta
    case 'eliminar_receta': {
        $id = (int)($datos->id ?? 0);
        $codexamen = trim((string)($datos->codexamen ?? ''));
        if ($id > 0) {
            $st = $mysqli->prepare("DELETE FROM insumo_procedimiento WHERE id=?");
            $st->bind_param("i", $id);
        } elseif ($codexamen !== '') {
            $st = $mysqli->prepare("DELETE FROM insumo_procedimiento WHERE codexamen=?");
            $st->bind_param("s", $codexamen);
        } else {
            responder(["msg" => false, "error" => "Indique la receta a eliminar."]);
            break;
        }
        $ok = $st->execute();
        $st->close();
        responder(["msg" => (bool)$ok]);
        break;
    }

    // --------------------------------------------------------- marcar examen
    case 'marcar_examen': {
        $identificacion = trim((string)($datos->identificacion ?? ''));
        $fecha = trim((string)($datos->fecha ?? ''));
        $codexamen = trim((string)($datos->codexamen ?? ''));
        $sin_insumo = ((string)($datos->sin_insumo ?? '1')) === '1';
        $motivo = trim((string)($datos->motivo ?? ''));
        if ($identificacion === '' || $fecha === '' || $codexamen === '') {
            responder(["msg" => false, "error" => "Faltan datos del examen."]);
            break;
        }
        if ($sin_insumo) {
            $st = $mysqli->prepare("INSERT INTO insumo_examen_excluido (identificacion, fecha, codexamen, motivo, fechahora)
                VALUES (?,?,?,?,?)
                ON DUPLICATE KEY UPDATE motivo=VALUES(motivo), fechahora=VALUES(fechahora)");
            $st->bind_param("sssss", $identificacion, $fecha, $codexamen, $motivo, $ahora);
        } else {
            $st = $mysqli->prepare("DELETE FROM insumo_examen_excluido WHERE identificacion=? AND fecha=? AND codexamen=?");
            $st->bind_param("sss", $identificacion, $fecha, $codexamen);
        }
        if (!$st) { responder(["msg" => false, "error" => $mysqli->error]); break; }
        $ok = $st->execute();
        $st->close();
        responder(["msg" => (bool)$ok, "sin_insumo" => $sin_insumo]);
        break;
    }

    // ----------------------------------------------------------- marcar lote
    case 'marcar_lote': {
        $registros = isset($datos->registros) && is_array($datos->registros) ? $datos->registros : [];
        $sin_insumo = ((string)($datos->sin_insumo ?? '1')) === '1';
        $motivo = trim((string)($datos->motivo ?? ''));
        if (count($registros) === 0) { responder(["msg" => false, "error" => "No hay exámenes seleccionados."]); break; }
        if (count($registros) > 500) { responder(["msg" => false, "error" => "Máximo 500 exámenes por lote."]); break; }

        $stIns = $mysqli->prepare("INSERT INTO insumo_examen_excluido (identificacion, fecha, codexamen, motivo, fechahora)
            VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE motivo=VALUES(motivo), fechahora=VALUES(fechahora)");
        $stDel = $mysqli->prepare("DELETE FROM insumo_examen_excluido WHERE identificacion=? AND fecha=? AND codexamen=?");
        $n = 0;
        foreach ($registros as $reg) {
            $id = trim((string)($reg->identificacion ?? ''));
            $f = trim((string)($reg->fecha ?? ''));
            $c = trim((string)($reg->codexamen ?? ''));
            if ($id === '' || $f === '' || $c === '') continue;
            if ($sin_insumo) {
                $stIns->bind_param("sssss", $id, $f, $c, $motivo, $ahora);
                if ($stIns->execute()) $n++;
            } else {
                $stDel->bind_param("sss", $id, $f, $c);
                if ($stDel->execute()) $n++;
            }
        }
        $stIns->close();
        $stDel->close();
        responder(["msg" => true, "actualizados" => $n, "sin_insumo" => $sin_insumo]);
        break;
    }

    default:
        responder(["msg" => false, "error" => "Acción no reconocida."]);
}

$mysqli->close();
