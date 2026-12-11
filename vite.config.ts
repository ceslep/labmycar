import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
// `base` se puede fijar con APP_BASE (p. ej. $env:APP_BASE='/new/') o con
// `vite build --base=/ruta/`; los scripts build:app / build:new ya lo hacen.
export default defineConfig({
  base: process.env.APP_BASE || '/',
  plugins: [svelte(), tailwindcss()],
})
