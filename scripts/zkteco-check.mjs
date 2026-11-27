// Autoprueba de la lógica del reloj facial: `node scripts/zkteco-check.mjs`
import assert from 'node:assert/strict'
import { decidirMarcacion, dnisCandidatos, parseAttlog } from '../utils/zkteco.ts'

const [m] = parseAttlog('75267009\t2026-11-27 08:55:10\t0\t15\t0\t0\t0\r\n\nbasura\n')
assert.equal(m.pin, '75267009')
assert.equal(m.at.toISOString(), '2026-11-27T13:55:10.000Z') // Lima = UTC-5
assert.equal(m.status, '0')
assert.equal(parseAttlog('1\t2026-11-27 08:55:10').length, 1)
assert.equal(parseAttlog('basura\nOPLOG 4\t0\t2026-11-27').length, 0)

const ahora = new Date('2026-11-27T14:00:00Z')
const marca = (iso, status = '0') => ({ pin: '1', at: new Date(iso), status })
const abierto = { hora_ingreso: '2026-11-27T13:00:00Z', hora_salida: null }
const cerrado = { hora_ingreso: '2026-11-27T13:00:00Z', hora_salida: '2026-11-27T13:30:00Z' }

assert.equal(decidirMarcacion(marca('2026-11-27T13:55:00Z'), null, ahora), 'ingreso')
assert.equal(decidirMarcacion(marca('2026-11-27T13:55:00Z'), abierto, ahora), 'ya-dentro')
assert.equal(decidirMarcacion(marca('2026-11-27T13:01:00Z'), abierto, ahora), 'duplicada') // doble lectura
assert.equal(decidirMarcacion(marca('2026-11-27T13:00:00Z'), abierto, ahora), 'duplicada') // reenvío del equipo
assert.equal(decidirMarcacion(marca('2026-11-27T13:31:00Z'), cerrado, ahora), 'duplicada')
assert.equal(decidirMarcacion(marca('2026-11-27T13:55:00Z'), cerrado, ahora), 'ingreso') // reingreso tras salida
assert.equal(decidirMarcacion(marca('2026-11-27T13:55:00Z', '1'), abierto, ahora), 'salida')
assert.equal(decidirMarcacion(marca('2026-11-27T13:55:00Z', '1'), null, ahora), 'salida-sin-ingreso')
assert.equal(decidirMarcacion(marca('2026-11-25T13:55:00Z'), null, ahora), 'fuera-de-rango') // historial viejo
assert.equal(decidirMarcacion(marca('2026-11-27T15:00:00Z'), null, ahora), 'fuera-de-rango') // reloj adelantado

assert.deepEqual(dnisCandidatos('9580302'), ['9580302', '09580302'])
assert.deepEqual(dnisCandidatos('75267009'), ['75267009'])
console.log('zkteco OK')
