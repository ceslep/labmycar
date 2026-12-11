<?php
/**
 * Gráficas del hemograma para el PDF del servidor (dompdf).
 *
 * Lee la columna `json` de `hemogramaRayto` (respuesta cruda del equipo,
 * p. ej. Aquarius 3 / Rayto) y devuelve un bloque HTML con las curvas WBC, RBC
 * y PLT como imágenes SVG incrustadas (dompdf 2.x las renderiza sin GD).
 *
 * Estructura esperada (la del equipo):
 *   { "graphs": {
 *       "WBC": { "points": [...], "Channels": 256, "WMarker1": 22,
 *                "WMarker2": 92, "WMarker3": 122, "Scale(fl)": 400 },
 *       "RBC": { ... "RMarker1": 43, "Scale(fl)": 200 },
 *       "PLT": { ... "PMarker1": 11, "PMarker2": 171, "Scale(fl)": 50 }
 *   } }
 *
 * El eje X se calcula como canal * Scale(fl) / Channels; los marcadores se
 * dibujan como líneas punteadas. Si no hay datos o no hay curvas, devuelve ''.
 */

if (!function_exists('hemogramaGraficasHtml')) {

    /**
     * @param string|null $jsonCrudo Valor de la columna `json`.
     * @return string HTML listo para dompdf ('' si no hay curvas).
     */
    function hemogramaGraficasHtml($jsonCrudo)
    {
        if (!is_string($jsonCrudo) || trim($jsonCrudo) === '') {
            return '';
        }
        $datos = json_decode($jsonCrudo, true);
        if (is_string($datos)) {
            $datos = json_decode($datos, true);
        }
        if (!is_array($datos)) {
            return '';
        }
        $graphs = hemogramaBuscarGraphs($datos);
        if (!is_array($graphs)) {
            return '';
        }

        // Claves sin distinguir mayúsculas (WBC/RBC/PLT).
        $porClave = [];
        foreach ($graphs as $k => $g) {
            if (is_array($g)) {
                $porClave[strtoupper((string)$k)] = $g;
            }
        }

        $series = [];
        foreach (['WBC', 'RBC', 'PLT'] as $clave) {
            if (!isset($porClave[$clave])) {
                continue;
            }
            $g = $porClave[$clave];
            $crudos = $g['points'] ?? $g['Points'] ?? $g['datos'] ?? $g['data'] ?? null;
            if (!is_array($crudos) || count($crudos) < 8) {
                continue;
            }
            $puntos = [];
            foreach ($crudos as $v) {
                if (is_numeric($v)) {
                    $puntos[] = (float)$v;
                }
            }
            if (count($puntos) < 8) {
                continue;
            }

            $canales = 0.0;
            foreach (['Channels', 'channels', 'canales'] as $k) {
                if (isset($g[$k]) && (float)$g[$k] > 0) {
                    $canales = (float)$g[$k];
                    break;
                }
            }
            if ($canales <= 0) {
                $canales = count($puntos);
            }

            $escala = 0.0;
            foreach (['Scale(fl)', 'Scale', 'scale', 'escala'] as $k) {
                if (isset($g[$k]) && (float)$g[$k] > 0) {
                    $escala = (float)$g[$k];
                    break;
                }
            }
            $factor = $escala > 0 ? $escala / $canales : 1.0;

            $marcadores = [];
            foreach ($g as $k => $v) {
                if (preg_match('/Marker\d*$/i', (string)$k) && is_numeric($v)) {
                    $marcadores[] = (float)$v * $factor;
                }
            }

            $series[] = [
                'clave' => $clave,
                'titulo' => 'Histograma ' . $clave,
                'puntos' => $puntos,
                'escala' => $escala,
                'factor' => $factor,
                'marcadores' => $marcadores,
            ];
        }

        if (count($series) === 0) {
            return '';
        }

        $html = '<div style="margin:4px 0 10px;">';
        $html .= '<div style="font-size:8pt;font-weight:bold;color:#0a7cff;'
            . 'text-transform:uppercase;letter-spacing:0.5px;margin:6px 0 4px;">'
            . 'Histogramas del analizador</div>';
        $html .= '<table style="width:100%;border-collapse:separate;border-spacing:2mm 0;margin:0;"><tr>';

        $celdas = 0;
        foreach ($series as $s) {
            $svg = hemogramaGraficaSvg($s);
            if ($svg === '') {
                continue;
            }
            $src = 'data:image/svg+xml;base64,' . base64_encode($svg);
            $html .= '<td style="width:33%;vertical-align:top;border:1px solid #c3c7d2;padding:1mm;">'
                . '<div style="font-size:7pt;font-weight:bold;color:#3f4451;margin:0 0 1mm;">'
                . htmlspecialchars($s['titulo'], ENT_QUOTES, 'UTF-8')
                . ($s['escala'] > 0
                    ? ' <span style="font-weight:normal;color:#6b7080;">(fL)</span>'
                    : '')
                . '</div>'
                . '<img src="' . $src . '" style="width:54mm;height:21.6mm;" />'
                . '</td>';
            $celdas++;
        }

        $html .= '</tr></table>';
        if ($celdas === 0) {
            return '';
        }
        $html .= '<div style="font-size:6.5pt;color:#6b7080;margin:1mm 0 0;">'
            . 'Curvas de distribución del equipo; las líneas punteadas son los umbrales.'
            . '</div>';
        $html .= '</div>';
        return $html;
    }

    /**
     * Busca el objeto `graphs` aunque venga dentro de un envoltorio.
     */
    function hemogramaBuscarGraphs($valor, $profundidad = 0)
    {
        if (!is_array($valor) || $profundidad > 4) {
            return null;
        }
        if (isset($valor['graphs']) && is_array($valor['graphs'])) {
            return $valor['graphs'];
        }
        foreach ($valor as $hijo) {
            if (!is_array($hijo)) {
                continue;
            }
            $encontrado = hemogramaBuscarGraphs($hijo, $profundidad + 1);
            if (is_array($encontrado)) {
                return $encontrado;
            }
        }
        return null;
    }

    /**
     * Genera el SVG de una curva (misma geometría que el reporte de la SPA).
     */
    function hemogramaGraficaSvg(array $serie)
    {
        $puntos = $serie['puntos'];
        $n = count($puntos);
        if ($n < 3) {
            return '';
        }

        $W = 320;
        $H = 128;
        $izq = 5;
        $der = 5;
        $arriba = 9;
        $abajo = 16;
        $ancho = $W - $izq - $der;
        $alto = $H - $arriba - $abajo;
        $base = $arriba + $alto;

        $x0 = 0.0;
        $x1 = $serie['escala'] > 0 ? (float)$serie['escala'] : (float)max(1, $n - 1);
        $ymax = max($puntos);
        if ($ymax <= 0) {
            $ymax = 1.0;
        }
        $y1 = $ymax * 1.08;

        $px = function ($x) use ($x0, $x1, $izq, $ancho) {
            return $izq + (($x - $x0) / ($x1 - $x0)) * $ancho;
        };
        $py = function ($y) use ($y1, $arriba, $alto) {
            return $arriba + (1 - ($y / $y1)) * $alto;
        };
        $fmt = function ($v) {
            return number_format((float)$v, 1, '.', '');
        };

        $trazo = [];
        for ($i = 0; $i < $n; $i++) {
            $x = $px($i * $serie['factor']);
            $y = $py($puntos[$i]);
            $trazo[] = ($i === 0 ? 'M' : 'L') . $fmt($x) . ' ' . $fmt($y);
        }
        $trazo = implode(' ', $trazo);
        $area = $trazo
            . ' L' . $fmt($px(($n - 1) * $serie['factor'])) . ' ' . $fmt($base)
            . ' L' . $fmt($px(0)) . ' ' . $fmt($base) . ' Z';

        $colores = [
            'WBC' => ['#0a7cff', '#e8f1ff'],
            'RBC' => ['#dc2626', '#fdeaea'],
            'PLT' => ['#7c3aed', '#f1eafe'],
        ];
        $par = $colores[$serie['clave']] ?? $colores['WBC'];
        $linea = $par[0];
        $relleno = $par[1];

        $svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' . $W . '" height="' . $H
            . '" viewBox="0 0 ' . $W . ' ' . $H . '">';
        $svg .= '<rect x="0" y="0" width="' . $W . '" height="' . $H . '" fill="#ffffff" />';

        foreach ([0.25, 0.5, 0.75] as $f) {
            $y = $fmt($arriba + $alto * $f);
            $svg .= '<line x1="' . $izq . '" y1="' . $y . '" x2="' . ($W - $der)
                . '" y2="' . $y . '" stroke="#e2e5ec" stroke-width="1" />';
        }

        $svg .= '<path d="' . $area . '" fill="' . $relleno . '" stroke="none" />';

        foreach ($serie['marcadores'] as $m) {
            if ($m <= $x0 || $m >= $x1) {
                continue;
            }
            $mx = $fmt($px($m));
            // Líneas punteadas dibujadas como segmentos (php-svg-lib no
            // interpreta stroke-dasharray en todas las versiones de dompdf).
            for ($y = $arriba; $y < $base; $y += 6) {
                $y2 = min($base, $y + 2);
                $svg .= '<line x1="' . $mx . '" y1="' . $fmt($y) . '" x2="' . $mx
                    . '" y2="' . $fmt($y2) . '" stroke="#b9bfcc" stroke-width="0.8" />';
            }
        }

        $svg .= '<path d="' . $trazo . '" fill="none" stroke="' . $linea
            . '" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" />';
        $svg .= '<line x1="' . $izq . '" y1="' . $fmt($base) . '" x2="' . ($W - $der)
            . '" y2="' . $fmt($base) . '" stroke="#c3c7d2" stroke-width="1" />';

        // Etiquetas: máximo de Y, 0 y escala del eje X.
        $svg .= '<text x="' . ($izq + 2) . '" y="' . ($arriba + 7)
            . '" font-size="7.5" fill="#a2a7b3">' . (string)(int)round($ymax) . '</text>';
        $svg .= '<text x="' . $izq . '" y="' . ($H - 3)
            . '" font-size="7.5" fill="#8a90a0">0</text>';
        $etiqueta = $serie['escala'] > 0
            ? (string)(int)round($serie['escala']) . ' fL'
            : 'canal';
        $svg .= '<text x="' . ($W - $der) . '" y="' . ($H - 3)
            . '" text-anchor="end" font-size="7.5" fill="#8a90a0">'
            . $etiqueta . '</text>';
        $svg .= '</svg>';

        return $svg;
    }
}
