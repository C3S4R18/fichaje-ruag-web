'use client'

import { ReactNode, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { format, subDays } from 'date-fns'
import {
  LayoutDashboard, UserPlus, FileSpreadsheet, TreePalm, Stethoscope, BarChart3, Trophy, Timer, CalendarOff,
  PanelLeftClose, PanelLeftOpen, X, type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/utils/supabase/client'
import { esNavidad } from '@/components/Navidad'

type SidebarItem = {
  key: string
  title: string
  Icon: LucideIcon
  color: string
  href?: string
  badge?: number
  onClick?: () => void
}
type SidebarGroup = { label: string; items: SidebarItem[] }
type EstadoReloj = { ultima: Date | null; cargado: boolean }

const workerOnlyPaths = ['/setup', '/escaner', '/kiosko', '/ranking']
const SIDEBAR_OPEN_KEY = 'ruag_sidebar_open'
const ANCHO_ABIERTA = 248
const ANCHO_CERRADA = 72

// Fechas en hora de Lima: el servidor (UTC) y el navegador calculan lo mismo y no hay error de hidratación.
function limaKey() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())
}

function defaultMetricHref() {
  const hoy = limaKey()
  return `/metricas?from=${format(subDays(new Date(`${hoy}T12:00:00`), 29), 'yyyy-MM-dd')}&to=${hoy}`
}

/** «hace 3 min», «hace 2 h», «a las 08:41». */
function haceCuanto(d: Date) {
  const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000))
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  if (min < 180) return `hace ${Math.floor(min / 60)} h`
  return `a las ${new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false }).format(d)}`
}

export default function AdminSidebarShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [vacacionesPendientes, setVacacionesPendientes] = useState(0)
  const [descansosPendientes, setDescansosPendientes] = useState(0)
  const [reloj, setReloj] = useState<EstadoReloj>({ ultima: null, cargado: false })

  const hidden = workerOnlyPaths.some((path) => pathname?.startsWith(path))

  // Persistir estado abierto/cerrado
  useEffect(() => {
    try {
      const stored = localStorage.getItem(SIDEBAR_OPEN_KEY)
      if (stored === '1') setOpen(true)
    } catch {}
  }, [])
  useEffect(() => {
    try { localStorage.setItem(SIDEBAR_OPEN_KEY, open ? '1' : '0') } catch {}
  }, [open])

  // Cerrar el menú del celular con Escape
  useEffect(() => {
    if (!mobileOpen) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileOpen(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [mobileOpen])

  const fetchPending = async () => {
    const [vacaciones, descansos] = await Promise.all([
      supabase.from('vacaciones_solicitudes').select('id', { count: 'exact', head: true }).eq('estado', 'solicitada'),
      supabase.from('descansos_medicos_solicitudes').select('id', { count: 'exact', head: true }).eq('estado', 'solicitada'),
    ])
    if (!vacaciones.error) setVacacionesPendientes(vacaciones.count ?? 0)
    if (!descansos.error) setDescansosPendientes(descansos.count ?? 0)
  }

  // Última marca del reloj de la oficina hoy (ingreso o salida con huella). No sabemos si el
  // equipo está conectado: solo cuándo llegó su última marca.
  const fetchReloj = async () => {
    const { data, error } = await supabase.from('registro_asistencias')
      .select('hora_ingreso, hora_salida').eq('fecha', limaKey()).like('notas', 'Escaner Oficina%')
    if (error) return
    let ultima = 0
    for (const r of data ?? []) {
      ultima = Math.max(ultima, Date.parse(r.hora_ingreso) || 0, r.hora_salida ? Date.parse(r.hora_salida) || 0 : 0)
    }
    setReloj({ ultima: ultima ? new Date(ultima) : null, cargado: true })
  }

  useEffect(() => {
    if (hidden) return
    void fetchPending()
    void fetchReloj()
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void fetchReloj() }, 60_000)

    const vacaciones = supabase.channel('global-admin-vacaciones-sidebar')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vacaciones_solicitudes' }, (payload) => {
        if (payload.eventType === 'INSERT' && payload.new?.estado === 'solicitada') {
          toast.info('Nueva solicitud de vacaciones')
        }
        void fetchPending()
      })
      .subscribe()

    const descansos = supabase.channel('global-admin-descansos-sidebar')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'descansos_medicos_solicitudes' }, (payload) => {
        if (payload.eventType === 'INSERT' && payload.new?.estado === 'solicitada') {
          toast.info('Nuevo descanso medico solicitado')
        }
        void fetchPending()
      })
      .subscribe()

    return () => {
      window.clearInterval(t)
      supabase.removeChannel(vacaciones)
      supabase.removeChannel(descansos)
    }
  }, [hidden])

  const triggerDashboardModal = (modal: 'excel' | 'feriado' | 'manual') => {
    setMobileOpen(false)
    if (pathname === '/') {
      window.dispatchEvent(new CustomEvent(`ruag-open-${modal}`))
      return
    }
    router.push(`/?open=${modal}`)
  }

  const groups = useMemo<SidebarGroup[]>(() => [
    { label: 'Asistencia', items: [
      { key: 'inicio',  title: 'Inicio',            Icon: LayoutDashboard, color: '#2563EB', href: '/' },
      { key: 'manual',  title: 'Asistencia manual', Icon: UserPlus,        color: '#2563EB', onClick: () => triggerDashboardModal('manual') },
      { key: 'excel',   title: 'Exportar Excel',    Icon: FileSpreadsheet, color: '#059669', onClick: () => triggerDashboardModal('excel') },
    ] },
    { label: 'Solicitudes', items: [
      { key: 'vacaciones', title: 'Vacaciones',      Icon: TreePalm,    color: '#EA580C', href: '/vacaciones', badge: vacacionesPendientes },
      { key: 'descanso',   title: 'Descanso médico', Icon: Stethoscope, color: '#E11D48', href: '/descansos-medicos', badge: descansosPendientes },
    ] },
    { label: 'Reportes', items: [
      { key: 'analitica', title: 'Analítica', Icon: BarChart3, color: '#4F46E5', href: defaultMetricHref() },
      { key: 'ranking',   title: 'Ranking',   Icon: Trophy,    color: '#C026D3', href: `/ranking?date=${limaKey()}&from=admin` },
      { key: 'tardanzas', title: 'Tardanzas', Icon: Timer,     color: '#DC2626', href: `/ranking?date=${limaKey()}&from=admin&type=tardanza` },
    ] },
    { label: 'Ajustes', items: [
      { key: 'feriado', title: 'Modo feriado', Icon: CalendarOff, color: '#0D9488', onClick: () => triggerDashboardModal('feriado') },
    ] },
  ], [descansosPendientes, pathname, vacacionesPendientes])

  if (hidden) return <>{children}</>

  const sidebarWidth = open ? ANCHO_ABIERTA : ANCHO_CERRADA

  return (
    <div className="min-h-screen">
      {/* Celular: botón flotante para abrir el menú */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        className="fixed left-3 top-3 z-[70] flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-white/95 text-slate-700 shadow-lg backdrop-blur-sm transition active:scale-95 dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-200 lg:hidden"
        aria-label="Abrir menú"
      >
        <PanelLeftOpen size={20} />
      </button>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 z-[80] bg-slate-950/45 lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Escritorio */}
      <motion.aside
        animate={{ width: sidebarWidth }}
        transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
        className="fixed left-0 top-0 z-[90] hidden h-screen flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950 lg:flex"
        aria-label="Navegación"
      >
        <SidebarBody groups={groups} open={open} onToggle={() => setOpen(!open)} pathname={pathname} onNavigate={() => {}} reloj={reloj} />
      </motion.aside>

      {/* Celular: el mismo menú sale desde la izquierda */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.aside
            initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }}
            transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
            className="fixed left-0 top-0 z-[90] flex h-[100dvh] w-[300px] max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950 lg:hidden"
            aria-label="Navegación"
          >
            <SidebarBody groups={groups} open mobile onToggle={() => setMobileOpen(false)} pathname={pathname} onNavigate={() => setMobileOpen(false)} reloj={reloj} />
          </motion.aside>
        )}
      </AnimatePresence>

      <div className="transition-[padding] duration-300" style={{ paddingLeft: 'var(--ruag-sidebar-pad, 0px)' }}>
        {children}
      </div>
      <style dangerouslySetInnerHTML={{ __html: `@media (min-width: 1024px) { :root { --ruag-sidebar-pad: ${sidebarWidth}px; } }` }} />
    </div>
  )
}

function SidebarBody({ groups, open, onToggle, pathname, onNavigate, reloj, mobile = false }: {
  groups: SidebarGroup[]
  open: boolean
  onToggle: () => void
  pathname: string | null
  onNavigate: () => void
  reloj: EstadoReloj
  mobile?: boolean
}) {
  const reciente = !!reloj.ultima && Date.now() - reloj.ultima.getTime() < 3 * 3600_000
  const textoReloj = !reloj.cargado ? 'Revisando…' : reloj.ultima ? `Última marca ${haceCuanto(reloj.ultima)}` : 'Hoy aún sin marcas'
  const ToggleIcon = mobile ? X : PanelLeftClose

  return (
    <>
      {/* Marca */}
      <div className={`flex items-center gap-2.5 px-3.5 pt-3.5 pb-2.5 ${open ? '' : 'justify-center px-0'}`}>
        <span className="relative shrink-0">
          <img src="/ruag-logo.png" alt="RUAG" className="h-9 w-9 shrink-0 rounded-[10px] object-cover ring-1 ring-slate-200 dark:ring-slate-700" />
          {esNavidad() && <img src="/navidad/gorro.webp" alt="" aria-hidden className="absolute w-8 h-auto -rotate-[20deg] pointer-events-none" style={{ left: -11, top: -15 }} />}
        </span>
        {open && (
          <>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-slate-900 dark:text-white">RUAG Control</p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">Asistencias</p>
            </div>
            <button type="button" onClick={onToggle} aria-label={mobile ? 'Cerrar menú' : 'Contraer menú'}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200">
              <ToggleIcon size={18} />
            </button>
          </>
        )}
      </div>

      {/* Opciones */}
      <nav className={`flex-1 px-3 pb-3 ${open ? 'overflow-y-auto' : 'overflow-visible'}`}>
        {groups.map((g, gi) => (
          <div key={g.label}>
            {open
              ? <p className="px-2.5 pt-4 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">{g.label}</p>
              : gi > 0 && <span className="mx-auto my-2 block h-px w-6 bg-slate-200 dark:bg-slate-800" />}
            <ul className={`flex flex-col ${open ? 'gap-0.5' : 'items-center gap-1 pt-1'}`}>
              {g.items.map((item) => (
                <li key={item.key} className={open ? '' : 'w-full flex justify-center'}>
                  <SidebarRow item={item} open={open} active={isActive(pathname, item)} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* Pie: reloj de la oficina y contraer */}
      <div className={`border-t border-slate-200 p-3 dark:border-slate-800 ${open ? 'space-y-2' : 'flex flex-col items-center gap-2'}`}>
        {open ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
            <span className={`h-2 w-2 shrink-0 rounded-full ${reciente ? 'bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.2)]' : 'bg-slate-400'}`} />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">Reloj de oficina</p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{textoReloj}</p>
            </div>
          </div>
        ) : (
          <span className="group relative flex h-6 w-6 items-center justify-center" tabIndex={0} aria-label={`Reloj de oficina: ${textoReloj}`}>
            <span className={`h-2 w-2 rounded-full ${reciente ? 'bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.2)]' : 'bg-slate-400'}`} />
            <Tooltip>Reloj de oficina · {textoReloj}</Tooltip>
          </span>
        )}
        {!mobile && (
          <button type="button" onClick={onToggle} aria-label={open ? 'Contraer menú' : 'Expandir menú'}
            className={`group relative flex items-center gap-2.5 rounded-lg text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white ${open ? 'h-9 w-full px-2.5' : 'h-10 w-10 justify-center'}`}>
            {open ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={18} />}
            {open ? 'Contraer' : <Tooltip>Expandir</Tooltip>}
          </button>
        )}
      </div>
    </>
  )
}

/** Nombre que aparece al pasar el mouse (o con el foco del teclado) sobre un ícono de la barra cerrada. */
function Tooltip({ children }: { children: ReactNode }) {
  return (
    <span role="tooltip" className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 dark:bg-slate-700">
      {children}
    </span>
  )
}

function isActive(pathname: string | null, item: SidebarItem) {
  if (!pathname || !item.href) return false
  const href = item.href.split('?')[0]
  if (href === '/') return pathname === '/'
  return pathname.startsWith(href)
}

function SidebarRow({ item, open, active, onNavigate }: { item: SidebarItem; open: boolean; active: boolean; onNavigate: () => void }) {
  const { Icon, color } = item
  const badge = item.badge && item.badge > 0 ? (item.badge > 9 ? '9+' : String(item.badge)) : null
  const etiqueta = badge ? `${item.title} · ${badge} pendiente${badge === '1' ? '' : 's'}` : item.title

  const tile = (
    <span
      className="relative flex shrink-0 items-center justify-center transition-colors"
      style={{
        width: open ? 28 : 44, height: open ? 28 : 44, borderRadius: open ? 8 : 12, color,
        background: `${color}${active ? '26' : '17'}`,
        boxShadow: active && !open ? `inset 0 0 0 2px ${color}55` : undefined,
      }}
    >
      <Icon size={open ? 16 : 19} strokeWidth={2} />
      {!open && badge && (
        <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-white bg-rose-500 px-1 text-[10px] font-bold text-white dark:border-slate-950">{badge}</span>
      )}
    </span>
  )

  const inner = open ? (
    <span className={`relative flex h-10 w-full items-center gap-3 rounded-[10px] px-2.5 text-sm transition-colors ${active
      ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
      : 'font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'}`}>
      {active && <span className="absolute -left-3 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-blue-600 dark:bg-blue-400" />}
      {tile}
      <span className="min-w-0 flex-1 truncate">{item.title}</span>
      {badge && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white">{badge}</span>}
    </span>
  ) : (
    <span className="relative flex items-center justify-center">
      {tile}
      <Tooltip>{etiqueta}</Tooltip>
    </span>
  )

  const cls = 'group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-blue-500'
  if (item.href) {
    return (
      <Link href={item.href} onClick={onNavigate} className={cls} aria-label={open ? undefined : etiqueta} aria-current={active ? 'page' : undefined}>
        {inner}
      </Link>
    )
  }
  return (
    <button type="button" onClick={() => { item.onClick?.(); onNavigate() }} className={`${cls} ${open ? 'w-full text-left' : ''}`} aria-label={open ? undefined : etiqueta}>
      {inner}
    </button>
  )
}
