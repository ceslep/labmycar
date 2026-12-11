/**
 * Utilidades del hash de la URL (el router usa rutas tipo `#/configuracion`).
 * Lógica pura para poder probarla con `node --test`.
 */

export interface HashPartido {
	/** Ruta sin la cadena de consulta; `/login` si el hash viene vacío. */
	ruta: string
	/** Parámetros de la consulta (`?a=1&b=2`). */
	query: Record<string, string>
}

/**
 * Separa el hash en ruta y parámetros de consulta:
 * `#/pacientes/nuevo?id=123&volver=crear-examen`
 *   → { ruta: '/pacientes/nuevo', query: { id: '123', volver: 'crear-examen' } }
 * Si un parámetro se repite se conserva el último valor.
 */
export function partirHash(hash: string | null | undefined): HashPartido {
	const raw = String(hash ?? '').replace(/^#/, '')
	const corte = raw.indexOf('?')
	const ruta = corte >= 0 ? raw.slice(0, corte) : raw
	const query: Record<string, string> = {}
	if (corte >= 0) {
		for (const [k, v] of new URLSearchParams(raw.slice(corte + 1))) query[k] = v
	}
	return { ruta: ruta || '/login', query }
}

/** Construye el hash de una ruta con su consulta: `'/pacientes/nuevo?id=123'`. */
export function hashCon(ruta: string, query?: Record<string, string | undefined>): string {
	const q = new URLSearchParams()
	for (const [k, v] of Object.entries(query ?? {})) {
		if (v !== undefined && v !== '') q.set(k, v)
	}
	const cadena = q.toString()
	return cadena ? `${ruta}?${cadena}` : ruta
}
