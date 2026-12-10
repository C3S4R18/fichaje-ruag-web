// Textos y reglas de las notificaciones reales (lienzo «Notificaciones reales», dic 2026).
// Sin imports: lo prueba `node scripts/avisos-check.mjs`. El envío está en utils/avisos-envio.ts.

export type TipoAviso = 'ingreso' | 'tarde' | 'reingreso' | 'salida' | 'almuerzo' | 'cumple' | 'vacaciones'
export type Aviso = { tipo: TipoAviso; titulo: string; cuerpo: string; tag: string }

/** Canal (Android), ícono (res/drawable) y color de cada tipo. Mismos nombres en NotificacionesService.kt. */
export const ESTILO_AVISO: Record<TipoAviso, { canal: string; icono: string; color: string }> = {
  ingreso: { canal: 'avisos_marcas', icono: 'ic_aviso_huella', color: '#059669' },
  tarde: { canal: 'avisos_marcas', icono: 'ic_aviso_huella', color: '#D97706' },
  reingreso: { canal: 'avisos_marcas', icono: 'ic_aviso_huella', color: '#0891B2' },
  salida: { canal: 'avisos_marcas', icono: 'ic_aviso_salida', color: '#2563EB' },
  almuerzo: { canal: 'avisos_almuerzo', icono: 'ic_aviso_almuerzo', color: '#EA580C' },
  cumple: { canal: 'avisos_cumple', icono: 'ic_aviso_cumple', color: '#DB2777' },
  vacaciones: { canal: 'avisos_vacaciones', icono: 'ic_aviso_vacaciones', color: '#7C3AED' },
}

/** Una marca que llega más tarde que esto (equipo sin internet) ya no avisa. */
export const MARCA_VIEJA_MS = 2 * 60 * 60 * 1000

const LIMA = 'America/Lima'

/** «8:52 a. m.» en hora de Lima. */
export function horaCorta(at: Date, zona = LIMA): string {
  return new Intl.DateTimeFormat('es-PE', { timeZone: zona, hour: 'numeric', minute: '2-digit', hour12: true }).format(at)
}

/** Minutos después de las 9:05 (límite de oficina, igual que officeStatusForCountry). 0 = a tiempo. */
export function minutosTarde(at: Date, zona = LIMA): number {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: zona, hour12: false, hour: '2-digit', minute: '2-digit' }).formatToParts(at)
  const h = Number(p.find((x) => x.type === 'hour')?.value ?? 0) % 24
  const m = Number(p.find((x) => x.type === 'minute')?.value ?? 0)
  return Math.max(0, h * 60 + m - (9 * 60 + 5))
}

/** «9 h 12 min», «45 min». */
export function duracion(min: number): string {
  const h = Math.floor(min / 60), m = min % 60
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
}

/** Primer nombre para saludar: «Habich Acuña, Jacqueline» → «Jacqueline»; «Liz Karen Quispe» → «Liz». */
export function primerNombre(nombre: string): string {
  const coma = nombre.indexOf(',')
  const parte = coma >= 0 ? nombre.slice(coma + 1) : nombre
  return parte.trim().split(/\s+/)[0] ?? ''
}

/** «Habich Acuña, Jacqueline» → «Jacqueline Habich Acuña». */
export function nombreNatural(nombre: string): string {
  const coma = nombre.indexOf(',')
  return (coma >= 0 ? `${nombre.slice(coma + 1).trim()} ${nombre.slice(0, coma).trim()}` : nombre).trim()
}

/** Aviso de una marca del equipo. `reingreso` = el día ya tuvo un tramo cerrado. `jornadaMin` = suma del día al salir. */
export function avisoMarca(p: {
  decision: 'ingreso' | 'salida'
  at: Date
  nombre: string
  zona?: string
  reingreso?: boolean
  jornadaMin?: number
}): Aviso {
  const hora = horaCorta(p.at, p.zona)
  if (p.decision === 'salida') {
    const jornada = p.jornadaMin && p.jornadaMin > 0 ? `Jornada de ${duracion(p.jornadaMin)}. ` : ''
    return { tipo: 'salida', titulo: `Salida registrada · ${hora}`, cuerpo: `${jornada}¡Buen descanso!`, tag: 'ruag-marca' }
  }
  if (p.reingreso) {
    return { tipo: 'reingreso', titulo: `Reingreso registrado · ${hora}`, cuerpo: 'Tu jornada sigue. Marca tu salida con tu huella.', tag: 'ruag-marca' }
  }
  const tarde = minutosTarde(p.at, p.zona)
  return tarde > 0
    ? { tipo: 'tarde', titulo: `Ingreso registrado · ${hora}`, cuerpo: `Llegaste ${tarde} min tarde. Tu ingreso quedó guardado.`, tag: 'ruag-marca' }
    : { tipo: 'ingreso', titulo: `Ingreso registrado · ${hora}`, cuerpo: `Llegaste a tiempo. ¡Que tengas un buen día, ${primerNombre(p.nombre)}!`, tag: 'ruag-marca' }
}

export const AVISO_ALMUERZO: Aviso = { tipo: 'almuerzo', titulo: 'Hora del almuerzo 🍽️', cuerpo: '¡Buen provecho! Se retoma a las 2:00 p. m.', tag: 'ruag-almuerzo' }
export const AVISO_RETORNO: Aviso = { tipo: 'almuerzo', titulo: 'En 5 minutos se retoma', cuerpo: 'El almuerzo termina a las 2:00 p. m.', tag: 'ruag-almuerzo' }

export function avisoCumplePropio(nombre: string): Aviso {
  return { tipo: 'cumple', titulo: `¡Feliz cumpleaños, ${primerNombre(nombre)}! 🎂`, cuerpo: 'Todo el equipo RUAG te desea un gran día.', tag: 'ruag-cumple' }
}

/** Para los compañeros: uno → nombre y área; varios → «Hoy cumplen N compañeros» con hasta 3 nombres. */
export function avisoCumpleCompaneros(cumpleaneros: { nombre: string; area?: string | null }[]): Aviso | null {
  if (!cumpleaneros.length) return null
  if (cumpleaneros.length === 1) {
    const c = cumpleaneros[0]
    const area = c.area ? `${c.area} · ` : ''
    return { tipo: 'cumple', titulo: `Hoy cumple ${nombreNatural(c.nombre)} 🎉`, cuerpo: `${area}No olvides saludar.`, tag: 'ruag-cumple' }
  }
  const nombres = cumpleaneros.map((c) => nombreNatural(c.nombre))
  const lista = nombres.length <= 3
    ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
    : `${nombres.slice(0, 3).join(', ')} y ${nombres.length - 3} más`
  return { tipo: 'cumple', titulo: `Hoy cumplen ${nombres.length} compañeros 🎉`, cuerpo: `${lista}. ¡No olvides saludar!`, tag: 'ruag-cumple' }
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** «Del lun 22 al vie 26 de dic · 5 días. ¡Disfrútalas!» (fechas yyyy-MM-dd). */
export function avisoVacaciones(inicio: string, fin: string, dias: number): Aviso {
  const f = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }
  const a = f(inicio), b = f(fin)
  const dia = (x: Date) => `${DIAS[x.getUTCDay()]} ${x.getUTCDate()}`
  const mismoMes = a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear()
  const rango = mismoMes
    ? `Del ${dia(a)} al ${dia(b)} de ${MESES[b.getUTCMonth()]}`
    : `Del ${dia(a)} de ${MESES[a.getUTCMonth()]} al ${dia(b)} de ${MESES[b.getUTCMonth()]}`
  return { tipo: 'vacaciones', titulo: 'Vacaciones aprobadas', cuerpo: `${rango} · ${dias} ${dias === 1 ? 'día' : 'días'}. ¡Disfrútalas!`, tag: 'ruag-vacaciones' }
}

/** Avisos programados: hora de Lima en que pueden salir (pg_cron los llama al inicio de la ventana). */
export const VENTANAS = {
  cumple: { desde: 8 * 60, hasta: 11 * 60, laborable: false },
  almuerzo: { desde: 12 * 60, hasta: 12 * 60 + 30, laborable: true },
  retorno: { desde: 13 * 60 + 55, hasta: 14 * 60 + 10, laborable: true },
} as const
export type TipoProgramado = keyof typeof VENTANAS

/** ¿Puede salir ahora? Fuera de la ventana, fin de semana (si es laborable) o feriado: no. */
export function enVentana(tipo: TipoProgramado, at: Date, esFeriado: boolean): boolean {
  const v = VENTANAS[tipo]
  const p = new Intl.DateTimeFormat('en-US', { timeZone: LIMA, hour12: false, weekday: 'short', hour: '2-digit', minute: '2-digit' }).formatToParts(at)
  const min = (Number(p.find((x) => x.type === 'hour')?.value ?? 0) % 24) * 60 + Number(p.find((x) => x.type === 'minute')?.value ?? 0)
  const finde = ['Sat', 'Sun'].includes(p.find((x) => x.type === 'weekday')?.value ?? '')
  if (min < v.desde || min > v.hasta) return false
  return !v.laborable || (!finde && !esFeriado)
}
