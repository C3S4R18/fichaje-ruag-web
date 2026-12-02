// Cálculos de la pantalla Analítica (/metricas). Sin dependencias: `node scripts/analitica-check.mjs`.
// Unidad = persona-día: el primer ingreso del día decide si llegó a tiempo (los reingresos no suman).

export type Registro = {
  dni: string
  fecha: string
  hora_ingreso: string
  hora_salida: string | null
  estado_ingreso: string
  nombres_completos: string
  area: string
  notas?: string | null
  pais?: string | null
}

export type Estado = 'P' | 'T' | 'F'
export type Origen = 'huella' | 'oficina' | 'obra' | 'externo' | 'nocturno' | 'remoto' | 'manual'
export type TipoLlegada = 'oficina' | 'obra' | 'nocturno'

/** Cómo se marcó el ingreso (misma regla de prefijos que `origenDe` del inicio, más «manual»). */
export function origenDeNota(notas?: string | null): Origen {
  const n = (notas ?? '').trim()
  if (n.includes('[Manual RRHH')) return 'manual'
  if (n.startsWith('Escaner Oficina')) return 'huella'
  if (n.startsWith('Ingreso en:') || n.startsWith('Salida de obra:') || n.startsWith('Salida en:')) return 'obra'
  if (n.startsWith('Marcación Externa:') || n.startsWith('Salida Externa:')) return 'externo'
  if (n.startsWith('Turno Nocturno')) return 'nocturno'
  if (n.startsWith('Trabajo Remoto')) return 'remoto'
  return 'oficina'
}

export function tipoLlegada(notas?: string | null): TipoLlegada {
  const n = (notas ?? '').trim()
  if (n.startsWith('Ingreso en:')) return 'obra'
  if (n.startsWith('Turno Nocturno')) return 'nocturno'
  return 'oficina'
}

/** Límite de puntualidad en minutos del día: obra 7:35, oficina y externo 9:05; nocturno no tiene. */
export const LIMITE: Record<TipoLlegada, number | null> = { obra: 7 * 60 + 35, oficina: 9 * 60 + 5, nocturno: null }

export function minutosLocales(iso: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour12: false, hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(iso))
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value ?? '0')
  return (get('hour') % 24) * 60 + get('minute')
}

export const horaTexto = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min) % 60).padStart(2, '0')}`

export function jornadaCorta(min: number | null): string {
  if (min == null) return '—'
  const h = Math.floor(min / 60), m = Math.round(min % 60)
  return `${h} h ${String(m).padStart(2, '0')}`
}

export function mediana(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const i = Math.floor(s.length / 2)
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2
}

export function cuartil(xs: number[], q: number): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n * 100) / d) : null)
// Día de la semana de una fecha (1 = lunes … 7 = domingo), sin depender del reloj de la computadora.
export const diaSemana = (fecha: string) => ((new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7) + 1

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

export const diasEntre = (desde: string, hasta: string) =>
  Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86400000) + 1

/** Mismo número de días, justo antes del rango. */
export function periodoAnterior(desde: string, hasta: string) {
  const n = diasEntre(desde, hasta)
  return { desde: sumarDias(desde, -n), hasta: sumarDias(desde, -1) }
}

export type Preset = '7' | '30' | 'mes' | 'mesPasado'
export function rangoPreset(p: Preset, hoy: string) {
  if (p === '7') return { desde: sumarDias(hoy, -6), hasta: hoy }
  if (p === '30') return { desde: sumarDias(hoy, -29), hasta: hoy }
  const inicioMes = `${hoy.slice(0, 7)}-01`
  if (p === 'mes') return { desde: inicioMes, hasta: hoy }
  const finPasado = sumarDias(inicioMes, -1)
  return { desde: `${finPasado.slice(0, 7)}-01`, hasta: finPasado }
}

export type Dia = { fecha: string; p: number; t: number; f: number; pct: number | null; medOficina: number | null; medObra: number | null }
export type Persona = {
  dni: string; nombre: string; area: string
  p: number; t: number; f: number; pct: number | null
  llegada: number | null; jornada: number | null; sinSalida: number; presencias: number
  porFecha: Record<string, Estado>
}
export type Analitica = {
  puntuales: number; tardanzas: number; faltas: number; puntualidad: number | null
  medianaMinTarde: number | null; pctFaltas: number | null; tardeHasta5: number
  jornadaProm: number | null; sinSalida: number; cerrados: number; pctSinSalida: number | null
  personas: Persona[]; dias: Dia[]
  semana: { dia: number; p: number; t: number; pct: number | null }[]
  llegadas: Record<'oficina' | 'obra', number[]>
  areas: { area: string; personas: number; p: number; t: number; pct: number | null }[]
  origenes: Record<Origen, number>
  jornadas: number[]
}

export function calcularAnalitica(registros: Registro[], opts: { hoy: string; tzDe: (pais?: string | null) => string }): Analitica {
  const presente = (r: Registro) => r.estado_ingreso === 'PUNTUAL' || r.estado_ingreso === 'TARDANZA'
  const grupos = new Map<string, Registro[]>()
  for (const r of registros) {
    const k = `${r.fecha}::${r.dni}`
    const g = grupos.get(k)
    if (g) g.push(r); else grupos.set(k, [r])
  }

  const dias = new Map<string, { p: number; t: number; f: number; of: number[]; ob: number[] }>()
  const personas = new Map<string, Persona & { llegadas: number[]; jornadas: number[] }>()
  const semana = new Map<number, { p: number; t: number }>()
  const areas = new Map<string, { dnis: Set<string>; p: number; t: number }>()
  const llegadas = { oficina: [] as number[], obra: [] as number[] }
  const minTarde: number[] = []
  const jornadas: number[] = []
  const origenes: Record<Origen, number> = { huella: 0, oficina: 0, obra: 0, externo: 0, nocturno: 0, remoto: 0, manual: 0 }
  let sinSalida = 0, cerrados = 0

  for (const regs of grupos.values()) {
    const base = regs[0]
    const marcas = regs.filter(presente).sort((a, b) => Date.parse(a.hora_ingreso) - Date.parse(b.hora_ingreso))
    let estado: Estado | null = null
    if (marcas.length) estado = marcas[0].estado_ingreso === 'PUNTUAL' ? 'P' : 'T'
    else if (regs.some(r => r.estado_ingreso === 'INASISTENCIA')) estado = 'F'
    if (!estado) continue // feriado, vacaciones, descanso: no cuentan

    const dia = dias.get(base.fecha) ?? { p: 0, t: 0, f: 0, of: [], ob: [] }
    dias.set(base.fecha, dia)
    const per = personas.get(base.dni) ?? { dni: base.dni, nombre: base.nombres_completos, area: base.area || 'SIN AREA', p: 0, t: 0, f: 0, pct: null, llegada: null, jornada: null, sinSalida: 0, presencias: 0, porFecha: {}, llegadas: [], jornadas: [] }
    personas.set(base.dni, per)
    per.porFecha[base.fecha] = estado

    if (estado === 'F') { dia.f++; per.f++; continue }

    const primero = marcas[0]
    const tipo = tipoLlegada(primero.notas)
    const llegada = minutosLocales(primero.hora_ingreso, opts.tzDe(primero.pais))
    if (estado === 'P') { dia.p++; per.p++ } else { dia.t++; per.t++ }
    const sem = semana.get(diaSemana(base.fecha)) ?? { p: 0, t: 0 }
    semana.set(diaSemana(base.fecha), sem)
    if (estado === 'P') sem.p++; else sem.t++
    const ar = areas.get(per.area) ?? { dnis: new Set<string>(), p: 0, t: 0 }
    areas.set(per.area, ar)
    ar.dnis.add(base.dni)
    if (estado === 'P') ar.p++; else ar.t++

    if (tipo !== 'nocturno') {
      llegadas[tipo].push(llegada)
      ;(tipo === 'oficina' ? dia.of : dia.ob).push(llegada)
      per.llegadas.push(llegada)
      const lim = LIMITE[tipo]
      if (estado === 'T' && lim != null && llegada > lim) minTarde.push(llegada - lim)
    }

    per.presencias++
    let jornada = 0, conSalida = false
    for (const r of marcas) {
      origenes[origenDeNota(r.notas)]++
      if (r.hora_salida) {
        const d = (Date.parse(r.hora_salida) - Date.parse(r.hora_ingreso)) / 60000
        if (d > 0 && d < 20 * 60) { jornada += d; conSalida = true }
      } else if (r.fecha < opts.hoy) { sinSalida++; per.sinSalida++ }
      if (r.fecha < opts.hoy) cerrados++
    }
    if (conSalida) { jornadas.push(jornada); per.jornadas.push(jornada) }
  }

  let P = 0, T = 0, F = 0
  const listaDias: Dia[] = [...dias.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([fecha, d]) => {
    P += d.p; T += d.t; F += d.f
    return { fecha, p: d.p, t: d.t, f: d.f, pct: pct(d.p, d.p + d.t), medOficina: mediana(d.of), medObra: mediana(d.ob) }
  })
  const listaPersonas: Persona[] = [...personas.values()].map(({ llegadas: ll, jornadas: jj, ...p }) => ({
    ...p, pct: pct(p.p, p.p + p.t), llegada: mediana(ll), jornada: jj.length ? jj.reduce((s, x) => s + x, 0) / jj.length : null,
  }))

  return {
    puntuales: P, tardanzas: T, faltas: F, puntualidad: pct(P, P + T),
    medianaMinTarde: mediana(minTarde), pctFaltas: pct(F, P + T + F), tardeHasta5: minTarde.filter(m => m <= 5).length,
    jornadaProm: jornadas.length ? jornadas.reduce((s, x) => s + x, 0) / jornadas.length : null,
    sinSalida, cerrados, pctSinSalida: pct(sinSalida, cerrados),
    personas: listaPersonas, dias: listaDias,
    semana: [...semana.entries()].sort(([a], [b]) => a - b).map(([dia, s]) => ({ dia, ...s, pct: pct(s.t, s.p + s.t) })),
    llegadas,
    areas: [...areas.entries()].map(([area, a]) => ({ area, personas: a.dnis.size, p: a.p, t: a.t, pct: pct(a.p, a.p + a.t) }))
      .sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101) || a.area.localeCompare(b.area)),
    origenes, jornadas,
  }
}

/** Rangos largos (más de 45 días): una barra por semana (la fecha es el lunes). */
export function agruparPorSemana(dias: Dia[]): Dia[] {
  const m = new Map<string, Dia>()
  for (const d of dias) {
    const lunes = sumarDias(d.fecha, 1 - diaSemana(d.fecha))
    const s = m.get(lunes) ?? { fecha: lunes, p: 0, t: 0, f: 0, pct: null, medOficina: null, medObra: null }
    s.p += d.p; s.t += d.t; s.f += d.f
    m.set(lunes, s)
  }
  return [...m.values()].map(s => ({ ...s, pct: pct(s.p, s.p + s.t) }))
}

/** Jornadas en tramos de 1 hora: <7, 7–8, 8–9, 9–10, 10–11, 11+. */
export function tramosJornada(minutos: number[]) {
  const tramos = [
    { label: '< 7 h', n: 0 }, { label: '7–8 h', n: 0 }, { label: '8–9 h', n: 0 },
    { label: '9–10 h', n: 0 }, { label: '10–11 h', n: 0 }, { label: '11 h +', n: 0 },
  ]
  for (const m of minutos) tramos[Math.max(0, Math.min(5, Math.floor(m / 60) - 6))].n++
  return tramos
}

/**
 * Llegadas en tramos de 5 min alrededor del límite; los extremos juntan lo de antes y después.
 * Un tramo nunca mezcla: el límite (9:05 puntual) cierra un tramo y 9:06 abre el siguiente.
 */
export function histogramaLlegadas(minutos: number[], limite: number, tramosAntes = 9, tramosDespues = 13) {
  const inicio = limite + 1 - tramosAntes * 5
  const bins = Array.from({ length: tramosAntes + tramosDespues }, (_, i) => ({ desde: inicio + i * 5, n: 0, tarde: i >= tramosAntes }))
  for (const x of minutos) bins[Math.max(0, Math.min(bins.length - 1, Math.floor((x - inicio) / 5)))].n++
  return { inicio, bins }
}

// ─── Calendario del trabajador (PWA; la app Android usa la misma regla) ──────────────────────────
// Un día: si marcó, manda la marca (el primer ingreso decide a tiempo/tarde); si no, descanso médico,
// vacaciones o licencia; si no, feriado; si no y es laborable pasado desde su primer registro, falta.

export type EstadoCal = 'P' | 'T' | 'F' | 'VAC' | 'DM' | 'LIC' | 'PER' | 'OTR' | 'FER'
export type MarcaCal = { id?: string; fecha: string; hora_ingreso: string; hora_salida: string | null; estado_ingreso: string; notas?: string | null }
/** Vacaciones o licencia que cubre un rango (tipo VAC, LIC, PER u OTR). */
export type MotivoCal = { id: string; tipo: EstadoCal; etiqueta: string; desde: string; hasta: string; comentario?: string | null }
export type DiaCal = {
  fecha: string; estado: EstadoCal | null; presencias: MarcaCal[]; notaDescanso: string | null
  minTarde: number | null; limite: number | null; sinSalida: boolean; jornadaMin: number | null
  motivo: MotivoCal | null; feriado: string | null
}
export type ResumenCal = { puntual: number; tarde: number; minTarde: number; faltas: number; conMotivo: number; puntualidad: number | null; detalleMotivo: string }

const MOTIVO_CORTO: Partial<Record<EstadoCal, string>> = { VAC: 'vacaciones', LIC: 'licencia', DM: 'descanso', PER: 'permiso', OTR: 'otro' }

export function armarMes(o: {
  anio: number; mes: number; hoy: string; tz: string; marcas: MarcaCal[]; motivos: MotivoCal[]
  feriados: Record<string, string>; primerRegistro: string | null
}): { dias: DiaCal[]; resumen: ResumenCal } {
  const total = new Date(Date.UTC(o.anio, o.mes, 0)).getUTCDate()
  const dias: DiaCal[] = []
  for (let d = 1; d <= total; d++) {
    const fecha = `${o.anio}-${String(o.mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const delDia = o.marcas.filter(m => m.fecha === fecha)
    const presencias = delDia.filter(m => m.estado_ingreso === 'PUNTUAL' || m.estado_ingreso === 'TARDANZA')
      .sort((a, b) => Date.parse(a.hora_ingreso) - Date.parse(b.hora_ingreso))
    const descanso = delDia.find(m => m.estado_ingreso === 'DESCANSO MEDICO')
    const motivo = o.motivos.find(m => m.desde <= fecha && fecha <= m.hasta) ?? null
    const feriado = o.feriados[fecha] ?? null
    const laborable = diaSemana(fecha) <= 5
    const dia: DiaCal = { fecha, estado: null, presencias, notaDescanso: null, minTarde: null, limite: null, sinSalida: false, jornadaMin: null, motivo: null, feriado }
    if (presencias.length) {
      const primera = presencias[0]
      dia.estado = primera.estado_ingreso === 'PUNTUAL' ? 'P' : 'T'
      dia.limite = LIMITE[tipoLlegada(primera.notas)]
      if (dia.estado === 'T' && dia.limite != null) dia.minTarde = Math.max(0, minutosLocales(primera.hora_ingreso, o.tz) - dia.limite)
      const cerradas = presencias.filter(p => p.hora_salida)
      dia.jornadaMin = cerradas.length ? cerradas.reduce((s, p) => s + Math.round((Date.parse(p.hora_salida!) - Date.parse(p.hora_ingreso)) / 60000), 0) : null
      dia.sinSalida = fecha < o.hoy && presencias.some(p => !p.hora_salida)
    } else if (descanso) {
      dia.estado = 'DM'
      dia.notaDescanso = descanso.notas ?? null
    } else if (motivo) {
      dia.estado = motivo.tipo
      dia.motivo = motivo
    } else if (feriado != null) {
      dia.estado = 'FER'
    } else if (delDia.some(m => m.estado_ingreso === 'INASISTENCIA')
      || (laborable && fecha < o.hoy && o.primerRegistro != null && fecha >= o.primerRegistro)) {
      dia.estado = 'F'
    }
    dias.push(dia)
  }
  const cuenta = (e: EstadoCal) => dias.filter(d => d.estado === e).length
  const conMotivo = dias.filter(d => d.estado && MOTIVO_CORTO[d.estado] && diaSemana(d.fecha) <= 5)
  const porTipo = new Map<string, number>()
  for (const d of conMotivo) porTipo.set(MOTIVO_CORTO[d.estado!]!, (porTipo.get(MOTIVO_CORTO[d.estado!]!) ?? 0) + 1)
  const puntual = cuenta('P'), tarde = cuenta('T')
  return {
    dias,
    resumen: {
      puntual, tarde, faltas: cuenta('F'), conMotivo: conMotivo.length, puntualidad: pct(puntual, puntual + tarde),
      minTarde: dias.reduce((s, d) => s + (d.minTarde ?? 0), 0),
      detalleMotivo: [...porTipo].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${n} ${t}`).join(' · '),
    },
  }
}

/** «Día por día»: más reciente primero; los días seguidos con el mismo motivo van en una sola fila. */
export function filasMes(dias: DiaCal[], hoy: string): DiaCal[][] {
  const filas: DiaCal[][] = []
  for (const d of dias) {
    if (!d.estado || d.fecha > hoy) continue
    const ult = filas[filas.length - 1]
    const previo = ult?.[ult.length - 1]
    if (d.motivo && previo?.motivo?.id === d.motivo.id && sumarDias(previo.fecha, 1) === d.fecha) ult.push(d)
    else filas.push([d])
  }
  return filas.reverse()
}
