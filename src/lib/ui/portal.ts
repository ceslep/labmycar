/**
 * Acción de Svelte que mueve el nodo a <body> (portal).
 *
 * Necesaria para los modales de las PÁGINAS: App.svelte monta cada ruta dentro
 * de `<div class="anim-in">`, que anima `transform` con `animation-fill-mode:
 * both`; un elemento con transform es bloque contenedor de `position: fixed`,
 * así que un modal `fixed inset-0` quedaba mal colocado (recortado y moviéndose
 * con el scroll del contenido) en lugar de cubrir la ventana.
 *
 * Los modales que ya funcionan (ReporteVista, ImprimiendoOverlay) se renderizan
 * en App.svelte, fuera de ese contenedor.
 *
 * Uso: `<div class="fixed inset-0 …" use:portal>`.
 */
export function portal(node: HTMLElement, destino?: HTMLElement | null) {
	const padre = destino ?? (typeof document !== 'undefined' ? document.body : null)
	if (!padre) return {}
	padre.appendChild(node)
	return {
		destroy() {
			node.remove()
		}
	}
}
