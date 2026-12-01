// Autoprueba de los cálculos de Analítica: `node scripts/analitica-check.mjs`
import assert from 'node:assert/strict'
import {
  calcularAnalitica, origenDeNota, tipoLlegada, minutosLocales, periodoAnterior, rangoPreset, agruparPorSemana,
  tramosJornada, histogramaLlegadas, diaSemana, mediana, jornadaCorta, horaTexto,
} from '../utils/analitica.ts'

const lima = (fecha, hhmm) => { const [h, m] = hhmm.split(':').map(Number); const [y, mo, d] = fecha.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, d, h + 5, m)).toISOString() }
const reg = (dni, fecha, ent, sal, estado, notas = 'Escaner Oficina', area = 'SSOMA') =>
  ({ dni, fecha, hora_ingreso: lima(fecha, ent), hora_salida: sal ? lima(fecha, sal) : null, estado_ingreso: estado, nombres_completos: `P ${dni}`, area, notas, pais: 'PE' })

// Notas
assert.equal(origenDeNota('Escaner Oficina'), 'huella')
assert.equal(origenDeNota('Ingreso en: Obra Chilca [Manual RRHH: Sin celular]'), 'manual')
assert.equal(origenDeNota('Ingreso en: Obra X [GPS: 1, 2]'), 'obra')
assert.equal(origenDeNota('Marcación Externa: Cliente'), 'externo')
assert.equal(origenDeNota('Turno Nocturno (21:58): Planta'), 'nocturno')
assert.equal(origenDeNota(null), 'oficina')
assert.equal(tipoLlegada('Ingreso en: Obra Chilca [Manual RRHH: Sin celular]'), 'obra')
assert.equal(minutosLocales(lima('2026-11-30', '09:05'), 'America/Lima'), 545)
assert.equal(minutosLocales('2026-11-30T05:10:00.000Z', 'America/Lima'), 10) // 00:10, no 24:10

// Fechas
assert.equal(diaSemana('2026-11-30'), 1) // lunes
assert.equal(diaSemana('2026-11-29'), 7) // domingo
assert.deepEqual(periodoAnterior('2026-11-02', '2026-12-01'), { desde: '2026-10-03', hasta: '2026-11-01' })
assert.deepEqual(rangoPreset('7', '2026-12-01'), { desde: '2026-11-25', hasta: '2026-12-01' })
assert.deepEqual(rangoPreset('mes', '2026-12-01'), { desde: '2026-12-01', hasta: '2026-12-01' })
assert.deepEqual(rangoPreset('mesPasado', '2026-03-10'), { desde: '2026-02-01', hasta: '2026-02-28' })
assert.deepEqual(rangoPreset('mesPasado', '2026-01-05'), { desde: '2025-12-01', hasta: '2025-12-31' })

// Persona-día: el primer ingreso decide; el reingreso no suma otro «puntual»
const HOY = '2026-12-01'
const datos = [
  reg('1', '2026-11-30', '09:20', '18:20', 'TARDANZA'),
  reg('1', '2026-11-30', '15:00', null, 'PUNTUAL'),          // reingreso sin salida (día cerrado)
  reg('2', '2026-11-30', '08:50', '18:00', 'PUNTUAL'),
  reg('3', '2026-11-30', '07:40', null, 'TARDANZA', 'Ingreso en: Obra San Isidro', 'OBRAS'),
  { ...reg('4', '2026-11-30', '23:59', null, 'INASISTENCIA'), notas: 'Marcado automaticamente' },
  { ...reg('5', '2026-11-30', '23:45', null, 'FERIADO'), notas: 'Día feriado' },
  reg('2', '2026-12-01', '09:05', null, 'PUNTUAL'),           // hoy: sin salida no cuenta aún
  reg('6', '2026-11-28', '21:50', null, 'PUNTUAL', 'Turno Nocturno (21:50): Planta'),
]
const a = calcularAnalitica(datos, { hoy: HOY, tzDe: () => 'America/Lima' })
assert.equal(a.puntuales, 3)  // 2 (lun), 2 (hoy), 6 (nocturno)
assert.equal(a.tardanzas, 2)  // 1 y 3; el reingreso de 1 no cuenta
assert.equal(a.faltas, 1)     // el feriado no es falta
assert.equal(a.puntualidad, 60)
assert.deepEqual(a.llegadas.obra, [460])
assert.deepEqual(a.llegadas.oficina.sort((x, y) => x - y), [530, 545, 560])
assert.equal(a.medianaMinTarde, 10) // 9:20 → 15 min, obra 7:40 → 5 min
assert.equal(a.tardeHasta5, 1)
assert.equal(a.sinSalida, 3)  // reingreso de 1, obra de 3 y nocturno; lo de hoy no
assert.equal(a.cerrados, 5)
assert.equal(a.jornadaProm, (540 + 550) / 2)
const lunes = a.dias.find(d => d.fecha === '2026-11-30')
assert.deepEqual([lunes.p, lunes.t, lunes.f, lunes.pct], [1, 2, 1, 33])
assert.equal(lunes.medOficina, 545) // 8:50 y 9:20
assert.equal(a.dias.length, 3) // el sábado del nocturno, lunes y hoy; el feriado no agrega día propio
assert.deepEqual(a.semana.map(s => s.dia), [1, 2, 6])
assert.equal(a.origenes.huella, 4)
assert.equal(a.origenes.obra, 1)
assert.equal(a.origenes.nocturno, 1)
const p1 = a.personas.find(p => p.dni === '1')
assert.deepEqual([p1.p, p1.t, p1.presencias, p1.sinSalida, p1.porFecha['2026-11-30']], [0, 1, 1, 1, 'T'])
assert.equal(a.personas.find(p => p.dni === '4').porFecha['2026-11-30'], 'F')
assert.equal(a.personas.find(p => p.dni === '5'), undefined)
assert.equal(a.areas[0].area, 'OBRAS') // 0 % primero
assert.equal(calcularAnalitica([], { hoy: HOY, tzDe: () => 'America/Lima' }).puntualidad, null)

// Agrupar por semana y tramos
const sem = agruparPorSemana([
  { fecha: '2026-11-23', p: 1, t: 1, f: 0 }, { fecha: '2026-11-28', p: 3, t: 1, f: 1 }, { fecha: '2026-11-30', p: 2, t: 0, f: 0 },
])
assert.deepEqual(sem.map(s => [s.fecha, s.p, s.t, s.f, s.pct]), [['2026-11-23', 4, 2, 1, 67], ['2026-11-30', 2, 0, 0, 100]])
assert.deepEqual(tramosJornada([300, 420, 479, 540, 600, 700, 800]).map(t => t.n), [1, 2, 0, 1, 1, 2])
const h = histogramaLlegadas([545, 546, 400, 700], 545)
assert.equal(h.bins[8].n, 1) // 9:05 cae en el último tramo puntual
assert.equal(h.bins[8].tarde, false)
assert.equal(h.bins[9].n, 1) // 9:06, primer tramo tarde
assert.equal(h.bins[0].n, 1) // muy temprano va al primer tramo
assert.equal(h.bins.at(-1).n, 1)
assert.equal(mediana([3, 1, 2]), 2)
assert.equal(jornadaCorta(548), '9 h 08')
assert.equal(horaTexto(545), '9:05')

console.log('analitica OK')
