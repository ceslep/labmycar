import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig, type Plugin } from 'vite'
import tailwindcss from '@tailwindcss/vite'

/**
 * Rutas que el watcher NO debe vigilar.
 *
 * En Windows (más aún con el proyecto dentro de OneDrive) `fs.watch` falla con
 * EBUSY/EPERM mientras otro proceso escribe o sincroniza el archivo. Chokidar
 * emite ese fallo como `error` en el FSWatcher y, si nadie lo escucha, Node
 * tumba el proceso entero: el servidor deja de escuchar, el navegador pierde el
 * WebSocket ("[vite] server connection lost") y todo lo que no esté en caché da
 * ERR_CONNECTION_REFUSED (las imágenes `thiings/`, entre otras).
 *
 * Por eso se ignoran los temporales que crean los scripts dentro del proyecto y
 * el espejo PHP `libphp/` (miles de archivos, vendor incluido, ajeno al build).
 */
const ignorarEnWatcher = (ruta: string): boolean => {
  const p = ruta.replace(/\\/g, '/')
  if (!p) return false
  // .tmp-reporte.html · .tmp-check-deploy.py · ..tmp-x.<uuid>.tmpdir · algo.tmp
  if (/(^|\/)\.{1,2}tmp[^/]*($|\/)/.test(p)) return true
  if (/\.tmp($|\/)/.test(p)) return true
  if (/\.tmpdir($|\/)/.test(p)) return true
  // El espejo del backend no forma parte del build de la SPA.
  if (/(^|\/)libphp($|\/)/.test(p)) return true
  // Salidas de build (dist, dist-new, dist-*) y su contenido.
  if (/(^|\/)dist(-[^/]*)?($|\/)/.test(p)) return true
  return false
}

/**
 * Red de seguridad: si aun así el watcher tropieza con un archivo bloqueado,
 * se avisa por consola en lugar de dejar que Node termine el proceso.
 */
const watcherTolerante = (): Plugin => ({
  name: 'labmycar-watcher-tolerante',
  apply: 'serve',
  configureServer() {
    const falloDeWatch = (e: NodeJS.ErrnoException) =>
      e?.syscall === 'watch' &&
      ['EBUSY', 'EPERM', 'EACCES', 'ENOENT', 'ENOTDIR'].includes(e.code ?? '')

    process.on('uncaughtException', (e: NodeJS.ErrnoException) => {
      if (!falloDeWatch(e)) throw e
      console.warn(
        `[vite] watcher: archivo bloqueado, se ignora y el servidor sigue vivo -> ${e.path ?? '(sin ruta)'}`
      )
    })
  },
})

// https://vite.dev/config/
// `base` se puede fijar con APP_BASE (p. ej. $env:APP_BASE='/new/') o con
// `vite build --base=/ruta/`; los scripts build:app / build:new ya lo hacen.
export default defineConfig({
  base: process.env.APP_BASE || '/',
  plugins: [svelte(), tailwindcss(), watcherTolerante()],
  server: {
    // 127.0.0.1 explícito: el default de Vite 8 escucha solo en ::1 y
    // http://127.0.0.1:5173 responde "conexión denegada".
    host: '127.0.0.1',
    port: 5173,
    // Si el puerto está ocupado, fallar en vez de saltar a 5174: la pestaña
    // abierta en 5173 se quedaría sin servidor y repetiría el error.
    strictPort: true,
    watch: {
      ignored: ignorarEnWatcher,
      // Si OneDrive/antivirus siguen impidiendo fs.watch:
      //   $env:VITE_WATCH_POLLING='1'; npm run dev
      usePolling: process.env.VITE_WATCH_POLLING === '1',
      interval: 400,
    },
  },
})
