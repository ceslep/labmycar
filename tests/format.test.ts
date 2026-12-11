import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generoCodigo } from '../src/lib/utils/format.ts'
import { claseIconoGenero, iconoGenero } from '../src/lib/ui/genero.ts'

test('generoCodigo: normaliza los valores de paciente.genero', () => {
	assert.equal(generoCodigo('F'), 'F')
	assert.equal(generoCodigo('f'), 'F')
	assert.equal(generoCodigo('Femenino'), 'F')
	assert.equal(generoCodigo('MUJER'), 'F')
	assert.equal(generoCodigo('M'), 'M')
	assert.equal(generoCodigo('Masculino'), 'M')
	assert.equal(generoCodigo('hombre'), 'M')
	// Sin dato o valores no reconocidos.
	assert.equal(generoCodigo(''), '')
	assert.equal(generoCodigo('   '), '')
	assert.equal(generoCodigo(null), '')
	assert.equal(generoCodigo(undefined), '')
	assert.equal(generoCodigo('X'), '')
})

test('iconoGenero: elige el icono thiings según el género', () => {
	assert.deepEqual(iconoGenero('F'), { thing: 'woman', titulo: 'Femenino' })
	assert.deepEqual(iconoGenero('Femenino'), { thing: 'woman', titulo: 'Femenino' })
	assert.deepEqual(iconoGenero('M'), { thing: 'man', titulo: 'Masculino' })
	assert.deepEqual(iconoGenero('Masculino'), { thing: 'man', titulo: 'Masculino' })
	// Sin dato → icono genérico, atenuado.
	assert.deepEqual(iconoGenero(''), { thing: 'patient', titulo: 'Género no registrado' })
	assert.deepEqual(iconoGenero(null), { thing: 'patient', titulo: 'Género no registrado' })
	assert.equal(claseIconoGenero('F'), 'drop-shadow-sm')
	assert.equal(claseIconoGenero('M'), 'drop-shadow-sm')
	assert.equal(claseIconoGenero(''), 'opacity-40 saturate-50')
})
