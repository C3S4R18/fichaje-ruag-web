// Motivos por los que alguien no marca: vacaciones, descanso médico, licencias y permisos.
// Vacaciones y descanso médico se guardan donde ya se guardaban; el resto, en la tabla `licencias`.
import { supabase } from '@/utils/supabase/client'
import { dateKeysBetween, getVisibleArea, getWeekday } from '@/utils/attendance'

export type TipoMotivo = 'VACACIONES' | 'DESCANSO MEDICO' | 'LICENCIA_CON_GOCE' | 'LICENCIA_SIN_GOCE' | 'PERMISO' | 'OTRO'
export type TipoLicencia = Exclude<TipoMotivo, 'VACACIONES' | 'DESCANSO MEDICO'>

/** Tipo de la tabla `licencias` → estado sintético del día (pestaña) y etiqueta. */
export const LICENCIA_TIPOS: Record<TipoLicencia, { estado: string; label: string }> = {
  LICENCIA_CON_GOCE: { estado: 'LICENCIA', label: 'Licencia con goce' },
  LICENCIA_SIN_GOCE: { estado: 'LICENCIA', label: 'Licencia sin goce' },
  PERMISO: { estado: 'PERMISO', label: 'Permiso' },
  OTRO: { estado: 'OTRO MOTIVO', label: 'Otro motivo' },
}

/** Estados del día que significan «no vino, pero con motivo». */
export const ESTADOS_CON_MOTIVO = new Set(['VACACIONES', 'DESCANSO MEDICO', 'LICENCIA', 'PERMISO', 'OTRO MOTIVO'])

export type Persona = { dni: string; nombres_completos: string; area?: string | null; foto_url?: string | null }

const WORKING_DAYS = new Set([1, 2, 3, 4, 5])
export const diasEntre = (desde: string, hasta: string) => dateKeysBetween(desde, hasta).length

/** Primer motivo ya registrado que se cruza con el rango, en texto; null si no hay. */
export async function buscarCruce(dni: string, desde: string, hasta: string): Promise<string | null> {
  const [vac, lic, dm] = await Promise.all([
    supabase.from('vacaciones_solicitudes').select('fecha_inicio, fecha_fin').eq('dni', dni).eq('estado', 'aprobada')
      .lte('fecha_inicio', hasta).gte('fecha_fin', desde).limit(1),
    supabase.from('licencias').select('tipo, fecha_inicio, fecha_fin').eq('dni', dni)
      .lte('fecha_inicio', hasta).gte('fecha_fin', desde).limit(1),
    supabase.from('registro_asistencias').select('fecha').eq('dni', dni).eq('estado_ingreso', 'DESCANSO MEDICO')
      .gte('fecha', desde).lte('fecha', hasta).limit(1),
  ])
  const v = vac.data?.[0]
  if (v) return `Ya tiene vacaciones del ${fechaCorta(v.fecha_inicio)} al ${fechaCorta(v.fecha_fin)}.`
  const l = lic.data?.[0]
  if (l) return `Ya tiene ${(LICENCIA_TIPOS[l.tipo as TipoLicencia]?.label ?? 'un motivo').toLowerCase()} del ${fechaCorta(l.fecha_inicio)} al ${fechaCorta(l.fecha_fin)}.`
  const d = dm.data?.[0]
  if (d) return `Ya tiene descanso médico el ${fechaCorta(d.fecha)}.`
  return null
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic']
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
export function fechaCorta(key: string) {
  const [, m, d] = String(key).slice(0, 10).split('-').map(Number)
  return `${d} ${MESES[m - 1]}`
}
export function sumarDias(key: string, n: number) {
  const t = new Date(`${String(key).slice(0, 10)}T12:00:00Z`)
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}

/** «vuelve mañana» o «vuelve lun 15 dic»: primer día laborable después de `hasta`. */
export function vuelveEl(hasta: string, hoy: string) {
  // shortcut: no salta feriados; si molesta, cruzar con loadHolidayKeys.
  let d = sumarDias(hasta, 1)
  while (!WORKING_DAYS.has(getWeekday(d))) d = sumarDias(d, 1)
  return d === sumarDias(hoy, 1) ? 'vuelve mañana' : `vuelve ${DIAS[getWeekday(d)]} ${fechaCorta(d)}`
}

/** «Solo hoy», «5 dic», «1 – 31 dic» o «23 nov – 14 dic». */
export function rangoTexto(desde: string, hasta: string, hoy: string) {
  if (desde === hasta) return desde === hoy ? 'Solo hoy' : fechaCorta(desde)
  const mismoMes = desde.slice(0, 7) === hasta.slice(0, 7)
  return `${mismoMes ? Number(desde.slice(8, 10)) : fechaCorta(desde)} – ${fechaCorta(hasta)}`
}

/** Guarda el motivo donde corresponde. Devuelve el texto para el aviso de éxito. */
export async function guardarMotivo(p: Persona, tipo: TipoMotivo, desde: string, hasta: string, comentario: string): Promise<string> {
  if (!desde || !hasta || desde > hasta) throw new Error('Revisa las fechas: «hasta» no puede ser antes de «desde».')
  const nota = comentario.trim()
  if (tipo === 'OTRO' && !nota) throw new Error('Escribe el motivo para guardar.')

  if (tipo === 'VACACIONES') {
    // Igual que el registro manual de la pantalla Vacaciones: aprobada y descuenta saldo.
    const { error } = await supabase.from('vacaciones_solicitudes').insert({
      dni: p.dni, trabajador_nombre: p.nombres_completos, area: getVisibleArea(p.area) || null,
      fecha_inicio: desde, fecha_fin: hasta, dias_solicitados: diasEntre(desde, hasta),
      comentario: nota || 'Registro manual RRHH', estado: 'aprobada',
    })
    if (error) throw error
    return 'Vacaciones registradas y aprobadas'
  }

  if (tipo === 'DESCANSO MEDICO') {
    const n = await registrarDescansoMedico(p, desde, hasta, nota || 'Descanso medico')
    return `Descanso médico registrado (${n} día${n === 1 ? '' : 's'})`
  }

  const { error } = await supabase.from('licencias').insert({
    dni: p.dni, trabajador_nombre: p.nombres_completos, tipo, fecha_inicio: desde, fecha_fin: hasta, comentario: nota || null,
  })
  if (error) throw error
  return `${LICENCIA_TIPOS[tipo].label} registrad${tipo.startsWith('LICENCIA') ? 'a' : 'o'}`
}

export async function quitarLicencia(id: string) {
  const { error } = await supabase.from('licencias').delete().eq('id', id)
  if (error) throw error
}

const medicalIsoForDate = (dateKey: string) => {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day, 28, 59, 0, 0)).toISOString()
}

/** Descanso médico como siempre: una fila por día laborable sin registro. Devuelve los días guardados. */
export async function registrarDescansoMedico(p: Persona, desde: string, hasta: string, motivo: string): Promise<number> {
  const candidatas = dateKeysBetween(desde, hasta).filter(d => WORKING_DAYS.has(getWeekday(d)))
  if (!candidatas.length) throw new Error('El rango no contiene dias laborables')

  const { data: existentes, error: existentesError } = await supabase.from('registro_asistencias')
    .select('fecha').eq('dni', p.dni).gte('fecha', desde).lte('fecha', hasta)
  if (existentesError) throw existentesError

  const conRegistro = new Set((existentes ?? []).map(row => String(row.fecha)))
  const rows = candidatas.filter(d => !conRegistro.has(d)).map(d => ({
    dni: p.dni,
    fecha: d,
    hora_ingreso: medicalIsoForDate(d),
    hora_salida: null,
    estado_ingreso: 'DESCANSO MEDICO',
    nombres_completos: p.nombres_completos,
    area: getVisibleArea(p.area),
    foto_url: p.foto_url ?? '',
    notas: `Descanso medico: ${motivo.trim() || 'Sin detalle'}`,
  }))
  if (!rows.length) throw new Error('Ese trabajador ya tiene registros en ese rango')

  const { error } = await supabase.from('registro_asistencias').insert(rows)
  if (error) throw error
  return rows.length
}
