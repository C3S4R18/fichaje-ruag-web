'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
  MapPin, AlertTriangle, Loader2, LogOut, History,
  Edit2, Edit3, X, Trophy, Lock, Map, Calendar, ChevronLeft,
  ChevronRight, ChevronDown, CheckCircle2, HardHat, Store, Moon, Star,
  PlaneTakeoff, Phone, RefreshCw, Wallet, Menu, Cloud,
  BookOpen, Camera, FileText, Image as ImageIcon, Send, Stethoscope, Upload,
  Cake, Gift, PartyPopper, UserCog, Hourglass, Compass, Megaphone, Headset,
  MessageCircle, LocateFixed, Timer, Sun, Flame,
  Zap, Medal, Crown, Check, ScanFace, WifiOff, Clock, IdCard, Palmtree, CalendarDays,
  Fingerprint, ShieldCheck, Sparkles, ArrowLeft,
} from 'lucide-react'
import { format, parseISO, differenceInDays } from 'date-fns'
import { es } from 'date-fns/locale'
import { toast } from 'sonner'
import { motion, AnimatePresence, useMotionValue, useTransform, animate as animateMotion } from 'framer-motion'
import { animate, stagger } from 'animejs'
import type { AnimationParams, JSAnimation } from 'animejs'
import { supabase } from '@/utils/supabase/client'
import { activateDeviceSession, clearWorkerSession, hasDeviceSessionToken, isCurrentDeviceSession } from '@/utils/device-session'
import { ensureBirthdayPush, pushSupported } from '@/utils/push'
import LottiePlayer from '@/components/LottiePlayer'
import CalendarPicker from '@/components/CalendarPicker'
import OnboardingTour from '@/components/OnboardingTour'
import PatriaFotocheckOverlay, { isFiestasPatriasMonth } from '@/components/PatriaFotocheckOverlay'
import CompanyPickerModal, { type CompanyCode } from '@/components/CompanyPickerModal'
import CountryPickerModal from '@/components/CountryPickerModal'
import { COUNTRIES, countryOf, localHourMinute, localDateKey as countryDateKey, formatHourInCountry, timezoneOf, DEFAULT_COUNTRY } from '@/utils/countries'

// ─── Types ────────────────────────────────────────────────────────────────────

interface Perfil      { dni: string; nombres: string; area: string; foto_url: string; fecha_cumpleanos?: string | null; empresa?: string | null; pais?: string | null }
interface BirthdayPerson { dni: string; nombres: string; area: string; foto_url: string; fecha: string }
interface Asistencia  { id: string; fecha?: string; hora_ingreso: string; estado_ingreso: string; hora_salida: string | null; notas: string | null }
interface PendingAttendance {
  id: string
  payload: {
    dni: string
    nombres_completos: string
    area: string
    foto_url: string
    estado_ingreso: string
    fecha: string
    hora_ingreso: string
    notas: string | null
  }
  asistencia: Asistencia
  created_at: string
}
interface LogroItem   { id: number; emoji: string; titulo: string; desc: string }
interface VacacionesSaldo {
  dni: string
  trabajador_nombre: string
  area: string | null
  cargo: string | null
  periodo?: number
  saldo_arrastre: number
  dias_extra: number
  gozados_ene?: number | null
  gozados_feb?: number | null
  gozados_mar?: number | null
  gozados_abr?: number | null
  gozados_may?: number | null
  gozados_jun?: number | null
  gozados_jul?: number | null
  gozados_ago?: number | null
  gozados_set?: number | null
  gozados_oct?: number | null
  gozados_nov?: number | null
  gozados_dic?: number | null
  total_gozados: number
  dias_pendientes: number
  fecha_vencimiento: string
  renovaciones_aplicadas: number
  vacaciones_por_vencer?: number | null
  vacaciones_pendientes_periodo?: number | null
}
interface VacacionSolicitud {
  id: string
  dni: string
  trabajador_nombre: string
  area: string | null
  fecha_inicio: string
  fecha_fin: string
  dias_solicitados: number
  comentario: string | null
  estado: string
  saldo_antes: number | null
  saldo_despues: number | null
  created_at: string | null
}
interface VacationCalendarDay {
  fecha: string
  solicitudes: VacacionSolicitud[]
}

const VACATION_MONTH_KEYS = [
  'gozados_ene',
  'gozados_feb',
  'gozados_mar',
  'gozados_abr',
  'gozados_may',
  'gozados_jun',
  'gozados_jul',
  'gozados_ago',
  'gozados_set',
  'gozados_oct',
  'gozados_nov',
  'gozados_dic',
] as const

interface MedicalLeaveRequest {
  id: string
  dni: string
  fecha_inicio: string
  fecha_fin: string
  comentario: string | null
  evidencia_url: string | null
  evidencia_urls?: string[] | null
  estado: string
  created_at: string | null
  reviewed_at?: string | null
}

type WorkerFeature =
  | 'logros'
  | 'calendar'
  | 'vacations'
  | 'medical'
  | 'ranking'
  | 'rankingLate'
  | 'profile'
  | 'tour'
  | 'updates'
  | 'support'
  | 'rrhh'
  | 'birthdays'

const INACTIVE_AREA_PREFIX = '__INACTIVO__|'
const AREAS_LIST = [
  "Operaciones/Proyectos", "Presupuesto", "Contabilidad",
  "Ssoma", "Rrhh", "Logística", "Finanzas", "Área comercial",
  "Software", "Mantenimiento", "Almacén"
]

function isInactiveArea(area?: string | null) {
  return String(area ?? '').startsWith(INACTIVE_AREA_PREFIX)
}

function getVisibleArea(area?: string | null) {
  return isInactiveArea(area) ? String(area).slice(INACTIVE_AREA_PREFIX.length) : String(area ?? '')
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TODOS_LOS_LOGROS: LogroItem[] = [
  { id: 1,  emoji: "⏱️", titulo: "Reloj Suizo",          desc: "Llega puntual 5 días seguidos." },
  { id: 2,  emoji: "🌅", titulo: "Madrugador",            desc: "Marca tu ingreso antes de las 8:30 AM." },
  { id: 3,  emoji: "📸", titulo: "Cámara Lista",          desc: "Actualiza tu foto de perfil en el sistema." },
  { id: 4,  emoji: "🔥", titulo: "Imparable",             desc: "Asistencia perfecta por 30 días seguidos." },
  { id: 5,  emoji: "💬", titulo: "Comunicador",           desc: "Deja una nota al marcar tu salida 3 veces." },
  { id: 6,  emoji: "🦉", titulo: "Noctámbulo",            desc: "Marca tu salida después de las 7:00 PM." },
  { id: 7,  emoji: "⚡", titulo: "Flash",                 desc: "Marca asistencia en menos de 8 seg tras abrir la app." },
  { id: 8,  emoji: "🥇", titulo: "Pionero",               desc: "Sé uno de los primeros 10 en llegar en el día." },
  { id: 9,  emoji: "🦸‍♂️", titulo: "Héroe Fin de Semana", desc: "Marca tu asistencia un sábado o domingo." },
  { id: 10, emoji: "👑", titulo: "Invencible",            desc: "¡100 días consecutivos sin ninguna tardanza!" },
]

const OBRA_LAT = -12.114859
const OBRA_LON = -77.026540
// Mismo radio que la app Android (RADIO_PERMITIDO_METROS). Antes eran 50 m y la PWA
// rechazaba a gente que la app sí aceptaba.
const RADIO_METROS = 150
/**
 * Colchón máximo que se descuenta por imprecisión del GPS. En iPhone dentro del
 * edificio Safari suele resolver por WiFi/celular con 50-150 m de error, y esa
 * lectura imprecisa marcaba "fuera de la oficina" a quien sí estaba dentro.
 */
const MAX_PRECISION_SLACK_METROS = 100
/** Precisión con la que ya no vale la pena seguir muestreando. */
const PRECISION_OBJETIVO_METROS = 30
/** Ventana de muestreo del GPS antes de quedarnos con la mejor lectura. */
const GPS_MUESTREO_MS = 10000

const HORAS_NOCTURNAS = [
  { hora: 19, label: '7 PM' }, { hora: 20, label: '8 PM' },
  { hora: 21, label: '9 PM' }, { hora: 22, label: '10 PM' },
  { hora: 23, label: '11 PM' },
]

const LIMA_TZ = 'America/Lima'
const SUPPORTDEV_PACKAGE = 'com.ruag.supportdev'
const SUPPORTDEV_PLAY_URL = `https://play.google.com/store/apps/details?id=${SUPPORTDEV_PACKAGE}`
const PENDING_ATTENDANCE_KEY = 'RUAG_PENDING_ATTENDANCE'
const PROFILE_PHOTO_DATA_KEY = 'RUAG_PROFILE_PHOTO_DATA'
const BIRTHDAY_PROMPT_SNOOZE_KEY = 'RUAG_BIRTHDAY_PROMPT_SNOOZE_UNTIL'
const BIRTHDAY_PROMPT_LEGACY_SKIP_KEY = 'RUAG_BIRTHDAY_PROMPT_SKIPPED'
const BIRTHDAY_PROMPT_SNOOZE_MS = 2 * 60 * 1000
const WORKER_PUSH_PERMISSION_PROMPTED_KEY = 'RUAG_WORKER_PUSH_PERMISSION_PROMPTED'

// ─── Utils ────────────────────────────────────────────────────────────────────

// FIX: localStorage con manejo de errores para Safari en modo privado
const store = (() => {
  try {
    return {
      get:    (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
      set:    (k: string, v: string) => { try { localStorage.setItem(k, v) } catch {} },
      remove: (k: string) => { try { localStorage.removeItem(k) } catch {} },
    }
  } catch {
    return { get: () => null, set: () => {}, remove: () => {} }
  }
})()

const shouldShowBirthdayPrompt = (fechaCumpleanos?: string | null) => {
  const snoozeUntil = Number(store.get(BIRTHDAY_PROMPT_SNOOZE_KEY) || '0')
  return !fechaCumpleanos && Date.now() >= (Number.isFinite(snoozeUntil) ? snoozeUntil : 0)
}

const readPendingAttendance = (): PendingAttendance | null => {
  try {
    const raw = store.get(PENDING_ATTENDANCE_KEY)
    return raw ? JSON.parse(raw) as PendingAttendance : null
  } catch {
    return null
  }
}

const writePendingAttendance = (item: PendingAttendance) => {
  store.set(PENDING_ATTENDANCE_KEY, JSON.stringify(item))
}

const clearPendingAttendance = () => {
  store.remove(PENDING_ATTENDANCE_KEY)
}

const isNetworkError = (err: any) => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  const text = `${err?.message ?? ''} ${err?.name ?? ''}`.toLowerCase()
  return text.includes('failed to fetch') || text.includes('network') || text.includes('load failed') || text.includes('fetch')
}

const cacheProfilePhoto = async (url?: string | null) => {
  if (!url || url.startsWith('data:')) return
  try {
    const response = await fetch(url, { cache: 'force-cache' })
    if (!response.ok) return
    const blob = await response.blob()
    const reader = new FileReader()
    reader.onloadend = () => {
      if (typeof reader.result === 'string') store.set(PROFILE_PHOTO_DATA_KEY, reader.result)
    }
    reader.readAsDataURL(blob)
  } catch {
    // Offline cache is best-effort; initials remain as fallback.
  }
}

const calcularDistancia = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371e3
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/**
 * Toma la MEJOR lectura del GPS, no la primera.
 *
 * getCurrentPosition en iOS devuelve de inmediato una posición aproximada por
 * WiFi/celular (60-150 m de error) y solo despues afina con GPS. Con watchPosition
 * nos quedamos con la lectura mas precisa de la ventana, y cortamos antes si ya
 * es buena o si el trabajador ya está claramente dentro de la oficina.
 *
 * Con `precisa: false` resuelve con la primera lectura: sirve para los flujos que
 * solo adjuntan las coordenadas en la nota y no deben hacer esperar al trabajador.
 */
const obtenerUbicacion = ({ precisa = true }: { precisa?: boolean } = {}): Promise<GeolocationPosition> =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('GPS no disponible en este dispositivo.'))
      return
    }

    let mejor: GeolocationPosition | null = null
    let watchId: number | null = null
    let timer: ReturnType<typeof setTimeout> | null = null

    const cerrar = () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId)
      if (timer !== null) clearTimeout(timer)
      watchId = null
      timer = null
    }

    const terminar = () => {
      cerrar()
      if (mejor) resolve(mejor)
      else reject(Object.assign(new Error('GPS tardó demasiado'), { code: 3 }))
    }

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!mejor || pos.coords.accuracy < mejor.coords.accuracy) mejor = pos
        if (!precisa) { terminar(); return }
        const dist = calcularDistancia(pos.coords.latitude, pos.coords.longitude, OBRA_LAT, OBRA_LON)
        const yaSabemosSuficiente =
          pos.coords.accuracy <= PRECISION_OBJETIVO_METROS ||
          dist + pos.coords.accuracy <= RADIO_METROS
        if (yaSabemosSuficiente) terminar()
      },
      (err) => {
        // Permiso denegado o GPS apagado: no hay nada que esperar.
        if (!mejor) {
          cerrar()
          reject(err)
        }
      },
      { enableHighAccuracy: true, timeout: GPS_MUESTREO_MS, maximumAge: 0 },
    )

    timer = setTimeout(terminar, GPS_MUESTREO_MS)
  })

type ChequeoUbicacion = { dist: number; accuracy: number; dentro: boolean }

/**
 * Decide si la lectura cae dentro de la oficina descontando el error del propio GPS:
 * a 64 m con ±80 m de precisión el trabajador puede perfectamente estar dentro.
 * El colchón se limita a MAX_PRECISION_SLACK_METROS para que una lectura basura
 * (±2 km) no valide a alguien que está al otro lado de la ciudad.
 */
const chequearUbicacionOficina = (pos: GeolocationPosition): ChequeoUbicacion => {
  const dist = calcularDistancia(pos.coords.latitude, pos.coords.longitude, OBRA_LAT, OBRA_LON)
  const accuracy = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 0
  const slack = Math.min(Math.max(accuracy, 0), MAX_PRECISION_SLACK_METROS)
  return { dist, accuracy, dentro: dist - slack <= RADIO_METROS }
}

const getInitials = (name: string) => {
  const words = name.trim().split(' ').filter(Boolean)
  if (words.length === 1) return words[0].substring(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

const num = (value: number | string | null | undefined) => {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

const normalizeStatus = (value?: string | null) => String(value ?? '').toLowerCase()

const toDateAtNoon = (value: string) => new Date(value.includes('T') ? value : `${value}T12:00:00`)
const overlapsVacationYear = (item: VacacionSolicitud, year: number) =>
  toDateAtNoon(item.fecha_inicio) <= new Date(Date.UTC(year, 11, 31, 12)) &&
  toDateAtNoon(item.fecha_fin) >= new Date(Date.UTC(year, 0, 1, 12))

const formatShortDate = (value: string) => format(toDateAtNoon(value), 'dd MMM yyyy', { locale: es })

const todayKey = () => format(new Date(), 'yyyy-MM-dd')

const vacationRenewalCredit = (saldo: VacacionesSaldo | null) => {
  if (!saldo?.fecha_vencimiento || saldo.fecha_vencimiento > todayKey()) return 0
  const configured = num(saldo.vacaciones_por_vencer)
  if (configured > 0) return configured
  const appliedPeriod = saldo.vacaciones_pendientes_periodo == null ? 0 : num(saldo.vacaciones_pendientes_periodo)
  const inferred = appliedPeriod - num(saldo.dias_pendientes)
  return inferred > 0 ? inferred : 30
}

// ── Sync con el cálculo del dashboard (Control estilo Excel) ────────────────
// Replica de "derived" en app/vacaciones/page.tsx para que las cifras coincidan.
const vacationRenewalAmount = (saldo: VacacionesSaldo | null) => {
  if (!saldo?.fecha_vencimiento || num(saldo.renovaciones_aplicadas) > 0) return 0
  const configured = num(saldo.vacaciones_por_vencer)
  return configured > 0 ? configured : 30
}
const vacationRenewalDue = (saldo: VacacionesSaldo | null) =>
  Boolean(saldo?.fecha_vencimiento && saldo.fecha_vencimiento <= todayKey() && vacationRenewalAmount(saldo) > 0)

function overlapVacationDaysInMonth(item: VacacionSolicitud, year: number, monthIndex: number) {
  const start = toDateAtNoon(item.fecha_inicio)
  const end = toDateAtNoon(item.fecha_fin)
  const monthStart = new Date(Date.UTC(year, monthIndex, 1, 12))
  const monthEnd = new Date(Date.UTC(year, monthIndex + 1, 0, 12))
  const overlapStart = start > monthStart ? start : monthStart
  const overlapEnd = end < monthEnd ? end : monthEnd
  if (overlapStart > overlapEnd) return 0
  return Math.floor((overlapEnd.getTime() - overlapStart.getTime()) / 86400000) + 1
}

function derivedVacationBalances(saldo: VacacionesSaldo | null, solicitudes: VacacionSolicitud[]) {
  if (!saldo) return { periodosAnteriores: 0, pendientesPeriodo: 0, gozados: 0, porVencer: 0 }
  const year = num(saldo.periodo) || new Date().getFullYear()
  const approvedRequests = solicitudes.filter((item) => normalizeStatus(item.estado) === 'aprobada' && overlapsVacationYear(item, year))
  const amount = vacationRenewalAmount(saldo)
  const isDue = vacationRenewalDue(saldo)
  const visibleGozados = VACATION_MONTH_KEYS.reduce((sum, key, monthIndex) => {
    const imported = num(saldo[key])
    const approved = approvedRequests.reduce((acc, item) => acc + overlapVacationDaysInMonth(item, year, monthIndex), 0)
    return sum + Math.max(imported + approved, 0)
  }, 0)
  const periodosAnteriores = num(saldo.saldo_arrastre)
  const pendientesPrev = periodosAnteriores - visibleGozados
  const porVencer = isDue ? 0 : amount
  const renewalCredit = vacationRenewalCredit(saldo)
  const pendingBase = pendientesPrev + renewalCredit
  const pendientesPeriodo = Math.max(pendingBase, 0)
  return { periodosAnteriores, pendientesPeriodo, gozados: visibleGozados, porVencer }
}

const formatDateTimeLabel = (value?: string | null) => {
  if (!value) return '--'
  try {
    return new Intl.DateTimeFormat('es-PE', {
      timeZone: LIMA_TZ,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(value))
  } catch {
    return value
  }
}

const formatTimeLima = (value?: string | null) => {
  if (!value) return '--:--'
  try {
    return new Intl.DateTimeFormat('es-PE', {
      timeZone: LIMA_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(value))
  } catch {
    return '--:--'
  }
}

// ─── Cumpleaños ─────────────────────────────────────────────────────────────
const birthdayInfo = (fecha: string, today = new Date()) => {
  const [year, month, day] = fecha.split('-').map(Number)
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  let next = new Date(today.getFullYear(), (month || 1) - 1, day || 1)
  if (next < todayMid) next = new Date(today.getFullYear() + 1, (month || 1) - 1, day || 1)
  const daysUntil = Math.round((next.getTime() - todayMid.getTime()) / 86400000)
  const turningAge = year ? next.getFullYear() - year : null
  return { next, daysUntil, turningAge, isToday: daysUntil === 0 }
}

const formatBirthdayDate = (fecha: string) => {
  try {
    const [, month, day] = fecha.split('-').map(Number)
    return format(new Date(2000, (month || 1) - 1, day || 1), "d 'de' MMMM", { locale: es })
  } catch {
    return fecha
  }
}

const formatVacationRangeLabel = (start: string, end: string) => {
  try {
    return `${format(toDateAtNoon(start), 'd MMM', { locale: es })} al ${format(toDateAtNoon(end), 'd MMM', { locale: es })}`
  } catch {
    return `${start} al ${end}`
  }
}

/**
 * Soporte → app SupportDev.
 * En Android: intent:// abre la app si está instalada; si no, el propio navegador
 * redirige al Play Store vía browser_fallback_url.
 * En iPhone/escritorio no existe la app (SupportDev es solo Android): se abre la
 * ficha del Play Store, que es lo único disponible.
 */
const abrirSupportDev = () => {
  const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)

  if (isAndroid) {
    const fallback = encodeURIComponent(SUPPORTDEV_PLAY_URL)
    window.location.href =
      `intent://#Intent;package=${SUPPORTDEV_PACKAGE};S.browser_fallback_url=${fallback};end`
    return
  }

  window.open(SUPPORTDEV_PLAY_URL, '_blank', 'noopener,noreferrer')
}

// ─── Logros helpers ───────────────────────────────────────────────────────────

const desbloquearLogro = async (dni: string, logroId: number): Promise<boolean> => {
  try {
    const { data: existente } = await supabase.from('logros_usuarios')
      .select('logro_id').eq('dni', dni).eq('logro_id', logroId).maybeSingle()
    if (existente) return false
    const { error } = await supabase.from('logros_usuarios').insert({ dni, logro_id: logroId })
    return !error
  } catch { return false }
}

const evaluarLogrosIngreso = async (dni: string, h: number, m: number): Promise<number[]> => {
  const nuevos: number[] = []
  try {
    const hoy = format(new Date(), 'yyyy-MM-dd')
    const dow = new Date().getDay()

    // Logro 8: Pionero
    const { count } = await supabase.from('registro_asistencias')
      .select('*', { count: 'exact', head: true }).eq('fecha', hoy)
    if ((count || 0) <= 10 && await desbloquearLogro(dni, 8)) nuevos.push(8)

    // Logro 2: Madrugador
    if ((h + m / 60) <= 8.5 && await desbloquearLogro(dni, 2)) nuevos.push(2)

    // Logro 9: Fin de semana
    if ((dow === 0 || dow === 6) && await desbloquearLogro(dni, 9)) nuevos.push(9)

    // Historial para logros largos
    const { data: hist } = await supabase.from('registro_asistencias')
      .select('fecha, estado_ingreso').eq('dni', dni).order('fecha', { ascending: false }).limit(100)

    if (hist && hist.length >= 5 && hist.slice(0, 5).every((a: { estado_ingreso: string }) => a.estado_ingreso === 'PUNTUAL'))
      if (await desbloquearLogro(dni, 1)) nuevos.push(1)

    if (hist && hist.length >= 30) {
      let racha = 1
      for (let i = 0; i < hist.length - 1; i++) {
        if (differenceInDays(parseISO(hist[i].fecha), parseISO(hist[i + 1].fecha)) === 1) {
          racha++; if (racha >= 30) break
        } else break
      }
      if (racha >= 30 && await desbloquearLogro(dni, 4)) nuevos.push(4)
    }

    if (hist && hist.length === 100 && hist.every((a: { estado_ingreso: string }) => a.estado_ingreso === 'PUNTUAL'))
      if (await desbloquearLogro(dni, 10)) nuevos.push(10)

  } catch (e) { console.error('Logros ingreso:', e) }
  return nuevos
}

const evaluarLogrosSalida = async (dni: string, pais?: string | null): Promise<number[]> => {
  const nuevos: number[] = []
  try {
    if (localHourMinute(pais).hour >= 19 && await desbloquearLogro(dni, 6)) nuevos.push(6)
    const { count } = await supabase.from('registro_asistencias')
      .select('*', { count: 'exact', head: true }).eq('dni', dni).not('notas', 'is', null)
    if ((count || 0) >= 3 && await desbloquearLogro(dni, 5)) nuevos.push(5)
  } catch (e) { console.error('Logros salida:', e) }
  return nuevos
}

// ─── Sub-components ───────────────────────────────────────────────────────────

/** Barra superior común de las pantallas del trabajador (cancela el padding del panel). */
function ScreenTopBar({ title, subtitle, icon, onBack, right }: {
  title: string
  subtitle?: string
  icon: React.ReactNode
  onBack: () => void
  right?: React.ReactNode
}) {
  return (
    <div
      className="-mx-5 -mt-[calc(env(safe-area-inset-top)+16px)] mb-5 flex items-center gap-3 border-b pl-1 pr-4 pb-2.5 pt-[calc(env(safe-area-inset-top)+6px)]"
      style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
    >
      <button onClick={onBack} aria-label="Volver" className="w-11 h-11 rounded-full flex items-center justify-center shrink-0" style={{ color: 'var(--text-1)' }}>
        <ChevronLeft size={24} />
      </button>
      <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'var(--blue-light)', color: 'var(--blue)' }}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="text-lg font-semibold leading-tight truncate" style={{ color: 'var(--text-1)' }}>{title}</h3>
        {subtitle && <p className="text-xs truncate" style={{ color: 'var(--text-2)' }}>{subtitle}</p>}
      </div>
      {right}
    </div>
  )
}

/** Botón de menú (arriba a la izquierda, junto al saludo) igual al de la app Android. */
function MenuButton({ onClick, alert }: { onClick: () => void; alert?: 'amber' | 'red' | null }) {
  return (
    <motion.button
      onClick={onClick}
      aria-label="Abrir menú"
      className="relative w-12 h-12 rounded-2xl flex items-center justify-center border shrink-0"
      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-1)' }}
      whileTap={{ scale: 0.94 }}
    >
      <Menu size={24} />
      {alert && (
        <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full border-2"
          style={{ background: alert === 'amber' ? 'var(--amber)' : 'var(--red)', borderColor: 'var(--surface)' }} />
      )}
    </motion.button>
  )
}

/** "JORGAN CÉSAR NEYRA" -> "Jorgan" */
const primerNombre = (nombre?: string | null) => {
  const n = (nombre ?? '').trim().split(/\s+/)[0] ?? ''
  return n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : ''
}

const LOGRO_ICONS: Record<number, React.ReactNode> = {
  1: <Timer size={24} />, 2: <Sun size={24} />, 3: <Camera size={24} />, 4: <Flame size={24} />,
  5: <MessageCircle size={24} />, 6: <Moon size={24} />, 7: <Zap size={24} />, 8: <Medal size={24} />,
  9: <PartyPopper size={24} />, 10: <Crown size={24} />,
}

function SheetOverlay({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-50 flex items-end justify-center"
        style={{ background: 'rgba(30,27,75,0.45)', backdropFilter: 'blur(8px)' }}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}

function WorkerInfoScreen({
  title,
  subtitle,
  icon,
  items,
  onClose,
}: {
  title: string
  subtitle: string
  icon: React.ReactNode
  items: [string, string][]
  onClose: () => void
}) {
  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-stretch justify-center"
      style={{ background: 'rgba(15,23,42,0.42)' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="w-full max-w-lg p-5 pt-[calc(env(safe-area-inset-top)+16px)] pb-[calc(env(safe-area-inset-bottom)+24px)] flex flex-col"
        style={{ background: 'var(--bg)', minHeight: '100vh' }}
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 36 }}
        onClick={(event) => event.stopPropagation()}
      >
        <ScreenTopBar title={title} subtitle={subtitle} icon={icon} onBack={onClose} />

        <div className="overflow-y-auto scrollbar-hide flex-1 space-y-3">
          {items.map(([itemTitle, description], index) => {
            const [version, ...rest] = itemTitle.split(' - ')
            return (
              <motion.article
                key={itemTitle}
                className="rounded-2xl border p-4 flex gap-3"
                style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.04 }}
              >
                <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'var(--blue-light)', color: 'var(--blue)' }}>
                  <Megaphone size={19} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] font-semibold" style={{ color: 'var(--blue)' }}>{rest.length ? version : ''}</span>
                  <span className="block text-[15px] font-semibold" style={{ color: 'var(--text-1)' }}>{rest.length ? rest.join(' - ') : itemTitle}</span>
                  <span className="block text-[13px] mt-1 leading-relaxed" style={{ color: 'var(--text-2)' }}>{description}</span>
                </span>
              </motion.article>
            )
          })}
        </div>
      </motion.div>
    </motion.div>
  )
}

function BirthdaysScreen({ myDni, onClose }: { myDni?: string | null; onClose: () => void }) {
  const [loading, setLoading] = useState(true)
  const [people, setPeople] = useState<BirthdayPerson[]>([])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const { data } = await supabase
          .from('fotocheck_perfiles')
          .select('dni, nombres_completos, area, foto_url, fecha_cumpleanos')
          .not('fecha_cumpleanos', 'is', null)
        if (!active) return
        const list = (data ?? [])
          .filter((row: any) => !isInactiveArea(row.area) && row.fecha_cumpleanos)
          .map((row: any) => ({ dni: row.dni, nombres: row.nombres_completos, area: getVisibleArea(row.area), foto_url: row.foto_url || '', fecha: String(row.fecha_cumpleanos).slice(0, 10) }))
        setPeople(list)
      } catch {
        // silencioso: lista vacia
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  }, [])

  const ordered = people
    .map((p) => ({ ...p, info: birthdayInfo(p.fecha) }))
    .sort((a, b) => a.info.daysUntil - b.info.daysUntil)
  const todayList = ordered.filter((p) => p.info.isToday)
  const upcomingList = ordered.filter((p) => !p.info.isToday)
  const nextThirtyDays = ordered.filter((p) => p.info.daysUntil <= 30).length

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-stretch justify-center"
      style={{ background: 'rgba(15,23,42,0.42)', backdropFilter: 'blur(10px)' }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="w-full max-w-lg p-5 pt-[calc(env(safe-area-inset-top)+16px)] pb-[calc(env(safe-area-inset-bottom)+24px)] flex flex-col"
        style={{ background: 'var(--bg)', minHeight: '100vh' }}
        initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 36 }}
        onClick={(e) => e.stopPropagation()}
      >
        <ScreenTopBar title="Cumpleaños" subtitle="Próximos y los de hoy" icon={<Cake size={20} />} onBack={onClose} />

        {!loading && ordered.length > 0 && (
          <div className="grid grid-cols-3 gap-2.5 mb-4">
            {[
              ['Hoy', todayList.length, '#EC4899'],
              ['30 dias', nextThirtyDays, '#0EA5E9'],
              ['Total', ordered.length, '#7C3AED'],
            ].map(([label, value, color]) => (
              <motion.div
                key={String(label)}
                className="rounded-2xl border px-3 py-3 text-center"
                style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <p className="text-xl font-bold leading-none" style={{ color: String(color), fontFamily: 'Sora, sans-serif' }}>{value}</p>
                <p className="mt-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>{label}</p>
              </motion.div>
            ))}
          </div>
        )}

        {!loading && ordered[0] && (
          <motion.div
            className="relative overflow-hidden rounded-[30px] border p-4 mb-5"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          >
            {ordered[0].info.isToday && (
              <div className="pointer-events-none absolute inset-0 opacity-75">
                <LottiePlayer src="/lottie/confetti.json" className="w-full h-full" style={{ width: '100%', height: '100%' }} />
              </div>
            )}
            <div className="relative z-10 flex items-center gap-3">
              <div className="w-16 h-16 rounded-3xl overflow-hidden shrink-0 border flex items-center justify-center" style={{ background: 'white', borderColor: '#EC489933' }}>
                <LottiePlayer src={ordered[0].info.isToday ? '/lottie/birthday-gifts.json' : '/lottie/birthday-cake.json'} style={{ width: 58, height: 58 }} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em]" style={{ color: '#DB2777' }}>
                  {ordered[0].info.isToday ? 'Cumpleaños de hoy' : 'Próximo cumpleaños'}
                </p>
                <p className="mt-1 text-base font-bold leading-snug" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>
                  {ordered[0].nombres}{ordered[0].dni === myDni ? ' (tú)' : ''}
                </p>
                <p className="mt-1 text-xs font-bold" style={{ color: 'var(--text-3)' }}>
                  {formatBirthdayDate(ordered[0].fecha)}{ordered[0].info.turningAge ? ` · ${ordered[0].info.turningAge} años` : ''}
                </p>
              </div>
              <div className="rounded-2xl border px-3 py-2 text-center shrink-0" style={{ background: ordered[0].info.isToday ? '#DB2777' : 'var(--surface-2)', borderColor: 'var(--border)' }}>
                <p className="text-lg font-bold leading-none" style={{ color: ordered[0].info.isToday ? 'white' : 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>
                  {ordered[0].info.isToday ? 'HOY' : ordered[0].info.daysUntil}
                </p>
                {!ordered[0].info.isToday && <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>{ordered[0].info.daysUntil === 1 ? 'día' : 'días'}</p>}
              </div>
            </div>
          </motion.div>
        )}

        {todayList.length > 0 && (
          <motion.div
            className="relative overflow-hidden rounded-[30px] border mb-5"
            style={{ background: 'var(--surface)', borderColor: '#EC489955' }}
            initial={{ opacity: 0, scale: 0.94, y: 14 }} animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
          >
            {/* Confetti de fondo */}
            <div className="pointer-events-none absolute inset-0 z-0 opacity-90">
              <LottiePlayer src="/lottie/confetti.json" className="w-full h-full" style={{ width: '100%', height: '100%' }} />
            </div>

            <div className="relative z-10 p-5">
              <div className="flex items-center gap-2 mb-3" style={{ color: '#DB2777' }}>
                <PartyPopper size={18} />
                <span className="text-xs font-bold uppercase tracking-[0.16em]">
                  {todayList.some((p) => p.dni === myDni) ? '¡Hoy es tu cumpleaños!' : '¡Hoy cumple!'}
                </span>
              </div>

              {/* Pastel + regalos animados */}
              <div className="flex items-center justify-center gap-2 mb-1">
                <LottiePlayer src="/lottie/birthday-cake.json" style={{ width: 120, height: 120 }} />
                <LottiePlayer src="/lottie/birthday-gifts.json" style={{ width: 96, height: 96 }} />
              </div>

              <div className="space-y-2.5">
                {todayList.map((p) => (
                  <motion.div
                    key={p.dni}
                    className="flex items-center gap-3 rounded-2xl p-2.5"
                    style={{ background: 'rgba(255,255,255,0.72)', border: '1px solid #EC489933' }}
                    initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                  >
                    <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 ring-2" style={{ background: 'var(--blue-light)', boxShadow: '0 0 0 3px #EC489922' }}>
                      {p.foto_url ? <img src={p.foto_url} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-sm font-bold" style={{ color: 'var(--blue)' }}>{getInitials(p.nombres)}</div>}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>{p.nombres}{p.dni === myDni ? ' (tú)' : ''}</p>
                      <p className="text-xs font-bold" style={{ color: '#DB2777' }}>{p.info.turningAge ? `Cumple ${p.info.turningAge} años hoy 🎂` : '¡Feliz cumpleaños! 🎂'}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>
          </motion.div>
        )}

        <div className="overflow-y-auto scrollbar-hide flex-1 space-y-3 pr-1">
          {loading ? (
            <div className="flex items-center justify-center py-16"><Loader2 className="animate-spin" size={26} style={{ color: '#DB2777' }} /></div>
          ) : ordered.length === 0 ? (
            <div className="rounded-[24px] border border-dashed p-8 text-center" style={{ borderColor: 'var(--border-2)' }}>
              <Cake size={32} className="mx-auto mb-3" style={{ color: 'var(--text-3)' }} />
              <p className="text-sm font-bold" style={{ color: 'var(--text-3)' }}>Aún no hay cumpleaños registrados. Agrega tu fecha desde el menú.</p>
            </div>
          ) : upcomingList.map((p, index) => (
            <motion.article
              key={p.dni}
              className="rounded-[24px] border p-4 flex items-center gap-3"
              style={{ background: 'rgba(255,255,255,0.92)', borderColor: 'var(--border)', boxShadow: '0 14px 30px rgba(15,23,42,0.06)' }}
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * 0.04, 0.4) }}
            >
              <div className="w-12 h-12 rounded-full overflow-hidden shrink-0" style={{ background: 'var(--blue-light)' }}>
                {p.foto_url ? <img src={p.foto_url} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-sm font-bold" style={{ color: 'var(--blue)' }}>{getInitials(p.nombres)}</div>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>{p.nombres}{p.dni === myDni ? ' (tú)' : ''}</p>
                <p className="text-xs font-bold mt-0.5 flex items-center gap-1.5" style={{ color: 'var(--text-3)' }}>
                  <Gift size={12} style={{ color: '#DB2777' }} /> {formatBirthdayDate(p.fecha)}{p.info.turningAge ? ` · ${p.info.turningAge} años` : ''}
                </p>
              </div>
              <div className="text-right shrink-0">
                {p.info.isToday ? (
                  <span className="px-3 py-1.5 rounded-full text-[11px] font-bold" style={{ background: '#DB2777', color: 'white' }}>¡HOY!</span>
                ) : (
                  <>
                    <p className="text-lg font-bold leading-none" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>{p.info.daysUntil}</p>
                    <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>{p.info.daysUntil === 1 ? 'día' : 'días'}</p>
                  </>
                )}
              </div>
            </motion.article>
          ))}
        </div>
      </motion.div>
    </motion.div>
  )
}

function ProfileEditorModal({
  open,
  perfil,
  photoSrc,
  uploading,
  saving,
  onPickPhoto,
  onClose,
  onSave,
}: {
  open: boolean
  perfil: Perfil
  photoSrc?: string | null
  uploading: boolean
  saving: boolean
  onPickPhoto: () => void
  onClose: () => void
  onSave: (next: { dni: string; nombres: string; area: string; empresa: string | null; pais: string | null; fecha_cumpleanos: string | null }) => void
}) {
  const [dni, setDni] = useState(perfil.dni)
  const [nombres, setNombres] = useState(perfil.nombres)
  const [area, setArea] = useState(perfil.area)
  const [empresa, setEmpresa] = useState(perfil.empresa ?? '')
  const [pais, setPais] = useState(perfil.pais ?? DEFAULT_COUNTRY)
  const [birthday, setBirthday] = useState(perfil.fecha_cumpleanos?.slice(0, 10) ?? '')

  useEffect(() => {
    if (!open) return
    setDni(perfil.dni)
    setNombres(perfil.nombres)
    setArea(perfil.area)
    setEmpresa(perfil.empresa ?? '')
    setPais(perfil.pais ?? DEFAULT_COUNTRY)
    setBirthday(perfil.fecha_cumpleanos?.slice(0, 10) ?? '')
  }, [open, perfil.dni, perfil.nombres, perfil.area, perfil.empresa, perfil.pais, perfil.fecha_cumpleanos])

  if (!open) return null
  const busy = uploading || saving
  const areaOptions = area && !AREAS_LIST.includes(area) ? [area, ...AREAS_LIST] : AREAS_LIST

  return (
    <motion.div
      className="fixed inset-0 z-[90] flex items-center justify-center p-5"
      style={{ background: 'rgba(15,23,42,0.46)', backdropFilter: 'blur(12px)' }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={() => { if (!busy) onClose() }}
    >
      <motion.div
        className="w-full max-w-md rounded-[2rem] p-6 relative overflow-hidden"
        style={{ background: 'var(--surface)', border: '1.5px solid var(--border)', boxShadow: 'var(--shadow-lg)' }}
        initial={{ scale: 0.92, y: 16 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.92, y: 16 }}
        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
        onClick={(event) => event.stopPropagation()}
      >
        <motion.div
          className="absolute inset-x-0 top-0 h-40 pointer-events-none"
          style={{ background: 'linear-gradient(135deg, #0F172A, #1E293B)' }}
          animate={{ backgroundPosition: ['0% 50%', '100% 50%', '0% 50%'] }}
          transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.div
          className="absolute -right-10 top-6 h-32 w-32 rounded-full pointer-events-none"
          style={{ background: 'rgba(255,255,255,0.18)', filter: 'blur(18px)' }}
          animate={{ scale: [0.92, 1.08, 0.92], opacity: [0.65, 0.95, 0.65] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
        />
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="absolute right-4 top-4 z-20 w-10 h-10 rounded-2xl border flex items-center justify-center"
          style={{ background: 'rgba(255,255,255,0.9)', borderColor: 'rgba(255,255,255,0.55)', color: '#0F172A' }}
        >
          <X size={18} />
        </button>

        <div className="relative z-10 flex flex-col items-center text-center">
          <motion.div
            className="absolute top-2 h-28 w-28 rounded-full"
            style={{ background: 'rgba(255,255,255,0.16)', filter: 'blur(10px)' }}
            animate={{ scale: [0.95, 1.08, 0.95] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          />
          <div className="relative w-24 h-24 rounded-full overflow-hidden border-4 mb-3 shadow-xl" style={{ background: 'rgba(255,255,255,0.18)', borderColor: 'rgba(255,255,255,0.82)' }}>
            {photoSrc ? <img src={photoSrc} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-xl font-bold" style={{ color: 'var(--blue)' }}>{getInitials(perfil.nombres)}</div>}
            {uploading && (
              <div className="absolute inset-0 flex items-center justify-center" style={{ background: 'rgba(15,23,42,0.42)' }}>
                <Loader2 className="animate-spin text-white" size={26} />
              </div>
            )}
          </div>
          <p className="text-xl font-bold" style={{ color: 'white', fontFamily: 'Sora, sans-serif' }}>Editar fotocheck</p>
          <p className="text-xs font-semibold mt-1" style={{ color: 'rgba(255,255,255,0.82)' }}>Foto, nombre, DNI, área, empresa y cumpleaños</p>
        </div>

        <button
          type="button"
          onClick={onPickPhoto}
          disabled={busy}
          className="relative z-10 w-full mt-8 h-12 rounded-2xl text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50"
          style={{ background: 'var(--blue)' }}
        >
          {uploading ? <Loader2 className="animate-spin" size={18} /> : <Camera size={18} />}
          {uploading ? 'SUBIENDO FOTO...' : 'CAMBIAR FOTO'}
        </button>

        <div className="relative z-10 mt-4 space-y-3">
          <label className="block rounded-2xl border px-4 py-3" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            <span className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-3)' }}>Nombres y apellidos</span>
            <input
              value={nombres}
              onChange={(event) => setNombres(event.target.value.toUpperCase())}
              disabled={busy}
              className="w-full bg-transparent outline-none text-sm font-bold"
              style={{ color: 'var(--text-1)' }}
            />
          </label>

          <label className="block rounded-2xl border px-4 py-3" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            <span className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-3)' }}>DNI</span>
            <input
              value={dni}
              onChange={(event) => setDni(event.target.value.replace(/\D/g, '').slice(0, 12))}
              disabled={busy}
              className="w-full bg-transparent outline-none text-sm font-bold"
              style={{ color: 'var(--text-1)' }}
            />
          </label>

          <label className="block rounded-2xl border px-4 py-3" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            <span className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-3)' }}>Área</span>
            <div className="relative">
              <select
                value={area}
                onChange={(event) => setArea(event.target.value)}
                disabled={busy}
                className="w-full appearance-none bg-transparent outline-none pr-9 text-sm font-bold"
                style={{ color: area ? 'var(--text-1)' : 'var(--text-3)' }}
              >
                <option value="" disabled>Selecciona tu Área</option>
                {areaOptions.map(option => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
              <ChevronDown size={17} className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-3)' }} />
            </div>
          </label>

          <label className="block rounded-2xl border px-4 py-3" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            <span className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-3)' }}>Empresa</span>
            <div className="relative">
              <select
                value={empresa}
                onChange={(event) => setEmpresa(event.target.value)}
                disabled={busy}
                className="w-full appearance-none bg-transparent outline-none pr-9 text-sm font-bold"
                style={{ color: empresa ? 'var(--text-1)' : 'var(--text-3)' }}
              >
                <option value="" disabled>Selecciona tu Empresa</option>
                <option value="RUAG">RUAG</option>
                <option value="ARUG">ARUG</option>
                <option value="CG">CG</option>
              </select>
              <ChevronDown size={17} className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-3)' }} />
            </div>
          </label>

          <label className="block rounded-2xl border px-4 py-3" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            <span className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-3)' }}>
              País (define tu horario)
            </span>
            <div className="relative">
              <select
                value={pais}
                onChange={(event) => setPais(event.target.value)}
                disabled={busy}
                className="w-full appearance-none bg-transparent outline-none pr-9 text-sm font-bold"
                style={{ color: 'var(--text-1)' }}
              >
                {COUNTRIES.map(c => (
                  <option key={c.code} value={c.code}>{c.flag}  {c.name} · {c.hint}</option>
                ))}
              </select>
              <ChevronDown size={17} className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-3)' }} />
            </div>
          </label>

          <label className="block rounded-2xl border px-4 py-3" style={{ background: 'var(--surface-2)', borderColor: birthday ? 'rgba(236,72,153,0.32)' : 'var(--border)' }}>
            <span className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--text-3)' }}>Cumpleaños</span>
            <div className="flex items-center gap-2">
              <Cake size={16} style={{ color: '#DB2777' }} />
              <input
                type="date"
                value={birthday}
                onChange={(event) => setBirthday(event.target.value)}
                disabled={busy}
                className="min-w-0 flex-1 bg-transparent outline-none text-sm font-bold"
                style={{ color: 'var(--text-1)' }}
              />
              {birthday && (
                <button type="button" onClick={() => setBirthday('')} disabled={busy} className="w-7 h-7 rounded-xl flex items-center justify-center" style={{ background: 'var(--surface)' }}>
                  <X size={14} />
                </button>
              )}
            </div>
          </label>
        </div>

        <div className="grid grid-cols-[0.9fr_1.1fr] gap-3 mt-5">
          <button type="button" onClick={onClose} disabled={busy} className="h-12 rounded-2xl border font-bold" style={{ borderColor: 'var(--border)', color: 'var(--text-2)' }}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onSave({ dni, nombres, area, empresa: empresa || null, pais: pais || null, fecha_cumpleanos: birthday || null })}
            disabled={busy}
            className="h-12 rounded-2xl text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50"
            style={{ background: 'var(--blue)' }}
          >
            {saving ? <Loader2 className="animate-spin" size={18} /> : null}
            GUARDAR
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}

function BirthdayPromptModal({ open, value, onChange, onSave, onSkip, saving }: {
  open: boolean; value: string; onChange: (v: string) => void; onSave: () => void; onSkip: () => void; saving: boolean
}) {
  const [showCal, setShowCal] = useState(false)
  if (!open) return null
  return (
    <motion.div
      className="fixed inset-0 z-[90] flex items-center justify-center p-5"
      style={{ background: 'rgba(30,27,75,0.5)', backdropFilter: 'blur(12px)' }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={onSkip}
    >
      <motion.div
        className="w-full max-w-sm rounded-3xl p-7 relative overflow-hidden"
        style={{ background: 'var(--surface)', boxShadow: 'var(--shadow-lg)', border: '1.5px solid var(--border)' }}
        initial={{ scale: 0.92, y: 14 }} animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 440, damping: 30 }}
        onClick={e => e.stopPropagation()}
      >
        <div className="absolute -right-12 -top-12 h-32 w-32 rounded-full opacity-30 blur-2xl" style={{ background: '#EC4899' }} />
        <div className="relative z-10 flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-3xl flex items-center justify-center overflow-hidden border mb-4" style={{ background: 'white', borderColor: '#EC489933', boxShadow: '0 18px 40px #EC489922' }}>
            <LottiePlayer src="/lottie/birthday-cake.json" style={{ width: 68, height: 68 }} />
          </div>
          <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-[0.16em] mb-2" style={{ background: 'rgba(236,72,153,0.12)', color: '#DB2777' }}>Nueva función</span>
          <h3 className="text-xl font-bold" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>Agrega tu fecha de cumpleaños</h3>
          <p className="text-sm font-semibold mt-2 mb-5" style={{ color: 'var(--text-3)' }}>
            Así tu equipo sabrá cuándo celebrarte. Solo se usa para el módulo de cumpleaños 🎂
          </p>
          <button
            type="button"
            onClick={() => setShowCal(true)}
            className="w-full flex items-center justify-center gap-2 px-5 py-4 rounded-2xl outline-none font-semibold"
            style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border-2)', color: value ? 'var(--text-1)' : 'var(--text-3)' }}
          >
            <Cake size={18} style={{ color: '#EC4899' }} />
            {value ? `${formatBirthdayDate(value)} de ${value.split('-')[0]}` : 'Selecciona tu fecha'}
          </button>
          {showCal && (
            <CalendarPicker value={value} onClose={() => setShowCal(false)} onSelect={onChange} />
          )}
          <motion.button
            onClick={onSave}
            disabled={saving || !value}
            className="w-full mt-5 py-4 rounded-2xl font-bold text-white flex items-center justify-center gap-2 disabled:opacity-40"
            style={{ background: 'var(--blue)' }}
            whileTap={{ scale: 0.98 }}
          >
            {saving ? <Loader2 className="animate-spin" size={20} /> : <><Cake size={18} /> GUARDAR</>}
          </motion.button>
          <button onClick={onSkip} disabled={saving} className="mt-3 text-sm font-bold" style={{ color: 'var(--text-3)' }}>
            Más tarde
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}

// Modal de marcación (Obra, Externo, Nocturno, motivo de salida): misma tarjeta para todos.
function MarcacionModal({ open, onClose, busy, icon, tint, tintBg, title, subtitle, actionLabel, actionDisabled, onAction, children }: {
  open: boolean; onClose: () => void; busy: boolean
  icon: React.ReactNode; tint: string; tintBg: string
  title: string; subtitle: string
  actionLabel: string; actionDisabled?: boolean; onAction: () => void
  children: React.ReactNode
}) {
  const close = () => { if (!busy) onClose() }
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(15,23,42,0.45)' }}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={close}
        >
          <motion.div
            role="dialog" aria-modal="true" aria-label={title}
            className="w-full max-w-[420px] rounded-3xl bg-white p-5"
            style={{ boxShadow: '0 24px 60px rgba(15,23,42,0.18)' }}
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 shrink-0 rounded-[14px] flex items-center justify-center" style={{ background: tintBg, color: tint }}>
                {icon}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-semibold leading-tight" style={{ color: 'var(--text-1)' }}>{title}</h3>
                <p className="text-[13px] leading-snug" style={{ color: 'var(--text-2)' }}>{subtitle}</p>
              </div>
              <button onClick={close} disabled={busy} aria-label="Cerrar" className="-mr-2 -mt-2 w-11 h-11 shrink-0 rounded-full flex items-center justify-center" style={{ color: 'var(--text-3)' }}>
                <X size={20} />
              </button>
            </div>
            <div className="mt-[18px]">{children}</div>
            <div className="mt-5 grid grid-cols-[1fr_1.5fr] gap-2.5">
              <button onClick={close} disabled={busy} className="h-[52px] rounded-[14px] border text-sm font-semibold" style={{ borderColor: 'var(--border)', color: 'var(--text-1)' }}>
                Cancelar
              </button>
              <button
                onClick={onAction}
                disabled={busy || actionDisabled}
                className="h-[52px] rounded-[14px] text-sm font-semibold text-white flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.98] transition-transform"
                style={{ background: 'var(--blue)' }}
              >
                {busy ? <Loader2 className="animate-spin" size={20} /> : actionLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function NoteInput({ label, value, onChange, placeholder, disabled }: {
  label: string; value: string; onChange: (v: string) => void; placeholder: string; disabled?: boolean
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold" style={{ color: 'var(--text-1)' }}>{label}</span>
      <textarea
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        rows={3}
        className="w-full rounded-[14px] border px-3.5 py-3 resize-none outline-none text-[15px] leading-[21px] focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
        style={{ background: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--text-1)' }}
      />
    </label>
  )
}

function GpsHint() {
  return (
    <div className="mt-3 flex items-center gap-2.5 rounded-xl px-3 py-2.5" style={{ background: 'var(--blue-light)' }}>
      <LocateFixed size={18} className="shrink-0" style={{ color: 'var(--blue)' }} />
      <span className="text-[13px] leading-snug" style={{ color: 'var(--text-2)' }}>Se registrará tu ubicación GPS y la hora actual.</span>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function EscanerWeb() {
  const router = useRouter()

  // Data
  const [perfil, setPerfil]               = useState<Perfil | null>(null)
  const [asistenciaHoy, setAsistenciaHoy] = useState<Asistencia | null>(null)
  const [unlockedLogros, setUnlockedLogros] = useState<number[]>([])
  const [isLoading, setIsLoading]         = useState(true)

  const [isMarkingExit, setIsMarkingExit] = useState(false)
  const [isOnline, setIsOnline]           = useState(true)
  const [hasPendingOfflineEntry, setHasPendingOfflineEntry] = useState(false)

  // Modals
  const [showLogros, setShowLogros]         = useState(false)
  const [showCalendar, setShowCalendar]     = useState(false)
  const [showVacations, setShowVacations]   = useState(false)
  const [showMedicalLeave, setShowMedicalLeave] = useState(false)
  const [showTour, setShowTour]             = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      if (!localStorage.getItem('TOUR_SEEN')) {
        const t = setTimeout(() => setShowTour(true), 400)
        return () => clearTimeout(t)
      }
    } catch {}
  }, [])

  const [showUpdates, setShowUpdates]       = useState(false)
  const [showSideMenu, setShowSideMenu]     = useState(false)
  const [showBirthdays, setShowBirthdays]   = useState(false)
  const [showBirthdayPrompt, setShowBirthdayPrompt] = useState(false)
  const [birthdayDraft, setBirthdayDraft]   = useState('')
  const [savingBirthday, setSavingBirthday] = useState(false)
  const [showNota, setShowNota]             = useState(false)
  const [showObra, setShowObra]             = useState(false)
  const [showExterno, setShowExterno]       = useState(false)
  const [showNocturno, setShowNocturno]     = useState(false)
  const [achievement, setAchievement]       = useState<LogroItem | null>(null)

  // Note / remote exit
  const [notaTexto, setNotaTexto]         = useState('')
  const [guardando, setGuardando]         = useState(false)
  const [isRemoteExit, setIsRemoteExit]   = useState(false)
  const [currentLatLon, setCurrentLatLon] = useState('')

  // Nocturno
  const [horaSeleccionada, setHoraSeleccionada] = useState<number | null>(null)

  // Calendar
  const [historialMes, setHistorialMes]   = useState<Asistencia[]>([])
  const [feriadosMes, setFeriadosMes]     = useState<Set<string>>(new Set())
  const [targetDate, setTargetDate]       = useState(new Date())
  const [selectedDay, setSelectedDay]     = useState<Asistencia | null>(null)
  const [selectedVacationDay, setSelectedVacationDay] = useState<VacationCalendarDay | null>(null)
  const [loadingCal, setLoadingCal]       = useState(false)

  // Vacations
  const [vacacionesSaldo, setVacacionesSaldo] = useState<VacacionesSaldo | null>(null)
  const [vacacionesSolicitudes, setVacacionesSolicitudes] = useState<VacacionSolicitud[]>([])
  const [loadingVacaciones, setLoadingVacaciones] = useState(false)
  const [vacacionesError, setVacacionesError] = useState<string | null>(null)
  const [vacationStart, setVacationStart] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [vacationEnd, setVacationEnd] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [vacationComment, setVacationComment] = useState('')
  const [submittingVacation, setSubmittingVacation] = useState(false)
  const knownVacationStatusesRef = useRef<Record<string, string>>({})

  // Medical leave
  const [medicalStart, setMedicalStart] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [medicalEnd, setMedicalEnd] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [medicalComment, setMedicalComment] = useState('')
  const [medicalFiles, setMedicalFiles] = useState<File[]>([])
  const [medicalRequests, setMedicalRequests] = useState<MedicalLeaveRequest[]>([])
  const [loadingMedical, setLoadingMedical] = useState(false)
  const [submittingMedical, setSubmittingMedical] = useState(false)

  // Photo
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [showProfileEditor, setShowProfileEditor] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const medicalCameraRef = useRef<HTMLInputElement>(null)
  const medicalGalleryRef = useRef<HTMLInputElement>(null)
  const drawerP = useMotionValue(0)
  const drawerX = useTransform(drawerP, (v) => `${(v - 1) * 100}%`)
  const drawerVisibility = useTransform(drawerP, (v) => (v > 0 ? 'visible' : 'hidden'))
  const drawerDrag = useRef<{ x: number; y: number; lastX: number; dir: number; w: number; p0: number; axis: 'x' | 'y' | null } | null>(null)
  useEffect(() => {
    const c = animateMotion(drawerP, showSideMenu ? 1 : 0, { type: 'spring', stiffness: 400, damping: 40 })
    return () => c.stop()
  }, [showSideMenu, drawerP])

  const openFeature = (feature: WorkerFeature) => {
    setShowSideMenu(false)
    if (feature === 'logros') setShowLogros(true)
    if (feature === 'calendar') setShowCalendar(true)
    if (feature === 'vacations') setShowVacations(true)
    if (feature === 'medical') setShowMedicalLeave(true)
    if (feature === 'ranking') router.push('/ranking')
    if (feature === 'rankingLate') router.push('/ranking?type=tardanza')
    if (feature === 'profile') setShowProfileEditor(true)
    if (feature === 'tour') setShowTour(true)
    if (feature === 'updates') setShowUpdates(true)
    if (feature === 'birthdays') setShowBirthdays(true)
    if (feature === 'support') abrirSupportDev()
    if (feature === 'rrhh') {
      const phone = '51987834538'
      const text = encodeURIComponent(`Hola RRHH, soy ${perfil?.nombres ?? ''} DNI ${perfil?.dni ?? ''}. Necesito ayuda.`)
      window.open(`https://wa.me/${phone}?text=${text}`, '_blank')
    }
  }

  const saveBirthday = async () => {
    if (!perfil || !birthdayDraft) return
    setSavingBirthday(true)
    try {
      const { error } = await supabase.from('fotocheck_perfiles').update({ fecha_cumpleanos: birthdayDraft }).eq('dni', perfil.dni)
      if (error) throw error
      setPerfil({ ...perfil, fecha_cumpleanos: birthdayDraft })
      setShowBirthdayPrompt(false)
      store.remove(BIRTHDAY_PROMPT_SNOOZE_KEY)
      store.remove(BIRTHDAY_PROMPT_LEGACY_SKIP_KEY)
      toast.success('¡Fecha de cumpleaños guardada! 🎂')
      // Activa el aviso push del cumpleaños (pide permiso si hace falta).
      void ensureBirthdayPush(perfil.dni, true)
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo guardar tu cumpleaños')
    } finally {
      setSavingBirthday(false)
    }
  }

  const skipBirthdayPrompt = () => {
    if (savingBirthday) return
    setShowBirthdayPrompt(false)
    store.set(BIRTHDAY_PROMPT_SNOOZE_KEY, String(Date.now() + BIRTHDAY_PROMPT_SNOOZE_MS))
    store.remove(BIRTHDAY_PROMPT_LEGACY_SKIP_KEY)
  }

  const cargarVacaciones = async (dniArg?: string | null, withLoader = true) => {
    const targetDni = dniArg ?? perfil?.dni
    if (!targetDni) return

    if (withLoader) setLoadingVacaciones(true)
    setVacacionesError(null)

    try {
      try {
        await supabase.rpc('procesar_vencimientos_vacaciones')
      } catch {
        // optional
      }

      const [saldoRes, solicitudesRes] = await Promise.all([
        supabase
          .from('vacaciones_saldos')
          .select('*')
          .eq('dni', targetDni)
          .order('periodo', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('vacaciones_solicitudes')
          .select('*')
          .eq('dni', targetDni)
          .order('created_at', { ascending: false }),
      ])

      if (saldoRes.error) throw saldoRes.error
      if (solicitudesRes.error) throw solicitudesRes.error

      const solicitudes = (solicitudesRes.data ?? []) as VacacionSolicitud[]
      setVacacionesSaldo((saldoRes.data ?? null) as VacacionesSaldo | null)
      setVacacionesSolicitudes(solicitudes)
      knownVacationStatusesRef.current = solicitudes.reduce<Record<string, string>>((acc, item) => {
        acc[item.id] = normalizeStatus(item.estado)
        return acc
      }, {})
    } catch (err: any) {
      setVacacionesError(err?.message || 'No se pudieron cargar tus vacaciones.')
    } finally {
      if (withLoader) setLoadingVacaciones(false)
    }
  }

  const getApprovedVacationRequestsForDay = (dateKey: string) =>
    vacacionesSolicitudes.filter((item) =>
      normalizeStatus(item.estado) === 'aprobada' &&
      item.fecha_inicio <= dateKey &&
      item.fecha_fin >= dateKey
    )

  const handleSolicitarVacaciones = async () => {
    if (!perfil) return

    const diasSolicitados = differenceInDays(toDateAtNoon(vacationEnd), toDateAtNoon(vacationStart)) + 1
    if (diasSolicitados <= 0) {
      toast.error('Selecciona un rango valido.')
      return
    }

    setSubmittingVacation(true)
    try {
      const { error } = await supabase.from('vacaciones_solicitudes').insert({
        dni: perfil.dni,
        trabajador_nombre: vacacionesSaldo?.trabajador_nombre || perfil.nombres,
        area: vacacionesSaldo?.area || perfil.area,
        fecha_inicio: vacationStart,
        fecha_fin: vacationEnd,
        dias_solicitados: diasSolicitados,
        comentario: vacationComment.trim() || null,
      })

      if (error) throw error

      toast.success('Solicitud registrada correctamente.')
      setVacationComment('')
      setVacationStart(format(new Date(), 'yyyy-MM-dd'))
      setVacationEnd(format(new Date(), 'yyyy-MM-dd'))
      await cargarVacaciones(perfil.dni, false)
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo registrar la solicitud.')
    } finally {
      setSubmittingVacation(false)
    }
  }

  const cargarDescansosMedicos = async (dniArg?: string | null, withLoader = true) => {
    const targetDni = dniArg ?? perfil?.dni
    if (!targetDni) return

    if (withLoader) setLoadingMedical(true)
    try {
      const { data, error } = await supabase
        .from('descansos_medicos_solicitudes')
        .select('id,dni,fecha_inicio,fecha_fin,comentario,evidencia_url,evidencia_urls,estado,created_at,reviewed_at')
        .eq('dni', targetDni)
        .order('created_at', { ascending: false })

      if (error) throw error
      setMedicalRequests((data ?? []) as MedicalLeaveRequest[])
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo cargar tu historial medico.')
    } finally {
      if (withLoader) setLoadingMedical(false)
    }
  }

  const handleMedicalFiles = (files: FileList | null) => {
    if (!files?.length) return
    const selected = Array.from(files).filter((file) => file.type.startsWith('image/'))
    if (!selected.length) {
      toast.error('Selecciona imagenes del certificado medico.')
      return
    }
    setMedicalFiles((current) => [...current, ...selected].slice(0, 8))
  }

  const submitMedicalLeave = async () => {
    if (!perfil) return
    if (medicalStart > medicalEnd) {
      toast.error('Revisa el rango de fechas.')
      return
    }
    if (!medicalFiles.length) {
      toast.error('Sube o toma al menos una foto del certificado.')
      return
    }
    if (medicalComment.trim().length < 5) {
      toast.error('Agrega un comentario breve para RRHH.')
      return
    }

    setSubmittingMedical(true)
    try {
      const paths: string[] = []
      const urls: string[] = []
      const cleanDni = perfil.dni.trim()
      const bucket = supabase.storage.from('descansos_medicos')

      for (const [index, file] of medicalFiles.entries()) {
        const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg'
        const path = `${cleanDni}/${Date.now()}-${index}.${extension}`
        const { error: uploadError } = await bucket.upload(path, file, {
          upsert: true,
          contentType: file.type || 'image/jpeg',
        })
        if (uploadError) throw uploadError
        paths.push(path)
        urls.push(bucket.getPublicUrl(path).data.publicUrl)
      }

      const { error } = await supabase.from('descansos_medicos_solicitudes').insert({
        dni: cleanDni,
        trabajador_nombre: perfil.nombres,
        area: perfil.area,
        fecha_inicio: medicalStart,
        fecha_fin: medicalEnd,
        comentario: medicalComment.trim(),
        evidencia_url: urls[0],
        evidencia_path: paths[0],
        evidencia_urls: urls,
        evidencia_paths: paths,
        estado: 'solicitada',
      })
      if (error) throw error

      toast.success('Descanso medico enviado a RRHH.')
      setMedicalFiles([])
      setMedicalComment('')
      setMedicalStart(format(new Date(), 'yyyy-MM-dd'))
      setMedicalEnd(format(new Date(), 'yyyy-MM-dd'))
      await cargarDescansosMedicos(cleanDni, false)
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo enviar el descanso medico.')
    } finally {
      setSubmittingMedical(false)
    }
  }

  // ── Carga inicial ──────────────────────────────────────────────────────────
  useEffect(() => {
    const cargar = async () => {
      const dni    = store.get('RUAG_DNI')
      const nombre = store.get('RUAG_NOMBRE')
      if (!dni || !nombre) { router.push('/setup'); return }

      const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine
      setIsOnline(onlineNow)
      if (onlineNow) {
        try {
          if (!hasDeviceSessionToken()) {
            await activateDeviceSession(dni, nombre, 'web-pwa')
          }
          const activeSession = await isCurrentDeviceSession(dni)
          if (!activeSession) {
            clearWorkerSession()
            toast.error('Tu sesion se abrio en otro dispositivo.')
            router.push('/setup')
            return
          }
        } catch {
          setIsOnline(false)
        }
      }

      let p: Perfil | null = null
      let data: any = null
      try {
        const res = await supabase.from('fotocheck_perfiles').select('*').eq('dni', dni).maybeSingle()
        data = res.data
        if (res.error) throw res.error
        setIsOnline(true)
      } catch {
        setIsOnline(false)
      }

      if (data) {
        if (isInactiveArea(data.area)) {
          store.remove('RUAG_DNI')
          store.remove('RUAG_NOMBRE')
          store.remove('RUAG_AREA')
          store.remove('RUAG_FOTO')
          toast.error('Tu fotocheck fue dado de baja. Contacta con RRHH si lo necesitas.')
          router.push('/setup')
          return
        }

        const visibleArea = getVisibleArea(data.area)
        store.set('RUAG_AREA', visibleArea)
        store.set('RUAG_FOTO', data.foto_url || '')
        if (data.empresa) store.set('RUAG_EMPRESA', data.empresa)
        if (data.pais) store.set('RUAG_PAIS', data.pais)
        void cacheProfilePhoto(data.foto_url)
        p = { dni: data.dni, nombres: data.nombres_completos, area: visibleArea, foto_url: data.foto_url || '', fecha_cumpleanos: data.fecha_cumpleanos ?? null, empresa: data.empresa ?? null, pais: data.pais ?? null }
        // Nueva función: si ya tiene cuenta pero no registró su cumpleaños, ofrecer agregarlo.
        if (shouldShowBirthdayPrompt(data.fecha_cumpleanos)) {
          setShowBirthdayPrompt(true)
        }
      } else {
        const area = store.get('RUAG_AREA')
        const foto = store.get('RUAG_FOTO')
        p = { dni, nombres: nombre, area: getVisibleArea(area) || 'Asignando...', foto_url: foto || '' }
      }

      if (p) {
        setPerfil(p)
        const pending = readPendingAttendance()
        if (pending?.payload.dni === p.dni) {
          setAsistenciaHoy(pending.asistencia)
          setHasPendingOfflineEntry(true)
        }
        try {
          const hoy = format(new Date(), 'yyyy-MM-dd')
          const { data: ast } = await supabase.from('registro_asistencias')
            .select('id, hora_ingreso, estado_ingreso, hora_salida, notas, fecha')
            .eq('dni', p.dni).eq('fecha', hoy).order('hora_ingreso', { ascending: false }).limit(1).single()
          // Con salida marcada el inicio muestra el día cerrado; una nueva huella (u Obra/Externo) abre un reingreso.
          if (ast) setAsistenciaHoy(ast as Asistencia)

          const { data: logs } = await supabase.from('logros_usuarios').select('logro_id').eq('dni', p.dni)
          if (logs) setUnlockedLogros(logs.map((l: { logro_id: number }) => l.logro_id))
        } catch { /* ok */ }
        void syncPendingAttendance(true)
        await cargarVacaciones(p.dni, false)
      }
      setIsLoading(false)
    }
    cargar()
  }, [router])

  useEffect(() => {
    if (!perfil?.dni) return
    let cancelled = false
    const check = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!cancelled) setIsOnline(false)
        return
      }
      try {
        const activeSession = await isCurrentDeviceSession(perfil.dni)
        if (!cancelled) setIsOnline(true)
        if (!cancelled && !activeSession) {
          clearWorkerSession()
          toast.error('Sesion cerrada: se inicio en otro dispositivo.')
          router.push('/setup')
        }
      } catch {
        if (!cancelled) setIsOnline(false)
      }
    }
    const id = window.setInterval(check, 15000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [perfil?.dni, router])

  useEffect(() => {
    const updateNetworkState = () => {
      const nextOnline = typeof navigator === 'undefined' ? true : navigator.onLine
      setIsOnline(nextOnline)
      if (nextOnline) void syncPendingAttendance(true)
    }

    updateNetworkState()
    window.addEventListener('online', updateNetworkState)
    window.addEventListener('offline', updateNetworkState)
    return () => {
      window.removeEventListener('online', updateNetworkState)
      window.removeEventListener('offline', updateNetworkState)
    }
  }, [perfil?.dni])

  // FIX: Calendario recarga por mes al cambiar targetDate
  useEffect(() => {
    if (!showCalendar || !perfil) return
    const fetchMes = async () => {
      setLoadingCal(true)
      const y  = targetDate.getFullYear()
      const m  = targetDate.getMonth()
      const ld = new Date(y, m + 1, 0).getDate()
      const from = `${y}-${String(m + 1).padStart(2, '0')}-01`
      const to   = `${y}-${String(m + 1).padStart(2, '0')}-${String(ld).padStart(2, '0')}`

      const [{ data }, feriadosRes] = await Promise.all([
        supabase.from('registro_asistencias')
          .select('id, fecha, hora_ingreso, estado_ingreso, hora_salida, notas')
          .eq('dni', perfil.dni)
          .gte('fecha', from).lte('fecha', to)
          .order('fecha', { ascending: false }),
        fetch(`/api/feriados?from=${from}&to=${to}`).then(r => r.ok ? r.json() : { feriados: [] }).catch(() => ({ feriados: [] })),
      ])

      setHistorialMes((data || []) as Asistencia[])
      setFeriadosMes(new Set(((feriadosRes.feriados ?? []) as any[]).map((f: any) => String(f.fecha))))
      setLoadingCal(false)
    }
    fetchMes()
  }, [showCalendar, targetDate, perfil])

  useEffect(() => {
    if (!showVacations || !perfil) return
    void cargarVacaciones(perfil.dni, true)
  }, [showVacations, perfil])

  useEffect(() => {
    if (!showMedicalLeave || !perfil) return
    void cargarDescansosMedicos(perfil.dni, true)
  }, [showMedicalLeave, perfil])

  // Reabre el modal si el cumpleanos sigue pendiente despues de posponerlo.
  useEffect(() => {
    if (!perfil || perfil.fecha_cumpleanos || showBirthdayPrompt) return
    const snoozeUntil = Number(store.get(BIRTHDAY_PROMPT_SNOOZE_KEY) || '0')
    const remaining = (Number.isFinite(snoozeUntil) ? snoozeUntil : 0) - Date.now()
    const timeoutId = window.setTimeout(() => {
      if (shouldShowBirthdayPrompt(perfil.fecha_cumpleanos)) {
        setShowBirthdayPrompt(true)
      }
    }, Math.max(remaining, 0))
    return () => window.clearTimeout(timeoutId)
  }, [perfil?.dni, perfil?.fecha_cumpleanos, showBirthdayPrompt])

  // Mantiene viva la suscripcion Web Push para cumpleanos y recordatorios de salida.
  useEffect(() => {
    if (!perfil?.dni) return
    const shouldPrompt =
      pushSupported() &&
      Notification.permission === 'default' &&
      store.get(WORKER_PUSH_PERMISSION_PROMPTED_KEY) !== '1'
    if (shouldPrompt) store.set(WORKER_PUSH_PERMISSION_PROMPTED_KEY, '1')
    void ensureBirthdayPush(perfil.dni, shouldPrompt)
  }, [perfil?.dni])

  useEffect(() => {
    if (!perfil) return

    const channel = supabase
      .channel(`vacaciones-worker-${perfil.dni}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'vacaciones_saldos', filter: `dni=eq.${perfil.dni}` },
        () => {
          void cargarVacaciones(perfil.dni, false)
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'vacaciones_solicitudes', filter: `dni=eq.${perfil.dni}` },
        (payload: any) => {
          const next = payload?.new
          const nextId = String(next?.id ?? '')
          const nextStatus = normalizeStatus(next?.estado)

          if (nextId && nextStatus) {
            const prevStatus = knownVacationStatusesRef.current[nextId]
            if (prevStatus && prevStatus !== nextStatus) {
              const rango = formatVacationRangeLabel(String(next.fecha_inicio ?? ''), String(next.fecha_fin ?? ''))
              if (nextStatus === 'aprobada') {
                toast.success('Vacaciones aprobadas', { description: `Tu solicitud del ${rango} fue aprobada.` })
              } else if (nextStatus === 'cancelada') {
                toast.error('Vacaciones rechazadas', { description: `Tu solicitud del ${rango} fue rechazada.` })
              }
            }
            knownVacationStatusesRef.current[nextId] = nextStatus
          }

          void cargarVacaciones(perfil.dni, false)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [perfil])

  useEffect(() => {
    if (!perfil) return

    const channel = supabase
      .channel(`descansos-worker-${perfil.dni}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'descansos_medicos_solicitudes', filter: `dni=eq.${perfil.dni}` },
        (payload: any) => {
          const next = payload?.new
          const status = normalizeStatus(String(next?.estado ?? ''))
          if (payload.eventType === 'UPDATE' && status === 'aprobada') {
            toast.success('Descanso medico aprobado', { description: 'RRHH aprobo tu solicitud.' })
          } else if (payload.eventType === 'UPDATE' && status === 'rechazada') {
            toast.error('Descanso medico rechazado', { description: 'Revisa tu historial o comunicate con RRHH.' })
          }
          void cargarDescansosMedicos(perfil.dni, false)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [perfil])

  // ── Helpers ────────────────────────────────────────────────────────────────

  const saveOfflineAttendance = (payload: PendingAttendance['payload']) => {
    const optimistic: Asistencia = {
      id: `offline-${Date.now()}`,
      fecha: payload.fecha,
      hora_ingreso: payload.hora_ingreso,
      estado_ingreso: payload.estado_ingreso,
      hora_salida: null,
      notas: payload.notas,
    }

    writePendingAttendance({
      id: optimistic.id,
      payload,
      asistencia: optimistic,
      created_at: new Date().toISOString(),
    })
    setAsistenciaHoy(optimistic)
    setHasPendingOfflineEntry(true)
    setIsOnline(false)
    toast.success('Entrada guardada sin conexion. Se sincronizara automaticamente.')
  }

  const syncPendingAttendance = async (silent = true) => {
    const pending = readPendingAttendance()
    if (!pending) {
      setHasPendingOfflineEntry(false)
      return
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setHasPendingOfflineEntry(true)
      return
    }

    try {
      const { data, error } = await supabase
        .from('registro_asistencias')
        .insert(pending.payload)
        .select('id, fecha, hora_ingreso, estado_ingreso, hora_salida, notas')
        .single()

      if (error) throw error

      if (data) setAsistenciaHoy(data as Asistencia)
      clearPendingAttendance()
      setHasPendingOfflineEntry(false)
      setIsOnline(true)
      if (!silent) toast.success('Asistencia offline sincronizada.')
    } catch (err: any) {
      setHasPendingOfflineEntry(true)
      if (!silent && !isNetworkError(err)) toast.error(err?.message || 'No se pudo sincronizar la asistencia.')
    }
  }

  const unlockAndAnimate = (ids: number[]) => {
    if (!ids.length) return
    setUnlockedLogros(prev => Array.from(new Set([...prev, ...ids])))
    setTimeout(() => {
      const l = TODOS_LOS_LOGROS.find(x => x.id === ids[0])
      if (l) setAchievement(l)
    }, 2500)
  }

  // ── Asistencia Remota (Obra / Externo) ────────────────────────────────────

  const procesarRemoto = async (tipo: 'obra' | 'externo', prefijo: string) => {
    if (!notaTexto.trim()) { toast.warning('Por favor, ingresa el nombre del lugar.'); return }
    if (!perfil) return
    setGuardando(true)

    try {
      const pos  = await obtenerUbicacion()
      const lat  = pos.coords.latitude
      const lon  = pos.coords.longitude
      const dist = calcularDistancia(lat, lon, OBRA_LAT, OBRA_LON)

      // Guard inverso: aquí NO se descuenta la imprecisión. Solo redirigimos al equipo de huella
      // cuando la lectura cae dentro sin ayuda, para no bloquear una obra cercana.
      if (tipo === 'obra' && dist <= RADIO_METROS) {
        toast.warning('Estás dentro de la oficina', {
          description: 'Cierra este modal y marca tu ingreso con tu huella en el equipo de la entrada.',
          duration: 8000,
        })
        setGuardando(false)
        return
      }

      const { hour: h, minute: m } = localHourMinute(perfil?.pais)
      const ok  = tipo === 'obra'
        ? (h < 7 || (h === 7 && m <= 35))
        : (h < 9 || (h === 9 && m <= 5))
      const est = ok ? 'PUNTUAL' : 'TARDANZA'
      const hoy = countryDateKey(perfil?.pais)
      const nota = `${prefijo}: ${notaTexto.trim()} [GPS: ${lat.toFixed(6)}, ${lon.toFixed(6)}]`
      const payload = {
        dni: perfil.dni,
        nombres_completos: perfil.nombres,
        area: perfil.area,
        foto_url: perfil.foto_url,
        estado_ingreso: est,
        fecha: hoy,
        hora_ingreso: new Date().toISOString(),
        notas: nota,
        pais: perfil.pais ?? DEFAULT_COUNTRY,
      }

      const { data, error } = await supabase.from('registro_asistencias').insert(payload).select().single()
      if (error) throw error

      setAsistenciaHoy(data as Asistencia)
      setShowObra(false); setShowExterno(false); setNotaTexto('')
      toast.success(tipo === 'obra' ? '¡Ingreso en obra registrado!' : '¡Ingreso externo registrado!')
      unlockAndAnimate(await evaluarLogrosIngreso(perfil.dni, h, m))
    } catch (err: any) {
      const code = err?.code
      const msg = String(err?.message ?? '')
      if (code === 1 || msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')) {
        toast.error('GPS bloqueado', {
          description: 'Activa permiso de ubicación en Ajustes → Privacidad → Ubicación → permite RUAG.',
          duration: 10000,
        })
      } else if (code === 2 || msg.toLowerCase().includes('unavailable')) {
        toast.error('GPS no disponible', { description: 'Sal a un lugar abierto y vuelve a intentar.', duration: 8000 })
      } else if (code === 3 || msg.toLowerCase().includes('timeout')) {
        toast.error('GPS tardó demasiado', { description: 'Verifica que el GPS esté encendido y vuelve a intentar.', duration: 8000 })
      } else if (isNetworkError(err) && perfil) {
        const { hour: h, minute: m } = localHourMinute(perfil.pais)
        const ok  = tipo === 'obra'
          ? (h < 7 || (h === 7 && m <= 35))
          : (h < 9 || (h === 9 && m <= 5))
        saveOfflineAttendance({
          dni: perfil.dni,
          nombres_completos: perfil.nombres,
          area: perfil.area,
          foto_url: perfil.foto_url,
          estado_ingreso: ok ? 'PUNTUAL' : 'TARDANZA',
          fecha: countryDateKey(perfil?.pais),
          hora_ingreso: new Date().toISOString(),
          notas: `${prefijo}: ${notaTexto.trim()} [GPS pendiente por sincronizacion]`,
        })
        toast.info('Sin conexión: ingreso guardado y se sincronizará automáticamente.', { duration: 6000 })
        setShowObra(false); setShowExterno(false); setNotaTexto('')
      } else {
        toast.error('No se pudo registrar el ingreso', { description: msg || 'Error desconocido. Intenta de nuevo o contacta a RRHH.', duration: 9000 })
      }
    } finally { setGuardando(false) }
  }

  // ── Turno Nocturno ────────────────────────────────────────────────────────

  const procesarNocturno = async () => {
    if (!horaSeleccionada) { toast.warning('Selecciona tu hora de ingreso'); return }
    if (!notaTexto.trim()) { toast.warning('Indica el lugar de trabajo'); return }
    if (!perfil) return
    setGuardando(true)

    try {
      const pos  = await obtenerUbicacion({ precisa: false })
      const lat  = pos.coords.latitude
      const lon  = pos.coords.longitude
      const horaLabel = HORAS_NOCTURNAS.find(x => x.hora === horaSeleccionada)?.label ?? ''
      const hoy = countryDateKey(perfil?.pais)
      // Turno nocturno: SIEMPRE puntual sin importar la hora real
      const nota = `Turno Nocturno (${horaLabel}): ${notaTexto.trim()} [GPS: ${lat.toFixed(6)}, ${lon.toFixed(6)}]`
      const payload = {
        dni: perfil.dni,
        nombres_completos: perfil.nombres,
        area: perfil.area,
        foto_url: perfil.foto_url,
        estado_ingreso: 'PUNTUAL',
        fecha: hoy,
        hora_ingreso: new Date().toISOString(),
        notas: nota,
        pais: perfil.pais ?? DEFAULT_COUNTRY,
      }

      const { data, error } = await supabase.from('registro_asistencias').insert(payload).select().single()
      if (error) throw error

      setAsistenciaHoy(data as Asistencia)
      setShowNocturno(false); setNotaTexto(''); setHoraSeleccionada(null)
      toast.success('¡Turno nocturno registrado!')
      const { hour: h, minute: m } = localHourMinute(perfil.pais)
      unlockAndAnimate(await evaluarLogrosIngreso(perfil.dni, h, m))
    } catch (err: any) {
      const code = err?.code
      const msg = String(err?.message ?? '')
      if (code === 1 || msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')) {
        toast.error('GPS bloqueado', { description: 'Activa el permiso de ubicación para registrar tu ingreso.', duration: 10000 })
      } else if (code === 2 || msg.toLowerCase().includes('unavailable')) {
        toast.error('GPS no disponible', { description: 'Sal a un lugar abierto e intenta de nuevo.', duration: 8000 })
      } else if (code === 3 || msg.toLowerCase().includes('timeout')) {
        toast.error('GPS tardó demasiado', { description: 'Revisa que el GPS esté encendido y reintenta.', duration: 8000 })
      } else if (isNetworkError(err) && perfil) {
        const horaLabel = HORAS_NOCTURNAS.find(x => x.hora === horaSeleccionada)?.label ?? ''
        saveOfflineAttendance({
          dni: perfil.dni,
          nombres_completos: perfil.nombres,
          area: perfil.area,
          foto_url: perfil.foto_url,
          estado_ingreso: 'PUNTUAL',
          fecha: countryDateKey(perfil?.pais),
          hora_ingreso: new Date().toISOString(),
          notas: `Turno Nocturno (${horaLabel}): ${notaTexto.trim()} [GPS pendiente por sincronizacion]`,
        })
        toast.info('Sin conexión: turno guardado, se sincronizará automáticamente.', { duration: 6000 })
        setShowNocturno(false); setNotaTexto(''); setHoraSeleccionada(null)
      } else {
        toast.error('No se pudo registrar el turno nocturno', { description: msg || 'Intenta de nuevo o contacta a RRHH.', duration: 9000 })
      }
    } finally { setGuardando(false) }
  }

  // ── Salida ────────────────────────────────────────────────────────────────

  const handleSalida = async () => {
    if (!asistenciaHoy || isMarkingExit || !perfil) return
    if (asistenciaHoy.id.startsWith('offline-')) {
      toast.warning('Tu entrada offline aun no se sincroniza. Marca salida cuando vuelva internet.')
      return
    }
    setIsMarkingExit(true)

    try {
      const pos  = await obtenerUbicacion()
      const ubicacion = chequearUbicacionOficina(pos)

      if (!ubicacion.dentro) {
        setCurrentLatLon(`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`)
        setIsRemoteExit(true); setNotaTexto(''); setShowNota(true)
        setIsMarkingExit(false); return
      }

      const now = new Date().toISOString()
      const { error } = await supabase.from('registro_asistencias').update({ hora_salida: now }).eq('id', asistenciaHoy.id)
      if (error) throw error

      setAsistenciaHoy({ ...asistenciaHoy, hora_salida: now })
      toast.success('¡Salida registrada exitosamente!')
      unlockAndAnimate(await evaluarLogrosSalida(perfil.dni, perfil.pais))
    } catch (err: any) {
      if (err.code === 1) toast.error('Activa el GPS para marcar salida.')
      else toast.error(`Error: ${err.message}`)
    } finally { setIsMarkingExit(false) }
  }

  // ── Nota / Salida remota ──────────────────────────────────────────────────

  const handleGuardarNota = async () => {
    if (!notaTexto.trim()) { toast.warning(isRemoteExit ? 'Indica tu ubicación actual.' : 'Escribe el motivo.'); return }
    if (!asistenciaHoy || !perfil) return
    setGuardando(true)

    try {
      if (isRemoteExit) {
        const notaRemota = `Salida Externa: ${notaTexto.trim()} [GPS: ${currentLatLon}]`
        const final = asistenciaHoy.notas ? `${asistenciaHoy.notas}\n${notaRemota}` : notaRemota
        const ahora = new Date().toISOString()
        await supabase.from('registro_asistencias').update({ notas: final, hora_salida: ahora }).eq('id', asistenciaHoy.id)
        setAsistenciaHoy({ ...asistenciaHoy, hora_salida: ahora, notas: final })
        toast.success('¡Salida remota registrada!')
        unlockAndAnimate(await evaluarLogrosSalida(perfil.dni, perfil.pais))
      } else {
        const final = asistenciaHoy.notas ? `${asistenciaHoy.notas}\n${notaTexto.trim()}` : notaTexto.trim()
        await supabase.from('registro_asistencias').update({ notas: final }).eq('id', asistenciaHoy.id)
        setAsistenciaHoy({ ...asistenciaHoy, notas: final })
        toast.success('¡Nota guardada!')
      }
      setShowNota(false); setNotaTexto('')
    } catch (err: any) {
      toast.error(`Error: ${err.message}`)
    } finally { setGuardando(false); setIsRemoteExit(false) }
  }

  // FIX: Elimina foto anterior del bucket antes de subir la nueva
  const handleFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !perfil) return
    setUploadingPhoto(true)

    try {
      const ext      = file.name.split('.').pop()
      const fileName = `${perfil.dni}_${Date.now()}.${ext}`

      // Eliminar archivo anterior
      if (perfil.foto_url) {
        try {
          const old = perfil.foto_url.split('/fotos_perfil/')[1]
          if (old) await supabase.storage.from('fotos_perfil').remove([old])
        } catch { /* no importa si falla */ }
      }

      const { error: upErr } = await supabase.storage.from('fotos_perfil').upload(fileName, file, { upsert: true })
      if (upErr) throw upErr

      const { data: urlData } = supabase.storage.from('fotos_perfil').getPublicUrl(fileName)
      const newUrl = urlData.publicUrl

      await supabase.from('fotocheck_perfiles').update({ foto_url: newUrl }).eq('dni', perfil.dni)
      if (asistenciaHoy && !asistenciaHoy.id.startsWith('offline-')) {
        await supabase.from('registro_asistencias').update({ foto_url: newUrl }).eq('id', asistenciaHoy.id)
      }

      store.set('RUAG_FOTO', newUrl)
      setPerfil({ ...perfil, foto_url: newUrl })
      toast.success('¡Foto actualizada!')

      const desbloqueado = await desbloquearLogro(perfil.dni, 3)
      if (desbloqueado) {
        setUnlockedLogros(prev => [...prev, 3])
        setTimeout(() => setAchievement(TODOS_LOS_LOGROS.find(l => l.id === 3)!), 500)
      }
    } catch (err: any) {
      toast.error(`Error al subir foto: ${err.message}`)
    } finally { setUploadingPhoto(false) }
  }

  const saveProfileChanges = async (next: { dni: string; nombres: string; area: string; empresa: string | null; pais: string | null; fecha_cumpleanos: string | null }) => {
    if (!perfil) return
    const nextDni = next.dni.trim()
    const nextNombres = next.nombres.trim().toUpperCase()
    const nextArea = next.area.trim()
    const nextEmpresa = next.empresa?.trim() || null
    const nextPais = next.pais?.trim() || DEFAULT_COUNTRY
    if (!nextDni || !nextArea || !nextNombres) {
      toast.warning('Nombre, DNI y área son obligatorios.')
      return
    }

    setSavingProfile(true)
    try {
      const { error } = await supabase
        .from('fotocheck_perfiles')
        .update({ dni: nextDni, nombres_completos: nextNombres, area: nextArea, empresa: nextEmpresa, pais: nextPais, fecha_cumpleanos: next.fecha_cumpleanos })
        .eq('dni', perfil.dni)
      if (error) throw error

      if (asistenciaHoy && !asistenciaHoy.id.startsWith('offline-')) {
        await supabase
          .from('registro_asistencias')
          .update({ dni: nextDni, nombres_completos: nextNombres, area: nextArea })
          .eq('id', asistenciaHoy.id)
      }

      if (nextDni !== perfil.dni) {
        await activateDeviceSession(nextDni, nextNombres, 'web-pwa')
      }

      const updated = { ...perfil, dni: nextDni, nombres: nextNombres, area: nextArea, empresa: nextEmpresa, pais: nextPais, fecha_cumpleanos: next.fecha_cumpleanos }
      store.set('RUAG_DNI', updated.dni)
      store.set('RUAG_NOMBRE', updated.nombres)
      store.set('RUAG_AREA', updated.area)
      if (nextEmpresa) store.set('RUAG_EMPRESA', nextEmpresa)
      store.set('RUAG_PAIS', nextPais)
      if (updated.fecha_cumpleanos) {
        store.remove(BIRTHDAY_PROMPT_SNOOZE_KEY)
        store.remove(BIRTHDAY_PROMPT_LEGACY_SKIP_KEY)
        setShowBirthdayPrompt(false)
      }
      setPerfil(updated)
      setShowProfileEditor(false)
      toast.success('Perfil actualizado.')
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo actualizar tu perfil')
    } finally {
      setSavingProfile(false)
    }
  }

  // ── Calendar grid ──────────────────────────────────────────────────────────

  const renderCalendario = () => {
    const y  = targetDate.getFullYear()
    const mo = targetDate.getMonth()
    const total = new Date(y, mo + 1, 0).getDate()
    const fDay  = new Date(y, mo, 1).getDay()
    const blanks = fDay === 0 ? 6 : fDay - 1
    const todayStr = format(new Date(), 'yyyy-MM-dd')

    let countPuntual = 0, countTardanza = 0, countVacaciones = 0
    for (let d = 1; d <= total; d++) {
      const ds = `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const e = historialMes.find(x => x.fecha === ds)
      if (getApprovedVacationRequestsForDay(ds).length > 0) countVacaciones++
      else if (e?.estado_ingreso === 'PUNTUAL') countPuntual++
      else if (e?.estado_ingreso === 'TARDANZA') countTardanza++
    }

    const stats: [string, number, string, string][] = [
      ['Puntual', countPuntual, 'var(--green)', 'var(--green-light)'],
      ['Tardanza', countTardanza, 'var(--red)', 'var(--red-light)'],
      ['Vacaciones', countVacaciones, 'var(--blue)', 'var(--blue-light)'],
    ]

    return (
      <div>
        {/* Resumen del mes */}
        <div className="grid grid-cols-3 gap-2.5 mb-5">
          {stats.map(([label, value, color, bg], i) => (
            <motion.div
              key={label}
              className="rounded-2xl p-3 border text-center relative overflow-hidden"
              style={{ background: bg, borderColor: 'var(--border)' }}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: i * 0.06, type: 'spring', stiffness: 320, damping: 24 }}
            >
              <p className="text-2xl font-bold leading-none" style={{ color, fontFamily: 'Sora, sans-serif' }}>{value}</p>
              <p className="text-[10px] font-bold uppercase tracking-wider mt-1.5" style={{ color }}>{label}</p>
            </motion.div>
          ))}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={`${y}-${mo}`}
            className="grid grid-cols-7 gap-1.5"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.28, ease: [0.34, 1.1, 0.64, 1] }}
          >
            {['L','M','M','J','V','S','D'].map((d, i) => (
              <div key={i} className="text-center text-[11px] font-bold pb-2 uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>{d}</div>
            ))}
            {Array.from({ length: blanks }, (_, i) => <div key={`b${i}`} className="aspect-square" />)}
            {Array.from({ length: total }, (_, i) => {
              const day  = i + 1
              const dStr = `${y}-${String(mo + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
              const e    = historialMes.find(x => x.fecha === dStr)
              const vacationRequests = getApprovedVacationRequestsForDay(dStr)
              const hasVacation = vacationRequests.length > 0
              const isPuntual  = e?.estado_ingreso === 'PUNTUAL'
              const isTardanza = e?.estado_ingreso === 'TARDANZA'
              const isFeriado  = feriadosMes.has(dStr) && !e && !hasVacation
              const isInteractive = Boolean(e) || hasVacation
              const isToday = dStr === todayStr
              const isFuture = dStr > todayStr
              const dotColor = hasVacation ? 'var(--blue)' : isPuntual ? 'var(--green)' : isTardanza ? 'var(--red)' : isFeriado ? '#0D9488' : null

              return (
                <motion.button
                  key={day}
                  disabled={!isInteractive}
                  onClick={() => {
                    if (hasVacation) setSelectedVacationDay({ fecha: dStr, solicitudes: vacationRequests })
                    else if (e) setSelectedDay(e)
                  }}
                  className="relative aspect-square rounded-2xl flex flex-col items-center justify-center text-sm font-bold border"
                  style={{
                    background: hasVacation ? 'var(--blue-light)' : isPuntual ? 'var(--green-light)' : isTardanza ? 'var(--red-light)' : isFeriado ? '#CCFBF1' : 'var(--surface-2)',
                    borderColor: isToday ? 'var(--blue)' : hasVacation ? '#93C5FD' : isPuntual ? '#6EE7B7' : isTardanza ? '#FCA5A5' : isFeriado ? '#5EEAD4' : 'var(--border)',
                    borderWidth: isToday ? 2 : 1,
                    color: hasVacation ? 'var(--blue)' : isPuntual ? 'var(--green)' : isTardanza ? 'var(--red)' : isFeriado ? '#0F766E' : 'var(--text-3)',
                    opacity: isFuture && !isInteractive && !isFeriado ? 0.35 : !isInteractive && !isFeriado ? 0.6 : 1,
                    boxShadow: isToday ? '0 6px 18px rgba(79,70,229,0.22)' : 'none',
                  }}
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: isFuture && !isInteractive ? 0.35 : 1, scale: 1 }}
                  transition={{ delay: Math.min(0.15 + i * 0.012, 0.6), type: 'spring', stiffness: 420, damping: 26 }}
                  whileHover={isInteractive ? { scale: 1.12, zIndex: 1 } : {}}
                  whileTap={isInteractive ? { scale: 0.92 } : {}}
                >
                  <span className="leading-none">{day}</span>
                  {dotColor && <span className="absolute bottom-1.5 w-1.5 h-1.5 rounded-full" style={{ background: dotColor }} />}
                  {isToday && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border-2" style={{ background: 'var(--blue)', borderColor: 'var(--surface)' }} />}
                </motion.button>
              )
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    )
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  // Inicio = dashboard siempre; el fotocheck se abre encima con "Ver fotocheck".
  const [verFotocheck, setVerFotocheck] = useState(false)
  const showFotocheckView = Boolean(asistenciaHoy && verFotocheck)
  const showScannerView = !showFotocheckView
  const entradaAbierta = asistenciaHoy && !asistenciaHoy.hora_salida ? asistenciaHoy : null

  // Ingreso, salida y reingreso los registra el equipo de huella. Solo con la pestaña visible:
  // cada 5 s esperando el ingreso, cada 15 s con el día abierto o cerrado.
  const idHoy = asistenciaHoy?.id
  const salidaHoy = asistenciaHoy?.hora_salida ?? null
  useEffect(() => {
    if (!isOnline || !perfil?.dni) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const revisar = async () => {
      if (document.visibilityState === 'visible') {
        try {
          const { data } = await supabase.from('registro_asistencias')
            .select('id, hora_ingreso, estado_ingreso, hora_salida, notas, fecha')
            .eq('dni', perfil.dni).eq('fecha', countryDateKey(perfil.pais))
            .order('hora_ingreso', { ascending: false }).limit(1).maybeSingle()
          if (cancelled) return
          const mismaHora = (a: string | null, b: string | null) => (a ? Date.parse(a) : null) === (b ? Date.parse(b) : null)
          if (data && (data.id !== idHoy || !mismaHora(data.hora_salida, salidaHoy))) {
            navigator.vibrate?.(40)
            setAsistenciaHoy(data as Asistencia)
            return
          }
        } catch { /* sin red: se reintenta */ }
      }
      if (!cancelled) timer = setTimeout(revisar, idHoy ? 15_000 : 5_000)
    }
    void revisar()
    return () => { cancelled = true; if (timer) clearTimeout(timer) }
  }, [idHoy, salidaHoy, isOnline, perfil?.dni, perfil?.pais])

  // Hora en segundos del fotocheck: está vivo, una captura de pantalla no.
  const [validoHoy, setValidoHoy] = useState('')
  useEffect(() => {
    if (!showFotocheckView) return
    const fmt = new Intl.DateTimeFormat('es-PE', { timeZone: timezoneOf(perfil?.pais), weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    const tick = () => {
      const p = Object.fromEntries(fmt.formatToParts(new Date()).map((x) => [x.type, x.value]))
      setValidoHoy(`${p.weekday} ${p.day} ${p.month} · ${p.hour}:${p.minute}:${p.second}`.replace(/\./g, ''))
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [showFotocheckView, perfil?.pais])

  // Tarjetas del inicio: semana, ranking y próximo (se refrescan al cambiar el ingreso de hoy).
  const [semana, setSemana] = useState<DiaSemana[] | null>(null)
  const [rankingHoy, setRankingHoy] = useState<{ total: number; posicion: number | null } | null>(null)
  const [proximos, setProximos] = useState<Proximo[]>([])
  useEffect(() => {
    if (!isOnline || !perfil?.dni) return
    let cancelled = false
    cargarSemana(perfil.dni, perfil.pais).then((d) => { if (!cancelled) setSemana(d) }).catch((e) => console.error('semana', e))
    cargarRankingHoy(perfil.dni).then((r) => { if (!cancelled) setRankingHoy(r) }).catch((e) => console.error('ranking', e))
    return () => { cancelled = true }
  }, [isOnline, perfil?.dni, perfil?.pais, asistenciaHoy?.id])
  useEffect(() => {
    if (!isOnline || !perfil?.dni) return
    let cancelled = false
    cargarProximos(perfil.dni, perfil.pais).then((d) => { if (!cancelled) setProximos(d) }).catch((e) => console.error('proximos', e))
    return () => { cancelled = true }
  }, [isOnline, perfil?.dni, perfil?.pais])

  // Reloj de la tarjeta: se actualiza al cambiar el minuto.
  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => {
    if (!showScannerView) return
    let t: ReturnType<typeof setTimeout>
    const tick = () => { setAhora(new Date()); t = setTimeout(tick, 60_000 - (Date.now() % 60_000)) }
    t = setTimeout(tick, 0)
    return () => clearTimeout(t)
  }, [showScannerView])

  useEffect(() => {
    if (isLoading || typeof window === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const animations: JSAnimation[] = []
    const runAnime = (selector: string, params: AnimationParams) => {
      if (!document.querySelector(selector)) return
      animations.push(animate(selector, params))
    }

    if (showFotocheckView) {
      runAnime('.anime-fotocheck-card', { opacity: [0, 1], scale: [0.97, 1], duration: 260, ease: 'out(3)' })
    }

    return () => {
      animations.forEach((animation) => animation.pause())
    }
  }, [asistenciaHoy?.id, isLoading, perfil?.dni, showFotocheckView])

  // Inicio: entrada corta y escalonada (260 ms, sin rebote), solo al aparecer.
  useEffect(() => {
    if (isLoading || !showScannerView || typeof window === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (!document.querySelector('.anime-dash-card')) return
    const a = animate('.anime-dash-card', { opacity: [0, 1], translateY: [8, 0], duration: 260, delay: stagger(40), ease: 'out(3)' })
    return () => { a.pause() }
  }, [isLoading, showScannerView])

  if (isLoading || !perfil) {
    return (
      <div className="worker-theme min-h-screen flex flex-col items-center justify-center px-6" style={{ background: 'var(--surface)' }}>
        <motion.div
          className="w-[104px] h-[104px] rounded-[28px] overflow-hidden"
          style={{ boxShadow: '0 18px 40px rgba(15,23,42,0.16)' }}
          initial={{ scale: 0.86, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        >
          <img src="/ruag-icon-512.png" alt="RUAG" className="w-full h-full object-cover" />
        </motion.div>
        <motion.div className="mt-6 text-center" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
          <p className="text-[26px] font-bold tracking-tight" style={{ color: 'var(--text-1)' }}>RUAG Jornada</p>
          <p className="text-sm mt-1" style={{ color: 'var(--text-2)' }}>Control de asistencia</p>
        </motion.div>
        <div className="mt-9 h-1 w-[120px] overflow-hidden rounded-full" style={{ background: 'var(--blue-light)' }}>
          <motion.div
            className="h-full rounded-full"
            style={{ background: 'var(--blue)' }}
            initial={{ width: '0%' }}
            animate={{ width: ['0%', '100%'] }}
            transition={{ duration: 1.4, ease: 'easeInOut', repeat: Infinity }}
          />
        </div>
      </div>
    )
  }

  const cachedProfilePhoto = store.get(PROFILE_PHOTO_DATA_KEY) || ''
  const profilePhotoSrc = (!isOnline && cachedProfilePhoto) ? cachedProfilePhoto : (perfil.foto_url || cachedProfilePhoto)
  const isPuntual   = asistenciaHoy?.estado_ingreso === 'PUNTUAL'
  const isPendingLocal = Boolean(asistenciaHoy && (asistenciaHoy.id.startsWith('offline-') || hasPendingOfflineEntry))
  // Mismas fórmulas que el dashboard "Control estilo Excel" → cifras sincronizadas.
  const balances = derivedVacationBalances(vacacionesSaldo, vacacionesSolicitudes)
  const pendingDisplay   = Math.max(balances.pendientesPeriodo, 0)
  const periodosAnterioresDisplay = balances.periodosAnteriores
  const gozadosDisplay   = balances.gozados
  const porVencerDisplay = balances.porVencer
  const diasSolicitadosPreview = differenceInDays(toDateAtNoon(vacationEnd), toDateAtNoon(vacationStart)) + 1

  return (
    <div
      className="worker-theme min-h-screen flex flex-col items-center relative overflow-hidden"
      onTouchStart={(e) => {
        // Abierto: cualquier arrastre lo cierra. Cerrado: se abre arrastrando desde la franja media.
        const t = e.touches[0]
        const otherOpen = showLogros || showCalendar || showVacations || showMedicalLeave || showTour || showUpdates || showBirthdays || showBirthdayPrompt || showNota || showObra || showExterno || showNocturno || showProfileEditor
        const middleBand = t.clientY > window.innerHeight * 0.22 && t.clientY < window.innerHeight * 0.78
        drawerDrag.current = showSideMenu || (!otherOpen && middleBand)
          ? { x: t.clientX, y: t.clientY, lastX: t.clientX, dir: 0, w: Math.min(window.innerWidth * 0.84, 340), p0: drawerP.get(), axis: null }
          : null
      }}
      onTouchMove={(e) => {
        const d = drawerDrag.current
        if (!d) return
        const t = e.touches[0]
        const dx = t.clientX - d.x
        if (!d.axis) {
          if (Math.abs(dx) < 8 && Math.abs(t.clientY - d.y) < 8) return
          d.axis = Math.abs(dx) > Math.abs(t.clientY - d.y) ? 'x' : 'y'
          if (d.axis === 'x') drawerP.stop()
        }
        if (d.axis !== 'x') return
        if (t.clientX !== d.lastX) { d.dir = t.clientX - d.lastX; d.lastX = t.clientX }
        drawerP.set(Math.min(1, Math.max(0, d.p0 + dx / d.w)))
      }}
      onTouchEnd={() => {
        const d = drawerDrag.current
        drawerDrag.current = null
        if (!d || d.axis !== 'x') return
        // Al soltar manda la dirección del último movimiento; si estaba quieto, la mitad del recorrido.
        const p = drawerP.get()
        const open = d.dir > 2 ? p > 0.1 : d.dir < -2 ? p > 0.9 : p > 0.5
        if (open === showSideMenu) animateMotion(drawerP, open ? 1 : 0, { type: 'spring', stiffness: 400, damping: 40 })
        else setShowSideMenu(open)
      }}
      onTouchCancel={() => {
        drawerDrag.current = null
        animateMotion(drawerP, showSideMenu ? 1 : 0, { type: 'spring', stiffness: 400, damping: 40 })
      }}
      style={{
        background: 'var(--bg)',
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <motion.div
        className="fixed inset-0 z-[80] flex justify-start"
        style={{ visibility: drawerVisibility }}
        aria-hidden={!showSideMenu}
      >
            <motion.div
              className="absolute inset-0"
              style={{ background: 'rgba(15,23,42,0.45)', opacity: drawerP }}
              onClick={() => setShowSideMenu(false)}
            />
            <motion.aside
              aria-label="Menú"
              className="relative h-full w-[84vw] max-w-[340px] rounded-r-[28px] overflow-hidden flex flex-col"
              style={{ background: 'var(--surface)', boxShadow: '24px 0 60px rgba(15,23,42,0.22)', x: drawerX, touchAction: 'pan-y' }}
            >
              {/* Cabecera: quién eres y cómo está la app */}
              <div className="pl-5 pr-4 pb-3.5 pt-[calc(env(safe-area-inset-top)+12px)] border-b" style={{ borderColor: 'var(--surface-2)' }}>
                <div className="flex items-start gap-3">
                  <div className="w-[52px] h-[52px] rounded-2xl overflow-hidden shrink-0 flex items-center justify-center text-lg font-bold text-white" style={{ background: 'linear-gradient(135deg, #2563EB, #7C3AED)' }}>
                    {profilePhotoSrc ? <img src={profilePhotoSrc} alt="" className="w-full h-full object-cover" /> : (perfil ? getInitials(perfil.nombres) : '')}
                  </div>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="text-base font-bold leading-snug line-clamp-2" style={{ color: 'var(--text-1)' }}>{perfil?.nombres}</p>
                    <p className="mt-0.5 text-xs truncate" style={{ color: TEXTO_DETALLE }}>{(perfil?.area ?? '').toLowerCase().replace(/^./, (c) => c.toUpperCase())}</p>
                    <p className="text-xs tabular-nums" style={{ color: TEXTO_DETALLE }}>DNI {perfil?.dni}</p>
                  </div>
                  <button onClick={() => setShowSideMenu(false)} aria-label="Cerrar menú" className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'var(--surface-2)', color: 'var(--text-2)' }}>
                    <X size={18} />
                  </button>
                </div>
                <div className="mt-3 flex gap-1.5">
                  {([
                    isOnline ? ['En línea', 'var(--green-light)', '#047857', '#10B981'] : ['Sin conexión', 'var(--red-light)', '#B91C1C', 'var(--red)'],
                    hasPendingOfflineEntry ? ['Por subir', 'var(--amber-light)', '#B45309', '#F59E0B']
                      : entradaAbierta ? [`Ingreso ${horaLarga(entradaAbierta.hora_ingreso, perfil?.pais)}`, 'var(--surface-2)', '#334155', 'var(--blue)'] : null,
                  ].filter(Boolean) as [string, string, string, string][]).map(([texto, fondo, color, punto]) => (
                    <span key={texto} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: fondo, color }}>
                      <span className="w-[7px] h-[7px] rounded-full" style={{ background: punto }} />{texto}
                    </span>
                  ))}
                </div>
              </div>

              {/* Opciones */}
              <nav className="flex-1 overflow-y-auto px-2.5 py-1">
                {([
                  ['MI ASISTENCIA', [
                    { key: 'calendar', label: 'Calendario', icon: <Calendar size={19} />, bg: 'var(--blue-light)', color: 'var(--blue)' },
                    { key: 'ranking', label: 'Ranking puntual', icon: <Trophy size={19} />, bg: 'var(--amber-light)', color: '#B45309' },
                    { key: 'rankingLate', label: 'Ranking tardanza', icon: <Hourglass size={19} />, bg: '#FFF1F2', color: '#BE123C' },
                    { key: 'logros', label: 'Logros', icon: <Medal size={19} />, bg: '#F5F3FF', color: '#6D28D9' },
                  ]],
                  ['SOLICITUDES', [
                    { key: 'vacations', label: 'Vacaciones', icon: <Palmtree size={19} />, bg: '#ECFEFF', color: '#0E7490', extra: vacacionesSaldo ? `${pendingDisplay} ${pendingDisplay === 1 ? 'día' : 'días'}` : undefined },
                    { key: 'medical', label: 'Descanso médico', icon: <Stethoscope size={19} />, bg: '#FEF2F2', color: '#B91C1C' },
                  ]],
                  ['MÁS', [
                    { key: 'birthdays', label: 'Cumpleaños', icon: <Cake size={19} />, bg: '#FDF2F8', color: '#BE185D' },
                    { key: 'profile', label: 'Editar perfil', icon: <UserCog size={19} />, bg: 'var(--surface-2)', color: '#334155' },
                    { key: 'tour', label: 'Ver el tour', icon: <Compass size={19} />, bg: '#EEF2FF', color: '#4338CA' },
                    { key: 'updates', label: 'Novedades', icon: <Sparkles size={19} />, bg: 'var(--green-light)', color: '#047857' },
                  ]],
                ] as [string, { key: WorkerFeature; label: string; icon: React.ReactNode; bg: string; color: string; extra?: string }[]][]).map(([section, items]) => (
                  <div key={section}>
                    <p className="px-2.5 pt-3.5 pb-1.5 text-[11px] font-bold tracking-[0.12em]" style={{ color: TEXTO_DETALLE }}>{section}</p>
                    {items.map((item) => (
                      <button
                        key={item.key}
                        onClick={() => openFeature(item.key)}
                        className="w-full min-h-12 flex items-center gap-3 px-2.5 py-1.5 rounded-[14px] text-left active:bg-slate-100"
                      >
                        <span className="w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0" style={{ background: item.bg, color: item.color }}>{item.icon}</span>
                        <span className="flex-1 min-w-0 text-[15px] font-semibold leading-tight" style={{ color: 'var(--text-1)' }}>{item.label}</span>
                        {item.extra && <span className="text-xs font-semibold tabular-nums" style={{ color: item.color }}>{item.extra}</span>}
                        <ChevronRight size={18} style={{ color: 'var(--text-3)' }} aria-hidden />
                      </button>
                    ))}
                  </div>
                ))}
              </nav>

              {/* Ayuda: siempre a la vista */}
              <div className="border-t px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)]" style={{ borderColor: 'var(--surface-2)' }}>
                <p className="mb-2 ml-1 text-xs font-semibold" style={{ color: 'var(--text-2)' }}>¿Necesitas ayuda?</p>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => openFeature('support')} className="h-11 rounded-[14px] border flex items-center justify-center gap-2 text-[13px] font-semibold" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-1)' }}>
                    <Headset size={17} style={{ color: '#128C7E' }} aria-hidden /> Soporte
                  </button>
                  <button onClick={() => openFeature('rrhh')} className="h-11 rounded-[14px] border flex items-center justify-center gap-2 text-[13px] font-semibold" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-1)' }}>
                    <MessageCircle size={17} style={{ color: 'var(--blue)' }} aria-hidden /> RRHH
                  </button>
                </div>
                <p className="mt-2.5 text-center text-[11px]" style={{ color: TEXTO_DETALLE }}>RUAG Jornada</p>
              </div>
            </motion.aside>
      </motion.div>

      {/* ──────────────────────────────────────────────────────────────────── */}
      {/* VISTA 1: INICIO (dashboard)                                          */}
      {/* ──────────────────────────────────────────────────────────────────── */}
      {showScannerView && (() => {
        const { hour: h, minute: m } = localHourMinute(perfil.pais, ahora)
        const minutosParaTardanza = 9 * 60 + 5 - (h * 60 + m)
        const abrirObra = () => { setNotaTexto(''); setShowObra(true) }
        const abrirExterno = () => { setNotaTexto(''); setShowExterno(true) }
        const abrirNocturno = () => { setNotaTexto(''); setHoraSeleccionada(null); setShowNocturno(true) }
        return (
        <div className="w-full max-w-sm mx-auto flex flex-col gap-4 min-h-screen px-5 pt-6 pb-8 relative z-10">

          {/* Encabezado */}
          <div className="flex items-center gap-3">
            <MenuButton onClick={() => setShowSideMenu(true)} alert={hasPendingOfflineEntry ? 'amber' : !isOnline ? 'red' : null} />
            <div className="min-w-0">
              <h1 className="text-[22px] font-bold tracking-tight truncate" style={{ color: 'var(--text-1)' }}>Hola, {primerNombre(perfil.nombres)}</h1>
              <p className="text-sm" style={{ color: 'var(--text-2)' }}>{format(ahora, "EEEE d 'de' MMMM", { locale: es }).replace(/^./, (c) => c.toUpperCase())}</p>
            </div>
          </div>

          <HoyCard
            entrada={asistenciaHoy}
            isOnline={isOnline}
            pais={perfil.pais}
            detalleEspera={minutosParaTardanza < 0 ? null
              : minutosParaTardanza <= 60 ? `Puntual hasta 9:05 · faltan ${minutosParaTardanza} min`
              : 'Puntual hasta las 9:05 a. m.'}
            marcandoSalida={isMarkingExit}
            onObra={abrirObra}
            onExterno={abrirExterno}
            onNocturno={abrirNocturno}
            onVerFotocheck={() => setVerFotocheck(true)}
            onMarcarSalida={handleSalida}
          />

          <SemanaCard dias={semana} isOnline={isOnline} onVerHistorial={() => setShowCalendar(true)} />

          <div className="anime-dash-card grid grid-cols-2 gap-3">
            <DatoTile
              titulo="Ranking de hoy"
              icono={<Trophy size={20} />}
              tinte="#B45309" fondo="var(--amber-light)"
              valor={!rankingHoy ? '—' : rankingHoy.posicion ? `#${rankingHoy.posicion}` : String(rankingHoy.total)}
              detalle={!rankingHoy ? (isOnline ? 'cargando…' : 'sin conexión')
                : rankingHoy.posicion ? `de ${rankingHoy.total} en oficina`
                : rankingHoy.total === 1 ? 'ya marcó en oficina' : 'ya marcaron en oficina'}
              onClick={() => router.push('/ranking')}
            />
            <DatoTile
              titulo="Vacaciones"
              icono={<Palmtree size={20} />}
              tinte="var(--blue)" fondo="var(--blue-light)"
              valor={vacacionesSaldo ? String(pendingDisplay) : null}
              detalle={vacacionesSaldo ? (pendingDisplay === 1 ? 'día pendiente' : 'días pendientes')
                : loadingVacaciones ? 'cargando…' : !isOnline ? 'sin conexión' : 'Saldo aún no cargado por RRHH'}
              onClick={() => setShowVacations(true)}
            />
          </div>

          {/* Sin cumpleaños ni feriados cercanos la sección no aparece. */}
          {proximos.length > 0 && <ProximoCard items={proximos} />}
        </div>
        )
      })()}

      {/* ──────────────────────────────────────────────────────────────────── */}
      {/* VISTA 2: FOTOCHECK DIGITAL                                           */}
      {/* ──────────────────────────────────────────────────────────────────── */}
      {showFotocheckView && asistenciaHoy && (
        <div className="w-full max-w-sm mx-auto flex flex-col px-5 pt-6 pb-8 relative z-10 gap-4">

          {/* Barra: volver · título · editar */}
          <div className="flex items-center justify-between">
            <motion.button
              onClick={() => setVerFotocheck(false)}
              aria-label="Volver al inicio"
              className="w-11 h-11 rounded-[14px] border flex items-center justify-center"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-1)' }}
              whileTap={{ scale: 0.94 }}
            >
              <ArrowLeft size={20} />
            </motion.button>
            <h1 className="text-base font-bold" style={{ color: 'var(--text-1)' }}>Fotocheck</h1>
            <motion.button
              onClick={() => setShowProfileEditor(true)}
              aria-label="Editar perfil"
              className="w-11 h-11 rounded-[14px] border flex items-center justify-center"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--blue)' }}
              whileTap={{ scale: 0.94 }}
            >
              <Edit2 size={18} />
            </motion.button>
          </div>

          <input type="file" accept="image/*" ref={fileInputRef} onChange={handleFoto} className="hidden" />

          {/* Credencial */}
          <div
            className="anime-fotocheck-card relative rounded-[28px] overflow-hidden border"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 12px 32px rgba(15,23,42,0.10)' }}
          >
            {isFiestasPatriasMonth() && <PatriaFotocheckOverlay />}
            <div className="relative">
              <div className="relative h-[132px] p-[18px] flex items-start justify-between" style={{ background: 'linear-gradient(135deg, #0F172A 0%, #1E293B 55%, #1E3A8A 100%)' }}>
                <div className="absolute inset-0" style={{ background: 'repeating-linear-gradient(135deg, rgba(255,255,255,0.05) 0 1px, transparent 1px 14px)' }} />
                <div className="relative">
                  <p className="text-xl font-extrabold tracking-[0.15em] text-white">{(perfil.empresa || 'RUAG').toUpperCase()}</p>
                  <p className="text-[10px] font-semibold tracking-[0.16em]" style={{ color: 'rgba(255,255,255,0.6)' }}>FOTOCHECK DIGITAL</p>
                </div>
                <span className="relative inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold border" style={{ background: 'rgba(16,185,129,0.16)', borderColor: 'rgba(110,231,183,0.35)', color: '#A7F3D0' }}>
                  <span className="w-[7px] h-[7px] rounded-full" style={{ background: '#34D399' }} /> Vigente
                </span>
              </div>
              <div className="relative -mt-16 px-[18px] flex flex-col items-center">
                <button
                  onClick={() => setShowProfileEditor(true)}
                  aria-label="Editar perfil"
                  className="relative w-[116px] h-[136px] rounded-[22px] border-4 overflow-hidden flex items-center justify-center"
                  style={{ borderColor: 'var(--surface)', background: profilePhotoSrc ? 'var(--surface-2)' : 'linear-gradient(135deg, #2563EB, #7C3AED)', boxShadow: '0 10px 30px rgba(15,23,42,0.18)' }}
                >
                  {profilePhotoSrc
                    ? <img src={profilePhotoSrc} alt={`Foto de ${perfil.nombres}`} className="w-full h-full object-cover" />
                    : <span className="text-[34px] font-bold text-white">{getInitials(perfil.nombres)}</span>}
                  {uploadingPhoto && (
                    <div className="absolute inset-0 flex items-center justify-center" style={{ background: 'rgba(15,23,42,0.4)' }}>
                      <Loader2 className="animate-spin text-white" size={28} />
                    </div>
                  )}
                </button>
                <h2 className="mt-3.5 text-xl font-bold text-center leading-tight text-balance" style={{ color: 'var(--text-1)' }}>{perfil.nombres}</h2>
                <span className="mt-2 px-3 py-1 rounded-lg text-xs font-semibold uppercase tracking-wide text-center" style={{ background: 'var(--blue-light)', color: '#1D4ED8' }}>
                  {perfil.area}
                </span>
              </div>
            </div>

            {/* Datos: los que falten no se muestran */}
            {(() => {
              const datos: [string, string][] = [['DNI', perfil.dni]]
              if (perfil.pais) {
                const { hour, minute } = localHourMinute(perfil.pais)
                datos.push(['PAÍS', `${countryOf(perfil.pais).flag} ${countryOf(perfil.pais).name} · ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`])
              }
              if (perfil.fecha_cumpleanos) datos.push(['CUMPLEAÑOS', formatBirthdayDate(perfil.fecha_cumpleanos)])
              return (
                <div className="mx-[18px] mt-[18px] grid grid-cols-2 gap-px rounded-2xl overflow-hidden border" style={{ background: 'var(--border)', borderColor: 'var(--border)' }}>
                  {datos.map(([k, v], i) => (
                    <div key={k} className={`px-3.5 py-3 min-w-0 ${datos.length % 2 === 1 && i === datos.length - 1 ? 'col-span-2' : ''}`} style={{ background: 'var(--bg)' }}>
                      <p className="text-[10px] font-bold tracking-[0.12em]" style={{ color: TEXTO_DETALLE }}>{k}</p>
                      <p className="mt-0.5 text-[15px] font-semibold tabular-nums truncate" style={{ color: 'var(--text-1)' }}>{v}</p>
                    </div>
                  ))}
                </div>
              )
            })()}

            {/* Franja viva: colores en movimiento + hora en segundos (una captura no se mueve). */}
            <div className="holo-strip mt-[18px] h-[46px] px-3 flex items-center justify-center gap-2 border-t" style={{ borderColor: 'var(--border)' }}>
              <ShieldCheck size={16} style={{ color: '#047857' }} aria-hidden />
              <span className="text-[11px] font-bold tracking-[0.12em] whitespace-nowrap" style={{ color: '#047857' }}>VÁLIDO HOY</span>
              <span className="text-[13px] font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--text-1)' }}>{validoHoy}</span>
            </div>
          </div>

          {/* Hoy: ingreso y salida (la salida ya no se marca aquí) */}
          <section className="rounded-3xl border p-[18px] flex flex-col gap-3" style={cardStyle}>
            <p className="text-[11px] font-bold tracking-[0.12em]" style={{ color: TEXTO_DETALLE }}>HOY</p>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <p className="text-xs" style={{ color: TEXTO_DETALLE }}>Ingreso</p>
                <p className="text-lg font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--text-1)' }}>{horaLarga(asistenciaHoy.hora_ingreso, perfil.pais)}</p>
                <p className="text-xs font-semibold truncate" style={{ color: isPuntual ? '#047857' : '#B45309' }}>
                  {isPendingLocal ? 'Pendiente de subir' : `${isPuntual ? 'Puntual' : 'Tardanza'} · ${origenIngreso(asistenciaHoy.notas).split(' · ')[0]}`}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-xs" style={{ color: TEXTO_DETALLE }}>Salida</p>
                {asistenciaHoy.hora_salida ? (
                  <>
                    <p className="text-lg font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--text-1)' }}>{horaLarga(asistenciaHoy.hora_salida, perfil.pais)}</p>
                    <p className="text-xs font-semibold truncate" style={{ color: '#047857' }}>Registrada · {origenSalida(asistenciaHoy.notas).split(' · ')[0]}</p>
                  </>
                ) : isMarkingExit ? (
                  <p className="flex items-center gap-2 text-[15px] font-semibold" style={{ color: 'var(--text-2)' }}><Loader2 className="animate-spin" size={16} /> Marcando…</p>
                ) : (
                  <>
                    <p className="text-lg font-bold" style={{ color: 'var(--text-2)' }}>Pendiente</p>
                    <p className="text-xs flex items-center gap-1 truncate" style={{ color: TEXTO_DETALLE }}>
                      <Fingerprint size={13} aria-hidden className="shrink-0" /> {ingresoConHuella(asistenciaHoy.notas) ? 'Con tu huella al irte' : 'En el inicio o con tu huella'}
                    </p>
                  </>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODALS                                                              */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      {/* ── Obra ──────────────────────────────────────────────────────────── */}
      <MarcacionModal
        open={showObra}
        onClose={() => { setShowObra(false); setNotaTexto('') }}
        busy={guardando}
        icon={<HardHat size={24} />} tint="var(--blue)" tintBg="var(--blue-light)"
        title="Ingreso en obra" subtitle="Marca tu ingreso desde la obra"
        actionLabel="Registrar ingreso" actionDisabled={!notaTexto.trim()}
        onAction={() => procesarRemoto('obra', 'Ingreso en')}
      >
        <NoteInput label="Obra o proyecto" value={notaTexto} onChange={setNotaTexto} placeholder="Ej. Obra San Isidro, Proyecto BCP..." disabled={guardando} />
        <GpsHint />
      </MarcacionModal>

      {/* ── Externo ───────────────────────────────────────────────────────── */}
      <MarcacionModal
        open={showExterno}
        onClose={() => { setShowExterno(false); setNotaTexto('') }}
        busy={guardando}
        icon={<Store size={24} />} tint="var(--purple)" tintBg="var(--purple-light)"
        title="Marcación externa" subtitle="Gestión, visita o comisión fuera de sede"
        actionLabel="Registrar ingreso" actionDisabled={!notaTexto.trim()}
        onAction={() => procesarRemoto('externo', 'Marcación Externa')}
      >
        <NoteInput label="Lugar o motivo" value={notaTexto} onChange={setNotaTexto} placeholder="Ej. Cita Essalud, recojo de EPPs..." disabled={guardando} />
        <GpsHint />
      </MarcacionModal>

      {/* ── Nocturno ──────────────────────────────────────────────────────── */}
      <MarcacionModal
        open={showNocturno}
        onClose={() => { setShowNocturno(false); setNotaTexto(''); setHoraSeleccionada(null) }}
        busy={guardando}
        icon={<Moon size={24} />} tint="var(--amber)" tintBg="var(--amber-light)"
        title="Turno nocturno" subtitle="Ingreso para jornada de noche"
        actionLabel="Registrar ingreso" actionDisabled={!horaSeleccionada || !notaTexto.trim()}
        onAction={procesarNocturno}
      >
        <span className="mb-2 block text-sm font-semibold" style={{ color: 'var(--text-1)' }}>Hora de ingreso</span>
        <div className="mb-4 grid grid-cols-5 gap-2" role="radiogroup" aria-label="Hora de ingreso">
          {HORAS_NOCTURNAS.map(({ hora, label }) => {
            const sel = horaSeleccionada === hora
            return (
              <button
                key={hora}
                role="radio" aria-checked={sel}
                onClick={() => setHoraSeleccionada(hora)}
                disabled={guardando}
                className="h-11 rounded-xl border text-[13px] transition-colors"
                style={{
                  background:  sel ? 'var(--blue)' : '#FFFFFF',
                  borderColor: sel ? 'var(--blue)' : 'var(--border)',
                  color:       sel ? '#FFFFFF' : 'var(--text-1)',
                  fontWeight:  sel ? 600 : 500,
                }}
              >
                {label}
              </button>
            )
          })}
        </div>
        <NoteInput label="Lugar u obra" value={notaTexto} onChange={setNotaTexto} placeholder="Ej. Obra Callao, Planta Lima..." disabled={guardando} />
        <GpsHint />
      </MarcacionModal>

      {/* ── Nota / Salida remota ──────────────────────────────────────────── */}
      <MarcacionModal
        open={showNota}
        onClose={() => { setShowNota(false); setIsRemoteExit(false) }}
        busy={guardando}
        icon={isRemoteExit ? <MapPin size={24} /> : <Edit3 size={24} />}
        tint={isRemoteExit ? 'var(--red)' : 'var(--blue)'} tintBg={isRemoteExit ? 'var(--red-light)' : 'var(--blue-light)'}
        title={isRemoteExit ? 'Salida externa' : 'Motivo de salida'}
        subtitle={isRemoteExit ? 'Estás fuera de la oficina. Indica desde dónde marcas' : 'Quedará guardado junto a tu asistencia'}
        actionLabel={isRemoteExit ? 'Registrar salida' : 'Guardar motivo'} actionDisabled={!notaTexto.trim()}
        onAction={handleGuardarNota}
      >
        <NoteInput
          label={isRemoteExit ? 'Lugar u obra actual' : 'Motivo'}
          value={notaTexto} onChange={setNotaTexto}
          placeholder={isRemoteExit ? 'Ej. Obra Callao, oficina del cliente...' : 'Ej. Salida por comisión, malestar físico...'}
          disabled={guardando}
        />
        {isRemoteExit && <GpsHint />}
      </MarcacionModal>

      {/* ── Calendario (Bottom Sheet) ─────────────────────────────────────── */}
      <AnimatePresence>
        {showCalendar && (
          <motion.div className="fixed inset-0 z-50 flex items-stretch justify-center"
            style={{ background: 'rgba(30,27,75,0.45)', backdropFilter: 'blur(8px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShowCalendar(false)}>
            <motion.div
              className="w-full max-w-lg p-5 pt-[calc(env(safe-area-inset-top)+16px)] pb-[calc(env(safe-area-inset-bottom)+24px)] flex flex-col"
              style={{ background: 'var(--bg)', minHeight: '100vh' }}
              initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              onClick={e => e.stopPropagation()}
            >
              <ScreenTopBar
                title="Calendario"
                subtitle="Asistencias, salidas y ausencias"
                icon={<Calendar size={20} />}
                onBack={() => setShowCalendar(false)}
              />
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="text-xl font-bold capitalize" style={{ color: 'var(--text-1)' }}>{format(targetDate, 'MMMM yyyy', { locale: es })}</p>
                  <p className="text-xs" style={{ color: 'var(--text-2)' }}>Toca un día para ver el detalle</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setTargetDate(new Date(targetDate.getFullYear(), targetDate.getMonth() - 1))}
                    aria-label="Mes anterior"
                    className="w-10 h-10 rounded-full flex items-center justify-center border"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-1)' }}>
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    onClick={() => {
                      const next = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1)
                      if (next <= new Date()) setTargetDate(next)
                    }}
                    disabled={new Date(targetDate.getFullYear(), targetDate.getMonth() + 1) > new Date()}
                    aria-label="Mes siguiente"
                    className="w-10 h-10 rounded-full flex items-center justify-center border disabled:opacity-30"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-1)' }}>
                    <ChevronRight size={18} />
                  </button>
                </div>
              </div>

              {loadingCal ? (
                <div className="flex-1 flex items-center justify-center py-12">
                  <Loader2 className="animate-spin" size={36} style={{ color: 'var(--blue)' }} />
                </div>
              ) : (
                <div className="overflow-y-auto scrollbar-hide flex-1">
                  {renderCalendario()}
                  <div className="flex justify-center gap-5 mt-6 p-4 rounded-2xl" style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border)' }}>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full" style={{ background: 'var(--green)', boxShadow: '0 0 8px rgba(5,150,105,0.5)' }} />
                      <span className="text-xs font-semibold" style={{ color: 'var(--text-2)' }}>Puntual</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full" style={{ background: 'var(--red)', boxShadow: '0 0 8px rgba(220,38,38,0.4)' }} />
                      <span className="text-xs font-semibold" style={{ color: 'var(--text-2)' }}>Tardanza</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full" style={{ background: 'var(--blue)', boxShadow: '0 0 8px rgba(37,99,235,0.38)' }} />
                      <span className="text-xs font-semibold" style={{ color: 'var(--text-2)' }}>Vacaciones</span>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Detalle del día ───────────────────────────────────────────────── */}
      <AnimatePresence>
        {showVacations && (
          <motion.div className="fixed inset-0 z-50 flex items-stretch justify-center"
            style={{ background: 'rgba(30,27,75,0.45)', backdropFilter: 'blur(8px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => !submittingVacation && setShowVacations(false)}>
            <motion.div
              className="w-full max-w-lg p-5 pt-[calc(env(safe-area-inset-top)+16px)] pb-[calc(env(safe-area-inset-bottom)+24px)] flex flex-col"
              style={{ background: 'var(--bg)', minHeight: '100vh' }}
              initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              onClick={e => e.stopPropagation()}
            >
              <ScreenTopBar
                title="Vacaciones"
                subtitle="Saldo y solicitudes"
                icon={<PlaneTakeoff size={20} />}
                onBack={() => !submittingVacation && setShowVacations(false)}
                right={
                  <button
                    onClick={() => void cargarVacaciones(perfil.dni, true)}
                    aria-label="Recargar"
                    className="w-10 h-10 rounded-full flex items-center justify-center"
                    style={{ color: 'var(--text-2)' }}>
                    <RefreshCw size={18} />
                  </button>
                }
              />
              <div className="overflow-y-auto scrollbar-hide flex-1 pr-1">
                {loadingVacaciones ? (
                  <div className="flex min-h-[240px] items-center justify-center">
                    <Loader2 className="animate-spin" size={32} style={{ color: 'var(--blue)' }} />
                  </div>
                ) : (
                  <div className="space-y-4 pb-2">
                    {vacacionesError && (
                      <div className="rounded-2xl px-4 py-3 text-sm font-semibold" style={{ background: 'var(--red-light)', color: 'var(--red)', border: '1.5px solid #FCA5A5' }}>
                        {vacacionesError}
                      </div>
                    )}
                    {vacacionesSaldo ? (
                      <div className="rounded-3xl p-5" style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border)' }}>
                        <p className="text-lg font-bold" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>
                          {vacacionesSaldo.trabajador_nombre}
                        </p>
                        <p className="text-sm font-semibold mt-1" style={{ color: 'var(--text-3)' }}>
                          {(vacacionesSaldo.area || perfil.area || 'Sin area')} · {(vacacionesSaldo.cargo || 'Sin cargo')}
                        </p>
                        <div className="grid grid-cols-2 gap-3 mt-5">
                          {(() => {
                            const periodo = num(vacacionesSaldo.periodo) || new Date().getFullYear()
                            const tiles: { label: string; value: number; color: string; bg: string; icon: React.ReactNode }[] = [
                              { label: 'Pendientes', value: pendingDisplay, color: 'var(--green)', bg: 'var(--green-light)', icon: <Wallet size={16} /> },
                              { label: 'Gozados', value: gozadosDisplay, color: 'var(--blue)', bg: 'var(--blue-light)', icon: <PlaneTakeoff size={16} /> },
                              { label: 'Periodos anteriores', value: periodosAnterioresDisplay, color: 'var(--text-2)', bg: 'var(--surface)', icon: <History size={16} /> },
                              { label: `Pend. ${periodo}`, value: pendingDisplay, color: '#D97706', bg: '#FEF3C7', icon: <Calendar size={16} /> },
                            ]
                            if (porVencerDisplay > 0) {
                              tiles.push({ label: 'Por vencer', value: porVencerDisplay, color: '#B45309', bg: '#FEF3C7', icon: <RefreshCw size={16} /> })
                            }
                            return tiles
                          })().map((item) => (
                            <div key={item.label} className="rounded-2xl p-4 border" style={{ background: item.bg, borderColor: 'var(--border)' }}>
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[11px] font-bold uppercase tracking-[0.12em]" style={{ color: item.color }}>{item.label}</span>
                                <span style={{ color: item.color }}>{item.icon}</span>
                              </div>
                              <p className="mt-3 text-2xl font-bold" style={{ color: item.color, fontFamily: 'Sora, sans-serif' }}>{item.value}</p>
                            </div>
                          ))}
                        </div>
                        <div className="mt-4 rounded-2xl px-4 py-3 border" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
                          <p className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: 'var(--text-3)' }}>Vencimiento actual</p>
                          <p className="mt-1 text-sm font-bold" style={{ color: 'var(--text-1)' }}>{formatShortDate(vacacionesSaldo.fecha_vencimiento)}</p>
                          <p className="mt-1 text-xs font-medium" style={{ color: 'var(--text-3)' }}>
                            Al aprobarse, los dias bajan de pendientes y suben a gozados en tiempo real.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-3xl p-5 text-center" style={{ background: 'var(--surface-2)', border: '1.5px dashed var(--border)' }}>
                        <p className="font-bold text-base" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>Sin saldo importado</p>
                        <p className="text-sm mt-2" style={{ color: 'var(--text-3)' }}>
                          Todavia no encontramos vacaciones cargadas para tu DNI en la hoja 2026.
                        </p>
                      </div>
                    )}
                    {vacacionesSaldo && (
                      <div className="rounded-3xl p-5" style={{ background: 'var(--surface)', border: '1.5px solid var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                        <div className="flex items-start justify-between gap-3 mb-4">
                          <div>
                            <h4 className="font-bold text-base" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>Solicitar vacaciones</h4>
                            <p className="text-xs font-semibold mt-1" style={{ color: 'var(--text-3)' }}>
                              Puedes pedirlas aunque tu saldo quede en positivo o negativo.
                            </p>
                          </div>
                          <span className="inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold" style={{ background: 'var(--blue-light)', color: 'var(--blue)' }}>
                            {diasSolicitadosPreview > 0 ? `${diasSolicitadosPreview} dia(s)` : 'Rango invalido'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="rounded-2xl p-4 border" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                            <p className="text-[10px] font-bold uppercase tracking-[0.12em]" style={{ color: 'var(--text-3)' }}>Desde</p>
                            <input type="date" value={vacationStart} onChange={e => setVacationStart(e.target.value)}
                              className="mt-2 w-full bg-transparent text-sm font-bold outline-none" style={{ color: 'var(--text-1)' }} />
                          </label>
                          <label className="rounded-2xl p-4 border" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                            <p className="text-[10px] font-bold uppercase tracking-[0.12em]" style={{ color: 'var(--text-3)' }}>Hasta</p>
                            <input type="date" value={vacationEnd} onChange={e => setVacationEnd(e.target.value)}
                              className="mt-2 w-full bg-transparent text-sm font-bold outline-none" style={{ color: 'var(--text-1)' }} />
                          </label>
                        </div>
                        <div className="mt-3 rounded-2xl border" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                          <textarea
                            value={vacationComment}
                            onChange={e => setVacationComment(e.target.value)}
                            rows={3}
                            placeholder="Comentario opcional para RRHH o jefatura..."
                            className="w-full resize-none rounded-2xl bg-transparent p-4 text-sm outline-none"
                            style={{ color: 'var(--text-1)' }}
                          />
                        </div>
                        <div className="mt-4 rounded-2xl px-4 py-3 border" style={{ background: 'var(--blue-light)', borderColor: '#BFDBFE' }}>
                          <p className="text-xs font-semibold" style={{ color: 'var(--blue)' }}>
                            Resumen: {Math.max(diasSolicitadosPreview, 0)} dia(s) calendario · saldo visible actual {pendingDisplay}
                          </p>
                        </div>
                        <motion.button
                          onClick={handleSolicitarVacaciones}
                          disabled={submittingVacation || diasSolicitadosPreview <= 0}
                          className="mt-4 w-full py-4 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 disabled:opacity-50"
                          style={{ background: 'var(--blue)', boxShadow: 'var(--shadow-md)' }}
                          whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}
                        >
                          {submittingVacation ? <Loader2 className="animate-spin" size={18} /> : <><PlaneTakeoff size={16} /> SOLICITAR VACACIONES</>}
                        </motion.button>
                      </div>
                    )}
                    <div className="rounded-3xl p-5" style={{ background: 'var(--surface)', border: '1.5px solid var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                      <h4 className="font-bold text-base" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>Historial de solicitudes</h4>
                      <p className="text-xs font-semibold mt-1 mb-4" style={{ color: 'var(--text-3)' }}>
                        Cuando una solicitud queda aprobada, tu saldo visible se recalcula automaticamente.
                      </p>
                      {vacacionesSolicitudes.length === 0 ? (
                        <div className="rounded-2xl border px-4 py-8 text-center text-sm font-semibold" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-3)' }}>
                          Aun no tienes solicitudes registradas.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {vacacionesSolicitudes.map((item) => {
                            const status = normalizeStatus(item.estado)
                            const badgeBg = status === 'aprobada' ? 'var(--green-light)' : status === 'cancelada' ? 'var(--red-light)' : '#FEF3C7'
                            const badgeColor = status === 'aprobada' ? 'var(--green)' : status === 'cancelada' ? 'var(--red)' : '#B45309'
                            return (
                              <div key={item.id} className="rounded-2xl p-4 border" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                                <div className="flex items-start justify-between gap-3">
                                  <div>
                                    <p className="text-sm font-bold" style={{ color: 'var(--text-1)' }}>
                                      {formatVacationRangeLabel(item.fecha_inicio, item.fecha_fin)}
                                    </p>
                                    <p className="text-xs mt-1" style={{ color: 'var(--text-3)' }}>
                                      {num(item.dias_solicitados)} dia(s)
                                    </p>
                                  </div>
                                  <span className="inline-flex rounded-full px-3 py-1 text-[10px] font-bold uppercase"
                                    style={{ background: badgeBg, color: badgeColor }}>
                                    {status === 'cancelada' ? 'rechazada' : status}
                                  </span>
                                </div>
                                {(item.saldo_antes != null || item.saldo_despues != null) && (
                                  <div className="mt-3 flex items-center justify-between rounded-xl px-3 py-2 border"
                                    style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
                                    <span className="text-[11px] font-bold uppercase tracking-[0.12em]" style={{ color: 'var(--text-3)' }}>Saldo</span>
                                    <span className="text-sm font-bold" style={{ color: 'var(--text-1)' }}>
                                      {item.saldo_antes ?? '—'} {'->'} {item.saldo_despues ?? '—'}
                                    </span>
                                  </div>
                                )}
                                {item.comentario && (
                                  <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--text-2)' }}>
                                    {item.comentario}
                                  </p>
                                )}
                                {item.created_at && (
                                  <p className="mt-3 text-[11px] font-medium" style={{ color: 'var(--text-3)' }}>
                                    Registrada: {formatDateTimeLabel(item.created_at)}
                                  </p>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedVacationDay && (
          <motion.div className="fixed inset-0 z-[60] flex items-center justify-center p-5"
            style={{ background: 'rgba(30,27,75,0.5)', backdropFilter: 'blur(12px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setSelectedVacationDay(null)}>
            <motion.div
              className="w-full max-w-sm rounded-3xl p-7 relative overflow-hidden"
              style={{ background: 'var(--surface)', boxShadow: 'var(--shadow-lg)', border: '1.5px solid var(--border)' }}
              initial={{ scale: 0.9, y: 16 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, y: 16 }}
              transition={{ type: 'spring', stiffness: 450, damping: 30 }}
              onClick={e => e.stopPropagation()}
            >
              <div className="flex flex-col items-center text-center relative z-10">
                <div className="w-16 h-16 rounded-full flex items-center justify-center mb-4" style={{ background: 'var(--blue-light)' }}>
                  <PlaneTakeoff size={32} style={{ color: 'var(--blue)' }} />
                </div>
                <h3 className="text-2xl font-bold capitalize" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>
                  {format(parseISO(selectedVacationDay.fecha), "EEEE dd", { locale: es })}
                </h3>
                <p className="text-sm font-medium capitalize mt-0.5" style={{ color: 'var(--text-3)' }}>
                  {format(parseISO(selectedVacationDay.fecha), "MMMM yyyy", { locale: es })}
                </p>
                <span className="mt-3 px-4 py-1.5 rounded-lg text-xs font-bold tracking-wider uppercase"
                  style={{ background: 'var(--blue-light)', color: 'var(--blue)', border: '1.5px solid #93C5FD' }}>
                  Vacaciones aprobadas
                </span>
                <div className="w-full mt-6 space-y-3">
                  {selectedVacationDay.solicitudes.map((item) => (
                    <div key={item.id} className="rounded-2xl p-4 text-left"
                      style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border)' }}>
                      <p className="text-sm font-bold" style={{ color: 'var(--text-1)' }}>
                        {formatVacationRangeLabel(item.fecha_inicio, item.fecha_fin)}
                      </p>
                      <p className="text-xs mt-1" style={{ color: 'var(--text-3)' }}>
                        {num(item.dias_solicitados)} dia(s) aprobados
                      </p>
                      {item.comentario && (
                        <p className="text-sm mt-3 leading-relaxed" style={{ color: 'var(--text-2)' }}>
                          {item.comentario}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <motion.button onClick={() => setSelectedVacationDay(null)}
                  className="w-full mt-6 py-4 rounded-2xl font-bold text-sm"
                  style={{ background: 'var(--surface-2)', color: 'var(--text-2)', border: '1.5px solid var(--border)' }}
                  whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}>
                  Cerrar
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showMedicalLeave && (
          <motion.div className="fixed inset-0 z-50 flex items-stretch justify-center"
            style={{ background: 'rgba(49,46,129,0.45)', backdropFilter: 'blur(10px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => !submittingMedical && setShowMedicalLeave(false)}>
            <motion.div
              className="w-full max-w-lg p-5 pt-[calc(env(safe-area-inset-top)+16px)] pb-[calc(env(safe-area-inset-bottom)+24px)] flex flex-col"
              style={{ background: 'var(--bg)', minHeight: '100vh' }}
              initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              onClick={e => e.stopPropagation()}
            >
              <ScreenTopBar
                title="Descanso médico"
                subtitle="Envía tu certificado a RRHH"
                icon={<Stethoscope size={20} />}
                onBack={() => !submittingMedical && setShowMedicalLeave(false)}
              />

              <div className="overflow-y-auto scrollbar-hide flex-1 pr-1 space-y-5">
                <motion.div
                  className="rounded-2xl p-5 border relative overflow-hidden"
                  style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                  initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                >
                  <p className="text-base font-semibold mb-1" style={{ color: 'var(--text-1)' }}>Nueva solicitud</p>
                  <p className="text-[13px] mb-4" style={{ color: 'var(--text-2)' }}>Sube una evidencia y RRHH la revisará desde el panel web.</p>

                  <div className="grid grid-cols-2 gap-3 relative z-10">
                    <label className="space-y-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.16em]" style={{ color: 'var(--text-3)' }}>Desde</span>
                      <input type="date" value={medicalStart} onChange={(e) => {
                        setMedicalStart(e.target.value)
                        if (medicalEnd < e.target.value) setMedicalEnd(e.target.value)
                      }} className="w-full rounded-2xl border px-3 py-3 text-sm font-bold outline-none" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-1)' }} />
                    </label>
                    <label className="space-y-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.16em]" style={{ color: 'var(--text-3)' }}>Hasta</span>
                      <input type="date" value={medicalEnd} onChange={(e) => {
                        setMedicalEnd(e.target.value)
                        if (medicalStart > e.target.value) setMedicalStart(e.target.value)
                      }} className="w-full rounded-2xl border px-3 py-3 text-sm font-bold outline-none" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-1)' }} />
                    </label>
                  </div>

                  <label className="mt-4 block space-y-2 relative z-10">
                    <span className="text-[10px] font-bold uppercase tracking-[0.16em]" style={{ color: 'var(--text-3)' }}>Comentario</span>
                    <textarea
                      value={medicalComment}
                      onChange={(e) => setMedicalComment(e.target.value.slice(0, 280))}
                      placeholder="Ejemplo: descanso por indicacion medica, adjunto certificado."
                      className="min-h-[112px] w-full resize-none rounded-2xl border px-4 py-3 text-sm font-semibold outline-none"
                      style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-1)' }}
                    />
                  </label>

                  <input ref={medicalCameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => {
                    handleMedicalFiles(e.target.files)
                    e.currentTarget.value = ''
                  }} />
                  <input ref={medicalGalleryRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => {
                    handleMedicalFiles(e.target.files)
                    e.currentTarget.value = ''
                  }} />

                  <div className="mt-4 grid grid-cols-2 gap-3 relative z-10">
                    <motion.button type="button" onClick={() => medicalCameraRef.current?.click()} className="rounded-2xl border px-3 py-4 flex flex-col items-center gap-2 font-bold text-sm"
                      style={{ background: 'var(--surface-2)', color: 'var(--blue)', borderColor: 'var(--border)' }} whileTap={{ scale: 0.97 }}>
                      <Camera size={22} /> Tomar foto
                    </motion.button>
                    <motion.button type="button" onClick={() => medicalGalleryRef.current?.click()} className="rounded-2xl border px-3 py-4 flex flex-col items-center gap-2 font-bold text-sm"
                      style={{ background: 'var(--surface-2)', color: 'var(--blue)', borderColor: 'var(--border)' }} whileTap={{ scale: 0.97 }}>
                      <Upload size={22} /> Subir fotos
                    </motion.button>
                  </div>

                  <AnimatePresence>
                    {medicalFiles.length > 0 && (
                      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
                        className="mt-4 rounded-2xl border px-4 py-3 flex items-center gap-3 relative z-10"
                        style={{ background: '#DCFCE7', borderColor: '#86EFAC', color: '#166534' }}>
                        <CheckCircle2 size={20} />
                        <div className="flex-1">
                          <p className="font-bold text-sm">{medicalFiles.length} evidencia(s) lista(s)</p>
                          <p className="text-xs font-semibold opacity-75">Maximo 8 fotos por solicitud</p>
                        </div>
                        <button type="button" onClick={() => setMedicalFiles([])} className="text-xs font-bold">Limpiar</button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <motion.button
                    onClick={submitMedicalLeave}
                    disabled={submittingMedical}
                    className="relative z-10 mt-4 w-full py-4 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 disabled:opacity-60"
                    style={{ background: 'var(--blue)' }}
                    whileTap={{ scale: 0.98 }}>
                    {submittingMedical ? <Loader2 className="animate-spin" size={18} /> : <><Send size={17} /> Enviar a RRHH</>}
                  </motion.button>
                </motion.div>

                <div className="rounded-2xl border p-5" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: 'var(--text-3)' }}>Historial</p>
                      <h4 className="font-bold text-lg" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>Tus solicitudes</h4>
                    </div>
                    <button onClick={() => perfil && cargarDescansosMedicos(perfil.dni, true)} className="w-10 h-10 rounded-2xl border flex items-center justify-center" style={{ background: 'white', borderColor: 'var(--border)', color: 'var(--text-2)' }}>
                      {loadingMedical ? <Loader2 className="animate-spin" size={17} /> : <RefreshCw size={17} />}
                    </button>
                  </div>

                  {loadingMedical ? (
                    <div className="py-8 flex justify-center"><Loader2 className="animate-spin" size={26} style={{ color: '#7C3AED' }} /></div>
                  ) : medicalRequests.length === 0 ? (
                    <div className="rounded-2xl border px-4 py-7 text-center text-sm font-semibold" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-3)' }}>
                      Todavia no tienes descansos medicos enviados.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {medicalRequests.map((item, index) => {
                        const status = normalizeStatus(item.estado)
                        const statusColor = status === 'aprobada' ? 'var(--green)' : status === 'rechazada' ? 'var(--red)' : '#B45309'
                        const statusBg = status === 'aprobada' ? 'var(--green-light)' : status === 'rechazada' ? 'var(--red-light)' : '#FEF3C7'
                        const urls = (item.evidencia_urls ?? []).filter(Boolean)
                        if (!urls.length && item.evidencia_url) urls.push(item.evidencia_url)
                        return (
                          <motion.div key={item.id} className="rounded-2xl border p-4"
                            style={{ background: 'white', borderColor: 'var(--border)' }}
                            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}>
                            <div className="flex items-start gap-3">
                              <div className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" style={{ background: statusBg, color: statusColor }}>
                                <Stethoscope size={21} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="font-bold text-sm" style={{ color: 'var(--text-1)' }}>{item.fecha_inicio} al {item.fecha_fin}</p>
                                <p className="text-xs font-semibold mt-1 line-clamp-2" style={{ color: 'var(--text-3)' }}>{item.comentario || 'Sin comentario'}</p>
                              </div>
                              <span className="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase" style={{ background: statusBg, color: statusColor }}>
                                {status}
                              </span>
                            </div>
                            {urls.length > 0 && (
                              <button onClick={() => window.open(urls[0], '_blank', 'noopener,noreferrer')} className="mt-3 w-full rounded-2xl border px-3 py-2.5 flex items-center justify-center gap-2 text-xs font-bold"
                                style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-2)' }}>
                                <ImageIcon size={16} /> Ver evidencia enviada ({urls.length})
                              </button>
                            )}
                          </motion.div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <OnboardingTour
        open={showTour}
        onFinish={() => {
          setShowTour(false)
          try { localStorage.setItem('TOUR_SEEN', '1') } catch {}
        }}
      />

      {/* País: se pide una vez (después de empresa) y define el reloj de puntualidad */}
      <CountryPickerModal
        open={Boolean(perfil && perfil.empresa && !perfil.pais)}
        currentCode={null}
        onSelected={async (code) => {
          if (!perfil) return
          const dni = perfil.dni
          setPerfil({ ...perfil, pais: code })
          try { localStorage.setItem('RUAG_PAIS', code) } catch {}
          try {
            const { error } = await supabase.from('fotocheck_perfiles').update({ pais: code }).eq('dni', dni)
            if (error) throw error
            toast.success(`País guardado: ${countryOf(code).flag} ${countryOf(code).name}`)
          } catch (e: any) {
            toast.error(`No se pudo guardar el país: ${e?.message ?? 'error'}`)
          }
        }}
      />

      <CompanyPickerModal
        open={Boolean(perfil && !perfil.empresa)}
        onSelected={async (code) => {
          if (!perfil) return
          const dni = perfil.dni
          setPerfil({ ...perfil, empresa: code })
          try { localStorage.setItem('RUAG_EMPRESA', code) } catch {}
          try {
            const { error } = await supabase
              .from('fotocheck_perfiles')
              .update({ empresa: code })
              .eq('dni', dni)
            if (error) throw error
            toast.success(`Empresa guardada: ${code}`)
          } catch (e: any) {
            toast.error(`No se pudo guardar: ${e?.message ?? 'error'}`)
          }
        }}
      />

      <AnimatePresence>
        {showUpdates && (
          <WorkerInfoScreen
            title="Actualizaciones"
            subtitle="Novedades de la app"
            icon={<Megaphone size={20} />}
            onClose={() => setShowUpdates(false)}
            items={[
              ['v5.0 - Cumpleaños', 'Mira qué cumpleaños se acercan y el día que cumplen tus compañeros.'],
              ['v4.9 - Ranking separado', 'Ranking puntual y ranking tardanza ahora son accesos independientes.'],
              ['v4.8 - Descanso medico', 'Puedes subir una o varias evidencias y revisar el historial de aprobacion.'],
              ['v4.7 - Nuevo diseño', 'Menú, fotocheck y pantallas con un diseño más claro y profesional.'],
              ['v4.6 - Modo offline', 'El fotocheck y la asistencia pueden mantenerse hasta recuperar conexion.'],
              ['v4.5 - Vacaciones en tiempo real', 'Las solicitudes y estados se actualizan sin cerrar la app.'],
            ]}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showBirthdays && (
          <BirthdaysScreen myDni={perfil?.dni} onClose={() => setShowBirthdays(false)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showProfileEditor && perfil && (
          <ProfileEditorModal
            open={showProfileEditor}
            perfil={perfil}
            photoSrc={profilePhotoSrc}
            uploading={uploadingPhoto}
            saving={savingProfile}
            onPickPhoto={() => fileInputRef.current?.click()}
            onClose={() => setShowProfileEditor(false)}
            onSave={(next) => void saveProfileChanges(next)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        <BirthdayPromptModal
          open={showBirthdayPrompt}
          value={birthdayDraft}
          onChange={setBirthdayDraft}
          onSave={() => void saveBirthday()}
          onSkip={skipBirthdayPrompt}
          saving={savingBirthday}
        />
      </AnimatePresence>

      <AnimatePresence>
        {selectedDay && (
          <motion.div className="fixed inset-0 z-[60] flex items-center justify-center p-5"
            style={{ background: 'rgba(30,27,75,0.5)', backdropFilter: 'blur(12px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setSelectedDay(null)}>
            <motion.div
              className="w-full max-w-sm rounded-3xl p-7 relative overflow-hidden"
              style={{ background: 'var(--surface)', boxShadow: 'var(--shadow-lg)', border: '1.5px solid var(--border)' }}
              initial={{ scale: 0.9, y: 16 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, y: 16 }}
              transition={{ type: 'spring', stiffness: 450, damping: 30 }}
              onClick={e => e.stopPropagation()}
            >
              {/* Color header */}
              <div className="absolute top-0 left-0 right-0 h-24 opacity-40"
                style={{ background: `linear-gradient(to bottom, ${selectedDay.estado_ingreso === 'PUNTUAL' ? 'rgba(5,150,105,0.2)' : 'rgba(220,38,38,0.2)'}, transparent)` }} />

              <div className="flex flex-col items-center text-center relative z-10">
                <div className="w-16 h-16 rounded-full flex items-center justify-center mb-4"
                  style={{ background: selectedDay.estado_ingreso === 'PUNTUAL' ? 'var(--green-light)' : 'var(--red-light)' }}>
                  {selectedDay.estado_ingreso === 'PUNTUAL'
                    ? <CheckCircle2 size={36} style={{ color: 'var(--green)' }} />
                    : <AlertTriangle size={36} style={{ color: 'var(--red)' }} />}
                </div>

                <h3 className="text-2xl font-bold capitalize" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>
                  {selectedDay.fecha ? format(parseISO(selectedDay.fecha), "EEEE dd", { locale: es }) : '—'}
                </h3>
                <p className="text-sm font-medium capitalize mt-0.5" style={{ color: 'var(--text-3)' }}>
                  {selectedDay.fecha ? format(parseISO(selectedDay.fecha), "MMMM yyyy", { locale: es }) : ''}
                </p>

                <span className="mt-3 px-4 py-1.5 rounded-lg text-xs font-bold tracking-wider uppercase"
                  style={{
                    background: selectedDay.estado_ingreso === 'PUNTUAL' ? 'var(--green-light)' : 'var(--red-light)',
                    color: selectedDay.estado_ingreso === 'PUNTUAL' ? 'var(--green)' : 'var(--red)',
                    border: `1.5px solid ${selectedDay.estado_ingreso === 'PUNTUAL' ? '#6EE7B7' : '#FCA5A5'}`,
                  }}>
                  {selectedDay.estado_ingreso}
                </span>

                <div className="w-full flex gap-3 mt-6">
                  {[
                    { label: 'INGRESO', time: formatTimeLima(selectedDay.hora_ingreso) },
                    { label: 'SALIDA',  time: formatTimeLima(selectedDay.hora_salida) },
                  ].map(({ label, time }) => (
                    <div key={label} className="flex-1 rounded-2xl p-4 text-center"
                      style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border)' }}>
                      <p className="text-[10px] font-bold uppercase tracking-widest mb-1" style={{ color: 'var(--text-3)' }}>{label}</p>
                      <p className="font-bold text-lg" style={{ color: 'var(--text-1)', fontFamily: 'Sora, sans-serif' }}>{time}</p>
                    </div>
                  ))}
                </div>

                {selectedDay.notas && (
                  <div className="w-full mt-4 p-4 rounded-2xl text-left" style={{ background: 'var(--surface-2)', border: '1.5px solid var(--border)' }}>
                    <p className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: 'var(--text-3)' }}>Notas</p>
                    <p className="text-sm font-medium leading-relaxed whitespace-pre-line" style={{ color: 'var(--text-2)' }}>{selectedDay.notas}</p>
                  </div>
                )}

                <motion.button onClick={() => setSelectedDay(null)}
                  className="w-full mt-6 py-4 rounded-2xl font-bold text-sm"
                  style={{ background: 'var(--surface-2)', color: 'var(--text-2)', border: '1.5px solid var(--border)' }}
                  whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}>
                  Cerrar
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Logros (Bottom Sheet) ─────────────────────────────────────────── */}
      <AnimatePresence>
        {showLogros && (
          <motion.div className="fixed inset-0 z-50 flex items-stretch justify-center"
            style={{ background: 'rgba(30,27,75,0.45)', backdropFilter: 'blur(8px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShowLogros(false)}>
            <motion.div
              className="w-full max-w-lg p-5 pt-[calc(env(safe-area-inset-top)+16px)] pb-[calc(env(safe-area-inset-bottom)+24px)] flex flex-col"
              style={{ background: 'var(--bg)', minHeight: '100vh' }}
              initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              onClick={e => e.stopPropagation()}
            >
              <ScreenTopBar
                title="Logros"
                subtitle="Tus insignias y progreso"
                icon={<Trophy size={20} />}
                onBack={() => setShowLogros(false)}
              />

              <div className="rounded-2xl border p-4 mb-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
                <p className="flex items-baseline gap-1.5">
                  <span className="text-[28px] font-bold leading-none" style={{ color: 'var(--text-1)' }}>{unlockedLogros.length}</span>
                  <span className="text-sm" style={{ color: 'var(--text-2)' }}>de {TODOS_LOS_LOGROS.length} insignias desbloqueadas</span>
                </p>
                <div className="w-full h-1.5 rounded-full overflow-hidden mt-3" style={{ background: 'var(--surface-2)' }}>
                  <motion.div className="h-full rounded-full"
                    style={{ background: 'var(--gold)' }}
                    initial={{ width: 0 }}
                    animate={{ width: `${(unlockedLogros.length / TODOS_LOS_LOGROS.length) * 100}%` }}
                    transition={{ duration: 0.8, ease: 'easeOut', delay: 0.15 }}
                  />
                </div>
              </div>

              <div className="overflow-y-auto scrollbar-hide flex-1 pb-4 space-y-3">
                {TODOS_LOS_LOGROS.map((logro, i) => {
                  const unlocked = unlockedLogros.includes(logro.id)
                  return (
                    <motion.div
                      key={logro.id}
                      className="flex items-center p-4 rounded-2xl border transition-all"
                      style={{
                        background:   unlocked ? 'var(--surface)' : 'var(--surface-2)',
                        borderColor:  'var(--border)',
                      }}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.04 }}
                    >
                      <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border"
                        style={{
                          background:  unlocked ? 'var(--gold-light)' : 'var(--surface)',
                          borderColor: unlocked ? 'rgba(217,119,6,0.3)' : 'var(--border)',
                          color: unlocked ? 'var(--gold)' : 'var(--text-3)',
                        }}>
                        {unlocked ? LOGRO_ICONS[logro.id] : <Lock size={18} />}
                      </div>
                      <div className="ml-4 flex-1">
                        <h4 className="font-semibold text-[15px]" style={{ color: unlocked ? 'var(--text-1)' : 'var(--text-3)' }}>
                          {logro.titulo}
                        </h4>
                        <p className="text-xs font-medium mt-0.5 leading-snug" style={{ color: unlocked ? 'var(--text-2)' : 'var(--text-3)' }}>
                          {logro.desc}
                        </p>
                      </div>
                      {unlocked && <CheckCircle2 size={20} className="ml-2 shrink-0" style={{ color: 'var(--green)' }} />}
                    </motion.div>
                  )
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Achievement Modal ─────────────────────────────────────────────── */}
      <AnimatePresence>
        {achievement && (
          <motion.div
            className="fixed inset-0 z-[100] flex items-center justify-center"
            style={{ background: 'rgba(30,27,75,0.92)', backdropFilter: 'blur(16px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setAchievement(null)}
          >
            <motion.div
              className="flex flex-col items-center px-8 text-center"
              initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 350, damping: 22 }}
              onClick={e => e.stopPropagation()}
            >
              <div className="relative mb-8">
                <div className="absolute inset-0 rounded-full opacity-50"
                  style={{ background: 'radial-gradient(circle, rgba(217,119,6,0.6), transparent 70%)', filter: 'blur(20px)' }} />
                <div className="text-8xl relative z-10" style={{ animation: 'float 3s ease-in-out infinite' }}>
                  {achievement.emoji}
                </div>
              </div>

              <div className="px-5 py-1.5 rounded-full mb-4"
                style={{ background: 'rgba(217,119,6,0.15)', border: '1.5px solid rgba(251,191,36,0.4)' }}>
                <span className="text-xs font-bold tracking-widest uppercase" style={{ color: '#FBBF24' }}>
                  ¡NUEVO TROFEO!
                </span>
              </div>

              <h2 className="text-4xl font-bold text-white mb-3" style={{ fontFamily: 'Sora, sans-serif' }}>
                {achievement.titulo}
              </h2>
              <p className="text-base mb-10 max-w-xs" style={{ color: 'rgba(255,255,255,0.65)' }}>
                {achievement.desc}
              </p>

              <motion.button
                onClick={() => setAchievement(null)}
                className="px-12 py-4 rounded-2xl font-bold text-lg"
                style={{
                  background: 'linear-gradient(135deg, #F59E0B, #D97706)',
                  color: '#1E1B4B',
                  boxShadow: '0 12px 40px rgba(217,119,6,0.45)',
                  fontFamily: 'Sora, sans-serif',
                }}
                whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.96 }}
              >
                ¡Genial!
              </motion.button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Inicio (dashboard) ──────────────────────────────────────────────────────

type EstadoDia = 'puntual' | 'tardanza' | 'falta' | 'vacaciones' | 'feriado' | 'hoy' | 'futuro' | 'vacio'
type DiaSemana = { letra: string; fecha: string; estado: EstadoDia; hora?: string }
type Proximo = { titulo: string; detalle: string; cumple: boolean; dias: number }

const sumarDias = (key: string, n: number) => {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const horaCorta = (iso: string, pais?: string | null) => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezoneOf(pais), hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date(iso))
  return `${parts.find((p) => p.type === 'hour')?.value ?? ''}:${parts.find((p) => p.type === 'minute')?.value ?? ''}`
}

// "8:52 a. m." (sin cero inicial, igual que Android).
const horaLarga = (iso: string, pais?: string | null) =>
  new Intl.DateTimeFormat('es-PE', { timeZone: timezoneOf(pais), hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso))

const cargarFeriadosApi = async (desde: string, hasta: string): Promise<{ fecha: string; motivo?: string }[]> =>
  fetch(`/api/feriados?from=${desde}&to=${hasta}`)
    .then((r) => (r.ok ? r.json() : { feriados: [] }))
    .then((j) => j.feriados ?? [])
    .catch(() => [])

// Misma regla que el Historial: falta = día laboral pasado sin marca, sin vacaciones ni feriado, desde el primer registro.
async function cargarSemana(dni: string, pais?: string | null): Promise<DiaSemana[]> {
  const hoy = countryDateKey(pais)
  const lunes = sumarDias(hoy, -((new Date(`${hoy}T12:00:00Z`).getUTCDay() + 6) % 7))
  const dias = [0, 1, 2, 3, 4].map((i) => sumarDias(lunes, i))
  const [marcasR, primeroR, vacR, feriados] = await Promise.all([
    supabase.from('registro_asistencias').select('fecha, hora_ingreso, estado_ingreso')
      .eq('dni', dni).gte('fecha', dias[0]).lte('fecha', dias[4]).order('hora_ingreso', { ascending: true }),
    supabase.from('registro_asistencias').select('fecha').eq('dni', dni).order('hora_ingreso', { ascending: true }).limit(1).maybeSingle(),
    supabase.from('vacaciones_solicitudes').select('fecha_inicio, fecha_fin')
      .eq('dni', dni).eq('estado', 'aprobada').lte('fecha_inicio', dias[4]).gte('fecha_fin', dias[0]),
    cargarFeriadosApi(dias[0], dias[4]),
  ])
  if (marcasR.error) throw marcasR.error
  const marcas = marcasR.data ?? []
  const primero: string | null = primeroR.data?.fecha ?? null
  const vacaciones = vacR.data ?? []
  const feriadosSet = new Set(feriados.map((f) => f.fecha))
  const letras = ['L', 'M', 'M', 'J', 'V']
  return dias.map((fecha, i): DiaSemana => {
    const letra = letras[i]
    const m = marcas.find((x) => x.fecha === fecha)
    if (m?.estado_ingreso === 'INASISTENCIA') return { letra, fecha, estado: 'falta' }
    if (m) return { letra, fecha, estado: m.estado_ingreso === 'TARDANZA' ? 'tardanza' : 'puntual', hora: horaCorta(m.hora_ingreso, pais) }
    if (vacaciones.some((v) => v.fecha_inicio <= fecha && v.fecha_fin >= fecha)) return { letra, fecha, estado: 'vacaciones' }
    if (feriadosSet.has(fecha)) return { letra, fecha, estado: 'feriado' }
    if (fecha === hoy) return { letra, fecha, estado: 'hoy' }
    if (fecha > hoy) return { letra, fecha, estado: 'futuro' }
    if (!primero || fecha < primero) return { letra, fecha, estado: 'vacio' }
    return { letra, fecha, estado: 'falta' }
  })
}

// Orden de llegada a la oficina hoy (misma regla que la pantalla Ranking).
async function cargarRankingHoy(dni: string) {
  const { data, error } = await supabase.from('registro_asistencias').select('dni, estado_ingreso, notas')
    .eq('fecha', countryDateKey('PE')).order('hora_ingreso', { ascending: true }).limit(500)
  if (error) throw error
  const orden: string[] = []
  for (const r of data ?? []) {
    const n = String(r.notas ?? '').trim()
    if (r.estado_ingreso === 'INASISTENCIA') continue
    if (n && n !== 'Escaner Oficina' && !n.includes('[OFICINA]')) continue
    if (!orden.includes(r.dni)) orden.push(r.dni)
  }
  const i = orden.indexOf(dni)
  return { total: orden.length, posicion: i >= 0 ? i + 1 : null }
}

const nombreLegible = (n: string) => n.trim().toLowerCase().split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')

const cuandoEs = (dias: number, fecha: string) => {
  if (dias === 0) return 'Hoy'
  const texto = format(new Date(`${fecha}T12:00:00`), "EEEE d 'de' MMMM", { locale: es })
  return dias === 1 ? `Mañana, ${texto}` : texto.replace(/^./, (c) => c.toUpperCase())
}

// Cumpleaños de compañeros (7 días) y feriados (30 días), lo más cercano primero.
async function cargarProximos(dni: string, pais?: string | null): Promise<Proximo[]> {
  const hoy = countryDateKey(pais)
  const hoyMs = new Date(`${hoy}T12:00:00Z`).getTime()
  const [perfR, feriados] = await Promise.all([
    supabase.from('fotocheck_perfiles').select('dni, nombres_completos, area, fecha_cumpleanos').not('fecha_cumpleanos', 'is', null),
    cargarFeriadosApi(hoy, sumarDias(hoy, 30)),
  ])
  const items: Proximo[] = []
  const anio = Number(hoy.slice(0, 4))
  for (const p of perfR.data ?? []) {
    if (p.dni === dni || isInactiveArea(p.area)) continue
    const [, mes, dia] = String(p.fecha_cumpleanos).slice(0, 10).split('-').map(Number)
    if (!mes || !dia) continue
    const diaSeguro = mes === 2 && dia === 29 ? 28 : dia
    let fecha = `${anio}-${String(mes).padStart(2, '0')}-${String(diaSeguro).padStart(2, '0')}`
    if (fecha < hoy) fecha = `${anio + 1}${fecha.slice(4)}`
    const dias = Math.round((new Date(`${fecha}T12:00:00Z`).getTime() - hoyMs) / 86400000)
    if (dias <= 7) items.push({ titulo: `${dias === 0 ? 'Hoy cumple' : 'Cumpleaños de'} ${nombreLegible(p.nombres_completos)}`, detalle: cuandoEs(dias, fecha), cumple: true, dias })
  }
  for (const f of feriados) {
    const dias = Math.round((new Date(`${f.fecha}T12:00:00Z`).getTime() - hoyMs) / 86400000)
    const motivo = String(f.motivo ?? '').trim()
    items.push({ titulo: !motivo || motivo.toLowerCase() === 'feriado' ? 'Feriado' : `Feriado: ${motivo}`, detalle: cuandoEs(dias, f.fecha), cumple: false, dias })
  }
  return items.sort((a, b) => a.dias - b.dias).slice(0, 3)
}

// Ingreso marcado con huella en el equipo de la oficina: su salida también se marca con huella.
const ingresoConHuella = (notas?: string | null) => !notas || notas.startsWith('Escaner Oficina')

// De dónde viene la salida: la app agrega "Salida Externa:" cuando se marca fuera de la oficina.
const origenSalida = (notas?: string | null) =>
  String(notas ?? '').includes('Salida Externa:') ? 'Fuera de oficina' : ingresoConHuella(notas) ? 'Huella · Oficina' : 'Oficina'

// "9 h 18 min" entre dos horas ISO.
const duracionJornada = (ingreso: string, salida: string) => {
  const min = Math.round((Date.parse(salida) - Date.parse(ingreso)) / 60_000)
  if (!(min >= 0)) return null
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`
}

// De dónde viene el ingreso, leído de `notas` (mismo formato que escriben la app, la PWA y el equipo de huella).
const origenIngreso = (notas?: string | null) => {
  const n = String(notas ?? '').split(' [')[0].trim()
  if (!n || n.startsWith('Escaner Oficina')) return 'Huella · Oficina'
  if (n.startsWith('Ingreso en:')) return `Obra · ${n.slice('Ingreso en:'.length).trim()}`
  if (n.startsWith('Marcación Externa:')) return `Externo · ${n.slice('Marcación Externa:'.length).trim()}`
  if (n.startsWith('Turno Nocturno')) return `Turno nocturno · ${n.split(':').slice(1).join(':').trim()}`
  return n
}

const cardClass = 'anime-dash-card rounded-3xl border p-[18px] flex flex-col gap-3.5'
const cardStyle = { background: 'var(--surface)', borderColor: 'var(--border)' } as const
const TEXTO_DETALLE = '#64748B' // gris con contraste suficiente sobre blanco

function HoyFila({ fondo, tinte, icono, children }: { fondo: string; tinte: string; icono: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3.5">
      <span className="w-14 h-14 shrink-0 rounded-[18px] flex items-center justify-center" style={{ background: fondo, color: tinte }}>{icono}</span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function HoyCard({ entrada, isOnline, pais, detalleEspera, marcandoSalida, onObra, onExterno, onNocturno, onVerFotocheck, onMarcarSalida }: {
  entrada: Asistencia | null
  isOnline: boolean
  pais?: string | null
  detalleEspera: string | null
  marcandoSalida: boolean
  onObra: () => void
  onExterno: () => void
  onNocturno: () => void
  onVerFotocheck: () => void
  onMarcarSalida: () => void
}) {
  const estado = entrada?.hora_salida ? 'cerrado' : entrada ? 'ok' : !isOnline ? 'offline' : 'espera'
  const tardanza = entrada?.estado_ingreso === 'TARDANZA'
  const conHuella = ingresoConHuella(entrada?.notas)
  const externo = String(entrada?.notas ?? '').startsWith('Marcación Externa')
  const verFotocheck = (
    <motion.button
      onClick={onVerFotocheck}
      className="h-12 w-full rounded-[14px] border flex items-center justify-center gap-2 text-sm font-semibold whitespace-nowrap"
      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-1)' }}
      whileTap={{ scale: 0.97 }}
    >
      <IdCard size={18} aria-hidden /> Ver fotocheck
    </motion.button>
  )
  return (
    <section className={cardClass} style={cardStyle} aria-live="polite">
      <p className="text-[11px] font-bold tracking-[0.12em]" style={{ color: TEXTO_DETALLE }}>HOY</p>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={estado}
          className="flex flex-col gap-3.5"
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.1 } }}
          transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
        >
          {entrada?.hora_salida ? (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl p-3.5" style={{ background: 'var(--green-light)' }}>
                  <p className="text-[11px] font-bold tracking-[0.12em]" style={{ color: '#047857' }}>INGRESO</p>
                  <p className="mt-1 text-xl font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--text-1)' }}>{horaLarga(entrada.hora_ingreso, pais)}</p>
                  <p className="text-xs font-semibold" style={{ color: '#047857' }}>{tardanza ? 'Tardanza' : 'Puntual'}</p>
                </div>
                <div className="rounded-2xl p-3.5" style={{ background: 'var(--surface-2)' }}>
                  <p className="text-[11px] font-bold tracking-[0.12em]" style={{ color: TEXTO_DETALLE }}>SALIDA</p>
                  <p className="mt-1 text-xl font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--text-1)' }}>{horaLarga(entrada.hora_salida, pais)}</p>
                  <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-2)' }}>{origenSalida(entrada.notas)}</p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2.5">
                <p className="text-sm" style={{ color: 'var(--text-2)' }}>
                  {duracionJornada(entrada.hora_ingreso, entrada.hora_salida) && <>Jornada de <strong className="tabular-nums" style={{ color: 'var(--text-1)' }}>{duracionJornada(entrada.hora_ingreso, entrada.hora_salida)}</strong></>}
                </p>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: 'var(--green-light)', color: '#047857' }}>
                  <Check size={14} strokeWidth={2.6} aria-hidden /> Día cerrado
                </span>
              </div>
              {verFotocheck}
            </>
          ) : entrada ? (
            <>
              <HoyFila
                fondo={externo ? '#F5F3FF' : 'var(--green-light)'}
                tinte={externo ? '#6D28D9' : '#047857'}
                icono={<Check size={28} strokeWidth={2.4} aria-hidden />}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-lg font-bold tabular-nums" style={{ color: 'var(--text-1)' }}>Ingreso {horaLarga(entrada.hora_ingreso, pais)}</p>
                  <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    style={tardanza ? { background: 'var(--amber-light)', color: '#B45309' } : { background: 'var(--green-light)', color: '#047857' }}>
                    {tardanza ? 'Tardanza' : 'Puntual'}
                  </span>
                </div>
                <p className="text-[13px] truncate" style={{ color: 'var(--text-2)' }}>{origenIngreso(entrada.notas)}</p>
              </HoyFila>
              {conHuella ? (
                <>
                  {/* Entró con huella: la salida también es con huella, sin botón en la app. */}
                  {verFotocheck}
                  <AvisoHuella>
                    <strong style={{ color: 'var(--text-1)' }}>Tu salida:</strong> pon tu huella en el mismo equipo al irte. Aparecerá aquí sola.
                  </AvisoHuella>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    {verFotocheck}
                    <motion.button
                      onClick={onMarcarSalida}
                      disabled={marcandoSalida}
                      className="h-12 rounded-[14px] flex items-center justify-center gap-2 text-sm font-semibold text-white disabled:opacity-60 whitespace-nowrap"
                      style={{ background: 'var(--red)' }}
                      whileTap={{ scale: 0.97 }}
                    >
                      {marcandoSalida ? <Loader2 className="animate-spin" size={18} /> : <LogOut size={18} aria-hidden />} Marcar salida
                    </motion.button>
                  </div>
                  <AvisoHuella>¿Llegas a la oficina? También puedes marcar tu salida con tu huella en el equipo.</AvisoHuella>
                </>
              )}
            </>
          ) : !isOnline ? (
            <HoyFila fondo="var(--surface-2)" tinte="var(--text-2)" icono={<WifiOff size={26} aria-hidden />}>
              <p className="text-base font-semibold" style={{ color: 'var(--text-1)' }}>Sin conexión</p>
              <p className="text-[13px] leading-snug" style={{ color: 'var(--text-2)' }}>Igual puedes marcar con tu huella: tu ingreso aparecerá aquí al volver internet.</p>
            </HoyFila>
          ) : (
            <>
              <HoyFila fondo="var(--blue-light)" tinte="var(--blue)" icono={<Fingerprint size={30} strokeWidth={1.7} aria-hidden />}>
                <p className="text-base font-semibold text-balance" style={{ color: 'var(--text-1)' }}>Marca tu ingreso con tu huella</p>
                <p className="text-[13px] leading-snug" style={{ color: 'var(--text-2)' }}>Pon tu dedo en el equipo de la entrada. Aparecerá aquí al instante.</p>
              </HoyFila>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-[7px] text-[13px] font-semibold" style={{ background: 'var(--blue-light)', color: 'var(--blue)' }}>
                  <span className="pulse-dot" aria-hidden /> Esperando tu huella
                </span>
                {detalleEspera && <span className="text-xs text-right" style={{ color: TEXTO_DETALLE }}>{detalleEspera}</span>}
              </div>
              <AvisoHuella icono={<ScanFace size={16} aria-hidden />} pequeno>
                El rostro solo abre la puerta. La asistencia se marca con la huella.
              </AvisoHuella>
            </>
          )}
        </motion.div>
      </AnimatePresence>
      {/* Sin ingreso abierto (o con el día cerrado, para un reingreso en obra) se puede marcar fuera de la oficina. */}
      {(!entrada || entrada.hora_salida) && (
        <div className="pt-3.5 border-t flex flex-col gap-2.5" style={{ borderColor: 'var(--surface-2)' }}>
          <p className="text-[13px] font-semibold" style={{ color: 'var(--text-2)' }}>
            {isOnline ? '¿No estás en la oficina? Marca desde:' : '¿No estás en la oficina? Se sube al reconectar:'}
          </p>
          <div className="grid grid-cols-3 gap-2">
            <FueraPill label="Obra" icono={<HardHat size={16} aria-hidden />} bg="#FFF7ED" borde="#FED7AA" color="#9A3412" onClick={onObra} />
            <FueraPill label="Externo" icono={<Store size={16} aria-hidden />} bg="#F5F3FF" borde="#DDD6FE" color="#5B21B6" onClick={onExterno} />
            <FueraPill label="Nocturno" icono={<Moon size={16} aria-hidden />} bg="#EEF2FF" borde="#C7D2FE" color="#3730A3" onClick={onNocturno} />
          </div>
        </div>
      )}
    </section>
  )
}

/** Recuadro gris con ícono: explica cómo se marca con el equipo. */
function AvisoHuella({ icono, pequeno, children }: { icono?: React.ReactNode; pequeno?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex items-start gap-2.5 rounded-[14px] px-3.5 py-3 leading-snug ${pequeno ? 'text-xs' : 'text-[13px]'}`} style={{ background: 'var(--surface-2)', color: 'var(--text-2)' }}>
      <span className="mt-px shrink-0" style={{ color: icono ? TEXTO_DETALLE : 'var(--blue)' }}>{icono ?? <Fingerprint size={18} aria-hidden />}</span>
      <span>{children}</span>
    </div>
  )
}

function FueraPill({ label, icono, bg, borde, color, onClick }: { label: string; icono: React.ReactNode; bg: string; borde: string; color: string; onClick: () => void }) {
  return (
    <motion.button
      onClick={onClick}
      className="h-11 rounded-full border flex items-center justify-center gap-1.5 px-2 text-[13px] font-semibold whitespace-nowrap"
      style={{ background: bg, borderColor: borde, color }}
      whileTap={{ scale: 0.97 }}
    >
      {/* En pantallas muy angostas (<350 px) el ícono no cabe junto a "Nocturno": solo texto. */}
      <span className="shrink-0 hidden min-[350px]:flex">{icono}</span>{label}
    </motion.button>
  )
}

const ESTILO_DIA: Record<EstadoDia, { bg: string; borde?: string; color: string; etiqueta?: string; desc: string }> = {
  puntual: { bg: 'var(--green-light)', color: '#047857', desc: 'Puntual' },
  tardanza: { bg: 'var(--amber-light)', color: '#B45309', desc: 'Tardanza' },
  falta: { bg: '#FEF2F2', color: '#B91C1C', etiqueta: 'Falta', desc: 'Falta' },
  vacaciones: { bg: '#F5F3FF', color: '#6D28D9', etiqueta: 'Vacac.', desc: 'Vacaciones' },
  feriado: { bg: 'var(--surface-2)', color: 'var(--text-2)', etiqueta: 'Feriado', desc: 'Feriado' },
  hoy: { bg: 'var(--surface)', borde: '2px solid #93C5FD', color: 'var(--blue)', etiqueta: 'Hoy', desc: 'Hoy, sin marca todavía' },
  futuro: { bg: 'var(--surface)', borde: '1px solid var(--border)', color: TEXTO_DETALLE, etiqueta: '', desc: 'Pendiente' },
  vacio: { bg: 'var(--bg)', borde: '1px solid var(--border)', color: TEXTO_DETALLE, etiqueta: '—', desc: 'Sin datos' },
}

function SemanaCard({ dias, isOnline, onVerHistorial }: { dias: DiaSemana[] | null; isOnline: boolean; onVerHistorial: () => void }) {
  const lista: DiaSemana[] = dias ?? ['L', 'M', 'M', 'J', 'V'].map((letra) => ({ letra, fecha: letra, estado: 'vacio' as const }))
  const registrados = (dias ?? []).filter((d) => d.estado === 'puntual' || d.estado === 'tardanza').length
  const puntuales = (dias ?? []).filter((d) => d.estado === 'puntual').length
  return (
    <section className={cardClass} style={cardStyle}>
      <div className="flex items-center justify-between">
        <p className="text-[15px] font-semibold" style={{ color: 'var(--text-1)' }}>Esta semana</p>
        <button onClick={onVerHistorial} className="h-9 px-1 text-[13px] font-semibold" style={{ color: 'var(--blue)' }}>Ver historial</button>
      </div>
      <div className="grid grid-cols-5 gap-1.5 text-center">
        {lista.map((d, i) => {
          const e = ESTILO_DIA[d.estado]
          const icono = d.estado === 'puntual' ? <Check size={18} strokeWidth={2.5} />
            : d.estado === 'tardanza' ? <Clock size={18} strokeWidth={2.2} />
            : d.estado === 'falta' ? <X size={18} strokeWidth={2.5} />
            : d.estado === 'vacaciones' ? <PlaneTakeoff size={18} />
            : d.estado === 'feriado' ? <CalendarDays size={18} />
            : d.estado === 'hoy' ? <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--blue)' }} />
            : null
          return (
            <div key={`${d.fecha}-${i}`} className="flex flex-col items-center gap-1.5">
              <span className="text-xs" style={{ color: d.estado === 'hoy' ? 'var(--blue)' : TEXTO_DETALLE, fontWeight: d.estado === 'hoy' ? 700 : 600 }}>{d.letra}</span>
              <span role="img" aria-label={`${e.desc}${d.hora ? ` ${d.hora}` : ''}`} className="w-10 h-10 rounded-full flex items-center justify-center box-border"
                style={{ background: e.bg, border: e.borde, color: e.color }}>{icono}</span>
              <span className="text-[11px] tabular-nums h-4" style={{ color: d.estado === 'puntual' ? 'var(--text-2)' : e.color }}>{d.hora ?? e.etiqueta}</span>
            </div>
          )
        })}
      </div>
      <p className="pt-3 border-t text-[13px]" style={{ borderColor: 'var(--surface-2)', color: 'var(--text-2)' }}>
        {!dias ? (isOnline ? 'Cargando tu semana…' : 'Sin conexión: tu semana se verá al volver internet.')
          : registrados === 0 ? 'Aún no tienes marcas esta semana.'
          : <><strong style={{ color: 'var(--text-1)' }}>{puntuales} de {registrados}</strong> {registrados === 1 ? 'día' : 'días'} puntual esta semana</>}
      </p>
    </section>
  )
}

function DatoTile({ titulo, icono, tinte, fondo, valor, detalle, onClick }: {
  titulo: string; icono: React.ReactNode; tinte: string; fondo: string; valor: string | null; detalle: string; onClick: () => void
}) {
  return (
    <motion.button
      onClick={onClick}
      className="rounded-[20px] border p-4 flex flex-col gap-2.5 text-left"
      style={cardStyle}
      whileTap={{ scale: 0.98 }}
    >
      <span className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: fondo, color: tinte }} aria-hidden>{icono}</span>
      <span className="text-[13px] font-semibold" style={{ color: 'var(--text-2)' }}>{titulo}</span>
      {valor !== null ? (
        <span className="flex items-baseline gap-1.5">
          <span className="text-[28px] font-bold leading-none tabular-nums" style={{ color: 'var(--text-1)' }}>{valor}</span>
          <span className="text-xs leading-tight" style={{ color: TEXTO_DETALLE }}>{detalle}</span>
        </span>
      ) : (
        <span className="text-[13px] leading-snug" style={{ color: TEXTO_DETALLE }}>{detalle}</span>
      )}
    </motion.button>
  )
}

function ProximoCard({ items }: { items: Proximo[] }) {
  return (
    <section className={cardClass} style={cardStyle}>
      <p className="text-[15px] font-semibold" style={{ color: 'var(--text-1)' }}>Próximo</p>
      {items.map((it, i) => (
        <div key={i} className="flex items-center gap-3">
          <span className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center"
            style={it.cumple ? { background: '#FDF2F8', color: '#BE185D' } : { background: 'var(--blue-light)', color: 'var(--blue)' }} aria-hidden>
            {it.cumple ? <Cake size={20} /> : <CalendarDays size={20} />}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-1)' }}>{it.titulo}</p>
            <p className="text-xs" style={{ color: TEXTO_DETALLE }}>{it.detalle}</p>
          </div>
        </div>
      ))}
    </section>
  )
}
