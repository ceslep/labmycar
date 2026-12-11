<?php
/**
 * firmas_validacion.php
 * Reglas de autoría de las firmas de bacteriólogos (printphp/firmas.json).
 * Sin dependencias: se puede incluir desde guardarFirmas.php o desde pruebas.
 *
 * Regla central: la firma de una fecha nunca debe ser ambigua, por lo que los
 * periodos de trabajo no pueden solaparse (ni entre firmas ni dentro de una
 * misma) y una firma sin periodos —activa siempre— solo se admite si es la única.
 */

/** Normaliza a YYYY-MM-DD; null si el texto no es una fecha ISO válida. */
function fechaIso($v) {
    return is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', trim($v)) ? trim($v) : null;
}

/** Rango efectivo de un periodo; extremos vacíos = abiertos (centinelas ISO). */
function rangoPeriodo($p) {
    $desde = fechaIso($p['desde'] ?? '') ?: '0000-01-01';
    $hasta = fechaIso($p['hasta'] ?? '') ?: '9999-12-31';
    if ($desde > $hasta) { $t = $desde; $desde = $hasta; $hasta = $t; }
    return [$desde, $hasta];
}

/** Texto legible de un periodo ("2026-01-21 a 2026-04-17"). */
function textoPeriodo($p) {
    $d = fechaIso($p['desde'] ?? '');
    $h = fechaIso($p['hasta'] ?? '');
    if ($d && $h) return "$d a $h";
    if ($d) return "desde $d";
    if ($h) return "hasta $h";
    return 'sin fechas';
}

/**
 * Valida y normaliza la lista de firmas.
 *
 * @return array{0: array, 1: array} [firmas limpias, errores]
 */
function normalizarFirmas($firmas) {
    $errores = [];
    $limpias = [];
    $planos = [];      // periodos aplanados para detectar solapes
    $sinPeriodos = [];

    if (!is_array($firmas)) {
        return [[], ['Las firmas deben ser una lista.']];
    }

    foreach (array_values($firmas) as $i => $f) {
        if (!is_array($f)) { $errores[] = 'La firma ' . ($i + 1) . ' no es válida.'; continue; }

        $nombre = trim((string)($f['nombre'] ?? ''));
        if ($nombre === '') $errores[] = 'La firma ' . ($i + 1) . ' no tiene nombre de bacteriólogo.';

        $periodos = [];
        foreach (array_values((array)($f['periodos'] ?? [])) as $j => $p) {
            if (!is_array($p)) { $errores[] = "\"$nombre\": el periodo " . ($j + 1) . " no es válido."; continue; }
            $desdeBruto = trim((string)($p['desde'] ?? ''));
            $hastaBruto = trim((string)($p['hasta'] ?? ''));
            if ($desdeBruto !== '' && fechaIso($desdeBruto) === null) {
                $errores[] = "\"$nombre\": fecha inicial inválida en el periodo " . ($j + 1) . " ($desdeBruto).";
            }
            if ($hastaBruto !== '' && fechaIso($hastaBruto) === null) {
                $errores[] = "\"$nombre\": fecha final inválida en el periodo " . ($j + 1) . " ($hastaBruto).";
            }
            if (fechaIso($desdeBruto) && fechaIso($hastaBruto) && fechaIso($desdeBruto) > fechaIso($hastaBruto)) {
                $errores[] = "\"$nombre\": el periodo " . textoPeriodo($p) . " termina antes de empezar.";
            }
            $periodos[] = ['desde' => $desdeBruto, 'hasta' => $hastaBruto];
            [$ini, $fin] = rangoPeriodo($p);
            $planos[] = ['indice' => $i, 'numero' => $j + 1, 'desde' => $ini, 'hasta' => $fin, 'nombre' => $nombre];
        }

        if (count($periodos) === 0) $sinPeriodos[] = $nombre !== '' ? $nombre : ('Firma ' . ($i + 1));

        $imagen = trim((string)($f['imagen_firma'] ?? ''));
        if ($imagen !== '' && !preg_match('#^(data:image/(png|jpe?g|webp|gif);base64,)?[A-Za-z0-9+/=\s]+$#', $imagen)) {
            $errores[] = "\"$nombre\": la imagen de firma no es una imagen válida (PNG/JPG/WebP/GIF).";
            $imagen = '';
        } elseif (strlen($imagen) > 2 * 1024 * 1024) {
            $errores[] = "\"$nombre\": la imagen de firma supera 2 MB; use una imagen más liviana.";
            $imagen = '';
        }

        $limpias[] = [
            'nombre' => $nombre,
            'cargo' => trim((string)($f['cargo'] ?? '')),
            'archivo' => preg_replace('/[^A-Za-z0-9._-]/', '', basename(trim((string)($f['archivo'] ?? '')))),
            'imagen_firma' => $imagen,
            'periodos' => $periodos
        ];
    }

    if (count($sinPeriodos) > 0 && count($limpias) > 1) {
        $errores[] = 'Una firma sin periodos queda activa en todas las fechas (y el reporte sería ambiguo): '
            . implode(', ', array_map(function ($n) { return '"' . $n . '"'; }, $sinPeriodos))
            . '. Asígnele fechas de trabajo o deje una sola firma.';
    }

    $total = count($planos);
    for ($a = 0; $a < $total; $a++) {
        for ($b = $a + 1; $b < $total; $b++) {
            $x = $planos[$a];
            $y = $planos[$b];
            if ($x['desde'] > $y['hasta'] || $y['desde'] > $x['hasta']) continue;
            if ($x['indice'] === $y['indice']) {
                $errores[] = '"' . $x['nombre'] . '": los periodos ' . $x['numero'] . ' y ' . $y['numero'] . ' se solapan.';
            } else {
                $errores[] = 'Los periodos de "' . $x['nombre'] . '" (' . $x['desde'] . ' a ' . $x['hasta'] . ') y "'
                    . $y['nombre'] . '" (' . $y['desde'] . ' a ' . $y['hasta'] . ') se solapan: una misma fecha tendría dos firmas.';
            }
        }
    }

    return [$limpias, array_values(array_unique($errores))];
}
