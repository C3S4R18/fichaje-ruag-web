// Autoprueba de la asistencia manual del panel: `node scripts/manual-check.mjs`
import assert from 'node:assert/strict'
import { isoLocal, estadoManual, saleAlDiaSiguiente, jornadaMin, jornadaTexto, notaManual, notaSalidaManual, esDeOficina, esManual } from '../utils/manual.ts'

// Hora del país, sin importar el reloj de la computadora
assert.equal(isoLocal('2026-11-30', '07:30', 'America/Lima'), '2026-11-30T12:30:00.000Z')
assert.equal(isoLocal('2026-11-30', '23:10', 'America/Lima'), '2026-12-01T04:10:00.000Z')
assert.equal(isoLocal('2026-11-30', '06:00', 'America/Lima', 1), '2026-12-01T11:00:00.000Z')
assert.equal(isoLocal('2026-11-27', '22:00', 'America/Santiago'), '2026-11-28T01:00:00.000Z') // Chile verano UTC-3
assert.equal(isoLocal('2026-07-15', '09:00', 'Europe/Madrid'), '2026-07-15T07:00:00.000Z')   // verano UTC+2

// Puntualidad
assert.equal(estadoManual('obra', '07:35', false), 'PUNTUAL')
assert.equal(estadoManual('obra', '07:36', false), 'TARDANZA')
assert.equal(estadoManual('oficina', '09:05', false), 'PUNTUAL')
assert.equal(estadoManual('externo', '09:06', false), 'TARDANZA')
assert.equal(estadoManual('oficina', '15:00', true), 'PUNTUAL')
assert.equal(estadoManual('nocturno', '22:30', false), 'PUNTUAL') // nocturno no tiene límite
assert.equal(estadoManual('nocturno', '09:30', false), 'PUNTUAL')

// Jornada y turno de noche
assert.equal(saleAlDiaSiguiente('07:30', '17:00'), false)
assert.equal(saleAlDiaSiguiente('22:00', '06:00'), true)
assert.equal(jornadaMin('07:30', '17:00'), 570)
assert.equal(jornadaMin('22:00', '06:00'), 480)
assert.equal(jornadaTexto(570), '9 h 30 min')
assert.equal(jornadaTexto(480), '8 h')

// Notas: el prefijo de Obra/Externo lo siguen reconociendo el panel y las apps
assert.equal(notaManual('obra', ' Obra Chilca ', 'Sin celular'), 'Ingreso en: Obra Chilca [Manual RRHH: Sin celular]')
assert.equal(notaManual('obra', '', 'Sin celular'), 'Ingreso en: Obra [Manual RRHH: Sin celular]')
assert.equal(notaManual('externo', 'Cliente', 'Otro'), 'Marcación Externa: Cliente [Manual RRHH: Otro]')
assert.equal(notaManual('oficina', '', 'Falla del equipo'), '[Manual RRHH: Falla del equipo]')
assert.equal(notaManual('nocturno', ' Guardia Chilca ', 'Sin celular'), 'Turno Nocturno: Guardia Chilca [Manual RRHH: Sin celular]')
assert.equal(notaManual('nocturno', '', 'Olvidó marcar'), 'Turno Nocturno [Manual RRHH: Olvidó marcar]')
assert.ok(notaManual('nocturno', '', 'x').startsWith('Turno Nocturno')) // así lo reconocen el panel, Analítica y las apps
assert.ok(!esDeOficina(notaManual('nocturno', '', 'x')))
assert.ok(esManual(notaManual('oficina', '', 'x')))
assert.ok(!esDeOficina(notaManual('oficina', '', 'x'))) // lo manual no entra al ranking

// Salida: se suma a la nota; si era de oficina sigue en el ranking
assert.equal(notaSalidaManual('Escaner Oficina', 'Olvidó marcar'), 'Escaner Oficina\nSalida [Manual RRHH: Olvidó marcar] [OFICINA]')
assert.ok(esDeOficina(notaSalidaManual('Escaner Oficina', 'x')))
assert.ok(esDeOficina(notaSalidaManual(null, 'x')))
assert.ok(notaSalidaManual('Escaner Oficina', 'x').startsWith('Escaner Oficina')) // la app lo sigue viendo como huella
assert.equal(notaSalidaManual('Ingreso en: Obra [GPS: 1, 2]', 'Sin celular'), 'Ingreso en: Obra [GPS: 1, 2]\nSalida [Manual RRHH: Sin celular]')
assert.ok(!esDeOficina(notaSalidaManual('Ingreso en: Obra', 'x')))

console.log('manual OK')
