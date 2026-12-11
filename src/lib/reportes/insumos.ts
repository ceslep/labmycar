/**
 * Informe imprimible de insumos (consumo y gasto estimado de materias primas).
 * Usa las piezas comunes de `print.ts` (cabecera del laboratorio, estilos y pie
 * con la firma vigente). Los cálculos puros están en `insumos/calc.ts`.
 */

import type { Configuracion } from '../models/models'
import { cabeceraHtml, cssReporte, esc, pieHtml } from './print'
import { firmaActivaParaFecha, type FirmaActiva } from './firma'
import { hoyISO } from '../utils/format'
import type { DatosInsumos } from '../api/insumos'
import { cobertura, formatearCantidad, formatearMoneda, gastoPromedio } from '../insumos/calc'
import { textoPeriodo } from '../entidades/resumen'

export interface DatosInformeInsumos {
	config: Configuracion
	datos: DatosInsumos
	desde: string
	hasta: string
	/** Criterio de estado aplicado. */
	criterioEstado?: string
	/** Incluir el detalle por registro de examen. */
	conDetalle?: boolean
	/** Incluir los exámenes sin receta definida. */
	conSinReceta?: boolean
	firmas?: FirmaActiva[] | null
}

/** Informe de consumo de insumos y gasto estimado del período. */
export function reporteInsumosHtml(d: DatosInformeInsumos): string {
	const t = d.datos.totales
	const config = d.config

	const criterios: string[] = [`Período: ${textoPeriodo(d.desde, d.hasta)}`]
	if (d.criterioEstado) criterios.push(`Exámenes: ${d.criterioEstado}`)
	criterios.push('El gasto es una ESTIMACIÓN según la receta definida por examen')

	const filasInsumos = (d.datos.por_insumo ?? [])
		.map(
			(f) => `<tr>
			<td>${esc(f.nombre)}</td>
			<td class="valor">${esc(formatearCantidad(f.cantidad))}${f.unidad ? ' ' + esc(f.unidad) : ''}</td>
			<td class="valor">${esc(formatearMoneda(f.costo_unitario))}</td>
			<td class="valor">${esc(formatearMoneda(f.costo_total))}</td>
			<td class="valor">${f.pct}%</td>
			<td class="valor">${f.examenes}</td>
		</tr>`
		)
		.join('')

	const tablaInsumos = filasInsumos
		? `<table class="detalle">
			<thead><tr>
				<th>Insumo</th><th>Cantidad</th><th>Costo unitario</th><th>Costo total</th><th>% gasto</th><th>Exámenes</th>
			</tr></thead>
			<tbody>${filasInsumos}
				<tr class="grupo"><td>TOTAL</td><td colspan="2"></td><td class="valor">${esc(formatearMoneda(t.gasto))}</td><td colspan="2"></td></tr>
			</tbody>
		</table>`
		: '<p class="referencia">No hay consumo registrado para los criterios seleccionados.</p>'

	const filasExamen = (d.datos.por_examen ?? [])
		.map(
			(f) => `<tr>
			<td>${esc(f.examen)}</td>
			<td class="valor">${f.examenes}</td>
			<td class="valor">${f.lineas}</td>
			<td class="valor">${esc(formatearMoneda(f.costo_promedio))}</td>
			<td class="valor">${esc(formatearMoneda(f.costo_total))}</td>
		</tr>`
		)
		.join('')
	const tablaExamen = filasExamen
		? `<div class="ref-bloque">
			<h3>Gasto por tipo de examen</h3>
			<table class="detalle">
				<thead><tr><th>Examen</th><th>Exámenes</th><th>Insumos en receta</th><th>Costo promedio</th><th>Costo total</th></tr></thead>
				<tbody>${filasExamen}</tbody>
			</table>
		</div>`
		: ''

	let tablaSinReceta = ''
	if (d.conSinReceta && (d.datos.sin_receta ?? []).length > 0) {
		const filas = d.datos.sin_receta
			.map((f) => `<tr><td>${esc(f.examen)}</td><td>${esc(f.codexamen)}</td><td class="valor">${f.examenes}</td></tr>`)
			.join('')
		tablaSinReceta = `<div class="ref-bloque">
			<h3>Exámenes sin receta definida (gasto no estimado)</h3>
			<table class="detalle">
				<thead><tr><th>Examen</th><th>Código</th><th>Exámenes</th></tr></thead>
				<tbody>${filas}</tbody>
			</table>
		</div>`
	}

	let tablaDetalle = ''
	if (d.conDetalle && (d.datos.detalle ?? []).length > 0) {
		const filas = d.datos.detalle
			.map(
				(f) => `<tr>
				<td>${esc(f.fecha)}</td>
				<td>${esc(f.paciente || f.identificacion)}</td>
				<td>${esc(f.examen)}</td>
				<td>${esc(f.entidad || 'Sin entidad')}</td>
				<td class="valor">${esc(f.excluido ? 'Sin insumo' : formatearMoneda(f.costo))}</td>
				<td>${esc(f.excluido ? f.motivo : '')}</td>
			</tr>`
			)
			.join('')
		const nota =
			d.datos.total > (d.datos.detalle ?? []).length
				? `<p class="referencia">Se listan ${(d.datos.detalle ?? []).length} de ${d.datos.total} registros (página ${d.datos.page} de ${d.datos.pages}).</p>`
				: ''
		tablaDetalle = `<div class="ref-bloque">
			<h3>Detalle de exámenes</h3>
			${nota}
			<table class="detalle">
				<thead><tr><th>Fecha</th><th>Paciente</th><th>Examen</th><th>Entidad</th><th>Costo estimado</th><th>Observación</th></tr></thead>
				<tbody>${filas}</tbody>
			</table>
		</div>`
	}

	const firma = firmaActivaParaFecha(d.firmas ?? null, d.hasta || d.desde || hoyISO())

	return `<html><head><meta charset="utf-8" /><title>Informe de insumos</title><style>${cssReporte()}</style></head><body>
	<div class="pagina">
		${cabeceraHtml(config)}
		<div class="titulo">Consumo de insumos y gasto estimado</div>
		<div class="subtitulo">${esc(criterios.join(' · '))}</div>

		<table class="paciente"><tr>
			<td class="et">Exámenes</td><td><b>${t.examenes}</b></td>
			<td class="et">Con receta</td><td>${t.con_receta} (${cobertura(t)}%)</td>
			<td class="et">Sin insumo</td><td>${t.excluidos}</td>
		</tr><tr>
			<td class="et">Gasto estimado</td><td><b>${esc(formatearMoneda(t.gasto))}</b></td>
			<td class="et">Promedio/examen</td><td>${esc(formatearMoneda(gastoPromedio(t)))}</td>
			<td class="et">Promedio/día</td><td>${esc(formatearMoneda(t.por_dia))}</td>
		</tr></table>

		${tablaInsumos}
		${tablaExamen}
		${tablaSinReceta}
		${tablaDetalle}
		${pieHtml(config, firma)}
	</div>
</body></html>`
}
