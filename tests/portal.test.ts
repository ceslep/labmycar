import { test } from 'node:test'
import assert from 'node:assert/strict'
import { portal } from '../src/lib/ui/portal.ts'

/** Stub mínimo de un contenedor con appendChild (sin DOM real). */
function crearPadre() {
	return {
		hijos: [] as unknown[],
		appendChild(n: unknown) {
			this.hijos.push(n)
		}
	}
}

function crearNodo() {
	return {
		eliminado: false,
		remove() {
			this.eliminado = true
		}
	}
}

test('portal: mueve el nodo a <body> al montar y lo quita al destruir', () => {
	const body = crearPadre()
	const g = globalThis as unknown as { document?: unknown }
	g.document = { body }
	try {
		const nodo = crearNodo()
		const accion = portal(nodo as unknown as HTMLElement) as { destroy?: () => void }
		assert.equal(body.hijos.length, 1, 'se añade a body')
		assert.equal(body.hijos[0], nodo, 'se mueve el mismo nodo (conserva listeners y bindings)')
		accion.destroy?.()
		assert.equal(nodo.eliminado, true, 'se elimina al desmontar')
	} finally {
		delete g.document
	}
})

test('portal: acepta un destino explícito', () => {
	const destino = crearPadre()
	const nodo = crearNodo()
	portal(nodo as unknown as HTMLElement, destino as unknown as HTMLElement)
	assert.equal(destino.hijos[0], nodo)
})

test('portal: sin document no falla (entorno sin DOM)', () => {
	const nodo = crearNodo()
	const accion = portal(nodo as unknown as HTMLElement)
	assert.deepEqual(accion, {})
	assert.equal(nodo.eliminado, false)
})
