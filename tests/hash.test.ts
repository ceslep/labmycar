import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hashCon, partirHash } from '../src/lib/utils/hash.ts'

test('partirHash: ruta simple sin consulta', () => {
	assert.deepEqual(partirHash('#/configuracion'), { ruta: '/configuracion', query: {} })
	assert.deepEqual(partirHash('/inicio'), { ruta: '/inicio', query: {} })
	// Hash vacío o ausente → login.
	assert.deepEqual(partirHash(''), { ruta: '/login', query: {} })
	assert.deepEqual(partirHash('#'), { ruta: '/login', query: {} })
	assert.deepEqual(partirHash(null), { ruta: '/login', query: {} })
	assert.deepEqual(partirHash(undefined), { ruta: '/login', query: {} })
})

test('partirHash: consulta con uno y varios parámetros', () => {
	assert.deepEqual(partirHash('#/pacientes/nuevo?id=123'), {
		ruta: '/pacientes/nuevo',
		query: { id: '123' }
	})
	assert.deepEqual(partirHash('#/pacientes/nuevo?id=123&volver=crear-examen&fecha=2026-03-15'), {
		ruta: '/pacientes/nuevo',
		query: { id: '123', volver: 'crear-examen', fecha: '2026-03-15' }
	})
})

test('partirHash: decodifica valores y conserva el último repetido', () => {
	assert.deepEqual(partirHash('#/paciente/10%2F20/examenes'), { ruta: '/paciente/10%2F20/examenes', query: {} })
	assert.deepEqual(partirHash('#/crear-examen?id=AB%2012'), { ruta: '/crear-examen', query: { id: 'AB 12' } })
	assert.deepEqual(partirHash('#/x?a=1&a=2'), { ruta: '/x', query: { a: '2' } })
	// Un `?` sin parámetros no rompe la ruta.
	assert.deepEqual(partirHash('#/x?'), { ruta: '/x', query: {} })
})

test('hashCon: construye la ruta con consulta y omite vacíos', () => {
	assert.equal(hashCon('/pacientes/nuevo', { id: '123', volver: 'crear-examen' }), '/pacientes/nuevo?id=123&volver=crear-examen')
	assert.equal(hashCon('/pacientes/nuevo', { id: '123', fecha: '', volver: undefined }), '/pacientes/nuevo?id=123')
	assert.equal(hashCon('/inicio'), '/inicio')
	assert.equal(hashCon('/pacientes/nuevo', { id: 'AB 12' }), '/pacientes/nuevo?id=AB+12')
})

test('ida y vuelta: partirHash(hashCon(...)) devuelve la misma consulta', () => {
	const hash = hashCon('/crear-examen', { id: '1098765432', fecha: '2026-03-15' })
	assert.deepEqual(partirHash('#' + hash), {
		ruta: '/crear-examen',
		query: { id: '1098765432', fecha: '2026-03-15' }
	})
})
