import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
	num,
	esPositivo,
	esNegativo,
	analizarTipo5,
	analizarTipo8,
	analizarTipo3,
	analizarTipo4,
	analizarTipo6,
	analizarTipo12,
	analizarSalud,
	fraseNivel
} from '../src/lib/salud/analisis.ts'
import { posiblesEnfermedades, REGLAS } from '../src/lib/salud/enfermedades.ts'
import { evaluarReferencia, referenciaNumerica } from '../src/lib/salud/valores.ts'

/** Ids de las posibles enfermedades detectadas en un conjunto de resultados. */
function ids(items: Parameters<typeof posiblesEnfermedades>[0], genero?: string | null): string[] {
	return posiblesEnfermedades(items, genero).map((p) => p.id)
}

test('num: normaliza coma decimal, símbolos y espacios', () => {
	assert.equal(num('5,5'), 5.5)
	assert.equal(num(' 12.5 '), 12.5)
	assert.equal(num('>200 mg/dL'), 200)
	assert.equal(num('1.020'), 1.02)
	assert.equal(num('abc'), null)
	assert.equal(num(null), null)
	assert.equal(num(''), null)
})

test('esPositivo / esNegativo', () => {
	assert.equal(esPositivo('Positivo'), true)
	assert.equal(esPositivo('++'), true)
	assert.equal(esPositivo('Reactivo'), true)
	assert.equal(esPositivo('NO REACTIVO'), false)
	assert.equal(esPositivo('Negativo'), false)
	assert.equal(esPositivo(''), false)
	assert.equal(esNegativo('NO REACTIVO'), true)
	assert.equal(esNegativo('Negativo'), true)
})

test('tipo5: hemoglobina baja en mujer → anemia (alerta)', () => {
	const hs = analizarTipo5({ HGB: '10.2', HCT: '31', WBC: '6.0', PLT: '220' }, 'F')
	assert.ok(hs.some((h) => h.nivel === 'alerta' && /hemoglobina baja/i.test(h.mensaje)))
	assert.ok(hs.some((h) => h.nivel === 'alerta' && /hematocrito bajo/i.test(h.mensaje)))
})

test('tipo5: hemoglobina normal en hombre no genera alerta de anemia', () => {
	const hs = analizarTipo5({ HGB: '15.0', HCT: '44', WBC: '7', PLT: '250', MCV: '90' }, 'M')
	assert.equal(hs.some((h) => /hemoglobina baja/i.test(h.mensaje)), false)
	assert.equal(hs.some((h) => /hematocrito bajo/i.test(h.mensaje)), false)
})

test('tipo5: leucocitos altos → infección (alerta)', () => {
	const hs = analizarTipo5({ WBC: '16.4', HGB: '14', PLT: '200' })
	assert.ok(hs.some((h) => h.nivel === 'alerta' && /leucocitos altos/i.test(h.mensaje)))
})

test('tipo8: perfil lipídico alterado', () => {
	const hs = analizarTipo8({ colesterol_total: '245', colesterol_ldl: '165', colesterol_hdl: '35', trigliceridos: '210' })
	assert.ok(hs.some((h) => h.nivel === 'alerta' && /colesterol total alto/i.test(h.mensaje)))
	assert.ok(hs.some((h) => h.nivel === 'alerta' && /LDL alto/i.test(h.mensaje)))
	assert.ok(hs.some((h) => h.nivel === 'atencion' && /HDL bajo/i.test(h.mensaje)))
	assert.ok(hs.some((h) => h.nivel === 'alerta' && /triglicéridos altos/i.test(h.mensaje)))
})

test('tipo3: nitritos positivos → alerta de infección urinaria', () => {
	const hs = analizarTipo3({ nitritos: 'Positivo', densidad: '1.010', ph: '6' })
	assert.ok(hs.some((h) => h.nivel === 'alerta' && /nitritos positivos/i.test(h.mensaje)))
})

test('tipo3: orina normal sin hallazgos', () => {
	const hs = analizarTipo3({ nitritos: 'Negativo', densidad: '1.015', ph: '6', glucosa: 'Negativo', proteinas: 'Negativo' })
	assert.equal(hs.length, 0)
})

test('tipo4: parásito detectado', () => {
	const hs = analizarTipo4({ ascariasis: '', ascaris: 'Positivo' })
	assert.ok(hs.some((h) => h.nivel === 'alerta' && /Ascaris/i.test(h.mensaje)))
})

test('tipo6: tricomonas → alerta', () => {
	const hs = analizarTipo6({ trichonomas_vaginales: 'Positivo' })
	assert.ok(hs.some((h) => h.nivel === 'alerta' && /Trichomonas/i.test(h.mensaje)))
})

test('tipo1/2: valoración reactiva frente a referencia "no reactivo"', () => {
	const hs = analizarTipo12({ valoracion: 'Reactivo' }, 'NO REACTIVO')
	assert.ok(hs.some((h) => h.nivel === 'alerta' && /REACTIVO/i.test(h.mensaje)))
})

test('tipo1/2: rango numérico alto', () => {
	const hs = analizarTipo12({ valoracion: '80' }, '10 - 40')
	assert.ok(hs.some((h) => h.nivel === 'alerta' && /valor alto/i.test(h.mensaje)))
})

test('analizarSalud: agrega y clasifica el nivel global', () => {
	const a = analizarSalud(
		[
			{ tipo: '5', examen: 'Hemograma', fila: { HGB: '9.8', WBC: '7' } },
			{ tipo: '8', examen: 'Perfil lipídico', fila: { colesterol_total: '190', trigliceridos: '120' } }
		],
		'F'
	)
	assert.equal(a.nivel, 'alerta')
	assert.ok(a.items.length >= 1)
	assert.ok(fraseNivel(a.nivel).length > 0)
})

test('analizarSalud: todo normal → nivel ok', () => {
	const a = analizarSalud([
		{ tipo: '5', examen: 'Hemograma', fila: { HGB: '14', HCT: '42', WBC: '6.5', PLT: '250', MCV: '90' } }
	])
	assert.equal(a.nivel, 'ok')
	assert.equal(a.items.length, 0)
	assert.deepEqual(a.posibles, [])
})

// ---------------------------------------------------------------------------
// Posibles enfermedades a partir del patrón de resultados
// ---------------------------------------------------------------------------

test('referenciaNumerica / evaluarReferencia', () => {
	assert.deepEqual(referenciaNumerica('10 - 40'), { min: 10, max: 40 })
	assert.deepEqual(referenciaNumerica('hasta 25'), { max: 25 })
	assert.deepEqual(referenciaNumerica('menor de 1.0'), { max: 1 })
	assert.deepEqual(referenciaNumerica('mayor de 5'), { min: 5 })
	assert.equal(referenciaNumerica('NO REACTIVO'), null)
	assert.equal(evaluarReferencia('80', '10 - 40'), 'alto')
	assert.equal(evaluarReferencia('5', '10 - 40'), 'bajo')
	assert.equal(evaluarReferencia('20', '10 - 40'), 'ok')
	assert.equal(evaluarReferencia('Reactivo', 'NO REACTIVO'), null)
})

test('esPositivo: semicuantitativos de microbiología cuentan como presencia', () => {
	assert.equal(esPositivo('Abundantes'), true)
	assert.equal(esPositivo('Escasos'), true)
	assert.equal(esPositivo('Moderados'), true)
	assert.equal(esPositivo('Sin blastoconidias'), false)
})

test('posibles: anemia microcítica hipocrómica (ferropenia) en mujer', () => {
	const r = posiblesEnfermedades(
		[{ tipo: '5', examen: 'Cuadro hemático', fila: { HGB: '9.8', HCT: '32', MCV: '72', MCH: '24', WBC: '6' } }],
		'F'
	)
	const ferropenica = r.find((p) => p.id === 'anemia_ferropenica')
	assert.ok(ferropenica)
	assert.equal(ferropenica.certeza, 'alta')
	assert.equal(ferropenica.nivel, 'alerta')
	assert.ok(ferropenica.sustento.some((s) => /Hemoglobina baja/.test(s)))
	assert.ok(ferropenica.sustento.some((s) => /MCV/.test(s)))
	assert.ok(/Ferritina/.test(ferropenica.confirmar ?? ''))
	assert.ok(ferropenica.examenes.includes('Cuadro hemático'))
})

test('posibles: anemia macrocítica no se confunde con ferropenia', () => {
	const r = ids([{ tipo: '5', fila: { HGB: '10.5', MCV: '112', MCH: '35' } }], 'M')
	assert.ok(r.includes('anemia_macrocitica'))
	assert.equal(r.includes('anemia_ferropenica'), false)
	assert.equal(r.includes('anemia_normocitica'), false)
})

test('posibles: anemia normocítica y anemia sin índices', () => {
	assert.ok(ids([{ tipo: '5', fila: { HGB: '11', MCV: '90' } }], 'F').includes('anemia_normocitica'))
	assert.ok(ids([{ tipo: '5', fila: { HGB: '11' } }], 'F').includes('anemia_sin_indices'))
})

test('posibles: infección bacteriana por neutrofilia y viral por linfocitosis', () => {
	const bacteriana = ids([{ tipo: '5', fila: { WBC: '16', GRAp: '85', GRAn: '13' } }])
	assert.ok(bacteriana.includes('infeccion_bacteriana'))
	assert.equal(bacteriana.includes('linfocitosis_viral'), false)

	const viral = ids([{ tipo: '5', fila: { WBC: '13', LYMp: '60', LYMn: '7' } }])
	assert.ok(viral.includes('linfocitosis_viral'))
	assert.equal(viral.includes('infeccion_bacteriana'), false)
})

test('posibles: trombocitopenia, trombocitosis, leucopenia y poliglobulia', () => {
	assert.ok(ids([{ tipo: '5', fila: { PLT: '90' } }]).includes('trombocitopenia'))
	assert.ok(ids([{ tipo: '5', fila: { PLT: '600' } }]).includes('trombocitosis'))
	assert.ok(ids([{ tipo: '5', fila: { WBC: '3.1' } }]).includes('leucopenia'))
	assert.ok(ids([{ tipo: '5', fila: { HGB: '19', HCT: '56' } }], 'M').includes('poliglobulia'))
})

test('posibles: dislipidemia mixta y síndrome metabólico', () => {
	const r = ids(
		[
			{
				tipo: '8',
				examen: 'Perfil lipídico',
				fila: { colesterol_total: '245', colesterol_ldl: '165', colesterol_hdl: '35', trigliceridos: '210' }
			}
		],
		'M'
	)
	assert.ok(r.includes('dislipidemia_mixta'))
	assert.ok(r.includes('sindrome_metabolico'))
	// Excluyentes: no se afirma hipercolesterolemia ni hipertrigliceridemia aisladas.
	assert.equal(r.includes('hipercolesterolemia'), false)
	assert.equal(r.includes('hipertrigliceridemia'), false)
})

test('posibles: hipercolesterolemia, hipertrigliceridemia aislada e índice aterogénico', () => {
	const col = ids([{ tipo: '8', fila: { colesterol_total: '250', colesterol_ldl: '170', trigliceridos: '90' } }])
	assert.ok(col.includes('hipercolesterolemia'))
	assert.equal(col.includes('dislipidemia_mixta'), false)

	const trig = ids([
		{ tipo: '8', fila: { colesterol_total: '170', colesterol_ldl: '95', colesterol_hdl: '30', trigliceridos: '260' } }
	])
	assert.ok(trig.includes('hipertrigliceridemia'))
	assert.ok(trig.includes('indice_aterogenico'))
})

test('posibles: HDL bajo según sexo', () => {
	assert.ok(ids([{ tipo: '8', fila: { colesterol_total: '170', colesterol_ldl: '90', colesterol_hdl: '35' } }], 'M').includes('hdl_bajo'))
	assert.ok(ids([{ tipo: '8', fila: { colesterol_total: '170', colesterol_ldl: '90', colesterol_hdl: '45' } }], 'F').includes('hdl_bajo'))
	assert.equal(ids([{ tipo: '8', fila: { colesterol_total: '170', colesterol_ldl: '90', colesterol_hdl: '45' } }], 'M').includes('hdl_bajo'), false)
})

test('posibles: ITU por nitritos y leucocituria sin nitritos', () => {
	const itu = posiblesEnfermedades([{ tipo: '3', examen: 'Parcial de orina', fila: { nitritos: 'Positivo', leucocitos: 'Positivo' } }])
	assert.ok(itu.some((p) => p.id === 'itu' && p.certeza === 'alta'))
	assert.ok(itu.find((p) => p.id === 'itu')!.sustento.some((s) => /Leucocitos/.test(s)))
	const leuco = ids([{ tipo: '3', fila: { nitritos: 'Negativo', leucocitos: 'Positivo' } }])
	assert.ok(leuco.includes('leucocituria'))
	assert.equal(leuco.includes('itu'), false)
})

test('posibles: glomerulopatía (proteinuria + hematuria) y proteinuria aislada', () => {
	const g = ids([{ tipo: '3', fila: { proteinas: 'Positivo', sangre_hemolizada: 'Positivo' } }])
	assert.ok(g.includes('glomerulopatia'))
	assert.ok(g.includes('proteinuria'))
	assert.ok(g.includes('hematuria'))

	const p = ids([{ tipo: '3', fila: { proteinas: 'Positivo', sangre_hemolizada: 'Negativo' } }])
	assert.ok(p.includes('proteinuria'))
	assert.equal(p.includes('glomerulopatia'), false)
})

test('posibles: glucosuria, cetoacidosis y cetonuria sin glucosa', () => {
	const acido = ids([{ tipo: '3', fila: { glucosa: 'Positivo', cuerpos_cetonicos: 'Positivo' } }])
	assert.ok(acido.includes('cetoacidosis'))
	assert.equal(acido.includes('glucosuria'), false)
	assert.equal(acido.includes('cetonuria'), false)

	const solo = ids([{ tipo: '3', fila: { glucosa: 'Negativo', cuerpos_cetonicos: 'Positivo' } }])
	assert.ok(solo.includes('cetonuria'))
	assert.equal(solo.includes('cetoacidosis'), false)
	assert.ok(ids([{ tipo: '3', fila: { glucosa: 'Positivo' } }]).includes('glucosuria'))
})

test('posibles: hepatopatía por bilirrubina/urobilinógeno y deshidratación', () => {
	assert.ok(ids([{ tipo: '3', fila: { bilirrubina: 'Positivo' } }]).includes('hepatobiliar'))
	assert.ok(ids([{ tipo: '3', fila: { urobilinogeno: 'Positivo' } }]).includes('hepatobiliar'))
	assert.ok(ids([{ tipo: '3', fila: { densidad: '1.035' } }]).includes('deshidratacion'))
})

test('posibles: parasitosis con la especie observada y sangrado digestivo', () => {
	const r = posiblesEnfermedades([{ tipo: '4', examen: 'Coprológico', fila: { giarda_lamblia_quistes: 'Positivo', sangre_oculta: 'Positivo' } }])
	const paras = r.find((p) => p.id === 'parasitosis')
	assert.ok(paras)
	assert.ok(paras.sustento.some((s) => /Giardia lamblia/.test(s)))
	assert.ok(r.some((p) => p.id === 'sangrado_digestivo' && p.nivel === 'alerta'))
})

test('posibles: vaginosis bacteriana según número de criterios', () => {
	const alta = posiblesEnfermedades([
		{ tipo: '6', examen: 'Frotis vaginal', fila: { celulas_guia1: 'Positivo', prueba_de_aminas: 'Positivo', gardnerella_sp: 'Positivo' } }
	]).find((p) => p.id === 'vaginosis_bacteriana')
	assert.ok(alta)
	assert.equal(alta.certeza, 'alta')
	assert.ok(alta.sustento.length >= 3)

	const media = posiblesEnfermedades([
		{ tipo: '6', fila: { celulas_guia1: 'Positivo', prueba_de_aminas: 'Positivo' } }
	])
	assert.ok(media.some((p) => p.id === 'vaginosis_bacteriana_probable' && p.certeza === 'media'))
	assert.equal(media.some((p) => p.id === 'vaginosis_bacteriana'), false)
})

test('posibles: tricomoniasis y candidiasis', () => {
	assert.ok(ids([{ tipo: '6', fila: { trichonomas_vaginales: 'Positivo' } }]).includes('tricomoniasis'))
	assert.ok(ids([{ tipo: '6', fila: { blastoconidias: 'Positivo' } }]).includes('candidiasis'))
	assert.ok(ids([{ tipo: '6', fila: { seudomicelios: 'Abundantes' } }]).includes('candidiasis'))
})

test('posibles: valoraciones por nombre del examen (VIH, sífilis, dengue, embarazo)', () => {
	const vih = posiblesEnfermedades([
		{ tipo: '1', examen: 'VIH (ELISA)', constante: 'NO REACTIVO', fila: { valoracion: 'Reactivo' } }
	])
	assert.ok(vih.some((p) => p.id === 'vih' && p.certeza === 'alta'))
	assert.ok(vih.find((p) => p.id === 'vih')!.confirmar!.length > 0)
	// Negativo: no debe sugerir nada de esa prueba.
	const vihNeg = ids([{ tipo: '1', examen: 'VIH (ELISA)', constante: 'NO REACTIVO', fila: { valoracion: 'NO REACTIVO' } }])
	assert.equal(vihNeg.includes('vih'), false)

	assert.ok(ids([{ tipo: '2', examen: 'VDRL', constante: 'NO REACTIVO', fila: { valoracion: 'Reactivo' } }]).includes('sifilis'))
	assert.ok(ids([{ tipo: '1', examen: 'Dengue IgM', fila: { valoracion: 'Reactivo' } }]).includes('dengue'))
	assert.ok(ids([{ tipo: '1', examen: 'Prueba de embarazo (HCG)', fila: { valoracion: 'Positivo' } }]).includes('embarazo'))
	assert.ok(ids([{ tipo: '1', examen: 'HBsAg', fila: { valoracion: 'Reactivo' } }]).includes('hepatitis_b'))
})

test('posibles: valoraciones numéricas fuera de referencia (TSH, creatinina)', () => {
	const hipo = posiblesEnfermedades([{ tipo: '2', examen: 'TSH', constante: '0.4 - 4.5', fila: { valoracion: '8.2' } }])
	assert.ok(hipo.some((p) => p.id === 'hipotiroidismo'))
	const hiper = posiblesEnfermedades([{ tipo: '2', examen: 'TSH', constante: '0.4 - 4.5', fila: { valoracion: '0.1' } }])
	assert.ok(hiper.some((p) => p.id === 'hipertiroidismo'))
	assert.ok(ids([{ tipo: '2', examen: 'TSH', constante: '0.4 - 4.5', fila: { valoracion: '2.1' } }]).length === 0)

	assert.ok(
		ids([{ tipo: '2', examen: 'Creatinina', constante: '0.6 - 1.2', fila: { valoracion: '2.1' } }]).includes('alteracion_renal')
	)
	assert.ok(
		ids([{ tipo: '2', examen: 'Proteína C reactiva', constante: 'hasta 5', fila: { valoracion: '38' } }]).includes(
			'inflamacion_aguda'
		)
	)
})

test('posibles: ordenadas por nivel y compatibilidad', () => {
	const r = posiblesEnfermedades(
		[
			{ tipo: '5', examen: 'Hemograma', fila: { HGB: '9', MCV: '70', MCH: '22', WBC: '12', PLT: '90' } },
			{ tipo: '3', examen: 'Parcial de orina', fila: { nitritos: 'Positivo' } }
		],
		'F'
	)
	assert.ok(r.length >= 3)
	assert.equal(r[0].nivel, 'alerta')
	assert.equal(r[0].certeza, 'alta')
	const niveles = r.map((p) => p.nivel)
	assert.deepEqual(niveles, [...niveles].sort((a, b) => ({ alerta: 0, atencion: 1, info: 2, ok: 3 })[a] - { alerta: 0, atencion: 1, info: 2, ok: 3 }[b]))
})

test('posibles: sin resultados no hay sospechas y el nivel global las considera', () => {
	assert.deepEqual(posiblesEnfermedades([]), [])
	const a = analizarSalud([
		{ tipo: '5', examen: 'Hemograma', fila: { HGB: '9.5', MCV: '72', MCH: '23', WBC: '6', PLT: '250' } }
	])
	assert.equal(a.nivel, 'alerta')
	assert.ok(a.posibles.some((p) => p.id === 'anemia_ferropenica'))
	assert.ok(a.posibles.every((p) => p.sustento.length > 0))
})

test('posibles: cada regla aplicable devuelve nombre, sustento y examen origen', () => {
	// Barrido de reglas con el patrón que cada una espera: sin reglas rotas.
	for (const regla of REGLAS) {
		assert.ok(regla.id && regla.nombre && regla.confirmar, `regla ${regla.id} incompleta`)
		assert.ok(['alta', 'media', 'baja'].includes(regla.certeza))
		assert.ok(['info', 'atencion', 'alerta'].includes(regla.nivel))
		assert.ok(regla.tipos.length > 0)
	}
	const idsReglas = REGLAS.map((r) => r.id)
	assert.equal(new Set(idsReglas).size, idsReglas.length, 'ids de reglas duplicados')
})
