<script lang="ts">
	// Gráficos decorativos "thiings" (copiados de libphp/icons/thiings a /public/thiings).
	// Se resuelven con la base del build (import.meta.env.BASE_URL) para que funcionen
	// tanto en /  como en /libphp/app/ o cualquier otra subcarpeta.
	export type NombreThing =
		| 'blood'
		| 'building'
		| 'dna'
		| 'laboratory'
		| 'man'
		| 'medical-report'
		| 'microscope'
		| 'patient'
		| 'shield'
		| 'stethoscope'
		| 'woman'

	let {
		nombre,
		tam = 48,
		clase = '',
		filtro = '',
		titulo = ''
	}: { nombre: NombreThing; tam?: number; clase?: string; filtro?: string; titulo?: string } = $props()
</script>

<img
	src={`${import.meta.env.BASE_URL}thiings/${nombre}.png`}
	alt={titulo}
	title={titulo || undefined}
	aria-hidden={titulo ? undefined : 'true'}
	draggable="false"
	loading="lazy"
	style="width:{tam}px;height:{tam}px;object-fit:contain;{filtro ? `filter:${filtro};` : ''}"
	class={clase}
/>
