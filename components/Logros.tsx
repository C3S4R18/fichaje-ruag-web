'use client'
// Logros del trabajador (PWA): anillo con el avance, «Ya casi los tienes», cuadrícula por grupo y detalle desde abajo.
// La app Android tiene el mismo diseño (LogrosScreen). Cálculo en utils/analitica.ts (avanceLogros).
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Award, Cake, CalendarCheck, Camera, CloudOff, Compass, Crown, DoorOpen, Fingerprint, Flame, Gem, HardHat, Info, Lock, Medal,
  MessageCircle, Moon, MoonStar, PartyPopper, Sparkles, Star, Sunrise, Target, Timer, Trophy, Zap, type LucideIcon,
} from 'lucide-react'
import { supabase } from '@/utils/supabase/client'
import { localDateKey, timezoneOf } from '@/utils/countries'
import {
  CATS_LOGRO, LOGROS, avanceLogros, faltanLogro, mejorPuesto, notaLogro, origenDeNota, sumarDias,
  type Avance, type CatLogro, type Logro, type MarcaCal, type MotivoCal,
} from '@/utils/analitica'

const EASE = [0.23, 1, 0.32, 1] as const
export const LOGRO_ICONO: Record<number, LucideIcon> = {
  1: Timer, 2: Sunrise, 13: Target, 14: CalendarCheck, 10: Crown, 11: Fingerprint, 4: Flame, 15: Award, 16: Gem, 17: PartyPopper,
  18: DoorOpen, 8: Medal, 19: Trophy, 20: Star, 21: Compass, 22: HardHat, 6: Moon, 23: MoonStar, 9: Sparkles, 3: Camera,
  5: MessageCircle, 24: Cake, 7: Zap,
}
const COLOR: Record<CatLogro, { fg: string; bg: string }> = {
  Puntualidad: { fg: '#047857', bg: '#ECFDF5' }, Constancia: { fg: '#1D4ED8', bg: '#EFF6FF' }, Oficina: { fg: '#B45309', bg: '#FFFBEB' },
  Terreno: { fg: '#C2410C', bg: '#FFF7ED' }, Especiales: { fg: '#7C3AED', bg: '#F5F3FF' },
}
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic']
const MESES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']
const DETALLE = '#64748B'

export type PerfilLogros = { dni: string; pais?: string | null; foto_url?: string | null; fecha_cumpleanos?: string | null }
export type EstadoLogros = { ganados: Record<number, string | null>; avance: Record<number, Avance>; nuevos: number[]; companeros: Record<number, number> }

/** Fecha local (YYYY-MM-DD) de un instante en la zona dada. */
const fechaEn = (iso: string, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(iso))

/**
 * Calcula los logros desde el historial, guarda los que se cumplieron y no estaban, y devuelve el estado.
 * nuevos = los que se guardaron ahora (el índice único dni+logro evita duplicados). Lanza si falla la red.
 */
export async function revisarLogros(p: PerfilLogros): Promise<EstadoLogros> {
  const tz = timezoneOf(p.pais)
  const hoy = localDateKey(p.pais)
  const [todosR, marcasR, vacR, licR, oficinaR] = await Promise.all([
    supabase.from('logros_usuarios').select('dni, logro_id, fecha_desbloqueo'),
    supabase.from('registro_asistencias').select('id, fecha, hora_ingreso, estado_ingreso, hora_salida, notas').eq('dni', p.dni),
    supabase.from('vacaciones_solicitudes').select('id, fecha_inicio, fecha_fin').eq('dni', p.dni).eq('estado', 'aprobada'),
    supabase.from('licencias').select('id, tipo, fecha_inicio, fecha_fin').eq('dni', p.dni),
    // shortcut: el puesto de llegada solo mira los últimos 14 días; ampliar si hace falta historia.
    supabase.from('registro_asistencias').select('dni, fecha, hora_ingreso, estado_ingreso, notas').gte('fecha', sumarDias(hoy, -13)),
  ])
  if (todosR.error) throw todosR.error
  if (marcasR.error) throw marcasR.error
  const marcas = (marcasR.data ?? []) as MarcaCal[]
  const primero = marcas.reduce<string | null>((min, m) => (min == null || m.fecha < min ? m.fecha : min), null)
  const feriadosRes = primero
    ? await fetch(`/api/feriados?from=${primero}&to=${hoy}`).then(r => (r.ok ? r.json() : { feriados: [] })).catch(() => ({ feriados: [] }))
    : { feriados: [] }
  const motivos: MotivoCal[] = [
    ...(vacR.data ?? []).map((v): MotivoCal => ({ id: `v${v.id}`, tipo: 'VAC', etiqueta: 'Vacaciones', desde: v.fecha_inicio, hasta: v.fecha_fin })),
    ...(licR.data ?? []).map((l): MotivoCal => ({ id: `l${l.id}`, tipo: l.tipo === 'PERMISO' ? 'PER' : l.tipo === 'OTRO' ? 'OTR' : 'LIC', etiqueta: l.tipo, desde: l.fecha_inicio, hasta: l.fecha_fin })),
  ]
  const feriados = Object.fromEntries(((feriadosRes.feriados ?? []) as { fecha: string; motivo?: string }[]).map(f => [String(f.fecha), String(f.motivo ?? '')]))
  const oficina = ((oficinaR.data ?? []) as (MarcaCal & { dni: string })[])
    .filter(r => ['huella', 'oficina'].includes(origenDeNota(r.notas)))
    .map(r => ({ dni: r.dni, marca: { ...r, fecha: fechaEn(r.hora_ingreso, tz), hora_salida: null } }))
  const avance = avanceLogros({
    hoy, tz, marcas, motivos, feriados,
    cumple: p.fecha_cumpleanos ? p.fecha_cumpleanos.slice(5, 10) : null,
    mejorPuesto: mejorPuesto(p.dni, oficina),
    tieneFoto: !!p.foto_url,
  })
  const todos = (todosR.data ?? []) as { dni: string; logro_id: number; fecha_desbloqueo: string | null }[]
  const ganados: Record<number, string | null> = {}
  for (const g of todos) if (g.dni === p.dni) ganados[g.logro_id] = g.fecha_desbloqueo ? fechaEn(g.fecha_desbloqueo, tz) : null
  const nuevos: number[] = []
  for (const l of LOGROS) {
    if (!avance[l.id]?.cumplido || l.id in ganados) continue
    const { error } = await supabase.from('logros_usuarios').insert({ dni: p.dni, logro_id: l.id })
    if (!error) { nuevos.push(l.id); ganados[l.id] = hoy }
  }
  const companeros: Record<number, number> = {}
  for (const g of todos) if (g.dni !== p.dni) companeros[g.logro_id] = (companeros[g.logro_id] ?? 0) + 1
  return { ganados, avance, nuevos, companeros }
}

/** Para los flujos de marcación: logros nuevos (vacío si falla). */
export async function evaluarLogros(p: PerfilLogros): Promise<number[]> {
  try { return (await revisarLogros(p)).nuevos } catch (e) { console.error('Logros:', e); return [] }
}

const card = 'rounded-3xl border p-4'
const cardStyle = { background: 'var(--surface)', borderColor: 'var(--border)' }

export default function LogrosContenido({ perfil, onNuevos }: { perfil: PerfilLogros; onNuevos: (ids: number[]) => void }) {
  const [estado, setEstado] = useState<EstadoLogros | null>(null)
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)
  const [detalle, setDetalle] = useState<Logro | null>(null)

  useEffect(() => {
    let vivo = true
    revisarLogros(perfil)
      .then(e => { if (!vivo) return; setEstado(e); setError(false); if (e.nuevos.length) onNuevos(e.nuevos) })
      .catch(err => { console.error('Logros:', err); if (vivo) setError(true) })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onNuevos cambia en cada render del padre
  }, [perfil.dni, intento])

  if (!estado) {
    if (error) return (
      <div className={`${card} flex flex-col items-center gap-2.5 text-center py-6`} style={cardStyle}>
        <CloudOff size={28} style={{ color: DETALLE }} />
        <p className="text-[15px] font-bold" style={{ color: 'var(--text-1)' }}>No se pudieron cargar tus logros</p>
        <p className="text-[13px]" style={{ color: DETALLE }}>Revisa tu conexión e intenta otra vez.</p>
        <button onClick={() => { setError(false); setIntento(i => i + 1) }} className="h-11 px-5 rounded-xl text-sm font-bold text-white" style={{ background: '#2563EB' }}>Reintentar</button>
      </div>
    )
    return <div className="h-64 grid place-items-center"><div className="w-9 h-9 rounded-full border-[3px] border-blue-600 border-t-transparent animate-spin" aria-label="Cargando" /></div>
  }

  const e = estado
  const activos = LOGROS.filter(l => !l.retirado)
  const ok = activos.filter(l => l.id in e.ganados).length
  const mesActual = localDateKey(perfil.pais).slice(0, 7)
  const esteMes = Object.values(e.ganados).filter(f => f?.startsWith(mesActual)).length
  const casi = activos.filter(l => l.meta > 1 && !(l.id in e.ganados) && (e.avance[l.id]?.actual ?? 0) > 0)
    .sort((a, b) => (e.avance[b.id].actual / b.meta) - (e.avance[a.id].actual / a.meta)).slice(0, 3)
  const retirados = LOGROS.filter(l => l.retirado && l.id in e.ganados)

  return (
    <div className="flex flex-col gap-4">
      <div className={`${card} flex items-center gap-4`} style={cardStyle}>
        <Anillo ok={ok} total={activos.length} />
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <p className="text-[17px] font-extrabold" style={{ color: 'var(--text-1)' }}>{ok === activos.length ? '¡Los tienes todos!' : `Llevas ${ok} de ${activos.length}`}</p>
          <p className="text-[13px] leading-snug" style={{ color: DETALLE }}>
            {ok === 0 ? 'Tu primer logro llega con tu primera marca de huella.'
              : ok === activos.length ? 'Eres de los pocos que tiene todos los logros.'
              : `${esteMes > 0 ? `${esteMes === 1 ? '1 nuevo' : `${esteMes} nuevos`} este mes. ` : ''}Se ganan solos con tus marcas de huella, obra o externo.`}
          </p>
        </div>
      </div>

      {casi.length > 0 && (
        <div className={`${card} flex flex-col gap-3.5`} style={cardStyle}>
          <p className="text-[15px] font-extrabold" style={{ color: 'var(--text-1)' }}>Ya casi los tienes</p>
          {casi.map(l => {
            const c = COLOR[l.cat], a = e.avance[l.id].actual, Icono = LOGRO_ICONO[l.id]
            return (
              <button key={l.id} onClick={() => setDetalle(l)} className="flex items-center gap-3 text-left">
                <span className="w-10 h-10 rounded-[14px] grid place-items-center shrink-0" style={{ background: c.bg }}><Icono size={20} color={c.fg} strokeWidth={2.2} /></span>
                <span className="flex-1 min-w-0 flex flex-col gap-1.5">
                  <span className="flex items-baseline gap-1.5">
                    <span className="flex-1 truncate text-sm font-extrabold" style={{ color: 'var(--text-1)' }}>{l.titulo}</span>
                    <span className="text-xs font-semibold shrink-0" style={{ color: DETALLE }}>{faltanLogro(l, a)}</span>
                  </span>
                  <Barra valor={a / l.meta} color={c.fg} />
                </span>
              </button>
            )
          })}
        </div>
      )}

      {CATS_LOGRO.map(cat => <Grupo key={cat} titulo={cat} color={COLOR[cat].fg} logros={activos.filter(l => l.cat === cat)} e={e} onLogro={setDetalle} />)}
      {retirados.length > 0 && <Grupo titulo="Retiradas" color="#94A3B8" logros={retirados} e={e} pie="Solo la ven quienes la ganaron cuando se marcaba con QR." onLogro={setDetalle} />}

      <AnimatePresence>{detalle && <Detalle l={detalle} e={e} onCerrar={() => setDetalle(null)} />}</AnimatePresence>
    </div>
  )
}

function Anillo({ ok, total }: { ok: number; total: number }) {
  const r = 35, circ = 2 * Math.PI * r
  return (
    <div className="relative w-[84px] h-[84px] shrink-0" role="img" aria-label={`${ok} de ${total} logros`}>
      <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden>
        <circle cx="42" cy="42" r={r} fill="none" stroke="#E2E8F0" strokeWidth="8" />
        <motion.circle cx="42" cy="42" r={r} fill="none" stroke="#2563EB" strokeWidth="8" strokeLinecap="round" transform="rotate(-90 42 42)"
          strokeDasharray={circ} initial={{ strokeDashoffset: circ }} animate={{ strokeDashoffset: circ * (1 - (total ? ok / total : 0)) }} transition={{ duration: 0.6, ease: EASE }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-[22px] font-extrabold" style={{ color: 'var(--text-1)' }}>{ok}</span>
        <span className="text-[11px] font-semibold mt-0.5" style={{ color: DETALLE }}>de {total}</span>
      </div>
    </div>
  )
}

function Barra({ valor, color, alto = 6 }: { valor: number; color: string; alto?: number }) {
  return (
    <span className="block w-full rounded-full overflow-hidden" style={{ height: alto, background: '#E2E8F0' }}>
      <span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, valor * 100))}%`, background: color }} />
    </span>
  )
}

function IconoLogro({ l, ganado, tam }: { l: Logro; ganado: boolean; tam: number }) {
  const c = COLOR[l.cat], Icono = LOGRO_ICONO[l.id] ?? Award
  return (
    <span className="relative grid place-items-center shrink-0" style={{ width: tam, height: tam, borderRadius: tam * 0.35, background: ganado ? c.bg : '#F1F5F9', boxShadow: ganado ? `inset 0 0 0 1.5px ${c.fg}33` : undefined }}>
      <Icono size={tam * 0.46} color={ganado ? c.fg : '#94A3B8'} strokeWidth={2.2} />
      {!ganado && (
        <span className="absolute -right-1 -bottom-1 w-5 h-5 rounded-full grid place-items-center" style={{ background: '#fff', border: '1.5px solid #E2E8F0' }}>
          <Lock size={11} color={DETALLE} strokeWidth={2.4} />
        </span>
      )}
    </span>
  )
}

function Grupo({ titulo, color, logros, e, pie, onLogro }: { titulo: string; color: string; logros: Logro[]; e: EstadoLogros; pie?: string; onLogro: (l: Logro) => void }) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <span className="w-2 h-2 rounded-[3px]" style={{ background: color }} />
        <h3 className="flex-1 text-[15px] font-extrabold" style={{ color: 'var(--text-1)' }}>{titulo}</h3>
        {!pie && <span className="text-xs font-semibold" style={{ color: DETALLE }}>{logros.filter(l => l.id in e.ganados).length} de {logros.length}</span>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {logros.map(l => {
          const ganado = l.id in e.ganados, c = COLOR[l.cat], a = e.avance[l.id]?.actual ?? 0, f = e.ganados[l.id]
          return (
            <button key={l.id} onClick={() => onLogro(l)} aria-label={`Ver ${l.titulo}`}
              className="min-w-0 flex flex-col items-center text-center gap-1.5 px-1.5 pt-3 pb-2.5 rounded-[18px] border transition-transform active:scale-[0.97]" style={cardStyle}>
              <IconoLogro l={l} ganado={ganado} tam={52} />
              <span className="text-[12.5px] font-extrabold leading-tight line-clamp-2" style={{ color: ganado ? 'var(--text-1)' : '#475569' }}>{l.titulo}</span>
              {ganado ? <span className="text-[11px] font-bold" style={{ color: c.fg }}>{f ? `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}` : l.retirado ? 'Época del QR' : 'Ganado'}</span>
                : l.meta > 1 ? <><span className="w-full mt-0.5"><Barra valor={a / l.meta} color={c.fg} /></span><span className="text-[11px]" style={{ color: DETALLE }}>{Math.min(a, l.meta)} de {l.meta}</span></>
                : <span className="text-[11px]" style={{ color: DETALLE }}>Por ganar</span>}
            </button>
          )
        })}
      </div>
      {pie && <p className="text-xs" style={{ color: DETALLE }}>{pie}</p>}
    </section>
  )
}

function Detalle({ l, e, onCerrar }: { l: Logro; e: EstadoLogros; onCerrar: () => void }) {
  useEffect(() => {
    const k = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onCerrar])
  const ganado = l.id in e.ganados, c = COLOR[l.cat], a = e.avance[l.id]?.actual ?? 0, f = e.ganados[l.id]
  const n = e.companeros[l.id] ?? 0
  const nota = ganado ? null : notaLogro(l)
  return (
    <motion.div className="fixed inset-0 z-[70] flex items-end justify-center" style={{ background: 'rgba(15,23,42,0.42)' }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onCerrar}>
      <motion.div role="dialog" aria-modal="true" aria-label={l.titulo} onClick={ev => ev.stopPropagation()}
        className="w-full max-w-lg rounded-t-[28px] px-5 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+22px)] flex flex-col gap-[18px] max-h-[88dvh] overflow-y-auto"
        style={{ background: 'var(--surface)' }}
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ duration: 0.26, ease: EASE }}>
        <span className="self-center w-10 h-[5px] rounded-full" style={{ background: 'var(--border)' }} aria-hidden />
        <div className="flex flex-col items-center gap-2.5 text-center">
          <IconoLogro l={l} ganado={ganado} tam={84} />
          <p className="text-[21px] font-extrabold" style={{ color: 'var(--text-1)' }}>{l.titulo}</p>
          <span className="px-2.5 py-1 rounded-full text-xs font-bold" style={{ background: c.bg, color: c.fg }}>{l.retirado ? 'Retirada' : l.cat}</span>
          <p className="text-sm leading-relaxed" style={{ color: '#475569' }}>{l.como}</p>
        </div>
        {ganado ? (
          <p className="text-sm font-bold text-center" style={{ color: c.fg }}>
            {f ? `Lo ganaste el ${Number(f.slice(8, 10))} de ${MESES_LARGO[Number(f.slice(5, 7)) - 1]} de ${f.slice(0, 4)}` : 'Ya lo ganaste'}
          </p>
        ) : l.meta > 1 && (
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-[13px]"><span style={{ color: DETALLE }}>{l.racha ? 'Tu racha' : 'Tu avance'}</span><b style={{ color: 'var(--text-1)' }}>{Math.min(a, l.meta)} de {l.meta} {l.unidad}</b></div>
            <Barra valor={a / l.meta} color={c.fg} alto={10} />
          </div>
        )}
        {nota && (
          <div className="flex gap-2.5 px-3.5 py-3 rounded-[14px] text-[13px] leading-snug" style={{ background: '#F1F5F9', color: '#475569' }}>
            <Info size={16} className="shrink-0 mt-px" /><span>{nota}</span>
          </div>
        )}
        <p className="text-center text-[12.5px]" style={{ color: DETALLE }}>{n === 0 ? 'Aún ningún compañero lo tiene' : n === 1 ? 'Lo tiene 1 compañero' : `Lo tienen ${n} compañeros`}</p>
        <button onClick={onCerrar} className="h-12 rounded-[14px] border text-sm font-bold" style={{ borderColor: 'var(--border)', color: 'var(--text-1)' }}>Cerrar</button>
      </motion.div>
    </motion.div>
  )
}
