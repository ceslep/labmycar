<?php
/**
 * configuracion_bacteriologos.php
 * Configuración de bacteriólogos por fecha de reporte
 * 
 * Lee firmas.json y determina la firma activa según la fecha actual
 */

// === CONFIGURACIÓN ===
define('FIRMAS_JSON_URL', 'https://mycar.iedeoccidente.com/printphp/firmas.json');

/**
 * Obtiene las firmas desde el JSON del servidor
 * 
 * @return array|null Array de firmas o null si hay error
 */
function obtenerFirmas() {
    // Prioridad al archivo local (misma copia que administra Configuraci髇 -> Firmas):
    // evita descargar el JSON por HTTP en cada reporte y usa siempre lo reci閚 guardado.
    $local = __DIR__ . '/firmas.json';
    $json = null;
    // Ojo: no usar is_readable() aqui; en algunos servidores devuelve false aunque el
    // archivo se pueda leer, y entonces se usaba una copia vieja por HTTP.
    if (file_exists($local)) {
        $json = @file_get_contents($local);
    }
    if (!$json) {
        $json = @file_get_contents(FIRMAS_JSON_URL);
    }
    if (!$json) {
        return null;
    }
    $firmas = json_decode($json, true);
    return is_array($firmas) ? $firmas : null;
}

/** Dia YYYY-MM-DD de un valor del JSON; '' si falta o no es legible. */
function diaDeFirma($valor) {
    $t = substr(trim((string)$valor), 0, 10);
    return preg_match('/^\d{4}-\d{2}-\d{2}$/', $t) ? $t : '';
}

/**
 * Determina si una firma está activa en la fecha dada
 * 
 * @param array $periodos Array de periodos con 'desde' y 'hasta'
 * @param string $fecha Fecha a verificar (Y-m-d)
 * @return bool True si la firma está activa
 */
function firmaActivaEnFecha($periodos, $fecha) {
    if (empty($periodos)) {
        return true; // Sin períodos = siempre activo
    }
    
    // Comparar solo el dia: la fecha del reporte puede traer hora
    // ("2026-04-17 10:30:00") y antes eso impedia coincidir el ultimo dia del periodo.
    $dia = diaDeFirma($fecha);
    if ($dia === '') {
        return false;
    }
    
    foreach ($periodos as $periodo) {
        // Un extremo vacio o ilegible (p. ej. "...") queda abierto.
        $desde = diaDeFirma($periodo['desde'] ?? '');
        $hasta = diaDeFirma($periodo['hasta'] ?? '');
        
        if ($desde !== '' && $dia < $desde) {
            continue;
        }
        if ($hasta !== '' && $dia > $hasta) {
            continue;
        }
        return true;
    }
    return false;
}

/**
 * Obtiene la firma activa según la fecha del reporte
 * 
 * @param string $fecha_reporte Fecha del examen (Y-m-d)
 * @param string|null $bacteriologo_actual Valor actual de la BD (no se usa ya que se determina por fecha)
 * @return array Datos de la firma activa: ['nombre', 'cargo', 'imagen_firma', 'archivo']
 */
function obtenerFirmaActiva($fecha_reporte, $bacteriologo_actual = null) {
    $firmas = obtenerFirmas();
    
    if (!$firmas || empty($firmas)) {
        return [
            'nombre' => $bacteriologo_actual ?: 'Bacteriólogo',
            'cargo' => '',
            'imagen_firma' => '',
            'archivo' => ''
        ];
    }
    
    // Buscar firma activa según la fecha
    foreach ($firmas as $firma) {
        $periodos = isset($firma['periodos']) ? $firma['periodos'] : [];
        
        if (firmaActivaEnFecha($periodos, $fecha_reporte)) {
            return [
                'nombre' => $firma['nombre'] ?? '',
                'cargo' => $firma['cargo'] ?? '',
                'imagen_firma' => $firma['imagen_firma'] ?? '',
                'archivo' => $firma['archivo'] ?? ''
            ];
        }
    }
    
    // Ninguna firma cubre esa fecha: se usa el bacteriologo de la configuracion (BD)
    // con la firma que mantiene Configuracion (printphp/firma.png), igual que el
    // reporte del sistema. Antes se mezclaba el nombre de la BD con la imagen de firmas[0].
    return [
        'nombre' => $bacteriologo_actual ?: ($firmas[0]['nombre'] ?? 'Bacteriólogo'),
        'cargo' => '',
        'imagen_firma' => '',
        'archivo' => ''
    ];
}

/**
 * Obtiene la imagen de firma en base64 para usar en el PDF
 * 
 * @param string $fecha_reporte Fecha del examen (Y-m-d)
 * @param string|null $bacteriologo_actual Valor actual de la BD
 * @return string Imagen en base64 o URL de imagen por defecto
 */
function obtenerImagenFirma($fecha_reporte, $bacteriologo_actual = null) {
    $firma = obtenerFirmaActiva($fecha_reporte, $bacteriologo_actual);
    
    // Si tiene imagen base64, retornarla
    if (!empty($firma['imagen_firma'])) {
        return $firma['imagen_firma'];
    }
    
    // Archivo del propio directorio (firma.png lo mantiene Configuracion) como data URI:
    // el PDF no depende del dominio ni de una copia remota del laboratorio.
    if (!empty($firma['archivo'])) {
        $ruta = __DIR__ . '/' . basename($firma['archivo']);
        $bytes = file_exists($ruta) ? @file_get_contents($ruta) : false;
        if ($bytes) {
            return 'data:image/png;base64,' . base64_encode($bytes);
        }
    }
    
    // Por defecto, la firma de la configuracion o la legacy, desde el disco local.
    foreach (['firma.png', 'firma1.png'] as $nombre) {
        $ruta = __DIR__ . '/' . $nombre;
        $bytes = file_exists($ruta) ? @file_get_contents($ruta) : false;
        if ($bytes) {
            return 'data:image/png;base64,' . base64_encode($bytes);
        }
    }
    return 'https://mycar.iedeoccidente.com/printphp/firma1.png';
}

/**
 * Obtiene el nombre completo del bacteriólogo activo
 * 
 * @param string $fecha_reporte Fecha del examen (Y-m-d)
 * @param string|null $bacteriologo_actual Valor actual de la BD
 * @return string Nombre del bacteriólogo
 */
function obtenerBacteriologoPorFecha($fecha_reporte, $bacteriologo_actual = null) {
    $firma = obtenerFirmaActiva($fecha_reporte, $bacteriologo_actual);
    return $firma['nombre'];
}

/**
 * Compatibilidad con código anterior
 * Determina qué bacteriólogo mostrar según la fecha del reporte
 * 
 * @param string $fecha_reporte Fecha del examen (YYYY-MM-DD)
 * @param string $bacteriologo_actual Valor proveniente de la BD
 * @return string Nombre completo del bacteriólogo con T.P.
 */
function obtenerBacteriologoPorFechaLegacy($fecha_reporte, $bacteriologo_actual) {
    return obtenerBacteriologoPorFecha($fecha_reporte, $bacteriologo_actual);
}
?>