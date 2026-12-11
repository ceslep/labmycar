import { http } from '../core/http.svelte'
import type { FirmaActiva } from '../reportes/firma'

/**
 * Firmas de bacteriólogos que salen impresas en los reportes de resultados.
 * Viven en `libphp/printphp/firmas.json`, que es la misma fuente que usan los
 * PDF del servidor (configuracion_bacteriologos.php) y los reportes del SPA.
 */

/** Lista de firmas configuradas (por periodo de trabajo). */
export async function getFirmasBacteriologos(): Promise<FirmaActiva[]> {
	try {
		const r = await http<unknown>('printphp/getFirmas.php')
		return Array.isArray(r) ? (r as FirmaActiva[]) : []
	} catch {
		return []
	}
}

export interface ResultadoFirmas {
	ok: boolean
	error?: string
}

/**
 * Reemplaza firmas.json por la lista indicada.
 * El servidor revalida los solapes de periodos y exige token de sesión.
 */
export async function guardarFirmasBacteriologos(firmas: FirmaActiva[]): Promise<ResultadoFirmas> {
	try {
		const r = await http<{ msg?: boolean; error?: string }>('printphp/guardarFirmas.php', {
			method: 'POST',
			body: { firmas }
		})
		if (r?.msg) return { ok: true }
		return { ok: false, error: r?.error || 'El servidor rechazó los cambios.' }
	} catch (e) {
		const status = (e as { status?: number })?.status
		if (status === 403) return { ok: false, error: 'Sesión no válida o vencida: vuelva a ingresar con su usuario y clave.' }
		if (status === 0) return { ok: false, error: 'No hay conexión con el servidor.' }
		return { ok: false, error: 'No se pudieron guardar las firmas en el servidor.' }
	}
}
