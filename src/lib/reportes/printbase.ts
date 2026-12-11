/**
 * Base de las URLs de `printphp/` (PDF del servidor).
 *
 * En esta instalación la API vive bajo `/libphp/`, pero los reportes del
 * servidor (con los histogramas) están en la raíz `/printphp/`. Por eso, si la
 * base termina en `/libphp/`, se quita ese segmento para apuntar a la raíz.
 * Si la instalación mantiene printphp dentro de la misma base, no se cambia.
 */
export function basePrintphp(base: string): string {
	const limpia = String(base ?? '').trim()
	if (!limpia) return '/'
	return limpia.replace(/\/libphp\/?$/i, '/')
}
