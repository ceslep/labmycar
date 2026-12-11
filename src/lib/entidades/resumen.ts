/**
 * Resumen, CSV y textos del módulo Entidades.
 * Lógica pura (sin Svelte ni HTTP) para poder probarla con `npm test`.
 */

import type { DatosEntidades, FilaEntidad, ResumenEntidad, TotalesEntidad } from '../api/entidades'

/** Conteo de exámenes por entidad en el rango filtrado (faceta del filtro). */
export interface FacetaEntidad {
	entidad: string
	total: number
}

/** Chip del filtro de entidades: «ENTIDAD (n)», con '' = sin entidad. */
export interface ChipEntidad extends FacetaEntidad {
	etiqueta: string
	/** Está marcada en el filtro actual. */
	activo: boolean
}

/**
 * Chips del filtro a partir de la faceta (conteo por entidad según fechas,
 * estado y búsqueda): solo las que tienen exámenes (>0) y no son números.
 * Las entidades marcadas se mantienen visibles aunque su conteo sea 0 o su
 * nombre sea numérico, para poder desmarcarlas.
 */
export function chipsEntidades(faceta: FacetaEntidad[] | null | undefined, seleccion: string[] = []): ChipEntidad[] {
	const totales = new Map<string, number>()
	for (const f of faceta ?? []) {
		const k = String(f?.entidad ?? '').trim()
		totales.set(k, (totales.get(k) ?? 0) + (Number(f?.total) || 0))
	}
	const chips: ChipEntidad[] = []
	for (const [entidad, total] of totales) {
		const activo = seleccion.includes(entidad)
		if (total <= 0 && !activo) continue
		// Los nombres numéricos no se ofrecen como filtro (sí si están marcados).
		if (entidad !== '' && esEntidadNumerica(entidad) && !activo) continue
		chips.push({ entidad, etiqueta: etiquetaEntidad(entidad), total, activo })
	}
	// Marcadas que no aparecen en la faceta (p. ej. cambiaron las fechas).
	for (const s of seleccion) {
		if (!totales.has(s)) chips.push({ entidad: s, etiqueta: etiquetaEntidad(s), total: 0, activo: true })
	}
	return chips.sort((a, b) => b.total - a.total || a.etiqueta.localeCompare(b.etiqueta))
}

/** Suma de la faceta: exámenes del rango con los filtros aplicados (para «Todas»). */
export function totalFaceta(faceta: FacetaEntidad[] | null | undefined): number {
	return (faceta ?? []).reduce((s, f) => s + (Number(f?.total) || 0), 0)
}

/**
 * Faceta a usar por el filtro de chips: la del servidor y, si aún no llega
 * (backend sin actualizar), el resumen por entidad como respaldo para que el
 * filtro siga mostrando «ENTIDAD (n)» con las que tienen exámenes.
 */
export function facetaEfectiva(datos: {
	faceta?: FacetaEntidad[] | null
	resumen?: ResumenEntidad[] | null
}): FacetaEntidad[] {
	const faceta = (datos?.faceta ?? []).filter((f) => f && Number(f.total) > 0)
	if (faceta.length > 0) return faceta
	return (datos?.resumen ?? []).map((r) => ({ entidad: r.entidad, total: r.examenes ?? 0 }))
}

/** Etiqueta legible de una entidad ('' = sin asignar). */
export function etiquetaEntidad(nombre?: string | null): string {
	const t = String(nombre ?? '').trim()
	return t === '' ? 'Sin entidad' : t
}

/**
 * ¿El «nombre» de entidad es en realidad un número? (p. ej. "0", "001", "12").
 * En la base hay valores así usados como relleno; no son entidades reales, por
 * eso se excluyen de las sugerencias (desplegables, chips y autocompletado).
 * Un nombre con letras se conserva aunque lleve números ("EPS 1", "S.A.S 2026").
 */
export function esEntidadNumerica(nombre?: string | null): boolean {
	const t = String(nombre ?? '').trim()
	if (t === '') return false
	return /\d/.test(t) && !/[a-záéíóúüñ]/i.test(t)
}

/**
 * Nombres de entidad válidos para sugerir/filtrar: sin vacíos, sin duplicados y
 * sin los que son solo números. Conserva el orden recibido.
 */
export function entidadesSugeridas(nombres: string[] | null | undefined): string[] {
	const salida: string[] = []
	for (const n of nombres ?? []) {
		const t = String(n ?? '').trim()
		if (t === '' || esEntidadNumerica(t) || salida.includes(t)) continue
		salida.push(t)
	}
	return salida
}

/** Fila del informe: resumen por entidad ya con su etiqueta. */
export interface FilaInforme extends ResumenEntidad {
	etiqueta: string
}

/** Resumen por entidad con la etiqueta «Sin entidad» cuando corresponde. */
export function filasInforme(resumen: ResumenEntidad[] | null | undefined): FilaInforme[] {
	return (resumen ?? []).map((r) => ({ ...r, etiqueta: etiquetaEntidad(r.entidad) }))
}

/** Suma de los totales del informe (pacientes se cuenta aparte: puede repetirse). */
export function totalesInforme(
	filas: FilaInforme[]
): { examenes: number; realizados: number; pendientes: number } {
	return filas.reduce(
		(acc, f) => ({
			examenes: acc.examenes + (f.examenes ?? 0),
			realizados: acc.realizados + (f.realizados ?? 0),
			pendientes: acc.pendientes + (f.pendientes ?? 0)
		}),
		{ examenes: 0, realizados: 0, pendientes: 0 }
	)
}

/** Tasa de realización (%) de un conjunto de totales. */
export function tasaRealizacion(t: Partial<TotalesEntidad> | null | undefined): number {
	const total = Number(t?.examenes ?? 0)
	const realizados = Number(t?.realizados ?? 0)
	return total > 0 ? Math.round((realizados * 100) / total * 10) / 10 : 0
}

function fechaLarga(iso: string): string {
	if (!iso) return ''
	const [a, m, d] = iso.split('-')
	return d && m && a ? `${d}/${m}/${a}` : iso
}

/** Período del informe en texto: "01/01/2026 a 31/01/2026", "hasta 31/01/2026"… */
export function textoPeriodo(desde: string, hasta: string): string {
	if (desde && hasta) return `${fechaLarga(desde)} a ${fechaLarga(hasta)}`
	if (desde) return `desde ${fechaLarga(desde)}`
	if (hasta) return `hasta ${fechaLarga(hasta)}`
	return 'todo el historial'
}

// ---------------------------------------------------------------------------
// CSV (punto y coma: Excel en español)
// ---------------------------------------------------------------------------

function celdaCsv(v: unknown): string {
	const s = String(v ?? '')
	return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV del detalle de exámenes. */
export function csvDetalle(filas: FilaEntidad[] | null | undefined): string {
	const cab = ['Entidad', 'Identificacion', 'Paciente', 'Fecha', 'Codigo', 'Examen', 'Estado']
	const lineas = [cab.join(';')]
	for (const f of filas ?? []) {
		lineas.push(
			[
				etiquetaEntidad(f.entidad),
				f.identificacion ?? '',
				f.paciente ?? '',
				f.fecha ?? '',
				f.codexamen ?? '',
				f.examen ?? '',
				(f.realizado ?? '') === 'S' ? 'Realizado' : 'Pendiente'
			]
				.map(celdaCsv)
				.join(';')
		)
	}
	return lineas.join('\r\n')
}

/** CSV del resumen por entidad. */
export function csvResumen(filas: FilaInforme[] | null | undefined): string {
	const cab = ['Entidad', 'Examenes', 'Realizados', 'Pendientes', '% Realizacion', 'Pacientes', 'Visitas', 'Primera', 'Ultima']
	const lineas = [cab.join(';')]
	for (const f of filas ?? []) {
		lineas.push(
			[
				f.etiqueta,
				f.examenes,
				f.realizados,
				f.pendientes,
				f.tasa,
				f.pacientes,
				f.visitas,
				f.primera ?? '',
				f.ultima ?? ''
			]
				.map(celdaCsv)
				.join(';')
		)
	}
	return lineas.join('\r\n')
}

/** Mapa entidad→total de exámenes por tipo (para el desglose del informe). */
export function desglosePorTipo(
	tipos: DatosEntidades['tipos'] | null | undefined
): { entidades: string[]; tipos: string[]; valor: (entidad: string, tipo: string) => number } {
	const entidades: string[] = []
	const listaTipos: string[] = []
	const mapa = new Map<string, number>()
	for (const x of tipos ?? []) {
		const en = etiquetaEntidad(x.entidad)
		if (!entidades.includes(en)) entidades.push(en)
		if (!listaTipos.includes(x.tipo)) listaTipos.push(x.tipo)
		const k = `${en}||${x.tipo}`
		mapa.set(k, (mapa.get(k) ?? 0) + (x.total ?? 0))
	}
	return {
		entidades,
		tipos: listaTipos.sort((a, b) => a.localeCompare(b)),
		valor: (entidad, tipo) => mapa.get(`${entidad}||${tipo}`) ?? 0
	}
}
