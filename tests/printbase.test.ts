import { test } from 'node:test'
import assert from 'node:assert/strict'
import { basePrintphp } from '../src/lib/reportes/printbase.ts'

test('basePrintphp: quita /libphp/ para usar printphp de la raíz', () => {
	assert.equal(basePrintphp('https://mycar.iedeoccidente.com/libphp/'), 'https://mycar.iedeoccidente.com/')
	assert.equal(basePrintphp('https://mycar.iedeoccidente.com/libphp'), 'https://mycar.iedeoccidente.com/')
	assert.equal(basePrintphp('http://localhost:8000/libphp/'), 'http://localhost:8000/')
})

test('basePrintphp: conserva otras bases y normaliza vacío', () => {
	assert.equal(basePrintphp('https://example.com/api/'), 'https://example.com/api/')
	assert.equal(basePrintphp('https://example.com/'), 'https://example.com/')
	assert.equal(basePrintphp(''), '/')
	assert.equal(basePrintphp('  https://mycar.iedeoccidente.com/libphp/  '), 'https://mycar.iedeoccidente.com/')
})
