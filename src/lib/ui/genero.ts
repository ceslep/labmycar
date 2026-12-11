/**
 * Icono de género (thiings.co) usado donde se muestra el nombre del paciente:
 *   mujer → `woman` · hombre → `man` · sin dato → `patient` (atenuado).
 *
 * Extensión `.ts` explícita para poder probarlo con `node --test`.
 */
import { generoCodigo } from '../utils/format.ts'
import type { NombreThing } from './Thing.svelte'

export interface IconoGenero {
	thing: NombreThing
	titulo: string
}

/** Normaliza el género del paciente y devuelve el icono con su descripción. */
export function iconoGenero(genero?: string | null): IconoGenero {
	const g = generoCodigo(genero)
	if (g === 'F') return { thing: 'woman', titulo: 'Femenino' }
	if (g === 'M') return { thing: 'man', titulo: 'Masculino' }
	return { thing: 'patient', titulo: 'Género no registrado' }
}

/** Clase del icono: atenuado cuando el género no está registrado. */
export function claseIconoGenero(genero?: string | null): string {
	return generoCodigo(genero) === '' ? 'opacity-40 saturate-50' : 'drop-shadow-sm'
}
