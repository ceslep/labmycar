import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
	cobertura,
	csvDetalleInsumos,
	csvPorExamen,
	csvPorInsumo,
	csvSinReceta,
	formatearCantidad,
	formatearMoneda,
	gastoPromedio,
	nombreArchivo,
	porcentaje,
	resumenGasto
} from '../src/lib/insumos/calc.ts'
import type { ExamenConsumo, FilaDetalleInsumo, InsumoConsumido, TotalesInsumos } from '../src/lib/api/insumos.ts'

const insumo = (p: Partial<InsumoConsumido>): InsumoConsumido => ({
	insumo_id: 1,
	nombre: 'Insumo',
	unidad: 'unidad',
	costo_unitario: 1,
	cantidad: 0,
	costo_total: 0,
	examenes: 0,
	pct: 0,
	...p
})

test('formatearMoneda: pesos con dos decimales y separadores locales', () => {
	assert.equal(formatearMoneda(1234.5), '$ 1.234,50')
	assert.equal(formatearMoneda(0), '$ 0,00')
	assert.equal(formatearMoneda(null), '$ 0,00')
	assert.equal(formatearMoneda(undefined), '$ 0,00')
	assert.equal(formatearMoneda(11.3), '$ 11,30')
})

test('formatearCantidad: sin decimales innecesarios', () => {
	assert.equal(formatearCantidad(7), '7')
	assert.equal(formatearCantidad(1.5), '1,5')
	assert.equal(formatearCantidad(0.25), '0,25')
	assert.equal(formatearCantidad(null), '0')
})

test('porcentaje: parte sobre total con 1 decimal', () => {
	assert.equal(porcentaje(8.4, 11.3), 74.3)
	assert.equal(porcentaje(1, 3), 33.3)
	assert.equal(porcentaje(5, 0), 0)
	assert.equal(porcentaje(0, 10), 0)
})

test('cobertura: % de exámenes con receta (los «sin insumo» no cuentan)', () => {
	const t: Partial<TotalesInsumos> = { con_receta: 4, sin_receta: 2, excluidos: 3 }
	assert.equal(cobertura(t), 66.7)
	assert.equal(cobertura({ con_receta: 5, sin_receta: 0 }), 100)
	assert.equal(cobertura({ con_receta: 0, sin_receta: 0 }), 0)
	assert.equal(cobertura(null), 0)
})

test('gastoPromedio: gasto entre exámenes con receta', () => {
	assert.equal(gastoPromedio({ gasto: 11.3, con_receta: 4 }), 2.83)
	assert.equal(gastoPromedio({ gasto: 10, con_receta: 0 }), 0)
	assert.equal(gastoPromedio(null), 0)
})

test('resumenGasto: total, insumo principal y concentración del 80%', () => {
	const r = resumenGasto([
		insumo({ insumo_id: 1, nombre: 'Guantes', costo_total: 8.4 }),
		insumo({ insumo_id: 2, nombre: 'Tubo', costo_total: 2.4 }),
		insumo({ insumo_id: 3, nombre: 'Reactivo', costo_total: 0.5 })
	])
	assert.equal(r.total, 11.3)
	assert.equal(r.principal?.nombre, 'Guantes')
	// 8.4 (74%) + 2.4 (95%) → 2 insumos cubren el 80%
	assert.equal(r.insumos80, 2)
	assert.deepEqual(resumenGasto([]), { total: 0, principal: null, insumos80: 0 })
	assert.deepEqual(resumenGasto(null), { total: 0, principal: null, insumos80: 0 })
})

test('csvPorInsumo: cabeceras y valores', () => {
	const csv = csvPorInsumo([
		insumo({ nombre: 'Guantes de nitrilo', unidad: 'par', costo_unitario: 1.2, cantidad: 7, costo_total: 8.4, pct: 74.3, examenes: 4 })
	])
	const lineas = csv.split('\r\n')
	assert.equal(lineas[0], 'Insumo;Unidad;Costo unitario;Cantidad;Costo total;% del gasto;Examenes')
	assert.equal(lineas[1], 'Guantes de nitrilo;par;1.2;7;8.4;74.3;4')
	assert.equal(csvPorInsumo([]).split('\r\n').length, 1)
})

test('csvPorExamen y csvSinReceta', () => {
	const ex: ExamenConsumo = { codexamen: 'HEM', examen: 'Hemograma', examenes: 3, lineas: 2, costo_total: 9.6, costo_promedio: 3.2 }
	const csv = csvPorExamen([ex])
	assert.equal(csv.split('\r\n')[0], 'Codigo;Examen;Examenes;Insumos en receta;Costo total;Costo promedio')
	assert.equal(csv.split('\r\n')[1], 'HEM;Hemograma;3;2;9.6;3.2')

	const csv2 = csvSinReceta([{ codexamen: 'TSH', examen: 'Hormona TSH', examenes: 2 }])
	assert.equal(csv2.split('\r\n')[1], 'TSH;Hormona TSH;2')
})

test('csvDetalleInsumos: estado, entidad y marca de sin insumo', () => {
	const f: FilaDetalleInsumo = {
		identificacion: '111',
		fecha: '2026-03-02',
		codexamen: 'HEM',
		realizado: 'S',
		entidad: '',
		examen: 'Hemograma',
		paciente: 'PEREZ, ANA',
		excluido: true,
		motivo: 'Remitido; a foráneo',
		lineas: 2,
		costo: 0
	}
	const csv = csvDetalleInsumos([f])
	const cab = csv.split('\r\n')[0]
	assert.ok(cab.startsWith('Fecha;Identificacion;Paciente;Examen;Codigo;Entidad;Estado;Insumos;Costo estimado;Sin insumo;Motivo'))
	const fila = csv.split('\r\n')[1]
	assert.ok(fila.includes('Sin entidad'))
	assert.ok(fila.includes('Realizado'))
	assert.ok(fila.includes('Si')) // marca de sin insumo
	assert.ok(fila.includes('"Remitido; a foráneo"')) // el ; obliga a entrecomillar
})

test('nombreArchivo: incluye el período', () => {
	assert.equal(nombreArchivo('insumos-consumo', '2026-03-01', '2026-03-31'), 'insumos-consumo-2026-03-01_2026-03-31.csv')
	assert.equal(nombreArchivo('insumos', '', ''), 'insumos-inicio_fin.csv')
})
