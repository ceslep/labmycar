<script lang="ts">
	import { onMount } from 'svelte'
	import {
		getInfoPaciente,
		getProcedimientos,
		getSeleccionados,
		guardarExamenes
	} from '../lib/api/laboratorio'
	import { entidadesDatos, etiquetaEntidad } from '../lib/api/entidades'
	import { entidadesSugeridas, esEntidadNumerica } from '../lib/entidades/resumen'
	import type { Paciente, Procedimiento } from '../lib/models/models'
	import { nombreCompletoPaciente } from '../lib/models/models'
	import { navigate, route } from '../lib/router.svelte'
	import { hashCon } from '../lib/utils/hash'
	import { toast } from '../lib/stores/toast.svelte'
	import { calcularEdad, hoyISO, colorRgb } from '../lib/utils/format'
	import Field from '../lib/ui/Field.svelte'
	import Icon from '../lib/ui/Icon.svelte'
	import Loader from '../lib/ui/Loader.svelte'
	import EmptyState from '../lib/ui/EmptyState.svelte'
	import Page from '../lib/ui/Page.svelte'
	import { portal } from '../lib/ui/portal'

	let paso = $state(1)
	let fecha = $state(hoyISO())
	let identificacion = $state('')
	let paciente = $state<Paciente | null>(null)
	let buscando = $state(false)
	let errorBusqueda = $state('')

	let catalogo = $state<Procedimiento[]>([])
	let elegidos = $state<Procedimiento[]>([])
	let busquedaCat = $state('')
	let cargandoCatalogo = $state(false)

	let guardando = $state(false)

	// ---------------- Entidad con la que se asignan los exámenes ----------------
	/** Entidad confirmada para la asignación ('' = sin entidad). */
	let entidad = $state('')
	/** Catálogo para el desplegable (tabla `entidades` + las usadas). */
	let catalogoEntidades = $state<string[]>([])
	/** Diálogo de confirmación de entidad (al asignar o al cambiarla). */
	let confirmando = $state(false)
	let borradorEntidad = $state('')
	/** Aplicar también la entidad a los exámenes ya emitidos de esa fecha. */
	let aplicarRealizados = $state(false)

	async function cargarCatalogoEntidades() {
		const d = await entidadesDatos({ fechaInicio: hoyISO(), fechaFin: hoyISO(), perPage: 1 })
		// Sin nombres numéricos: no son entidades reales y ensucian las sugerencias.
		catalogoEntidades = entidadesSugeridas(d.entidades)
	}

	async function buscarPaciente() {
		const id = identificacion.trim()
		if (!id) {
			errorBusqueda = 'Ingrese la identificación del paciente.'
			return
		}
		buscando = true
		errorBusqueda = ''
		paciente = null
		const p = await getInfoPaciente(id)
		buscando = false
		if (p && (p.identificacion ?? '').trim() !== '') {
			paciente = p
			// Se propone la entidad del paciente (se ignora si es un valor numérico
			// de relleno: no es una entidad real); si no tiene, se conserva la elegida.
			const pe = (p.entidad ?? '').trim()
			if (pe && !esEntidadNumerica(pe)) entidad = pe
		} else {
			errorBusqueda = 'No se encontró un paciente con esa identificación.'
		}
	}

	/** Abre el diálogo de confirmación de entidad (antes de asignar o al cambiarla). */
	function pedirEntidad() {
		if (!paciente?.identificacion) return
		borradorEntidad = entidad
		confirmando = true
	}

	/** Confirma la entidad y continúa a la selección de exámenes. */
	async function confirmarEntidad() {
		entidad = borradorEntidad.trim()
		confirmando = false
		if (paso === 1) await irSeleccion()
	}

	function cancelarEntidad() {
		confirmando = false
	}

	async function irSeleccion() {
		if (!paciente?.identificacion) return
		paso = 2
		cargandoCatalogo = true
		errorBusqueda = ''
		const [cats, yaAsignados] = await Promise.all([
			getProcedimientos(),
			getSeleccionados(paciente.identificacion, fecha)
		])
		catalogo = cats
		// Preseleccionar los exámenes ya asignados en esa fecha
		elegidos = yaAsignados.filter((p) => p.codigo)
		cargandoCatalogo = false
	}

	const catalogFiltro = $derived(
		catalogo.filter((p) => {
			const q = busquedaCat.trim().toLowerCase()
			if (!q) return true
			return `${p.nombre ?? ''} ${p.codigo ?? ''} ${p.abreviatura ?? ''}`.toLowerCase().includes(q)
		})
	)

	function estaElegido(codigo?: string): boolean {
		return elegidos.some((e) => e.codigo === codigo)
	}

	function alternar(p: Procedimiento) {
		if (estaElegido(p.codigo)) elegidos = elegidos.filter((e) => e.codigo !== p.codigo)
		else elegidos = [...elegidos, p]
	}

	function quitar(codigo?: string) {
		elegidos = elegidos.filter((e) => e.codigo !== codigo)
	}

	function volverPaso2() {
		paso = 2
	}

	async function guardar() {
		if (!paciente?.identificacion || elegidos.length === 0) return
		guardando = true
		const ok = await guardarExamenes(elegidos, paciente.identificacion, fecha, entidad, aplicarRealizados)
		guardando = false
		if (ok) {
			toast(
				`Se asignaron ${elegidos.length} exámenes${entidad ? ` a ${entidad}` : ' sin entidad'}` +
					(aplicarRealizados ? ' (también los ya realizados)' : '')
			)
			navigate(`/paciente/${encodeURIComponent(paciente.identificacion)}/examenes`)
		} else {
			toast('No se pudieron asignar los exámenes. Verifique la conexión.', 'error')
		}
	}

	/** Abre el formulario de paciente llevando la identificación ya digitada
	 *  (y la fecha, para poder volver a este mismo paso). */
	function registrarPaciente() {
		const id = identificacion.trim()
		navigate(hashCon('/pacientes/nuevo', { id: id || undefined, volver: 'crear-examen', fecha }))
	}

	onMount(async () => {
		// Al volver del registro de paciente se recuperan identificación y fecha.
		const q = route.query
		fecha = q.fecha || hoyISO()
		const id = (q.id ?? '').trim()
		if (id) {
			identificacion = id
			await buscarPaciente()
		}
		cargarCatalogoEntidades()
	})

	const ETAPAS = ['Paciente y fecha', 'Seleccionar exámenes', 'Confirmar y guardar']

	/** Cerrar el diálogo con Esc. */
	function alTeclear(e: KeyboardEvent) {
		if (e.key === 'Escape' && confirmando) cancelarEntidad()
	}
</script>

<svelte:window onkeydown={alTeclear} />

<Page
	thing="laboratory"
	titulo="Nuevo examen"
	subtitulo={ETAPAS[paso - 1]}
	iconoAtras={paso === 1}
>
	{#snippet actions()}
		<div class="flex items-center gap-1.5 text-xs font-bold text-neutral-400">
			{#each ETAPAS as etapa, i (etapa)}
				<span
					class="rounded-full px-2.5 py-1 {i + 1 === paso
						? 'bg-brand text-white'
						: i + 1 < paso
							? 'bg-emerald-100 text-emerald-700'
							: 'bg-neutral-100 text-neutral-400'}"
				>
					{i + 1}. {etapa}
				</span>
			{/each}
		</div>
	{/snippet}

	<!-- PASO 1: paciente + fecha -->
	{#if paso === 1}
		<div class="space-y-4">
			<div class="grid gap-4 sm:grid-cols-2">
				<label class="block">
					<span class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-500">Fecha del examen *</span>
					<input
						type="date"
						bind:value={fecha}
						class="w-full rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-[15px] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
					/>
				</label>
				<div class="flex items-end gap-2">
					<div class="flex-1">
						<Field
							label="Identificación del paciente *"
							bind:value={identificacion}
							placeholder="N.º de documento"
							onEnter={buscarPaciente}
							disabled={buscando}
						/>
					</div>
					<button
						class="mb-0.5 inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-60"
						onclick={buscarPaciente}
						disabled={buscando}
					>
						<Icon nombre="buscar" tam={15} />
						Buscar
					</button>
				</div>
			</div>

			{#if buscando}
				<Loader texto="Consultando paciente…" />
			{/if}

			{#if errorBusqueda}
				<div class="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-700">
					<Icon nombre="alerta" tam={16} clase="mt-0.5 shrink-0" />
					<div>
						{errorBusqueda}
						{#if identificacion.trim()}
							<span class="block text-[12px] font-medium text-amber-700/90">
								Se abrirá el formulario con la identificación <b>{identificacion.trim()}</b> ya escrita.
							</span>
						{/if}
						<button
							class="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-2.5 py-1 text-[12px] font-bold text-white transition hover:bg-amber-600"
							onclick={registrarPaciente}
						>
							<Icon nombre="usuarioMas" tam={13} />
							Registrar paciente
						</button>
					</div>
				</div>
			{/if}

			{#if paciente}
				<div class="flex items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
					<div class="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white">
						<Icon nombre="check" tam={22} />
					</div>
					<div class="min-w-0 flex-1">
						<p class="truncate text-base font-extrabold text-neutral-800">{nombreCompletoPaciente(paciente)}</p>
						<p class="text-[13px] text-neutral-600">
							CC {paciente.identificacion}
							{#if paciente.fecnac} · {calcularEdad(paciente.fecnac)}{/if}
							{#if paciente.genero} · {paciente.genero}{/if}
							{#if paciente.entidad} · {paciente.entidad}{/if}
						</p>
					</div>
					<button
						class="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white shadow transition hover:bg-brand-700"
						onclick={pedirEntidad}
					>
						Asignar exámenes
						<Icon nombre="siguiente" tam={15} />
					</button>
				</div>
			{/if}
		</div>
	{/if}

	<!-- PASO 2: selección -->
	{#if paso === 2}
		<div class="mb-4 flex flex-wrap items-center gap-2">
			<input
				bind:value={busquedaCat}
				type="text"
				placeholder="Filtrar exámenes por nombre o código…"
				class="w-full max-w-sm rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
			/>
			<span class="text-sm font-bold text-neutral-500">
				{elegidos.length} seleccionado{elegidos.length !== 1 ? 's' : ''}
			</span>
			<div class="flex-1"></div>
			<button
				class="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-[12px] font-bold transition {entidad
					? 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
					: 'bg-amber-100 text-amber-700 hover:bg-amber-200'}"
				onclick={pedirEntidad}
				title="Cambiar la entidad con la que se asignarán los exámenes"
			>
				<Icon nombre="lapiz" tam={12} />
				Entidad: {etiquetaEntidad(entidad)}
			</button>
		</div>

		{#if cargandoCatalogo}
			<Loader texto="Cargando catálogo de exámenes…" />
		{:else if catalogo.length === 0}
			<EmptyState icono="resultados" titulo="Sin exámenes en el catálogo" subtitulo="No hay procedimientos registrados." />
		{:else}
			<div class="grid gap-4 lg:grid-cols-[1fr_300px]">
				<div class="max-h-[58vh] space-y-1.5 overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-2">
					{#each catalogFiltro as p (p.codigo)}
						<button
							class="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition {estaElegido(p.codigo)
								? 'bg-brand/10 ring-1 ring-brand/40'
								: 'hover:bg-neutral-50'}"
							onclick={() => alternar(p)}
						>
							<span
								class="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border {estaElegido(p.codigo)
									? 'border-brand bg-brand text-white'
									: 'border-neutral-300 bg-white'}"
							>
								{#if estaElegido(p.codigo)}
									<Icon nombre="check" tam={13} />
								{/if}
							</span>
							<span
								class="h-7 w-1.5 shrink-0 rounded-full"
								style={colorRgb(p.color) ? `background-color:${colorRgb(p.color)}` : 'background-color:#d4d4d4'}
							></span>
							<span class="min-w-0 flex-1">
								<span class="block truncate text-sm font-semibold text-neutral-800">{p.nombre ?? '—'}</span>
								<span class="block text-[11px] text-neutral-400">
									{p.codigo}{p.unidades ? ` · ${p.unidades}` : ''}
								</span>
							</span>
						</button>
					{/each}
				</div>

				<aside class="rounded-2xl border border-neutral-200 bg-white p-4">
					<p class="text-sm font-extrabold text-neutral-700">Seleccionados ({elegidos.length})</p>
					<div class="mt-3 max-h-[44vh] space-y-1.5 overflow-y-auto">
						{#if elegidos.length === 0}
							<p class="text-[13px] text-neutral-400">Ninguno aún. Marque exámenes en la lista.</p>
						{/if}
						{#each elegidos as e (e.codigo)}
							<div class="flex items-center gap-2 rounded-lg bg-neutral-50 px-2.5 py-1.5">
								<span class="min-w-0 flex-1 truncate text-[13px] font-semibold text-neutral-700">{e.nombre ?? e.codigo}</span>
								<button class="text-neutral-400 hover:text-red-600" onclick={() => quitar(e.codigo)} title="Quitar">
									<Icon nombre="cerrar" tam={14} />
								</button>
							</div>
						{/each}
					</div>
					<button
						class="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-50"
						disabled={elegidos.length === 0}
						onclick={() => (paso = 3)}
					>
						Continuar ({elegidos.length})
						<Icon nombre="siguiente" tam={15} />
					</button>
				</aside>
			</div>
		{/if}
	{/if}

	<!-- PASO 3: confirmar -->
	{#if paso === 3}
		<div class="grid gap-4 lg:grid-cols-[1fr_280px]">
			<div class="rounded-2xl border border-neutral-200 bg-white p-4">
				<p class="mb-3 text-sm font-extrabold text-neutral-700">Resumen para {nombreCompletoPaciente(paciente ?? {})}</p>
				<div class="space-y-1.5">
					{#each elegidos as e (e.codigo)}
						<div class="flex items-center gap-3 rounded-xl bg-neutral-50 px-3 py-2">
							<span class="h-6 w-1.5 rounded-full" style={colorRgb(e.color) ? `background-color:${colorRgb(e.color)}` : 'background-color:#d4d4d4'}></span>
							<span class="min-w-0 flex-1">
								<span class="block truncate text-sm font-semibold text-neutral-800">{e.nombre ?? '—'}</span>
								<span class="text-[11px] text-neutral-400">{e.codigo}</span>
							</span>
							<button class="text-neutral-400 hover:text-red-600" onclick={() => quitar(e.codigo)} title="Quitar">
								<Icon nombre="eliminar" tam={15} />
							</button>
						</div>
					{/each}
				</div>
			</div>
			<aside class="rounded-2xl border border-neutral-200 bg-white p-4">
				<p class="text-sm font-extrabold text-neutral-700">Guardar asignación</p>
				<p class="mt-1 text-[13px] text-neutral-500">
					Se reemplazarán los exámenes de {nombreCompletoPaciente(paciente ?? {})} en la fecha seleccionada
					({fecha}) por los {elegidos.length} marcados.
				</p>
				<div class="mt-3 rounded-xl border px-3 py-2 {entidad ? 'border-neutral-200 bg-neutral-50' : 'border-amber-200 bg-amber-50'}">
					<p class="text-[11px] font-bold uppercase tracking-wider text-neutral-500">Entidad</p>
					<div class="mt-1 flex flex-wrap items-center gap-2">
						<span class="text-[13px] font-bold {entidad ? 'text-neutral-800' : 'text-amber-700'}">
							{etiquetaEntidad(entidad)}
						</span>
						<button
							class="ml-auto rounded-lg border border-neutral-300 px-2 py-1 text-[11px] font-bold text-neutral-600 transition hover:bg-neutral-100"
							onclick={pedirEntidad}
							disabled={guardando}
						>
							Cambiar
						</button>
					</div>
					<p class="mt-1 text-[11px] text-neutral-500">
						Se guarda en cada registro de examen asignado.
					</p>
				</div>
				<div class="mt-3 flex flex-col gap-2">
					<button
						class="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-60"
						disabled={guardando || elegidos.length === 0}
						onclick={guardar}
					>
						<Icon nombre="check" tam={15} />
						{guardando ? 'Guardando…' : 'Guardar exámenes'}
					</button>
					<button
						class="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-300 px-4 py-2.5 text-sm font-bold text-neutral-600 transition hover:bg-neutral-50"
						onclick={volverPaso2}
						disabled={guardando}
					>
						<Icon nombre="atras" tam={15} />
						Volver
					</button>
				</div>
			</aside>
		</div>
	{/if}

	<!-- Diálogo: confirmar la entidad de la asignación.
	     `use:portal` lo saca del contenedor de la página para que `fixed` se
	     resuelva contra la ventana (la página va dentro de `.anim-in`, que anima
	     transform y rompería el posicionamiento). -->
	{#if confirmando}
		<div use:portal class="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto p-4 sm:items-center">
			<button
				class="anim-overlay fixed inset-0 h-full w-full cursor-default bg-black/45 backdrop-blur-[2px]"
				onclick={cancelarEntidad}
				aria-label="Cancelar"
			></button>
			<div
				class="anim-in relative my-auto w-full max-w-md rounded-3xl border border-black/5 bg-white p-5 shadow-2xl sm:p-6"
				role="dialog"
				aria-modal="true"
				aria-labelledby="titulo-entidad"
			>
				<div class="flex items-start gap-3">
					<div class="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-brand/10 text-brand">
						<Icon nombre="escudo" tam={20} />
					</div>
					<div class="min-w-0">
						<p id="titulo-entidad" class="text-[15px] font-extrabold text-neutral-900">
							{paso === 1 ? 'Confirmar entidad de la asignación' : 'Cambiar la entidad'}
						</p>
						<p class="mt-0.5 text-[12px] text-neutral-500">
							{nombreCompletoPaciente(paciente ?? {})} · {fecha}
						</p>
					</div>
					<button
						class="ml-auto rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100"
						onclick={cancelarEntidad}
						title="Cerrar (Esc)"
						aria-label="Cerrar"
					>
						<Icon nombre="cerrar" tam={18} />
					</button>
				</div>

				<label class="mt-4 block">
					<span class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-neutral-500">Entidad *</span>
					<input
						bind:value={borradorEntidad}
						list="catalogo-entidades"
						type="text"
						placeholder="Escriba o elija una entidad…"
						class="w-full rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-[15px] outline-none transition placeholder:text-neutral-400 focus:border-brand focus:ring-2 focus:ring-brand/20"
						onkeydown={(e) => {
							if (e.key === 'Enter') confirmarEntidad()
						}}
					/>
					<datalist id="catalogo-entidades">
						{#each catalogoEntidades as en (en)}
							<option value={en}></option>
						{/each}
					</datalist>
				</label>

				<div class="mt-2 flex flex-wrap gap-1.5">
					{#each catalogoEntidades.slice(0, 8) as en (en)}
						<button
							class="rounded-full px-2.5 py-1 text-[11px] font-bold transition {borradorEntidad.trim() === en
								? 'bg-brand text-white'
								: 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'}"
							onclick={() => (borradorEntidad = en)}
						>
							{en}
						</button>
					{/each}
					<button
						class="rounded-full px-2.5 py-1 text-[11px] font-bold transition {borradorEntidad.trim() === ''
							? 'bg-amber-500 text-white'
							: 'bg-amber-100 text-amber-700 hover:bg-amber-200'}"
						onclick={() => (borradorEntidad = '')}
					>
						Sin entidad
					</button>
				</div>

				{#if borradorEntidad.trim() === ''}
					<p class="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-700">
						<Icon nombre="alerta" tam={14} clase="mt-0.5 shrink-0" />
						Los exámenes quedarán <b>sin entidad</b> y aparecerán en el filtro «Sin entidad» del módulo Entidades.
					</p>
				{/if}

				<label class="mt-3 flex items-start gap-2 text-[12px] text-neutral-600">
					<input type="checkbox" bind:checked={aplicarRealizados} class="mt-0.5" />
					<span>
						Aplicar también a los exámenes <b>ya realizados</b> de esa fecha (normalmente no hace falta).
					</span>
				</label>

				<div class="mt-5 flex justify-end gap-2">
					<button
						class="rounded-xl border border-neutral-300 px-4 py-2.5 text-sm font-bold text-neutral-600 transition hover:bg-neutral-50"
						onclick={cancelarEntidad}
					>
						Cancelar
					</button>
					<button
						class="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700"
						onclick={confirmarEntidad}
					>
						<Icon nombre="check" tam={15} />
						{paso === 1 ? 'Confirmar y continuar' : 'Guardar entidad'}
					</button>
				</div>
			</div>
		</div>
	{/if}
</Page>
