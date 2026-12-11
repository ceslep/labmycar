import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
	firmaActivaParaFecha,
	huecosCobertura,
	periodoInvalido,
	periodosSolapados,
	textoPeriodo,
	validarFirmas,
	type FirmaActiva
} from '../src/lib/reportes/firma.ts'

const diana: FirmaActiva = { nombre: 'DIANA:T.P. 00897', periodos: [{ desde: '2026-04-22', hasta: '2026-12-31' }] }
const ana: FirmaActiva = { nombre: 'ANA MARIA R', periodos: [{ desde: '2026-01-21', hasta: '2026-04-17' }] }

test('firmaActivaParaFecha: elige la firma dentro de su periodo', () => {
	assert.equal(firmaActivaParaFecha([ana, diana], '2026-06-15'), diana)
	assert.equal(firmaActivaParaFecha([ana, diana], '2026-03-01'), ana)
})

test('firmaActivaParaFecha: respeta límites inclusive (desde/hasta)', () => {
	assert.equal(firmaActivaParaFecha([diana], '2026-04-22'), diana)
	assert.equal(firmaActivaParaFecha([diana], '2026-12-31'), diana)
	assert.equal(firmaActivaParaFecha([diana], '2026-04-21'), null)
	assert.equal(firmaActivaParaFecha([diana], '2027-01-01'), null)
})

test('firmaActivaParaFecha: sin periodos siempre activa; vacío/lista nula → null', () => {
	const sinPeriodos: FirmaActiva = { nombre: 'SIEMPRE' }
	assert.equal(firmaActivaParaFecha([sinPeriodos], '2030-01-01'), sinPeriodos)
	assert.equal(firmaActivaParaFecha([], '2026-01-01'), null)
	assert.equal(firmaActivaParaFecha(null, '2026-01-01'), null)
	assert.equal(firmaActivaParaFecha(undefined, '2026-01-01'), null)
})

test('firmaActivaParaFecha: fecha inválida o ausente → null', () => {
	assert.equal(firmaActivaParaFecha([diana], undefined), null)
	assert.equal(firmaActivaParaFecha([diana], 'no-es-fecha'), null)
})

test('firmaActivaParaFecha: acepta fechas con hora (usa solo YYYY-MM-DD)', () => {
	assert.equal(firmaActivaParaFecha([diana], '2026-05-01 08:30:00'), diana)
})

// ---------------------------------------------------------------------------
// Reglas de autoría (tab Firmas de Configuración): los periodos no se solapan
// ---------------------------------------------------------------------------

test('periodosSolapados: límites inclusive y periodos abiertos', () => {
	assert.equal(periodosSolapados({ desde: '2026-01-01', hasta: '2026-04-17' }, { desde: '2026-04-17', hasta: '2026-12-31' }), true)
	assert.equal(periodosSolapados({ desde: '2026-01-01', hasta: '2026-04-17' }, { desde: '2026-04-18', hasta: '2026-12-31' }), false)
	assert.equal(periodosSolapados({ desde: '2026-06-01', hasta: '' }, { desde: '2027-01-01', hasta: '' }), true)
	assert.equal(periodosSolapados({ desde: '', hasta: '2026-01-31' }, { desde: '2026-02-01', hasta: '' }), false)
})

test('validarFirmas: lista coherente (adyacente, sin huecos ni solapes) no da problemas', () => {
	assert.deepEqual(validarFirmas([ana, diana]), [])
})

test('validarFirmas: detecta el solape entre dos bacteriólogos', () => {
	const b: FirmaActiva = { nombre: 'B:T.P. 1', periodos: [{ desde: '2026-04-17', hasta: '2026-12-31' }] }
	const p = validarFirmas([ana, b])
	assert.equal(p.length, 1)
	assert.match(p[0], /se solapan/)
})

test('validarFirmas: detecta el solape dentro de la misma firma', () => {
	const f: FirmaActiva = {
		nombre: 'A',
		periodos: [
			{ desde: '2026-01-01', hasta: '2026-06-30' },
			{ desde: '2026-06-01', hasta: '2026-12-31' }
		]
	}
	assert.match(validarFirmas([f])[0], /se solapan/)
})

test('validarFirmas: una firma sin periodos solo vale si es la única', () => {
	assert.deepEqual(validarFirmas([{ nombre: 'SOLA' }]), [])
	assert.match(validarFirmas([{ nombre: 'SOLA' }, ana])[0], /activa en todas las fechas/)
})

test('validarFirmas: fechas inválidas, invertidas y nombre vacío', () => {
	const malas = validarFirmas([
		{ nombre: '', periodos: [{ desde: '2026-02-01', hasta: '2026-01-01' }] },
		{ nombre: 'B', periodos: [{ desde: 'ayer', hasta: '2026-05-01' }] }
	])
	assert.ok(malas.some((m) => /no tiene nombre/.test(m)))
	assert.ok(malas.some((m) => /termina antes de empezar/.test(m)))
	assert.ok(malas.some((m) => /no es válida/.test(m)))
})

test('validarFirmas: hueco entre periodos es válido (solo informativo)', () => {
	const b: FirmaActiva = { nombre: 'B:T.P. 1', periodos: [{ desde: '2026-05-01', hasta: '2026-12-31' }] }
	assert.deepEqual(validarFirmas([ana, b]), [])
	assert.deepEqual(huecosCobertura([ana, b]), [{ desde: '2026-04-18', hasta: '2026-04-30' }])
	assert.deepEqual(huecosCobertura([ana, diana]), [{ desde: '2026-04-18', hasta: '2026-04-21' }])
	assert.deepEqual(huecosCobertura([{ nombre: 'SIEMPRE' }]), [])
})

test('periodoInvalido/textoPeriodo: detecta el "..." que rompía los reportes', () => {
	const malo = { desde: '2026-04-22', hasta: '...' }
	assert.equal(periodoInvalido(malo), true)
	assert.equal(textoPeriodo(malo), 'desde 2026-04-22 (fecha inválida: ...)')
	assert.equal(periodoInvalido({ desde: '2026-04-22', hasta: '' }), false)
	assert.equal(textoPeriodo({ desde: '2026-04-22', hasta: '' }), 'desde 2026-04-22')
	assert.equal(textoPeriodo({ desde: '', hasta: '2026-04-22' }), 'hasta 2026-04-22')
	assert.equal(textoPeriodo({}), 'sin fechas')
	// Un periodo con fecha ilegible no se puede guardar (queda abierto y la firma saldría mal).
	assert.ok(validarFirmas([{ nombre: 'A', periodos: [malo] }]).some((m) => /no es válida/.test(m)))
	// Pero al imprimir se interpreta como periodo abierto (mismo criterio que el servidor).
	assert.equal(firmaActivaParaFecha([{ nombre: 'A', periodos: [malo] }], '2026-09-15')?.nombre, 'A')
	assert.equal(firmaActivaParaFecha([{ nombre: 'A', periodos: [{ desde: '...', hasta: '...' }] }], '2026-09-15')?.nombre, 'A')
	// Fecha invertida: no cubre nada (ni en el sistema ni en el servidor).
	assert.equal(firmaActivaParaFecha([{ nombre: 'A', periodos: [{ desde: '2026-05-01', hasta: '2026-04-01' }] }], '2026-04-15'), null)
})

test('firmaActivaParaFecha: el último día del periodo también con hora en la fecha', () => {
	assert.equal(firmaActivaParaFecha([ana], '2026-04-17 10:30:00'), ana)
	assert.equal(firmaActivaParaFecha([diana], '2026-04-22 00:00:01'), diana)
})

test('firmas.json del servidor: periodos inequívocos', () => {
	const json = JSON.parse(readFileSync(new URL('../libphp/printphp/firmas.json', import.meta.url), 'utf8')) as FirmaActiva[]
	assert.ok(json.length > 0)
	assert.deepEqual(validarFirmas(json), [])
	for (const f of json) assert.ok(f.nombre.trim().length > 0)
})
