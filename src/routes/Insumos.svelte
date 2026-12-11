<script lang="ts">
	import { onMount } from 'svelte'
	import {
		getCatalogoInsumos,
		guardarInsumo,
		eliminarInsumo,
		guardarReceta,
		eliminarReceta,
		marcarSinInsumo,
		marcarSinInsumoLote,
		insumosDatos,
		INSUMOS_VACIO,
		type CatalogoInsumos,
		type DatosInsumos,
		type FilaDetalleInsumo,
		type Insumo,
		type RegistroExamen
	} from '../lib/api/insumos'
	import { getProcedimientos, getConfiguracion } from '../lib/api/laboratorio'
	import { getFirmasBacteriologos } from '../lib/api/firmas'
	import type { Configuracion, Procedimiento } from '../lib/models/models'
	import { chipsEntidades, entidadesSugeridas, etiquetaEntidad } from '../lib/entidades/resumen'
	import { PRESETS, descargarTexto, rangoPreset, type PresetRango } from '../lib/entidades/filtros'
	import {
		cobertura,
		csvDetalleInsumos,
		csvPorExamen,
		csvPorInsumo,
		csvSinReceta,
		formatearCantidad,
		formatearMoneda,
		gastoPromedio,
		nombreArchivo,
		resumenGasto
	} from '../lib/insumos/calc'
	import { reporteInsumosHtml } from '../lib/reportes/insumos'
	import { verReporte } from '../lib/stores/reportevista.svelte'
	import { toast } from '../lib/stores/toast.svelte'
	import { formatearFechaMedia, hoyISO } from '../lib/utils/format'
	import Icon from '../lib/ui/Icon.svelte'
	import Loader from '../lib/ui/Loader.svelte'
	import EmptyState from '../lib/ui/EmptyState.svelte'
	import Page from '../lib/ui/Page.svelte'

	type Tab = 'resumen' | 'examenes' | 'catalogo'
	let tab = $state<Tab>('resumen')

	// ---------------- Filtros ----------------
	let preset = $state<PresetRango>('mes')
	let desde = $state(rangoPreset('mes').desde)
	let hasta = $state(rangoPreset('mes').hasta)
	let estado = $state<'S' | 'P' | 'T'>('S')
	let buscar = $state('')
	let seleccion = $state<string[]>([])
	let sinEntidad = $state(false)
	let perPage = $state(25)
	let page = $state(1)

	// ---------------- Datos ----------------
	let datos = $state<DatosInsumos>(INSUMOS_VACIO)
	let cargando = $state(true)
	let config = $state<Configuracion | null>(null)
	let catalogo = $state<CatalogoInsumos>({ insumos: [], recetas: [], excluidos: 0 })
	let cargandoCatalogo = $state(false)
	let procedimientos = $state<Procedimiento[]>([])

	const faceta = $derived(
		datos.faceta.length > 0
			? datos.faceta
			: datos.entidades.map((entidad) => ({ entidad, total: 0 }))
	)
	const chipsFiltro = $derived(chipsEntidades(faceta, sinEntidad ? ['', ...seleccion] : seleccion))
	const resumen = $derived(resumenGasto(datos.por_insumo))

	async function cargar() {
		cargando = true
		datos = await insumosDatos({
			fechaInicio: desde,
			fechaFin: hasta,
			entidades: seleccion,
			sinEntidad,
			estado,
			buscar: buscar.trim(),
			page,
			perPage
		})
		cargando = false
	}

	async function cargarCatalogo() {
		cargandoCatalogo = true
		catalogo = await getCatalogoInsumos()
		cargandoCatalogo = false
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
		estado = 'S'
		buscar = ''
		seleccion = []
		sinEntidad = false
		page = 1
		cargar()
	}

	function cambiarPagina(p: number) {
		page = Math.min(Math.max(1, p), Math.max(1, datos.pages))
		cargar()
	}

	// ---------------- Marcas «sin insumo gastado» ----------------
	let marcando = $state('')
	let seleccionados = $state<string[]>([])

	function claveFila(f: { identificacion: string; fecha: string; codexamen: string }): string {
		return `${f.identificacion}|${f.fecha}|${f.codexamen}`
	}

	async function alternarSinInsumo(f: FilaDetalleInsumo) {
		const k = claveFila(f)
		marcando = k
		const ok = await marcarSinInsumo(
			{ identificacion: f.identificacion, fecha: f.fecha, codexamen: f.codexamen },
			!f.excluido,
			!f.excluido ? 'Sin insumo gastado (remitido / no consumido)' : ''
		)
		marcando = ''
		if (!ok) {
			toast('No se pudo actualizar la marca', 'error')
			return
		}
		toast(!f.excluido ? 'Marcado como «sin insumo gastado»' : 'Marca quitada', 'ok')
		await cargar()
	}

	function alternarSeleccion(f: FilaDetalleInsumo) {
		const k = claveFila(f)
		seleccionados = seleccionados.includes(k) ? seleccionados.filter((x) => x !== k) : [...seleccionados, k]
	}

	async function marcarSeleccionados(sinInsumo: boolean) {
		const registros: RegistroExamen[] = datos.detalle
			.filter((f) => seleccionados.includes(claveFila(f)))
			.map((f) => ({ identificacion: f.identificacion, fecha: f.fecha, codexamen: f.codexamen }))
		if (registros.length === 0) return
		const r = await marcarSinInsumoLote(
			registros,
			sinInsumo,
			sinInsumo ? 'Sin insumo gastado (lote remitido / no consumido)' : ''
		)
		if (!r.ok) {
			toast('No se pudo actualizar el lote', 'error')
			return
		}
		toast(`${r.actualizados} registro(s) ${sinInsumo ? 'marcados sin insumo' : 'sin marca'}`, 'ok')
		seleccionados = []
		await cargar()
	}

	// ---------------- Catálogo ----------------
	let borradorInsumo = $state<Partial<Insumo> | null>(null)
	let guardandoInsumo = $state(false)
	let busquedaExamen = $state('')
	let examenReceta = $state('')
	let recetaBorrador = $state<Array<{ insumo_id: number; cantidad: number }>>([])
	let guardandoReceta = $state(false)

	const procedimientosFiltro = $derived(
		procedimientos
			.filter((p) => {
				const q = busquedaExamen.trim().toLowerCase()
				if (!q) return true
				return `${p.nombre ?? ''} ${p.codigo ?? ''} ${p.abreviatura ?? ''}`.toLowerCase().includes(q)
			})
			.slice(0, 60)
	)

	const insumosActivos = $derived(catalogo.insumos.filter((i) => i.activo))

	function nuevoInsumo() {
		borradorInsumo = { id: 0, nombre: '', unidad: '', costo: 0, activo: true, notas: '' }
	}

	function editarInsumo(i: Insumo) {
		borradorInsumo = { ...i }
	}

	async function guardarBorradorInsumo() {
		if (!borradorInsumo) return
		if (!String(borradorInsumo.nombre ?? '').trim()) {
			toast('Escriba el nombre del insumo', 'error')
			return
		}
		guardandoInsumo = true
		const r = await guardarInsumo(borradorInsumo)
		guardandoInsumo = false
		if (r.error) {
			toast(r.error, 'error')
			return
		}
		toast('Insumo guardado', 'ok')
		borradorInsumo = null
		await cargarCatalogo()
		await cargar()
	}

	async function quitarInsumo(i: Insumo) {
		if (!window.confirm(`¿Eliminar el insumo "${i.nombre}"? También se quitará de las recetas.`)) return
		const ok = await eliminarInsumo(i.id)
		if (!ok) {
			toast('No se pudo eliminar', 'error')
			return
		}
		toast('Insumo eliminado', 'ok')
		await cargarCatalogo()
		await cargar()
	}

	/** Carga en el editor la receta del examen elegido. */
	function abrirReceta(codexamen: string) {
		examenReceta = codexamen
		const r = catalogo.recetas.find((x) => x.codexamen === codexamen)
		recetaBorrador = (r?.items ?? []).map((it) => ({ insumo_id: it.insumo_id, cantidad: it.cantidad }))
	}

	function agregarLineaReceta() {
		const usados = new Set(recetaBorrador.map((x) => x.insumo_id))
		const libre = insumosActivos.find((i) => !usados.has(i.id))
		if (!libre) {
			toast('Todos los insumos activos ya están en la receta', 'info')
			return
		}
		recetaBorrador = [...recetaBorrador, { insumo_id: libre.id, cantidad: 1 }]
	}

	function quitarLineaReceta(j: number) {
		recetaBorrador = recetaBorrador.filter((_, i) => i !== j)
	}

	async function guardarRecetaActual() {
		if (!examenReceta) return
		guardandoReceta = true
		const ok = await guardarReceta(examenReceta, recetaBorrador)
		guardandoReceta = false
		if (!ok) {
			toast('No se pudo guardar la receta', 'error')
			return
		}
		toast('Receta guardada', 'ok')
		await cargarCatalogo()
		await cargar()
	}

	async function borrarReceta() {
		if (!examenReceta) return
		if (!window.confirm('¿Quitar toda la receta de este examen?')) return
		const ok = await eliminarReceta(examenReceta)
		if (!ok) {
			toast('No se pudo quitar la receta', 'error')
			return
		}
		recetaBorrador = []
		toast('Receta eliminada', 'ok')
		await cargarCatalogo()
		await cargar()
	}

	// ---------------- Exportar / informe ----------------
	function exportar(tipo: 'insumos' | 'examenes' | 'detalle' | 'sinreceta') {
		if (tipo === 'insumos') descargarTexto(nombreArchivo('insumos-consumo', desde, hasta), csvPorInsumo(datos.por_insumo))
		else if (tipo === 'examenes') descargarTexto(nombreArchivo('insumos-por-examen', desde, hasta), csvPorExamen(datos.por_examen))
		else if (tipo === 'detalle') descargarTexto(nombreArchivo('insumos-detalle', desde, hasta), csvDetalleInsumos(datos.detalle))
		else descargarTexto(nombreArchivo('insumos-sin-receta', desde, hasta), csvSinReceta(datos.sin_receta))
		toast('Archivo generado', 'ok')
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
		verReporte(
			reporteInsumosHtml({
				config,
				datos,
				desde,
				hasta,
				criterioEstado: estado === 'S' ? 'realizados' : estado === 'P' ? 'pendientes' : 'todos',
				conDetalle,
				conSinReceta: true,
				firmas
			}),
			'Informe de insumos'
		)
	}

	onMount(async () => {
		try {
			config = await getConfiguracion()
		} catch {
			config = null
		}
		await Promise.all([cargar(), cargarCatalogo()])
		procedimientos = await getProcedimientos()
	})
</script>

<Page thing="microscope" titulo="Insumos y gasto estimado" subtitulo="Consumo de materias primas según los exámenes realizados">
	{#snippet actions()}
		<div class="flex rounded-xl bg-neutral-200/70 p-1">
			<button
				class="rounded-lg px-3 py-1.5 text-[13px] font-bold transition {tab === 'resumen' ? 'bg-white text-brand shadow' : 'text-neutral-500'}"
				onclick={() => (tab = 'resumen')}
			>
				Resumen
			</button>
			<button
				class="rounded-lg px-3 py-1.5 text-[13px] font-bold transition {tab === 'examenes' ? 'bg-white text-brand shadow' : 'text-neutral-500'}"
				onclick={() => (tab = 'examenes')}
			>
				Exámenes
			</button>
			<button
				class="rounded-lg px-3 py-1.5 text-[13px] font-bold transition {tab === 'catalogo' ? 'bg-white text-brand shadow' : 'text-neutral-500'}"
				onclick={() => {
					tab = 'catalogo'
					if (catalogo.insumos.length === 0) cargarCatalogo()
				}}
			>
				Catálogo ({catalogo.insumos.length})
			</button>
		</div>
	{/snippet}

	<!-- Filtros -->
	<div class="mb-5 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
		<div class="flex flex-wrap items-center gap-1.5">
			{#each PRESETS as p (p.clave)}
				<button
					class="rounded-full px-3 py-1.5 text-[12px] font-bold transition {preset === p.clave ? 'bg-brand text-white shadow' : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'}"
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
				<span class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-500">Exámenes</span>
				<select
					bind:value={estado}
					onchange={() => {
						page = 1
						cargar()
					}}
					class="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
				>
					<option value="S">Realizados (consumen insumos)</option>
					<option value="P">Pendientes (proyección)</option>
					<option value="T">Todos</option>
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
				class="rounded-full px-2.5 py-1 text-[11px] font-bold transition {seleccion.length === 0 && !sinEntidad ? 'bg-brand text-white' : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'}"
				onclick={() => {
					seleccion = []
					sinEntidad = false
					page = 1
					cargar()
				}}
			>
				Todas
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
				>
					{c.etiqueta}{c.total > 0 ? ` (${c.total})` : ''}
				</button>
			{/each}
			<div class="flex-1"></div>
			<button
				class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-bold text-neutral-500 transition hover:bg-neutral-100"
				onclick={limpiarFiltros}
			>
				<Icon nombre="refrescar" tam={13} />
				Limpiar
			</button>
		</div>

		{#if estado !== 'S'}
			<p class="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-700">
				Se están incluyendo exámenes no realizados: el gasto mostrado es <b>proyectado</b>, no consumo real.
			</p>
		{/if}
	</div>

	{#if cargando}
		<Loader texto="Calculando consumo de insumos…" />
	{:else if datos.error}
		<div class="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
			<Icon nombre="alerta" tam={16} clase="mt-0.5 shrink-0" />
			<div>
				{datos.error}
				<button class="ml-2 font-bold underline" onclick={() => cargar()}>Reintentar</button>
			</div>
		</div>
	{:else if tab === 'resumen'}
		<!-- KPIs -->
		<div class="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
			<div class="rounded-2xl border border-brand/20 bg-gradient-to-br from-brand/10 to-accent/10 p-4">
				<div class="flex items-center gap-2 text-brand">
					<Icon nombre="escudo" tam={14} />
					<span class="text-[11px] font-bold uppercase tracking-wider">Gasto estimado</span>
				</div>
				<p class="mt-1 text-2xl font-extrabold tracking-[-0.02em] text-neutral-900">{formatearMoneda(datos.totales.gasto)}</p>
				<p class="text-[11px] text-neutral-500">
					{gastoPromedio(datos.totales) > 0 ? `${formatearMoneda(gastoPromedio(datos.totales))} por examen` : 'sin recetas definidas'}
					· {formatearMoneda(datos.totales.por_dia)}/día
				</p>
			</div>
			<div class="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
				<div class="flex items-center gap-2 text-neutral-400">
					<Icon nombre="resultados" tam={14} />
					<span class="text-[11px] font-bold uppercase tracking-wider">Exámenes</span>
				</div>
				<p class="mt-1 text-2xl font-extrabold tracking-[-0.02em] text-neutral-900">{datos.totales.examenes}</p>
				<p class="text-[11px] text-neutral-500">{datos.totales.realizados} realizados en el período</p>
			</div>
			<div class="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
				<div class="flex items-center gap-2 text-neutral-400">
					<Icon nombre="check" tam={14} />
					<span class="text-[11px] font-bold uppercase tracking-wider">Cobertura de recetas</span>
				</div>
				<p class="mt-1 text-2xl font-extrabold tracking-[-0.02em] text-neutral-900">{cobertura(datos.totales)}%</p>
				<p class="text-[11px] text-neutral-500">
					{datos.totales.con_receta} con receta · {datos.totales.sin_receta} sin receta
				</p>
			</div>
			<div class="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
				<div class="flex items-center gap-2 text-amber-500">
					<Icon nombre="alerta" tam={14} />
					<span class="text-[11px] font-bold uppercase tracking-wider">Sin insumo gastado</span>
				</div>
				<p class="mt-1 text-2xl font-extrabold tracking-[-0.02em] text-neutral-900">{datos.totales.excluidos}</p>
				<p class="text-[11px] text-neutral-500">remitidos o no consumidos (no suman gasto)</p>
			</div>
		</div>

		<div class="mb-3 flex flex-wrap items-center gap-2">
			<button
				class="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-[13px] font-bold text-white transition hover:bg-brand-700"
				onclick={() => verInforme(false)}
			>
				<Icon nombre="imprimir" tam={15} />
				Informe
			</button>
			<button
				class="inline-flex items-center gap-2 rounded-xl border border-brand/40 bg-white px-4 py-2.5 text-[13px] font-bold text-brand transition hover:bg-brand/5"
				onclick={() => verInforme(true)}
			>
				<Icon nombre="imprimir" tam={15} />
				Informe + detalle
			</button>
			<div class="flex-1"></div>
			<button class="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-[12px] font-bold text-neutral-700 transition hover:bg-neutral-50" onclick={() => exportar('insumos')}>
				CSV consumo
			</button>
			<button class="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-[12px] font-bold text-neutral-700 transition hover:bg-neutral-50" onclick={() => exportar('examenes')}>
				CSV por examen
			</button>
			<button class="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-[12px] font-bold text-neutral-700 transition hover:bg-neutral-50" onclick={() => exportar('detalle')}>
				CSV detalle
			</button>
		</div>

		<!-- Consumo por insumo -->
		<div class="mb-5 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
			<div class="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-4 py-3">
				<p class="text-sm font-bold text-neutral-800">Consumo por insumo</p>
				{#if resumen.principal}
					<p class="text-[11px] text-neutral-500">
						Mayor consumo: <b>{resumen.principal.nombre}</b> ({resumen.principal.pct}% del gasto) ·
						{resumen.insumos80} insumo(s) concentran el 80%
					</p>
				{/if}
			</div>
			{#if datos.por_insumo.length === 0}
				<p class="px-4 py-6 text-[13px] text-neutral-400">
					Ningún examen del período tiene receta de insumos definida. Ve a la pestaña <b>Catálogo</b> para
					crear los insumos y asignarlos a cada examen.
				</p>
			{:else}
				<div class="overflow-x-auto">
					<table class="w-full text-left text-[13px]">
						<thead class="bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500">
							<tr>
								<th class="px-4 py-2 font-bold">Insumo</th>
								<th class="px-3 py-2 text-right font-bold">Cantidad</th>
								<th class="px-3 py-2 text-right font-bold">Costo unitario</th>
								<th class="px-3 py-2 text-right font-bold">Costo total</th>
								<th class="px-3 py-2 font-bold">% del gasto</th>
								<th class="px-4 py-2 text-right font-bold">Exámenes</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-neutral-100">
							{#each datos.por_insumo as f (f.insumo_id)}
								<tr class="transition hover:bg-neutral-50">
									<td class="px-4 py-2 font-semibold text-neutral-800">{f.nombre}</td>
									<td class="px-3 py-2 text-right text-neutral-600">
										{formatearCantidad(f.cantidad)}{f.unidad ? ` ${f.unidad}` : ''}
									</td>
									<td class="px-3 py-2 text-right text-neutral-600">{formatearMoneda(f.costo_unitario)}</td>
									<td class="px-3 py-2 text-right font-bold text-neutral-800">{formatearMoneda(f.costo_total)}</td>
									<td class="px-3 py-2">
										<div class="flex items-center gap-2">
											<div class="h-1.5 w-24 overflow-hidden rounded-full bg-neutral-100">
												<div class="h-full rounded-full bg-brand" style={`width:${Math.min(100, f.pct)}%`}></div>
											</div>
											<span class="text-[11px] text-neutral-500">{f.pct}%</span>
										</div>
									</td>
									<td class="px-4 py-2 text-right text-neutral-600">{f.examenes}</td>
								</tr>
							{/each}
							<tr class="bg-neutral-50 font-bold">
								<td class="px-4 py-2">TOTAL</td>
								<td colspan="2"></td>
								<td class="px-3 py-2 text-right">{formatearMoneda(datos.totales.gasto)}</td>
								<td colspan="2"></td>
							</tr>
						</tbody>
					</table>
				</div>
			{/if}
		</div>

		<!-- Gasto por examen -->
		{#if datos.por_examen.length > 0}
			<div class="mb-5 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
				<p class="border-b border-neutral-100 px-4 py-3 text-sm font-bold text-neutral-800">Gasto por tipo de examen</p>
				<div class="max-h-[45vh] overflow-y-auto">
					<table class="w-full text-left text-[13px]">
						<thead class="bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500">
							<tr>
								<th class="px-4 py-2 font-bold">Examen</th>
								<th class="px-3 py-2 text-right font-bold">Exámenes</th>
								<th class="px-3 py-2 text-right font-bold">Insumos</th>
								<th class="px-3 py-2 text-right font-bold">Costo promedio</th>
								<th class="px-4 py-2 text-right font-bold">Costo total</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-neutral-100">
							{#each datos.por_examen as f (f.codexamen)}
								<tr class="transition hover:bg-neutral-50">
									<td class="px-4 py-2">
										<span class="font-semibold text-neutral-800">{f.examen}</span>
										<span class="ml-1 text-[11px] text-neutral-400">{f.codexamen}</span>
									</td>
									<td class="px-3 py-2 text-right text-neutral-600">{f.examenes}</td>
									<td class="px-3 py-2 text-right text-neutral-600">{f.lineas}</td>
									<td class="px-3 py-2 text-right text-neutral-600">{formatearMoneda(f.costo_promedio)}</td>
									<td class="px-4 py-2 text-right font-bold text-neutral-800">{formatearMoneda(f.costo_total)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
		{/if}

		<!-- Exámenes sin receta -->
		{#if datos.sin_receta.length > 0}
			<div class="rounded-2xl border border-amber-200 bg-amber-50 p-4">
				<div class="flex flex-wrap items-center gap-2">
					<Icon nombre="alerta" tam={16} clase="text-amber-600" />
					<p class="text-[13px] font-bold text-amber-800">
						{datos.sin_receta.length} examen(es) sin receta definida: su gasto no se está estimando
					</p>
					<div class="flex-1"></div>
					<button class="text-[12px] font-bold text-amber-800 underline" onclick={() => tab = 'catalogo'}>
						Completar en el catálogo
					</button>
				</div>
				<div class="mt-2 flex flex-wrap gap-1.5">
					{#each datos.sin_receta.slice(0, 30) as f (f.codexamen)}
						<button
							class="rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-amber-800 shadow-sm transition hover:bg-amber-100"
							onclick={() => {
								tab = 'catalogo'
								busquedaExamen = f.examen
								abrirReceta(f.codexamen)
							}}
							title="Definir su receta"
						>
							{f.examen} ({f.examenes})
						</button>
					{/each}
				</div>
			</div>
		{/if}
	{:else if tab === 'examenes'}
		<!-- Detalle por registro + marcas -->
		<div class="mb-3 flex flex-wrap items-center gap-2">
			<p class="text-sm font-bold text-neutral-800">Exámenes del período ({datos.total})</p>
			<span class="text-[12px] text-neutral-400">página {datos.page} de {datos.pages}</span>
			<div class="flex-1"></div>
			{#if seleccionados.length > 0}
				<span class="text-[12px] font-bold text-brand">{seleccionados.length} seleccionado(s)</span>
				<button
					class="rounded-xl bg-amber-500 px-3 py-2 text-[12px] font-bold text-white transition hover:bg-amber-600"
					onclick={() => marcarSeleccionados(true)}
				>
					Marcar sin insumo
				</button>
				<button
					class="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-[12px] font-bold text-neutral-700 transition hover:bg-neutral-50"
					onclick={() => marcarSeleccionados(false)}
				>
					Quitar marca
				</button>
			{/if}
			<label class="ml-2 flex items-center gap-1.5 text-[12px] text-neutral-500">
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

		{#if datos.detalle.length === 0}
			<EmptyState icono="buscar" titulo="Sin exámenes" subtitulo="No hay registros que cumplan los filtros." />
		{:else}
			<div class="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
				<div class="max-h-[62vh] divide-y divide-neutral-100 overflow-y-auto">
					{#each datos.detalle as f (claveFila(f))}
						{@const k = claveFila(f)}
						<div class="flex flex-wrap items-center gap-3 px-4 py-2.5 transition hover:bg-neutral-50">
							<input
								type="checkbox"
								class="h-4 w-4 shrink-0"
								checked={seleccionados.includes(k)}
								onchange={() => alternarSeleccion(f)}
								title="Seleccionar para marcar en lote"
							/>
							<div class="min-w-0 flex-1">
								<p class="truncate text-[13px] font-bold text-neutral-800">
									{f.examen} <span class="text-[11px] font-normal text-neutral-400">{f.codexamen}</span>
								</p>
								<p class="truncate text-[11px] text-neutral-500">
									{f.paciente || f.identificacion} · {formatearFechaMedia(f.fecha)} · {etiquetaEntidad(f.entidad)}
									{#if f.realizado !== 'S'}
										<span class="text-amber-600">· pendiente</span>
									{/if}
									{#if f.excluido && f.motivo}
										<span class="text-amber-700">· {f.motivo}</span>
									{/if}
								</p>
							</div>
							<span class="shrink-0 text-[12px] font-bold {f.excluido ? 'text-neutral-300 line-through' : 'text-neutral-700'}">
								{formatearMoneda(f.costo)}
							</span>
							<span class="shrink-0 text-[11px] text-neutral-400">{f.lineas} insumo(s)</span>
							<button
								class="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition {f.excluido
									? 'bg-amber-100 text-amber-700 hover:bg-amber-200'
									: 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'}"
								onclick={() => alternarSinInsumo(f)}
								disabled={marcando === k}
								title="Marcar o quitar «sin insumo gastado» (p. ej. remitido a laboratorio foráneo)"
							>
								{marcando === k ? '…' : f.excluido ? 'Sin insumo' : 'Con insumo'}
							</button>
						</div>
					{/each}
				</div>
			</div>
			<p class="mt-3 text-[11px] italic leading-snug text-neutral-400">
				«Sin insumo» excluye ese registro del cálculo de gasto (marca guardada por examen: identificación +
				fecha + código). Márcalo cuando el examen se remitió a un laboratorio foráneo o no consumió reactivos.
			</p>
		{/if}
	{:else}
		<!-- Catálogo de insumos y recetas -->
		{#if cargandoCatalogo}
			<Loader texto="Cargando catálogo…" />
		{:else}
			{#if catalogo.error}
				<div class="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
					<Icon nombre="alerta" tam={16} clase="mt-0.5 shrink-0" />
					{catalogo.error}
				</div>
			{/if}

			<div class="grid gap-4 lg:grid-cols-[1fr_360px]">
				<!-- Insumos -->
				<div class="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
					<div class="mb-3 flex flex-wrap items-center gap-2">
						<p class="text-sm font-bold text-neutral-800">Insumos / materias primas</p>
						<span class="text-[11px] text-neutral-400">{catalogo.insumos.length} registrados</span>
						<div class="flex-1"></div>
						<button
							class="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-[12px] font-bold text-white transition hover:bg-brand-700"
							onclick={nuevoInsumo}
						>
							<Icon nombre="mas" tam={13} />
							Nuevo insumo
						</button>
					</div>

					{#if borradorInsumo}
						<div class="mb-3 rounded-xl border border-brand/30 bg-brand/5 p-3">
							<div class="grid gap-3 sm:grid-cols-2">
								<label class="block">
									<span class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-500">Nombre *</span>
									<input
										bind:value={borradorInsumo.nombre}
										placeholder="Ej.: Tubo EDTA"
										class="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand"
									/>
								</label>
								<label class="block">
									<span class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-500">Unidad</span>
									<input
										bind:value={borradorInsumo.unidad}
										placeholder="unidad, mL, par, tira…"
										class="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand"
									/>
								</label>
								<label class="block">
									<span class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-500">Costo unitario</span>
									<input
										type="number"
										step="0.0001"
										min="0"
										bind:value={borradorInsumo.costo}
										class="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand"
									/>
								</label>
								<label class="flex items-end gap-2 pb-1 text-[12px] text-neutral-600">
									<input type="checkbox" bind:checked={borradorInsumo.activo} />
									Activo (disponible para recetas)
								</label>
							</div>
							<div class="mt-3 flex justify-end gap-2">
								<button
									class="rounded-xl border border-neutral-300 px-3 py-2 text-[12px] font-bold text-neutral-600 transition hover:bg-neutral-50"
									onclick={() => (borradorInsumo = null)}
								>
									Cancelar
								</button>
								<button
									class="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-[12px] font-bold text-white transition hover:bg-brand-700 disabled:opacity-60"
									onclick={guardarBorradorInsumo}
									disabled={guardandoInsumo}
								>
									<Icon nombre="check" tam={13} />
									{guardandoInsumo ? 'Guardando…' : 'Guardar insumo'}
								</button>
							</div>
						</div>
					{/if}

					{#if catalogo.insumos.length === 0}
						<EmptyState
							icono="resultados"
							titulo="Sin insumos registrados"
							subtitulo="Crea las materias primas (reactivos, tubos, guantes…) con su costo unitario para poder estimar el gasto."
						/>
					{:else}
						<div class="max-h-[50vh] overflow-y-auto">
							<table class="w-full text-left text-[13px]">
								<thead class="bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500">
									<tr>
										<th class="px-3 py-2 font-bold">Insumo</th>
										<th class="px-3 py-2 font-bold">Unidad</th>
										<th class="px-3 py-2 text-right font-bold">Costo</th>
										<th class="px-3 py-2 text-right font-bold">Recetas</th>
										<th class="px-3 py-2"></th>
									</tr>
								</thead>
								<tbody class="divide-y divide-neutral-100">
									{#each catalogo.insumos as i (i.id)}
										{@const usos = catalogo.recetas.filter((r) => r.items.some((it) => it.insumo_id === i.id)).length}
										<tr class={i.activo ? '' : 'opacity-50'}>
											<td class="px-3 py-2 font-semibold text-neutral-800">
												{i.nombre}
												{#if !i.activo}<span class="ml-1 text-[10px] font-bold uppercase text-neutral-400">inactivo</span>{/if}
											</td>
											<td class="px-3 py-2 text-neutral-500">{i.unidad || '—'}</td>
											<td class="px-3 py-2 text-right text-neutral-600">{formatearMoneda(i.costo)}</td>
											<td class="px-3 py-2 text-right text-neutral-500">{usos}</td>
											<td class="px-3 py-2">
												<div class="flex justify-end gap-1">
													<button class="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-brand" onclick={() => editarInsumo(i)} title="Editar">
														<Icon nombre="lapiz" tam={14} />
													</button>
													<button class="rounded-lg p-1.5 text-neutral-400 transition hover:bg-red-50 hover:text-red-600" onclick={() => quitarInsumo(i)} title="Eliminar">
														<Icon nombre="eliminar" tam={14} />
													</button>
												</div>
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</div>

				<!-- Receta por examen -->
				<div class="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
					<p class="text-sm font-bold text-neutral-800">Receta por examen</p>
					<p class="mt-0.5 text-[11px] text-neutral-500">
						Indica cuánto consume cada examen. El gasto se estima como cantidad × costo unitario.
					</p>

					<input
						bind:value={busquedaExamen}
						type="text"
						placeholder="Buscar examen…"
						class="mt-3 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand"
					/>
					<div class="mt-2 max-h-40 overflow-y-auto rounded-xl border border-neutral-100">
						{#each procedimientosFiltro as p (p.codigo)}
							{@const tiene = catalogo.recetas.some((r) => r.codexamen === p.codigo)}
							<button
								class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] transition {examenReceta === p.codigo ? 'bg-brand/10 font-bold text-brand' : 'hover:bg-neutral-50'}"
								onclick={() => abrirReceta(p.codigo ?? '')}
							>
								<span class="min-w-0 flex-1 truncate">{p.nombre}</span>
								{#if tiene}
									<span class="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">con receta</span>
								{/if}
							</button>
						{/each}
					</div>

					{#if examenReceta}
						<div class="mt-4 rounded-xl border border-neutral-200 p-3">
							<p class="text-[12px] font-bold text-neutral-700">
								{procedimientos.find((p) => p.codigo === examenReceta)?.nombre ?? examenReceta}
								<span class="ml-1 text-[11px] font-normal text-neutral-400">{examenReceta}</span>
							</p>
							<div class="mt-2 space-y-2">
								{#each recetaBorrador as linea, j}
									<div class="flex items-center gap-2">
										<select
											bind:value={linea.insumo_id}
											class="min-w-0 flex-1 rounded-lg border border-neutral-300 px-2 py-1.5 text-[12px] outline-none focus:border-brand"
										>
											{#each insumosActivos as i (i.id)}
												<option value={i.id}>{i.nombre} ({formatearMoneda(i.costo)}{i.unidad ? ` / ${i.unidad}` : ''})</option>
											{/each}
										</select>
										<input
											type="number"
											step="0.0001"
											min="0"
											bind:value={linea.cantidad}
											class="w-20 rounded-lg border border-neutral-300 px-2 py-1.5 text-[12px] outline-none focus:border-brand"
											title="Cantidad por examen"
										/>
										<button class="rounded-lg p-1.5 text-neutral-400 transition hover:bg-red-50 hover:text-red-600" onclick={() => quitarLineaReceta(j)} title="Quitar">
											<Icon nombre="eliminar" tam={13} />
										</button>
									</div>
								{/each}
								{#if recetaBorrador.length === 0}
									<p class="text-[11px] text-neutral-400">Sin insumos en la receta.</p>
								{/if}
							</div>
							<div class="mt-3 flex flex-wrap gap-2">
								<button
									class="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-neutral-300 px-2.5 py-1.5 text-[11px] font-bold text-neutral-600 transition hover:bg-neutral-50"
									onclick={agregarLineaReceta}
								>
									<Icon nombre="mas" tam={12} />
									Agregar insumo
								</button>
								<div class="flex-1"></div>
								<button
									class="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-[11px] font-bold text-neutral-600 transition hover:bg-neutral-50"
									onclick={borrarReceta}
								>
									Quitar receta
								</button>
								<button
									class="rounded-lg bg-brand px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-brand-700 disabled:opacity-60"
									onclick={guardarRecetaActual}
									disabled={guardandoReceta}
								>
									{guardandoReceta ? 'Guardando…' : 'Guardar receta'}
								</button>
							</div>
							{#if recetaBorrador.length > 0}
								{@const costo = recetaBorrador.reduce((s, l) => {
									const ins = catalogo.insumos.find((i) => i.id === l.insumo_id)
									return s + (ins ? Number(ins.costo) * Number(l.cantidad) : 0)
								}, 0)}
								<p class="mt-2 text-[11px] text-neutral-500">
									Costo estimado por examen: <b>{formatearMoneda(costo)}</b>
								</p>
							{/if}
						</div>
					{:else}
						<p class="mt-3 text-[11px] text-neutral-400">Elige un examen de la lista para editar su receta.</p>
					{/if}
				</div>
			</div>
		{/if}
	{/if}
</Page>
