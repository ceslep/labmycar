/**
 * Gráficas del analizador de hemograma (columna `json` de `hemogramaRayto`).
 *
 * El equipo de análisis (Rayto RT-7600 y similares) entrega, además de los 20
 * parámetros, las curvas de distribución de leucocitos (WBC), eritrocitos (RBC)
 * y plaquetas (PLT). El backend guarda la respuesta cruda del equipo en la
 * columna `json`, pero su forma exacta puede variar según la versión del
 * middleware: arreglo de números, pares x/y, objetos anidados, un JSON dentro de
 * otro JSON, valores separados por comas, etc.
 *
 * Este módulo NO exige una estructura fija: recorre el JSON, detecta las series
 * numéricas que parecen histogramas y las convierte en SVG imprimible (misma
 * vista previa y PDF). Si el campo está vacío o no contiene curvas, devuelve ''
 * y el reporte sigue saliendo como siempre.
 */

export interface PuntoSerie {
	x: number
	y: number
}

export interface SerieEquipo {
	clave: string
	titulo: string
	unidad: string
	color: string
	puntos: PuntoSerie[]
	/** Umbrales/marcadores que reporta el equipo, en la unidad del eje X. */
	marcadores?: number[]
	/** Fin del eje X cuando el equipo informa la escala (p. ej. `Scale(fl)`). */
	xMax?: number
}

interface Candidata {
	etiqueta: string
	puntos: PuntoSerie[]
	unidad: string
}

/** Colores de las tres curvas clásicas; el resto usa la paleta de respaldo. */
const COLORES: Record<string, string> = {
	WBC: '#0a7cff',
	RBC: '#dc2626',
	PLT: '#7c3aed'
}

const PALETA = ['#0a7cff', '#dc2626', '#7c3aed', '#059669', '#d97706', '#0891b2']

const TITULOS: Record<string, string> = {
	WBC: 'Histograma WBC',
	RBC: 'Histograma RBC',
	PLT: 'Histograma PLT'
}

/** Mínimo de puntos para aceptar una serie. */
const MIN_CANONICA = 6
const MIN_HISTOGRAMA = 8
const MIN_GENERICA = 24

/** Claves que suelen contener la data de una serie dentro de un objeto. */
const CLAVES_DATOS = [
	'values',
	'valores',
	'data',
	'datos',
	'hist',
	'histograma',
	'histogram',
	'curva',
	'curve',
	'puntos',
	'points',
	'serie',
	'series',
	'frecuencias',
	'frequencies',
	'conteos',
	'counts',
	'canales',
	'channels',
	'bins'
]

/** Claves de metadatos: no son series y no debe recorrerse su contenido. */
const CLAVES_METADATO = new Set([
	'NOMBRE',
	'NAME',
	'TITULO',
	'TITLE',
	'PARAMETRO',
	'PARAMETER',
	'CLAVE',
	'KEY',
	'UNIDAD',
	'UNIT',
	'UNITS',
	'ID',
	'IND',
	'FECHA',
	'HORA',
	'FECHAHORA',
	'MUESTRA',
	'SAMPLE',
	'PACIENTE',
	'PATIENT',
	'EQUIPO',
	'EQUIPMENT',
	'MODELO',
	'MODEL',
	'SERIAL',
	'VERSION',
	'TIPO',
	'TYPE',
	'INFORMACION',
	'INFO',
	'OBSERVACIONES',
	'OBSERVACION',
	'COMENTARIO',
	'COMENTARIOS'
])

const RE_DATOS = /^(DATOS|DATA|VALORES|VALUES|HIST|HISTOGRAMA|HISTOGRAM|CURVA|CURVE|PUNTOS|POINTS|SERIE|SERIES|FRECUENCIAS|FREQUENCIES|CONTEOS|COUNTS|CANALES|CHANNELS|BINS)$/

/** Normaliza una clave o etiqueta: mayúsculas y solo letras/números. */
function normalizar(valor: unknown): string {
	return String(valor ?? '')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toUpperCase()
		.replace(/[^A-Z0-9]/g, '')
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
	return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
}

function texto(valor: unknown): string {
	return typeof valor === 'string' ? valor.trim() : typeof valor === 'number' ? String(valor) : ''
}

/** Número desde number o string ("6,2" también se acepta). */
function numero(valor: unknown): number | null {
	if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null
	if (typeof valor !== 'string') return null
	const limpio = valor.trim().replace(',', '.')
	if (!limpio) return null
	const n = Number(limpio)
	return Number.isFinite(n) ? n : null
}

/** Devuelve la serie canónica (WBC/RBC/PLT) que sugiere una etiqueta. */
function claveCanonica(etiqueta: string): 'WBC' | 'RBC' | 'PLT' | null {
	const n = normalizar(etiqueta)
	if (!n) return null
	if (n.includes('WBC') || n.includes('LEUCO') || n.includes('LEUK') || n.includes('WHITEBLOOD') || n.includes('GLOBULOSBLANCOS')) {
		return 'WBC'
	}
	if (n.includes('RBC') || n.includes('ERITRO') || n.includes('REDBLOOD') || n.includes('HEMATIES') || n.includes('GLOBULOSROJOS')) {
		return 'RBC'
	}
	if (n.includes('PLT') || n.includes('PLAQUE') || n.includes('PLATELET') || n.includes('TROMBOCITO')) {
		return 'PLT'
	}
	return null
}

function pareceHistograma(etiqueta: string): boolean {
	return /HIST|CURVA|CANAL|CHANNEL|DISTRIB|GRAFIC|CHART|FRECUENC|FREQUENC|CONTE|COUNT|BIN/.test(normalizar(etiqueta))
}

function admiteSerie(etiqueta: string, puntos: number): boolean {
	if (puntos < 3) return false
	if (claveCanonica(etiqueta)) return puntos >= MIN_CANONICA
	if (pareceHistograma(etiqueta)) return puntos >= MIN_HISTOGRAMA
	return puntos >= MIN_GENERICA
}

/**
 * Última parte útil de la ruta. Si la data cuelga de una clave genérica
 * (`datos`, `hist`, `values`...), se conserva el nombre del contenedor
 * (p. ej. `WBC.datos` → `WBC`).
 */
function etiquetaDeRuta(ruta: string[]): string {
	const limpia = ruta.filter((p) => p !== '' && !/^\d+$/.test(p))
	if (limpia.length === 0) return ''
	const ultima = limpia[limpia.length - 1]
	if (RE_DATOS.test(normalizar(ultima)) && limpia.length >= 2) return limpia[limpia.length - 2]
	return ultima
}

/** JSON crudo (posiblemente doblemente codificado) → valor de JavaScript. */
function parsearJson(crudo: unknown): unknown {
	if (typeof crudo !== 'string') return crudo
	let txt = crudo.replace(/^\uFEFF/, '').trim()
	if (!txt) return null
	for (let intento = 0; intento < 3; intento++) {
		if (!/^[[{"']/.test(txt)) break
		try {
			const dato: unknown = JSON.parse(txt)
			if (typeof dato === 'string') {
				txt = dato.replace(/^\uFEFF/, '').trim()
				continue
			}
			return dato
		} catch {
			return null
		}
	}
	return null
}

/** "1,2,3,..." (o con espacios/puntos y coma) → puntos con x = índice. */
function puntosDeTexto(txt: string): PuntoSerie[] | null {
	const limpio = txt.trim()
	if (limpio.length < 15) return null
	if (!/^[\d\s,;|.\-+eE]+$/.test(limpio)) return null
	const partes = limpio.split(/[\s,;|]+/).filter(Boolean)
	const valores = partes.map(numero)
	if (!valores.every((v): v is number => v !== null)) return null
	if (valores.length < 3) return null
	return valores.map((y, i) => ({ x: i, y }))
}

/**
 * Convierte un arreglo en puntos. Soporta:
 *  - [1, 2, 3, ...]                      (y; x = índice)
 *  - [{x, y}, ...]                      (pares)
 *  - [[x, y], ...]                      (pares)
 *  - [{valor}, ...]                     (y; x = índice)
 */
function puntosDeLista(lista: unknown[]): PuntoSerie[] | null {
	if (lista.length < 3) return null

	const simples = lista.map(numero)
	if (simples.every((v): v is number => v !== null)) {
		return simples.map((y, i) => ({ x: i, y }))
	}

	const pares: Array<PuntoSerie | null> = lista.map((item) => {
		if (Array.isArray(item) && item.length >= 2 && item.length <= 3) {
			const x = numero(item[0])
			const y = numero(item[1])
			return x !== null && y !== null ? { x, y } : null
		}
		if (esObjeto(item)) {
			const x = numero(item['x'] ?? item['X'] ?? item['canal'] ?? item['channel'] ?? item['bin'])
			const y = numero(
				item['y'] ??
					item['Y'] ??
					item['valor'] ??
					item['value'] ??
					item['frecuencia'] ??
					item['frequencia'] ??
					item['conteo'] ??
					item['count']
			)
			if (x !== null && y !== null) return { x, y }
			if (y !== null) return { x: -1, y }
		}
		return null
	})

	if (pares.every((p): p is PuntoSerie => p !== null)) {
		const todosConX = pares.every((p) => p.x >= 0)
		return todosConX ? pares : pares.map((p, i) => ({ x: i, y: p.y }))
	}
	return null
}

/** Arreglo de números o de strings numéricos, si aplica. */
function arreglo(valor: unknown): unknown[] | null {
	return Array.isArray(valor) ? valor : null
}

/**
 * Series contenidas directamente en un objeto:
 *  - {x: [...], y: [...]}
 *  - {values|valores|datos|data|hist|histograma|...: [...]}
 *  - {"0": 1, "1": 2, ...}
 */
function puntosDeObjeto(obj: Record<string, unknown>): PuntoSerie[] | null {
	const x = arreglo(obj['x'] ?? obj['X'] ?? obj['canales'] ?? obj['channels'] ?? obj['bins'])
	const y = arreglo(
		obj['y'] ??
			obj['Y'] ??
			obj['valores'] ??
			obj['values'] ??
			obj['frecuencias'] ??
			obj['frequencies'] ??
			obj['conteos'] ??
			obj['counts']
	)
	if (x && y) {
		const n = Math.min(x.length, y.length)
		const puntos: PuntoSerie[] = []
		for (let i = 0; i < n; i++) {
			const xi = numero(x[i])
			const yi = numero(y[i])
			if (xi !== null && yi !== null) puntos.push({ x: xi, y: yi })
		}
		if (puntos.length >= 3) return puntos
	}

	for (const clave of CLAVES_DATOS) {
		const v = obj[clave]
		const arr = arreglo(v)
		if (arr) {
			const puntos = puntosDeLista(arr) ?? (typeof v === 'string' ? puntosDeTexto(v) : null)
			if (puntos) return puntos
		} else if (typeof v === 'string') {
			const puntos = puntosDeTexto(v)
			if (puntos) return puntos
		}
	}

	// Objeto con canales como claves: {"0": 3, "1": 8, ...}
	const claves = Object.keys(obj)
	if (claves.length >= 8 && claves.every((k) => /^-?\d+([.,]\d+)?$/.test(k))) {
		const ordenadas = claves
			.map((k) => ({ x: Number(k.replace(',', '.')), valor: obj[k] }))
			.sort((a, b) => a.x - b.x)
		const valores = ordenadas.map((o) => numero(o.valor))
		if (valores.every((v): v is number => v !== null)) {
			return ordenadas.map((o, i) => ({ x: o.x, y: valores[i] }))
		}
	}

	return null
}

/**
 * Extrae las curvas de la estructura propia del equipo:
 *
 * ```json
 * { "graphs": {
 *     "WBC": { "name": "WBC", "points": [ ... ], "Channels": 256,
 *              "WMarker1": 22, "WMarker2": 92, "WMarker3": 122, "Scale(fl)": 400 },
 *     ... } }
 * ```
 *
 * `Scale(fl)` es el ancho del eje en fL y `Channels` el número de canales, de
 * modo que cada punto queda en `i * Scale / Channels` fL. Los marcadores se
 * convierten con el mismo factor y se dibujan como líneas verticales.
 */
function graficasDeEstructura(dato: unknown): SerieEquipo[] {
	const graphs = buscarGraphs(dato)
	if (!graphs) return []

	const salida: SerieEquipo[] = []
	const vistos = new Set<string>()

	for (const [clave, valor] of Object.entries(graphs)) {
		if (!esObjeto(valor)) continue
		const crudos = valor['points'] ?? valor['datos'] ?? valor['data']
		if (!Array.isArray(crudos)) continue
		const puntos = puntosDeLista(crudos)
		if (!puntos) continue

		const nombre = texto(valor['name'] ?? valor['nombre']) || clave
		const canon = claveCanonica(nombre) ?? claveCanonica(clave)
		if (canon && vistos.has(canon)) continue
		if (canon) vistos.add(canon)

		const canales = numero(valor['Channels'] ?? valor['channels'] ?? valor['canales']) ?? puntos.length
		const escala = numero(valor['Scale(fl)'] ?? valor['Scale'] ?? valor['scale'] ?? valor['escala'])
		const factor = escala !== null && canales > 0 ? escala / canales : 1

		const marcadores = Object.entries(valor)
			.filter(([k]) => /MARKER\d*$/.test(normalizar(k)))
			.map(([, v]) => numero(v))
			.filter((v): v is number => v !== null)
			.map((v) => v * factor)

		salida.push({
			clave: canon ?? `S${salida.length + 1}`,
			titulo: canon ? TITULOS[canon] : `Histograma ${nombre}`,
			unidad: escala !== null && escala > 0 ? 'fL' : '',
			color: canon ? COLORES[canon] : PALETA[salida.length % PALETA.length],
			puntos: puntos.map((p) => ({ x: p.x * factor, y: p.y })),
			marcadores,
			xMax: escala !== null && escala > 0 ? escala : undefined
		})
	}

	const orden = (s: SerieEquipo) => (s.clave === 'WBC' ? 0 : s.clave === 'RBC' ? 1 : s.clave === 'PLT' ? 2 : 3)
	return salida.sort((a, b) => orden(a) - orden(b)).slice(0, 4)
}

/** Busca el objeto `graphs` aunque venga dentro de un envoltorio (`{data:{...}}`). */
function buscarGraphs(valor: unknown, profundidad = 0): Record<string, unknown> | null {
	if (!esObjeto(valor) || profundidad > 4) return null
	const directo = valor['graphs']
	if (esObjeto(directo)) return directo
	for (const [clave, hijo] of Object.entries(valor)) {
		if (clave === 'graphs' || esMetadato(clave) || !esObjeto(hijo)) continue
		const encontrado = buscarGraphs(hijo, profundidad + 1)
		if (encontrado) return encontrado
	}
	return null
}

/** Recorre el JSON y acumula las series que parecen curvas del equipo. */
function recolectar(
	valor: unknown,
	ruta: string[],
	salida: Candidata[],
	unidad: string,
	profundidad: number
): void {
	if (profundidad > 7 || salida.length >= 24) return

	if (typeof valor === 'string') {
		const puntos = puntosDeTexto(valor)
		const etiqueta = etiquetaDeRuta(ruta)
		if (puntos && admiteSerie(etiqueta, puntos.length)) {
			salida.push({ etiqueta, puntos, unidad })
		}
		return
	}

	if (Array.isArray(valor)) {
		const etiqueta = etiquetaDeRuta(ruta)
		const puntos = puntosDeLista(valor)
		if (puntos && admiteSerie(etiqueta, puntos.length)) {
			salida.push({ etiqueta, puntos, unidad })
			return
		}

		// [{nombre: "WBC", datos: [...]}, ...]
		let conNombre = 0
		for (const item of valor) {
			if (!esObjeto(item)) continue
			const nombre = texto(
				item['nombre'] ?? item['name'] ?? item['titulo'] ?? item['title'] ?? item['parametro'] ?? item['parameter'] ?? item['clave'] ?? item['key']
			)
			const contenedor =
				item['datos'] ?? item['data'] ?? item['valores'] ?? item['values'] ?? item['hist'] ?? item['histograma'] ?? item['histogram'] ?? item['puntos'] ?? item['points']
			if (contenedor === undefined) continue
			const pts = Array.isArray(contenedor) ? puntosDeLista(contenedor) : typeof contenedor === 'string' ? puntosDeTexto(contenedor) : null
			if (!pts || !admiteSerie(nombre || etiqueta, pts.length)) continue
			salida.push({
				etiqueta: nombre || etiqueta,
				puntos: pts,
				unidad: texto(item['unidad'] ?? item['unit'] ?? item['units']) || unidad
			})
			conNombre++
		}
		if (conNombre > 0) return

		// [[...], [...], [...]] (tres histogramas sin nombre)
		if (valor.length > 0 && valor.every((item) => Array.isArray(item))) {
			for (const item of valor) recolectar(item, [...ruta, ''], salida, unidad, profundidad + 1)
			return
		}

		// Objetos con data anidada.
		if (valor.length > 0 && valor.every(esObjeto)) {
			valor.forEach((item, i) => recolectar(item, [...ruta, String(i)], salida, unidad, profundidad + 1))
		}
		return
	}

	if (esObjeto(valor)) {
		const nombre = texto(
			valor['nombre'] ?? valor['name'] ?? valor['titulo'] ?? valor['title'] ?? valor['parametro'] ?? valor['parameter'] ?? valor['clave'] ?? valor['key']
		)
		const unidadObjeto = texto(valor['unidad'] ?? valor['unit'] ?? valor['units']) || unidad
		const puntos = puntosDeObjeto(valor)
		if (puntos && admiteSerie(etiquetaDeRuta(ruta), puntos.length)) {
			salida.push({ etiqueta: nombre || etiquetaDeRuta(ruta), puntos, unidad: unidadObjeto })
			return
		}

		for (const [clave, hijo] of Object.entries(valor)) {
			if (esMetadato(clave)) continue
			if (typeof hijo === 'string' && !puntosDeTexto(hijo)) continue
			recolectar(hijo, [...ruta, clave], salida, unidadObjeto, profundidad + 1)
		}
	}
}

function esMetadato(clave: string): boolean {
	const n = normalizar(clave)
	return n === '' || CLAVES_METADATO.has(n)
}

function esAnonima(etiqueta: string): boolean {
	return !etiqueta || /^\d+$/.test(etiqueta)
}

function tituloGenerico(etiqueta: string, indice: number): string {
	let titulo = etiqueta
		.replace(/[_-]+/g, ' ')
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/\b(hist|histograma|histogram|datos|data|valores|values|curva|curve|serie|series|canales|channels|bins)\b/gi, '')
		.replace(/\s+/g, ' ')
		.trim()
	if (!titulo) titulo = `Serie ${indice + 1}`
	return titulo.slice(0, 34)
}

/**
 * Extrae las series graficables del campo `json`.
 * Devuelve como máximo 4 series (WBC, RBC, PLT y, si aplica, una adicional).
 */
export function extraerSeriesEquipo(crudo: unknown): SerieEquipo[] {
	const dato = parsearJson(crudo)
	if (dato === null || dato === undefined) {
		const puntos = typeof crudo === 'string' ? puntosDeTexto(crudo) : null
		return puntos && puntos.length >= MIN_GENERICA ? [crearSerie({ etiqueta: '', puntos, unidad: '' }, 0)] : []
	}

	const candidatas: Candidata[] = []
	// Primero se intenta la estructura documentada del equipo (graphs + Scale(fl));
	// si no está, se cae al detector genérico de arreglos.
	const estructuradas = graficasDeEstructura(dato)
	if (estructuradas.length > 0) return estructuradas

	recolectar(dato, [], candidatas, '', 0)

	const canonicas = new Map<'WBC' | 'RBC' | 'PLT', Candidata>()
	const otras: Candidata[] = []
	for (const c of candidatas) {
		const clave = claveCanonica(c.etiqueta)
		if (!clave) {
			otras.push(c)
			continue
		}
		const previa = canonicas.get(clave)
		if (!previa || c.puntos.length > previa.puntos.length) canonicas.set(clave, c)
	}

	const elegidas: Candidata[] = []
	for (const clave of ['WBC', 'RBC', 'PLT'] as const) {
		const c = canonicas.get(clave)
		if (c) elegidas.push(c)
	}

	// Tres arreglos sin etiqueta (o con la misma etiqueta genérica): por convención
	// del equipo son WBC, RBC y PLT en ese orden.
	const etiquetasOtras = new Set(otras.map((o) => normalizar(o.etiqueta)))
	if (elegidas.length === 0 && otras.length === 3 && (otras.every((o) => esAnonima(o.etiqueta)) || etiquetasOtras.size === 1)) {
		otras.forEach((o, i) => {
			o.etiqueta = (['WBC', 'RBC', 'PLT'] as const)[i]
			elegidas.push(o)
		})
	} else {
		// Con las tres curvas clásicas presentes no se agregan series sueltas que
		// no parezcan histogramas (evita graficar listas de parámetros).
		for (const o of otras) {
			if (elegidas.length >= 4) break
			if (pareceHistograma(o.etiqueta) || elegidas.length === 0) elegidas.push(o)
		}
		if (elegidas.length === 0) elegidas.push(...otras.slice(0, 4))
	}

	return elegidas.slice(0, 4).map((c, i) => crearSerie(c, i))
}

function crearSerie(c: Candidata, indice: number): SerieEquipo {
	const clave = claveCanonica(c.etiqueta) ?? `S${indice + 1}`
	const titulo = TITULOS[clave] ?? tituloGenerico(c.etiqueta, indice)
	return {
		clave,
		titulo,
		unidad: c.unidad,
		color: COLORES[clave] ?? PALETA[indice % PALETA.length],
		puntos: [...c.puntos].sort((a, b) => a.x - b.x)
	}
}

function escapar(valor: unknown): string {
	return String(valor ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
}

function formatoNumero(valor: number): string {
	if (!Number.isFinite(valor)) return ''
	if (Number.isInteger(valor)) return String(valor)
	return valor.toFixed(1)
}

/** SVG de una serie: área + curva, con rejilla y extremos del eje X. */
function svgSerie(s: SerieEquipo): string {
	const W = 320
	const H = 128
	const izq = 5
	const der = 5
	const arriba = 9
	const abajo = 16
	const ancho = W - izq - der
	const alto = H - arriba - abajo

	const xs = s.puntos.map((p) => p.x)
	const ys = s.puntos.map((p) => p.y)
	let x0 = Math.min(...xs)
	let x1 = s.xMax ?? Math.max(...xs)
	if (!Number.isFinite(x0) || !Number.isFinite(x1) || x1 <= x0) {
		x0 = 0
		x1 = Math.max(1, s.puntos.length - 1)
	}
	let y0 = Math.min(0, ...ys)
	let y1 = Math.max(...ys)
	if (!Number.isFinite(y1) || y1 <= y0) y1 = y0 + 1

	const px = (x: number) => izq + ((x - x0) / (x1 - x0)) * ancho
	const py = (y: number) => arriba + (1 - (y - y0) / (y1 - y0)) * alto
	const base = arriba + alto

	// Marcadores del equipo (umbrales de las poblaciones): líneas verticales.
	const marcas = (s.marcadores ?? [])
		.filter((x) => x > x0 && x < x1)
		.map((x) => {
			const xp = px(x).toFixed(1)
			return `<line x1="${xp}" y1="${arriba}" x2="${xp}" y2="${base.toFixed(1)}" stroke="#b9bfcc" stroke-width="0.8" stroke-dasharray="2 2" />`
		})
		.join('')

	const trazo = s.puntos.map((p, i) => `${i ? 'L' : 'M'}${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`).join(' ')
	const primero = s.puntos[0]
	const ultimo = s.puntos[s.puntos.length - 1]
	const area = `${trazo} L${px(ultimo.x).toFixed(1)} ${base.toFixed(1)} L${px(primero.x).toFixed(1)} ${base.toFixed(1)} Z`

	const rejilla = [0.25, 0.5, 0.75]
		.map((f) => {
			const y = (arriba + alto * f).toFixed(1)
			return `<line x1="${izq}" y1="${y}" x2="${W - der}" y2="${y}" stroke="#e2e5ec" stroke-width="1" />`
		})
		.join('')

	// Si el eje X es simplemente el índice del canal no se rotula (no aporta).
	const esCanal = s.xMax === undefined && s.puntos.every((p, i) => p.x === i)
	const sufijoUnidad = s.unidad ? ` ${s.unidad}` : ''
	const etiquetasX = esCanal
		? `<text x="${W / 2}" y="${H - 3}" text-anchor="middle" font-size="7" fill="#a2a7b3">Canal</text>`
		: `<text x="${izq}" y="${H - 3}" font-size="7.5" fill="#8a90a0">${formatoNumero(x0)}</text>` +
			`<text x="${W - der}" y="${H - 3}" text-anchor="end" font-size="7.5" fill="#8a90a0">${formatoNumero(x1)}${sufijoUnidad}</text>`

	return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapar(s.titulo)}" font-family="Segoe UI, Arial, sans-serif">
		${rejilla}
		<line x1="${izq}" y1="${base.toFixed(1)}" x2="${W - der}" y2="${base.toFixed(1)}" stroke="#c3c7d2" stroke-width="1" />
		<path d="${area}" fill="${s.color}" fill-opacity="0.14" stroke="none" />
		${marcas}
		<path d="${trazo}" fill="none" stroke="${s.color}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" />
		${etiquetasX}
		<text x="${izq + 2}" y="${arriba + 7}" font-size="7.5" fill="#a2a7b3">${formatoNumero(y1)}</text>
	</svg>`
}

function tarjetaHtml(s: SerieEquipo): string {
	return `<div class="grafica">
		<p class="g-titulo"><span class="g-punto" style="background:${s.color}"></span>${escapar(s.titulo)}${
			s.unidad ? ` <span class="g-unidad">(${escapar(s.unidad)})</span>` : ''
		}</p>
		${svgSerie(s)}
	</div>`
}

/**
 * Bloque HTML con las gráficas del equipo. Devuelve '' cuando el JSON no
 * contiene curvas reconocibles, de modo que el reporte no cambia.
 */
export function graficasEquipoHtml(crudo: unknown, titulo = 'Histogramas del analizador'): string {
	const series = extraerSeriesEquipo(crudo)
	if (series.length === 0) return ''

	const columnas = series.length === 1 ? 1 : series.length === 2 || series.length === 4 ? 2 : 3
	const conMarcadores = series.some((s) => (s.marcadores?.length ?? 0) > 0)
	const nota =
		(series.length > 1
			? 'Curvas de distribución reportadas por el equipo de análisis.'
			: 'Serie reportada por el equipo de análisis.') +
		(conMarcadores ? ' Las líneas punteadas son los umbrales del equipo.' : '')

	return `<div class="graficas-equipo">
		<h3>${escapar(titulo)}</h3>
		<div class="graficas-grid" style="grid-template-columns:repeat(${columnas},1fr)">${series.map(tarjetaHtml).join('')}</div>
		<p class="graficas-nota">${nota}</p>
	</div>`
}

/**
 * Busca en la fila del detalle el valor de la columna `json` (sin distinguir
 * mayúsculas) y admite alias habituales (`datos_json`, `json_equipo`...).
 */
export function datosEquipoDeFila(fila: Record<string, unknown> | null | undefined): unknown {
	if (!fila) return null
	const claves = Object.keys(fila)
	for (const clave of claves) {
		if (normalizar(clave) === 'JSON') return fila[clave]
	}
	for (const clave of claves) {
		const n = normalizar(clave)
		if ((n.includes('JSON') || n.includes('HISTOGRAMA') || n.includes('EQUIPO')) && fila[clave] != null && fila[clave] !== '') {
			return fila[clave]
		}
	}
	return null
}
