import { test } from 'node:test'
import assert from 'node:assert/strict'

/**
 * Simulación fiel de la lógica corregida de libphp/guardarExamenes.php
 * (sin BD): asegura que el algoritmo produce exactamente una fila por examen
 * seleccionado, nunca borra ni duplica los ya realizados ('S') y elimina los
 * pendientes deseleccionados. El comportamiento real se verifica en el
 * endpoint PHP de producción; aquí se fija el contrato del algoritmo.
 */

type Fila = { codexamen: string; identificacion: string; fecha: string; realizado: string | null; entidad: string | null }

const ID = 'TEST-001'
const FECHA = '2026-01-15'

function aplicarGuardar(
	filas: Fila[],
	cods: string[],
	entidad = '',
	aplicarRealizados = false
): Fila[] {
	const seleccion = new Set(cods)
	// El endpoint recorta la entidad (trim) antes de guardarla.
	const ent = String(entidad ?? '').trim()
	let salida: Fila[] = filas.filter((f) => !(f.identificacion === ID && f.fecha === FECHA && f.realizado !== 'S'))
	// Para cada seleccionado sin fila 'S' existente se inserta un pendiente con la entidad indicada.
	const hayS = new Set(filas.filter((f) => f.identificacion === ID && f.fecha === FECHA && f.realizado === 'S').map((f) => f.codexamen))
	for (const code of cods) {
		if (!hayS.has(code)) {
			salida.push({ codexamen: code, identificacion: ID, fecha: FECHA, realizado: null, entidad: ent === '' ? null : ent })
		}
	}
	// La entidad también puede aplicarse a los ya emitidos de esa fecha.
	if (aplicarRealizados) {
		salida = salida.map((f) =>
			f.identificacion === ID && f.fecha === FECHA && f.realizado === 'S' ? { ...f, entidad: ent === '' ? null : ent } : f
		)
	}
	void seleccion
	return salida
}

const estado = (filas: Fila[]) =>
	filas.filter((f) => f.identificacion === ID && f.fecha === FECHA)

test('guarda todos los exámenes seleccionados (3 de 3)', () => {
	const filas = aplicarGuardar([], ['A1', 'B2', 'C3'])
	const e = estado(filas)
	assert.equal(e.length, 3, 'deben guardarse los 3 exámenes')
	assert.deepEqual(
		e.map((f) => f.codexamen).sort(),
		['A1', 'B2', 'C3']
	)
})

test('re-guardar la misma selección NO duplica', () => {
	let filas = aplicarGuardar([], ['A1', 'B2', 'C3'])
	filas = aplicarGuardar(filas, ['A1', 'B2', 'C3'])
	assert.equal(estado(filas).length, 3)
})

test('un examen ya realizado (S) se conserva y no se duplica al reasignar', () => {
	let filas = aplicarGuardar([], ['A1', 'B2'])
	// Marcar A1 como realizado
	filas = filas.map((f) => (f.codexamen === 'A1' ? { ...f, realizado: 'S' } : f))
	// Reasignar A1+B2
	filas = aplicarGuardar(filas, ['A1', 'B2'])
	const e = estado(filas)
	assert.equal(e.filter((f) => f.codexamen === 'A1').length, 1, 'A1 no se duplica')
	assert.equal(e.find((f) => f.codexamen === 'A1')!.realizado, 'S', 'A1 sigue realizado')
	assert.equal(e.filter((f) => f.codexamen === 'B2').length, 1)
})

test('al deseleccionar un examen pendiente se elimina; los realizados permanecen', () => {
	let filas = aplicarGuardar([], ['A1', 'B2', 'C3'])
	// Marcar B2 como realizado y luego guardar solo A1
	filas = filas.map((f) => (f.codexamen === 'B2' ? { ...f, realizado: 'S' } : f))
	filas = aplicarGuardar(filas, ['A1'])
	const e = estado(filas)
	assert.deepEqual(
		e.map((f) => f.codexamen).sort(),
		['A1', 'B2'],
		'C3 (pendiente) se elimina; B2 (realizado) se conserva aunque no esté seleccionado'
	)
	assert.equal(e.find((f) => f.codexamen === 'B2')!.realizado, 'S')
})

// ---------------------------------------------------------------------------
// Entidad con la que se asignan los exámenes (confirmación en «Asignar exámenes»)
// ---------------------------------------------------------------------------

test('la entidad confirmada se guarda en cada examen asignado', () => {
	const filas = aplicarGuardar([], ['A1', 'B2'], 'EPS SALUD')
	assert.deepEqual(
		estado(filas).map((f) => f.entidad),
		['EPS SALUD', 'EPS SALUD']
	)
})

test('entidad vacía o solo espacios se guarda como NULL (sin entidad)', () => {
	const filas = aplicarGuardar([], ['A1'], '')
	assert.equal(estado(filas)[0].entidad, null)
	const conEspacios = aplicarGuardar([], ['A2'], '   ')
	assert.equal(estado(conEspacios).find((f) => f.codexamen === 'A2')!.entidad, null)
})

test('cambiar la entidad en una reasignación actualiza los pendientes y respeta los realizados', () => {
	let filas = aplicarGuardar([], ['A1', 'B2'], 'EPS VIEJA')
	filas = filas.map((f) => (f.codexamen === 'A1' ? { ...f, realizado: 'S' } : f))
	// Reasignar con otra entidad (sin aplicar a los realizados).
	filas = aplicarGuardar(filas, ['A1', 'B2'], 'EPS NUEVA')
	const e = estado(filas)
	assert.equal(e.find((f) => f.codexamen === 'A1')!.entidad, 'EPS VIEJA', 'el emitido conserva su entidad')
	assert.equal(e.find((f) => f.codexamen === 'B2')!.entidad, 'EPS NUEVA', 'el pendiente toma la nueva')
})

test('con «aplicar también a los ya realizados» el emitido también cambia', () => {
	let filas = aplicarGuardar([], ['A1', 'B2'], 'EPS VIEJA')
	filas = filas.map((f) => (f.codexamen === 'A1' ? { ...f, realizado: 'S' } : f))
	filas = aplicarGuardar(filas, ['A1', 'B2'], 'EPS NUEVA', true)
	const e = estado(filas)
	assert.equal(e.find((f) => f.codexamen === 'A1')!.entidad, 'EPS NUEVA')
	assert.equal(e.find((f) => f.codexamen === 'B2')!.entidad, 'EPS NUEVA')
	assert.equal(e.filter((f) => f.codexamen === 'A1').length, 1, 'no se duplica el emitido')
})
