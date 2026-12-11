<script lang="ts">
	import { onMount } from 'svelte'
	import {
		eliminarProcedimiento,
		getConfiguracion,
		getProcedimientos,
		guardarConfiguracion
	} from '../lib/api/laboratorio'
	import { getFirmasBacteriologos, guardarFirmasBacteriologos } from '../lib/api/firmas'
	import { huecosCobertura, periodoInvalido, textoPeriodo, validarFirmas, type FirmaActiva } from '../lib/reportes/firma'
	import { invalidarCacheFirmas } from '../lib/reportes/print'
	import type { Configuracion, Procedimiento } from '../lib/models/models'
	import { navigate } from '../lib/router.svelte'
	import { toast } from '../lib/stores/toast.svelte'
	import { aplicarConfigApp } from '../lib/stores/configapp.svelte'
	import { colorRgb } from '../lib/utils/format'
	import Field from '../lib/ui/Field.svelte'
	import Icon from '../lib/ui/Icon.svelte'
	import Loader from '../lib/ui/Loader.svelte'
	import EmptyState from '../lib/ui/EmptyState.svelte'
	import Thing from '../lib/ui/Thing.svelte'

	type Tab = 'lab' | 'proc' | 'firmas'

	const CLAVE_TAB = 'labmycar:cfg_tab'
	let tab = $state<Tab>((typeof localStorage !== 'undefined' && (localStorage.getItem(CLAVE_TAB) as Tab)) || 'lab')

	function setTab(t: Tab) {
		tab = t
		try {
			localStorage.setItem(CLAVE_TAB, t)
		} catch {
			/* noop */
		}
	}

	// ---------------- Laboratorio ----------------
	let cfg = $state<Configuracion | null>(null)
	let cargandoCfg = $state(true)
	let guardandoCfg = $state(false)
	let errorCfg = $state('')

	let f = $state({
		nit: '',
		nombreLaboratorio: '',
		nombreCorto: '',
		direccionLaboratorio: '',
		telefonosLaboratorio: '',
		correoLaboratorio: '',
		webLaboratorio: '',
		bacteriologoLaboratorio: '',
		tarjetaPLaboratorio: ''
	})
	let firmaB64 = $state('')
	let logoB64 = $state('')

	function dataUrl(b64: string): string {
		return b64 ? `data:image/png;base64,${b64}` : ''
	}

	function leerArchivo(file: File): Promise<string> {
		return new Promise((resolve, reject) => {
			const r = new FileReader()
			r.onload = () => {
				const s = String(r.result ?? '')
				resolve(s.includes(',') ? s.slice(s.indexOf(',') + 1) : s)
			}
			r.onerror = () => reject(r.error)
			r.readAsDataURL(file)
		})
	}

	const MAX_IMAGEN = 2 * 1024 * 1024

	async function manejarArchivo(file: File, aplicar: (b64: string) => void) {
		if (file.size > MAX_IMAGEN) {
			toast('La imagen supera 2 MB. Use una más pequeña (p. ej. PNG optimizado).', 'error')
			return
		}
		aplicar(await leerArchivo(file))
	}

	async function cargarConfig() {
		cargandoCfg = true
		const c = await getConfiguracion()
		cfg = c
		aplicarConfigApp(c)
		if (c) {
			f.nit = c.nit ?? ''
			f.nombreLaboratorio = c.nombreLaboratorio ?? ''
			f.nombreCorto = c.nombreCorto ?? ''
			f.direccionLaboratorio = c.direccionLaboratorio ?? ''
			f.telefonosLaboratorio = c.telefonosLaboratorio ?? ''
			f.correoLaboratorio = c.correoLaboratorio ?? ''
			f.webLaboratorio = c.webLaboratorio ?? ''
			f.bacteriologoLaboratorio = c.bacteriologoLaboratorio ?? ''
			f.tarjetaPLaboratorio = c.tarjetaPLaboratorio ?? ''
			firmaB64 = c.urFirmaLaboratorio ?? ''
			logoB64 = c.urlLogoLaboratorio ?? ''
			errorCfg = ''
		} else {
			// Sin configuración no se permite guardar: se sobrescribirían los datos con el formulario vacío.
			errorCfg = 'No se pudo leer la configuración del servidor. Verifique la conexión y recargue antes de guardar.'
		}
		cargandoCfg = false
	}

	async function guardarLab() {
		if (!f.nombreLaboratorio.trim()) {
			errorCfg = 'El nombre del laboratorio es obligatorio.'
			return
		}
		if (!f.tarjetaPLaboratorio.trim()) {
			errorCfg = 'La T.P. (clave de acceso) no puede quedar vacía, o nadie podrá ingresar.'
			return
		}
		errorCfg = ''
		guardandoCfg = true
		const payload: Configuracion = {
			nit: f.nit.trim(),
			nombreLaboratorio: f.nombreLaboratorio.trim(),
			nombreCorto: f.nombreCorto.trim(),
			direccionLaboratorio: f.direccionLaboratorio,
			telefonosLaboratorio: f.telefonosLaboratorio.trim(),
			correoLaboratorio: f.correoLaboratorio.trim(),
			webLaboratorio: f.webLaboratorio.trim(),
			bacteriologoLaboratorio: f.bacteriologoLaboratorio.trim(),
			tarjetaPLaboratorio: f.tarjetaPLaboratorio,
			urFirmaLaboratorio: firmaB64,
			urlLogoLaboratorio: logoB64
		}
		const ok = await guardarConfiguracion(payload)
		guardandoCfg = false
		if (ok) {
			toast('Configuración guardada correctamente')
			aplicarConfigApp(payload)
			await cargarConfig()
		} else {
			errorCfg = 'No se pudo guardar la configuración. Verifique la conexión.'
		}
	}

	// ---------------- Procedimientos ----------------
	let lista = $state<Procedimiento[]>([])
	let cargandoP = $state(true)
	let busqueda = $state('')

	async function cargarProc() {
		cargandoP = true
		lista = await getProcedimientos()
		cargandoP = false
	}

	const filtroProc = $derived(
		lista.filter((p) => {
			const q = busqueda.trim().toLowerCase()
			if (!q) return true
			return `${p.nombre ?? ''} ${p.codigo ?? ''} ${p.abreviatura ?? ''}`.toLowerCase().includes(q)
		})
	)

	async function eliminarProc(p: Procedimiento) {
		if (!p.ind) return
		if (!window.confirm(`¿Eliminar "${p.nombre}" del catálogo?`)) return
		const ok = await eliminarProcedimiento(p.ind)
		if (ok) {
			toast('Procedimiento eliminado')
			await cargarProc()
		} else {
			toast('No se pudo eliminar el procedimiento', 'error')
		}
	}

	// ---------------- Firmas (bacteriólogos por periodo de trabajo) ----------------
	// Fuente: libphp/printphp/firmas.json, la misma que usan los PDF del servidor.
	let firmas = $state<FirmaActiva[]>([])
	let cargandoFirmas = $state(true)
	let guardandoFirmas = $state(false)
	let errorFirmas = $state('')
	let modificadoFirmas = $state(false)

	interface BorradorFirma {
		/** Índice en la lista, o null si es una firma nueva. */
		indice: number | null
		nombre: string
		tp: string
		cargo: string
		archivo: string
		imagen: string
		periodos: Array<{ desde: string; hasta: string }>
	}

	let borrador = $state<BorradorFirma | null>(null)
	let errorBorrador = $state('')

	const MAX_FIRMA = 1024 * 1024

	const problemasFirmas = $derived(validarFirmas(firmas))
	const huecosFirmas = $derived(huecosCobertura(firmas))

	/** "NOMBRE:T.P. 00897" → { nombre, tp } */
	function partirNombre(completo: string): { nombre: string; tp: string } {
		const m = String(completo ?? '').match(/^(.*?):?\s*T\.P\.\s*(.*)$/i)
		if (!m) return { nombre: String(completo ?? '').trim(), tp: '' }
		return { nombre: m[1].trim(), tp: m[2].trim() }
	}

	/** { nombre, tp } → "NOMBRE:T.P. 00897" (formato que imprimen los reportes). */
	function componerNombre(nombre: string, tp: string): string {
		const n = nombre.trim()
		const t = tp.trim()
		return t ? `${n}:T.P. ${t}` : n
	}

	function leerDataUrl(file: File): Promise<string> {
		return new Promise((resolve, reject) => {
			const r = new FileReader()
			r.onload = () => resolve(String(r.result ?? ''))
			r.onerror = () => reject(r.error)
			r.readAsDataURL(file)
		})
	}

	async function cargarFirmas() {
		cargandoFirmas = true
		firmas = await getFirmasBacteriologos()
		modificadoFirmas = false
		errorFirmas = ''
		cargandoFirmas = false
	}

	function nuevaFirma() {
		borrador = {
			indice: null,
			nombre: '',
			tp: '',
			cargo: 'Bacteriólogo',
			archivo: '',
			imagen: '',
			periodos: [{ desde: '', hasta: '' }]
		}
		errorBorrador = ''
	}

	function editarFirma(indice: number) {
		const f = firmas[indice]
		const p = partirNombre(f?.nombre ?? '')
		borrador = {
			indice,
			nombre: p.nombre,
			tp: p.tp,
			cargo: f?.cargo ?? 'Bacteriólogo',
			archivo: f?.archivo ?? '',
			imagen: f?.imagen_firma ?? '',
			periodos: (f?.periodos ?? []).map((x) => ({ desde: String(x?.desde ?? ''), hasta: String(x?.hasta ?? '') }))
		}
		errorBorrador = ''
	}

	function cerrarBorrador() {
		borrador = null
		errorBorrador = ''
	}

	function agregarPeriodo() {
		borrador?.periodos.push({ desde: '', hasta: '' })
	}

	function quitarPeriodo(j: number) {
		borrador?.periodos.splice(j, 1)
	}

	async function subirImagenFirma(file: File) {
		if (!borrador) return
		if (file.size > MAX_FIRMA) {
			errorBorrador = 'La imagen de la firma supera 1 MB. Use una más liviana (PNG optimizado).'
			return
		}
		borrador.imagen = await leerDataUrl(file)
		errorBorrador = ''
	}

	/** Valida el borrador contra la lista completa y lo incorpora (aún sin guardar). */
	function aplicarBorrador() {
		if (!borrador) return
		const nombre = borrador.nombre.trim()
		if (!nombre) {
			errorBorrador = 'Escriba el nombre del bacteriólogo.'
			return
		}
		const candidata: FirmaActiva = {
			nombre: componerNombre(nombre, borrador.tp),
			cargo: borrador.cargo.trim(),
			archivo: borrador.archivo.trim(),
			imagen_firma: borrador.imagen,
			periodos: borrador.periodos
				.map((p) => ({ desde: String(p.desde ?? '').trim(), hasta: String(p.hasta ?? '').trim() }))
				.filter((p) => p.desde !== '' || p.hasta !== '')
		}
		const indice = borrador.indice
		const lista = indice === null ? [...firmas, candidata] : firmas.map((f, i) => (i === indice ? candidata : f))
		const problemas = validarFirmas(lista)
		if (problemas.length) {
			errorBorrador = problemas.join(' ')
			return
		}
		firmas = lista
		modificadoFirmas = true
		cerrarBorrador()
	}

	function quitarFirma(indice: number) {
		const f = firmas[indice]
		const et = partirNombre(f?.nombre ?? '')
		if (!window.confirm(`¿Eliminar la firma de "${et.nombre || 'esta firma'}"?`)) return
		firmas = firmas.filter((_, i) => i !== indice)
		modificadoFirmas = true
	}

	async function guardarFirmasTodo() {
		if (problemasFirmas.length) {
			errorFirmas = problemasFirmas.join(' ')
			return
		}
		guardandoFirmas = true
		errorFirmas = ''
		const r = await guardarFirmasBacteriologos(firmas)
		guardandoFirmas = false
		if (!r.ok) {
			errorFirmas = r.error ?? 'No se pudieron guardar las firmas.'
			return
		}
		// Los reportes del SPA cachean firmas.json: se refresca tras guardar.
		invalidarCacheFirmas()
		toast('Firmas guardadas. Los reportes ya usan estos periodos.', 'ok')
		await cargarFirmas()
	}

	onMount(() => {
		cargarConfig()
		cargarProc()
		cargarFirmas()
	})
</script>

<div class="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8">
	<div class="mb-6 flex items-center gap-3">
		<Thing nombre="building" tam={42} clase="drop-shadow-sm" />
		<div>
			<h1 class="text-2xl font-bold tracking-[-0.02em] text-neutral-900">Configuración</h1>
			<p class="mt-0.5 text-sm text-neutral-500">Datos del laboratorio y catálogo de procedimientos</p>
		</div>
	</div>

	<div class="mb-5 flex rounded-xl bg-neutral-200/70 p-1">
		<button
			class="flex-1 rounded-lg px-4 py-2 text-sm font-bold transition {tab === 'lab' ? 'bg-white text-brand shadow' : 'text-neutral-500'}"
			onclick={() => setTab('lab')}
		>
			Laboratorio
		</button>
		<button
			class="flex-1 rounded-lg px-4 py-2 text-sm font-bold transition {tab === 'proc' ? 'bg-white text-brand shadow' : 'text-neutral-500'}"
			onclick={() => setTab('proc')}
		>
			Procedimientos ({lista.length})
		</button>
		<button
			class="flex-1 rounded-lg px-4 py-2 text-sm font-bold transition {tab === 'firmas' ? 'bg-white text-brand shadow' : 'text-neutral-500'}"
			onclick={() => setTab('firmas')}
		>
			Firmas ({firmas.length}){modificadoFirmas ? ' •' : ''}
		</button>
	</div>

	{#if tab === 'lab'}
		{#if cargandoCfg}
			<Loader texto="Cargando configuración…" />
		{:else}
			{#if errorCfg}
				<div class="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
					<Icon nombre="alerta" tam={16} clase="mt-0.5 shrink-0" />
					{errorCfg}
				</div>
			{/if}

			<div class="grid gap-4 lg:grid-cols-[1fr_300px]">
				<div class="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
					<div class="grid gap-4 sm:grid-cols-2">
						<Field label="NIT" bind:value={f.nit} />
						<Field label="Nombre del laboratorio *" bind:value={f.nombreLaboratorio} />
					</div>
					<div class="grid gap-4 sm:grid-cols-2">
						<Field label="Nombre corto" bind:value={f.nombreCorto} />
						<Field label="Teléfonos" bind:value={f.telefonosLaboratorio} />
					</div>
					<Field label="Dirección" bind:value={f.direccionLaboratorio} />
					<div class="grid gap-4 sm:grid-cols-2">
						<Field label="Correo" bind:value={f.correoLaboratorio} tipo="email" />
						<Field label="Sitio web" bind:value={f.webLaboratorio} />
					</div>
					<div class="grid gap-4 sm:grid-cols-2">
						<Field label="Bacteriólogo" bind:value={f.bacteriologoLaboratorio} />
						<Field label="T.P. (clave de acceso) *" bind:value={f.tarjetaPLaboratorio} />
					</div>
					<div class="flex justify-end pt-1">
						<button
							class="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-60"
							onclick={guardarLab}
							disabled={guardandoCfg || !cfg}
							title={cfg ? 'Guardar la configuración del laboratorio' : 'Recargue la configuración antes de guardar'}
						>
							<Icon nombre="check" tam={16} />
							{guardandoCfg ? 'Guardando…' : 'Guardar configuración'}
						</button>
					</div>
				</div>

				<aside class="space-y-4">
					<div class="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
						<p class="mb-2 text-[11px] font-bold uppercase tracking-wider text-neutral-500">Logo (aparece en reportes)</p>
						{#if logoB64}
							<img src={dataUrl(logoB64)} alt="Logo" class="mb-2 max-h-24 rounded-lg border border-neutral-200 object-contain" />
						{/if}
						<label class="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-300 px-3 py-2 text-sm font-bold text-neutral-600 transition hover:bg-neutral-50">
							<Icon nombre="mas" tam={15} />
							{logoB64 ? 'Cambiar logo' : 'Subir logo'}
							<input
								type="file"
								accept="image/png,image/jpeg"
								class="hidden"
								onchange={(e) => {
									const file = e.currentTarget.files?.[0]
									if (file) manejarArchivo(file, (b) => (logoB64 = b))
								}}
							/>
						</label>
					</div>
					<div class="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
						<p class="mb-2 text-[11px] font-bold uppercase tracking-wider text-neutral-500">Firma (bacteriólogo)</p>
						{#if firmaB64}
							<img src={dataUrl(firmaB64)} alt="Firma" class="mb-2 max-h-24 rounded-lg border border-neutral-200 object-contain" />
						{/if}
						<label class="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-300 px-3 py-2 text-sm font-bold text-neutral-600 transition hover:bg-neutral-50">
							<Icon nombre="mas" tam={15} />
							{firmaB64 ? 'Cambiar firma' : 'Subir firma'}
							<input
								type="file"
								accept="image/png,image/jpeg"
								class="hidden"
								onchange={(e) => {
									const file = e.currentTarget.files?.[0]
									if (file) manejarArchivo(file, (b) => (firmaB64 = b))
								}}
							/>
						</label>
					</div>
				</aside>
			</div>
		{/if}
	{:else if tab === 'proc'}
		<div class="mb-4 flex flex-wrap items-center gap-2">
			<div class="relative w-full max-w-sm">
				<span class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400">
					<Icon nombre="buscar" tam={16} />
				</span>
				<input
					bind:value={busqueda}
					type="text"
					placeholder="Buscar por nombre o código…"
					class="w-full rounded-xl border border-neutral-300 bg-white py-2.5 pl-10 pr-4 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
				/>
			</div>
			<div class="flex-1"></div>
			<button
				class="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700"
				onclick={() => {
					try {
						localStorage.setItem(CLAVE_TAB, 'proc')
					} catch {
						/* noop */
					}
					navigate('/procedimiento/nuevo')
				}}
			>
				<Icon nombre="mas" tam={16} />
				Nuevo procedimiento
			</button>
		</div>

		{#if cargandoP}
			<Loader texto="Cargando catálogo…" />
		{:else if filtroProc.length === 0}
			<EmptyState icono="buscar" titulo="Sin resultados" subtitulo="Ningún procedimiento coincide con la búsqueda." />
		{:else}
			<div class="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
				<div class="max-h-[62vh] divide-y divide-neutral-100 overflow-y-auto">
					{#each filtroProc as p (p.ind ?? p.codigo)}
						<div class="flex items-center gap-3 px-4 py-2.5 transition hover:bg-neutral-50">
							<span
								class="h-8 w-1.5 shrink-0 rounded-full"
								style={colorRgb(p.color) ? `background-color:${colorRgb(p.color)}` : 'background-color:#d4d4d4'}
							></span>
							<div class="min-w-0 flex-1">
								<p class="truncate text-sm font-bold text-neutral-800">{p.nombre ?? '—'}</p>
								<p class="text-[11px] text-neutral-400">
									{p.codigo} · tipo {p.tipo ?? '—'} · {p.tabla ?? ''} {p.unidades ? `· ${p.unidades}` : ''}
								</p>
							</div>
							{#if p.abreviatura}
								<span class="hidden rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-bold uppercase text-neutral-500 sm:inline">
									{p.abreviatura}
								</span>
							{/if}
							<div class="flex shrink-0 items-center gap-1">
								<button
									class="rounded-lg p-2 text-neutral-400 transition hover:bg-neutral-100 hover:text-brand"
									title="Editar"
									onclick={() => {
										try {
											localStorage.setItem(CLAVE_TAB, 'proc')
										} catch {
											/* noop */
										}
										navigate(`/procedimiento/${encodeURIComponent(p.codigo ?? '')}`)
									}}
								>
									<Icon nombre="lapiz" tam={15} />
								</button>
								<button
									class="rounded-lg p-2 text-neutral-400 transition hover:bg-red-50 hover:text-red-600"
									title="Eliminar"
									onclick={() => eliminarProc(p)}
								>
									<Icon nombre="eliminar" tam={15} />
								</button>
							</div>
						</div>
					{/each}
				</div>
			</div>
		{/if}
	{:else}
		{#if cargandoFirmas}
			<Loader texto="Cargando firmas…" />
		{:else}
			<div class="mb-4 flex flex-wrap items-end gap-3">
				<div class="min-w-0 max-w-2xl">
					<p class="text-sm font-bold text-neutral-700">Firmas de los reportes de resultados</p>
					<p class="text-[12px] text-neutral-500">
						La firma impresa se elige por la fecha del examen: cada bacteriólogo cubre un periodo de trabajo y los periodos no
						pueden solaparse, para que una fecha nunca tenga dos firmas.
					</p>
				</div>
				<div class="flex-1"></div>
				<button
					class="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-bold text-neutral-700 transition hover:bg-neutral-50"
					onclick={nuevaFirma}
				>
					<Icon nombre="usuarioMas" tam={16} />
					Nueva firma
				</button>
				<button
					class="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-60"
					onclick={guardarFirmasTodo}
					disabled={guardandoFirmas || !modificadoFirmas || problemasFirmas.length > 0}
				>
					<Icon nombre="check" tam={16} />
					{guardandoFirmas ? 'Guardando…' : modificadoFirmas ? 'Guardar firmas' : 'Sin cambios'}
				</button>
			</div>

			{#if errorFirmas}
				<div class="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
					<Icon nombre="alerta" tam={16} clase="mt-0.5 shrink-0" />
					{errorFirmas}
				</div>
			{/if}

			{#if problemasFirmas.length}
				<div class="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
					<p class="font-bold">Los periodos no pueden ser ambiguos. Corrija antes de guardar:</p>
					<ul class="mt-1 list-disc space-y-0.5 pl-5">
						{#each problemasFirmas as p}
							<li>{p}</li>
						{/each}
					</ul>
				</div>
			{:else if huecosFirmas.length}
				<div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
					<p class="font-bold">Fechas sin firma asignada:</p>
					<p class="mt-0.5">
						{#each huecosFirmas as h, i}{i > 0 ? ' · ' : ''}{h.desde === h.hasta ? h.desde : `${h.desde} a ${h.hasta}`}{/each}
						— en esos días el reporte usa la firma de la configuración del laboratorio.
					</p>
				</div>
			{/if}

			{#if borrador}
				<div class="mb-4 rounded-2xl border border-brand/30 bg-white p-5 shadow-sm">
					<div class="mb-4 flex items-center gap-2">
						<Icon nombre="usuarioMas" tam={18} clase="text-brand" />
						<p class="text-sm font-bold text-neutral-800">
							{borrador.indice === null ? 'Nuevo bacteriólogo' : 'Editar bacteriólogo'}
						</p>
					</div>

					<div class="grid gap-4 sm:grid-cols-2">
						<Field label="Nombre del bacteriólogo *" bind:value={borrador.nombre} placeholder="Ej.: DIANA BEATRIZ VILLADA ARANGO" />
						<Field label="T.P. (tarjeta profesional)" bind:value={borrador.tp} placeholder="Ej.: 00897" />
					</div>
					<div class="mt-4 grid gap-4 sm:grid-cols-2">
						<Field label="Cargo" bind:value={borrador.cargo} placeholder="Bacteriólogo" />
						<Field label="Archivo alterno en printphp/ (opcional)" bind:value={borrador.archivo} placeholder="firma_diana.png" />
					</div>
					<p class="mt-1 text-[11px] text-neutral-500">
						El nombre y la T.P. se imprimen en el pie del reporte como «{componerNombre(borrador.nombre || 'NOMBRE', borrador.tp) || 'NOMBRE:T.P. 00000'}».
						El archivo alterno solo se usa si no hay imagen adjunta.
					</p>

					<div class="mt-4">
						<p class="mb-1 text-[11px] font-bold uppercase tracking-wider text-neutral-500">Periodos de trabajo</p>
						<div class="space-y-2">
							{#each borrador.periodos as p, j}
								<div class="flex flex-wrap items-end gap-2">
									<div class="w-full max-w-[190px]"><Field label="Desde" tipo="date" bind:value={p.desde} /></div>
									<div class="w-full max-w-[190px]"><Field label="Hasta" tipo="date" bind:value={p.hasta} /></div>
									<button
										class="mb-1 rounded-lg p-2 text-neutral-400 transition hover:bg-red-50 hover:text-red-600"
										title="Quitar periodo"
										onclick={() => quitarPeriodo(j)}
									>
										<Icon nombre="eliminar" tam={15} />
									</button>
									<p class="mb-3 text-[11px] {periodoInvalido(p) ? 'font-bold text-red-600' : 'text-neutral-400'}">{textoPeriodo(p)}</p>
								</div>
							{/each}
						</div>
						<button
							class="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-neutral-300 px-3 py-1.5 text-[12px] font-bold text-neutral-600 transition hover:bg-neutral-50"
							onclick={agregarPeriodo}
						>
							<Icon nombre="mas" tam={14} />
							Agregar periodo
						</button>
						<p class="mt-1 text-[11px] text-neutral-500">
							Deje «Hasta» vacío si el periodo sigue vigente. Una firma sin periodos queda activa siempre (solo se permite si es la única).
						</p>
						{#if borrador.periodos.some(periodoInvalido)}
							<p class="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">
								Hay fechas ilegibles en el archivo de firmas (en rojo arriba; un campo de fecha vacío puede ser eso). Escriba la fecha
								correcta: si se guarda sin corregirla, ese periodo quedaría abierto y la firma saldría mal en los reportes.
							</p>
						{/if}
					</div>

					<div class="mt-4 flex flex-wrap items-center gap-4">
						<div class="flex h-20 w-32 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50">
							{#if borrador.imagen}
								<img src={borrador.imagen} alt="Firma" class="max-h-16 max-w-[112px] object-contain" />
							{:else}
								<span class="text-[10px] font-bold uppercase text-neutral-400">Sin imagen</span>
							{/if}
						</div>
						<div class="flex flex-wrap items-center gap-2">
							<label class="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-neutral-300 px-3 py-2 text-[13px] font-bold text-neutral-600 transition hover:bg-neutral-50">
								<Icon nombre="mas" tam={15} />
								{borrador.imagen ? 'Cambiar firma' : 'Adjuntar firma'}
								<input
									type="file"
									accept="image/png,image/jpeg,image/webp"
									class="hidden"
									onchange={(e) => {
										const file = e.currentTarget.files?.[0]
										if (file) subirImagenFirma(file)
									}}
								/>
							</label>
							{#if borrador.imagen}
								<button
									class="rounded-xl border border-neutral-300 px-3 py-2 text-[13px] font-bold text-neutral-600 transition hover:bg-neutral-50"
									onclick={() => borrador && (borrador.imagen = '')}
								>
									Quitar imagen
								</button>
							{/if}
							<p class="text-[11px] text-neutral-500">PNG con fondo transparente, hasta 1 MB.</p>
						</div>
					</div>

					{#if errorBorrador}
						<div class="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
							<Icon nombre="alerta" tam={16} clase="mt-0.5 shrink-0" />
							{errorBorrador}
						</div>
					{/if}

					<div class="mt-4 flex justify-end gap-2">
						<button
							class="rounded-xl border border-neutral-300 px-4 py-2.5 text-sm font-bold text-neutral-600 transition hover:bg-neutral-50"
							onclick={cerrarBorrador}
						>
							Cancelar
						</button>
						<button
							class="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700"
							onclick={aplicarBorrador}
						>
							<Icon nombre="check" tam={16} />
							{borrador.indice === null ? 'Agregar a la lista' : 'Aplicar cambios'}
						</button>
					</div>
				</div>
			{/if}

			{#if firmas.length === 0}
				<EmptyState
					icono="usuarioMas"
					titulo="Sin firmas configuradas"
					subtitulo="Mientras no haya firmas, los reportes imprimen la firma y el bacteriólogo de la configuración del laboratorio."
				/>
			{:else}
				<div class="grid gap-3 sm:grid-cols-2">
					{#each firmas as f, i (i)}
						{@const et = partirNombre(f.nombre ?? '')}
						<div class="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
							<div class="flex items-start gap-3">
								<div class="flex h-16 w-28 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50">
									{#if f.imagen_firma}
										<img
											src={f.imagen_firma.startsWith('data:') ? f.imagen_firma : dataUrl(f.imagen_firma)}
											alt="Firma"
											class="max-h-12 max-w-[96px] object-contain"
										/>
									{:else}
										<span class="text-[10px] font-bold uppercase text-neutral-400">Sin imagen</span>
									{/if}
								</div>
								<div class="min-w-0 flex-1">
									<p class="truncate text-sm font-bold text-neutral-800">{et.nombre || '—'}</p>
									<p class="text-[11px] text-neutral-500">
										{f.cargo || 'Bacteriólogo'}{et.tp ? ` · T.P. ${et.tp}` : ' · sin T.P.'}
									</p>
									{#if f.archivo}
										<p class="truncate text-[10px] text-neutral-400">archivo: {f.archivo}</p>
									{/if}
								</div>
								<div class="flex shrink-0 items-center gap-1">
									<button
										class="rounded-lg p-2 text-neutral-400 transition hover:bg-neutral-100 hover:text-brand"
										title="Editar"
										onclick={() => editarFirma(i)}
									>
										<Icon nombre="lapiz" tam={15} />
									</button>
									<button
										class="rounded-lg p-2 text-neutral-400 transition hover:bg-red-50 hover:text-red-600"
										title="Eliminar"
										onclick={() => quitarFirma(i)}
									>
										<Icon nombre="eliminar" tam={15} />
									</button>
								</div>
							</div>
							<div class="mt-3 flex flex-wrap gap-1.5">
								{#if (f.periodos ?? []).length === 0}
									<span class="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700">Activa siempre</span>
								{:else}
									{#each f.periodos ?? [] as p}
										<span
											class="rounded-full px-2 py-0.5 text-[10px] font-bold {periodoInvalido(p)
												? 'bg-red-100 text-red-700'
												: 'bg-neutral-100 text-neutral-600'}">{textoPeriodo(p)}</span
										>
									{/each}
								{/if}
							</div>
						</div>
					{/each}
				</div>
				<p class="mt-3 text-[11px] text-neutral-500">
					Los cambios se aplican a los reportes del servidor y a los del sistema al pulsar «Guardar firmas».
				</p>
			{/if}
		{/if}
	{/if}
</div>
