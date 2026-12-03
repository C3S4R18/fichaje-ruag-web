// Autoprueba de los logros: `node scripts/logros-check.mjs` (mismo caso que LogrosTest.kt de la app)
import assert from 'node:assert/strict'
import { LOGROS, avanceLogros, faltanLogro, mejorPuesto, tieneNotaPropia } from '../utils/analitica.ts'

const lima = (fecha, hhmm) => { const [h, m] = hhmm.split(':').map(Number); const [y, mo, d] = fecha.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, d, h + 5, m)).toISOString() }
const m = (f, ent, sal, est = 'PUNTUAL', notas = 'Escaner Oficina') => ({ fecha: f, hora_ingreso: lima(f, ent), hora_salida: sal ? lima(f, sal) : null, estado_ingreso: est, notas })

const marcas = [2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 17, 18, 19, 20, 30].map(d => m(`2026-11-${String(d).padStart(2, '0')}`, '8:50', '18:00'))
  .concat(m('2026-11-16', '9:20', '18:00', 'TARDANZA'), m('2026-11-21', '7:30', '19:30', 'PUNTUAL', 'Ingreso en: Obra X [GPS: 1]\nSe fue la luz'),
    m('2026-12-01', '8:50', null), m('2026-12-03', '8:20', null))
const vac = [{ id: 'v1', tipo: 'VAC', etiqueta: 'Vacaciones', desde: '2026-11-23', hasta: '2026-11-27' }]
const a = avanceLogros({ hoy: '2026-12-03', tz: 'America/Lima', marcas, motivos: vac, cumple: '11-21', mejorPuesto: 2, tieneFoto: true })
const ok = id => a[id].cumplido, n = id => a[id].actual

assert.deepEqual(new Set(Object.keys(a).map(Number)), new Set(LOGROS.map(l => l.id)))
assert.deepEqual([ok(1), ok(13), ok(10)], [true, true, false])   // racha máxima 10; la falta del 2 dic la corta
assert.equal(n(13), 1)
assert.equal(ok(4), false); assert.equal(n(4), 1)
assert.equal(n(15), 19); assert.equal(n(17), 31)
assert.equal(ok(18), false); assert.equal(n(18), 0)              // el 1 dic quedó sin salida
assert.deepEqual([ok(2), ok(6), ok(9), ok(11)], [true, true, true, true])
assert.equal(n(21), 2); assert.equal(n(22), 1); assert.equal(n(5), 1)
assert.equal(ok(14), false)                                      // noviembre no cuenta: empezó el 2
assert.equal(ok(23), false); assert.equal(ok(24), true); assert.equal(ok(3), true)
assert.deepEqual([ok(8), ok(19), ok(20)], [true, true, false])
assert.equal(ok(7), false)

const dic = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`)
  .filter(f => [1, 2, 3, 4, 5].includes(((new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7) + 1)).map(f => m(f, '8:40', '18:00'))
assert.equal(avanceLogros({ hoy: '2027-01-04', tz: 'America/Lima', marcas: dic, feriados: { '2026-12-08': 'Inmaculada' } })[14].cumplido, true)
assert.equal(Object.values(avanceLogros({ hoy: '2026-12-03', tz: 'America/Lima', marcas: [] })).filter(x => x.cumplido).length, 0)

const dia1 = [{ dni: 'a', marca: m('2026-12-01', '8:00', null) }, { dni: 'yo', marca: m('2026-12-01', '8:05', null) }, { dni: 'a', marca: m('2026-12-01', '8:01', null) }]
assert.equal(mejorPuesto('yo', dia1), 2); assert.equal(mejorPuesto('otro', dia1), null)
assert.equal(tieneNotaPropia('Escaner Oficina'), false)
assert.equal(tieneNotaPropia('Escaner Oficina\nSalida Externa: cliente'), true)
assert.equal(tieneNotaPropia('Escaner Oficina\n[Manual RRHH]'), false)
assert.equal(faltanLogro(LOGROS.find(l => l.id === 13), 9), 'falta 1 día')
assert.equal(faltanLogro(LOGROS.find(l => l.id === 5), 0), 'faltan 3 notas')
console.log('logros OK')
