<script lang="ts">
	import { onMount } from 'svelte'
	import { getExamenesFecha, getPacientesFecha, nombresPacientes, setEntidadExamen, type ExamenFechaRow, type NombrePaciente } from '../lib/api/laboratorio'
	import { entidadesDatos, etiquetaEntidad } from '../lib/api/entidades'
	import { entidadesSugeridas } from '../lib/entidades/resumen'
	import { navigate } from '../lib/router.svelte'
	import type { Paciente } from '../lib/models/models'
	import { nombreCompletoPaciente } from '../lib/models/models'
	import { examenRealizado } from '../lib/models/models'
	import { hoyISO, formatearFechaMedia, sumarDiasISO } from '../lib/utils/format'
	import { claseIconoGenero, iconoGenero } from '../lib/ui/genero'
	import { toast } from '../lib/stores/toast.svelte'
	import Icon from '../lib/ui/Icon.svelte'
	import Loader from '../lib/ui/Loader.svelte'
	import EmptyState from '../lib/ui/EmptyState.svelte'
	import HoverCard from '../lib/ui/HoverCard.svelte'
	import StatusPill from '../lib/ui/StatusPill.svelte'
	import Thing from '../lib/ui/Thing.svelte'

	let vista = $state<'hoy' | 'dias'>('hoy')
	let pacientesHoy = $state<Paciente[]>([])
	let filasHoy = $state<ExamenFechaRow[]>([])
	let abiertosHoy = $state<string[]>([])
	let cargandoHoy = $state(true)

	let dias = $state<Array<{ fecha: string; total: number; realizados: number; pacientes: number }>>([])
	let cargandoDias = $state(false)
	let diasCargados = $state(false)
	let diaAbierto = $state('')
	let filasDia = $state<ExamenFechaRow[]>([])
	let cargandoDia = $state(false)
	/** Nombre y género de los pacientes del día abierto (para el icono de género). */
	let datosDia = $state<Record<string, NombrePaciente>>({})

	// ---------------- Filtro por entidad ----------------
	/** '' = todas · '__sin__' = sin entidad · otro = nombre exacto. */
	let entidadFiltro = $state('')
	/** Catálogo de entidades (exámenes + tabla entidades). */
	let catalogo = $state<string[]>([])

	function coincide(r: ExamenFechaRow): boolean {
		const en = String(r.entidad ?? '').trim()
		if (entidadFiltro === '') return true
		if (entidadFiltro === '__sin__') return en === ''
		return en === entidadFiltro
	}

	function coincidePaciente(p: Paciente): boolean {
		const en = String(p.entidad ?? '').trim()
		if (entidadFiltro === '') return true
		if (entidadFiltro === '__sin__') return en === ''
		return en === entidadFiltro
	}

	const DIAS_ATRAS = 21

	async function cargarCatalogo() {
		const d = await entidadesDatos({ fechaInicio: hoyISO(), fechaFin: hoyISO(), perPage: 1 })
		// Sin nombres numéricos (valores de relleno que no son entidades reales).
		catalogo = entidadesSugeridas(d.entidades)
	}

	async function cargarHoy() {
		cargandoHoy = true
		const [ps, filas] = await Promise.all([getPacientesFecha(hoyISO()), getExamenesFecha(hoyISO())])
		pacientesHoy = ps
		filasHoy = filas
		cargandoHoy = false
	}

	async function cargarDias() {
		if (diasCargados && !cargandoDias) return
		cargandoDias = true
		dias = []
		const fechas = Array.from({ length: DIAS_ATRAS }, (_, i) => sumarDiasISO(hoyISO(), -i))
		const resultados = await Promise.all(fechas.map((f) => getExamenesFecha(f)))
		fechas.forEach((fecha, i) => {
			// El filtro de entidad se aplica antes de contar el día.
			const filas = resultados[i].filter(coincide)
			if (filas.length === 0) return
			const pacientesUnicos = new Set(filas.map((f2) => f2.identificacion ?? '')).size
			dias.push({
				fecha,
				total: filas.length,
				realizados: filas.filter((f2) => examenRealizado(f2)).length,
				pacientes: pacientesUnicos
			})
		})
		cargandoDias = false
		diasCargados = true
	}

	async function abrirDia(fecha: string) {
		diaAbierto = fecha
		cargandoDia = true
		filasDia = await getExamenesFecha(fecha)
		cargandoDia = false
		// Nombres y género de los pacientes de ese día (para mostrarlos junto al icono).
		const ids = Array.from(new Set(filasDia.map((r) => r.identificacion ?? '').filter(Boolean)))
		if (ids.length === 0) {
			datosDia = {}
			return
		}
		const lista = await nombresPacientes(ids)
		datosDia = Object.fromEntries(lista.map((n) => [n.identificacion ?? '', n]))
	}

	/** Datos conocidos del paciente de una fila (nombre y género), si se pudieron cargar. */
	function pacienteDe(identificacion: string): NombrePaciente | undefined {
		return datosDia[identificacion]
	}

	/** Al cambiar el filtro se recalculan las vistas ya cargadas. */
	function aplicarFiltro(valor: string) {
		entidadFiltro = valor
		if (vista === 'hoy') cargarHoy()
		else if (diasCargados) {
			diasCargados = false
			cargarDias()
			if (diaAbierto) abrirDia(diaAbierto)
		}
	}

	onMount(() => {
		cargarHoy()
		cargarCatalogo()
	})

	interface GrupoDia {
		identificacion: string
		filas: ExamenFechaRow[]
	}

	function agrupar(filas: ExamenFechaRow[], filtro: (r: ExamenFechaRow) => boolean): GrupoDia[] {
		const mapa = new Map<string, GrupoDia>()
		for (const r of filas) {
			if (!filtro(r)) continue
			const id = r.identificacion ?? ''
			if (!mapa.has(id)) mapa.set(id, { identificacion: id, filas: [] })
			mapa.get(id)!.filas.push(r)
		}
		return Array.from(mapa.values()).sort((a, b) => a.identificacion.localeCompare(b.identificacion))
	}

	const gruposDia = $derived(agrupar(filasDia, coincide))
	const gruposHoy = $derived(agrupar(filasHoy, coincide))
	const filasHoyFiltradas = $derived(filasHoy.filter(coincide))
	// Se muestran los pacientes cuya entidad coincide con el filtro y también
	// aquellos que tienen algún examen de hoy de esa entidad (aunque el dato del
	// paciente sea otro, p. ej. sin entidad en la ficha).
	const pacientesHoyFiltrados = $derived(
		entidadFiltro === ''
			? pacientesHoy
			: pacientesHoy.filter(
					(p) => coincidePaciente(p) || filasHoyFiltradas.some((r) => r.identificacion === p.identificacion)
				)
	)

	function abrir(p: Paciente) {
		navigate(`/paciente/${encodeURIComponent(p.identificacion ?? '')}/examenes`)
	}

	// ---------------- Cambiar la entidad de un registro de examen ----------------
	let editando = $state('')
	let nuevaEntidad = $state('')
	let guardando = $state('')

	function clave(r: ExamenFechaRow): string {
		return `${r.identificacion ?? ''}|${r.fecha ?? ''}|${r.codexamen ?? ''}`
	}

	function comenzar(r: ExamenFechaRow) {
		editando = clave(r)
		nuevaEntidad = String(r.entidad ?? '').trim()
	}

	function cancelar() {
		editando = ''
		nuevaEntidad = ''
	}

	/** Guarda la entidad de ESE registro (examenes: identificación + fecha + código). */
	async function guardar(r: ExamenFechaRow) {
		const k = clave(r)
		guardando = k
		const ok = await setEntidadExamen(r.identificacion ?? '', r.fecha ?? '', r.codexamen ?? '', nuevaEntidad)
		guardando = ''
		if (!ok) {
			toast('No se pudo actualizar la entidad', 'error')
			return
		}
		// Refresco local para no recargar toda la vista.
		const aplicar = (f: ExamenFechaRow) => (clave(f) === k ? { ...f, entidad: nuevaEntidad } : f)
		filasHoy = filasHoy.map(aplicar)
		filasDia = filasDia.map(aplicar)
		pacientesHoy = pacientesHoy.map((p) =>
			p.identificacion === r.identificacion && nuevaEntidad !== '' ? { ...p, entidad: nuevaEntidad } : p
		)
		toast(`Entidad de ${r.nombre ?? r.codexamen} → ${etiquetaEntidad(nuevaEntidad)}`, 'ok')
		cancelar()
		await cargarCatalogo()
	}

	function alternarHoy(identificacion: string) {
		abiertosHoy = abiertosHoy.includes(identificacion)
			? abiertosHoy.filter((x) => x !== identificacion)
			: [...abiertosHoy, identificacion]
	}
</script>

{#snippet examenFila(r: ExamenFechaRow, conFecha: boolean)}
	{@const k = clave(r)}
	{@const enEdicion = editando === k}
	<div class="flex flex-wrap items-center gap-2 py-0.5">
		<span class="min-w-0 flex-1 truncate text-[13px] text-neutral-700">
			{r.nombre ?? r.codexamen}
			{#if conFecha}<span class="text-[11px] text-neutral-400">· {formatearFechaMedia(r.fecha ?? '')}</span>{/if}
		</span>
		<StatusPill
			texto={examenRealizado(r) ? 'Realizado' : 'Pendiente'}
			icono={examenRealizado(r) ? 'check' : 'reloj'}
			color={examenRealizado(r) ? 'emerald' : 'amber'}
		/>
		{#if enEdicion}
			<select
				bind:value={nuevaEntidad}
				class="rounded-lg border border-brand/40 bg-white px-2 py-1 text-[12px] outline-none focus:border-brand"
			>
				<option value="">Sin entidad</option>
				{#each catalogo as en (en)}
					<option value={en}>{en}</option>
				{/each}
			</select>
			<button
				class="rounded-lg bg-brand px-2.5 py-1 text-[12px] font-bold text-white transition hover:bg-brand-700 disabled:opacity-60"
				disabled={guardando === k}
				onclick={() => guardar(r)}
				title="Guardar la entidad de este examen"
			>
				{guardando === k ? '…' : 'Guardar'}
			</button>
			<button class="rounded-lg p-1 text-neutral-400 transition hover:bg-neutral-100" onclick={cancelar} title="Cancelar">
				<Icon nombre="cerrar" tam={13} />
			</button>
		{:else}
			<button
				class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold transition {r.entidad
					? 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
					: 'bg-amber-100 text-amber-700 hover:bg-amber-200'}"
				onclick={() => comenzar(r)}
				title="Cambiar la entidad de este registro de examen"
			>
				<Icon nombre="lapiz" tam={10} />
				{etiquetaEntidad(r.entidad)}
			</button>
		{/if}
	</div>
{/snippet}

<div class="mx-auto w-full max-w-5xl px-5 py-8 sm:px-8">
	<div class="mb-6 flex flex-wrap items-center justify-between gap-3">
		<Thing nombre="medical-report" tam={40} clase="drop-shadow-sm" />
		<div class="min-w-0 flex-1">
			<h1 class="text-2xl font-bold tracking-[-0.02em] text-neutral-900">Resultados</h1>
			<p class="mt-0.5 text-sm text-neutral-500">
				{#if vista === 'hoy'}
					Pacientes con exámenes el {formatearFechaMedia(hoyISO())}
				{:else}
					Días con resultados registrados (últimos {DIAS_ATRAS} días)
				{/if}
			</p>
		</div>
		<div class="flex rounded-xl bg-neutral-200/70 p-1">
			<button
				class="rounded-lg px-4 py-1.5 text-sm font-bold transition {vista === 'hoy' ? 'bg-white text-brand shadow' : 'text-neutral-500'}"
				onclick={() => {
					vista = 'hoy'
					cargarHoy()
				}}
			>
				Hoy
			</button>
			<button
				class="rounded-lg px-4 py-1.5 text-sm font-bold transition {vista === 'dias' ? 'bg-white text-brand shadow' : 'text-neutral-500'}"
				onclick={() => {
					vista = 'dias'
					cargarDias()
				}}
			>
				Días con resultados
			</button>
		</div>
	</div>

	<!-- Filtro por entidad -->
	<div class="mb-4 flex flex-wrap items-center gap-2">
		<span class="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-neutral-500">
			<Icon nombre="escudo" tam={13} />
			Entidad
		</span>
		<select
			value={entidadFiltro}
			onchange={(e) => aplicarFiltro(e.currentTarget.value)}
			class="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-[13px] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
		>
			<option value="">Todas las entidades</option>
			<option value="__sin__">Sin entidad asignada</option>
			{#each catalogo as en (en)}
				<option value={en}>{en}</option>
			{/each}
		</select>
		{#if entidadFiltro !== ''}
			<span class="rounded-full bg-brand/10 px-2.5 py-1 text-[11px] font-bold text-brand">
				{entidadFiltro === '__sin__' ? 'Sin entidad' : entidadFiltro}
			</span>
			<button
				class="rounded-lg px-2 py-1 text-[12px] font-bold text-neutral-500 transition hover:bg-neutral-100"
				onclick={() => aplicarFiltro('')}
			>
				Quitar filtro
			</button>
		{/if}
		<div class="flex-1"></div>
		<p class="text-[11px] text-neutral-400">
			El cambio de entidad se guarda en <code>examenes</code> para ese registro (identificación + fecha + examen).
		</p>
	</div>

	{#if vista === 'hoy'}
		{#if cargandoHoy}
			<Loader texto="Consultando exámenes del día…" />
		{:else if pacientesHoyFiltrados.length === 0 && filasHoyFiltradas.length === 0}
			<EmptyState
				thing="stethoscope"
				icono="calendario"
				titulo="Sin exámenes hoy"
				subtitulo={entidadFiltro !== ''
					? 'Ningún examen de hoy coincide con la entidad seleccionada.'
					: 'No hay pacientes con exámenes registrados para la fecha de hoy.'}
			/>
		{:else}
			<div class="space-y-2.5">
				{#each pacientesHoyFiltrados as p (p.identificacion)}
					{@const grupo = gruposHoy.find((g) => g.identificacion === p.identificacion)}
					{@const abierto = abiertosHoy.includes(p.identificacion ?? '')}
					{@const ig = iconoGenero(p.genero)}
					<HoverCard>
						<div class="flex items-center gap-3 p-4">
							<button
								class="flex min-w-0 flex-1 items-center gap-3 text-left"
								onclick={() => abrir(p)}
								title="Ver exámenes del paciente"
							>
								<div class="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#0a7cff] to-[#0e7490] font-extrabold text-white">
									{nombreCompletoPaciente(p)
										.split(/\s+/)
										.slice(0, 2)
										.map((s) => s.charAt(0))
										.join('')
										.toUpperCase()}
								</div>
								<div class="min-w-0 flex-1">
									<p class="flex items-center gap-1.5 truncate text-sm font-bold text-neutral-800">
										<span class="truncate">{nombreCompletoPaciente(p)}</span>
										<Thing nombre={ig.thing} tam={24} clase={claseIconoGenero(p.genero)} titulo={ig.titulo} />
									</p>
									<p class="text-[12px] text-neutral-500">CC {p.identificacion}{#if p.entidad} · {p.entidad}{/if}</p>
								</div>
							</button>
							{#if grupo}
								<button
									class="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[11px] font-bold text-neutral-600 transition hover:bg-neutral-50"
									onclick={() => alternarHoy(p.identificacion ?? '')}
								>
									{grupo.filas.length} examen{grupo.filas.length > 1 ? 'es' : ''}
									<Icon nombre={abierto ? 'atras' : 'siguiente'} tam={11} clase="ml-1 inline" />
								</button>
							{/if}
						</div>
						{#if abierto && grupo}
							<div class="border-t border-neutral-100 px-4 py-2">
								{#each grupo.filas as r (clave(r))}
									{@render examenFila(r, false)}
								{/each}
							</div>
						{/if}
					</HoverCard>
				{/each}
			</div>
		{/if}
	{:else}
		{#if cargandoDias}
			<Loader texto="Buscando días con resultados…" />
		{:else if dias.length === 0}
			<EmptyState
				icono="resultados"
				titulo="Sin resultados en los últimos días"
				subtitulo={entidadFiltro !== ''
					? 'Ningún examen de los últimos días coincide con la entidad seleccionada.'
					: `No se encontraron exámenes en los últimos ${DIAS_ATRAS} días.`}
			/>
		{:else}
			<div class="space-y-2.5">
				{#each dias as d (d.fecha)}
					<div class="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
						<button class="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-neutral-50" onclick={() => abrirDia(d.fecha)}>
							<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
								<Icon nombre="calendario" tam={17} />
							</div>
							<span class="min-w-0 flex-1 font-bold text-neutral-800">{formatearFechaMedia(d.fecha)}</span>
							<span class="hidden text-[12px] text-neutral-500 sm:inline">{d.pacientes} pacientes</span>
							<span class="text-[12px] text-neutral-500">
								{d.total} examen{d.total > 1 ? 'es' : ''} · {d.realizados} realizados
							</span>
							<Icon nombre="siguiente" tam={15} clase="text-neutral-300" />
						</button>
						{#if diaAbierto === d.fecha}
							<div class="border-t border-neutral-100 px-4 pb-3 pt-2">
								{#if cargandoDia}
									<Loader texto="" tam={18} />
								{:else if gruposDia.length === 0}
									<p class="py-2 text-[13px] text-neutral-400">Sin exámenes ese día con el filtro aplicado.</p>
								{:else}
									<div class="space-y-2">
										{#each gruposDia as g (g.identificacion)}
											{@const info = pacienteDe(g.identificacion)}
											{@const ig = iconoGenero(info?.genero)}
											<div class="rounded-xl bg-neutral-50 px-3 py-2">
												<div class="flex items-center gap-3">
													<div class="flex w-40 shrink-0 items-center gap-2 sm:w-52">
														<Thing
															nombre={ig.thing}
															tam={26}
															clase={claseIconoGenero(info?.genero)}
															titulo={ig.titulo}
														/>
														<div class="min-w-0">
															<p class="truncate text-[12px] font-bold text-neutral-700">
																{info?.nombre_completo || 'Sin nombre registrado'}
															</p>
															<p class="truncate text-[11px] text-neutral-400">CC {g.identificacion}</p>
														</div>
													</div>
													<div class="min-w-0 flex-1">
														{#each g.filas as r (clave(r))}
															{@render examenFila(r, false)}
														{/each}
													</div>
													<button
														class="shrink-0 rounded-lg p-1.5 text-neutral-400 transition hover:bg-white hover:text-brand"
														title="Ver exámenes del paciente"
														onclick={() => navigate(`/paciente/${encodeURIComponent(g.identificacion)}/examenes`)}
													>
														<Icon nombre="ojo" tam={16} />
													</button>
												</div>
											</div>
										{/each}
									</div>
								{/if}
							</div>
						{/if}
					</div>
				{/each}
			</div>
		{/if}
	{/if}
</div>
