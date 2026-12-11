import { http } from '../core/http.svelte'

/**
 * Módulo de insumos: catálogo de materias primas, receta de consumo por examen
 * y cálculo del gasto estimado de los exámenes realizados.
 * La lógica de cálculo vive en el servidor (`libphp/insumosDatos.php`).
 */

// ---------------------------------------------------------------------------
// Catálogo y recetas
// ---------------------------------------------------------------------------

export interface Insumo {
	id: number
	nombre: string
	unidad: string
	costo: number
	activo: boolean
	notas: string
}

export interface RecetaItem {
	id: number
	insumo_id: number
	cantidad: number
	notas: string
}

export interface Receta {
	codexamen: string
	examen: string
	items: RecetaItem[]
}

export interface CatalogoInsumos {
	insumos: Insumo[]
	recetas: Receta[]
	excluidos: number
	error?: string
}

async function accion<T>(cuerpo: Record<string, unknown>): Promise<T | { error: string }> {
	try {
		return (await http<T>('insumos.php', { method: 'POST', body: cuerpo })) as T
	} catch (e) {
		return { error: mensajeError(e) }
	}
}

function mensajeError(e: unknown): string {
	const status = (e as { status?: number })?.status
	if (status === 403) return 'Sesión no válida o vencida: vuelva a ingresar con su usuario y clave.'
	if (status === 0) return 'No hay conexión con el servidor.'
	return `No se pudo completar la operación${status ? ` (HTTP ${status})` : ''}.`
}

/** Catálogo de insumos + recetas por examen. */
export async function getCatalogoInsumos(): Promise<CatalogoInsumos> {
	const r = await accion<{ msg?: boolean; insumos?: Insumo[]; recetas?: Receta[]; excluidos?: number; error?: string }>({
		accion: 'listar'
	})
	if (!('insumos' in r) || r.msg === false) {
		return { insumos: [], recetas: [], excluidos: 0, error: r.error ?? 'No se pudo leer el catálogo de insumos.' }
	}
	return { insumos: r.insumos ?? [], recetas: r.recetas ?? [], excluidos: r.excluidos ?? 0 }
}

/** Crea o actualiza un insumo. Devuelve el id o el error. */
export async function guardarInsumo(insumo: Partial<Insumo>): Promise<{ id?: number; error?: string }> {
	return accion<{ msg?: boolean; id?: number; error?: string }>({
		accion: 'guardar_insumo',
		id: insumo.id ?? 0,
		nombre: insumo.nombre ?? '',
		unidad: insumo.unidad ?? '',
		costo: insumo.costo ?? 0,
		activo: insumo.activo === false ? '0' : '1',
		notas: insumo.notas ?? ''
	})
}

export async function eliminarInsumo(id: number): Promise<boolean> {
	const r = await accion<{ msg?: boolean }>({ accion: 'eliminar_insumo', id })
	return 'msg' in r && r.msg === true
}

/** Reemplaza la receta completa de un examen. */
export async function guardarReceta(codexamen: string, items: Array<{ insumo_id: number; cantidad: number }>): Promise<boolean> {
	const r = await accion<{ msg?: boolean }>({ accion: 'guardar_receta', codexamen, insumos: items })
	return 'msg' in r && r.msg === true
}

export async function eliminarReceta(codexamen: string): Promise<boolean> {
	const r = await accion<{ msg?: boolean }>({ accion: 'eliminar_receta', codexamen })
	return 'msg' in r && r.msg === true
}

// ---------------------------------------------------------------------------
// Marcas «sin insumo gastado»
// ---------------------------------------------------------------------------

export interface RegistroExamen {
	identificacion: string
	fecha: string
	codexamen: string
}

/** Marca (o desmarca) un registro de examen como «sin insumo gastado». */
export async function marcarSinInsumo(reg: RegistroExamen, sinInsumo: boolean, motivo = ''): Promise<boolean> {
	const r = await accion<{ msg?: boolean }>({
		accion: 'marcar_examen',
		identificacion: reg.identificacion,
		fecha: reg.fecha,
		codexamen: reg.codexamen,
		sin_insumo: sinInsumo ? '1' : '0',
		motivo
	})
	return 'msg' in r && r.msg === true
}

/** Marca o desmarca varios registros a la vez (remisión de un lote completo). */
export async function marcarSinInsumoLote(
	registros: RegistroExamen[],
	sinInsumo: boolean,
	motivo = ''
): Promise<{ ok: boolean; actualizados: number }> {
	const r = await accion<{ msg?: boolean; actualizados?: number }>({
		accion: 'marcar_lote',
		registros,
		sin_insumo: sinInsumo ? '1' : '0',
		motivo
	})
	return { ok: 'msg' in r && r.msg === true, actualizados: ('actualizados' in r ? r.actualizados : 0) ?? 0 }
}

// ---------------------------------------------------------------------------
// Cálculo del gasto
// ---------------------------------------------------------------------------

export interface CriteriosInsumos {
	fechaInicio?: string
	fechaFin?: string
	entidades?: string[]
	sinEntidad?: boolean
	/** 'S' realizados (por defecto) · 'P' pendientes · 'T' todos. */
	estado?: 'S' | 'P' | 'T'
	buscar?: string
	codexamen?: string
	page?: number
	perPage?: number
}

export interface TotalesInsumos {
	examenes: number
	realizados: number
	con_receta: number
	sin_receta: number
	excluidos: number
	gasto: number
	insumos_distintos: number
	cobertura: number
	por_dia: number
}

export interface InsumoConsumido {
	insumo_id: number
	nombre: string
	unidad: string
	costo_unitario: number
	cantidad: number
	costo_total: number
	examenes: number
	pct: number
}

export interface ExamenConsumo {
	codexamen: string
	examen: string
	examenes: number
	lineas: number
	costo_total: number
	costo_promedio: number
}

export interface FilaSinReceta {
	codexamen: string
	examen: string
	examenes: number
}

export interface FilaDetalleInsumo {
	identificacion: string
	fecha: string
	codexamen: string
	realizado?: string
	entidad: string
	examen: string
	paciente: string
	excluido: boolean
	motivo: string
	lineas: number
	costo: number
}

export interface DatosInsumos {
	success?: boolean
	totales: TotalesInsumos
	por_insumo: InsumoConsumido[]
	por_examen: ExamenConsumo[]
	sin_receta: FilaSinReceta[]
	detalle: FilaDetalleInsumo[]
	faceta: Array<{ entidad: string; total: number }>
	entidades: string[]
	total: number
	page: number
	pages: number
	per_page: number
	error?: string
}

export const INSUMOS_VACIO: DatosInsumos = {
	totales: {
		examenes: 0,
		realizados: 0,
		con_receta: 0,
		sin_receta: 0,
		excluidos: 0,
		gasto: 0,
		insumos_distintos: 0,
		cobertura: 0,
		por_dia: 0
	},
	por_insumo: [],
	por_examen: [],
	sin_receta: [],
	detalle: [],
	faceta: [],
	entidades: [],
	total: 0,
	page: 1,
	pages: 1,
	per_page: 25
}

/** Calcula el consumo y el gasto estimado según los criterios. */
export async function insumosDatos(criterios: CriteriosInsumos): Promise<DatosInsumos> {
	try {
		const r = await http<DatosInsumos>('insumosDatos.php', {
			method: 'POST',
			body: {
				fecha_inicio: criterios.fechaInicio ?? '',
				fecha_fin: criterios.fechaFin ?? '',
				entidades: criterios.entidades ?? [],
				sin_entidad: criterios.sinEntidad ? '1' : '0',
				estado: criterios.estado ?? 'S',
				buscar: criterios.buscar ?? '',
				codexamen: criterios.codexamen ?? '',
				page: criterios.page ?? 1,
				per_page: criterios.perPage ?? 25
			}
		})
		if (!r || r.success !== true) {
			// El servidor puede responder {msg:false,error} ante un error interno.
			const error = (r as unknown as { error?: string })?.error ?? 'No se pudo calcular el consumo de insumos.'
			return { ...INSUMOS_VACIO, error }
		}
		return {
			...INSUMOS_VACIO,
			...r,
			por_insumo: r.por_insumo ?? [],
			por_examen: r.por_examen ?? [],
			sin_receta: r.sin_receta ?? [],
			detalle: r.detalle ?? [],
			faceta: r.faceta ?? [],
			entidades: r.entidades ?? []
		}
	} catch (e) {
		return { ...INSUMOS_VACIO, error: mensajeError(e) }
	}
}
