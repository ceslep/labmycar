import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
	datosEquipoDeFila,
	extraerSeriesEquipo,
	graficasEquipoHtml
} from '../src/lib/reportes/hemograma.ts'

const curva = (n: number, base = 0) => Array.from({ length: n }, (_, i) => base + Math.round(Math.sin(i / 6) * 20 + 20))

test('extraerSeriesEquipo: WBC/RBC/PLT como arreglos de números', () => {
	const series = extraerSeriesEquipo(
		JSON.stringify({
			WBC: curva(128),
			RBC: curva(128, 5),
			PLT: curva(64, 2)
		})
	)
	assert.equal(series.length, 3)
	assert.deepEqual(
		series.map((s) => s.clave),
		['WBC', 'RBC', 'PLT']
	)
	assert.equal(series[0].titulo, 'Histograma WBC')
	assert.equal(series[0].puntos.length, 128)
	assert.equal(series[0].puntos[0].x, 0)
	assert.equal(series[0].puntos[0].y, curva(128)[0])
})

test('extraerSeriesEquipo: objeto {x, y} y claves anidadas', () => {
	const series = extraerSeriesEquipo({
		histogramas: {
			WBC: { x: [35, 40, 45, 50, 55, 60], y: [1, 3, 9, 4, 2, 1] },
			RBC: { x: [30, 40, 50, 60, 70, 80], y: [2, 5, 8, 5, 2, 1] }
		}
	})
	assert.equal(series.length, 2)
	assert.equal(series[0].clave, 'WBC')
	assert.deepEqual(series[0].puntos[2], { x: 45, y: 9 })
	assert.equal(series[1].clave, 'RBC')
})

test('extraerSeriesEquipo: pares [x, y] y [{x, y}]', () => {
	const pares = Array.from({ length: 32 }, (_, i) => [i * 5, i % 7])
	const objetos = pares.map(([x, y]) => ({ x, y }))
	const a = extraerSeriesEquipo({ WBC_HIST: pares })
	const b = extraerSeriesEquipo({ histograma_rbc: objetos })
	assert.equal(a.length, 1)
	assert.equal(a[0].clave, 'WBC')
	assert.deepEqual(a[0].puntos[3], { x: 15, y: 3 })
	assert.equal(b.length, 1)
	assert.equal(b[0].clave, 'RBC')
})

test('extraerSeriesEquipo: JSON doblemente codificado y BOM', () => {
	const interno = JSON.stringify({ WBC: curva(64), RBC: curva(64), PLT: curva(64) })
	const doble = '\uFEFF' + JSON.stringify(interno)
	const series = extraerSeriesEquipo(doble)
	assert.equal(series.length, 3)
})

test('extraerSeriesEquipo: valores separados por comas en una cadena', () => {
	const csv = curva(40).join(',')
	const series = extraerSeriesEquipo({ datos: { WBC: csv } })
	assert.equal(series.length, 1)
	assert.equal(series[0].clave, 'WBC')
	assert.equal(series[0].puntos.length, 40)
})

test('extraerSeriesEquipo: tres arreglos sin nombre se asignan a WBC/RBC/PLT', () => {
	const series = extraerSeriesEquipo([curva(64), curva(64), curva(64)])
	assert.deepEqual(
		series.map((s) => s.clave),
		['WBC', 'RBC', 'PLT']
	)
	const anidado = extraerSeriesEquipo({ datos: [curva(64), curva(64), curva(64)] })
	assert.deepEqual(
		anidado.map((s) => s.clave),
		['WBC', 'RBC', 'PLT']
	)
})

test('extraerSeriesEquipo: arreglo de objetos {nombre, datos}', () => {
	const series = extraerSeriesEquipo({
		histogramas: [
			{ nombre: 'WBC', datos: curva(64) },
			{ nombre: 'RBC', datos: curva(64) },
			{ nombre: 'PLT', datos: curva(64) }
		]
	})
	assert.deepEqual(
		series.map((s) => s.clave),
		['WBC', 'RBC', 'PLT']
	)
	assert.equal(series[0].titulo, 'Histograma WBC')
})

test('extraerSeriesEquipo: estructura real del equipo (graphs + Scale(fl) + marcadores)', () => {
	const puntos = (n: number) => Array.from({ length: n }, (_, i) => Math.round(Math.exp(-Math.pow((i - 110) / 20, 2)) * 255))
	const muestra = {
		id: '20261210_095105-1419',
		flags: ['W'],
		device: { model: 'Aquarius 3', serial: '900000492', version: '1.4' },
		graphs: {
			PLT: { name: 'PLT', points: puntos(256), Channels: 256, PMarker1: 11, PMarker2: 171, 'Scale(fl)': 50 },
			RBC: { name: 'RBC', points: puntos(256), Channels: 256, RMarker1: 43, 'Scale(fl)': 200 },
			WBC: { name: 'WBC', points: puntos(256), Channels: 256, WMarker1: 22, WMarker2: 92, WMarker3: 122, 'Scale(fl)': 400 }
		},
		params: { WBC: { unit: '10^9/l', flags: 'H', range: '[5.00-11.60]', value: '16.14' } },
		raw_text: 'Aquarius 3\r\nWBC graph\r\nPoints:\t0\t0\t0\r\n'
	}

	const series = extraerSeriesEquipo(muestra)
	assert.deepEqual(
		series.map((s) => s.clave),
		['WBC', 'RBC', 'PLT']
	)
	assert.equal(series[0].unidad, 'fL')
	assert.equal(series[0].xMax, 400)
	assert.equal(series[1].xMax, 200)
	assert.equal(series[2].xMax, 50)
	// Canal 22 del WBC: 22 * 400/256 = 34.375 fL
	assert.ok(Math.abs(series[0].puntos[22].x - 34.375) < 1e-9)
	assert.deepEqual(
		series[0].marcadores?.map((x) => Number(x.toFixed(3))),
		[34.375, 143.75, 190.625]
	)
	assert.deepEqual(series[1].marcadores?.map((x) => Number(x.toFixed(3))), [33.594])
	assert.deepEqual(series[2].marcadores?.map((x) => Number(x.toFixed(3))), [2.148, 33.398])

	const html = graficasEquipoHtml(muestra)
	assert.match(html, /Histograma WBC/)
	assert.match(html, /stroke-dasharray="2 2"/)
	assert.ok(html.includes('400'), 'debe rotular el eje X con la escala del equipo')

	const envuelto = extraerSeriesEquipo({ data: { graphs: muestra.graphs } })
	assert.equal(envuelto[0].xMax, 400, 'debe encontrar graphs dentro de un envoltorio')
})

test('extraerSeriesEquipo: ignora listas de parámetros que no son curvas', () => {
	const parametros = Array.from({ length: 20 }, (_, i) => i + 0.5)
	assert.deepEqual(extraerSeriesEquipo({ parametros }), [])
	assert.deepEqual(extraerSeriesEquipo('{"WBC": 6.2}'), [])
	assert.deepEqual(extraerSeriesEquipo(null), [])
	assert.deepEqual(extraerSeriesEquipo(''), [])
})

test('extraerSeriesEquipo: claves en español y con acentos', () => {
	const series = extraerSeriesEquipo({
		Leucocitos: curva(32),
		Eritrocitos: curva(32),
		Plaquetas: curva(32)
	})
	assert.deepEqual(
		series.map((s) => s.clave),
		['WBC', 'RBC', 'PLT']
	)
})

test('graficasEquipoHtml: SVG con las tres curvas y sin contenido peligroso', () => {
	const html = graficasEquipoHtml({
		WBC: curva(32),
		RBC: curva(32),
		PLT: curva(32)
	})
	assert.match(html, /Histogramas del analizador/)
	assert.match(html, /Histograma WBC/)
	assert.match(html, /<svg /)
	assert.equal((html.match(/<svg /g) ?? []).length, 3)
	assert.ok(!html.includes('<script'))

	const malicioso = graficasEquipoHtml({ '<script>alert(1)</script>': curva(32) })
	assert.ok(!malicioso.includes('<script'))
	assert.ok(malicioso.includes('&lt;script&gt;'))
})

test('graficasEquipoHtml: JSON sin curvas devuelve cadena vacía', () => {
	assert.equal(graficasEquipoHtml(''), '')
	assert.equal(graficasEquipoHtml({ WBC: '6.2', RBC: '4.5' }), '')
})

test('datosEquipoDeFila: busca la columna json sin distinguir mayúsculas y alias', () => {
	const valor = JSON.stringify({ WBC: curva(32) })
	assert.equal(datosEquipoDeFila({ JSON: valor }), valor)
	assert.equal(datosEquipoDeFila({ datos_json: valor }), valor)
	assert.equal(datosEquipoDeFila({ WBC: '6' }), null)
	assert.equal(datosEquipoDeFila(null), null)
})
