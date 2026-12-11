/**
 * Informe profesional por entidades: HTML imprimible (o guardado como PDF).
 *
 * Depende de `print.ts` (cabecera del laboratorio, estilos y pie con la firma
 * del bacteriólogo vigente); los cálculos y textos puros están en
 * `entidades/resumen.ts` y `entidades/filtros.ts`, que sí tienen pruebas.
 */

import type { Configuracion } from '../models/models'
import { cabeceraHtml, cssReporte, esc, pieHtml } from './print'
import { firmaActivaParaFecha, type FirmaActiva } from './firma'
import { hoyISO } from '../utils/format'
import type { DatosEntidades } from '../api/entidades'
import { desglosePorTipo, filasInforme, textoPeriodo } from '../entidades/resumen'

export interface DatosInformeEntidades {
	config: Configuracion
	datos: DatosEntidades
	desde: string
	hasta: string
	/** Incluir el desglose por tipo de examen. */
	conTipos?: boolean
	/** Incluir la lista de exámenes. */
	conDetalle?: boolean
	/** Firmas vigentes (printphp/firmas.json) para el pie. */
	firmas?: FirmaActiva[] | null
	/** Criterio de estado aplicado ('', 'Realizados', 'Pendientes'). */
	criterioEstado?: string
}

/**
 * Informe de exámenes por entidad: cabecera del laboratorio, período y
 * criterios, resumen por entidad con porcentaje de realización, desglose por
 * tipo de examen, detalle opcional y firma vigente al final del período.
 */
export function reporteEntidadesHtml(d: DatosInformeEntidades): string {
	const filas = filasInforme(d.datos.resumen)
	const t = d.datos.totales
	const config = d.config

	const criterios: string[] = [`Período: ${textoPeriodo(d.desde, d.hasta)}`]
	if (d.criterioEstado) criterios.push(`Estado: ${d.criterioEstado}`)
	if (filas.some((f) => f.entidad === '')) criterios.push('Incluye exámenes sin entidad asignada')

	const filasHtml = filas
		.map(
			(f) => `<tr>
			<td>${esc(f.etiqueta)}</td>
			<td class="valor">${f.examenes}</td>
			<td class="valor">${f.realizados}</td>
			<td class="valor">${f.pendientes}</td>
			<td class="valor">${f.tasa}%</td>
			<td class="valor">${f.pacientes}</td>
			<td>${esc(f.primera ?? '')}</td>
			<td>${esc(f.ultima ?? '')}</td>
		</tr>`
		)
		.join('')

	const tablaResumen = filas.length
		? `<table class="detalle">
			<thead><tr>
				<th>Entidad</th><th>Exámenes</th><th>Realizados</th><th>Pendientes</th>
				<th>% Realización</th><th>Pacientes</th><th>Primera</th><th>Última</th>
			</tr></thead>
			<tbody>${filasHtml}
				<tr class="grupo">
					<td>TOTAL</td><td class="valor">${t.examenes}</td><td class="valor">${t.realizados}</td>
					<td class="valor">${t.pendientes}</td><td class="valor">${t.tasa}%</td><td class="valor">${t.pacientes}</td>
					<td colspan="2"></td>
				</tr>
			</tbody>
		</table>`
		: '<p class="referencia">No hay exámenes para los criterios seleccionados.</p>'

	// Desglose por tipo: una columna por entidad y una fila por tipo de examen.
	let tablaTipos = ''
	const des = desglosePorTipo(d.datos.tipos)
	if (d.conTipos && des.entidades.length > 0) {
		const filasTipos = des.tipos
			.map((tipo) => {
				const celdas = des.entidades.map((en) => `<td class="valor">${des.valor(en, tipo)}</td>`).join('')
				return `<tr><td>${esc(tipo)}</td>${celdas}</tr>`
			})
			.join('')
		const totalesCol = des.entidades
			.map((en) => `<td class="valor">${des.tipos.reduce((s, tipo) => s + des.valor(en, tipo), 0)}</td>`)
			.join('')
		tablaTipos = `<div class="ref-bloque">
			<h3>Desglose por tipo de examen</h3>
			<table class="detalle">
				<thead><tr><th>Tipo de examen</th>${des.entidades.map((en) => `<th>${esc(en)}</th>`).join('')}</tr></thead>
				<tbody>${filasTipos}
					<tr class="grupo"><td>TOTAL</td>${totalesCol}</tr>
				</tbody>
			</table>
		</div>`
	}

	let tablaDetalle = ''
	if (d.conDetalle && (d.datos.filas ?? []).length > 0) {
		const filasDet = (d.datos.filas ?? [])
			.map(
				(f) => `<tr>
				<td>${esc(f.entidad || 'Sin entidad')}</td>
				<td>${esc(f.paciente || f.identificacion || '')}</td>
				<td>${esc(f.fecha ?? '')}</td>
				<td>${esc(f.examen ?? f.codexamen ?? '')}</td>
				<td class="valor">${(f.realizado ?? '') === 'S' ? 'Realizado' : 'Pendiente'}</td>
			</tr>`
			)
			.join('')
		const nota =
			d.datos.total > (d.datos.filas ?? []).length
				? `<p class="referencia">Se listan ${(d.datos.filas ?? []).length} de ${d.datos.total} exámenes del período (página ${d.datos.page} de ${d.datos.pages}).</p>`
				: ''
		tablaDetalle = `<div class="ref-bloque">
			<h3>Detalle de exámenes</h3>
			${nota}
			<table class="detalle">
				<thead><tr><th>Entidad</th><th>Paciente</th><th>Fecha</th><th>Examen</th><th>Estado</th></tr></thead>
				<tbody>${filasDet}</tbody>
			</table>
		</div>`
	}

	// Firma del bacteriólogo vigente al final del período informado.
	const firma = firmaActivaParaFecha(d.firmas ?? null, d.hasta || d.desde || hoyISO())

	return `<html><head><meta charset="utf-8" /><title>Informe por entidad</title><style>${cssReporte()}</style></head><body>
	<div class="pagina">
		${cabeceraHtml(config)}
		<div class="titulo">Informe de exámenes por entidad</div>
		<div class="subtitulo">${esc(criterios.join(' · '))}</div>

		<table class="paciente"><tr>
			<td class="et">Exámenes</td><td><b>${t.examenes}</b></td>
			<td class="et">Realizados</td><td>${t.realizados} (${t.tasa}%)</td>
			<td class="et">Pendientes</td><td>${t.pendientes}</td>
		</tr><tr>
			<td class="et">Pacientes</td><td>${t.pacientes}</td>
			<td class="et">Visitas</td><td>${t.visitas}</td>
			<td class="et">Entidades</td><td>${filas.length}</td>
		</tr></table>

		${tablaResumen}
		${tablaTipos}
		${tablaDetalle}
		${pieHtml(config, firma)}
	</div>
</body></html>`
}
