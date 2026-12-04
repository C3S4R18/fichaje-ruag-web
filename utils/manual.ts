// Asistencia manual del panel RRHH (lógica pura, probada en scripts/manual-check.mjs).

export type TipoManual = 'oficina' | 'obra' | 'externo' | 'nocturno'
export const MOTIVOS_MANUAL = ['Sin celular', 'Olvidó marcar', 'Falla del equipo'] as const
export const TAG_MANUAL = '[Manual RRHH'

/** Minutos de diferencia entre la hora local de `timeZone` y UTC en ese instante. */
function offsetMin(timeZone: string, at: number): number {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(at))
  const g = (t: string) => Number(p.find(x => x.type === t)?.value ?? '0')
  return Math.round((Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute')) - Math.floor(at / 60000) * 60000) / 60000)
}

/** 'yyyy-MM-dd' + 'HH:mm' en el reloj de `timeZone` → ISO UTC. `diasExtra` suma días (salida al día siguiente). */
export function isoLocal(dateKey: string, hhmm: string, timeZone: string, diasExtra = 0): string {
  const [y, mo, d] = dateKey.split('-').map(Number)
  const [h, mi] = hhmm.split(':').map(Number)
  const guess = Date.UTC(y, mo - 1, d + diasExtra, h, mi)
  let t = guess - offsetMin(timeZone, guess) * 60000
  t = guess - offsetMin(timeZone, t) * 60000 // segunda pasada por si cae en cambio de horario
  return new Date(t).toISOString()
}

const minutos = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }

/** Misma regla que la app: Obra puntual hasta 7:35, Oficina/Externo hasta 9:05; reingreso y turno nocturno siempre puntual. */
export function estadoManual(tipo: TipoManual, hhmm: string, esReingreso: boolean): 'PUNTUAL' | 'TARDANZA' {
  if (esReingreso || tipo === 'nocturno') return 'PUNTUAL'
  return minutos(hhmm) <= (tipo === 'obra' ? 7 * 60 + 35 : 9 * 60 + 5) ? 'PUNTUAL' : 'TARDANZA'
}

/** La salida antes (o igual) que el ingreso se toma como del día siguiente (turno de noche). */
export const saleAlDiaSiguiente = (ingreso: string, salida: string) => minutos(salida) <= minutos(ingreso)

export function jornadaMin(ingreso: string, salida: string): number {
  return minutos(salida) - minutos(ingreso) + (saleAlDiaSiguiente(ingreso, salida) ? 24 * 60 : 0)
}

export function jornadaTexto(min: number): string {
  const h = Math.floor(min / 60), m = min % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

/** Nota con el prefijo que ya reconocen el panel y las apps (Obra / Externo / Turno Nocturno) + la marca manual. */
export function notaManual(tipo: TipoManual, lugar: string, motivo: string): string {
  const tag = `${TAG_MANUAL}: ${motivo.trim()}]`
  const l = lugar.trim()
  if (tipo === 'obra') return `Ingreso en: ${l || 'Obra'} ${tag}`
  if (tipo === 'externo') return `Marcación Externa: ${l || 'Externo'} ${tag}`
  if (tipo === 'nocturno') return l ? `Turno Nocturno: ${l} ${tag}` : `Turno Nocturno ${tag}`
  return l ? `${l} ${tag}` : tag
}

/** Cuenta para el ranking de oficina (misma regla que /api/ranking y las apps). */
export const esDeOficina = (notas?: string | null) => {
  const n = (notas ?? '').trim()
  return !n || n === 'Escaner Oficina' || n.includes('[OFICINA]')
}

/** Nota al registrar la salida a mano: se suma al final y, si era de oficina, conserva [OFICINA] para no salir del ranking. */
export function notaSalidaManual(notasPrevias: string | null | undefined, motivo: string): string {
  const linea = `Salida ${TAG_MANUAL}: ${motivo.trim()}]${esDeOficina(notasPrevias) && !(notasPrevias ?? '').includes('[OFICINA]') ? ' [OFICINA]' : ''}`
  return notasPrevias?.trim() ? `${notasPrevias}\n${linea}` : linea
}

export const esManual = (notas?: string | null) => (notas ?? '').includes(TAG_MANUAL)
