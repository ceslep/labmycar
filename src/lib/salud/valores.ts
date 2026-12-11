/**
 * Utilidades puras de valores de laboratorio (sin dependencias, sin UI).
 * Viven aquí para que `analisis.ts` y `enfermedades.ts` las compartan sin
 * dependerse entre sí. `analisis.ts` las reexporta para no romper imports.
 */

/** Gravedad de un hallazgo: 'ok' < 'info' < 'atencion' < 'alerta'. */
export type NivelHallazgo = 'ok' | 'info' | 'atencion' | 'alerta'

/** Extrae el primer número de una cadena (acepta coma decimal y símbolos). */
export function num(v: unknown): number | null {
	if (v === null || v === undefined) return null
	const s = String(v)
		.trim()
		.replace(/[^0-9.,-]/g, '')
		.replace(',', '.')
	if (!s) return null
	const n = Number(s)
	return Number.isFinite(n) ? n : null
}

/**
 * ¿La cadena expresa presencia/positivo? ("Positivo", "++", "Reactivo",
 * "Presente", "SI") o semicuantitativa ("Abundantes", "Escasos", "Moderados"),
 * que en microbiología significa que el hallazgo está presente.
 */
export function esPositivo(v: unknown): boolean {
	if (v === null || v === undefined) return false
	const s = String(v).trim().toLowerCase()
	if (!s) return false
	if (/(^|[^a-z])(no|neg|ausente|no se observa|sin)\b/.test(s)) return false
	return /positiv|\+\+|reactiv|presente|anormal|^si$|^\+\b|trazas|abundante|escas|moderad|numeros|frecuente|aislad|leve/.test(
		s
	)
}

/** Minúsculas y sin acentos, para comparar nombres de exámenes y textos. */
export function normalizar(texto: unknown): string {
	return String(texto ?? '')
		.trim()
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
}

/** ¿El texto parece un resultado negativo explícito? */
export function esNegativo(v: unknown): boolean {
	if (v === null || v === undefined) return false
	const s = String(v).trim().toLowerCase()
	return /negativ|no reactiv|ausente|no se observa|^no$|^sin\b/.test(s)
}

/** Clasifica un número dentro de [min,max]. */
export function enRango(n: number | null, min: number, max: number): 'bajo' | 'ok' | 'alto' {
	if (n === null) return 'ok'
	if (n < min) return 'bajo'
	if (n > max) return 'alto'
	return 'ok'
}

/** Detecta género femenino a partir de la columna genero ("F", "Femenino", "Mujer"). */
export function esMujer(genero?: string | null): boolean {
	const g = (genero ?? '').trim().toLowerCase()
	return g.startsWith('f') || g.includes('femenin') || g.includes('mujer')
}

/** Primer valor no vacío de una fila entre varias claves candidatas. */
export function val(fila: Record<string, unknown> | null | undefined, claves: string[]): unknown {
	if (!fila) return null
	for (const c of claves) {
		const v = fila[c]
		if (v !== null && v !== undefined && String(v).trim() !== '') return v
	}
	return null
}

/**
 * Parsea un texto de referencia ("10 - 40", "hasta 25", "menor de 1.0",
 * "mayor de 5", "> 200") a límites numéricos. Null si no es numérico
 * (p. ej. "NO REACTIVO").
 */
export function referenciaNumerica(ref: string | null | undefined): { min?: number; max?: number } | null {
	const s = String(ref ?? '').trim()
	if (!s) return null
	const rango = s.match(/(-?\d+[.,]?\d*)\s*(?:[-–—]|\ba\b|hasta)\s*(-?\d+[.,]?\d*)/i)
	if (rango) {
		const a = Number(rango[1].replace(',', '.'))
		const b = Number(rango[2].replace(',', '.'))
		return { min: Math.min(a, b), max: Math.max(a, b) }
	}
	const tope = s.match(/(?:hasta|menor(?: de)?|inferior a|<)\s*(-?\d+[.,]?\d*)/i)
	if (tope) return { max: Number(tope[1].replace(',', '.')) }
	const piso = s.match(/(?:mayor(?: de)?|superior a|>)\s*(-?\d+[.,]?\d*)/i)
	if (piso) return { min: Number(piso[1].replace(',', '.')) }
	return null
}

/** Evalúa un valor contra su texto de referencia: 'bajo' | 'ok' | 'alto' | null (no evaluable). */
export function evaluarReferencia(valor: unknown, ref: string | null | undefined): 'bajo' | 'ok' | 'alto' | null {
	const n = num(valor)
	const lim = referenciaNumerica(ref)
	if (n === null || !lim) return null
	if (lim.min !== undefined && n < lim.min) return 'bajo'
	if (lim.max !== undefined && n > lim.max) return 'alto'
	return 'ok'
}
