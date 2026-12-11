/**
 * Firma del bacteriólogo por fecha, con la misma regla que usa el servidor
 * (libphp/printphp/configuracion_bacteriologos.php con su firmas.json):
 * una firma sin periodos siempre está activa; con periodos, está activa cuando
 * desde <= fecha del reporte <= hasta. Es la fuente que usan los PDF del
 * servidor (prt.php / printphp) y con la que el reporte interno debe coincidir.
 *
 * Este módulo además concentra las reglas de autoría del tab "Firmas" de
 * Configuración: los periodos de trabajo no pueden solaparse (si dos firmas
 * cubren la misma fecha el reporte sería ambiguo) y solo puede existir una
 * firma sin periodos, y únicamente si es la única.
 */

export interface PeriodoFirma {
	/** YYYY-MM-DD. Vacío = sin límite inferior. */
	desde?: string | null
	/** YYYY-MM-DD. Vacío = en curso (sin límite superior). */
	hasta?: string | null
}

export interface FirmaActiva {
	nombre: string
	cargo?: string
	/** Imagen de firma (p. ej. data:image/png;base64,…). */
	imagen_firma?: string
	/** Archivo alternativo alojado en printphp/ (si no hay imagen_firma). */
	archivo?: string
	periodos?: PeriodoFirma[]
}

/** Límites centinela para periodos abiertos (comparación lexicográfica ISO). */
export const FECHA_MIN = '0000-01-01'
export const FECHA_MAX = '9999-12-31'

/** Parte de fecha YYYY-MM-DD de un texto de fecha; '' si no es válida. */
export function diaIso(fecha?: string | null): string {
	const t = String(fecha ?? '').trim().slice(0, 10)
	return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : ''
}

/** Una firma sin periodos queda activa en cualquier fecha. */
export function firmaSiempreActiva(firma: FirmaActiva | null | undefined): boolean {
	return (firma?.periodos ?? []).length === 0
}

/**
 * True si el día (YYYY-MM-DD, o con hora) cae dentro del periodo.
 * Mismo criterio que el servidor (firmaActivaEnFecha): un extremo vacío **o
 * ilegible** (p. ej. "..." en el JSON) queda abierto, y una fecha invertida no
 * cubre nada. Antes aquí se comparaba el texto crudo y el sistema imprimía una
 * firma distinta a la del PDF del servidor.
 */
export function diaEnPeriodo(p: PeriodoFirma | null | undefined, dia: string): boolean {
	const d = diaIso(dia)
	if (!d) return false
	const desde = diaIso(p?.desde)
	const hasta = diaIso(p?.hasta)
	return (desde === '' || d >= desde) && (hasta === '' || d <= hasta)
}

/**
 * Devuelve la firma activa para la fecha del reporte, o null si no hay firma
 * que cubra la fecha (el llamador usa entonces la config de la BD).
 */
export function firmaActivaParaFecha(firmas: FirmaActiva[] | null | undefined, fecha?: string | null): FirmaActiva | null {
	if (!firmas || firmas.length === 0) return null
	const dia = diaIso(fecha)
	if (!dia) return null
	for (const f of firmas) {
		const periodos = f.periodos ?? []
		if (periodos.length === 0) return f
		if (periodos.some((p) => diaEnPeriodo(p, dia))) return f
	}
	return null
}

// ---------------------------------------------------------------------------
// Validación de periodos (autoría en el tab Firmas)
// ---------------------------------------------------------------------------

/** Rango efectivo (abierto por los extremos vacíos) de un periodo. */
export function rangoPeriodo(p: PeriodoFirma | null | undefined): { desde: string; hasta: string } {
	const desde = diaIso(p?.desde) || FECHA_MIN
	const hasta = diaIso(p?.hasta) || FECHA_MAX
	return { desde: desde <= hasta ? desde : hasta, hasta: desde <= hasta ? hasta : desde }
}

/** True si dos periodos comparten al menos un día (límites inclusive). */
export function periodosSolapados(a: PeriodoFirma, b: PeriodoFirma): boolean {
	const x = rangoPeriodo(a)
	const y = rangoPeriodo(b)
	return x.desde <= y.hasta && y.desde <= x.hasta
}

/** True si el periodo tiene fechas ilegibles (p. ej. "..." ) o invertidas. */
export function periodoInvalido(p: PeriodoFirma | null | undefined): boolean {
	const d = String(p?.desde ?? '').trim()
	const h = String(p?.hasta ?? '').trim()
	const dv = diaIso(d)
	const hv = diaIso(h)
	if (d !== '' && !dv) return true
	if (h !== '' && !hv) return true
	return Boolean(dv && hv && dv > hv)
}

/** Texto legible de un periodo: "2026-01-21 → 2026-04-17" / "desde 2026-05-01". */
export function textoPeriodo(p: PeriodoFirma | null | undefined): string {
	const crudoDesde = String(p?.desde ?? '').trim()
	const crudoHasta = String(p?.hasta ?? '').trim()
	const desde = diaIso(crudoDesde)
	const hasta = diaIso(crudoHasta)
	const malas = [crudoDesde && !desde ? crudoDesde : '', crudoHasta && !hasta ? crudoHasta : ''].filter(Boolean)

	let base: string
	if (desde && hasta) base = `${desde} → ${hasta}`
	else if (desde) base = `desde ${desde}`
	else if (hasta) base = `hasta ${hasta}`
	else if (!crudoDesde && !crudoHasta) base = 'sin fechas'
	else base = 'sin fechas válidas'

	return malas.length ? `${base} (fecha inválida: ${malas.join(', ')})` : base
}

function nombreFirma(f: FirmaActiva, i: number): string {
	return String(f?.nombre ?? '').trim() || `Firma ${i + 1}`
}

/**
 * Problemas que impiden guardar la lista de firmas (mensajes listos para UI).
 * Vacío = la lista es inequívoca: cada fecha tiene a lo sumo una firma.
 */
export function validarFirmas(firmas: FirmaActiva[]): string[] {
	const problemas: string[] = []
	if (!Array.isArray(firmas) || firmas.length === 0) return problemas

	firmas.forEach((f, i) => {
		if (!String(f?.nombre ?? '').trim()) problemas.push(`La firma ${i + 1} no tiene nombre de bacteriólogo.`)
		;(f?.periodos ?? []).forEach((p, j) => {
			const desde = String(p?.desde ?? '').trim()
			const hasta = String(p?.hasta ?? '').trim()
			if (desde && !diaIso(desde)) problemas.push(`"${nombreFirma(f, i)}": la fecha inicial del periodo ${j + 1} no es válida.`)
			if (hasta && !diaIso(hasta)) problemas.push(`"${nombreFirma(f, i)}": la fecha final del periodo ${j + 1} no es válida.`)
			if (diaIso(desde) && diaIso(hasta) && diaIso(desde) > diaIso(hasta)) {
				problemas.push(`"${nombreFirma(f, i)}": el periodo ${textoPeriodo(p)} termina antes de empezar.`)
			}
		})
	})

	// Una firma sin periodos está activa siempre: solo puede ser la única.
	const sinPeriodos = firmas.filter(firmaSiempreActiva)
	if (sinPeriodos.length > 0 && firmas.length > 1) {
		const nombres = sinPeriodos.map((f) => `"${nombreFirma(f, firmas.indexOf(f))}"`).join(', ')
		problemas.push(
			`${nombres} no tiene periodos de trabajo: quedaría activa en todas las fechas y el reporte sería ambiguo. Asígnele fechas o deje una sola firma.`
		)
	}

	// Solapes: entre firmas distintas y dentro de la misma firma.
	const planos: Array<{ firma: FirmaActiva; indice: number; periodo: PeriodoFirma; numero: number }> = []
	firmas.forEach((f, i) => {
		;(f?.periodos ?? []).forEach((p, j) => planos.push({ firma: f, indice: i, periodo: p, numero: j + 1 }))
	})
	for (let a = 0; a < planos.length; a++) {
		for (let b = a + 1; b < planos.length; b++) {
			const x = planos[a]
			const y = planos[b]
			if (!periodosSolapados(x.periodo, y.periodo)) continue
			if (x.indice === y.indice) {
				problemas.push(
					`"${nombreFirma(x.firma, x.indice)}": los periodos ${x.numero} y ${y.numero} se solapan (${textoPeriodo(x.periodo)} / ${textoPeriodo(y.periodo)}).`
				)
			} else {
				problemas.push(
					`Los periodos de "${nombreFirma(x.firma, x.indice)}" (${textoPeriodo(x.periodo)}) y "${nombreFirma(y.firma, y.indice)}" (${textoPeriodo(y.periodo)}) se solapan: una misma fecha tendría dos firmas.`
				)
			}
		}
	}

	return problemas
}

/** Suma (o resta, con días negativos) días a una fecha YYYY-MM-DD. */
function sumarDias(fecha: string, dias: number): string {
	const [a, m, d] = fecha.split('-').map(Number)
	const t = Date.UTC(a, (m ?? 1) - 1, d ?? 1) + dias * 86400000
	return new Date(t).toISOString().slice(0, 10)
}

/**
 * Fechas sin ninguna firma asignada, entre la primera y la última fecha
 * cubiertas. Informativo: en esos días el reporte cae en la firma por defecto.
 */
export function huecosCobertura(firmas: FirmaActiva[] | null | undefined): Array<{ desde: string; hasta: string }> {
	if (!firmas || firmas.length === 0) return []
	if (firmas.some(firmaSiempreActiva)) return []
	const rangos = firmas
		.flatMap((f) => f.periodos ?? [])
		.map((p) => rangoPeriodo(p))
		.sort((a, b) => a.desde.localeCompare(b.desde))
	if (rangos.length === 0) return []
	const unidos: Array<{ desde: string; hasta: string }> = [{ ...rangos[0] }]
	for (const r of rangos.slice(1)) {
		const ultimo = unidos[unidos.length - 1]
		if (r.desde <= sumarDias(ultimo.hasta, 1)) {
			if (r.hasta > ultimo.hasta) ultimo.hasta = r.hasta
		} else {
			unidos.push({ ...r })
		}
	}
	const huecos: Array<{ desde: string; hasta: string }> = []
	for (let i = 1; i < unidos.length; i++) {
		huecos.push({ desde: sumarDias(unidos[i - 1].hasta, 1), hasta: sumarDias(unidos[i].desde, -1) })
	}
	return huecos
}
