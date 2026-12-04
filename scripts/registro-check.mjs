// Autoprueba: `node scripts/registro-check.mjs` (mismo caso que RegistroTest.kt de Android)
import assert from 'node:assert/strict'
import { dniValido, nombreValido, enmascararNombre, cumpleCoincide } from '../utils/registro.ts'

assert.equal(dniValido('12345678'), true); assert.equal(dniValido('1234567'), false); assert.equal(dniValido('1234567a'), false)
assert.equal(nombreValido('Ana Torres'), true); assert.equal(nombreValido('Ana'), false); assert.equal(nombreValido(' A B '), false)
assert.equal(enmascararNombre('JORGAN CÉSAR FABRICIO NEYRA CUMPA'), 'J*** N*** C***')
assert.equal(enmascararNombre('ana torres'), 'A*** T***')
assert.equal(cumpleCoincide('1990-11-21', 21, 11), true)
assert.equal(cumpleCoincide('1990-11-21', 12, 11), false)
assert.equal(cumpleCoincide('21/11/1990', 21, 11), true)
assert.equal(cumpleCoincide(null, 1, 1), null); assert.equal(cumpleCoincide('', 1, 1), null)
console.log('registro OK')
