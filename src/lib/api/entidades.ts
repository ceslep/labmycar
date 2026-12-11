import { http } from '../core/http.svelte'

export { etiquetaEntidad } from '../entidades/resumen'

/**
 * Módulo de entidades: los datos de entidad viven en `examenes.entidad`, es
 * decir **por registro de examen** (identificación + fecha + código). Desde
 * aquí se consulta con filtros y se reasigna la entidad de un registro.
 */

export interface CriteriosEntidades {
	fechaInicio?: string
	fechaFin?: string
	/** Nombres exactos de entidad a incluir (vacío = todas). */
	entidades?: string[]
	/** Solo exámenes sin entidad asignada. */
	sinEntidad?: boolean
	/** '' = todos · 'S' = realizados · 'P' = pendientes. */
	estado?: '' | 'S' | 'P'
	buscar?: string
	/** Incluir el desglose por tipo de examen (para el informe). */
	incluirTipos?: boolean
	page?: number
	perPage?: number
}

export interface TotalesEntidad {
	examenes: number
	realizados: number
	pendientes: number
	pacientes: number
	visitas: number
	tasa: number
}

export interface ResumenEntidad extends TotalesEntidad {
	/** '' = sin entidad asignada. */
	entidad: string
	primera?: string | null
	ultima?: string | null
}

export interface TipoEntidad {
	entidad: string
	tabla?: string
	tipo: string
	examen?: string
	total: number
}

export interface FilaEntidad {
	identificacion?: string
	paciente?: string
	genero?: string
	edad?: string | number
	fecha?: string
	codexamen?: string
	realizado?: string
	entidad?: string
	examen?: string
	tabla?: string
	tipo?: string
}

export interface DatosEntidades {
	success?: boolean
	entidades: string[]
	/** Conteo de exámenes por entidad según fechas/estado/búsqueda (sin el filtro de entidad). */
	faceta: Array<{ entidad: string; total: number }>
	totales: TotalesEntidad
	resumen: ResumenEntidad[]
	tipos: TipoEntidad[]
	filas: FilaEntidad[]
	total: number
	page: number
	pages: number
	per_page: number
	/** Mensaje cuando la consulta no se pudo completar (red o sesión). */
	error?: string
}

export const ENTIDADES_VACIO: DatosEntidades = {
	entidades: [],
	faceta: [],
	totales: { examenes: 0, realizados: 0, pendientes: 0, pacientes: 0, visitas: 0, tasa: 0 },
	resumen: [],
	tipos: [],
	filas: [],
	total: 0,
	page: 1,
	pages: 1,
	per_page: 25
}

/** Etiqueta legible de una entidad ('' = sin asignar). Reexportada de entidades/resumen. */

/** Consulta los datos del módulo con los criterios indicados. */
export async function entidadesDatos(criterios: CriteriosEntidades): Promise<DatosEntidades> {
	try {
		const r = await http<DatosEntidades>('entidadesDatos.php', {
			method: 'POST',
			body: {
				fecha_inicio: criterios.fechaInicio ?? '',
				fecha_fin: criterios.fechaFin ?? '',
				entidades: criterios.entidades ?? [],
				sin_entidad: criterios.sinEntidad ? '1' : '0',
				estado: criterios.estado ?? '',
				buscar: criterios.buscar ?? '',
				incluir_tipos: criterios.incluirTipos ? '1' : '0',
				page: criterios.page ?? 1,
				per_page: criterios.perPage ?? 25
			}
		})
		return { ...ENTIDADES_VACIO, ...(r ?? {}), entidades: r?.entidades ?? [], faceta: r?.faceta ?? [] }
	} catch (e) {
		// Se devuelve el motivo para que la página avise en vez de mostrar "sin datos".
		const status = (e as { status?: number })?.status
		if (status === 403) {
			return { ...ENTIDADES_VACIO, error: 'Sesión no válida o vencida: vuelva a ingresar con su usuario y clave.' }
		}
		if (status === 0) {
			return { ...ENTIDADES_VACIO, error: 'No hay conexión con el servidor. Verifique su conexión e intente de nuevo.' }
		}
		return {
			...ENTIDADES_VACIO,
			error: `No se pudieron consultar los exámenes por entidad${status ? ` (HTTP ${status})` : ''}.`
		}
	}
}
