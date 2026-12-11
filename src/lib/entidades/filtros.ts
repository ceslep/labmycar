/**
 * Presets de rango de fechas para el módulo Entidades (y otros filtros).
 * Lógica pura para poder probarla con `npm test`.
 */

// Extensión `.ts` explícita: `node --test` ejecuta el TS nativo y la exige.
import { hoyISO, sumarDiasISO } from '../utils/format.ts'

export type PresetRango = 'hoy' | 'ayer' | '7d' | '30d' | 'mes' | 'mes-anterior' | 'ano' | 'todo' | ''

export interface OpcionRango {
	clave: PresetRango
	etiqueta: string
}

export const PRESETS: OpcionRango[] = [
	{ clave: 'hoy', etiqueta: 'Hoy' },
	{ clave: 'ayer', etiqueta: 'Ayer' },
	{ clave: '7d', etiqueta: 'Últimos 7 días' },
	{ clave: '30d', etiqueta: 'Últimos 30 días' },
	{ clave: 'mes', etiqueta: 'Mes actual' },
	{ clave: 'mes-anterior', etiqueta: 'Mes anterior' },
	{ clave: 'ano', etiqueta: 'Año actual' },
	{ clave: 'todo', etiqueta: 'Todo el historial' }
]

function primerDiaMes(iso: string): string {
	return iso.slice(0, 8) + '01'
}

function ultimoDiaMes(iso: string): string {
	const [a, m] = iso.split('-').map(Number)
	const ultimo = new Date(Date.UTC(a, m, 0)) // día 0 del mes siguiente
	return ultimo.toISOString().slice(0, 10)
}

/** Rango [desde, hasta] de un preset tomando `hoy` (YYYY-MM-DD) como referencia. */
export function rangoPreset(preset: PresetRango, hoy: string = hoyISO()): { desde: string; hasta: string } {
	switch (preset) {
		case 'hoy':
			return { desde: hoy, hasta: hoy }
		case 'ayer': {
			const ayer = sumarDiasISO(hoy, -1)
			return { desde: ayer, hasta: ayer }
		}
		case '7d':
			return { desde: sumarDiasISO(hoy, -6), hasta: hoy }
		case '30d':
			return { desde: sumarDiasISO(hoy, -29), hasta: hoy }
		case 'mes':
			return { desde: primerDiaMes(hoy), hasta: ultimoDiaMes(hoy) }
		case 'mes-anterior': {
			const primeroDelMes = primerDiaMes(hoy)
			const ultimoMesAnterior = sumarDiasISO(primeroDelMes, -1)
			return { desde: primerDiaMes(ultimoMesAnterior), hasta: ultimoDiaMes(ultimoMesAnterior) }
		}
		case 'ano':
			return { desde: hoy.slice(0, 4) + '-01-01', hasta: hoy.slice(0, 4) + '-12-31' }
		default:
			return { desde: '', hasta: '' }
	}
}

/** Etiqueta del preset aplicado (o texto del rango libre). */
export function etiquetaRango(desde: string, hasta: string, hoy: string = hoyISO()): string {
	for (const p of PRESETS) {
		const r = rangoPreset(p.clave, hoy)
		if (r.desde === desde && r.hasta === hasta) return p.etiqueta
	}
	if (!desde && !hasta) return 'Todo el historial'
	if (desde && hasta) return `${desde} a ${hasta}`
	return desde ? `desde ${desde}` : `hasta ${hasta}`
}

/** Descarga un texto como archivo (CSV, etc.). */
export function descargarTexto(nombre: string, contenido: string, tipo = 'text/csv;charset=utf-8'): void {
	if (typeof document === 'undefined') return
	// BOM para que Excel reconozca UTF-8 (acentos y ñ).
	const blob = new Blob(['\ufeff' + contenido], { type: tipo })
	const url = URL.createObjectURL(blob)
	const a = document.createElement('a')
	a.href = url
	a.download = nombre
	document.body.appendChild(a)
	a.click()
	document.body.removeChild(a)
	URL.revokeObjectURL(url)
}
