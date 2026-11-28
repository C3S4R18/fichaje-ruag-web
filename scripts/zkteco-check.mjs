// Autoprueba de la lógica del reloj (huella = asistencia, rostro = puerta): `node scripts/zkteco-check.mjs`
import assert from 'node:assert/strict'
import { decidirMarcacion, dnisCandidatos, parseAttlog } from '../utils/zkteco.ts'

const [m] = parseAttlog('75267009\t2026-11-27 08:55:10\t0\t15\t0\t0\t0\r\n\nbasura\n')
assert.equal(m.pin, '75267009')
assert.equal(m.at.toISOString(), '2026-11-27T13:55:10.000Z') // Lima = UTC-5
assert.equal(m.status, '0')
assert.equal(m.verify, '15')
assert.equal(parseAttlog('1\t2026-11-27 08:55:10').length, 1)
assert.equal(parseAttlog('1\t2026-11-27 08:55:10')[0].verify, '')
assert.equal(parseAttlog('basura\nOPLOG 4\t0\t2026-11-27').length, 0)

const ahora = new Date('2026-11-27T23:00:00Z')
const huella = (iso, status = '0') => ({ pin: '1', at: new Date(iso), status, verify: '1' })
const rostro = (iso) => ({ pin: '1', at: new Date(iso), status: '0', verify: '15' })
const abierto = { hora_ingreso: '2026-11-27T13:00:00Z', hora_salida: null }
const cerrado = { hora_ingreso: '2026-11-27T13:00:00Z', hora_salida: '2026-11-27T22:00:00Z' }

// Rostro: solo puerta, con o sin ingreso.
assert.equal(decidirMarcacion(rostro('2026-11-27T13:55:00Z'), null, ahora), 'solo-puerta')
assert.equal(decidirMarcacion(rostro('2026-11-27T18:00:00Z'), abierto, ahora), 'solo-puerta')
assert.equal(decidirMarcacion(rostro('2026-11-27T22:40:00Z'), cerrado, ahora), 'solo-puerta')

// Huella.
assert.equal(decidirMarcacion(huella('2026-11-27T13:55:00Z'), null, ahora), 'ingreso')
assert.equal(decidirMarcacion(huella('2026-11-27T13:00:00Z'), abierto, ahora), 'duplicada') // reenvío del equipo
assert.equal(decidirMarcacion(huella('2026-11-27T13:20:00Z'), abierto, ahora), 'duplicada') // repite para asegurarse
assert.equal(decidirMarcacion(huella('2026-11-27T13:31:00Z'), abierto, ahora), 'salida')
assert.equal(decidirMarcacion(huella('2026-11-27T22:10:00Z'), cerrado, ahora), 'duplicada') // repite tras la salida
assert.equal(decidirMarcacion(huella('2026-11-27T22:31:00Z'), cerrado, ahora), 'ingreso') // reingreso
assert.equal(decidirMarcacion(huella('2026-11-27T13:55:00Z', '1'), null, ahora), 'salida-sin-ingreso')
assert.equal(decidirMarcacion(huella('2026-11-27T18:00:00Z', '1'), abierto, ahora), 'salida')
assert.equal(decidirMarcacion(huella('2026-11-25T13:55:00Z'), null, ahora), 'fuera-de-rango') // historial viejo
assert.equal(decidirMarcacion(huella('2026-11-28T00:00:00Z'), null, ahora), 'fuera-de-rango') // reloj adelantado

assert.deepEqual(dnisCandidatos('9580302'), ['9580302', '09580302'])
assert.deepEqual(dnisCandidatos('75267009'), ['75267009'])
console.log('zkteco OK')
