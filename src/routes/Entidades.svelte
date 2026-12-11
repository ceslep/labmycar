<script lang="ts">
	import { onMount } from 'svelte'
	import {
		entidadesDatos,
		ENTIDADES_VACIO,
		type DatosEntidades,
		type FilaEntidad
	} from '../lib/api/entidades'
	import { etiquetaEntidad, chipsEntidades, entidadesSugeridas, facetaEfectiva, totalFaceta } from '../lib/entidades/resumen'
	import { getConfiguracion, getExamenesFecha, setEntidadExamen } from '../lib/api/laboratorio'
	import { getFirmasBacteriologos } from '../lib/api/firmas'
	import { csvDetalle, csvResumen, filasInforme } from '../lib/entidades/resumen'
	import { reporteEntidadesHtml } from '../lib/reportes/entidades'
	import { PRESETS, descargarTexto, etiquetaRango, rangoPreset, type PresetRango } from '../lib/entidades/filtros'
	import { getPrintBaseUrl } from '../lib/reportes/print'
	import { verReporte } from '../lib/stores/reportevista.svelte'
	import { toast } from '../lib/stores/toast.svelte'
	import { formatearFechaMedia, hoyISO } from '../lib/utils/format'
	import type { Configuracion } from '../lib/models/models'
	import Icon from '../lib/ui/Icon.svelte'
	import Loader from '../lib/ui/Loader.svelte'
	import EmptyState from '../lib/ui/EmptyState.svelte'
	import Thing from '../lib/ui/Thing.svelte'

	// ---------------- Filtros ----------------
	let preset = $state<PresetRango>('mes')
	let desde = $state(rangoPreset('mes').desde)
	let hasta = $state(rangoPreset('mes').hasta)
	let estado = $state<'' | 'S' | 'P'>('')
	let buscar = $state('')
	let sinEntidad = $state(false)
	/** Entidades incluidas; vacío = todas. */
	let seleccion = $state<string[]>([])
	let perPage = $state(25)
	let page = $state(1)

	// ---------------- Datos ----------------
	let datos = $state<DatosEntidades>(ENTIDADES_VACIO)
	let cargando = $state(true)
	let config = $state<Configuracion | null>(null)

	const filasResumen = $derived(filasInforme(datos.resumen))
	/** Catálogo para reasignar: todas las entidades reales (sin nombres numéricos). */
	const entidadesDisponibles = $derived(entidadesSugeridas(datos.entidades))
	/**
	 * Chips del filtro: solo las entidades con exámenes en el rango (con su
	 * conteo) y las que estén marcadas. Se calculan sin el filtro de entidad,
	 * así marcar una no hace desaparecer las demás.
	 */
	const faceta = $derived(facetaEfectiva(datos))
	const chipsFiltro = $derived(chipsEntidades(faceta, sinEntidad ? ['', ...seleccion] : seleccion))

	async function cargar() {
		cargando = true
		datos = await entidadesDatos({
			fechaInicio: desde,
			fechaFin: hasta,
			entidades: seleccion,
			sinEntidad,
			estado,
			buscar: buscar.trim(),
			incluirTipos: true,
			page,
			perPage
		})
		cargando = false
	}

	function aplicarPreset(p: PresetRango) {
		preset = p
		const r = rangoPreset(p)
		desde = r.desde
		hasta = r.hasta
		page = 1
		cargar()
	}

	function alternarEntidad(nombre: string) {
		seleccion = seleccion.includes(nombre) ? seleccion.filter((x) => x !== nombre) : [...seleccion, nombre]
		if (seleccion.length > 0) sinEntidad = false
		page = 1
		cargar()
	}

	/** Chip «Sin entidad»: filtra solo los exámenes sin entidad asignada. */
	function alternarSinEntidad() {
		sinEntidad = !sinEntidad
		if (sinEntidad) seleccion = []
		page = 1
		cargar()
	}

	function limpiarFiltros() {
		preset = 'mes'
		const r = rangoPreset('mes')
		desde = r.desde
		hasta = r.hasta
		estado = ''
		buscar = ''
		sinEntidad = false
		seleccion = []
		page = 1
		cargar()
	}

	function cambiarPagina(p: number) {
		page = Math.min(Math.max(1, p), Math.max(1, datos.pages))
		cargar()
	}

	// ---------------- Edición de la entidad del registro ----------------
	/** Clave de la fila en edición (identificacion|fecha|codexamen). */
	let editando = $state('')
	let nuevaEntidad = $state('')
	let guardandoEntidad = $state('')

	function claveFila(f: FilaEntidad): string {
		return `${f.identificacion ?? ''}|${f.fecha ?? ''}|${f.codexamen ?? ''}`
	}

	function comenzarEdicion(f: FilaEntidad) {
		editando = claveFila(f)
		nuevaEntidad = f.entidad ?? ''
	}

	function cancelarEdicion() {
		editando = ''
		nuevaEntidad = ''
	}

	/** Cambia la entidad del registro de examen (examenes.identificacion+fecha+codexamen). */
	async function aplicarEntidad(f: FilaEntidad, valor: string) {
		const clave = claveFila(f)
		guardandoEntidad = clave
		const ok = await setEntidadExamen(f.identificacion ?? '', f.fecha ?? '', f.codexamen ?? '', valor)
		guardandoEntidad = ''
		if (!ok) {
			toast('No se pudo actualizar la entidad', 'error')
			return
		}
		toast(`Entidad de ${f.examen ?? f.codexamen} → ${etiquetaEntidad(valor)}`, 'ok')
		cancelarEdicion()
		await cargar()
	}

	/** Asigna la misma entidad a todos los exámenes de un paciente en una fecha.
	 *  Se consultan los exámenes reales de ese día para no depender de la página actual. */
	async function aplicarPacienteFecha(f: FilaEntidad) {
		guardandoEntidad = claveFila(f)
		const delDia = await getExamenesFecha(f.fecha ?? '')
		const delGrupo = delDia.filter(
			(x) => x.identificacion === f.identificacion && String(x.entidad ?? '').trim() !== nuevaEntidad
		)
		if (delGrupo.length === 0) {
			guardandoEntidad = ''
			cancelarEdicion()
			return
		}
		let ok = 0
		for (const x of delGrupo) {
			const r = await setEntidadExamen(x.identificacion ?? '', x.fecha ?? '', x.codexamen ?? '', nuevaEntidad)
			if (r) ok++
		}
		guardandoEntidad = ''
		if (ok === 0) {
			toast('No se pudo actualizar la entidad', 'error')
			return
		}
		toast(`${ok} examen${ok > 1 ? 'es' : ''} del ${formatearFechaMedia(f.fecha)} → ${etiquetaEntidad(nuevaEntidad)}`, 'ok')
		cancelarEdicion()
		await cargar()
	}

	// ---------------- Exportar / informe ----------------
	function exportarResumen() {
		if (filasResumen.length === 0) {
			toast('No hay datos para exportar', 'error')
			return
		}
		descargarTexto(`entidades-resumen-${desde || 'todo'}-${hasta || hoyISO()}.csv`, csvResumen(filasResumen))
		toast('Resumen exportado en CSV', 'ok')
	}

	function exportarDetalle() {
		if (datos.filas.length === 0) {
			toast('No hay exámenes para exportar', 'error')
			return
		}
		descargarTexto(`entidades-detalle-${desde || 'todo'}-${hasta || hoyISO()}.csv`, csvDetalle(datos.filas))
		toast('Detalle exportado en CSV', 'ok')
	}

	async function verInforme(conDetalle: boolean) {
		if (!config) config = await getConfiguracion()
		if (!config) {
			toast('No se pudo cargar la configuración del laboratorio', 'error')
			return
		}
		let firmas = null
		try {
			firmas = await getFirmasBacteriologos()
		} catch {
			firmas = null
		}
		// Se piden los tipos por si el usuario cambió de filtros sin recargar.
		const completos = datos.tipos.length > 0 ? datos : await entidadesDatos({
			fechaInicio: desde,
			fechaFin: hasta,
			entidades: seleccion,
			sinEntidad,
			estado,
			buscar: buscar.trim(),
			incluirTipos: true,
			page,
			perPage
		})
		const html = reporteEntidadesHtml({
			config,
			datos: completos,
			desde,
			hasta,
			conTipos: true,
			conDetalle,
			firmas,
			criterioEstado: estado === 'S' ? 'Realizados' : estado === 'P' ? 'Pendientes' : ''
		})
		verReporte(html, 'Informe de exámenes por entidad')
	}

	function abrirEnServidor() {
		const q = new URLSearchParams()
		if (desde) q.set('fecha_inicio', desde)
		if (hasta) q.set('fecha_fin', hasta)
		const url = `${getPrintBaseUrl()}printphp/imprimirTodo.php?${q.toString()}`
		window.open(url, '_blank')
	}

	onMount(async () => {
		// La configuración del laboratorio solo se usa para el informe: si el
		// servidor no responde, la página sigue funcionando sin ella.
		try {
			config = await getConfiguracion()
		} catch {
			config = null
		}
		await cargar()
	})
</script>

<div class="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8">
	<div class="mb-6 flex flex-wrap items-center justify-between gap-3">
		<div class="flex min-w-0 items-center gap-3">
			<Thing nombre="building" tam={42} clase="drop-shadow-sm" />
			<div class="min-w-0">
				<h1 class="text-2xl font-bold tracking-[-0.02em] text-neutral-900">Entidades</h1>
				<p class="mt-0.5 text-sm text-neutral-500">
					Exámenes por entidad, con filtros, reasignación y informe para imprimir
				</p>
			</div>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			<button
				class="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-[13px] font-bold text-neutral-700 transition hover:bg-neutral-50"
				onclick={exportarResumen}
				title="Exportar el resumen por entidad en CSV"
			>
				<Icon nombre="resultados" tam={15} />
				CSV resumen
			</button>
			<button
				class="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-[13px] font-bold text-neutral-700 transition hover:bg-neutral-50"
				onclick={exportarDetalle}
				title="Exportar los exámenes listados en CSV"
			>
				<Icon nombre="resultados" tam={15} />
				CSV detalle
			</button>
			<button
				class="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-[13px] font-bold text-white transition hover:bg-brand-700"
				onclick={() => verInforme(false)}
				title="Vista previa del informe para imprimir o guardar en PDF"
			>
				<Icon nombre="imprimir" tam={15} />
				Informe profesional
			</button>
			<button
				class="inline-flex items-center gap-2 rounded-xl border border-brand/40 bg-white px-4 py-2.5 text-[13px] font-bold text-brand transition hover:bg-brand/5"
				onclick={() => verInforme(true)}
				title="Informe con la lista de exámenes de la página actual"
			>
				<Icon nombre="imprimir" tam={15} />
				Informe + detalle
			</button>
		</div>
	</div>

	<!-- Filtros -->
	<div class="mb-5 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
		<div class="flex flex-wrap items-center gap-1.5">
			{#each PRESETS as p (p.clave)}
				<button
					class="rounded-full px-3 py-1.5 text-[12px] font-bold transition {preset === p.clave
						? 'bg-brand text-white shadow'
						: 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'}"
					onclick={() => aplicarPreset(p.clave)}
				>
					{p.etiqueta}
				</button>
			{/each}
		</div>

		<div class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
			<label class="block">
				<span class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-500">Desde</span>
				<input
					type="date"
					bind:value={desde}
					onchange={() => {
						preset = ''
						page = 1
						cargar()
					}}
					class="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
				/>
			</label>
			<label class="block">
				<span class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-500">Hasta</span>
				<input
					type="date"
					bind:value={hasta}
					onchange={() => {
						preset = ''
						page = 1
						cargar()
					}}
					class="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
				/>
			</label>
			<label class="block">
				<span class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-500">Estado</span>
				<select
					bind:value={estado}
					onchange={() => {
						page = 1
						cargar()
					}}
					class="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
				>
					<option value="">Todos</option>
					<option value="S">Realizados</option>
					<option value="P">Pendientes</option>
				</select>
			</label>
			<label class="block">
				<span class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-500">Buscar</span>
				<input
					type="text"
					bind:value={buscar}
					placeholder="Paciente, identificación o examen…"
					onkeydown={(e) => {
						if (e.key === 'Enter') {
							page = 1
							cargar()
						}
					}}
					class="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm outline-none transition placeholder:text-neutral-400 focus:border-brand focus:ring-2 focus:ring-brand/20"
				/>
			</label>
		</div>

		<div class="mt-3 flex flex-wrap items-center gap-2">
			<span class="text-[11px] font-bold uppercase tracking-wider text-neutral-500">Entidades</span>
			<button
				class="rounded-full px-2.5 py-1 text-[11px] font-bold transition {seleccion.length === 0 && !sinEntidad
					? 'bg-brand text-white'
					: 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'}"
				onclick={() => {
					seleccion = []
					sinEntidad = false
					page = 1
					cargar()
				}}
				title="Sin filtrar por entidad"
			>
				Todas ({totalFaceta(faceta)})
			</button>
			{#each chipsFiltro as c (c.entidad)}
				<button
					class="rounded-full px-2.5 py-1 text-[11px] font-bold transition {c.activo
						? c.entidad === ''
							? 'bg-amber-500 text-white'
							: 'bg-brand text-white'
						: c.entidad === ''
							? 'bg-amber-100 text-amber-700 hover:bg-amber-200'
							: 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'}"
					onclick={() => (c.entidad === '' ? alternarSinEntidad() : alternarEntidad(c.entidad))}
					title={c.entidad === ''
						? 'Exámenes sin entidad asignada'
						: `${c.etiqueta}: ${c.total} examen${c.total === 1 ? '' : 'es'} en el rango seleccionado`}
				>
					{c.etiqueta} ({c.total})
				</button>
			{/each}
			{#if chipsFiltro.length === 0}
				<span class="text-[11px] text-neutral-400">Ninguna entidad tiene exámenes en el rango seleccionado.</span>
			{/if}
			<div class="flex-1"></div>
			<button
				class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-bold text-neutral-500 transition hover:bg-neutral-100"
				onclick={limpiarFiltros}
			>
				<Icon nombre="refrescar" tam={13} />
				Limpiar
			</button>
		</div>
	</div>

	{#if cargando}
		<Loader texto="Consultando exámenes por entidad…" />
	{:else if datos.error}
		<div class="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
			<Icon nombre="alerta" tam={16} clase="mt-0.5 shrink-0" />
			<div>
				{datos.error}
				<button class="ml-2 font-bold underline" onclick={() => cargar()}>Reintentar</button>
			</div>
		</div>
	{:else}
		<!-- Totales -->
		<div class="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
			{#each [{ t: 'Exámenes', v: datos.totales.examenes, i: 'resultados' }, { t: 'Realizados', v: datos.totales.realizados, i: 'check' }, { t: 'Pendientes', v: datos.totales.pendientes, i: 'reloj' }, { t: 'Pacientes', v: datos.totales.pacientes, i: 'pacientes' }, { t: 'Visitas', v: datos.totales.visitas, i: 'calendario' }] as c (c.t)}
				<div class="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
					<div class="flex items-center gap-2 text-neutral-400">
						<Icon nombre={c.i as 'check'} tam={14} />
						<span class="text-[11px] font-bold uppercase tracking-wider">{c.t}</span>
					</div>
					<p class="mt-1 text-2xl font-extrabold tracking-[-0.02em] text-neutral-900">{c.v}</p>
				</div>
			{/each}
		</div>

		<div class="mb-3 flex flex-wrap items-center gap-2 text-[12px] text-neutral-500">
			<span class="font-bold text-neutral-700">{etiquetaRango(desde, hasta)}</span>
			{#if seleccion.length > 0}
				<span>· {seleccion.length} entidad{seleccion.length > 1 ? 'es' : ''} seleccionada{seleccion.length > 1 ? 's' : ''}</span>
			{/if}
			{#if sinEntidad}<span>· solo sin entidad</span>{/if}
			{#if estado}<span>· {estado === 'S' ? 'realizados' : 'pendientes'}</span>{/if}
			<span>· Tasa de realización {datos.totales.tasa}%</span>
		</div>

		<!-- Resumen por entidad -->
		<div class="mb-6 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
			<div class="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
				<p class="text-sm font-bold text-neutral-800">Resumen por entidad</p>
				<button
					class="inline-flex items-center gap-1.5 text-[12px] font-bold text-brand transition hover:underline"
					onclick={() => verInforme(false)}
				>
					<Icon nombre="imprimir" tam={13} />
					Imprimir informe
				</button>
			</div>
			{#if filasResumen.length === 0}
				<p class="px-4 py-6 text-[13px] text-neutral-400">Sin exámenes para los criterios seleccionados.</p>
			{:else}
				<div class="overflow-x-auto">
					<table class="w-full text-left text-[13px]">
						<thead class="bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500">
							<tr>
								<th class="px-4 py-2 font-bold">Entidad</th>
								<th class="px-3 py-2 text-right font-bold">Exámenes</th>
								<th class="px-3 py-2 text-right font-bold">Realizados</th>
								<th class="px-3 py-2 text-right font-bold">Pendientes</th>
								<th class="px-3 py-2 text-right font-bold">% Real.</th>
								<th class="px-3 py-2 text-right font-bold">Pacientes</th>
								<th class="px-4 py-2 font-bold">Última</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-neutral-100">
							{#each filasResumen as f (f.entidad)}
								<tr class="transition hover:bg-neutral-50">
									<td class="px-4 py-2">
										<span class="font-semibold text-neutral-800">{f.etiqueta}</span>
										{#if f.entidad === ''}
											<span class="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">revisar</span>
										{/if}
									</td>
									<td class="px-3 py-2 text-right font-bold text-neutral-800">{f.examenes}</td>
									<td class="px-3 py-2 text-right text-emerald-700">{f.realizados}</td>
									<td class="px-3 py-2 text-right text-amber-700">{f.pendientes}</td>
									<td class="px-3 py-2 text-right text-neutral-600">{f.tasa}%</td>
									<td class="px-3 py-2 text-right text-neutral-600">{f.pacientes}</td>
									<td class="px-4 py-2 text-neutral-500">{f.ultima ? formatearFechaMedia(f.ultima) : '—'}</td>
								</tr>
							{/each}
							<tr class="bg-neutral-50 font-bold">
								<td class="px-4 py-2">TOTAL</td>
								<td class="px-3 py-2 text-right">{datos.totales.examenes}</td>
								<td class="px-3 py-2 text-right">{datos.totales.realizados}</td>
								<td class="px-3 py-2 text-right">{datos.totales.pendientes}</td>
								<td class="px-3 py-2 text-right">{datos.totales.tasa}%</td>
								<td class="px-3 py-2 text-right">{datos.totales.pacientes}</td>
								<td class="px-4 py-2"></td>
							</tr>
						</tbody>
					</table>
				</div>
			{/if}
		</div>

		<!-- Detalle con entidad editable -->
		<div class="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
			<div class="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-4 py-3">
				<p class="text-sm font-bold text-neutral-800">
					Exámenes ({datos.total})
					<span class="ml-1 text-[12px] font-medium text-neutral-400">página {datos.page} de {datos.pages}</span>
				</p>
				<div class="flex items-center gap-2">
					<label class="flex items-center gap-1.5 text-[12px] text-neutral-500">
						Por página
						<select
							bind:value={perPage}
							onchange={() => {
								page = 1
								cargar()
							}}
							class="rounded-lg border border-neutral-300 px-2 py-1 text-[12px] outline-none focus:border-brand"
						>
							<option value={25}>25</option>
							<option value={50}>50</option>
							<option value={100}>100</option>
						</select>
					</label>
					<button
						class="rounded-lg border border-neutral-300 px-2 py-1 text-[12px] font-bold text-neutral-600 transition hover:bg-neutral-50 disabled:opacity-40"
						disabled={datos.page <= 1}
						onclick={() => cambiarPagina(datos.page - 1)}
					>
						Anterior
					</button>
					<button
						class="rounded-lg border border-neutral-300 px-2 py-1 text-[12px] font-bold text-neutral-600 transition hover:bg-neutral-50 disabled:opacity-40"
						disabled={datos.page >= datos.pages}
						onclick={() => cambiarPagina(datos.page + 1)}
					>
						Siguiente
					</button>
				</div>
			</div>

			{#if datos.filas.length === 0}
				<EmptyState
					icono="buscar"
					titulo="Sin exámenes"
					subtitulo="No hay registros que cumplan los filtros seleccionados."
				/>
			{:else}
				<div class="max-h-[62vh] divide-y divide-neutral-100 overflow-y-auto">
					{#each datos.filas as f (claveFila(f))}
						{@const editandoEsta = editando === claveFila(f)}
						<div class="px-4 py-2.5 transition hover:bg-neutral-50">
							<div class="flex flex-wrap items-center gap-3">
								<div class="min-w-0 flex-1">
									<p class="truncate text-[13px] font-bold text-neutral-800">
										{f.examen ?? f.codexamen}
									</p>
									<p class="truncate text-[11px] text-neutral-500">
										{f.paciente || f.identificacion} · {formatearFechaMedia(f.fecha ?? '')}
										{#if f.realizado === 'S'}
											<span class="text-emerald-600">· realizado</span>
										{:else}
											<span class="text-amber-600">· pendiente</span>
										{/if}
									</p>
								</div>
								{#if editandoEsta}
									<div class="flex flex-wrap items-center gap-2">
										<select
											bind:value={nuevaEntidad}
											class="rounded-lg border border-brand/40 bg-white px-2 py-1.5 text-[12px] outline-none focus:border-brand"
										>
											<option value="">Sin entidad</option>
											{#if nuevaEntidad !== '' && !entidadesDisponibles.includes(nuevaEntidad)}
												<option value={nuevaEntidad}>{etiquetaEntidad(nuevaEntidad)} (valor actual)</option>
											{/if}
											{#each entidadesDisponibles as en (en)}
												<option value={en}>{en}</option>
											{/each}
										</select>
										<button
											class="rounded-lg bg-brand px-3 py-1.5 text-[12px] font-bold text-white transition hover:bg-brand-700 disabled:opacity-60"
											disabled={guardandoEntidad === claveFila(f)}
											onclick={() => aplicarEntidad(f, nuevaEntidad)}
											title="Guardar solo este examen"
										>
											{guardandoEntidad === claveFila(f) ? '…' : 'Guardar'}
										</button>
										<button
											class="rounded-lg border border-neutral-300 px-3 py-1.5 text-[12px] font-bold text-neutral-600 transition hover:bg-neutral-100"
											onclick={() => aplicarPacienteFecha(f)}
											title="Aplicar a todos los exámenes de este paciente en esta fecha"
										>
											Todo el día
										</button>
										<button
											class="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100"
											onclick={cancelarEdicion}
											title="Cancelar"
										>
											<Icon nombre="cerrar" tam={14} />
										</button>
									</div>
								{:else}
									<button
										class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold transition {f.entidad
											? 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
											: 'bg-amber-100 text-amber-700 hover:bg-amber-200'}"
										onclick={() => comenzarEdicion(f)}
										title="Cambiar la entidad de este registro de examen"
									>
										<Icon nombre="lapiz" tam={11} />
										{etiquetaEntidad(f.entidad)}
									</button>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</div>

		<p class="mt-3 text-[11px] italic leading-snug text-neutral-400">
			La entidad se guarda por registro de examen (identificación + fecha + código) en la tabla
			<code>examenes</code>. «Todo el día» aplica el mismo cambio a los exámenes de ese paciente en esa fecha.
		</p>
	{/if}
</div>
