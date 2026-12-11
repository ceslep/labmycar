import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
	chipsEntidades,
	csvDetalle,
	csvResumen,
	desglosePorTipo,
	entidadesSugeridas,
	esEntidadNumerica,
	etiquetaEntidad,
	facetaEfectiva,
	filasInforme,
	tasaRealizacion,
	textoPeriodo,
	totalFaceta,
	totalesInforme
} from '../src/lib/entidades/resumen.ts'
import { PRESETS, etiquetaRango, rangoPreset } from '../src/lib/entidades/filtros.ts'

const HOY = '2026-03-15'

test('rangoPreset: hoy, ayer y ventanas móviles', () => {
	assert.deepEqual(rangoPreset('hoy', HOY), { desde: '2026-03-15', hasta: '2026-03-15' })
	assert.deepEqual(rangoPreset('ayer', HOY), { desde: '2026-03-14', hasta: '2026-03-14' })
	assert.deepEqual(rangoPreset('7d', HOY), { desde: '2026-03-09', hasta: '2026-03-15' })
	assert.deepEqual(rangoPreset('30d', HOY), { desde: '2026-02-14', hasta: '2026-03-15' })
})

test('rangoPreset: mes actual, mes anterior (con febrero) y año', () => {
	assert.deepEqual(rangoPreset('mes', HOY), { desde: '2026-03-01', hasta: '2026-03-31' })
	assert.deepEqual(rangoPreset('mes-anterior', HOY), { desde: '2026-02-01', hasta: '2026-02-28' })
	// Cambio de año: en enero el mes anterior es diciembre del año previo.
	assert.deepEqual(rangoPreset('mes-anterior', '2026-01-10'), { desde: '2025-12-01', hasta: '2025-12-31' })
	// Año bisiesto.
	assert.deepEqual(rangoPreset('mes', '2024-02-05'), { desde: '2024-02-01', hasta: '2024-02-29' })
	assert.deepEqual(rangoPreset('ano', HOY), { desde: '2026-01-01', hasta: '2026-12-31' })
	assert.deepEqual(rangoPreset('todo', HOY), { desde: '', hasta: '' })
})

test('etiquetaRango: reconoce el preset aplicado o muestra el rango libre', () => {
	assert.equal(etiquetaRango('2026-03-01', '2026-03-31', HOY), 'Mes actual')
	assert.equal(etiquetaRango('', '', HOY), 'Todo el historial')
	assert.equal(etiquetaRango('2026-01-05', '2026-01-09', HOY), '2026-01-05 a 2026-01-09')
	assert.equal(etiquetaRango('2026-01-05', '', HOY), 'desde 2026-01-05')
	assert.equal(etiquetaRango('', '2026-01-09', HOY), 'hasta 2026-01-09')
	assert.ok(PRESETS.length >= 8)
})

test('etiquetaEntidad: vacío o nulo es «Sin entidad»', () => {
	assert.equal(etiquetaEntidad('EPS SALUD'), 'EPS SALUD')
	assert.equal(etiquetaEntidad('  '), 'Sin entidad')
	assert.equal(etiquetaEntidad(''), 'Sin entidad')
	assert.equal(etiquetaEntidad(null), 'Sin entidad')
	assert.equal(etiquetaEntidad(undefined), 'Sin entidad')
})

test('filasInforme / totalesInforme / tasaRealizacion', () => {
	const filas = filasInforme([
		{ entidad: 'EPS A', examenes: 10, realizados: 8, pendientes: 2, pacientes: 4, visitas: 5, tasa: 80, primera: '2026-03-01', ultima: '2026-03-10' },
		{ entidad: '', examenes: 5, realizados: 1, pendientes: 4, pacientes: 3, visitas: 3, tasa: 20, primera: '2026-03-02', ultima: '2026-03-09' }
	])
	assert.equal(filas[0].etiqueta, 'EPS A')
	assert.equal(filas[1].etiqueta, 'Sin entidad')
	assert.deepEqual(totalesInforme(filas), { examenes: 15, realizados: 9, pendientes: 6 })
	assert.equal(tasaRealizacion({ examenes: 15, realizados: 9 }), 60)
	assert.equal(tasaRealizacion({ examenes: 0, realizados: 0 }), 0)
	assert.equal(tasaRealizacion(null), 0)
})

test('textoPeriodo: rangos y extremos abiertos', () => {
	assert.equal(textoPeriodo('2026-03-01', '2026-03-31'), '01/03/2026 a 31/03/2026')
	assert.equal(textoPeriodo('2026-03-01', ''), 'desde 01/03/2026')
	assert.equal(textoPeriodo('', '2026-03-31'), 'hasta 31/03/2026')
	assert.equal(textoPeriodo('', ''), 'todo el historial')
})

test('csvDetalle: cabeceras, etiqueta de sin entidad y comillas cuando hace falta', () => {
	const csv = csvDetalle([
		{ entidad: '', identificacion: '123', paciente: 'PEREZ, ANA', fecha: '2026-03-10', codexamen: 'HEM', examen: 'Hemograma', realizado: 'S' },
		{ entidad: 'EPS;X', identificacion: '456', paciente: 'DIAZ "LUIS"', fecha: '2026-03-11', codexamen: 'ORI', examen: 'Parcial de orina', realizado: '' }
	])
	const lineas = csv.split('\r\n')
	assert.equal(lineas[0], 'Entidad;Identificacion;Paciente;Fecha;Codigo;Examen;Estado')
	assert.equal(lineas[1], 'Sin entidad;123;PEREZ, ANA;2026-03-10;HEM;Hemograma;Realizado')
	// Valores con ; o " se entrecomillan y las comillas se duplican.
	assert.ok(lineas[2].startsWith('"EPS;X";456;"DIAZ ""LUIS""";2026-03-11;ORI;Parcial de orina;Pendiente'))
})

test('csvResumen: incluye totales por entidad', () => {
	const csv = csvResumen(
		filasInforme([
			{ entidad: 'EPS A', examenes: 10, realizados: 8, pendientes: 2, pacientes: 4, visitas: 5, tasa: 80, primera: '2026-03-01', ultima: '2026-03-10' }
		])
	)
	const lineas = csv.split('\r\n')
	assert.equal(
		lineas[0],
		'Entidad;Examenes;Realizados;Pendientes;% Realizacion;Pacientes;Visitas;Primera;Ultima'
	)
	assert.equal(lineas[1], 'EPS A;10;8;2;80;4;5;2026-03-01;2026-03-10')
	assert.equal(csvResumen([]).split('\r\n').length, 1)
})

test('desglosePorTipo: matriz entidad × tipo con totales', () => {	const d = desglosePorTipo([
		{ entidad: 'EPS A', tipo: 'Hemograma', total: 4 },
		{ entidad: 'EPS A', tipo: 'Parcial de Orina', total: 2 },
		{ entidad: 'EPS B', tipo: 'Hemograma', total: 3 },
		{ entidad: '', tipo: 'Hemograma', total: 1 }
	])
	assert.deepEqual(d.entidades, ['EPS A', 'EPS B', 'Sin entidad'])
	assert.deepEqual(d.tipos, ['Hemograma', 'Parcial de Orina'])
	assert.equal(d.valor('EPS A', 'Hemograma'), 4)
	assert.equal(d.valor('EPS B', 'Parcial de Orina'), 0)
	assert.equal(d.valor('Sin entidad', 'Hemograma'), 1)
	assert.equal(d.entidades.reduce((s, en) => s + d.tipos.reduce((s2, t) => s2 + d.valor(en, t), 0), 0), 10)
})

test('chipsEntidades: «ENTIDAD (n)» solo con exámenes en el rango, ordenados por conteo', () => {
	const faceta = [
		{ entidad: 'EPS SALUD', total: 12 },
		{ entidad: 'PARTICULAR', total: 7 },
		{ entidad: 'EPS VIDA', total: 0 },
		{ entidad: '', total: 3 }
	]
	const chips = chipsEntidades(faceta, [])
	// Las de 0 no aparecen.
	assert.deepEqual(
		chips.map((c) => `${c.etiqueta} (${c.total})`),
		['EPS SALUD (12)', 'PARTICULAR (7)', 'Sin entidad (3)']
	)
	assert.equal(chips.every((c) => !c.activo), true)
	// La de 0 sí aparece si está marcada (para poder desmarcarla).
	const conCero = chipsEntidades(faceta, ['EPS VIDA'])
	assert.ok(conCero.some((c) => c.etiqueta === 'EPS VIDA' && c.total === 0 && c.activo))
	// Y una marcada que ya no está en la faceta (cambiaron las fechas) se mantiene visible.
	const ausente = chipsEntidades(faceta, ['EPS NUEVA'])
	assert.ok(ausente.some((c) => c.etiqueta === 'EPS NUEVA' && c.total === 0 && c.activo))
	assert.deepEqual(chipsEntidades(null, []).length, 0)
	assert.deepEqual(chipsEntidades([], []).length, 0)
})

test('totalFaceta: suma de los conteos del rango (chip «Todas»)', () => {
	assert.equal(totalFaceta([{ entidad: 'A', total: 12 }, { entidad: 'B', total: 7 }, { entidad: '', total: 3 }]), 22)
	assert.equal(totalFaceta([]), 0)
	assert.equal(totalFaceta(null), 0)
})

test('facetaEfectiva: usa la faceta del servidor y cae al resumen si aún no llega', () => {
	const conFaceta = facetaEfectiva({
		faceta: [{ entidad: 'EPS SALUD', total: 12 }, { entidad: 'EPS VIDA', total: 0 }],
		resumen: [{ entidad: 'OTRA', examenes: 5 } as never]
	})
	// Se descartan los ceros de la faceta.
	assert.deepEqual(conFaceta, [{ entidad: 'EPS SALUD', total: 12 }])

	const sinFaceta = facetaEfectiva({
		faceta: [],
		resumen: [
			{ entidad: 'EPS SALUD', examenes: 4 } as never,
			{ entidad: '', examenes: 2 } as never
		]
	})
	assert.deepEqual(sinFaceta, [
		{ entidad: 'EPS SALUD', total: 4 },
		{ entidad: '', total: 2 }
	])
	assert.deepEqual(facetaEfectiva({}), [])
})

// ---------------------------------------------------------------------------
// Sugerencias: se descartan los «nombres» de entidad que son solo números
// ---------------------------------------------------------------------------

test('esEntidadNumerica: detecta valores de relleno numéricos', () => {
	assert.equal(esEntidadNumerica('0'), true)
	assert.equal(esEntidadNumerica('001'), true)
	assert.equal(esEntidadNumerica('12'), true)
	assert.equal(esEntidadNumerica(' 123 '), true)
	assert.equal(esEntidadNumerica('1.5'), true)
	assert.equal(esEntidadNumerica('0-0'), true)
	// Con letras se conserva (aunque lleve números).
	assert.equal(esEntidadNumerica('EPS 1'), false)
	assert.equal(esEntidadNumerica('S.A.S 2026'), false)
	assert.equal(esEntidadNumerica('PARTICULAR'), false)
	// Vacío no es «numérico» (se filtra aparte como «sin entidad»).
	assert.equal(esEntidadNumerica(''), false)
	assert.equal(esEntidadNumerica('   '), false)
	assert.equal(esEntidadNumerica(null), false)
	assert.equal(esEntidadNumerica(undefined), false)
})

test('entidadesSugeridas: quita vacíos, numéricos y duplicados', () => {
	assert.deepEqual(
		entidadesSugeridas(['EPS SALUD', '0', '', '  ', 'PARTICULAR', '123', 'EPS SALUD', 'EPS 1']),
		['EPS SALUD', 'PARTICULAR', 'EPS 1']
	)
	assert.deepEqual(entidadesSugeridas(['0', '99']), [])
	assert.deepEqual(entidadesSugeridas(null), [])
	assert.deepEqual(entidadesSugeridas(undefined), [])
})

test('chipsEntidades: no ofrece chips de nombres numéricos (salvo si están marcados)', () => {
	const faceta = [
		{ entidad: 'EPS SALUD', total: 5 },
		{ entidad: '0', total: 9 },
		{ entidad: '123', total: 2 }
	]
	const chips = chipsEntidades(faceta, [])
	assert.deepEqual(
		chips.map((c) => c.etiqueta),
		['EPS SALUD']
	)
	// Si el usuario ya lo tenía marcado, sigue visible para poder desmarcarlo.
	const marcado = chipsEntidades(faceta, ['0'])
	assert.ok(marcado.some((c) => c.entidad === '0' && c.activo))
	assert.equal(marcado.some((c) => c.entidad === '123'), false)
})
