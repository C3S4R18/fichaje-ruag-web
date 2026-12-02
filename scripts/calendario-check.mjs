// Autoprueba del calendario del trabajador: `node scripts/calendario-check.mjs`
import assert from 'node:assert/strict'
import { armarMes, filasMes } from '../utils/analitica.ts'

const lima = (fecha, hhmm) => { const [h, m] = hhmm.split(':').map(Number); const [y, mo, d] = fecha.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, d, h + 5, m)).toISOString() }
const m = (d, ent, sal, est, notas = 'Escaner Oficina') => { const f = `2026-11-${String(d).padStart(2, '0')}`; return { fecha: f, hora_ingreso: lima(f, ent), hora_salida: sal ? lima(f, sal) : null, estado_ingreso: est, notas } }
const marcas = [m(2, '8:51', '18:02', 'PUNTUAL'), m(5, '9:12', '18:05', 'TARDANZA'), m(6, '7:50', '16:40', 'TARDANZA', 'Ingreso en: Obra X'),
  m(9, '8:47', '13:02', 'PUNTUAL'), m(9, '14:10', '18:00', 'TARDANZA', 'Ingreso en: Obra X'), m(11, '8:55', null, 'PUNTUAL'),
  { ...m(10, '23:59', null, 'DESCANSO MEDICO', 'Descanso medico: Gripe') }, m(13, '9:00', '18:00', 'PUNTUAL')]
const motivos = [
  { id: 'v1', tipo: 'VAC', etiqueta: 'Vacaciones', desde: '2026-11-14', hasta: '2026-11-20' },
  { id: 'l1', tipo: 'LIC', etiqueta: 'Licencia con goce', desde: '2026-11-23', hasta: '2026-11-27', comentario: 'Paternidad' },
  { id: 'p1', tipo: 'PER', etiqueta: 'Permiso', desde: '2026-11-13', hasta: '2026-11-13' }, // marcó igual: manda la marca
]
const { dias, resumen } = armarMes({ anio: 2026, mes: 11, hoy: '2026-12-03', tz: 'America/Lima', marcas, motivos, feriados: { '2026-11-03': 'Prueba' }, primerRegistro: '2026-11-02' })
const e = d => dias[d - 1]
assert.equal(dias.length, 30)
assert.equal(e(2).estado, 'P'); assert.equal(e(2).jornadaMin, 551)
assert.equal(e(3).estado, 'FER'); assert.equal(e(3).feriado, 'Prueba')
assert.equal(e(4).estado, 'F')                      // laborable sin marca
assert.equal(e(5).estado, 'T'); assert.equal(e(5).minTarde, 7); assert.equal(e(5).limite, 545)
assert.equal(e(6).minTarde, 15)                     // obra: límite 7:35
assert.equal(e(9).estado, 'P'); assert.equal(e(9).presencias.length, 2); assert.equal(e(9).jornadaMin, 255 + 230) // el primer ingreso decide
assert.equal(e(10).estado, 'DM')
assert.equal(e(11).sinSalida, true)
assert.equal(e(13).estado, 'P')                     // tenía permiso pero marcó
assert.equal(e(14).estado, 'VAC'); assert.equal(e(15).estado, 'VAC') // fin de semana dentro del rango
assert.equal(e(24).estado, 'LIC'); assert.equal(e(24).motivo.comentario, 'Paternidad')
assert.equal(e(28).estado, null)                    // sábado
assert.equal(e(30).estado, 'F')
assert.equal(e(1).estado, null)                     // domingo
assert.deepEqual([resumen.puntual, resumen.tarde, resumen.faltas], [4, 2, 3])
assert.equal(resumen.minTarde, 22); assert.equal(resumen.puntualidad, 67)
assert.equal(resumen.conMotivo, 11)                 // 5 vac (lun-vie) + 5 lic + 1 descanso
assert.equal(resumen.detalleMotivo, '5 vacaciones · 5 licencia · 1 descanso')
// antes del primer registro no hay faltas; mes futuro sin faltas
const nuevo = armarMes({ anio: 2026, mes: 11, hoy: '2026-12-03', tz: 'America/Lima', marcas: [], motivos: [], feriados: {}, primerRegistro: null })
assert.equal(nuevo.resumen.faltas, 0)
// filas: más reciente primero y rangos juntos
const filas = filasMes(dias, '2026-12-03')
assert.equal(filas[0][0].fecha, '2026-11-30')
const lic = filas.find(f => f[0].estado === 'LIC'); assert.equal(lic.length, 5)
const vac = filas.find(f => f[0].estado === 'VAC'); assert.equal(vac.length, 7)
console.log('calendario OK')
