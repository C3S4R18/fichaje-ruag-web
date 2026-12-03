'use client'
// Calendario del trabajador (PWA): resumen del mes, días con ícono por estado, «Día por día» y detalle desde abajo.
// La app Android tiene el mismo diseño (CalendarScreen). Cálculo en utils/analitica.ts (armarMes / filasMes).
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlarmClockCheck, Check, Clock, Flag, IdCard, Info, LogIn, LogOut, Palmtree, Stethoscope, Tag, X, type LucideIcon } from 'lucide-react'
import { LIMITE, diaSemana, filasMes, origenDeNota, type DiaCal, type EstadoCal, type MarcaCal, type ResumenCal } from '@/utils/analitica'

const EASE = [0.23, 1, 0.32, 1] as const
export const ESTADO_CAL: Record<EstadoCal, { bg: string; fg: string; bd: string; Icon: LucideIcon; label: string }> = {
  P: { bg: '#ECFDF5', fg: '#047857', bd: '#A7F3D0', Icon: Check, label: 'A tiempo' },
  T: { bg: '#FEF2F2', fg: '#B91C1C', bd: '#FECACA', Icon: Clock, label: 'Tarde' },
  F: { bg: '#FFF7ED', fg: '#C2410C', bd: '#FDBA74', Icon: X, label: 'Falta' },
  VAC: { bg: '#ECFEFF', fg: '#0E7490', bd: '#A5F3FC', Icon: Palmtree, label: 'Vacaciones' },
  DM: { bg: '#FDF4FF', fg: '#A21CAF', bd: '#F5D0FE', Icon: Stethoscope, label: 'Descanso médico' },
  LIC: { bg: '#EEF2FF', fg: '#4338CA', bd: '#C7D2FE', Icon: IdCard, label: 'Licencia' },
  PER: { bg: '#FDF2F8', fg: '#BE185D', bd: '#FBCFE8', Icon: AlarmClockCheck, label: 'Permiso' },
  OTR: { bg: '#F1F5F9', fg: '#475569', bd: '#CBD5E1', Icon: Tag, label: 'Otro motivo' },
  FER: { bg: '#F0FDFA', fg: '#0F766E', bd: '#99F6E4', Icon: Flag, label: 'Feriado' },
}
const ORDEN: EstadoCal[] = ['P', 'T', 'F', 'VAC', 'DM', 'LIC', 'PER', 'OTR', 'FER']
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic']
const DIAS = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM']
const DIAS_LARGO = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const MESES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']
const card = 'rounded-3xl border'
const cardStyle = { background: 'var(--surface)', borderColor: 'var(--border)' }

const num = (f: string) => Number(f.slice(8, 10))
const mesCorto = (f: string) => MESES[Number(f.slice(5, 7)) - 1]
const fechaLarga = (f: string) => `${DIAS_LARGO[diaSemana(f) - 1]} ${num(f)} de ${MESES_LARGO[Number(f.slice(5, 7)) - 1]}`
const rango = (a: string, b: string) => a === b ? `${num(a)} ${mesCorto(a)}` : a.slice(0, 7) === b.slice(0, 7) ? `${num(a)} – ${num(b)} ${mesCorto(b)}` : `${num(a)} ${mesCorto(a)} – ${num(b)} ${mesCorto(b)}`
const diasDe = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000) + 1
const jornada = (min: number | null) => min == null ? null : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
/** 7 min · 1 h · 14 h 58 min (corto: +7m · +14h, para la celda). */
const dur = (min: number) => min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')} min` : ''}`
const durCorta = (min: number) => min < 60 ? `+${min}m` : `+${Math.floor(min / 60)}h`
const limiteTexto = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`

function hora(iso: string, tz: string) {
  return new Intl.DateTimeFormat('es-PE', { timeZone: tz, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)).replace(/^0(\d)/, '$1')
}

/** «Huella», «Obra San Isidro», «Externo»… */
function origenTexto(notas?: string | null) {
  const o = origenDeNota(notas)
  if (o === 'obra') {
    const lugar = String(notas ?? '').replace(/^(Ingreso en|Salida de obra|Salida en):\s*/i, '').split(/[[\n]/)[0].trim()
    return lugar ? lugar.charAt(0).toUpperCase() + lugar.slice(1, 40) : 'Obra'
  }
  return { huella: 'Huella', oficina: 'Oficina', externo: 'Externo', nocturno: 'Nocturno', remoto: 'Remoto', manual: 'Registrado por RRHH' }[o]
}

function notaDescanso(n: string | null) {
  const t = String(n ?? '').replace(/^descanso m[eé]dico:?\s*/i, '').trim()
  return !t || /solicitud:|^aprobado/i.test(t) ? null : t
}

function Pill({ e, extra }: { e: EstadoCal; extra?: string }) {
  const u = ESTADO_CAL[e]
  return (
    <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-xs font-bold whitespace-nowrap" style={{ background: u.bg, color: u.fg }}>
      <u.Icon size={13} strokeWidth={2.4} />{u.label}{extra}
    </span>
  )
}

export default function CalendarioMes({ dias, resumen, hoy, tz, mesClave }: { dias: DiaCal[]; resumen: ResumenCal; hoy: string; tz: string; mesClave: string }) {
  const [sel, setSel] = useState<DiaCal | null>(null)
  const offset = dias.length ? diaSemana(dias[0].fecha) - 1 : 0
  const presentes = ORDEN.filter(e => dias.some(d => d.estado === e))
  const haySinSalida = dias.some(d => d.sinSalida)
  const filas = filasMes(dias, hoy)
  const seg = [['#10B981', resumen.puntual], ['#EF4444', resumen.tarde], ['#F97316', resumen.faltas], ['#818CF8', resumen.conMotivo]] as const
  const marcados = resumen.puntual + resumen.tarde

  return (
    <div className="flex flex-col gap-3.5">
      {/* Resumen del mes */}
      <section className={`${card} p-4 flex flex-col gap-3`} style={cardStyle}>
        <div>
          <p className="text-xs font-semibold" style={{ color: 'var(--text-3)' }}>Puntualidad del mes</p>
          <p className="mt-0.5 leading-tight" style={{ color: 'var(--text-1)' }}>
            <span className="text-[30px] font-extrabold tracking-tight tabular-nums">{resumen.puntualidad ?? '—'}</span>
            {resumen.puntualidad != null && <span className="text-lg font-extrabold">%</span>}
            <span className="ml-1.5 text-[13px] font-semibold" style={{ color: 'var(--text-3)' }}>
              {marcados ? `${resumen.puntual} de ${marcados} ${marcados === 1 ? 'día' : 'días'} que marcaste` : 'sin marcas este mes'}
            </span>
          </p>
        </div>
        {seg.some(([, n]) => n > 0) && (
          <div className="flex h-2 rounded-full overflow-hidden gap-0.5" role="img" aria-label={`${resumen.puntual} a tiempo, ${resumen.tarde} tarde, ${resumen.faltas} faltas, ${resumen.conMotivo} con motivo`}>
            {seg.map(([c, n]) => n > 0 && <span key={c} style={{ flex: n, background: c }} />)}
          </div>
        )}
        <div className="grid grid-cols-4 gap-2">
          {([['P', resumen.puntual, 'A tiempo', null], ['T', resumen.tarde, 'Tarde', resumen.minTarde ? dur(resumen.minTarde) : null],
            ['F', resumen.faltas, 'Falta', null], ['LIC', resumen.conMotivo, 'Con motivo', null]] as const).map(([e, n, l, sub]) => (
            <div key={l} className="rounded-2xl px-2 py-2.5 min-w-0" style={{ background: ESTADO_CAL[e].bg }}>
              <p className="text-xl font-extrabold leading-tight tabular-nums" style={{ color: ESTADO_CAL[e].fg }}>{n}</p>
              <p className="text-[10.5px] font-semibold whitespace-nowrap" style={{ color: ESTADO_CAL[e].fg }}>{l}</p>
              {sub && <p className="text-[10.5px]" style={{ color: 'var(--text-3)' }}>{sub}</p>}
            </div>
          ))}
        </div>
        {resumen.detalleMotivo && <p className="text-xs" style={{ color: 'var(--text-3)' }}>Con motivo: {resumen.detalleMotivo}</p>}
      </section>

      {/* Días */}
      <section className={`${card} p-3.5`} style={cardStyle}>
        <div className="grid grid-cols-7 gap-1.5">
          {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <p key={i} className="text-center text-[11px] font-bold pb-1.5" style={{ color: 'var(--text-3)' }}>{d}</p>)}
        </div>
        <motion.div key={mesClave} className="grid grid-cols-7 gap-1.5" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease: EASE }}>
          {Array.from({ length: offset }, (_, i) => <div key={`b${i}`} />)}
          {dias.map(d => {
            const e = d.estado ? ESTADO_CAL[d.estado] : null
            const esHoy = d.fecha === hoy
            const finde = diaSemana(d.fecha) > 5
            const futuro = d.fecha > hoy
            const label = `${fechaLarga(d.fecha)}${e ? `: ${e.label}` : ''}${d.minTarde ? `, ${dur(d.minTarde)} tarde` : ''}${d.sinSalida ? ', sin salida' : ''}`
            return (
              <button key={d.fecha} disabled={!e} onClick={() => setSel(d)} aria-label={label}
                className="relative aspect-square rounded-[14px] flex flex-col items-center justify-center gap-px text-sm font-bold tabular-nums transition-transform active:scale-95 disabled:active:scale-100"
                style={{
                  background: e?.bg ?? 'transparent', color: e?.fg ?? (esHoy ? '#2563EB' : futuro ? '#CBD5E1' : finde ? '#94A3B8' : 'var(--text-3)'),
                  border: e ? `${d.estado === 'F' ? '1.5px dashed' : '1px solid'} ${e.bd}` : '1px solid transparent',
                  boxShadow: esHoy ? (e ? '0 0 0 2px #2563EB' : 'inset 0 0 0 2px #2563EB') : undefined,
                }}>
                <span className="leading-none">{num(d.fecha)}</span>
                {d.estado === 'T' && d.minTarde ? <span className="text-[9.5px] font-extrabold leading-none">{durCorta(d.minTarde)}</span>
                  : e ? <e.Icon size={12} strokeWidth={2.4} />
                  : esHoy ? <span className="w-[5px] h-[5px] rounded-full" style={{ background: '#2563EB' }} /> : null}
                {d.sinSalida && <span className="absolute top-1 right-1 w-[7px] h-[7px] rounded-full" style={{ background: '#F59E0B', boxShadow: '0 0 0 2px var(--surface)' }} />}
              </button>
            )
          })}
        </motion.div>
      </section>

      {/* Leyenda: solo lo que hay este mes */}
      {(presentes.length > 0 || haySinSalida) && (
        <div className="flex flex-wrap gap-1.5">
          {presentes.map(e => <Pill key={e} e={e} />)}
          {haySinSalida && <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-xs font-bold" style={{ background: '#FFFBEB', color: '#B45309' }}><span className="w-[7px] h-[7px] rounded-full" style={{ background: '#F59E0B' }} />Sin salida</span>}
        </div>
      )}

      {/* Día por día */}
      <section className={`${card} overflow-hidden`} style={cardStyle}>
        <div className="flex items-center px-4 pt-3.5 pb-2.5">
          <p className="flex-1 text-[15px] font-bold" style={{ color: 'var(--text-1)' }}>Día por día</p>
          <p className="text-xs" style={{ color: 'var(--text-3)' }}>más reciente primero</p>
        </div>
        {filas.length === 0 ? (
          <p className="px-4 pb-4 text-[13px]" style={{ color: 'var(--text-3)' }}>Aún no tienes marcas en este mes. Cuando marques con tu huella o desde la app, aparecerán aquí.</p>
        ) : filas.map(f => <Fila key={f[0].fecha} f={f} tz={tz} onClick={() => setSel(f[0])} />)}
      </section>

      <AnimatePresence>{sel && <Detalle d={sel} tz={tz} onCerrar={() => setSel(null)} />}</AnimatePresence>
    </div>
  )
}

function textosFila(f: DiaCal[], tz: string): [string, string] {
  const d = f[0], e = d.estado!
  if (e === 'P' || e === 'T') {
    const p = d.presencias, ult = p[p.length - 1]
    const salida = ult.hora_salida ? hora(ult.hora_salida, tz) : 'sin salida'
    const partes = [d.minTarde ? `${dur(d.minTarde)} tarde` : null, origenTexto(p[0].notas), d.sinSalida ? 'olvidaste la salida' : jornada(d.jornadaMin),
      p.length > 1 ? `${p.length - 1} reingreso${p.length > 2 ? 's' : ''}` : null]
    return [`${hora(p[0].hora_ingreso, tz)} → ${salida}`, partes.filter(Boolean).join(' · ')]
  }
  if (e === 'F') return ['Sin marca', 'Si fue un error, avisa a RRHH']
  if (e === 'DM') { const n = notaDescanso(d.notaDescanso); return ['Descanso', n ? `«${n}»` : 'Registrado por RRHH'] }
  if (e === 'FER') return ['Feriado', d.feriado || 'Día no laborable']
  const m = d.motivo!
  const n = f.length, txt = n > 1 ? `${n} días` : null
  const titulo = e === 'VAC' ? (n > 1 ? `${n} días aprobados` : 'Vacaciones') : e === 'LIC' ? [m.etiqueta.replace('Licencia ', '').replace(/^./, c => c.toUpperCase()), txt].filter(Boolean).join(' · ') : [m.etiqueta, txt].filter(Boolean).join(' · ')
  return [titulo, m.comentario ? `«${m.comentario}»` : 'Registrado por RRHH']
}

function Fila({ f, tz, onClick }: { f: DiaCal[]; tz: string; onClick: () => void }) {
  const d = f[0], e = ESTADO_CAL[d.estado!]
  const fin = f[f.length - 1].fecha
  const [titulo, sub] = textosFila(f, tz)
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 px-4 py-3 border-t text-left active:bg-black/[.03]" style={{ borderColor: 'var(--surface-2)' }}>
      <span className="w-11 h-12 rounded-xl flex flex-col items-center justify-center shrink-0" style={{ background: e.bg, color: e.fg }}>
        <span className="text-[10px] font-bold tracking-wide">{f.length > 1 ? `${num(d.fecha)}–${num(fin)}` : DIAS[diaSemana(d.fecha) - 1]}</span>
        <span className="text-[17px] font-extrabold leading-tight">{f.length > 1 ? mesCorto(d.fecha) : num(d.fecha)}</span>
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-bold truncate tabular-nums" style={{ color: 'var(--text-1)' }}>{titulo}</span>
        <span className="block text-xs truncate mt-0.5" style={{ color: 'var(--text-3)' }}>{sub}</span>
      </span>
      <Pill e={d.estado!} />
    </button>
  )
}

function Nota({ children, bg = 'var(--surface-2)', fg = 'var(--text-2)', Icon = Info }: { children: React.ReactNode; bg?: string; fg?: string; Icon?: LucideIcon }) {
  return <div className="flex gap-2.5 p-3 rounded-2xl text-[13px] leading-snug" style={{ background: bg, color: fg }}><Icon size={16} className="shrink-0 mt-0.5" /><span>{children}</span></div>
}

function Caja({ Icon, titulo, valor, sub, color }: { Icon: LucideIcon; titulo: string; valor: string; sub: string; color?: string }) {
  return (
    <div className="flex-1 min-w-0 rounded-2xl border p-3 flex flex-col gap-1" style={{ borderColor: 'var(--border)' }}>
      <p className="text-[11px] font-bold flex items-center gap-1.5" style={{ color: 'var(--text-3)' }}><Icon size={13} />{titulo}</p>
      <p className="text-[22px] font-extrabold tabular-nums" style={{ color: color ?? 'var(--text-1)' }}>{valor}</p>
      <p className="text-[11.5px] truncate" style={{ color: 'var(--text-3)' }}>{sub}</p>
    </div>
  )
}

function Detalle({ d, tz, onCerrar }: { d: DiaCal; tz: string; onCerrar: () => void }) {
  useEffect(() => {
    const k = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onCerrar])
  const e = d.estado!
  const u = ESTADO_CAL[e]
  const p: MarcaCal[] = d.presencias
  let cuerpo: React.ReactNode
  if (e === 'P' || e === 'T') {
    const ult = p[p.length - 1]
    cuerpo = (
      <>
        <div className="flex gap-2.5">
          <Caja Icon={LogIn} titulo="ENTRADA" valor={hora(p[0].hora_ingreso, tz)} sub={origenTexto(p[0].notas)} color={e === 'T' ? '#B91C1C' : undefined} />
          <Caja Icon={LogOut} titulo="SALIDA" valor={ult.hora_salida ? hora(ult.hora_salida, tz) : '—'} sub={ult.hora_salida ? origenTexto(ult.notas) : 'Sin salida'} />
        </div>
        {p.length > 1 && (
          <div className="flex flex-col gap-1.5">
            {p.map((x, i) => (
              <div key={x.id ?? i} className="flex justify-between gap-3 px-3 py-2.5 rounded-xl text-[13px]" style={{ background: 'var(--surface-2)' }}>
                <span className="truncate" style={{ color: 'var(--text-3)' }}>{i === 0 ? 'Ingreso' : 'Reingreso'} · {origenTexto(x.notas)}</span>
                <b className="tabular-nums shrink-0" style={{ color: 'var(--text-1)' }}>{hora(x.hora_ingreso, tz)} → {x.hora_salida ? hora(x.hora_salida, tz) : '—'}</b>
              </div>
            ))}
          </div>
        )}
        {d.jornadaMin != null && (
          <div className="flex justify-between px-3.5 py-3 rounded-2xl text-[13px]" style={{ background: 'var(--surface-2)' }}>
            <span style={{ color: 'var(--text-3)' }}>Jornada</span><b style={{ color: 'var(--text-1)' }}>{jornada(d.jornadaMin)}</b>
          </div>
        )}
        {e === 'T' && d.limite != null && !!d.minTarde && (
          <Nota bg="#FEF2F2" fg="#991B1B" Icon={Clock}>Tu hora límite es <b>{limiteTexto(d.limite)}</b> ({d.limite === LIMITE.obra ? 'obra' : 'oficina'}). Llegaste {d.minTarde === 1 ? '1 minuto' : d.minTarde < 60 ? `${d.minTarde} minutos` : dur(d.minTarde)} después.</Nota>
        )}
        {d.sinSalida && <Nota bg="#FFFBEB" fg="#92400E">No marcaste la salida este día.</Nota>}
      </>
    )
  } else if (e === 'F') {
    cuerpo = (
      <>
        <Nota bg="#FFF7ED" fg="#9A3412" Icon={X}>No hay ninguna marca este día y no tienes vacaciones, licencia ni descanso registrado.</Nota>
        <Nota>Si estuviste trabajando o tenías permiso, avisa a RRHH para que lo corrija.</Nota>
      </>
    )
  } else {
    const m = d.motivo
    const titulo = m ? `${rango(m.desde, m.hasta)} · ${diasDe(m.desde, m.hasta)} ${diasDe(m.desde, m.hasta) === 1 ? 'día' : 'días'}` : e === 'FER' ? 'Feriado' : 'Descanso médico'
    const sub = m ? (e === 'VAC' ? 'Vacaciones aprobadas' : `${m.etiqueta} · registrad${e === 'LIC' ? 'a' : 'o'} por RRHH`) : e === 'FER' ? (d.feriado || 'Día no laborable') : 'Registrado por RRHH'
    const com = m?.comentario ?? (e === 'DM' ? notaDescanso(d.notaDescanso) : null)
    cuerpo = (
      <>
        <div className="rounded-2xl border p-3.5 flex flex-col gap-1.5" style={{ background: u.bg, borderColor: u.bd }}>
          <p className="text-[15px] font-extrabold" style={{ color: 'var(--text-1)' }}>{titulo}</p>
          <p className="text-xs font-bold" style={{ color: u.fg }}>{sub}</p>
          {com && <p className="text-[13px] mt-1" style={{ color: 'var(--text-2)' }}>«{com}»</p>}
        </div>
        {e !== 'FER' && <Nota>Estos días no cuentan como falta.</Nota>}
      </>
    )
  }
  return (
    <motion.div className="fixed inset-0 z-[70] flex items-end justify-center" style={{ background: 'rgba(15,23,42,0.42)' }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onCerrar}>
      <motion.div role="dialog" aria-modal="true" aria-label={fechaLarga(d.fecha)} onClick={ev => ev.stopPropagation()}
        className="w-full max-w-lg rounded-t-[28px] px-5 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+22px)] flex flex-col gap-4 max-h-[88dvh] overflow-y-auto"
        style={{ background: 'var(--surface)' }}
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ duration: 0.26, ease: EASE }}>
        <span className="self-center w-10 h-[5px] rounded-full" style={{ background: 'var(--border)' }} aria-hidden />
        <div>
          <p className="text-[19px] font-extrabold" style={{ color: 'var(--text-1)' }}>{fechaLarga(d.fecha)}</p>
          <div className="mt-2"><Pill e={e} extra={e === 'T' && d.minTarde ? ` · ${dur(d.minTarde)}` : undefined} /></div>
        </div>
        {cuerpo}
        <button onClick={onCerrar} className="h-12 rounded-2xl border text-sm font-bold" style={{ borderColor: 'var(--border)', color: 'var(--text-1)' }}>Cerrar</button>
      </motion.div>
    </motion.div>
  )
}
