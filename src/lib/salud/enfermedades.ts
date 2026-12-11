/**
 * Posibles enfermedades / hallazgos compatibles a partir del patrón de
 * resultados de un paciente.
 *
 * IMPORTANTE: es una **orientación automática**, nunca un diagnóstico. Cada
 * sospecha indica con qué se sustenta y qué examen la confirmaría o descartaría;
 * la UI muestra el aviso y el profesional decide.
 *
 * Lógica pura (sin UI/Svelte) para poder probarla con `npm test`.
 */

// Nota: extensión `.ts` explícita (requisito de `node --test` con TS nativo).
import { esMujer, esPositivo, evaluarReferencia, normalizar, num, val, type NivelHallazgo } from './valores.ts'

/** Grado de compatibilidad del patrón con la enfermedad (no es probabilidad clínica). */
export type Certeza = 'alta' | 'media' | 'baja'

export interface PosibleEnfermedad {
	id: string
	/** p. ej. "Anemia microcítica hipocrómica (sugiere ferropenia)". */
	nombre: string
	certeza: Certeza
	nivel: NivelHallazgo
	/** Hallazgos concretos del paciente que la sustentan. */
	sustento: string[]
	/** Exámenes sugeridos para confirmar o descartar. */
	confirmar?: string
	/** Nombres de los exámenes de los que sale la sospecha. */
	examenes: string[]
}

interface Resultado {
	tipo: string
	examen?: string
	fecha?: string
	constante?: string
	fila?: Record<string, unknown> | null
}

// ---------------------------------------------------------------------------
// Contexto: valores del paciente disponibles para las reglas
// ---------------------------------------------------------------------------

interface Ctx {
	mujer: boolean
	/** Fila (más reciente) por tipo de examen. */
	filas: Record<string, Record<string, unknown> | null | undefined>
	/** Nombre del examen por tipo. */
	nombres: Record<string, string>
	/** Nombres de todos los exámenes en minúsculas (para reconocer la prueba). */
	nombresTexto: string[]
	/** Número por claves candidatas, buscando en la fila de ese tipo. */
	n: (tipo: string, claves: string[]) => number | null
	/** ¿Positivo/presente? en la fila de ese tipo. */
	pos: (tipo: string, claves: string[]) => boolean
	/** ¿Hay resultado de ese tipo? */
	hay: (tipo: string) => boolean
	/** Nombre del examen que coincide con el patrón. */
	examenDe: (re: RegExp) => string | undefined
	/** Valoración (tipo 1/2) del examen cuyo nombre coincide con el patrón. */
	valoracion: (re: RegExp) => { valor: string; constante: string; examen: string } | null
}

function construirCtx(items: Resultado[], genero?: string | null): Ctx {
	const filas: Ctx['filas'] = {}
	const nombres: Ctx['nombres'] = {}
	const nombresTexto: string[] = []
	const valoraciones: Array<{ valor: string; constante: string; examen: string; clave: string }> = []

	for (const it of items) {
		if (!it?.tipo) continue
		// Los items llegan con el resultado más reciente de cada tipo.
		if (!(it.tipo in filas)) {
			filas[it.tipo] = it.fila ?? {}
			nombres[it.tipo] = it.examen ?? `Examen tipo ${it.tipo}`
		}
		// Para reconocer la prueba se compara sin acentos ni mayúsculas
		// ("Proteína C reactiva" → "proteina c reactiva").
		const nom = normalizar(it.examen ?? `Examen tipo ${it.tipo}`)
		nombresTexto.push(nom)
		if (it.tipo === '1' || it.tipo === '2') {
			valoraciones.push({
				valor: String(val(it.fila, ['valoracion']) ?? '').trim(),
				constante: String(it.constante ?? '').trim(),
				examen: it.examen ?? `Examen tipo ${it.tipo}`,
				clave: nom
			})
		}
	}

	const deTipo = (tipo: string) => filas[tipo]

	return {
		mujer: esMujer(genero),
		filas,
		nombres,
		nombresTexto,
		n: (tipo, claves) => num(val(deTipo(tipo), claves)),
		pos: (tipo, claves) => esPositivo(val(deTipo(tipo), claves)),
		hay: (tipo) => tipo in filas,
		examenDe: (re) => {
			for (const tipo of Object.keys(nombres)) {
				if (re.test(tipo) || re.test(normalizar(nombres[tipo]))) return nombres[tipo]
			}
			return undefined
		},
		valoracion: (re) => {
			const v = valoraciones.find((x) => re.test(x.clave) || re.test(normalizar(x.examen)))
			return v ? { valor: v.valor, constante: v.constante, examen: v.examen } : null
		}
	}
}

/**
 * ¿El resultado de una prueba concreta está alterado?
 * - Cualitativo: positivo/reactivo (o negativo cuando la referencia espera positivo).
 * - Numérico: fuera del rango de la constante de referencia.
 */
function alterado(valor: string, constante: string): boolean {
	const r = evaluarReferencia(valor, constante)
	if (r) return r !== 'ok'
	if (/no reactiv|negativ/i.test(constante)) return esPositivo(valor)
	return esPositivo(valor)
}

// ---------------------------------------------------------------------------
// Reglas por patrón de resultados
// ---------------------------------------------------------------------------

interface Regla {
	id: string
	nombre: string
	certeza: Certeza
	nivel: NivelHallazgo
	confirmar?: string
	aplica: (c: Ctx) => boolean
	/** Tipos de examen de los que sale la sospecha (para saber qué la originó). */
	tipos: string[]
	sustento: (c: Ctx) => string[]
}

const f = (n: number | null, unidad = '') => (n === null ? '' : `${n}${unidad ? ' ' + unidad : ''}`)

/** Parásitos del coprológico: clave de la fila → nombre para el reporte. */
const PARASITOS: Array<[string, string]> = [
	['endamoeba_histolitica_quistes', 'Endamoeba histolítica (quistes)'],
	['endamoeba_histolitica_trofozoitos', 'Endamoeba histolítica (trofozoítos)'],
	['giarda_lamblia_quistes', 'Giardia lamblia'],
	['ascaris', 'Ascaris lumbricoides'],
	['tricocefalos', 'Trichocéfalos'],
	['uncinaria', 'Uncinarias'],
	['tenia_saginata', 'Tenia saginata'],
	['tenia_solium', 'Tenia solium'],
	['himenolepsis', 'Himenolepsis nana'],
	['strongiloides_larva', 'Strongyloides (larvas)'],
	['oxiuros_huevos', 'Oxiuros (huevos)'],
	['Blastocystis_hominis_quistes', 'Blastocystis hominis'],
	['Blastocystis_hominis_trofozoitos', 'Blastocystis hominis (trofozoítos)']
]

export const REGLAS: Regla[] = [
	// ---------------------------------------------------------------- hemograma
	{
		id: 'anemia_ferropenica',
		nombre: 'Anemia microcítica hipocrómica (sugiere ferropenia / déficit de hierro)',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['5'],
		confirmar: 'Ferritina, hierro sérico, transferrina, recuento de reticulocitos y sangre oculta en heces.',
		aplica: (c) => {
			const lo = c.mujer ? 12 : 13.5
			const hgb = c.n('5', ['HGB', 'hemoglobina'])
			const mcv = c.n('5', ['MCV'])
			const mch = c.n('5', ['MCH'])
			return hgb !== null && hgb < lo && ((mcv !== null && mcv < 80) || (mch !== null && mch < 27))
		},
		sustento: (c) => [
			`Hemoglobina baja: ${f(c.n('5', ['HGB', 'hemoglobina']), 'g/dL')}`,
			c.n('5', ['MCV']) !== null ? `MCV (volumen corpuscular) bajo: ${f(c.n('5', ['MCV']), 'fL')}` : '',
			c.n('5', ['MCH']) !== null ? `HCM bajo: ${f(c.n('5', ['MCH']), 'pg')}` : ''
		].filter(Boolean)
	},
	{
		id: 'anemia_macrocitica',
		nombre: 'Anemia macrocítica (sugiere déficit de vitamina B12 o ácido fólico)',
		certeza: 'media',
		nivel: 'alerta',
		tipos: ['5'],
		confirmar: 'Vitamina B12, ácido fólico, TSH, frotis de sangre periférica y valorar alcohol/medicamentos.',
		aplica: (c) => {
			const lo = c.mujer ? 12 : 13.5
			const hgb = c.n('5', ['HGB', 'hemoglobina'])
			const mcv = c.n('5', ['MCV'])
			return hgb !== null && hgb < lo && mcv !== null && mcv > 100
		},
		sustento: (c) => [
			`Hemoglobina baja: ${f(c.n('5', ['HGB', 'hemoglobina']), 'g/dL')}`,
			`MCV alto: ${f(c.n('5', ['MCV']), 'fL')}`
		]
	},
	{
		id: 'anemia_normocitica',
		nombre: 'Anemia normocítica (enfermedad crónica, pérdida aguda o causa mixta)',
		certeza: 'media',
		nivel: 'alerta',
		tipos: ['5'],
		confirmar: 'Reticulocitos, ferritina, VSG/PCR, creatinina y descartar sangrado digestivo.',
		aplica: (c) => {
			const lo = c.mujer ? 12 : 13.5
			const hgb = c.n('5', ['HGB', 'hemoglobina'])
			const mcv = c.n('5', ['MCV'])
			return hgb !== null && hgb < lo && mcv !== null && mcv >= 80 && mcv <= 100
		},
		sustento: (c) => [
			`Hemoglobina baja: ${f(c.n('5', ['HGB', 'hemoglobina']), 'g/dL')}`,
			`MCV normal: ${f(c.n('5', ['MCV']), 'fL')}`
		]
	},
	{
		id: 'anemia_sin_indices',
		nombre: 'Anemia (descenso de hemoglobina, sin índices eritrocitarios)',
		certeza: 'media',
		nivel: 'alerta',
		tipos: ['5'],
		confirmar: 'Hemograma con índices (MCV/HCM), ferritina, B12/folato y reticulocitos.',
		aplica: (c) => {
			const lo = c.mujer ? 12 : 13.5
			const hgb = c.n('5', ['HGB', 'hemoglobina'])
			return hgb !== null && hgb < lo && c.n('5', ['MCV']) === null
		},
		sustento: (c) => [`Hemoglobina baja: ${f(c.n('5', ['HGB', 'hemoglobina']), 'g/dL')}`]
	},
	{
		id: 'poliglobulia',
		nombre: 'Poliglobulia / eritrocitosis (hemoglobina y hematocrito elevados)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['5'],
		confirmar: 'Repetir hemograma, saturación de oxígeno y eritropoyetina; valorar tabaquismo o altitud.',
		aplica: (c) => {
			const hiH = c.mujer ? 15.5 : 17.5
			const hiHct = c.mujer ? 46 : 50
			const hgb = c.n('5', ['HGB', 'hemoglobina'])
			const hct = c.n('5', ['HCT'])
			return hgb !== null && hgb > hiH && hct !== null && hct > hiHct
		},
		sustento: (c) => [
			`Hemoglobina alta: ${f(c.n('5', ['HGB', 'hemoglobina']), 'g/dL')}`,
			`Hematocrito alto: ${f(c.n('5', ['HCT']), '%')}`
		]
	},
	{
		id: 'infeccion_bacteriana',
		nombre: 'Leucocitosis con neutrofilia (sugiere infección bacteriana o inflamación aguda)',
		certeza: 'media',
		nivel: 'alerta',
		tipos: ['5'],
		confirmar: 'PCR, VSG y cultivos dirigidos por clínica (orina, sangre, faringe).',
		aplica: (c) => {
			const wbc = c.n('5', ['WBC', 'leucocitos'])
			const graP = c.n('5', ['GRAp'])
			const graN = c.n('5', ['GRAn'])
			return wbc !== null && wbc > 11 && ((graP !== null && graP > 75) || (graN !== null && graN > 7.5))
		},
		sustento: (c) => [
			`Leucocitos altos: ${f(c.n('5', ['WBC']), '×10³/µL')}`,
			c.n('5', ['GRAp']) !== null ? `Neutrófilos (GRA%) ${f(c.n('5', ['GRAp']), '%')}` : '',
			c.n('5', ['GRAn']) !== null ? `Neutrófilos absolutos ${f(c.n('5', ['GRAn']), '×10³/µL')}` : ''
		].filter(Boolean)
	},
	{
		id: 'linfocitosis_viral',
		nombre: 'Linfocitosis (frecuente en infecciones virales)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['5'],
		confirmar: 'Frotis de sangre periférica y correlación clínica (fiebre, adenopatías, exantema).',
		aplica: (c) => {
			const wbc = c.n('5', ['WBC', 'leucocitos'])
			const lymP = c.n('5', ['LYMp'])
			const lymN = c.n('5', ['LYMn'])
			const alta = (lymP !== null && lymP > 45) || (lymN !== null && lymN > 4)
			return alta && ((wbc !== null && wbc > 11) || (wbc !== null && wbc < 4))
		},
		sustento: (c) => [
			`Leucocitos: ${f(c.n('5', ['WBC']), '×10³/µL')}`,
			c.n('5', ['LYMp']) !== null ? `Linfocitos (LYM%) ${f(c.n('5', ['LYMp']), '%')}` : ''
		].filter(Boolean)
	},
	{
		id: 'leucopenia',
		nombre: 'Leucopenia (origen viral, medicamentoso o medular)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['5'],
		confirmar: 'Repetir hemograma con frotis; revisar medicamentos y descartar causa viral.',
		aplica: (c) => {
			const wbc = c.n('5', ['WBC', 'leucocitos'])
			return wbc !== null && wbc < 4
		},
		sustento: (c) => [`Leucocitos bajos: ${f(c.n('5', ['WBC']), '×10³/µL')}`]
	},
	{
		id: 'trombocitopenia',
		nombre: 'Trombocitopenia (plaquetas disminuidas)',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['5'],
		confirmar: 'Frotis de sangre periférica, TP/TPT; descartar dengue si hay fiebre.',
		aplica: (c) => {
			const plt = c.n('5', ['PLT', 'plaquetas'])
			return plt !== null && plt < 150
		},
		sustento: (c) => [`Plaquetas bajas: ${f(c.n('5', ['PLT']), '×10³/µL')}`]
	},
	{
		id: 'trombocitosis',
		nombre: 'Trombocitosis (plaquetas aumentadas)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['5'],
		confirmar: 'Repetir hemograma; valorar proceso inflamatorio, ferropenia o causa primaria.',
		aplica: (c) => {
			const plt = c.n('5', ['PLT', 'plaquetas'])
			return plt !== null && plt > 450
		},
		sustento: (c) => [`Plaquetas altas: ${f(c.n('5', ['PLT']), '×10³/µL')}`]
	},

	// ------------------------------------------------------------ perfil lipídico
	{
		id: 'dislipidemia_mixta',
		nombre: 'Dislipidemia mixta (colesterol y triglicéridos elevados) — riesgo cardiovascular',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['8'],
		confirmar: 'Perfil lipídico en ayunas (12 h), glicemia, HbA1c y cálculo del riesgo cardiovascular.',
		aplica: (c) => {
			const col = c.n('8', ['colesterol_total', 'colesterol'])
			const ldl = c.n('8', ['colesterol_ldl', 'ldl'])
			const trig = c.n('8', ['trigliceridos'])
			return trig !== null && trig >= 200 && ((col !== null && col >= 200) || (ldl !== null && ldl >= 130))
		},
		sustento: (c) => [
			`Triglicéridos: ${f(c.n('8', ['trigliceridos']), 'mg/dL')}`,
			c.n('8', ['colesterol_total']) !== null ? `Colesterol total: ${f(c.n('8', ['colesterol_total']), 'mg/dL')}` : '',
			c.n('8', ['colesterol_ldl']) !== null ? `LDL: ${f(c.n('8', ['colesterol_ldl']), 'mg/dL')}` : ''
		].filter(Boolean)
	},
	{
		id: 'hipercolesterolemia',
		nombre: 'Hipercolesterolemia (LDL/colesterol total elevados) — riesgo aterogénico',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['8'],
		confirmar: 'Perfil lipídico en ayunas, función tiroidea y evaluación de riesgo cardiovascular global.',
		aplica: (c) => {
			const col = c.n('8', ['colesterol_total', 'colesterol'])
			const ldl = c.n('8', ['colesterol_ldl', 'ldl'])
			const trig = c.n('8', ['trigliceridos'])
			const mixta = trig !== null && trig >= 200 && ((col !== null && col >= 200) || (ldl !== null && ldl >= 130))
			return !mixta && ((ldl !== null && ldl >= 160) || (col !== null && col >= 240))
		},
		sustento: (c) => [
			c.n('8', ['colesterol_ldl']) !== null ? `LDL: ${f(c.n('8', ['colesterol_ldl']), 'mg/dL')} (óptimo <100)` : '',
			c.n('8', ['colesterol_total']) !== null ? `Colesterol total: ${f(c.n('8', ['colesterol_total']), 'mg/dL')}` : ''
		].filter(Boolean)
	},
	{
		id: 'hipertrigliceridemia',
		nombre: 'Hipertrigliceridemia',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['8'],
		confirmar: 'Perfil lipídico en ayunas, glicemia/HbA1c; valorar alcohol, dieta y medicamentos.',
		aplica: (c) => {
			const col = c.n('8', ['colesterol_total', 'colesterol'])
			const ldl = c.n('8', ['colesterol_ldl', 'ldl'])
			const trig = c.n('8', ['trigliceridos'])
			return trig !== null && trig >= 200 && !((col !== null && col >= 200) || (ldl !== null && ldl >= 130))
		},
		sustento: (c) => [`Triglicéridos: ${f(c.n('8', ['trigliceridos']), 'mg/dL')} (deseable <150)`]
	},
	{
		id: 'sindrome_metabolico',
		nombre: 'Perfil compatible con síndrome metabólico / resistencia a la insulina',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['8'],
		confirmar: 'Glicemia en ayunas, HbA1c, perímetro abdominal, presión arterial y perfil tiroideo.',
		aplica: (c) => {
			const trig = c.n('8', ['trigliceridos'])
			const hdl = c.n('8', ['colesterol_hdl', 'hdl'])
			const hdlBajo = hdl !== null && hdl < (c.mujer ? 50 : 40)
			return trig !== null && trig >= 150 && hdlBajo
		},
		sustento: (c) => [
			`Triglicéridos: ${f(c.n('8', ['trigliceridos']), 'mg/dL')}`,
			`HDL bajo: ${f(c.n('8', ['colesterol_hdl']), 'mg/dL')} (deseable ≥${c.mujer ? 50 : 40})`
		]
	},
	{
		id: 'hdl_bajo',
		nombre: 'HDL bajo (factor de riesgo cardiovascular)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['8'],
		confirmar: 'Evaluación de riesgo cardiovascular, actividad física, control de peso y tabaquismo.',
		aplica: (c) => {
			const hdl = c.n('8', ['colesterol_hdl', 'hdl'])
			const trig = c.n('8', ['trigliceridos'])
			const enSindrome = trig !== null && trig >= 150
			return hdl !== null && hdl < (c.mujer ? 50 : 40) && !enSindrome
		},
		sustento: (c) => [`HDL: ${f(c.n('8', ['colesterol_hdl']), 'mg/dL')}`]
	},
	{
		id: 'indice_aterogenico',
		nombre: 'Índice colesterol total/HDL elevado (riesgo aterogénico)',
		certeza: 'baja',
		nivel: 'info',
		tipos: ['8'],
		confirmar: 'Valorar el riesgo cardiovascular global (edad, presión arterial, tabaquismo, diabetes).',
		aplica: (c) => {
			const col = c.n('8', ['colesterol_total', 'colesterol'])
			const hdl = c.n('8', ['colesterol_hdl', 'hdl'])
			return col !== null && hdl !== null && hdl > 0 && col / hdl > 5
		},
		sustento: (c) => {
			const col = c.n('8', ['colesterol_total']) ?? 0
			const hdl = c.n('8', ['colesterol_hdl']) ?? 1
			return [`Colesterol total/HDL = ${(col / hdl).toFixed(1)} (deseable <5)`]
		}
	},

	// --------------------------------------------------------------- parcial orina
	{
		id: 'itu',
		nombre: 'Infección del tracto urinario (ITU) bacteriana',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['3'],
		confirmar: 'Urocultivo con antibiograma y repetir parcial de orina con buena higiene de muestra.',
		aplica: (c) => c.pos('3', ['nitritos']),
		sustento: (c) => [
			'Nitritos positivos en orina',
			c.pos('3', ['leucocitos', 'leucocitosm']) ? 'Leucocitos presentes (piuria)' : ''
		].filter(Boolean)
	},
	{
		id: 'leucocituria',
		nombre: 'Leucocituria (posible ITU no bacteriana, inflamación o contaminación)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['3'],
		confirmar: 'Urocultivo y repetir la muestra; correlacionar con síntomas urinarios.',
		aplica: (c) => c.pos('3', ['leucocitos', 'leucocitosm']) && !c.pos('3', ['nitritos']),
		sustento: () => ['Leucocitos presentes en orina', 'Nitritos negativos']
	},
	{
		id: 'hematuria',
		nombre: 'Hematuria (sangre en orina): descartar litiasis, ITU o patología glomerular',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['3'],
		confirmar: 'Sedimento urinario, creatinina, BUN y ecografía renal/vías urinarias.',
		aplica: (c) => c.pos('3', ['sangre_hemolizada', 'sangre_no_hemolizada', 'eritrocitos']),
		sustento: () => ['Sangre/eritrocitos positivos en orina']
	},
	{
		id: 'proteinuria',
		nombre: 'Proteinuria: descartar nefropatía o daño renal',
		certeza: 'alta',
		nivel: 'atencion',
		tipos: ['3'],
		confirmar: 'Proteinuria en 24 h o índice proteína/creatinina, creatinina y BUN.',
		aplica: (c) => c.pos('3', ['proteinas']),
		sustento: () => ['Proteínas positivas en orina']
	},
	{
		id: 'glomerulopatia',
		nombre: 'Síndrome nefrítico / glomerulopatía (proteinuria + hematuria)',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['3'],
		confirmar: 'Creatinina, complemento C3/C4, ASO, proteinuria cuantificada y valoración por nefrología.',
		aplica: (c) =>
			c.pos('3', ['proteinas']) && c.pos('3', ['sangre_hemolizada', 'sangre_no_hemolizada', 'eritrocitos']),
		sustento: () => ['Proteínas en orina', 'Sangre/eritrocitos en orina']
	},
	{
		id: 'glucosuria',
		nombre: 'Glucosuria: descartar diabetes mellitus o hiperglicemia',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['3'],
		confirmar: 'Glicemia en ayunas, HbA1c y prueba de tolerancia a la glucosa.',
		aplica: (c) => c.pos('3', ['glucosa']) && !c.pos('3', ['cuerpos_cetonicos', 'cetonas']),
		sustento: () => ['Glucosa positiva en orina']
	},
	{
		id: 'cetoacidosis',
		nombre: 'Hiperglicemia con cetonuria: descartar cetoacidosis diabética',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['3'],
		confirmar: 'Glicemia, electrolitos y gasometría: valoración médica inmediata.',
		aplica: (c) => c.pos('3', ['glucosa']) && c.pos('3', ['cuerpos_cetonicos', 'cetonas']),
		sustento: () => ['Glucosa positiva en orina', 'Cuerpos cetónicos positivos']
	},
	{
		id: 'cetonuria',
		nombre: 'Cetonuria (ayuno prolongado, dieta, ejercicio intenso o descompensación)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['3'],
		confirmar: 'Control de glicemia y de la ingesta; repetir parcial de orina.',
		aplica: (c) => c.pos('3', ['cuerpos_cetonicos', 'cetonas']) && !c.pos('3', ['glucosa']),
		sustento: () => ['Cuerpos cetónicos positivos en orina']
	},
	{
		id: 'hepatobiliar',
		nombre: 'Patología hepatobiliar (bilirrubina / urobilinógeno en orina)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['3'],
		confirmar: 'Bilirrubinas, transaminasas (AST/ALT), fosfatasa alcalina y ecografía abdominal.',
		aplica: (c) => c.pos('3', ['bilirrubina']) || c.pos('3', ['urobilinogeno']),
		sustento: (c) => [
			c.pos('3', ['bilirrubina']) ? 'Bilirrubina positiva en orina' : '',
			c.pos('3', ['urobilinogeno']) ? 'Urobilinógeno aumentado en orina' : ''
		].filter(Boolean)
	},
	{
		id: 'deshidratacion',
		nombre: 'Orina concentrada: posible deshidratación o bajo aporte de líquidos',
		certeza: 'baja',
		nivel: 'info',
		tipos: ['3'],
		confirmar: 'Reevaluar con adecuada hidratación; descartar pérdidas digestivas o febriles.',
		aplica: (c) => {
			const d = c.n('3', ['densidad'])
			return d !== null && d > 1.03 && !c.pos('3', ['proteinas']) && !c.pos('3', ['glucosa'])
		},
		sustento: (c) => [`Densidad urinaria: ${f(c.n('3', ['densidad']))}`]
	},

	// ----------------------------------------------------------------- coprológico
	{
		id: 'parasitosis',
		nombre: 'Parasitosis intestinal',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['4'],
		confirmar: 'Coprológico seriado (3 muestras) y tratamiento según la especie; valorar convivientes.',
		aplica: (c) => PARASITOS.some(([k]) => c.pos('4', [k])),
		sustento: (c) => PARASITOS.filter(([k]) => c.pos('4', [k])).map(([, n]) => `Observado: ${n}`)
	},
	{
		id: 'sangrado_digestivo',
		nombre: 'Sangrado digestivo oculto: descartar lesión gastrointestinal y anemia',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['4'],
		confirmar: 'Hemograma con ferritina y valoración digestiva (endoscopia/colonoscopia según edad y clínica).',
		aplica: (c) => c.pos('4', ['sangre_oculta']),
		sustento: () => ['Sangre oculta positiva en heces']
	},
	{
		id: 'inflamacion_intestinal',
		nombre: 'Proceso inflamatorio/infeccioso intestinal (descartar EII o infección)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['4'],
		confirmar: 'Coprocultivo, calprotectina fecal y valoración por gastroenterología si persiste.',
		aplica: (c) => c.pos('4', ['lecucocitos', 'leucocitos']),
		sustento: () => ['Leucocitos presentes en heces']
	},

	// --------------------------------------------------------------- frotis vaginal
	{
		id: 'tricomoniasis',
		nombre: 'Tricomoniasis vaginal (Trichomonas vaginalis)',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['6'],
		confirmar: 'Tratamiento del caso y de la pareja; control con frotis tras el tratamiento.',
		aplica: (c) => c.pos('6', ['trichonomas_vaginales', 'trichomonas']),
		sustento: () => ['Trichomonas vaginalis observada']
	},
	{
		id: 'candidiasis',
		nombre: 'Candidiasis vulvovaginal (levaduras)',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['6'],
		confirmar: 'Correlacionar con síntomas (prurito, flujo); valorar factores predisponentes y tratamiento.',
		aplica: (c) => c.pos('6', ['blastoconidias', 'seudomicelios', 'candida']),
		sustento: (c) => [
			c.pos('6', ['blastoconidias']) ? 'Blastoconidias (levaduras)' : '',
			c.pos('6', ['seudomicelios']) ? 'Seudomicelios' : ''
		].filter(Boolean)
	},
	{
		id: 'vaginosis_bacteriana',
		nombre: 'Vaginosis bacteriana',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['6'],
		confirmar: 'Criterios de Amsel/Nugent y tratamiento según resultado; control de síntomas.',
		aplica: (c) => criteriosVaginosis(c) >= 3,
		sustento: (c) => criteriosVaginosisDetalle(c)
	},
	{
		id: 'vaginosis_bacteriana_probable',
		nombre: 'Vaginosis bacteriana (patrón parcial: 2 criterios)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['6'],
		confirmar: 'Correlacionar con síntomas y repetir estudio en fresco/Gram; valorar tratamiento.',
		aplica: (c) => criteriosVaginosis(c) === 2,
		sustento: (c) => criteriosVaginosisDetalle(c)
	},

	// ------------------------------------------------------------- valoraciones 1/2
	{
		id: 'vih',
		nombre: 'Infección por VIH (cribado reactivo)',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['1', '2'],
		confirmar: 'Prueba confirmatoria (ELISA de 4.ª generación / Western blot), carga viral y consejería.',
		aplica: (c) => marcadorAlterado(c, /\bvih\b|hiv|inmunodeficiencia humana/),
		sustento: (c) => sustentoValoracion(c, /\bvih\b|hiv|inmunodeficiencia humana/)
	},
	{
		id: 'sifilis',
		nombre: 'Sífilis (sospecha serológica)',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['1', '2'],
		confirmar: 'Prueba treponémica confirmatoria (TPHA/FTA-ABS) y VDRL cuantitativo; estudio de contacto.',
		aplica: (c) => marcadorAlterado(c, /vdrl|\brpr\b|s[ií]filis|treponem/),
		sustento: (c) => sustentoValoracion(c, /vdrl|\brpr\b|s[ií]filis|treponem/)
	},
	{
		id: 'hepatitis_b',
		nombre: 'Hepatitis B (marcador reactivo)',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['1', '2'],
		confirmar: 'Perfil hepático, HBeAg, anti-HBc, carga viral del VHB y valoración por hepatología.',
		aplica: (c) => marcadorAlterado(c, /hbsag|hepatitis b|anti.?hbs/),
		sustento: (c) => sustentoValoracion(c, /hbsag|hepatitis b|anti.?hbs/)
	},
	{
		id: 'hepatitis_c',
		nombre: 'Hepatitis C (anticuerpos reactivos)',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['1', '2'],
		confirmar: 'PCR del VHC, perfil hepático y valoración por hepatología.',
		aplica: (c) => marcadorAlterado(c, /hepatitis c|anti.?hcv|\bhcv\b/),
		sustento: (c) => sustentoValoracion(c, /hepatitis c|anti.?hcv|\bhcv\b/)
	},
	{
		id: 'dengue',
		nombre: 'Dengue (marcador reactivo)',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['1', '2'],
		confirmar: 'NS1/IgM según día de inicio, hemograma con plaquetas y hematocrito; vigilancia de signos de alarma.',
		aplica: (c) => marcadorAlterado(c, /dengue/),
		sustento: (c) => sustentoValoracion(c, /dengue/)
	},
	{
		id: 'toxoplasmosis',
		nombre: 'Toxoplasmosis (anticuerpos reactivos)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['1', '2'],
		confirmar: 'IgM/IgG con prueba de avidez; valorar embarazo o inmunosupresión.',
		aplica: (c) => marcadorAlterado(c, /toxoplasm/),
		sustento: (c) => sustentoValoracion(c, /toxoplasm/)
	},
	{
		id: 'leptospirosis',
		nombre: 'Leptospirosis (prueba reactiva)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['1', '2'],
		confirmar: 'Correlación clínica (fiebre, mialgias), función renal/hepática y prueba confirmatoria.',
		aplica: (c) => marcadorAlterado(c, /leptospir/),
		sustento: (c) => sustentoValoracion(c, /leptospir/)
	},
	{
		id: 'embarazo',
		nombre: 'Embarazo (prueba de gonadotropina coriónica positiva)',
		certeza: 'alta',
		nivel: 'info',
		tipos: ['1', '2'],
		confirmar: 'Ecografía obstétrica y control prenatal (hemograma, grupo sanguíneo, VIH/VDRL/hepatitis B).',
		aplica: (c) => marcadorAlterado(c, /embarazo|gonadotropina|\bhcg\b/),
		sustento: (c) => sustentoValoracion(c, /embarazo|gonadotropina|\bhcg\b/)
	},
	{
		id: 'inflamacion_aguda',
		nombre: 'Proceso inflamatorio/infeccioso (reactante de fase aguda elevado)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['1', '2'],
		confirmar: 'Correlación clínica, hemograma y cultivos dirigidos; repetir la prueba tras el tratamiento.',
		aplica: (c) => marcadorAlterado(c, /proteina c reactiva|\bpcr\b|velocidad de sedimentacion|\bvsg\b/),
		sustento: (c) => sustentoValoracion(c, /proteina c reactiva|\bpcr\b|velocidad de sedimentacion|\bvsg\b/)
	},
	{
		id: 'artritis_reumatoide',
		nombre: 'Enfermedad reumática / artritis reumatoide (sospecha)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['1', '2'],
		confirmar: 'Anti-CCP, VSG/PCR, factor reumatoide cuantitativo y valoración por reumatología.',
		aplica: (c) => marcadorAlterado(c, /reumatoide|latex|anti.?ccp|reuma/),
		sustento: (c) => sustentoValoracion(c, /reumatoide|latex|anti.?ccp|reuma/)
	},
	{
		id: 'hepatopatia',
		nombre: 'Elevación de transaminasas (alteración hepática)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['1', '2'],
		confirmar: 'Perfil hepático completo (AST, ALT, FA, bilirrubinas), serología viral y ecografía abdominal.',
		aplica: (c) => marcadorAlterado(c, /\bast\b|\balt\b|transaminasa|tgo|tgp/),
		sustento: (c) => sustentoValoracion(c, /\bast\b|\balt\b|transaminasa|tgo|tgp/)
	},
	{
		id: 'alteracion_renal',
		nombre: 'Función renal alterada (creatinina elevada)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['1', '2'],
		confirmar: 'Creatinina con tasa de filtración estimada, BUN, electrolitos y parcial de orina.',
		aplica: (c) => marcadorAlterado(c, /creatinin|\bbun\b|urea/),
		sustento: (c) => sustentoValoracion(c, /creatinin|\bbun\b|urea/)
	},
	{
		id: 'hiperglicemia',
		nombre: 'Hiperglicemia: descartar diabetes mellitus',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['1', '2'],
		confirmar: 'Glicemia en ayunas repetida, HbA1c y prueba de tolerancia a la glucosa.',
		aplica: (c) => marcadorAlterado(c, /glicemia|glucosa/),
		sustento: (c) => sustentoValoracion(c, /glicemia|glucosa/)
	},
	{
		id: 'diabetes_descontrolada',
		nombre: 'Diabetes con control metabólico inadecuado (HbA1c elevada)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['1', '2'],
		confirmar: 'Glicemias de control, ajuste de tratamiento y valoración de complicaciones.',
		aplica: (c) => marcadorAlterado(c, /hemoglobina glucosilada|hba1c|glucosilada/),
		sustento: (c) => sustentoValoracion(c, /hemoglobina glucosilada|hba1c|glucosilada/)
	},
	{
		id: 'hipotiroidismo',
		nombre: 'Hipotiroidismo (TSH elevada)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['1', '2'],
		confirmar: 'TSH con T4 libre, anticuerpos antitiroideos y valoración por endocrinología.',
		aplica: (c) => {
			const v = c.valoracion(/tsh|tirotropina|tiroides/)
			if (!v) return false
			const r = evaluarReferencia(v.valor, v.constante)
			const n = num(v.valor)
			return r === 'alto' || (r === null && n !== null && n > 4.5)
		},
		sustento: (c) => sustentoValoracion(c, /tsh|tirotropina|tiroides/)
	},
	{
		id: 'hipertiroidismo',
		nombre: 'Hipertiroidismo (TSH baja)',
		certeza: 'media',
		nivel: 'atencion',
		tipos: ['1', '2'],
		confirmar: 'TSH con T4/T3 libres y valoración por endocrinología.',
		aplica: (c) => {
			const v = c.valoracion(/tsh|tirotropina|tiroides/)
			if (!v) return false
			const r = evaluarReferencia(v.valor, v.constante)
			const n = num(v.valor)
			return r === 'bajo' || (r === null && n !== null && n < 0.4)
		},
		sustento: (c) => sustentoValoracion(c, /tsh|tirotropina|tiroides/)
	},
	{
		id: 'cultivo_positivo',
		nombre: 'Cultivo positivo (infección confirmada microbiológicamente)',
		certeza: 'alta',
		nivel: 'alerta',
		tipos: ['1', '2'],
		confirmar: 'Tratamiento según antibiograma y control clínico; repetir cultivo si persisten síntomas.',
		aplica: (c) => marcadorAlterado(c, /cultivo|urocultivo|coprocultivo|antibiograma/),
		sustento: (c) => sustentoValoracion(c, /cultivo|urocultivo|coprocultivo|antibiograma/)
	}
]

/** Criterios de Amsel presentes en el frotis (células guía, aminas, Gardnerella/Mobiluncus, pH). */
function criteriosVaginosis(c: Ctx): number {
	let n = 0
	if (c.pos('6', ['celulas_guia1', 'celulas_guia2'])) n++
	if (c.pos('6', ['prueba_de_aminas'])) n++
	if (c.pos('6', ['gardnerella_sp', 'mobilluncus_sp', 'bacteroides_sp'])) n++
	const ph = c.n('6', ['ph'])
	if (ph !== null && ph > 4.5) n++
	return n
}

function criteriosVaginosisDetalle(c: Ctx): string[] {
	const d: string[] = []
	if (c.pos('6', ['celulas_guia1', 'celulas_guia2'])) d.push('Células guía presentes')
	if (c.pos('6', ['prueba_de_aminas'])) d.push('Prueba de aminas positiva')
	if (c.pos('6', ['gardnerella_sp'])) d.push('Gardnerella sp')
	if (c.pos('6', ['mobilluncus_sp'])) d.push('Mobiluncus sp')
	if (c.pos('6', ['bacteroides_sp'])) d.push('Bacteroides sp')
	const ph = c.n('6', ['ph'])
	if (ph !== null && ph > 4.5) d.push(`pH vaginal ${ph} (>4.5)`)
	return d
}

/** ¿La valoración de un examen que coincide con el patrón está alterada? */
function marcadorAlterado(c: Ctx, re: RegExp): boolean {
	const v = c.valoracion(re)
	if (!v || !v.valor) return false
	return alterado(v.valor, v.constante)
}

function sustentoValoracion(c: Ctx, re: RegExp): string[] {
	const v = c.valoracion(re)
	if (!v) return []
	const ref = v.constante ? ` (referencia: ${v.constante})` : ''
	return [`${v.examen}: ${v.valor}${ref}`]
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------

const ORDEN_NIVEL: Record<NivelHallazgo, number> = { alerta: 0, atencion: 1, info: 2, ok: 3 }
const ORDEN_CERTEZA: Record<Certeza, number> = { alta: 0, media: 1, baja: 2 }

/**
 * Posibles enfermedades compatibles con el conjunto de resultados analizados.
 * Devuelve [] si el patrón no sugiere nada concreto.
 */
export function posiblesEnfermedades(items: Resultado[], genero?: string | null): PosibleEnfermedad[] {
	const analizables = (items ?? []).filter((i) => i && i.tipo && i.fila)
	if (analizables.length === 0) return []
	const ctx = construirCtx(analizables, genero)

	const salida: PosibleEnfermedad[] = []
	for (const r of REGLAS) {
		let aplica = false
		try {
			aplica = r.aplica(ctx)
		} catch {
			aplica = false
		}
		if (!aplica) continue
		const tipos = r.tipos.filter((t) => ctx.hay(t))
		salida.push({
			id: r.id,
			nombre: r.nombre,
			certeza: r.certeza,
			nivel: r.nivel,
			confirmar: r.confirmar,
			sustento: r.sustento(ctx).filter(Boolean),
			examenes: tipos.map((t) => ctx.nombres[t]).filter(Boolean)
		})
	}

	// Más relevantes primero: nivel, luego compatibilidad, luego nombre.
	return salida.sort(
		(a, b) =>
			ORDEN_NIVEL[a.nivel] - ORDEN_NIVEL[b.nivel] ||
			ORDEN_CERTEZA[a.certeza] - ORDEN_CERTEZA[b.certeza] ||
			a.nombre.localeCompare(b.nombre)
	)
}
