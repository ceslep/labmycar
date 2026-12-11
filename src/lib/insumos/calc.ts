/**
 * Cálculos y exportaciones del módulo de insumos.
 * Lógica pura (sin UI ni HTTP) para poder probarla con `npm test`.
 *
 * El consumo lo calcula el servidor (`libphp/insumosDatos.php`); aquí se
 * formatea, se resume y se exporta lo que ya viene agregado.
 */

import type {
	ExamenConsumo,
	FilaDetalleInsumo,
	FilaSinReceta,
	InsumoConsumido,
	TotalesInsumos
} from '../api/insumos'

/** Formato de moneda local (COP): "$ 1.234,56". */
export function formatearMoneda(n: number | null | undefined): string {
	const v = Number(n ?? 0)
	if (!Number.isFinite(v)) return '$ 0,00'
	return (
		'$ ' +
		v.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
	)
}

/** Cantidad sin ceros innecesarios: 7 → "7", 1.5 → "1,5". */
export function formatearCantidad(n: number | null | undefined): string {
	const v = Number(n ?? 0)
	if (!Number.isFinite(v)) return '0'
	return v.toLocaleString('es-CO', { maximumFractionDigits: 3 })
}

/** Porcentaje de la parte sobre el total, redondeado a 1 decimal. */
export function porcentaje(parte: number, total: number): number {
	if (!(total > 0)) return 0
	return Math.round((Number(parte ?? 0) * 1000) / total) / 10
}

/** Cobertura del catálogo: % de exámenes con receta definida. */
export function cobertura(t: Partial<TotalesInsumos> | null | undefined): number {
	const con = Number(t?.con_receta ?? 0)
	const sin = Number(t?.sin_receta ?? 0)
	const base = con + sin
	return base > 0 ? Math.round((con * 1000) / base) / 10 : 0
}

/** Gasto medio por examen con receta (los excluidos no cuentan). */
export function gastoPromedio(t: Partial<TotalesInsumos> | null | undefined): number {
	const gasto = Number(t?.gasto ?? 0)
	const con = Number(t?.con_receta ?? 0)
	return con > 0 ? Math.round((gasto / con) * 100) / 100 : 0
}

export interface ResumenGasto {
	total: number
	/** Insumo que más gasta (null si no hay datos). */
	principal: InsumoConsumido | null
	/** Cuántos insumos consumen el 80% del gasto. */
	insumos80: number
}

/** Resumen del gasto por insumo: total, insumo principal y concentración. */
export function resumenGasto(filas: InsumoConsumido[] | null | undefined): ResumenGasto {
	const lista = [...(filas ?? [])].sort((a, b) => (b.costo_total ?? 0) - (a.costo_total ?? 0))
	const total = lista.reduce((s, f) => s + (Number(f.costo_total) || 0), 0)
	let acumulado = 0
	let insumos80 = 0
	for (const f of lista) {
		if (total <= 0) break
		acumulado += Number(f.costo_total) || 0
		insumos80++
		if (acumulado >= total * 0.8) break
	}
	return { total: Math.round(total * 100) / 100, principal: lista[0] ?? null, insumos80 }
}

// ---------------------------------------------------------------------------
// CSV (punto y coma: Excel en español)
// ---------------------------------------------------------------------------

function celda(v: unknown): string {
	const s = String(v ?? '')
	return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function aCsv(cabeceras: string[], filas: Array<Array<unknown>>): string {
	const lineas = [cabeceras.join(';')]
	for (const f of filas) lineas.push(f.map(celda).join(';'))
	return lineas.join('\r\n')
}

/** CSV del consumo por insumo. */
export function csvPorInsumo(filas: InsumoConsumido[] | null | undefined): string {
	return aCsv(
		['Insumo', 'Unidad', 'Costo unitario', 'Cantidad', 'Costo total', '% del gasto', 'Examenes'],
		(filas ?? []).map((f) => [f.nombre, f.unidad, f.costo_unitario, f.cantidad, f.costo_total, f.pct, f.examenes])
	)
}

/** CSV del gasto por examen. */
export function csvPorExamen(filas: ExamenConsumo[] | null | undefined): string {
	return aCsv(
		['Codigo', 'Examen', 'Examenes', 'Insumos en receta', 'Costo total', 'Costo promedio'],
		(filas ?? []).map((f) => [f.codexamen, f.examen, f.examenes, f.lineas, f.costo_total, f.costo_promedio])
	)
}

/** CSV del detalle por registro de examen. */
export function csvDetalleInsumos(filas: FilaDetalleInsumo[] | null | undefined): string {
	return aCsv(
		['Fecha', 'Identificacion', 'Paciente', 'Examen', 'Codigo', 'Entidad', 'Estado', 'Insumos', 'Costo estimado', 'Sin insumo', 'Motivo'],
		(filas ?? []).map((f) => [
			f.fecha,
			f.identificacion,
			f.paciente,
			f.examen,
			f.codexamen,
			f.entidad || 'Sin entidad',
			f.realizado === 'S' ? 'Realizado' : 'Pendiente',
			f.lineas,
			f.costo,
			f.excluido ? 'Si' : 'No',
			f.motivo
		])
	)
}

/** CSV de los exámenes que aún no tienen receta definida. */
export function csvSinReceta(filas: FilaSinReceta[] | null | undefined): string {
	return aCsv(
		['Codigo', 'Examen', 'Examenes'],
		(filas ?? []).map((f) => [f.codexamen, f.examen, f.examenes])
	)
}

/** Nombre de archivo con el período, para las descargas. */
export function nombreArchivo(prefijo: string, desde: string, hasta: string): string {
	const rango = [desde || 'inicio', hasta || 'fin'].join('_')
	return `${prefijo}-${rango}.csv`
}
