// Autoprueba: `node scripts/avisos-check.mjs` (textos y ventanas de las notificaciones reales)
import assert from 'node:assert/strict'
import { avisoMarca, avisoCumplePropio, avisoCumpleCompaneros, avisoVacaciones, enVentana, minutosTarde, duracion, primerNombre } from '../utils/avisos.ts'

const lima = (hhmm, dia = '2026-12-10') => new Date(`${dia}T${hhmm}:00-05:00`) // 10 dic 2026 = jueves

assert.equal(minutosTarde(lima('09:05')), 0)
assert.equal(minutosTarde(lima('09:17')), 12)
assert.equal(duracion(552), '9 h 12 min'); assert.equal(duracion(45), '45 min'); assert.equal(duracion(120), '2 h')
assert.equal(primerNombre('Habich Acuña, Jacqueline'), 'Jacqueline'); assert.equal(primerNombre('Liz Karen Quispe'), 'Liz')

let a = avisoMarca({ decision: 'ingreso', at: lima('08:52'), nombre: 'Jorgan César Neyra' })
assert.equal(a.tipo, 'ingreso'); assert.equal(a.titulo, 'Ingreso registrado · 8:52 a. m.')
assert.equal(a.cuerpo, 'Llegaste a tiempo. ¡Que tengas un buen día, Jorgan!')
a = avisoMarca({ decision: 'ingreso', at: lima('09:17'), nombre: 'X Y' })
assert.equal(a.tipo, 'tarde'); assert.equal(a.cuerpo, 'Llegaste 12 min tarde. Tu ingreso quedó guardado.')
a = avisoMarca({ decision: 'ingreso', at: lima('14:03'), nombre: 'X Y', reingreso: true })
assert.equal(a.tipo, 'reingreso'); assert.equal(a.titulo, 'Reingreso registrado · 2:03 p. m.')
a = avisoMarca({ decision: 'salida', at: lima('18:04'), nombre: 'X Y', jornadaMin: 552 })
assert.equal(a.titulo, 'Salida registrada · 6:04 p. m.'); assert.equal(a.cuerpo, 'Jornada de 9 h 12 min. ¡Buen descanso!')

assert.equal(avisoCumplePropio('JORGAN NEYRA').titulo, '¡Feliz cumpleaños, JORGAN! 🎂')
assert.equal(avisoCumpleCompaneros([]), null)
assert.equal(avisoCumpleCompaneros([{ nombre: 'Ana Torres', area: 'Contabilidad' }]).titulo, 'Hoy cumple Ana Torres 🎉')
assert.equal(avisoCumpleCompaneros([{ nombre: 'Ana Torres', area: 'Contabilidad' }]).cuerpo, 'Contabilidad · No olvides saludar.')
assert.equal(avisoCumpleCompaneros([{ nombre: 'A' }, { nombre: 'B' }, { nombre: 'C' }]).cuerpo, 'A, B y C. ¡No olvides saludar!')
assert.equal(avisoCumpleCompaneros([{ nombre: 'A' }, { nombre: 'B' }, { nombre: 'C' }, { nombre: 'D' }, { nombre: 'E' }]).cuerpo, 'A, B, C y 2 más. ¡No olvides saludar!')
assert.equal(avisoCumpleCompaneros([{ nombre: 'A' }, { nombre: 'B' }]).titulo, 'Hoy cumplen 2 compañeros 🎉')

assert.equal(avisoVacaciones('2026-12-22', '2026-12-26', 5).cuerpo, 'Del mar 22 al sáb 26 de dic · 5 días. ¡Disfrútalas!')
assert.equal(avisoVacaciones('2026-12-28', '2027-01-02', 6).cuerpo, 'Del lun 28 de dic al sáb 2 de ene · 6 días. ¡Disfrútalas!')
assert.equal(avisoVacaciones('2026-12-21', '2026-12-21', 1).cuerpo, 'Del lun 21 al lun 21 de dic · 1 día. ¡Disfrútalas!')

assert.equal(enVentana('almuerzo', lima('12:00'), false), true)
assert.equal(enVentana('almuerzo', lima('11:59'), false), false)
assert.equal(enVentana('almuerzo', lima('12:00'), true), false) // feriado
assert.equal(enVentana('almuerzo', lima('12:00', '2026-12-12'), false), false) // sábado
assert.equal(enVentana('retorno', lima('13:55'), false), true)
assert.equal(enVentana('cumple', lima('08:00', '2026-12-13'), true), true) // domingo y feriado igual saluda
assert.equal(enVentana('cumple', lima('07:59'), false), false)
console.log('avisos OK')
