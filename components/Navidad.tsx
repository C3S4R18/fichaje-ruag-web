'use client'
// Adorno de Navidad de la PWA (mismo diseño que la app Android, lienzo «Navidad en la app»).
// Del 1 de diciembre al 6 de enero (hora de Lima) se activa solo; después todo vuelve al diseño normal.
import { useMemo } from 'react'
import { useAncho } from '@/components/animado'

/** true del 1 dic al 6 ene en hora de Lima. */
export function esNavidad(ahora: Date = new Date()): boolean {
  const [, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(ahora).split('-').map(Number)
  return m === 12 || (m === 1 && d <= 6)
}

export const ROJO_TEXTO = '#B91C1C'
const COLORES = [['#EF4444', '#FCA5A5'], ['#FBBF24', '#FDE68A'], ['#22C55E', '#BBF7D0'], ['#3B82F6', '#BFDBFE']] as const

/** Ilustración 3D (WebP con fondo transparente en /public/navidad). */
export function Img({ n, w, style, mecer }: { n: string; w: number; style?: React.CSSProperties; mecer?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/navidad/${n}.webp`} alt="" aria-hidden width={w} className={`absolute h-auto pointer-events-none select-none ${mecer ? 'nav-mecer' : ''}`} style={{ width: w, ...style }} />
}

/** Guirnaldas de luces que se encienden una por una y luego titilan. */
export function Luces({ tramos = 2, focos = 7, caida = 12, desborde = 12, retraso = 0, alto = 36, className, style }: {
  tramos?: number; focos?: number; caida?: number; desborde?: number; retraso?: number; alto?: number; className?: string; style?: React.CSSProperties
}) {
  const [ref, ancho] = useAncho<HTMLDivElement>()
  const piezas = useMemo(() => {
    if (!ancho) return null
    const tramo = (ancho + 2 * desborde) / tramos
    const y0 = 2, cy = y0 + caida * 2
    const cables: string[] = []
    const lista: { x: number; y: number; a: number; i: number }[] = []
    let i = 0
    for (let k = 0; k < tramos; k++) {
      const x0 = -desborde + k * tramo, x1 = x0 + tramo, cx = (x0 + x1) / 2
      cables.push(`M${x0} ${y0} Q${cx} ${cy} ${x1} ${y0}`)
      for (let j = 0; j < focos; j++) {
        const t = (j + 0.5) / focos
        const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1
        const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y0
        const dx = 2 * (1 - t) * (cx - x0) + 2 * t * (x1 - cx), dy = 2 * (1 - t) * (cy - y0) + 2 * t * (y0 - cy)
        lista.push({ x, y, a: (Math.atan2(dy, dx) * 180 / Math.PI) * 0.35, i: i++ })
      }
    }
    return { cables, lista }
  }, [ancho, tramos, focos, caida, desborde])
  return (
    <div ref={ref} className={`pointer-events-none ${className ?? ''}`} style={{ height: alto, ...style }} aria-hidden>
      {piezas && (
        <svg width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} style={{ overflow: 'visible', display: 'block' }}>
          <defs>
            {COLORES.map(([c, claro], k) => (
              <radialGradient key={k} id={`nav-g${k}`}><stop offset="0" stopColor={claro} stopOpacity=".95" /><stop offset=".45" stopColor={c} stopOpacity=".45" /><stop offset="1" stopColor={c} stopOpacity="0" /></radialGradient>
            ))}
          </defs>
          {piezas.cables.map((d, k) => <path key={k} d={d} fill="none" stroke="#14532D" strokeWidth={1.6} strokeLinecap="round" />)}
          {piezas.lista.map(({ x, y, a, i }) => (
            <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a.toFixed(0)})`}>
              <rect x={-2.3} y={-1.5} width={4.6} height={4.5} rx={1.2} fill="#14532D" />
              <ellipse cx={0} cy={8} rx={3.7} ry={5.6} fill="#94A3B8" opacity={0.55} />
              <g className="nav-luz" style={{ animationDelay: `${retraso + i * 70}ms` }}>
                <circle className="nav-brillo" cx={0} cy={8} r={12} fill={`url(#nav-g${i % 4})`} style={{ animationDelay: `${(1.2 + (i * 0.37) % 2.4).toFixed(2)}s` }} />
                <ellipse cx={0} cy={8} rx={3.7} ry={5.6} fill={COLORES[i % 4][0]} />
                <ellipse cx={-1.2} cy={6.1} rx={1.1} ry={1.9} fill="#fff" opacity={0.75} />
              </g>
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}

/** Copos con posiciones fijas por semilla (siempre los mismos en cada render). */
function generarCopos(copos: number, semilla: number) {
  let s = semilla
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
  return Array.from({ length: copos }, () => {
    const dur = 7 + rnd() * 6
    return { left: rnd() * 100, sz: 2 + rnd() * 3, dur, delay: -rnd() * dur, op: 0.55 + rnd() * 0.4 }
  })
}

/** Nieve que cae (copos blancos). */
export function Nieve({ copos = 16, semilla = 3 }: { copos?: number; semilla?: number }) {
  const lista = useMemo(() => generarCopos(copos, semilla), [copos, semilla])
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
      {lista.map((c, i) => (
        <span key={i} className="nav-copo" style={{ left: `${c.left}%`, width: c.sz, height: c.sz, opacity: c.op, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s` }} />
      ))}
    </div>
  )
}

/** Nieve acumulada sobre el borde de arriba de una tarjeta (la tarjeta debe ser `relative`). */
export function GorraNieve() {
  const d = 'M0 22 C6 12 16 9 26 12 C38 4 56 5 66 11 C80 3 100 4 112 10 C126 2 148 3 160 11 C174 4 196 4 206 11 C220 3 242 4 254 11 C266 5 286 7 294 14 C297 17 299 20 300 22'
  return (
    <svg viewBox="0 0 300 26" preserveAspectRatio="none" aria-hidden className="absolute left-2 right-2 -top-[13px] h-6 pointer-events-none" style={{ width: 'calc(100% - 16px)', filter: 'drop-shadow(0 2px 2px rgba(148,163,184,.35))' }}>
      <path d={`${d} L300 26 L0 26 Z`} fill="#fff" />
      <path d={d} fill="none" stroke="#E2E8F0" strokeWidth={1} />
    </svg>
  )
}

const fondoRojo = 'radial-gradient(120% 90% at 20% 0%, #DC2626 0%, #B91C1C 45%, #991B1B 100%)'

/** Colinas de nieve en coordenadas de un dibujo de 390 de ancho, pegadas abajo. */
function Colinas({ d, alto, fill, borde }: { d: string; alto: number; fill: string; borde?: boolean }) {
  return (
    <svg viewBox={`0 0 390 ${alto}`} preserveAspectRatio="none" aria-hidden className="absolute inset-x-0 bottom-0 w-full pointer-events-none" style={{ height: alto }}>
      <path d={`${d} V${alto} H0 Z`} fill={fill} />
      {borde && <path d={d} fill="none" stroke="#fff" strokeWidth={2} />}
    </svg>
  )
}

/** Cabecera roja del inicio: luces, nieve, árbol, casita y muñeco. `boton` = botón del menú. */
export function CabeceraNavidad({ saludo, fecha, boton }: { saludo: string; fecha: string; boton: React.ReactNode }) {
  const [ref, ancho] = useAncho<HTMLElement>()
  const angosto = ancho > 0 && ancho < 360
  return (
    <header ref={ref} className="relative -mx-5 -mt-6 overflow-hidden" style={{ height: 'calc(env(safe-area-inset-top) + 186px)', background: fondoRojo }}>
      <Colinas d="M0 60 C60 44 120 54 190 48 C260 42 320 50 390 40" alto={60} fill="rgba(255,255,255,.12)" />
      <Nieve />
      {!angosto && <Img n="pino_estrella" w={50} style={{ right: 150, bottom: 16 }} />}
      {!angosto && <Img n="casa" w={100} style={{ right: 56, bottom: 14 }} />}
      {angosto && <Img n="pino_estrella" w={46} style={{ right: 68, bottom: 16 }} />}
      <Img n="muneco" w={angosto ? 64 : 68} style={{ right: 4, bottom: 8 }} mecer />
      <Colinas d="M0 12 C36 0 74 16 118 10 C160 4 196 -2 236 8 C276 18 318 20 390 8" alto={34} fill="url(#nav-nieve)" borde />
      <svg width="0" height="0" aria-hidden className="absolute"><defs><linearGradient id="nav-nieve" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="var(--bg)" /></linearGradient></defs></svg>
      <Luces className="absolute inset-x-0" style={{ top: 'calc(env(safe-area-inset-top) + 2px)' }} focos={angosto ? 6 : 7} />
      <div className="absolute left-5 right-5 flex items-center gap-3" style={{ top: 'calc(env(safe-area-inset-top) + 34px)' }}>
        {boton}
        <div className="min-w-0">
          <h1 className="text-[23px] font-extrabold tracking-tight truncate text-white" style={{ textShadow: '0 1px 2px rgba(127,29,29,.35)' }}>{saludo}</h1>
          <p className="text-sm truncate" style={{ color: '#FEE2E2' }}>{fecha}</p>
        </div>
      </div>
    </header>
  )
}

/** Barra roja de las pantallas completas (Calendario, Logros, Vacaciones…). */
export function BarraNavidad({ title, subtitle, icon, onBack, right, volver }: {
  title: string; subtitle?: string; icon: React.ReactNode; onBack: () => void; right?: React.ReactNode; volver: React.ReactNode
}) {
  return (
    <div className="relative -mx-5 -mt-[calc(env(safe-area-inset-top)+16px)] mb-5 overflow-hidden" style={{ height: 'calc(env(safe-area-inset-top) + 100px)', background: fondoRojo }}>
      <Nieve copos={10} semilla={7} />
      <Img n="pino" w={34} style={{ right: 58, bottom: 10 }} />
      <Img n="muneco" w={48} style={{ right: 12, bottom: 6 }} mecer />
      <Colinas d="M0 14 C50 4 110 18 170 12 C240 6 300 20 390 8" alto={30} fill="var(--bg)" />
      <Luces className="absolute inset-x-0" style={{ top: 'env(safe-area-inset-top)' }} focos={6} caida={9} alto={32} />
      <div className="absolute left-1 flex items-center gap-3" style={{ top: 'calc(env(safe-area-inset-top) + 30px)', right: 104 }}>
        <button onClick={onBack} aria-label="Volver" className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 text-white">{volver}</button>
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white" style={{ background: 'rgba(255,255,255,.18)' }}>{icon}</div>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold leading-tight truncate text-white">{title}</h3>
          {subtitle && <p className="text-xs truncate" style={{ color: '#FEE2E2' }}>{subtitle}</p>}
        </div>
        {right}
      </div>
    </div>
  )
}

/** «HOY» en rojo con acebo. */
export function HoyNavidad() {
  return (
    <div className="relative flex items-center h-7">
      <span className="inline-flex items-center h-7 px-3.5 text-[13px] font-extrabold tracking-[0.1em] text-white" style={{ background: ROJO_TEXTO, borderRadius: '999px 999px 999px 4px' }}>HOY</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/navidad/acebo.webp" alt="" aria-hidden className="w-11 h-auto -ml-3.5 -mt-3.5 -rotate-[8deg] pointer-events-none" />
    </div>
  )
}

/** Escena del final del inicio: árboles, regalos y Papá Noel saludando. */
export function PieNavidad() {
  const [ref, ancho] = useAncho<HTMLDivElement>()
  return (
    <div ref={ref} className="relative -mx-5 -mb-8 h-[190px] overflow-hidden" aria-hidden>
      <Colinas d="M0 12 C60 0 110 12 170 6 C240 -2 300 8 390 0" alto={98} fill="#EEF2F7" />
      <Img n="pino" w={34} style={{ left: 168, bottom: 70 }} />
      <Img n="pino" w={26} style={{ left: 198, bottom: 72 }} />
      <Colinas d="M0 14 C50 0 110 10 160 6 C230 0 300 12 390 2" alto={70} fill="#fff" />
      <Img n="pino_estrella" w={96} style={{ left: 2, bottom: 20 }} />
      <Img n="pino" w={52} style={{ left: 84, bottom: 22 }} />
      {ancho >= 360 && <Img n="regalos" w={96} style={{ left: 124, bottom: 16 }} />}
      <Img n="papa_noel" w={124} style={{ right: 34, bottom: 14 }} mecer />
      <Img n="pino" w={58} style={{ right: -16, bottom: 18 }} />
      <Colinas d="M0 10 C70 0 150 16 230 8 C300 2 350 12 390 6" alto={30} fill="var(--bg)" />
    </div>
  )
}

/** Banda del fotocheck: luces, nieve, árboles y muñeco (va detrás del texto). */
export function FondoBandaNavidad() {
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: fondoRojo }} aria-hidden>
      <Nieve copos={10} semilla={11} />
      <Img n="pino" w={34} style={{ left: -4, bottom: 0 }} />
      <Img n="pino_estrella" w={50} style={{ left: 22, bottom: 0 }} />
      <Img n="muneco" w={54} style={{ right: 10, bottom: 0 }} mecer />
      <Luces className="absolute inset-x-0 top-0" focos={6} caida={9} desborde={10} retraso={200} alto={32} />
    </div>
  )
}

/** Título y subtítulo del saludo de fiestas según el día (hora de Lima). */
export function textoNavidad(ahora: Date = new Date()): { titulo: string; sub: string } {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(ahora).split('-').map(Number)
  if (m === 12 && d < 24) return { titulo: '¡Felices fiestas, equipo RUAG!', sub: `Faltan ${25 - d} días para Navidad` }
  if (m === 12 && d === 24) return { titulo: '¡Mañana es Navidad!', sub: 'Que pasen una linda Nochebuena en familia' }
  if (m === 12 && d === 25) return { titulo: '¡Feliz Navidad, equipo RUAG!', sub: 'Que pasen un lindo día en familia' }
  if (m === 12) return { titulo: '¡Felices fiestas, equipo RUAG!', sub: 32 - d === 1 ? 'Mañana empieza el Año Nuevo' : `Faltan ${32 - d} días para Año Nuevo` }
  return { titulo: `¡Feliz ${y}, equipo RUAG!`, sub: 'Que este año venga con muchos logros' }
}

/** Saludo de fiestas del panel de RRHH: banda roja con luces, nieve e ilustraciones. Se oculta hasta mañana con la X. */
export function BannerNavidad({ onOcultar }: { onOcultar: () => void }) {
  const { titulo, sub } = textoNavidad()
  return (
    <div className="relative overflow-hidden rounded-3xl shadow-lg min-h-[128px]" style={{ background: fondoRojo }}>
      <Nieve copos={28} semilla={5} />
      <Luces className="absolute inset-x-0 top-0" tramos={4} focos={9} caida={10} alto={34} />
      <div className="hidden md:block absolute inset-y-0 right-0 w-[500px] pointer-events-none" aria-hidden>
        <Img n="pino" w={54} style={{ right: 430, bottom: 10 }} />
        <Img n="pino_estrella" w={72} style={{ right: 370, bottom: 6 }} />
        <Img n="casa" w={120} style={{ right: 244, bottom: 6 }} />
        <Img n="regalos" w={86} style={{ right: 162, bottom: 4 }} />
        <Img n="papa_noel" w={84} style={{ right: 64, bottom: 2 }} mecer />
      </div>
      <Colinas d="M0 14 C60 2 140 16 230 8 C300 2 350 14 390 6" alto={22} fill="rgba(255,255,255,.92)" />
      <div className="relative z-10 px-5 sm:px-7 pt-11 pb-7 pr-14 md:pr-[520px]">
        <p className="text-[11px] font-black uppercase tracking-[0.16em]" style={{ color: '#FECACA' }}>Navidad en RUAG</p>
        <p className="mt-0.5 text-xl sm:text-2xl font-extrabold tracking-tight text-white" style={{ textShadow: '0 1px 2px rgba(127,29,29,.35)' }}>{titulo}</p>
        <p className="text-sm font-medium" style={{ color: '#FEE2E2' }}>{sub}</p>
      </div>
      <button type="button" onClick={onOcultar} aria-label="Ocultar el saludo hasta mañana" title="Ocultar hasta mañana"
        className="absolute z-20 top-9 right-3 w-9 h-9 rounded-xl flex items-center justify-center text-white hover:bg-white/20 transition-colors" style={{ background: 'rgba(255,255,255,.14)' }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
    </div>
  )
}
