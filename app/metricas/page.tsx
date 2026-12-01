'use client'

import ExcelJS from 'exceljs'
import { toPng } from 'html-to-image'
import { AnimatePresence, MotionConfig, animate, motion, useReducedMotion } from 'framer-motion'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown, ArrowUp, Building2, CalendarRange, ChevronDown, Download, FileSpreadsheet, Fingerprint, Filter, HardHat,
  Inbox, Info, Laptop, Loader2, MapPin, Moon, Printer, Search, Sun, TrendingDown, TrendingUp, UserPlus,
} from 'lucide-react'
import { Toaster, toast } from 'sonner'
import { supabase } from '@/utils/supabase/client'
import { getLimaDateKey, loadAttendanceRangeDataset, type AsistenciaRecord } from '@/utils/attendance'
import { timezoneOf } from '@/utils/countries'
import { getInitials, nombrePropio } from '@/utils/texto'
import {
  LIMITE, agruparPorSemana, calcularAnalitica, cuartil, diaSemana, diasEntre, histogramaLlegadas, horaTexto, jornadaCorta,
  mediana, periodoAnterior, rangoPreset, sumarDias, tramosJornada, type Analitica, type Dia, type Estado, type Origen,
  type Persona, type Preset,
} from '@/utils/analitica'

// Colores de estado (mismos que el inicio)
const C = { p: '#10B981', t: '#EF4444', f: '#F97316' }
const EASE = [0.23, 1, 0.32, 1] as const
const CARD = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[20px] shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
const BTN = 'h-10 px-3.5 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors'
const ICON_BTN = 'h-10 w-10 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors'
const SEMANA = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const SEMANA_LARGO = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos']
const SEMANA_UNO = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
const ORIGEN_UI: Record<Origen, { label: string; color: string; Icon: typeof Fingerprint }> = {
  huella: { label: 'Huella', color: '#10B981', Icon: Fingerprint },
  oficina: { label: 'Oficina (otros)', color: '#64748B', Icon: Building2 },
  obra: { label: 'Obra', color: '#F59E0B', Icon: HardHat },
  externo: { label: 'Externo', color: '#8B5CF6', Icon: MapPin },
  nocturno: { label: 'Nocturno', color: '#0EA5E9', Icon: Moon },
  remoto: { label: 'Remoto', color: '#14B8A6', Icon: Laptop },
  manual: { label: 'Manual RRHH', color: '#2563EB', Icon: UserPlus },
}
const PRESETS: { id: Preset; label: string }[] = [
  { id: '7', label: '7 días' }, { id: '30', label: '30 días' }, { id: 'mes', label: 'Este mes' }, { id: 'mesPasado', label: 'Mes pasado' },
]

const fechaCorta = (k: string) => format(new Date(`${k}T12:00:00`), 'd MMM', { locale: es }).replace('.', '')
const fechaLarga = (k: string) => format(new Date(`${k}T12:00:00`), "EEEE d 'de' MMMM", { locale: es })
function rangoTexto(desde: string, hasta: string) {
  const a = new Date(`${desde}T12:00:00`), b = new Date(`${hasta}T12:00:00`)
  if (desde === hasta) return format(b, "d 'de' MMMM yyyy", { locale: es })
  const mismoAnio = a.getFullYear() === b.getFullYear()
  return `${format(a, mismoAnio ? 'd MMM' : 'd MMM yyyy', { locale: es })} – ${format(b, 'd MMM yyyy', { locale: es })}`.replace(/\./g, '')
}
const num = (n: number) => n.toLocaleString('es-PE')

/** Ancho real del contenedor, para dibujar las gráficas en píxeles (el texto no se deforma). */
function useAncho<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [ancho, setAncho] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => { if (e.contentRect.width > 0) setAncho(Math.floor(e.contentRect.width)) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, ancho] as const
}

/** Número que sube hasta su valor (no se mueve con «reducir movimiento»). */
function Numero({ valor, formato = (n: number) => num(Math.round(n)) }: { valor: number; formato?: (n: number) => string }) {
  const quieto = useReducedMotion()
  const [v, setV] = useState(quieto ? valor : 0)
  const previo = useRef(quieto ? valor : 0)
  useEffect(() => {
    if (quieto) { setV(valor); previo.current = valor; return }
    const c = animate(previo.current, valor, { duration: 0.5, ease: EASE, onUpdate: x => { previo.current = x; setV(x) } })
    return () => c.stop()
  }, [valor, quieto])
  return <>{formato(v)}</>
}

function Spark({ valores, color }: { valores: number[]; color: string }) {
  const quieto = useReducedMotion()
  if (valores.length < 2) return null
  const w = 96, h = 30
  const mx = Math.max(...valores), mn = Math.min(...valores)
  const pts = valores.map((v, i) => [(i * w) / (valores.length - 1), h - 3 - ((v - mn) / Math.max(1e-9, mx - mn)) * (h - 6)])
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0 overflow-visible">
      <motion.path d={`${d} L${w} ${h} L0 ${h}Z`} fill={color} initial={{ opacity: 0 }} animate={{ opacity: 0.12 }} transition={{ duration: 0.5, delay: 0.25 }} />
      <motion.path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
        initial={{ pathLength: quieto ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.55, ease: EASE }} />
      <motion.circle cx={pts.at(-1)![0]} cy={pts.at(-1)![1]} r={3} fill={color} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} />
    </svg>
  )
}

function Delta({ valor, sufijo = '', bueno, titulo }: { valor: number | null; sufijo?: string; bueno: 'sube' | 'baja'; titulo: string }) {
  if (valor == null || valor === 0) return null
  const ok = bueno === 'sube' ? valor > 0 : valor < 0
  const Icon = valor > 0 ? TrendingUp : TrendingDown
  return (
    <span title={titulo} className={`inline-flex items-center gap-1 h-[22px] px-2 rounded-full text-[11px] font-bold tabular-nums whitespace-nowrap ${ok ? 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-500/15' : 'text-red-700 bg-red-50 dark:text-red-300 dark:bg-red-500/15'}`}>
      <Icon size={12} />{valor > 0 ? '+' : '−'}{num(Math.abs(valor))}{sufijo}
    </span>
  )
}

function Kpi({ label, children, sub, delta, spark, ancha = false, className = '' }: { label: string; children: React.ReactNode; sub: string; delta?: React.ReactNode; spark?: React.ReactNode; ancha?: boolean; className?: string }) {
  return (
    <div className={`${CARD} px-4 sm:px-[18px] py-4 flex flex-col gap-1 min-w-0 ${className}`}>
      <div className="flex items-center justify-between gap-2 min-h-[22px]"><p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</p>{delta}</div>
      <div className="flex items-end justify-between gap-2">
        <p className="text-[28px] font-extrabold tracking-tight tabular-nums leading-tight text-slate-900 dark:text-white whitespace-nowrap">{children}</p>
        {spark && <div className={ancha ? '' : 'hidden @min-[700px]:block'}>{spark}</div>}
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{sub}</p>
    </div>
  )
}

function Tarjeta({ titulo, sub, derecha, children, exportRef, className = '' }: { titulo: string; sub: string; derecha?: React.ReactNode; children: React.ReactNode; exportRef?: React.RefObject<HTMLDivElement | null>; className?: string }) {
  return (
    <motion.section ref={exportRef} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease: EASE }}
      className={`${CARD} p-4 sm:p-5 flex flex-col gap-3.5 min-w-0 ${className}`}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0"><h2 className="text-[15px] font-bold text-slate-900 dark:text-white">{titulo}</h2><p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{sub}</p></div>
        {derecha}
      </div>
      {children}
    </motion.section>
  )
}

function Nota({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 rounded-xl px-2.5 py-2 flex gap-2 items-start">
      <Info size={14} className="text-blue-600 dark:text-blue-400 shrink-0 mt-px" /><span>{children}</span>
    </div>
  )
}

function Segmento<T extends string>({ value, onChange, opciones, label }: { value: T; onChange: (v: T) => void; opciones: { id: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex bg-slate-100 dark:bg-slate-800 rounded-xl p-[3px] gap-0.5 shrink-0">
      {opciones.map(o => (
        <button key={o.id} role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
          className={`h-[34px] px-3 rounded-[9px] text-[13px] font-semibold whitespace-nowrap transition-colors ${value === o.id ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-[0_1px_3px_rgba(15,23,42,0.1)]' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Vacio({ titulo, texto, accion }: { titulo: string; texto: string; accion?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 text-center py-10 px-6 border border-dashed border-slate-200 dark:border-slate-700 rounded-2xl">
      <span className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center"><Inbox size={22} /></span>
      <p className="font-bold text-slate-900 dark:text-white">{titulo}</p>
      <p className="text-[13px] text-slate-500 dark:text-slate-400 max-w-xs">{texto}</p>
      {accion}
    </div>
  )
}

// ─── Gráficas ────────────────────────────────────────────────────────────────

function BarrasPorDia({ dias, semanal, ocultas, onDia }: { dias: Dia[]; semanal: boolean; ocultas: Set<string>; onDia: (fecha: string) => void }) {
  const [ref, w] = useAncho<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const h = 250, pl = 30, pb = 34, pt = 10
  const ih = h - pb - pt, iw = Math.max(0, w - pl - 4)
  const valor = (d: Dia) => (ocultas.has('p') ? 0 : d.p) + (ocultas.has('t') ? 0 : d.t) + (ocultas.has('f') ? 0 : d.f)
  const tope = Math.max(1, ...dias.map(valor))
  const paso = tope <= 10 ? 2 : tope <= 25 ? 5 : tope <= 60 ? 10 : tope <= 150 ? 25 : 50
  const mx = Math.ceil(tope / paso) * paso
  const zona = iw / Math.max(1, dias.length)
  const bw = Math.max(4, Math.min(26, zona * 0.64))
  const cadaN = Math.max(1, Math.ceil(dias.length / Math.max(1, Math.floor(iw / 34))))
  const sel = hover != null ? dias[hover] : null

  return (
    <div ref={ref} className="relative w-full" style={{ height: h }} onMouseLeave={() => setHover(null)}>
      {w > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Asistencia por día" className="overflow-visible">
          {Array.from({ length: mx / paso + 1 }, (_, i) => i * paso).filter((_, i, a) => a.length <= 6 || i % 2 === 0).map(g => {
            const y = pt + ih - (g / mx) * ih
            return <g key={g}><line x1={pl} x2={w - 4} y1={y} y2={y} className="stroke-slate-100 dark:stroke-slate-800" strokeDasharray={g ? '3 5' : undefined} /><text x={pl - 8} y={y + 4} fontSize={11} textAnchor="end" className="fill-slate-400">{g}</text></g>
          })}
          {hover != null && <rect x={pl + hover * zona} y={pt} width={zona} height={ih} rx={6} className="fill-slate-100 dark:fill-slate-800/70" />}
          {dias.map((d, i) => {
            const x = pl + i * zona + (zona - bw) / 2
            const sab = !semanal && diaSemana(d.fecha) >= 6
            let y = pt + ih
            const segs = ([['p', d.p], ['t', d.t], ['f', d.f]] as const).filter(([k, v]) => v > 0 && !ocultas.has(k))
            const etiqueta = semanal ? `Semana del ${fechaCorta(d.fecha)}` : fechaLarga(d.fecha)
            return (
              <g key={d.fecha}>
                <motion.g style={{ transformBox: 'fill-box', originY: 1 }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }}
                  transition={{ duration: 0.45, ease: EASE, delay: Math.min(0.35, i * Math.min(0.02, 0.35 / dias.length)) }}>
                  {segs.map(([k, v], j) => {
                    const hh = (v / mx) * ih
                    y -= hh
                    const arriba = j === segs.length - 1, r = arriba ? Math.min(4, bw / 2, hh) : 0
                    return <path key={k} fill={C[k]} opacity={sab ? 0.4 : 1}
                      d={`M${x} ${y + hh} V${y + r} ${r ? `Q${x} ${y} ${x + r} ${y} H${x + bw - r} Q${x + bw} ${y} ${x + bw} ${y + r}` : `H${x + bw}`} V${y + hh}Z`} />
                  })}
                </motion.g>
                {(i % cadaN === 0 || i === dias.length - 1) && (
                  <text x={x + bw / 2} y={h - 18} fontSize={11} textAnchor="middle" className="fill-slate-500 dark:fill-slate-400">{semanal ? fechaCorta(d.fecha) : new Date(`${d.fecha}T12:00:00`).getDate()}</text>
                )}
                {!semanal && diaSemana(d.fecha) === 1 && i % cadaN === 0 && <text x={x + bw / 2} y={h - 4} fontSize={10} textAnchor="middle" className="fill-slate-400">lun</text>}
                <rect x={pl + i * zona} y={pt} width={zona} height={ih + 16} fill="transparent" className={semanal ? '' : 'cursor-pointer'}
                  role={semanal ? undefined : 'link'} tabIndex={semanal ? -1 : 0}
                  aria-label={`${etiqueta}: ${d.p} puntuales, ${d.t} tarde, ${d.f} faltas`}
                  onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                  onClick={() => !semanal && onDia(d.fecha)} onKeyDown={e => { if (!semanal && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onDia(d.fecha) } }} />
              </g>
            )
          })}
        </svg>
      )}
      <AnimatePresence>
        {sel && hover != null && (
          <motion.div key="tip" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
            className="absolute top-0 z-10 w-[196px] pointer-events-none bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-[0_12px_28px_rgba(15,23,42,0.14)] px-3 py-2.5 text-xs flex flex-col gap-1.5 text-slate-700 dark:text-slate-200"
            style={{ left: Math.max(0, Math.min(w - 196, pl + hover * zona + zona / 2 + (pl + hover * zona + zona / 2 + 210 > w ? -210 : 14))) }}>
            <p className="font-bold text-slate-900 dark:text-white first-letter:uppercase">{semanal ? `Semana del ${fechaCorta(sel.fecha)}` : fechaLarga(sel.fecha)}</p>
            {([['p', 'Puntuales', sel.p], ['t', 'Tarde', sel.t], ['f', 'Faltas', sel.f]] as const).map(([k, l, v]) => (
              <p key={k} className="flex justify-between"><span><b style={{ color: C[k] }}>●</b> {l}</span><b className="tabular-nums">{v}</b></p>
            ))}
            <p className="border-t border-slate-100 dark:border-slate-800 pt-1.5 text-slate-500 dark:text-slate-400">Puntualidad {sel.pct ?? '—'} %{semanal ? '' : ' · clic para ver el día'}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function BarraHorizontal({ pct, color, i, fondo = true, opacidad = 1 }: { pct: number; color: string; i: number; fondo?: boolean; opacidad?: number }) {
  return (
    <div className={`h-full rounded-[7px] overflow-hidden ${fondo ? 'bg-slate-100 dark:bg-slate-800' : ''}`}>
      <motion.div className="h-full rounded-[7px]" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color, opacity: opacidad, originX: 0 }}
        initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.45, ease: EASE, delay: i * 0.04 }} />
    </div>
  )
}

function PorDiaSemana({ semana }: { semana: Analitica['semana'] }) {
  const conDatos = semana.filter(s => s.pct != null)
  if (!conDatos.length) return <Vacio titulo="Sin llegadas" texto="No hay ingresos en este rango." />
  const peor = conDatos.reduce((a, b) => ((b.pct ?? 0) > (a.pct ?? 0) ? b : a))
  const mejor = conDatos.reduce((a, b) => ((b.pct ?? 0) < (a.pct ?? 0) ? b : a))
  const tope = Math.max(10, ...conDatos.map(s => s.pct ?? 0))
  return (
    <>
      <div className="flex flex-col gap-2.5">
        {conDatos.map((s, i) => (
          <div key={s.dia} className="grid grid-cols-[34px_1fr_44px] items-center gap-2.5">
            <span className={`text-[13px] font-semibold ${s === peor ? 'text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>{SEMANA[s.dia]}</span>
            <div className="h-[22px]" title={`${s.t} de ${s.p + s.t} llegaron tarde`}><BarraHorizontal pct={((s.pct ?? 0) / tope) * 100} color={C.t} i={i} opacidad={s === peor ? 1 : 0.45} /></div>
            <span className={`text-[13px] font-bold tabular-nums text-right ${s === peor ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-300'}`}>{s.pct} %</span>
          </div>
        ))}
      </div>
      {conDatos.length > 1 && peor.pct! > 0 && (
        <Nota>Los <b>{SEMANA_LARGO[peor.dia]}</b> llega tarde {peor.pct! >= 45 && peor.pct! <= 55 ? '1 de cada 2' : `el ${peor.pct} %`}. {mejor !== peor ? <>El mejor día es el <b>{SEMANA_UNO[mejor.dia]}</b> ({mejor.pct} %).</> : null}</Nota>
      )}
    </>
  )
}

function HoraLlegada({ minutos, limite }: { minutos: number[]; limite: number }) {
  const [ref, w] = useAncho<HTMLDivElement>()
  if (!minutos.length) return <Vacio titulo="Sin llegadas" texto="No hay ingresos de este tipo en el rango." />
  const { inicio, bins } = histogramaLlegadas(minutos, limite)
  const h = 190, pb = 30, pt = 22, px = 4
  const mx = Math.max(1, ...bins.map(b => b.n))
  const zona = (w - px * 2) / bins.length
  const xDe = (m: number) => px + ((m - inicio) / 5) * zona
  const marcas = [0, 30, 60, 90, 120, 150].map(o => Math.ceil(inicio / 30) * 30 + o).filter(m => m >= inicio && m <= inicio + bins.length * 5)
  const lx = xDe(limite + 1)
  return (
    <div ref={ref} className="w-full" style={{ height: h }}>
      {w > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Hora de llegada, límite ${horaTexto(limite)}`}>
          {bins.map((b, i) => {
            const hh = (b.n / mx) * (h - pb - pt)
            return <motion.rect key={b.desde} x={px + i * zona + 1.5} y={h - pb - hh} width={Math.max(1, zona - 3)} height={hh} rx={3} fill={b.tarde ? C.t : C.p} opacity={0.9}
              style={{ transformBox: 'fill-box', originY: 1 }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }}
              transition={{ duration: 0.45, ease: EASE, delay: i * 0.015 }}><title>{i === 0 ? `Hasta ${horaTexto(b.desde + 4)}: ${b.n}` : i === bins.length - 1 ? `${horaTexto(b.desde)} o más tarde: ${b.n}` : `${horaTexto(b.desde)}–${horaTexto(b.desde + 4)}: ${b.n}`}</title></motion.rect>
          })}
          {marcas.map(m => <text key={m} x={xDe(m)} y={h - 10} fontSize={11} textAnchor="middle" className="fill-slate-400">{horaTexto(m)}</text>)}
          <line x1={px} x2={w - px} y1={h - pb} y2={h - pb} className="stroke-slate-200 dark:stroke-slate-700" />
          <line x1={lx} x2={lx} y1={14} y2={h - pb} className="stroke-slate-900 dark:stroke-white" strokeDasharray="3 3" />
          <text x={lx + (lx > w - 90 ? -5 : 5)} y={11} fontSize={11} fontWeight={700} textAnchor={lx > w - 90 ? 'end' : 'start'} className="fill-slate-900 dark:fill-white">Límite {horaTexto(limite)}</text>
        </svg>
      )}
    </div>
  )
}

function LlegadaPorDia({ dias, campo, limite }: { dias: Dia[]; campo: 'medOficina' | 'medObra'; limite: number }) {
  const [ref, w] = useAncho<HTMLDivElement>()
  const quieto = useReducedMotion()
  const puntos = dias.filter(d => d[campo] != null).map(d => ({ fecha: d.fecha, m: d[campo] as number }))
  if (puntos.length < 2) return <Vacio titulo="Pocos días" texto="Hacen falta al menos 2 días con llegadas para ver la tendencia." />
  const h = 190, pl = 38, pb = 26, pt = 12
  const lo = Math.min(limite - 20, ...puntos.map(p => p.m)) - 5, hi = Math.max(limite + 20, ...puntos.map(p => p.m)) + 5
  const yDe = (m: number) => pt + (1 - (m - lo) / (hi - lo)) * (h - pt - pb)
  const xDe = (i: number) => pl + (i * (w - pl - 8)) / (puntos.length - 1)
  const d = puntos.map((p, i) => `${i ? 'L' : 'M'}${xDe(i).toFixed(1)} ${yDe(p.m).toFixed(1)}`).join(' ')
  const ticks = [limite - 30, limite - 15, limite, limite + 15, limite + 30].filter(t => t > lo && t < hi)
  const cadaN = Math.max(1, Math.ceil(puntos.length / Math.max(1, Math.floor((w - pl) / 40))))
  return (
    <div ref={ref} className="w-full" style={{ height: h }}>
      {w > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Llegada mediana por día">
          <rect x={pl} y={pt} width={w - pl - 8} height={Math.max(0, yDe(limite) - pt)} className="fill-red-500/[0.06]" />
          {ticks.map(t => <g key={t}><line x1={pl} x2={w - 8} y1={yDe(t)} y2={yDe(t)} className={t === limite ? 'stroke-slate-900 dark:stroke-white' : 'stroke-slate-100 dark:stroke-slate-800'} strokeDasharray="3 4" /><text x={pl - 6} y={yDe(t) + 4} fontSize={11} textAnchor="end" className={t === limite ? 'fill-slate-900 dark:fill-white font-bold' : 'fill-slate-400'}>{horaTexto(t)}</text></g>)}
          <motion.path d={d} fill="none" stroke="#6366F1" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round"
            initial={{ pathLength: quieto ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, ease: EASE }} />
          {puntos.map((p, i) => (
            <motion.circle key={p.fecha} cx={xDe(i)} cy={yDe(p.m)} r={3.5} fill={p.m > limite ? C.t : C.p} className="stroke-white dark:stroke-slate-900" strokeWidth={1.5}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 + (i / puntos.length) * 0.55 }}>
              <title>{`${fechaLarga(p.fecha)}: ${horaTexto(p.m)}`}</title>
            </motion.circle>
          ))}
          {puntos.map((p, i) => (i % cadaN === 0 || i === puntos.length - 1) && <text key={p.fecha} x={xDe(i)} y={h - 8} fontSize={11} textAnchor="middle" className="fill-slate-400">{new Date(`${p.fecha}T12:00:00`).getDate()}</text>)}
        </svg>
      )}
    </div>
  )
}

function colorPuntualidad(p: number) {
  if (p >= 85) return { bg: '#059669', fg: '#fff' }
  if (p >= 70) return { bg: '#34D399', fg: '#064E3B' }
  if (p >= 55) return { bg: '#FBBF24', fg: '#78350F' }
  if (p >= 40) return { bg: '#FB923C', fg: '#7C2D12' }
  return { bg: '#EF4444', fg: '#fff' }
}

function Calendario({ dias, desde, hasta, hoy, onDia }: { dias: Dia[]; desde: string; hasta: string; hoy: string; onDia: (f: string) => void }) {
  const porFecha = new Map(dias.map(d => [d.fecha, d]))
  const conDomingo = dias.some(d => diaSemana(d.fecha) === 7)
  const cols = conDomingo ? 7 : 6
  const semanas: string[][] = []
  for (let lunes = sumarDias(desde, 1 - diaSemana(desde)); lunes <= hasta; lunes = sumarDias(lunes, 7)) {
    semanas.push(Array.from({ length: cols }, (_, i) => sumarDias(lunes, i)))
  }
  let n = 0
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {SEMANA.slice(1, cols + 1).map(s => <span key={s} className="text-[11px] font-semibold text-slate-400 text-center">{s.slice(0, 1)}</span>)}
        {semanas.flat().map(f => {
          const d = porFecha.get(f)
          const fuera = f < desde || f > hasta || f > hoy
          const dia = new Date(`${f}T12:00:00`).getDate()
          if (fuera) return <span key={f} className="h-9" />
          if (!d || d.pct == null) {
            return <span key={f} title={`${fechaLarga(f)}: sin marcas`} className="h-9 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 text-[11px] text-slate-400 flex items-center justify-center">{dia}</span>
          }
          const c = colorPuntualidad(d.pct)
          const i = n++
          return (
            <motion.button key={f} onClick={() => onDia(f)} title={`${fechaLarga(f)}: ${d.pct} % puntual (${d.p} a tiempo, ${d.t} tarde, ${d.f} faltas)`}
              aria-label={`${fechaLarga(f)}: ${d.pct} % puntual`}
              initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3, ease: EASE, delay: Math.min(0.4, i * 0.015) }}
              className="h-9 rounded-lg text-[11px] font-bold tabular-nums flex flex-col items-center justify-center leading-none hover:ring-2 hover:ring-slate-900/20 dark:hover:ring-white/30 transition-shadow"
              style={{ background: c.bg, color: c.fg }}>
              <span className="opacity-80 font-semibold">{dia}</span><span className="mt-0.5">{d.pct}%</span>
            </motion.button>
          )
        })}
      </div>
      <div className="flex items-center justify-end gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        Menos puntual {[30, 45, 60, 75, 90].map(p => <span key={p} className="w-3.5 h-3.5 rounded" style={{ background: colorPuntualidad(p).bg }} />)} Más puntual
      </div>
    </div>
  )
}

function PorArea({ areas }: { areas: Analitica['areas'] }) {
  const [todas, setTodas] = useState(false)
  const lista = todas ? areas : areas.slice(0, 8)
  if (!areas.length) return <Vacio titulo="Sin áreas" texto="No hay ingresos en este rango." />
  return (
    <>
      <div className="flex flex-col gap-3">
        {lista.map((a, i) => (
          <div key={a.area} className="flex flex-col gap-1.5">
            <div className="flex justify-between gap-2 text-[13px]">
              <span className="font-semibold text-slate-900 dark:text-white truncate">{nombrePropio(a.area)} <span className="font-medium text-slate-500 dark:text-slate-400">· {a.personas}</span></span>
              <span className={`font-bold tabular-nums ${(a.pct ?? 0) < 50 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>{a.pct} %</span>
            </div>
            <div className="h-2 rounded-full overflow-hidden bg-red-500/20 dark:bg-red-500/25" title={`${a.p} a tiempo, ${a.t} tarde`}><BarraHorizontal pct={a.pct ?? 0} color={C.p} i={i} fondo={false} /></div>
          </div>
        ))}
      </div>
      {areas.length > 8 && <button onClick={() => setTodas(v => !v)} className={`${BTN} self-start`}>{todas ? 'Ver menos' : `Ver las ${areas.length} áreas`}</button>}
    </>
  )
}

function ComoMarcaron({ origenes }: { origenes: Record<Origen, number> }) {
  const lista = (Object.keys(ORIGEN_UI) as Origen[]).map(k => ({ k, n: origenes[k] })).filter(x => x.n > 0).sort((a, b) => b.n - a.n)
  const total = lista.reduce((s, x) => s + x.n, 0)
  if (!total) return <Vacio titulo="Sin ingresos" texto="No hay marcas en este rango." />
  return (
    <>
      <div className="flex h-2.5 gap-0.5 rounded-full overflow-hidden">
        {lista.map((x, i) => (
          <motion.span key={x.k} style={{ width: `${(x.n * 100) / total}%`, background: ORIGEN_UI[x.k].color, originX: 0 }}
            initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.4, ease: EASE, delay: i * 0.06 }} />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        {lista.map(x => {
          const { label, color, Icon } = ORIGEN_UI[x.k]
          return (
            <div key={x.k} className="flex items-center gap-2.5 text-[13px]">
              <span className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style={{ background: `${color}1F`, color }}><Icon size={15} /></span>
              <span className="flex-1 font-semibold text-slate-900 dark:text-white">{label}</span>
              <span className="font-bold tabular-nums text-slate-900 dark:text-white">{num(x.n)}</span>
              <span className="w-10 text-right tabular-nums text-slate-500 dark:text-slate-400">{Math.round((x.n * 100) / total)} %</span>
            </div>
          )
        })}
      </div>
    </>
  )
}

function Jornadas({ minutos }: { minutos: number[] }) {
  const [ref, w] = useAncho<HTMLDivElement>()
  if (!minutos.length) return <Vacio titulo="Sin salidas" texto="Nadie marcó salida en este rango." />
  const tramos = tramosJornada(minutos)
  const total = minutos.length
  const mx = Math.max(1, ...tramos.map(t => t.n))
  const h = 170, pb = 24, pt = 20
  const zona = w / tramos.length, bw = Math.min(46, zona * 0.62)
  return (
    <div ref={ref} className="w-full" style={{ height: h }}>
      {w > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Duración de la jornada">
          <line x1={0} x2={w} y1={h - pb} y2={h - pb} className="stroke-slate-200 dark:stroke-slate-700" />
          {tramos.map((t, i) => {
            const hh = (t.n / mx) * (h - pb - pt), x = i * zona + (zona - bw) / 2
            const color = i <= 1 ? '#F59E0B' : i >= 4 ? '#8B5CF6' : '#6366F1'
            return (
              <g key={t.label}>
                <motion.rect x={x} y={h - pb - hh} width={bw} height={hh} rx={5} fill={color} style={{ transformBox: 'fill-box', originY: 1 }}
                  initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.45, ease: EASE, delay: i * 0.05 }} />
                <motion.text x={x + bw / 2} y={h - pb - hh - 6} fontSize={11} fontWeight={700} textAnchor="middle" className="fill-slate-700 dark:fill-slate-200"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 + i * 0.05 }}>{Math.round((t.n * 100) / total)} %</motion.text>
                <text x={x + bw / 2} y={h - 7} fontSize={11} textAnchor="middle" className="fill-slate-500 dark:fill-slate-400">{t.label}</text>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}

// ─── Tabla por persona ───────────────────────────────────────────────────────

type Orden = 'nombre' | 'pct' | 't' | 'llegada' | 'f' | 'jornada' | 'sinSalida'
type FiltroP = 'todos' | 'tarde5' | 'faltas' | 'salida'
const olvidaSalida = (p: Persona) => p.sinSalida >= 3 && p.sinSalida * 2 >= p.presencias
const AV_COLORES = [['#DBEAFE', '#1D4ED8'], ['#FCE7F3', '#BE185D'], ['#DCFCE7', '#15803D'], ['#FEF3C7', '#B45309'], ['#EDE9FE', '#6D28D9'], ['#E0F2FE', '#0369A1'], ['#FFE4E6', '#BE123C']]

function Iniciales({ nombre, dni }: { nombre: string; dni: string }) {
  const [bg, fg] = AV_COLORES[Number(dni.replace(/\D/g, '').slice(-3) || 0) % AV_COLORES.length]
  return <span className="w-[34px] h-[34px] rounded-full shrink-0 flex items-center justify-center text-[12px] font-bold" style={{ background: bg, color: fg }}>{getInitials(nombre)}</span>
}

function Tira({ persona, fechas }: { persona: Persona; fechas: string[] }) {
  const color: Record<Estado, string> = { P: C.p, T: C.t, F: C.f }
  const texto: Record<Estado, string> = { P: 'a tiempo', T: 'tarde', F: 'falta' }
  return (
    <div className="flex gap-[2px] w-full max-w-[240px]" aria-label={`Últimos ${fechas.length} días`}>
      {fechas.map(f => {
        const e = persona.porFecha[f]
        return <span key={f} title={`${fechaLarga(f)}: ${e ? texto[e] : 'sin registro'}`} className={`h-3.5 flex-1 min-w-[4px] max-w-[9px] rounded-[3px] ${e ? '' : 'bg-slate-200 dark:bg-slate-700'}`} style={e ? { background: color[e] } : undefined} />
      })}
    </div>
  )
}

function TablaPersonas({ personas, fechas }: { personas: Persona[]; fechas: string[] }) {
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState<FiltroP>('todos')
  const [orden, setOrden] = useState<{ k: Orden; asc: boolean }>({ k: 't', asc: false })
  const [todas, setTodas] = useState(false)
  const conteo = {
    todos: personas.length, tarde5: personas.filter(p => p.t >= 5).length,
    faltas: personas.filter(p => p.f > 0).length, salida: personas.filter(olvidaSalida).length,
  }
  const lista = useMemo(() => {
    const qq = q.trim().toLowerCase()
    const val = (p: Persona): number | string => orden.k === 'nombre' ? p.nombre : (p[orden.k] ?? -1)
    return personas
      .filter(p => !qq || p.nombre.toLowerCase().includes(qq) || p.dni.includes(qq))
      .filter(p => filtro === 'todos' || (filtro === 'tarde5' ? p.t >= 5 : filtro === 'faltas' ? p.f > 0 : olvidaSalida(p)))
      .sort((a, b) => {
        const x = val(a), y = val(b)
        const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number)
        return (orden.asc ? c : -c) || a.nombre.localeCompare(b.nombre)
      })
  }, [personas, q, filtro, orden])
  const visibles = todas ? lista : lista.slice(0, 8)
  const cab = (k: Orden, label: string, cls = '') => {
    const on = orden.k === k
    return (
      <th aria-sort={on ? (orden.asc ? 'ascending' : 'descending') : 'none'} className={`px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-[0.06em] whitespace-nowrap bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 ${cls}`}>
        <button onClick={() => setOrden(o => ({ k, asc: o.k === k ? !o.asc : k === 'nombre' }))} className={`inline-flex items-center gap-1 uppercase ${on ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}>
          {label}{on && (orden.asc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
        </button>
      </th>
    )
  }
  const chip = (id: FiltroP, label: string) => (
    <button key={id} onClick={() => setFiltro(id)} aria-pressed={filtro === id}
      className={`h-7 px-2.5 rounded-full border text-xs font-semibold whitespace-nowrap transition-colors ${filtro === id ? 'bg-slate-900 border-slate-900 text-white dark:bg-white dark:border-white dark:text-slate-900' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
      {label} <span className="tabular-nums opacity-70">{conteo[id]}</span>
    </button>
  )
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease: EASE }} className={`${CARD} overflow-hidden`}>
      <div className="p-4 sm:p-5 flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800">
        <div><h2 className="text-[15px] font-bold text-slate-900 dark:text-white">Por persona</h2><p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Toca una columna para ordenar · la tira muestra sus últimos {fechas.length} días con marcas</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1 order-2 sm:order-none max-w-full">{chip('todos', 'Todos')}{chip('tarde5', '5+ tardanzas')}{chip('faltas', 'Con faltas')}{chip('salida', 'Olvida la salida')}</div>
          <label className="sm:ml-auto w-full sm:w-64 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center gap-2 px-3 text-sm">
            <Search size={16} className="text-slate-400 shrink-0" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre o DNI" aria-label="Buscar persona" className="bg-transparent outline-none flex-1 min-w-0 text-slate-900 dark:text-white placeholder:text-slate-400" />
          </label>
        </div>
      </div>

      {!lista.length ? <div className="p-5"><Vacio titulo="Nadie coincide" texto="Prueba con otro nombre o quita el filtro." /></div> : (
        <>
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead><tr className="text-left">
                {cab('nombre', 'Persona')}
                <th className="px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800">Últimos días</th>
                {cab('pct', 'Puntualidad')}{cab('t', 'Tardanzas')}{cab('llegada', 'Llegada mediana')}{cab('f', 'Faltas')}{cab('jornada', 'Jornada prom.')}{cab('sinSalida', 'Sin salida')}
              </tr></thead>
              <tbody>
                {visibles.map(p => (
                  <tr key={p.dni} className="border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-3.5 py-2.5 max-w-[300px]"><div className="flex items-center gap-2.5 min-w-0"><Iniciales nombre={p.nombre} dni={p.dni} /><div className="min-w-0"><p className="text-sm font-semibold text-slate-900 dark:text-white truncate" title={nombrePropio(p.nombre)}>{nombrePropio(p.nombre)}</p><p className="text-xs text-slate-500 dark:text-slate-400 truncate">{nombrePropio(p.area)} · {p.dni}</p></div></div></td>
                    <td className="px-3.5 py-2.5 min-w-[150px]"><Tira persona={p} fechas={fechas} /></td>
                    <td className="px-3.5 py-2.5"><div className="flex items-center gap-2"><div className="w-16 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${p.pct ?? 0}%` }} /></div><span className={`font-bold tabular-nums ${p.pct != null && p.pct < 50 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>{p.pct == null ? '—' : `${p.pct} %`}</span></div></td>
                    <td className="px-3.5 py-2.5 font-bold tabular-nums">{p.t ? <span className="text-red-700 dark:text-red-400">{p.t}</span> : <span className="text-slate-400 font-medium">0</span>}</td>
                    <td className="px-3.5 py-2.5 font-bold tabular-nums text-slate-900 dark:text-white">{p.llegada == null ? '—' : horaTexto(p.llegada)}</td>
                    <td className="px-3.5 py-2.5 font-bold tabular-nums">{p.f ? <span className="text-orange-700 dark:text-orange-400">{p.f}</span> : <span className="text-slate-400 font-medium">0</span>}</td>
                    <td className="px-3.5 py-2.5 font-bold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">{jornadaCorta(p.jornada)}</td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">{olvidaSalida(p) ? <span className="inline-flex h-6 items-center px-2 rounded-full text-xs font-semibold text-amber-800 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/15">{p.sinSalida} de {p.presencias}</span> : <span className="text-slate-500 tabular-nums">{p.sinSalida}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lg:hidden">
            {visibles.map(p => (
              <div key={p.dni} className="px-4 py-3 border-b border-slate-100 dark:border-slate-800/70 flex flex-col gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Iniciales nombre={p.nombre} dni={p.dni} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{nombrePropio(p.nombre)}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{nombrePropio(p.area)}{p.t ? <> · <span className="text-red-700 dark:text-red-400">{p.t} tarde</span></> : null}{p.f ? <> · <span className="text-orange-700 dark:text-orange-400">{p.f} falta{p.f > 1 ? 's' : ''}</span></> : null}</p>
                  </div>
                  <div className="text-right shrink-0"><p className={`text-sm font-bold tabular-nums ${p.pct != null && p.pct < 50 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>{p.pct == null ? '—' : `${p.pct} %`}</p><p className="text-[11px] text-slate-500 dark:text-slate-400">puntual</p></div>
                </div>
                <Tira persona={p} fechas={fechas} />
              </div>
            ))}
          </div>
          <div className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-[13px] text-slate-500 dark:text-slate-400">
            <span>{visibles.length} de {lista.length} personas</span>
            {lista.length > 8 && <button onClick={() => setTodas(v => !v)} className={BTN}>{todas ? 'Ver menos' : `Ver las ${lista.length}`}</button>}
          </div>
        </>
      )}
    </motion.section>
  )
}

// ─── Página ──────────────────────────────────────────────────────────────────

function Esqueleto() {
  return (
    <div className="flex flex-col gap-4 animate-pulse" aria-label="Cargando analítica">
      <div className="grid grid-cols-2 @min-[700px]:grid-cols-3 @min-[1100px]:grid-cols-5 gap-3">{Array.from({ length: 5 }, (_, i) => <div key={i} className={`${CARD} h-[108px] ${i === 0 ? 'col-span-2 @min-[700px]:col-span-1' : ''}`} />)}</div>
      <div className="grid gap-3 @min-[1000px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"><div className={`${CARD} h-[330px]`} /><div className={`${CARD} h-[330px]`} /></div>
    </div>
  )
}

function MetricasPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const hoy = getLimaDateKey()
  const valida = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
  const inicial = rangoPreset('30', hoy)
  const [rango, setRango] = useState(() => {
    const desde = valida(searchParams.get('from')) ?? inicial.desde
    const hasta = valida(searchParams.get('to')) ?? inicial.hasta
    return desde <= hasta ? { desde, hasta } : inicial
  })
  const { desde, hasta } = rango
  const [datos, setDatos] = useState<{ actual: AsistenciaRecord[]; anterior: AsistenciaRecord[] } | null>(null)
  const [cargando, setCargando] = useState(true)
  const [area, setArea] = useState('TODAS')
  const [tipo, setTipo] = useState<'oficina' | 'obra'>('oficina')
  const [ocultas, setOcultas] = useState<Set<string>>(new Set())
  const [isDark, setIsDark] = useState(false)
  const [menu, setMenu] = useState<null | 'exportar' | 'elegir'>(null)
  const [borrador, setBorrador] = useState(rango)
  const [exportando, setExportando] = useState(false)
  const pedido = useRef(0)
  const recarga = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refs = {
    dia: useRef<HTMLDivElement>(null), semana: useRef<HTMLDivElement>(null), llegada: useRef<HTMLDivElement>(null),
    tendencia: useRef<HTMLDivElement>(null), calendario: useRef<HTMLDivElement>(null), areas: useRef<HTMLDivElement>(null),
    origen: useRef<HTMLDivElement>(null), jornada: useRef<HTMLDivElement>(null),
  }

  useEffect(() => {
    const dark = localStorage.getItem('ruag_theme') === 'dark'
    setIsDark(dark)
    document.documentElement.classList.toggle('dark', dark)
  }, [])
  const toggleTheme = () => setIsDark(p => { const n = !p; document.documentElement.classList.toggle('dark', n); localStorage.setItem('ruag_theme', n ? 'dark' : 'light'); return n })

  const cargar = useCallback(async (soloActual = false) => {
    const id = ++pedido.current
    setCargando(true)
    try {
      const ant = periodoAnterior(desde, hasta)
      const [actual, anterior] = await Promise.all([
        loadAttendanceRangeDataset(desde, hasta),
        soloActual ? Promise.resolve(null) : loadAttendanceRangeDataset(ant.desde, ant.hasta).catch(() => []),
      ])
      if (id !== pedido.current) return // llegó una respuesta vieja
      setDatos(prev => ({ actual, anterior: anterior ?? prev?.anterior ?? [] }))
    } catch (error) {
      if (id === pedido.current) toast.error(error instanceof Error ? error.message : 'No se pudo cargar la analítica')
    } finally {
      if (id === pedido.current) setCargando(false)
    }
  }, [desde, hasta])

  useEffect(() => {
    void cargar()
    window.history.replaceState(null, '', `/metricas?from=${desde}&to=${hasta}`)
  }, [cargar, desde, hasta])

  useEffect(() => {
    const cola = () => {
      if (recarga.current) clearTimeout(recarga.current)
      recarga.current = setTimeout(() => void cargar(true), 650)
    }
    const canal = supabase
      .channel(`metricas-live-${desde}-${hasta}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'registro_asistencias' }, cola)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vacaciones_solicitudes' }, cola)
      .subscribe()
    return () => { if (recarga.current) clearTimeout(recarga.current); supabase.removeChannel(canal) }
  }, [cargar, desde, hasta])

  const areas = useMemo(() => Array.from(new Set((datos?.actual ?? []).map(r => r.area || 'SIN AREA'))).sort(), [datos])
  useEffect(() => { if (area !== 'TODAS' && datos && !areas.includes(area)) setArea('TODAS') }, [areas, area, datos])

  const tzDe = useCallback((pais?: string | null) => timezoneOf(pais), [])
  const enArea = useCallback((rs: AsistenciaRecord[]) => (area === 'TODAS' ? rs : rs.filter(r => (r.area || 'SIN AREA') === area)), [area])
  const a = useMemo(() => (datos ? calcularAnalitica(enArea(datos.actual), { hoy, tzDe }) : null), [datos, enArea, hoy, tzDe])
  const prev = useMemo(() => (datos ? calcularAnalitica(enArea(datos.anterior), { hoy, tzDe }) : null), [datos, enArea, hoy, tzDe])
  const conPrev = !!prev && prev.puntuales + prev.tardanzas > 0
  const ant = periodoAnterior(desde, hasta)
  const vsTexto = `Comparado con ${rangoTexto(ant.desde, ant.hasta)}`

  const semanal = diasEntre(desde, hasta) > 45
  const diasBarras = useMemo(() => (a ? (semanal ? agruparPorSemana(a.dias) : a.dias) : []), [a, semanal])
  const fechasTira = useMemo(() => (a ? a.dias.slice(-22).map(d => d.fecha) : []), [a])
  const presetActivo = PRESETS.find(p => { const r = rangoPreset(p.id, hoy); return r.desde === desde && r.hasta === hasta })?.id
  const sinDatos = !!a && a.puntuales + a.tardanzas + a.faltas === 0
  const limite = LIMITE[tipo]!
  const llegadas = a?.llegadas[tipo] ?? []
  const medLlegada = mediana(llegadas)
  const tendencia = useMemo(() => {
    const xs = (a?.dias ?? []).map(d => (tipo === 'oficina' ? d.medOficina : d.medObra)).filter((x): x is number => x != null)
    if (xs.length < 6) return null
    const mitad = Math.floor(xs.length / 2)
    return { antes: mediana(xs.slice(0, mitad))!, despues: mediana(xs.slice(-mitad))! }
  }, [a, tipo])
  const irADia = (fecha: string) => router.push(`/?fecha=${fecha}`)
  const elegirPreset = (p: Preset) => setRango(rangoPreset(p, hoy))

  const exportar = async () => {
    setMenu(null)
    const objetivos = [
      [refs.dia, 'Asistencia por día'], [refs.semana, 'Día de la semana'], [refs.llegada, 'Hora de llegada'], [refs.tendencia, 'Llegada mediana por día'],
      [refs.calendario, 'Mes de un vistazo'], [refs.areas, 'Puntualidad por área'], [refs.origen, 'Cómo marcaron'], [refs.jornada, 'Duración de la jornada'],
    ] as const
    setExportando(true)
    try {
      const libro = new ExcelJS.Workbook()
      const hoja = libro.addWorksheet('Graficas')
      hoja.views = [{ showGridLines: false }]
      hoja.getCell('A1').value = 'Analítica RUAG'
      hoja.getCell('A1').font = { bold: true, size: 18 }
      hoja.getCell('A2').value = `Rango: ${desde} al ${hasta}`
      hoja.getCell('A3').value = `Área: ${area === 'TODAS' ? 'Todas' : area}`
      hoja.getCell('A4').value = `Puntualidad: ${a?.puntualidad ?? '—'} % · Tardanzas: ${a?.tardanzas ?? 0} · Faltas: ${a?.faltas ?? 0}`
      let fila = 6
      const fondo = isDark ? '#0f172a' : '#ffffff'
      for (const [ref, titulo] of objetivos) {
        const nodo = ref.current
        if (!nodo) continue
        const png = await toPng(nodo, { cacheBust: true, pixelRatio: 2, backgroundColor: fondo })
        const ancho = Math.min(900, nodo.offsetWidth), alto = Math.round((nodo.offsetHeight * ancho) / nodo.offsetWidth)
        hoja.getCell(`A${fila}`).value = titulo
        hoja.getCell(`A${fila}`).font = { bold: true, size: 13 }
        hoja.addImage(libro.addImage({ base64: png, extension: 'png' }), { tl: { col: 0, row: fila }, ext: { width: ancho, height: alto } })
        fila += Math.ceil(alto / 20) + 3
      }
      const buffer = await libro.xlsx.writeBuffer()
      const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = `RUAG_GRAFICAS_${desde}_AL_${hasta}.xlsx`
      enlace.click()
      URL.revokeObjectURL(url)
      toast.success('Excel con gráficas generado')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar las gráficas')
    } finally {
      setExportando(false)
    }
  }

  const leyenda = a && (
    <div className="flex gap-1.5 flex-wrap">
      {([['p', 'Puntuales', a.puntuales], ['t', 'Tarde', a.tardanzas], ['f', 'Faltas', a.faltas]] as const).map(([k, l, n]) => (
        <button key={k} onClick={() => setOcultas(s => { const x = new Set(s); if (x.has(k)) x.delete(k); else x.add(k); return x })} aria-pressed={!ocultas.has(k)}
          className={`h-7 px-2.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap transition-opacity ${ocultas.has(k) ? 'opacity-45 line-through' : ''}`}>
          <span className="w-2 h-2 rounded-[3px]" style={{ background: C[k] }} />{l} <b className="text-slate-900 dark:text-white tabular-nums">{num(n)}</b>
        </button>
      ))}
    </div>
  )
  const segTipo = <Segmento label="Tipo de llegada" value={tipo} onChange={setTipo} opciones={[{ id: 'oficina', label: 'Oficina' }, { id: 'obra', label: 'Obra' }]} />

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 transition-colors duration-300">
        <Toaster position="top-center" richColors />
        <style jsx global>{`
          @media print { .analytics-no-print { display: none !important; } body { background: white !important; } }
          .no-scrollbar::-webkit-scrollbar { display: none; } .no-scrollbar { scrollbar-width: none; }
        `}</style>

        <header className="sticky top-0 z-40 bg-slate-50/85 dark:bg-slate-950/85 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/70">
          <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-7 py-3 sm:py-4 flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="min-w-0 pl-12 lg:pl-0 flex-1">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                Analítica {cargando && datos && <Loader2 size={16} className="animate-spin text-slate-400" aria-label="Actualizando" />}
              </h1>
              <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 truncate">
                {rangoTexto(desde, hasta)}{a ? ` · ${a.dias.length} ${a.dias.length === 1 ? 'día' : 'días'} con marcas · ${a.personas.length} personas` : ''} · <span className="text-emerald-700 dark:text-emerald-400 font-semibold">● en vivo</span>
              </p>
            </div>
            <div className="analytics-no-print order-last xl:order-none w-full xl:w-auto flex flex-col sm:flex-row sm:items-center gap-2 min-w-0 shrink-0">
              <div className="overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 min-w-0">
                <div role="radiogroup" aria-label="Rango de fechas" className="inline-flex bg-slate-100 dark:bg-slate-800 rounded-xl p-[3px] gap-0.5 shrink-0">
                  {PRESETS.map(p => (
                    <button key={p.id} role="radio" aria-checked={presetActivo === p.id} onClick={() => elegirPreset(p.id)}
                      className={`h-[34px] px-3 rounded-[9px] text-[13px] font-semibold whitespace-nowrap transition-colors ${presetActivo === p.id ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-[0_1px_3px_rgba(15,23,42,0.1)]' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}>{p.label}</button>
                  ))}
                  <button role="radio" aria-checked={!presetActivo} onClick={() => { setBorrador(rango); setMenu(m => (m === 'elegir' ? null : 'elegir')) }}
                    className={`h-[34px] px-3 rounded-[9px] text-[13px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${!presetActivo ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-[0_1px_3px_rgba(15,23,42,0.1)]' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}>
                    <CalendarRange size={14} />{presetActivo ? 'Elegir' : rangoTexto(desde, hasta)}
                  </button>
                </div>
              </div>
                <label className={`${BTN} relative justify-between sm:justify-start`}>
                  <Filter size={15} className="text-slate-500" />
                  <select value={area} onChange={e => setArea(e.target.value)} aria-label="Área" className="appearance-none bg-transparent outline-none pr-5 cursor-pointer flex-1 sm:flex-none sm:max-w-[170px] truncate text-slate-800 dark:text-slate-100">
                    <option value="TODAS">Todas las áreas</option>
                    {areas.map(x => <option key={x} value={x}>{nombrePropio(x)}</option>)}
                  </select>
                  <ChevronDown size={14} className="absolute right-3 pointer-events-none text-slate-400" />
                </label>
            </div>
            <div className="analytics-no-print flex items-center gap-2 relative">
              <button onClick={toggleTheme} aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} className={ICON_BTN}>{isDark ? <Sun size={18} /> : <Moon size={18} />}</button>
              <button onClick={() => setMenu(m => (m === 'exportar' ? null : 'exportar'))} disabled={exportando} aria-expanded={menu === 'exportar'} aria-label="Exportar"
                className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60 transition-colors">
                {exportando ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}<span className="hidden sm:inline">Exportar</span><ChevronDown size={14} />
              </button>
              <AnimatePresence>
                {menu === 'exportar' && (
                  <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}
                    className={`${CARD} absolute right-0 top-12 z-50 w-56 p-1.5 shadow-[0_12px_28px_rgba(15,23,42,0.16)]`}>
                    <button onClick={exportar} className="w-full h-10 px-3 rounded-lg text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2.5"><FileSpreadsheet size={16} className="text-emerald-600" />Excel con gráficas</button>
                    <button onClick={() => { setMenu(null); setTimeout(() => window.print(), 50) }} className="w-full h-10 px-3 rounded-lg text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2.5"><Printer size={16} className="text-slate-500" />Imprimir</button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {menu && <div className="fixed inset-0 z-30" onClick={() => setMenu(null)} aria-hidden="true" />}
        <AnimatePresence>
          {menu === 'elegir' && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}
              className={`${CARD} fixed z-50 top-28 xl:top-[72px] left-4 right-4 sm:left-auto sm:right-6 sm:w-[340px] p-4 flex flex-col gap-3 shadow-[0_12px_28px_rgba(15,23,42,0.16)]`}>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Elegir fechas</p>
              <div className="grid grid-cols-2 gap-2">
                {(['desde', 'hasta'] as const).map(k => (
                  <label key={k} className="flex flex-col gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">{k === 'desde' ? 'Desde' : 'Hasta'}
                    <input type="date" value={borrador[k]} max={hoy} onChange={e => setBorrador(b => ({ ...b, [k]: e.target.value }))}
                      className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm text-slate-900 dark:text-white" />
                  </label>
                ))}
              </div>
              {borrador.desde > borrador.hasta && <p className="text-xs font-semibold text-red-700 dark:text-red-400">«Desde» no puede ser después de «Hasta».</p>}
              <div className="flex justify-end gap-2">
                <button onClick={() => setMenu(null)} className={BTN}>Cancelar</button>
                <button disabled={!borrador.desde || !borrador.hasta || borrador.desde > borrador.hasta} onClick={() => { setRango(borrador); setMenu(null) }}
                  className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50">Aplicar</button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <main className={`@container max-w-[1600px] mx-auto w-full px-4 sm:px-6 lg:px-7 py-5 flex flex-col gap-4 transition-opacity ${cargando && datos ? 'opacity-70' : ''}`}>
          {!a ? <Esqueleto /> : sinDatos ? (
            <div className={`${CARD} p-5`}>
              <Vacio titulo="No hay marcas en estas fechas" texto="Puede ser fin de semana o feriado. Prueba con los últimos 30 días."
                accion={<button onClick={() => elegirPreset('30')} className={BTN}>Ver últimos 30 días</button>} />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 @min-[700px]:grid-cols-3 @min-[1100px]:grid-cols-5 gap-3">
                <Kpi ancha className="col-span-2 @min-[700px]:col-span-1" label="Puntualidad" sub={`${num(a.puntuales)} de ${num(a.puntuales + a.tardanzas)} llegadas a tiempo`}
                  delta={conPrev && a.puntualidad != null && prev!.puntualidad != null ? <Delta valor={a.puntualidad - prev!.puntualidad} sufijo=" pts" bueno="sube" titulo={vsTexto} /> : null}
                  spark={<Spark valores={a.dias.filter(d => d.pct != null).map(d => d.pct!)} color={C.p} />}>
                  {a.puntualidad == null ? '—' : <><Numero valor={a.puntualidad} /><span className="text-[15px] font-semibold text-slate-500 ml-0.5">%</span></>}
                </Kpi>
                <Kpi label="Tardanzas" sub={a.medianaMinTarde != null ? `Mediana: ${Math.round(a.medianaMinTarde)} min tarde` : 'Nadie llegó tarde'}
                  delta={conPrev ? <Delta valor={a.tardanzas - prev!.tardanzas} bueno="baja" titulo={vsTexto} /> : null}
                  spark={<Spark valores={a.dias.map(d => d.t)} color={C.t} />}><Numero valor={a.tardanzas} /></Kpi>
                <Kpi label="Faltas" sub={a.pctFaltas != null ? `${a.pctFaltas} % de los días` : '—'}
                  delta={conPrev ? <Delta valor={a.faltas - prev!.faltas} bueno="baja" titulo={vsTexto} /> : null}
                  spark={<Spark valores={a.dias.map(d => d.f)} color={C.f} />}><Numero valor={a.faltas} /></Kpi>
                <Kpi label="Jornada promedio" sub={a.jornadaProm != null ? `${num(a.jornadas.length)} días con salida` : 'Nadie marcó salida'}>
                  {a.jornadaProm == null ? '—' : <Numero valor={a.jornadaProm} formato={jornadaCorta} />}
                </Kpi>
                <Kpi label="Sin salida" sub={a.cerrados ? `${num(a.sinSalida)} de ${num(a.cerrados)} ingresos` : 'Aún no termina el día'}
                  delta={conPrev && a.pctSinSalida != null && prev!.pctSinSalida != null ? <Delta valor={a.pctSinSalida - prev!.pctSinSalida} sufijo=" pts" bueno="baja" titulo={vsTexto} /> : null}>
                  {a.pctSinSalida == null ? '—' : <><Numero valor={a.pctSinSalida} /><span className="text-[15px] font-semibold text-slate-500 ml-0.5">%</span></>}
                </Kpi>
              </div>

              <div className="grid gap-3 @min-[1000px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <Tarjeta exportRef={refs.dia} titulo="Asistencia por día"
                  sub={semanal ? 'Rango largo: una barra por semana' : 'Personas por día (su primer ingreso decide). Sábados en tono claro.'} derecha={leyenda}>
                  {a.dias.length <= 1 ? (
                    <div className="flex flex-col gap-3">
                      <div className="h-3.5 rounded-full bg-slate-100 dark:bg-slate-800 flex overflow-hidden">
                        {([['p', a.puntuales], ['t', a.tardanzas], ['f', a.faltas]] as const).map(([k, n], i) => n > 0 && (
                          <motion.span key={k} className="h-full" style={{ width: `${(n * 100) / (a.puntuales + a.tardanzas + a.faltas)}%`, background: C[k], originX: 0 }}
                            initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.45, ease: EASE, delay: i * 0.08 }} />
                        ))}
                      </div>
                      {hasta === hoy && <Nota>El día de hoy sigue en curso: las faltas se cuentan cuando termina.</Nota>}
                    </div>
                  ) : <BarrasPorDia dias={diasBarras} semanal={semanal} ocultas={ocultas} onDia={irADia} />}
                </Tarjeta>
                <Tarjeta exportRef={refs.semana} titulo="¿Qué día llegan más tarde?" sub="% de llegadas tarde por día de la semana">
                  <PorDiaSemana semana={a.semana} />
                </Tarjeta>
              </div>

              <div className="grid gap-3 @min-[760px]:grid-cols-2 @min-[1180px]:grid-cols-3">
                <Tarjeta exportRef={refs.llegada} titulo="Hora de llegada" sub="Primer ingreso del día, cada barra = 5 min" derecha={segTipo}>
                  <HoraLlegada minutos={llegadas} limite={limite} />
                  {medLlegada != null && (
                    <Nota>La mitad llega entre <b>{horaTexto(cuartil(llegadas, 0.25)!)} y {horaTexto(cuartil(llegadas, 0.75)!)}</b>.
                      {a.tardanzas > 0 && tipo === 'oficina' && a.tardeHasta5 > 0 ? <> {Math.round((a.tardeHasta5 * 100) / a.tardanzas)} % de las tardanzas son de 1 a 5 min.</> : null}</Nota>
                  )}
                </Tarjeta>
                <Tarjeta exportRef={refs.tendencia} titulo="Llegada mediana por día" sub={`${tipo === 'oficina' ? 'Oficina' : 'Obra'} · arriba de la línea es tarde`} derecha={segTipo}>
                  <LlegadaPorDia dias={a.dias} campo={tipo === 'oficina' ? 'medOficina' : 'medObra'} limite={limite} />
                  {tendencia && Math.round(tendencia.despues - tendencia.antes) !== 0 && (
                    <Nota>Al final del rango llegan <b>{Math.abs(Math.round(tendencia.despues - tendencia.antes))} min {tendencia.despues > tendencia.antes ? 'más tarde' : 'más temprano'}</b> que al inicio ({horaTexto(tendencia.antes)} → {horaTexto(tendencia.despues)}).</Nota>
                  )}
                </Tarjeta>
                <Tarjeta exportRef={refs.calendario} titulo="Mes de un vistazo" sub="% de puntualidad de cada día · toca un día para verlo" className="@min-[760px]:@max-[1179px]:col-span-2">
                  <Calendario dias={a.dias} desde={desde} hasta={hasta} hoy={hoy} onDia={irADia} />
                </Tarjeta>
              </div>

              <div className="grid gap-3 @min-[760px]:grid-cols-2 @min-[1180px]:grid-cols-3">
                <Tarjeta exportRef={refs.areas} titulo="Puntualidad por área" sub="De menor a mayor · número de personas">
                  <PorArea areas={a.areas} />
                </Tarjeta>
                <Tarjeta exportRef={refs.origen} titulo="Cómo marcaron" sub="Ingresos del rango por tipo">
                  <ComoMarcaron origenes={a.origenes} />
                </Tarjeta>
                <Tarjeta exportRef={refs.jornada} titulo="Duración de la jornada" sub="Días con salida marcada, por horas" className="@min-[760px]:@max-[1179px]:col-span-2">
                  <Jornadas minutos={a.jornadas} />
                  {a.jornadas.length > 0 && (
                    <Nota>{Math.round((a.jornadas.filter(m => m >= 600).length * 100) / a.jornadas.length)} % de las jornadas pasan de 10 h; {Math.round((a.jornadas.filter(m => m < 480).length * 100) / a.jornadas.length)} % son de menos de 8 h.</Nota>
                  )}
                </Tarjeta>
              </div>

              <TablaPersonas personas={a.personas} fechas={fechasTira} />
            </>
          )}
        </main>
      </div>
    </MotionConfig>
  )
}

export default function MetricasPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950"><Loader2 className="animate-spin text-slate-400" size={28} /></div>}>
      <MetricasPageContent />
    </Suspense>
  )
}
