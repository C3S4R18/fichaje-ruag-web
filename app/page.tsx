'use client'

import * as XLSX from 'xlsx-js-style'
import { useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from '@/utils/supabase/client'
import { motion, AnimatePresence } from 'framer-motion'
import { format, isToday, subDays, addDays } from 'date-fns'
import { es } from 'date-fns/locale'
import Link from 'next/link'
import { loadHiddenAbsenceKeys, loadHolidayKeys, loadLicenciaKeys } from '@/utils/attendance'
import { ESTADOS_CON_MOTIVO, LICENCIA_TIPOS, quitarLicencia, rangoTexto, registrarDescansoMedico, vuelveEl, type TipoLicencia } from '@/utils/motivos'
import PonerMotivo, { ICONO_ESTADO } from '@/components/PonerMotivo'
import {
  CalendarDays, ChevronLeft, ChevronRight, CheckCircle2, AlertCircle,
  LogOut, UserPlus, Loader2, Search, FileSpreadsheet, SlidersHorizontal,
  Users, ShieldCheck, AlignLeft, MapPin, Map as MapIcon, Download,
  HardHat, Trash2, MessageSquareText, X, Sunrise, Sun, Sunset, MoonStar,
  Store, Moon, RefreshCw, Activity, BarChart3, TrendingUp, Trophy, Stethoscope,
  Cake, Gift, PartyPopper, Laptop, Building2, Clock, Info, Fingerprint, CalendarRange, ChevronDown,
  Navigation, Inbox, Plus, ArrowRight
} from 'lucide-react'
import { Toaster, toast } from 'sonner'
import LottiePlayer from '@/components/LottiePlayer'
import CalendarPicker from '@/components/CalendarPicker'
import { countryOf, timezoneOf, DEFAULT_COUNTRY, localDateKey, formatHourInCountry } from '@/utils/countries'
import { getInitials, nombrePropio } from '@/utils/texto'
import { type TipoManual, MOTIVOS_MANUAL, isoLocal, estadoManual, saleAlDiaSiguiente, jornadaMin, jornadaTexto, notaManual, notaSalidaManual, esManual } from '@/utils/manual'
import CountryFlag from '@/components/CountryFlag'
import MapGL, {
  Marker, NavigationControl, FullscreenControl, type MapRef
} from 'react-map-gl/mapbox'
import 'mapbox-gl/dist/mapbox-gl.css'
import { esNavidad, BannerNavidad, GorraNieve } from '@/components/Navidad'

// ─── Types ────────────────────────────────────────────────────────────────────

type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night'
type BirthdayItem = { dni: string; nombre: string; area: string; foto: string; fecha: string; daysUntil: number; turningAge: number | null; isToday: boolean; label: string }
type TipoMarcacion = 'ninguna' | 'ingreso_obra' | 'salida_obra' | 'externo' | 'nota' | 'nocturno' | 'remoto'
type EstadoAsistencia = 'PUNTUAL' | 'TARDANZA' | 'INASISTENCIA' | 'DESCANSO MEDICO' | 'VACACIONES' | 'FERIADO'

type AsistenciaRecord = {
  id: string
  dni: string
  fecha: string
  hora_ingreso: string
  hora_salida: string | null
  estado_ingreso: EstadoAsistencia | string
  nombres_completos: string
  area: string
  foto_url?: string | null
  notas?: string | null
  _syntheticInasistencia?: boolean
  _entroAyer?: boolean
  _saleHoy?: boolean
  [key: string]: any
}

type TrendPoint = {
  fecha: string
  puntuales: number
  tardanzas: number
  inasistencias: number
  total: number
}

type AreaMetric = {
  area: string
  puntuales: number
  tardanzas: number
  inasistencias: number
  total: number
}

type MetricasData = {
  resumenDia: {
    total: number
    puntuales: number
    tardanzas: number
    inasistencias: number
    conSalida: number
    reingresos: number
  }
  trend: TrendPoint[]
  areaBreakdown: AreaMetric[]
  bestDay: TrendPoint | null
  worstDay: TrendPoint | null
  rangeLabel: string
}

// Oficina principal (mismas coordenadas que valida la app del trabajador antes de
// permitir el escaneo del QR, radio 50 m).
const OFICINA_LAT = -12.114859
const OFICINA_LON = -77.026540

const HIDDEN_ABSENCE_TYPE = 'INASISTENCIA_OCULTA'
const LIMA_TZ = 'America/Lima'
const WORKING_DAYS = new Set([1, 2, 3, 4, 5])
const INACTIVE_AREA_PREFIX = '__INACTIVO__|'
const STATUS_PRIORITY: Record<string, number> = { PUNTUAL: 0, TARDANZA: 1, 'DESCANSO MEDICO': 2, INASISTENCIA: 3 }

/**
 * Hora de un instante ISO renderizada en el reloj del país del trabajador.
 * Por defecto Perú, así que los registros de Perú se ven exactamente igual que antes.
 */
function horaEnPais(iso: string, pais?: string | null): string {
  try {
    return new Intl.DateTimeFormat('es-PE', {
      timeZone: timezoneOf(pais),
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(new Date(iso))
  } catch {
    return '--:--'
  }
}

const EMPRESA_TABS: { id: string; label: string; colors: [string, string]; border: string }[] = [
  { id: 'TODAS', label: 'Todas',  colors: ['#0F172A', '#334155'], border: 'rgba(100,116,139,0.35)' },
  { id: 'RUAG',  label: 'RUAG',   colors: ['#047857', '#22C55E'], border: 'rgba(5,150,105,0.35)' },
  { id: 'ARUG',  label: 'ARUG',   colors: ['#1D4ED8', '#38BDF8'], border: 'rgba(37,99,235,0.35)' },
  { id: 'CG',    label: 'CG',     colors: ['#B45309', '#FBBF24'], border: 'rgba(245,158,11,0.35)' },
  { id: 'SIN',   label: 'Sin empresa', colors: ['#64748B', '#94A3B8'], border: 'rgba(100,116,139,0.3)' },
]

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getLimaHour() {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: LIMA_TZ, hour: '2-digit', hour12: false })
    .formatToParts(new Date()).find(p => p.type === 'hour')?.value ?? '12')
}

function isInactiveArea(area?: string | null) {
  return String(area ?? '').startsWith(INACTIVE_AREA_PREFIX)
}

function getVisibleArea(area?: string | null) {
  return isInactiveArea(area) ? String(area).slice(INACTIVE_AREA_PREFIX.length) : String(area ?? '')
}

function makeInactiveArea(area?: string | null) {
  return `${INACTIVE_AREA_PREFIX}${getVisibleArea(area) || 'SIN AREA'}`
}

function getLimaDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: LIMA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)

  const year = parts.find((part) => part.type === 'year')?.value ?? '1970'
  const month = parts.find((part) => part.type === 'month')?.value ?? '01'
  const day = parts.find((part) => part.type === 'day')?.value ?? '01'

  return `${year}-${month}-${day}`
}

const MESES_CUMPLE = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

function computeBirthday(fecha: string): { daysUntil: number; turningAge: number | null; isToday: boolean; label: string } | null {
  const parts = String(fecha).slice(0, 10).split('-').map(Number)
  if (parts.length < 3 || !parts[1] || !parts[2]) return null
  const [year, month, day] = parts
  const todayKey = getLimaDateKey()
  const [ty, tm, td] = todayKey.split('-').map(Number)
  const todayMid = new Date(ty, tm - 1, td)
  const safeDay = (m: number, d: number, y: number) => Math.min(d, new Date(y, m, 0).getDate())
  let next = new Date(ty, month - 1, safeDay(month, day, ty))
  if (next < todayMid) next = new Date(ty + 1, month - 1, safeDay(month, day, ty + 1))
  const daysUntil = Math.round((next.getTime() - todayMid.getTime()) / 86400000)
  const turningAge = year > 1900 ? next.getFullYear() - year : null
  const label = `${day} de ${MESES_CUMPLE[month - 1] ?? ''}`
  return { daysUntil, turningAge, isToday: daysUntil === 0, label }
}

function getWeekday(dateKey: string) {
  return new Date(`${dateKey}T12:00:00-05:00`).getUTCDay()
}

function buildSyntheticInasistencia(fechaKey: string, perfil: any): AsistenciaRecord {
  const [year, month, day] = fechaKey.split('-').map(Number)

  return {
    id: `synthetic-inasistencia-${fechaKey}-${perfil.dni}`,
    dni: perfil.dni,
    fecha: fechaKey,
    hora_ingreso: new Date(Date.UTC(year, month - 1, day, 28, 59, 0, 0)).toISOString(),
    hora_salida: null,
    estado_ingreso: 'INASISTENCIA',
    nombres_completos: perfil.nombres_completos,
    area: getVisibleArea(perfil.area),
    foto_url: perfil.foto_url ?? '',
    notas: 'Marcado automaticamente por el sistema - Sin registro en el dia',
    _syntheticInasistencia: true,
  }
}

function buildSyntheticVacaciones(fechaKey: string, perfil: any, comentario?: string | null): AsistenciaRecord {
  const [year, month, day] = fechaKey.split('-').map(Number)
  return {
    id: `synthetic-vacaciones-${fechaKey}-${perfil.dni}`,
    dni: perfil.dni,
    fecha: fechaKey,
    hora_ingreso: new Date(Date.UTC(year, month - 1, day, 28, 0, 0, 0)).toISOString(),
    hora_salida: null,
    estado_ingreso: 'VACACIONES',
    nombres_completos: perfil.nombres_completos,
    area: getVisibleArea(perfil.area),
    foto_url: perfil.foto_url ?? '',
    notas: comentario ? `Vacaciones aprobadas - ${comentario}` : 'Vacaciones aprobadas por RRHH',
    _syntheticInasistencia: false,
    _syntheticVacaciones: true,
  }
}

function buildSyntheticFeriado(fechaKey: string, perfil: any, motivo?: string | null): AsistenciaRecord {
  const [year, month, day] = fechaKey.split('-').map(Number)
  return {
    id: `synthetic-feriado-${fechaKey}-${perfil.dni}`,
    dni: perfil.dni,
    fecha: fechaKey,
    hora_ingreso: new Date(Date.UTC(year, month - 1, day, 28, 45, 0, 0)).toISOString(),
    hora_salida: null,
    estado_ingreso: 'FERIADO',
    nombres_completos: perfil.nombres_completos,
    area: getVisibleArea(perfil.area),
    foto_url: perfil.foto_url ?? '',
    notas: motivo ? `Feriado: ${motivo}` : 'Día feriado · No laborable',
    _syntheticInasistencia: false,
    _syntheticFeriado: true,
  }
}

function buildSyntheticDescansoMedico(fechaKey: string, perfil: any, comentario?: string | null): AsistenciaRecord {
  const [year, month, day] = fechaKey.split('-').map(Number)
  return {
    id: `synthetic-descanso-${fechaKey}-${perfil.dni}`,
    dni: perfil.dni,
    fecha: fechaKey,
    hora_ingreso: new Date(Date.UTC(year, month - 1, day, 28, 30, 0, 0)).toISOString(),
    hora_salida: null,
    estado_ingreso: 'DESCANSO MEDICO',
    nombres_completos: perfil.nombres_completos,
    area: getVisibleArea(perfil.area),
    foto_url: perfil.foto_url ?? '',
    notas: comentario ? `Descanso médico aprobado - ${comentario}` : 'Descanso médico aprobado',
    _syntheticInasistencia: false,
    _syntheticDescanso: true,
  }
}

async function hideAbsence(record: AsistenciaRecord) {
  const response = await fetch('/api/inasistencias-ocultas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fecha: record.fecha,
      dni: record.dni,
      nombre: record.nombres_completos,
    }),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || 'No se pudo ocultar la inasistencia')
}

function dateKeysBetween(startKey: string, endKey: string) {
  const keys: string[] = []
  let cursor = new Date(`${startKey}T12:00:00.000Z`)
  const end = new Date(`${endKey}T12:00:00.000Z`)

  while (cursor <= end) {
    keys.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  return keys
}

const esPresente = (r: AsistenciaRecord) => r.estado_ingreso === 'PUNTUAL' || r.estado_ingreso === 'TARDANZA'

/** El primer ingreso del día decide puntual o tarde; los siguientes del mismo DNI y fecha son reingresos y guardan `_primero`. */
function marcarReingresos(records: AsistenciaRecord[]): AsistenciaRecord[] {
  const primero = new Map<string, AsistenciaRecord>()
  for (const r of records) {
    if (!esPresente(r)) continue
    const k = `${r.dni}|${r.fecha}`
    const p = primero.get(k)
    if (!p || Date.parse(r.hora_ingreso) < Date.parse(p.hora_ingreso)) primero.set(k, r)
  }
  return records.map(r => {
    const p = esPresente(r) ? primero.get(`${r.dni}|${r.fecha}`) : undefined
    return p && p !== r ? { ...r, _primero: p } : r
  })
}

// Un reingreso se ordena como su primer ingreso y queda justo debajo de él.
const tramoDe = (r: AsistenciaRecord): AsistenciaRecord => r._primero ?? r
const mismaPersona = (x: AsistenciaRecord, y: AsistenciaRecord) =>
  String(tramoDe(x).dni).localeCompare(String(tramoDe(y).dni)) || new Date(x.hora_ingreso).getTime() - new Date(y.hora_ingreso).getTime()

function sortRecordsByStatus(records: AsistenciaRecord[]) {
  return [...records].sort((x, y) => {
    const a = tramoDe(x), b = tramoDe(y)
    const byState = (STATUS_PRIORITY[a.estado_ingreso] ?? 9) - (STATUS_PRIORITY[b.estado_ingreso] ?? 9)
    if (byState !== 0) return byState
    return new Date(b.hora_ingreso).getTime() - new Date(a.hora_ingreso).getTime() || mismaPersona(x, y)
  })
}

function sortRecordsForRange(records: AsistenciaRecord[]) {
  return [...records].sort((x, y) => {
    const a = tramoDe(x), b = tramoDe(y)
    const byDate = String(a.fecha).localeCompare(String(b.fecha))
    if (byDate !== 0) return byDate
    const byState = (STATUS_PRIORITY[a.estado_ingreso] ?? 9) - (STATUS_PRIORITY[b.estado_ingreso] ?? 9)
    if (byState !== 0) return byState
    return new Date(a.hora_ingreso).getTime() - new Date(b.hora_ingreso).getTime() || mismaPersona(x, y)
  })
}

function getTimeOfDay(): TimeOfDay {
  const h = getLimaHour()
  if (h >= 6 && h < 8) return 'dawn'
  if (h >= 8 && h < 17) return 'day'
  if (h >= 17 && h < 19) return 'dusk'
  return 'night'
}

function getTimeMeta(tod: TimeOfDay) {
  const map = {
    dawn:  { title: 'Amanecer', icon: Sunrise,  tone: 'text-amber-500', chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20' },
    day:   { title: 'Día',      icon: Sun,      tone: 'text-sky-500', chip: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20' },
    dusk:  { title: 'Atardecer',icon: Sunset,   tone: 'text-orange-500', chip: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/10 dark:text-orange-400 dark:border-orange-500/20' },
    night: { title: 'Noche',    icon: MoonStar, tone: 'text-indigo-400', chip: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20' },
  }
  return map[tod]
}


type OrigenKey = 'huella' | 'oficina' | 'obra' | 'externo' | 'nocturno' | 'remoto' | 'nota'

/** Cómo se marcó el ingreso, según la nota del registro. */
function origenDe(notas?: string | null): OrigenKey {
  const n = (notas ?? '').trim()
  if (n.startsWith('Escaner Oficina')) return 'huella'
  const tipo = extraerDetalleNota(n).tipoMarcacion
  if (tipo === 'ingreso_obra' || tipo === 'salida_obra') return 'obra'
  if (tipo === 'externo' || tipo === 'nocturno' || tipo === 'remoto') return tipo
  return 'oficina' // QR antiguo, manual de oficina, sin conexión de oficina o nota libre sobre un ingreso de oficina
}

const ORIGEN_UI: Record<OrigenKey, { label: string; Icon: typeof HardHat; cls: string; color: string }> = {
  huella:   { label: 'Huella',   Icon: Fingerprint,       color: '#10B981', cls: 'text-slate-700 bg-slate-100 dark:text-slate-200 dark:bg-slate-800' },
  oficina:  { label: 'Oficina',  Icon: Building2,         color: '#10B981', cls: 'text-slate-700 bg-slate-100 dark:text-slate-200 dark:bg-slate-800' },
  obra:     { label: 'Obra',     Icon: HardHat,           color: '#F59E0B', cls: 'text-amber-800 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/15' },
  externo:  { label: 'Externo',  Icon: MapPin,            color: '#8B5CF6', cls: 'text-violet-700 bg-violet-50 dark:text-violet-300 dark:bg-violet-500/15' },
  nocturno: { label: 'Nocturno', Icon: Moon,              color: '#0EA5E9', cls: 'text-sky-700 bg-sky-50 dark:text-sky-300 dark:bg-sky-500/15' },
  remoto:   { label: 'Remoto',   Icon: Laptop,            color: '#14B8A6', cls: 'text-teal-700 bg-teal-50 dark:text-teal-300 dark:bg-teal-500/15' },
  nota:     { label: 'Nota',     Icon: MessageSquareText, color: '#64748B', cls: 'text-slate-700 bg-slate-100 dark:text-slate-200 dark:bg-slate-800' },
}

const ESTADO_UI: Record<string, { label: string; cls: string; dot: string }> = {
  PUNTUAL:           { label: 'Puntual',         dot: 'bg-emerald-500', cls: 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-500/15' },
  TARDANZA:          { label: 'Tardanza',        dot: 'bg-red-500',     cls: 'text-red-700 bg-red-50 dark:text-red-300 dark:bg-red-500/15' },
  INASISTENCIA:      { label: 'Falta',           dot: 'bg-orange-500',  cls: 'text-orange-700 bg-orange-50 dark:text-orange-300 dark:bg-orange-500/15' },
  'DESCANSO MEDICO': { label: 'Descanso médico', dot: 'bg-fuchsia-500', cls: 'text-fuchsia-700 bg-fuchsia-50 dark:text-fuchsia-300 dark:bg-fuchsia-500/15' },
  VACACIONES:        { label: 'Vacaciones',      dot: 'bg-cyan-500',    cls: 'text-cyan-700 bg-cyan-50 dark:text-cyan-300 dark:bg-cyan-500/15' },
  FERIADO:           { label: 'Feriado',         dot: 'bg-teal-500',    cls: 'text-teal-700 bg-teal-50 dark:text-teal-300 dark:bg-teal-500/15' },
  LICENCIA:          { label: 'Licencia',        dot: 'bg-indigo-500',  cls: 'text-indigo-700 bg-indigo-50 dark:text-indigo-300 dark:bg-indigo-500/15' },
  PERMISO:           { label: 'Permiso',         dot: 'bg-amber-500',   cls: 'text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/15' },
  'OTRO MOTIVO':     { label: 'Otro motivo',     dot: 'bg-slate-500',   cls: 'text-slate-700 bg-slate-100 dark:text-slate-200 dark:bg-slate-800' },
  'SIN MARCAR':      { label: 'Sin marcar',      dot: 'bg-slate-400',   cls: 'text-slate-600 bg-slate-100 dark:text-slate-300 dark:bg-slate-800' },
  REINGRESO:         { label: 'Reingreso',       dot: 'bg-sky-500',     cls: 'text-sky-700 bg-sky-50 dark:text-sky-300 dark:bg-sky-500/15' },
}

// Para «3 vacaciones · 2 licencia · 1 descanso» en la tarjeta Con motivo.
const MOTIVO_CORTO: Record<string, string> = { VACACIONES: 'vacaciones', 'DESCANSO MEDICO': 'descanso', LICENCIA: 'licencia', PERMISO: 'permiso', 'OTRO MOTIVO': 'otro', FERIADO: 'feriado' }

const EMPRESA_DOT: Record<string, string> = { RUAG: '#16A34A', ARUG: '#2563EB', CG: '#D97706' }

function calcHoras(ingreso: string, salida: string | null): string {
  const mins = calcMinutos(ingreso, salida)
  if (mins <= 0) return '—'
  const h = Math.floor(mins / 60), m = mins % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function calcMinutos(ingreso: string, salida: string | null): number {
  if (!salida) return 0
  try {
    const mins = Math.floor((new Date(salida).getTime() - new Date(ingreso).getTime()) / 60000)
    return mins > 0 ? mins : 0
  } catch { return 0 }
}

function formatMinutos(total: number) {
  if (total <= 0) return '0h 0m'
  const h = Math.floor(total / 60), m = total % 60
  return `${h}h ${m}m`
}

function weekRangeFor(date: Date) {
  const start = new Date(date)
  const day = start.getDay()
  const diff = day === 0 ? -6 : 1 - day
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() + diff)
  const end = addDays(start, 6)
  return { from: format(start, 'yyyy-MM-dd'), to: format(end, 'yyyy-MM-dd') }
}

function formatRecordTime(record: AsistenciaRecord, value?: string | null) {
  if (record.estado_ingreso === 'INASISTENCIA') return '—'
  if (record.estado_ingreso === 'DESCANSO MEDICO') return 'DESCANSO'
  return value ? new Date(value).toLocaleTimeString('es-PE', { timeZone: LIMA_TZ, hour: '2-digit', minute: '2-digit' }) : '—'
}

// ─── Nota parser ──────────────────────────────────────────────────────────────

function toIsoOrNull(value?: string | null) {
  if (!value) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function decorateForVisibleDate(record: any, fecha: Date) {
  const fechaStr = format(fecha, 'yyyy-MM-dd')
  const prevStr = format(subDays(fecha, 1), 'yyyy-MM-dd')
  const nextStr = format(addDays(fecha, 1), 'yyyy-MM-dd')
  const limaIni = `${fechaStr}T05:00:00.000Z`
  const limaFin = `${nextStr}T05:00:00.000Z`
  const noctIni = `${nextStr}T00:00:00.000Z`
  const noctIniPrev = `${fechaStr}T00:00:00.000Z`
  const ingresoIso = toIsoOrNull(record?.hora_ingreso)
  const salidaIso = toIsoOrNull(record?.hora_salida)

  if (record?.fecha === fechaStr) return record
  if (record?.fecha === nextStr && ingresoIso && ingresoIso >= noctIni && ingresoIso < limaFin) {
    return { ...record, _entroAyer: true }
  }
  if (record?.fecha === prevStr && salidaIso && salidaIso >= limaIni && salidaIso < limaFin && ingresoIso && ingresoIso >= noctIniPrev) {
    return { ...record, _saleHoy: true }
  }

  return null
}

function upsertAsistencia(prev: any[], next: any) {
  return sortRecordsByStatus([next, ...prev.filter((item) => item.id !== next.id)])
}

function extraerDetalleNota(notas?: string | null) {
  const raw = notas ?? ''
  if (!raw.trim()) return { tieneNota: false, contieneGPS: false, textoLimpio: '', coordenadas: '', lat: null as number | null, lng: null as number | null, tipoMarcacion: 'ninguna' as TipoMarcacion }
  const contieneGPS = raw.includes('[GPS:')
  let tipoMarcacion: TipoMarcacion = 'nota'
  if (raw.startsWith('Ingreso en:')) tipoMarcacion = 'ingreso_obra'
  else if (raw.startsWith('Salida de obra:') || raw.startsWith('Salida en:')) tipoMarcacion = 'salida_obra'
  else if (raw.startsWith('Marcación Externa:') || raw.startsWith('Salida Externa:')) tipoMarcacion = 'externo'
  else if (raw.startsWith('Turno Nocturno')) tipoMarcacion = 'nocturno'
  else if (raw.startsWith('Trabajo Remoto')) tipoMarcacion = 'remoto'
  let textoLimpio = raw, coordenadas = '', lat: number | null = null, lng: number | null = null
  if (contieneGPS) {
    const s = raw.indexOf('[GPS:'), e = raw.indexOf(']', s)
    if (s !== -1 && e !== -1) {
      coordenadas = raw.substring(s + 5, e).trim()
      textoLimpio = raw.substring(0, s).trim()
        .replace(/^(Ingreso en:|Salida de obra:|Salida en:|Marcación Externa:|Salida Externa:|Trabajo Remoto:)\s*/, '')
        .replace(/^Turno Nocturno \([^)]+\):\s*/, '').trim()
      if (!textoLimpio) textoLimpio = tipoMarcacion === 'nocturno' ? 'Turno Nocturno' : 'Marcación GPS'
      const [ls, lo] = coordenadas.split(',')
      lat = isNaN(parseFloat(ls?.trim())) ? null : parseFloat(ls.trim())
      lng = isNaN(parseFloat(lo?.trim())) ? null : parseFloat(lo.trim())
    }
  } else {
    textoLimpio = raw.replace(/^Turno Nocturno \([^)]+\):\s*/, '').replace(/^Trabajo Remoto:\s*/, '').trim()
  }
  // Quitar el marcador [OFFLINE] del texto visible (solo se usa para detectar el tipo)
  textoLimpio = textoLimpio.replace(/\s*\[OFFLINE\]\s*/g, '').trim()
  return { tieneNota: true, contieneGPS, textoLimpio, coordenadas, lat, lng, tipoMarcacion }
}

// ─── Map helpers ──────────────────────────────────────────────────────────────

function aplicarEstiloMapa(map: any, tod: TimeOfDay) {
  try { map.setConfigProperty('basemap', 'lightPreset', tod) } catch {}
  try { map.setConfigProperty('basemap', 'show3dObjects', true) } catch {}
  const fog: Record<TimeOfDay, any> = {
    dawn:  { color: 'rgb(255,211,170)', 'high-color': 'rgb(87,133,221)',  'horizon-blend': 0.08, 'space-color': 'rgb(39,53,95)',  'star-intensity': 0.15 },
    day:   { color: 'rgb(186,210,235)', 'high-color': 'rgb(36,92,223)',   'horizon-blend': 0.04, 'space-color': 'rgb(11,11,25)',  'star-intensity': 0 },
    dusk:  { color: 'rgb(255,183,148)', 'high-color': 'rgb(88,74,169)',   'horizon-blend': 0.1,  'space-color': 'rgb(28,22,54)', 'star-intensity': 0.25 },
    night: { color: 'rgb(30,40,72)',    'high-color': 'rgb(17,24,39)',    'horizon-blend': 0.08, 'space-color': 'rgb(7,10,22)',  'star-intensity': 0.7 },
  }
  try { map.setFog(fog[tod]) } catch {}
}

function getMarkerTone(tipo: TipoMarcacion) {
  switch (tipo) {
    case 'ingreso_obra': return { bg: 'bg-blue-500',   label: 'Ingreso Obra',   icon: HardHat,           gradient: 'from-blue-500 to-cyan-400' }
    case 'salida_obra':  return { bg: 'bg-red-500',    label: 'Salida Obra',    icon: MapPin,            gradient: 'from-red-500 to-rose-400' }
    case 'externo':      return { bg: 'bg-purple-500', label: 'Externo',        icon: Store,             gradient: 'from-purple-500 to-fuchsia-400' }
    case 'nocturno':     return { bg: 'bg-amber-500',  label: 'Turno Nocturno', icon: Moon,              gradient: 'from-amber-500 to-orange-400' }
    case 'remoto':       return { bg: 'bg-sky-500',    label: 'Trabajo Remoto', icon: Laptop,            gradient: 'from-teal-600 to-indigo-500' }
    default:             return { bg: 'bg-slate-500',  label: 'Nota GPS',       icon: MessageSquareText, gradient: 'from-slate-500 to-slate-400' }
  }
}

// ─── Loader ───────────────────────────────────────────────────────────────────

const CustomLoader = ({ text = 'Cargando...' }: { text?: string }) => (
  <div className="flex flex-col items-center gap-4">
    <div className="relative w-14 h-14">
      <div className="absolute inset-0 rounded-full border-[3px] border-slate-200 dark:border-slate-800" />
      <div className="absolute inset-0 rounded-full border-[3px] border-transparent border-t-blue-600 animate-spin" />
      <div className="absolute inset-2 rounded-full border-[3px] border-transparent border-t-indigo-400 animate-spin" style={{ animationDirection: 'reverse', animationDuration: '0.75s' }} />
    </div>
    <span className="text-[10px] font-black text-slate-400 tracking-[0.2em] uppercase animate-pulse">{text}</span>
  </div>
)

// ─── Clock ────────────────────────────────────────────────────────────────────

function LiveClock({ sub }: { sub: string }) {
  const [time, setTime] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setTime(new Date()), 1000); return () => clearInterval(t) }, [])
  const text = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(time)
  return (
    <div>
      <p className="text-xl font-extrabold tracking-tight tabular-nums leading-none text-slate-900 dark:text-white">{text}</p>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{sub}</p>
    </div>
  )
}

// ─── Piezas del panel ─────────────────────────────────────────────────────────

type Resumen = {
  total: number; marcaron: number; puntual: number; tarde: number; otros: number; detalleOtros: string; faltas: number; sinMarcar: number
  conSalida: number; abiertos: number; medianaTarde: string | null; porOrigen: Partial<Record<OrigenKey, number>>; manuales: number
}

const CARD = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[20px] shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
const ICON_BTN = 'h-10 w-10 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-35 disabled:pointer-events-none'
const BTN = 'h-10 px-3.5 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors'
const AVATAR_TONOS = [
  'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300', 'bg-pink-100 text-pink-700 dark:bg-pink-500/20 dark:text-pink-300',
  'bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-300', 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300', 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300',
  'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
]

function Avatar({ foto, nombre, dni, size = 36 }: { foto?: string | null; nombre: string; dni?: string; size?: number }) {
  const semilla = Number(String(dni ?? '').replace(/\D/g, '').slice(-3)) || nombre.length
  return (
    <div className={`rounded-full overflow-hidden shrink-0 flex items-center justify-center font-bold ${foto ? 'bg-slate-200 dark:bg-slate-700' : AVATAR_TONOS[semilla % AVATAR_TONOS.length]}`}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)) }}>
      {foto ? <img src={foto} alt="" loading="lazy" className="w-full h-full object-cover" /> : getInitials(nombre)}
    </div>
  )
}

function EstadoVacio({ icon, titulo, texto, accion }: { icon: React.ReactNode; titulo: string; texto: string; accion?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
      <span className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center">{icon}</span>
      <p className="text-[15px] font-bold text-slate-900 dark:text-white">{titulo}</p>
      <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm">{texto}</p>
      {accion && <div className="mt-2">{accion}</div>}
    </div>
  )
}

function FiltroSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { v: string; l: string }[] }) {
  return (
    <label className="relative h-10 grow basis-[calc(50%-4px)] sm:grow-0 sm:basis-auto min-w-0 order-3 sm:order-none inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
      <span className="pl-3 pointer-events-none">{label}:</span>
      <select value={value} onChange={e => onChange(e.target.value)} aria-label={label}
        className="appearance-none bg-transparent h-full pl-1 pr-8 outline-none cursor-pointer text-slate-800 dark:text-slate-100 min-w-0 flex-1 sm:flex-none sm:max-w-[170px] truncate">
        {options.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
      <ChevronDown size={14} className="absolute right-2.5 pointer-events-none text-slate-400" />
    </label>
  )
}

function KpiBand({ r, esHoy, onSinMarcar }: { r: Resumen; esHoy: boolean; onSinMarcar: () => void }) {
  const pct = (n: number, d: number) => (d ? Math.round((n * 100) / d) : 0)
  const nieve = esNavidad()
  const segmentos = [
    { n: r.puntual, c: 'bg-emerald-500', l: 'puntual', dot: 'text-emerald-500' },
    { n: r.tarde, c: 'bg-red-500', l: 'tarde', dot: 'text-red-500' },
    { n: r.otros, c: 'bg-violet-400', l: 'con motivo', dot: 'text-violet-400' },
    ...(!esHoy ? [{ n: r.faltas, c: 'bg-orange-400', l: 'faltas', dot: 'text-orange-400' }] : []),
  ]
  const chicas: { label: string; n: number; sub: string; color: string; onClick?: () => void; dosLineas?: boolean }[] = [
    { label: 'Puntuales', n: r.puntual, sub: r.marcaron ? `${pct(r.puntual, r.marcaron)}% de los que marcaron` : 'Aún nadie marcó', color: 'bg-emerald-500' },
    { label: 'Tardanzas', n: r.tarde, sub: r.tarde ? `${pct(r.tarde, r.marcaron)}% · mediana ${r.medianaTarde}` : 'Nadie llegó tarde', color: 'bg-red-500' },
    { label: 'Con salida', n: r.conSalida, sub: r.abiertos ? `${r.abiertos} ${esHoy ? 'aún dentro' : 'sin salida'}` : 'Sin pendientes', color: 'bg-slate-500' },
    esHoy
      ? { label: 'Sin marcar', n: r.sinMarcar, sub: r.sinMarcar ? 'sin motivo · Ver quiénes →' : r.otros ? 'Ver los que tienen motivo →' : 'Todos marcaron', color: 'bg-slate-300 dark:bg-slate-600', onClick: r.sinMarcar || r.otros ? onSinMarcar : undefined }
      : { label: 'Faltas', n: r.faltas, sub: r.faltas ? 'Sin justificar' : 'Nadie faltó', color: 'bg-orange-500' },
  ]
  if (r.otros) chicas.push({ label: 'Con motivo', n: r.otros, sub: r.detalleOtros, color: 'bg-violet-400', onClick: esHoy ? onSinMarcar : undefined, dosLineas: true })
  const movil = [
    { l: 'Puntual', n: r.puntual, c: 'text-emerald-700 dark:text-emerald-400' }, { l: 'Tarde', n: r.tarde, c: 'text-red-700 dark:text-red-400' },
    { l: 'Salida', n: r.conSalida, c: 'text-slate-900 dark:text-white' }, esHoy ? { l: 'Sin marcar', n: r.sinMarcar, c: 'text-slate-500' } : { l: 'Faltas', n: r.faltas, c: 'text-orange-700 dark:text-orange-400' },
  ]
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:[grid-template-columns:minmax(300px,1.6fr)_repeat(var(--kc),minmax(0,1fr))] gap-3"
      style={{ ['--kc' as any]: chicas.length }}>
      <div className={`${CARD} relative col-span-2 sm:col-span-3 xl:col-span-1 px-4 sm:px-[18px] py-4 flex flex-col gap-2.5 min-w-0`}>
        {nieve && <GorraNieve />}
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{esHoy ? 'Marcaron hoy' : 'Marcaron'}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{pct(r.marcaron, r.total)}% del equipo</p>
        </div>
        <p className="text-[28px] font-extrabold tracking-tight tabular-nums leading-none text-slate-900 dark:text-white">
          {r.marcaron} <span className="text-base font-semibold text-slate-500 dark:text-slate-400">de {r.total}</span>
        </p>
        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex" role="img"
          aria-label={segmentos.map(sg => `${sg.n} ${sg.l}`).join(', ') + (esHoy ? `, ${r.sinMarcar} sin marcar` : '')}>
          {segmentos.map(sg => sg.n > 0 && <span key={sg.l} className={sg.c} style={{ width: `${(sg.n * 100) / Math.max(1, r.total)}%` }} />)}
        </div>
        <div className="hidden sm:flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          {segmentos.filter(sg => sg.n > 0 || sg.l !== 'con motivo').map(sg => <span key={sg.l} className="whitespace-nowrap"><b className={sg.dot}>●</b> {sg.n} {sg.l}</span>)}
          {esHoy && <span className="whitespace-nowrap"><b className="text-slate-400">○</b> {r.sinMarcar} sin marcar</span>}
        </div>
        <div className="grid grid-cols-4 gap-1 text-center sm:hidden pt-1">
          {movil.map(m => (
            <div key={m.l}><p className={`text-base font-extrabold tabular-nums ${m.c}`}>{m.n}</p><p className="text-[11px] text-slate-500 dark:text-slate-400">{m.l}</p></div>
          ))}
        </div>
      </div>
      {chicas.map(c => {
        const inner = (
          <>
            {nieve && <GorraNieve />}
            <span className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400"><span className={`w-2 h-2 rounded-[3px] ${c.color}`} />{c.label}</span>
            <span className="text-[28px] font-extrabold tracking-tight tabular-nums leading-none text-slate-900 dark:text-white">{c.n}</span>
            <span className={`text-xs ${c.dosLineas ? 'line-clamp-2' : 'truncate'} ${c.onClick && !c.dosLineas ? 'text-blue-600 dark:text-blue-400 font-semibold' : 'text-slate-500 dark:text-slate-400'}`}>{c.sub}</span>
          </>
        )
        const cls = `${CARD} relative hidden sm:flex flex-col gap-1.5 px-[18px] py-4 min-w-0 text-left`
        return c.onClick
          ? <button key={c.label} onClick={c.onClick} className={`${cls} hover:border-blue-300 dark:hover:border-blue-500/50 transition-colors`}>{inner}</button>
          : <div key={c.label} className={cls}>{inner}</div>
      })}
    </div>
  )
}

function ComoMarcaron({ r }: { r: Resumen }) {
  const orden: OrigenKey[] = ['huella', 'oficina', 'obra', 'externo', 'nocturno', 'remoto', 'nota']
  const filas = orden.filter(k => r.porOrigen[k])
  return (
    <section className={`${CARD} px-[18px] py-4`}>
      <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-1">Cómo marcaron</h2>
      {filas.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400 py-1.5">Aún nadie marcó este día.</p>}
      {filas.map(k => {
        const { label, Icon, color } = ORIGEN_UI[k]
        return (
          <div key={k} className="flex items-center gap-2.5 py-1.5">
            <Icon size={16} style={{ color: k === 'huella' || k === 'oficina' ? undefined : color }} className="shrink-0 text-slate-500 dark:text-slate-400" />
            <span className="flex-1 text-sm text-slate-600 dark:text-slate-300">{k === 'huella' ? 'Huella · oficina' : label}</span>
            <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">{r.porOrigen[k]}</span>
          </div>
        )
      })}
      {r.manuales > 0 && (
        <div className="flex items-center gap-2.5 py-1.5 border-t border-slate-100 dark:border-slate-800 mt-1 pt-2.5">
          <UserPlus size={16} className="shrink-0 text-blue-600 dark:text-blue-400" />
          <span className="flex-1 text-sm text-slate-600 dark:text-slate-300">Cargados por RRHH</span>
          <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">{r.manuales}</span>
        </div>
      )}
    </section>
  )
}

function CumpleCard({ hoy, proximos, verTodos, onVerTodos }: { hoy: BirthdayItem[]; proximos: BirthdayItem[]; verTodos: boolean; onVerTodos: () => void }) {
  const lista = [...hoy, ...proximos]
  if (!lista.length) return null
  return (
    <section className={`${CARD} px-[18px] py-4`}>
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">Cumpleaños</h2>
        {lista.length > 4 && <button onClick={onVerTodos} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">{verTodos ? 'Ver menos' : 'Ver todos'}</button>}
      </div>
      <div className={verTodos ? 'max-h-[440px] overflow-y-auto -mr-2 pr-2' : ''}>
        {(verTodos ? lista : lista.slice(0, 4)).map(c => (
          <div key={c.dni} className="flex items-center gap-2.5 py-1.5">
            <Avatar foto={c.foto} nombre={c.nombre} dni={c.dni} size={32} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate text-slate-800 dark:text-slate-100">{nombrePropio(c.nombre)}</p>
              <p className={`text-xs ${c.isToday ? 'text-pink-600 dark:text-pink-400 font-semibold' : 'text-slate-500 dark:text-slate-400'}`}>
                {c.isToday ? `Hoy${c.turningAge ? ` · ${c.turningAge} años` : ''}` : `${c.label} · en ${c.daysUntil} día${c.daysUntil === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function AdminDashboard() {
  const [asistencias, setAsistencias]     = useState<AsistenciaRecord[]>([])
  const [loading, setLoading]             = useState(true)
  const [isInitialLoad, setIsInitialLoad] = useState(true)
  const [fechaActual, setFechaActual]     = useState(new Date())
  const [showFechaPicker, setShowFechaPicker] = useState(false)
  const [isDark, setIsDark]               = useState(false)
  const [mounted, setMounted]             = useState(false)
  const [navOculto, setNavOculto]         = useState<string | null>(null)
  useEffect(() => { setNavOculto(localStorage.getItem('ruag-navidad-oculto')) }, [])
  const [modoEdicion, setModoEdicion]     = useState(false)
  const [vistaActual, setVistaActual]     = useState<'lista' | 'mapa'>('lista')
  const mapRef = useRef<MapRef | null>(null)
  const [tod, setTod]                     = useState<TimeOfDay>('day')
  const [notaModal, setNotaModal]         = useState<any>(null)
  const [showExportar, setShowExportar]   = useState(false)
  const [showManual, setShowManual]       = useState(false)
  const [showFeriado, setShowFeriado]     = useState(false)
  const [feriadoFecha, setFeriadoFecha]   = useState(format(addDays(new Date(), 1), 'yyyy-MM-dd'))
  const [feriadoMotivo, setFeriadoMotivo] = useState('Feriado')
  const [feriadoSaving, setFeriadoSaving] = useState(false)
  const [showDescansoMedico, setShowDescansoMedico] = useState(false)
  const [motivoPara, setMotivoPara] = useState<AsistenciaRecord | null>(null)
  const [descansoDni, setDescansoDni] = useState('')
  const [descansoDesde, setDescansoDesde] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [descansoHasta, setDescansoHasta] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [descansoMotivo, setDescansoMotivo] = useState('Descanso medico')
  const [descansoSaving, setDescansoSaving] = useState(false)
  const [showMetricas, setShowMetricas]   = useState(false)
  const [busqueda, setBusqueda]           = useState('')
  const [filtroArea, setFiltroArea]       = useState('TODAS')
  const [filtroEstado, setFiltroEstado]   = useState('TODOS')
  const [filtroEmpresa, setFiltroEmpresa] = useState('TODAS')
  const [exportDesde, setExportDesde]     = useState(format(new Date(), 'yyyy-MM-dd'))
  const [exportHasta, setExportHasta]     = useState(format(new Date(), 'yyyy-MM-dd'))
  const [exportando, setExportando]       = useState(false)
  const [tipoExport, setTipoExport]       = useState<'dia' | 'rango'>('dia')
  const initialPreviewRange = useMemo(() => weekRangeFor(new Date()), [])
  const [showPreview, setShowPreview]     = useState(false)
  const [previewDesde, setPreviewDesde]   = useState(initialPreviewRange.from)
  const [previewHasta, setPreviewHasta]   = useState(initialPreviewRange.to)
  const [previewArea, setPreviewArea]     = useState('TODAS')
  const [previewBusqueda, setPreviewBusqueda] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewData, setPreviewData]     = useState<AsistenciaRecord[]>([])
  const [metricasLoading, setMetricasLoading] = useState(false)
  const [metricasData, setMetricasData] = useState<MetricasData | null>(null)
  const [vacacionesPendientes, setVacacionesPendientes] = useState(0)
  const [vacacionesPendientesPreview, setVacacionesPendientesPreview] = useState<string[]>([])
  const [descansosPendientes, setDescansosPendientes] = useState(0)
  const [descansosPendientesPreview, setDescansosPendientesPreview] = useState<string[]>([])
  const pendingVacacionesRef = useRef(0)
  const pendingDescansosRef = useRef(0)
  const [cumpleHoy, setCumpleHoy] = useState<BirthdayItem[]>([])
  const [cumpleProximos, setCumpleProximos] = useState<BirthdayItem[]>([])
  const [perfilesActivos, setPerfilesActivos] = useState<any[]>([])
  const [verTodosCumple, setVerTodosCumple] = useState(false)
  const [seleccionMapa, setSeleccionMapa] = useState<string | null>(null)
  const [tiposOcultos, setTiposOcultos] = useState<string[]>([])
  const [busqMapa, setBusqMapa] = useState('')
  const [verOficinaMapa, setVerOficinaMapa] = useState(false)
  const cumpleNotifiedRef = useRef(false)

  useEffect(() => {
    setMounted(true)
    const dark = localStorage.getItem('ruag_theme') === 'dark'
    setIsDark(dark)
    document.documentElement.classList.toggle('dark', dark)
  }, [])

  useEffect(() => {
    const openExcel = () => setShowExportar(true)
    const openManual = () => setShowManual(true)
    const openFeriado = () => {
      setFeriadoFecha(format(addDays(new Date(), 1), 'yyyy-MM-dd'))
      setShowFeriado(true)
    }

    window.addEventListener('ruag-open-excel', openExcel)
    window.addEventListener('ruag-open-feriado', openFeriado)
    window.addEventListener('ruag-open-manual', openManual)

    const params = new URLSearchParams(window.location.search)
    // Enlace desde Analítica: /?fecha=2026-11-30 abre ese día
    const fecha = params.get('fecha')
    if (fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha)) { const [y, m, d] = fecha.split('-').map(Number); setFechaActual(new Date(y, m - 1, d)) }
    const open = params.get('open')
    if (open === 'excel') openExcel()
    if (open === 'feriado') openFeriado()
    if (open === 'manual') openManual()

    return () => {
      window.removeEventListener('ruag-open-excel', openExcel)
      window.removeEventListener('ruag-open-feriado', openFeriado)
      window.removeEventListener('ruag-open-manual', openManual)
    }
  }, [])

  useEffect(() => {
    setTod(getTimeOfDay())
    const t = setInterval(() => setTod(getTimeOfDay()), 30000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (mapRef.current) { const m = mapRef.current.getMap(); if (m?.isStyleLoaded()) aplicarEstiloMapa(m, tod) }
  }, [tod])

  useEffect(() => {
    let buf = ''
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      buf = (buf + e.key.toUpperCase()).slice(-6)
      if (buf === 'EDITAR') { setModoEdicion(p => { const n = !p; toast[n ? 'success' : 'error'](n ? '🔓 Modo Admin activado' : '🔒 Desactivado'); return n }); buf = '' }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  const toggleTheme = () => {
    setIsDark(p => { const n = !p; document.documentElement.classList.toggle('dark', n); localStorage.setItem('ruag_theme', n ? 'dark' : 'light'); return n })
  }

  const fetchPendingVacaciones = async (showToast = false) => {
    const { data, error, count } = await supabase
      .from('vacaciones_solicitudes')
      .select('id, trabajador_nombre, created_at', { count: 'exact' })
      .eq('estado', 'solicitada')
      .order('created_at', { ascending: false })
      .limit(3)

    if (error) return

    const nextCount = count ?? data?.length ?? 0
    const prevCount = pendingVacacionesRef.current

    setVacacionesPendientes(nextCount)
    setVacacionesPendientesPreview((data ?? []).map((item: any) => String(item.trabajador_nombre)))
    pendingVacacionesRef.current = nextCount

    if (showToast && nextCount > prevCount) {
      const latestName = data?.[0]?.trabajador_nombre
      toast.info('Nueva solicitud de vacaciones', {
        description: latestName ? String(latestName) : `${nextCount} pendientes`,
      })
    }
  }

  const fetchPendingDescansos = async (showToast = false) => {
    const { data, error, count } = await supabase
      .from('descansos_medicos_solicitudes')
      .select('id, trabajador_nombre, created_at', { count: 'exact' })
      .eq('estado', 'solicitada')
      .order('created_at', { ascending: false })
      .limit(3)

    if (error) return

    const nextCount = count ?? data?.length ?? 0
    const prevCount = pendingDescansosRef.current

    setDescansosPendientes(nextCount)
    setDescansosPendientesPreview((data ?? []).map((item: any) => String(item.trabajador_nombre)))
    pendingDescansosRef.current = nextCount

    if (showToast && nextCount > prevCount) {
      const latestName = data?.[0]?.trabajador_nombre
      toast.info('Nueva solicitud de descanso medico', {
        description: latestName ? String(latestName) : `${nextCount} pendientes`,
      })
    }
  }

  // ── Fetch con soporte multi-turno ─────────────────────────────────────────

  // silencioso: recarga por tiempo real sin mostrar el «Buscando...».
  const fetchData = async (fecha: Date, silencioso = false) => {
    if (!silencioso) setLoading(true)
    const fechaStr = format(fecha, 'yyyy-MM-dd')
    const todayLima = getLimaDateKey()
    const prevStr  = format(subDays(fecha, 1), 'yyyy-MM-dd')
    const nextStr  = format(addDays(fecha, 1), 'yyyy-MM-dd')
    const limaIni     = `${fechaStr}T05:00:00.000Z`
    const limaFin     = `${nextStr}T05:00:00.000Z`
    const noctIni     = `${nextStr}T00:00:00.000Z`
    const noctIniPrev = `${fechaStr}T00:00:00.000Z`

    const [holidayKeys, hiddenAbsenceKeys] = await Promise.all([
      loadHolidayKeys(fechaStr, fechaStr).catch(() => new Set<string>()),
      loadHiddenAbsenceKeys(fechaStr, fechaStr).catch(() => new Set<string>()),
    ])
    const esFeriado = holidayKeys.has(fechaStr)
    const shouldBuildAbsences = fechaStr < todayLima && WORKING_DAYS.has(getWeekday(fechaStr)) && !esFeriado
    // Generar sintéticos FERIADO en cualquier día marcado feriado (laborable o no), pasado o hoy.
    const shouldBuildFeriado = esFeriado && fechaStr <= todayLima

    const [q1, q2, q3, perfilesRes, vacacionesRes, descansosRes, licenciasRes] = await Promise.all([
      supabase.from('registro_asistencias').select('*').eq('fecha', fechaStr).order('hora_ingreso', { ascending: false }),
      supabase.from('registro_asistencias').select('*').eq('fecha', nextStr).gte('hora_ingreso', noctIni).lt('hora_ingreso', limaFin).order('hora_ingreso', { ascending: false }),
      supabase.from('registro_asistencias').select('*').eq('fecha', prevStr).gte('hora_ingreso', noctIniPrev).gte('hora_salida', limaIni).lt('hora_salida', limaFin).order('hora_ingreso', { ascending: false }),
      supabase.from('fotocheck_perfiles').select('dni, nombres_completos, area, foto_url, empresa, pais').order('nombres_completos'),
      supabase.from('vacaciones_solicitudes').select('dni, comentario, fecha_inicio, fecha_fin').eq('estado', 'aprobada').lte('fecha_inicio', fechaStr).gte('fecha_fin', fechaStr),
      supabase.from('descansos_medicos_solicitudes').select('dni, comentario, fecha_inicio, fecha_fin').eq('estado', 'aprobada').lte('fecha_inicio', fechaStr).gte('fecha_fin', fechaStr),
      supabase.from('licencias').select('id, dni, tipo, comentario, fecha_inicio, fecha_fin').lte('fecha_inicio', fechaStr).gte('fecha_fin', fechaStr),
    ])

    const seen = new Set<string>()
    const todos = [
      ...(q1.data ?? []),
      ...(q2.data ?? []).map((r: any) => ({ ...r, _entroAyer: true })),
      ...(q3.data ?? []).map((r: any) => ({ ...r, _saleHoy: true })),
    ].filter((r: any) => { if (seen.has(r.id)) return false; seen.add(r.id); return true })

    const perfiles = (perfilesRes?.data ?? [])
      .filter((perfil: any) => !String(perfil.dni).startsWith('EXCEL-'))
      .filter((perfil: any) => !isInactiveArea(perfil.area))
    const vacaciones = vacacionesRes?.data ?? []
    const descansos = descansosRes?.data ?? []
    const dnisConRegistro = new Set(todos.map((item: any) => String(item.dni)))
    const perfilByDni = new Map(perfiles.map((p: any) => [String(p.dni), p]))

    // VACACIONES sintéticas (siempre, no solo en días pasados)
    const syntheticVacaciones: AsistenciaRecord[] = []
    const dnisConVacaciones = new Set<string>()
    for (const v of vacaciones) {
      const dni = String(v.dni)
      if (dnisConRegistro.has(dni)) continue
      const perfil = perfilByDni.get(dni)
      if (!perfil) continue
      syntheticVacaciones.push({ ...buildSyntheticVacaciones(fechaStr, perfil, v.comentario), _motivo: { etiqueta: 'Vacaciones', desde: v.fecha_inicio, hasta: v.fecha_fin, comentario: v.comentario } })
      dnisConVacaciones.add(dni)
    }

    // DESCANSO MÉDICO sintético (siempre)
    const syntheticDescansos: AsistenciaRecord[] = []
    const dnisConDescanso = new Set<string>()
    for (const d of descansos) {
      const dni = String(d.dni)
      if (dnisConRegistro.has(dni) || dnisConVacaciones.has(dni)) continue
      const perfil = perfilByDni.get(dni)
      if (!perfil) continue
      syntheticDescansos.push({ ...buildSyntheticDescansoMedico(fechaStr, perfil, d.comentario), _motivo: { etiqueta: 'Descanso médico', desde: d.fecha_inicio, hasta: d.fecha_fin, comentario: d.comentario } })
      dnisConDescanso.add(dni)
    }

    // LICENCIA / PERMISO / OTRO sintético (tabla licencias), si no tiene registro, vacaciones ni descanso.
    const syntheticLicencias: AsistenciaRecord[] = []
    const dnisConLicencia = new Set<string>()
    for (const l of licenciasRes?.data ?? []) {
      const dni = String(l.dni)
      const tipo = LICENCIA_TIPOS[l.tipo as TipoLicencia]
      if (!tipo || dnisConRegistro.has(dni) || dnisConVacaciones.has(dni) || dnisConDescanso.has(dni)) continue
      const perfil = perfilByDni.get(dni)
      if (!perfil) continue
      const [year, month, day] = fechaStr.split('-').map(Number)
      syntheticLicencias.push({
        id: `synthetic-licencia-${fechaStr}-${dni}`, dni, fecha: fechaStr,
        hora_ingreso: new Date(Date.UTC(year, month - 1, day, 28, 15, 0, 0)).toISOString(), hora_salida: null,
        estado_ingreso: tipo.estado, nombres_completos: perfil.nombres_completos, area: getVisibleArea(perfil.area), foto_url: perfil.foto_url ?? '',
        notas: l.comentario ? `${tipo.label} - ${l.comentario}` : tipo.label,
        _syntheticInasistencia: false,
        _motivo: { etiqueta: tipo.label, desde: l.fecha_inicio, hasta: l.fecha_fin, comentario: l.comentario, licenciaId: l.id },
      })
      dnisConLicencia.add(dni)
    }

    // FERIADO sintético (cuando día está marcado feriado). Workers que SÍ marcaron quedan como están.
    const syntheticFeriados: AsistenciaRecord[] = []
    if (shouldBuildFeriado) {
      for (const perfil of perfiles) {
        const dni = String(perfil.dni)
        if (dnisConRegistro.has(dni) || dnisConVacaciones.has(dni) || dnisConDescanso.has(dni) || dnisConLicencia.has(dni)) continue
        if (hiddenAbsenceKeys.has(`${fechaStr}::${dni}`)) continue
        syntheticFeriados.push(buildSyntheticFeriado(fechaStr, perfil, null))
      }
    }

    // INASISTENCIA sintética (solo días laborables pasados, sin feriado)
    const syntheticAbsences = shouldBuildAbsences
      ? perfiles
          .filter((perfil: any) => !dnisConRegistro.has(String(perfil.dni)) && !dnisConVacaciones.has(String(perfil.dni)) && !dnisConDescanso.has(String(perfil.dni)) && !dnisConLicencia.has(String(perfil.dni)))
          .filter((perfil: any) => !hiddenAbsenceKeys.has(`${fechaStr}::${perfil.dni}`))
          .map((perfil: any) => buildSyntheticInasistencia(fechaStr, perfil))
      : []

    const conEmpresa = [...todos, ...syntheticVacaciones, ...syntheticDescansos, ...syntheticLicencias, ...syntheticFeriados, ...syntheticAbsences]
      .map((r: any) => ({
        ...r,
        empresa: (perfilByDni.get(String(r.dni)) as any)?.empresa ?? r.empresa ?? null,
        // El país guardado en el registro manda (es donde realmente se marcó);
        // si es antiguo y no lo tiene, se usa el país actual del perfil.
        pais: r.pais ?? (perfilByDni.get(String(r.dni)) as any)?.pais ?? DEFAULT_COUNTRY,
      }))
    setAsistencias(sortRecordsByStatus(conEmpresa))
    setPerfilesActivos(perfiles)
    setLoading(false)
    if (isInitialLoad) setTimeout(() => setIsInitialLoad(false), 400)
  }

  const loadRangeDataset = async (fromKey: string, toKey: string): Promise<AsistenciaRecord[]> => {
    const todayLima = getLimaDateKey()
    const [holidayKeys, hiddenAbsenceKeys, licenciaKeys] = await Promise.all([
      loadHolidayKeys(fromKey, toKey).catch(() => new Set<string>()),
      loadHiddenAbsenceKeys(fromKey, toKey).catch(() => new Set<string>()),
      loadLicenciaKeys(fromKey, toKey).catch(() => new Set<string>()),
    ])
    const [recordsRes, perfilesRes, vacacionesRes] = await Promise.all([
      supabase.from('registro_asistencias').select('*').gte('fecha', fromKey).lte('fecha', toKey),
      supabase.from('fotocheck_perfiles').select('dni, nombres_completos, area, foto_url').order('nombres_completos'),
      supabase.from('vacaciones_solicitudes')
        .select('dni, fecha_inicio, fecha_fin, estado')
        .eq('estado', 'aprobada')
        .lte('fecha_inicio', toKey)
        .gte('fecha_fin', fromKey),
    ])

    if (recordsRes.error) throw recordsRes.error
    if (perfilesRes.error) throw perfilesRes.error
    if (vacacionesRes.error) throw vacacionesRes.error

    const records = (recordsRes.data ?? []) as AsistenciaRecord[]
    const perfiles = (perfilesRes.data ?? [])
      .filter((perfil: any) => !String(perfil.dni).startsWith('EXCEL-'))
      .filter((perfil: any) => !isInactiveArea(perfil.area))

    const vacations = vacacionesRes.data ?? []
    const existingKeys = new Set(records.map((row: any) => `${row.fecha}::${row.dni}`))
    const vacationKeys = new Set<string>(licenciaKeys) // licencias y permisos tampoco son falta

    vacations.forEach((row: any) => {
      for (const dateKey of dateKeysBetween(String(row.fecha_inicio), String(row.fecha_fin))) {
        vacationKeys.add(`${dateKey}::${row.dni}`)
      }
    })

    const synthetic: AsistenciaRecord[] = []
    for (const dateKey of dateKeysBetween(fromKey, toKey)) {
      if (holidayKeys.has(dateKey)) continue
      if (!(dateKey < todayLima) || !WORKING_DAYS.has(getWeekday(dateKey))) continue
      perfiles.forEach((perfil: any) => {
        const key = `${dateKey}::${perfil.dni}`
        if (!existingKeys.has(key) && !vacationKeys.has(key) && !hiddenAbsenceKeys.has(key)) {
          synthetic.push(buildSyntheticInasistencia(dateKey, perfil))
        }
      })
    }

    return [...records, ...synthetic]
  }

  const openPreviewModal = () => {
    const range = weekRangeFor(fechaActual)
    setPreviewDesde(range.from)
    setPreviewHasta(range.to)
    setPreviewArea(filtroArea)
    setPreviewBusqueda(busqueda)
    setShowPreview(true)
  }

  useEffect(() => {
    if (!showPreview) return
    if (!previewDesde || !previewHasta || previewDesde > previewHasta) {
      setPreviewData([])
      return
    }

    let cancelled = false
    setPreviewLoading(true)
    loadRangeDataset(previewDesde, previewHasta)
      .then((data) => {
        if (!cancelled) setPreviewData(sortRecordsForRange(data))
      })
      .catch((error) => {
        if (!cancelled) {
          setPreviewData([])
          toast.error(error?.message || 'No se pudo cargar la vista previa')
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false)
      })

    return () => { cancelled = true }
  }, [showPreview, previewDesde, previewHasta])

  useEffect(() => {
    fetchData(fechaActual)
    if (!isToday(fechaActual)) return
    const canal = supabase.channel('admin-rt')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'registro_asistencias' }, p => {
        const visible = decorateForVisibleDate(p.new, fechaActual)
        if (!visible) return
        setAsistencias(prev => upsertAsistencia(
          prev.filter(item => !(item._syntheticInasistencia && item.dni === p.new.dni)),
          visible
        ))
        new Audio('/notification.mp3').play().catch(() => {})
        toast.success(`📥 ${p.new.nombres_completos}`, { description: p.new.estado_ingreso })
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'registro_asistencias' }, p => {
        const visible = decorateForVisibleDate(p.new, fechaActual)
        setAsistencias(prev => {
          const cleaned = prev.filter(item => item.id !== p.new.id && !(item._syntheticInasistencia && item.dni === p.new.dni))
          if (!visible) return cleaned
          const exists = cleaned.some(a => a.id === p.new.id)
          return exists
            ? cleaned.map(a => a.id === p.new.id ? { ...a, ...visible } : a)
            : upsertAsistencia(cleaned, visible)
        })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sys_doc_cache', filter: `tipo_documento=eq.${HIDDEN_ABSENCE_TYPE}` }, () => {
        fetchData(fechaActual)
      })
      // Vacaciones o descansos aprobados y licencias: pasan solos a «Con motivo hoy».
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vacaciones_solicitudes' }, () => { void fetchData(fechaActual, true) })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'descansos_medicos_solicitudes' }, () => { void fetchData(fechaActual, true) })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'licencias' }, () => { void fetchData(fechaActual, true) })
      .subscribe()
    return () => { supabase.removeChannel(canal) }
  }, [fechaActual])

  useEffect(() => {
    fetchPendingVacaciones()
    const canalVacaciones = supabase.channel('admin-vacaciones-alerta')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vacaciones_solicitudes' }, (payload) => {
        const isNewRequest = payload.eventType === 'INSERT' && payload.new?.estado === 'solicitada'
        void fetchPendingVacaciones(isNewRequest)
      })
      .subscribe()

    return () => { supabase.removeChannel(canalVacaciones) }
  }, [])

  const fetchBirthdays = async () => {
    const { data, error } = await supabase
      .from('fotocheck_perfiles')
      .select('dni, nombres_completos, area, foto_url, fecha_cumpleanos')
      .not('fecha_cumpleanos', 'is', null)
    if (error) return

    const items: BirthdayItem[] = []
    for (const row of data ?? []) {
      if (isInactiveArea(row.area) || !row.fecha_cumpleanos) continue
      const info = computeBirthday(row.fecha_cumpleanos)
      if (!info) continue
      items.push({
        dni: row.dni,
        nombre: row.nombres_completos,
        area: getVisibleArea(row.area),
        foto: row.foto_url || '',
        fecha: String(row.fecha_cumpleanos).slice(0, 10),
        ...info,
      })
    }
    items.sort((a, b) => a.daysUntil - b.daysUntil)
    const hoy = items.filter((i) => i.isToday)
    setCumpleHoy(hoy)
    setCumpleProximos(items.filter((i) => !i.isToday))

    if (hoy.length && !cumpleNotifiedRef.current) {
      cumpleNotifiedRef.current = true
      const nombres = hoy.map((h) => h.nombre.split(' ')[0]).join(', ')
      toast.success('🎉 ¡Hoy hay cumpleaños!', { description: nombres, duration: 9000 })
      new Audio('/notification.mp3').play().catch(() => {})
    }
  }

  useEffect(() => {
    void fetchBirthdays()
    const canalCumple = supabase.channel('admin-cumple-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fotocheck_perfiles' }, () => { void fetchBirthdays() })
      .subscribe()
    const t = setInterval(() => { void fetchBirthdays() }, 60 * 60 * 1000)
    return () => { supabase.removeChannel(canalCumple); clearInterval(t) }
  }, [])

  useEffect(() => {
    fetchPendingDescansos()
    const canalDescansos = supabase.channel('admin-descansos-alerta')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'descansos_medicos_solicitudes' }, (payload) => {
        const isNewRequest = payload.eventType === 'INSERT' && payload.new?.estado === 'solicitada'
        void fetchPendingDescansos(isNewRequest)
      })
      .subscribe()

    return () => { supabase.removeChannel(canalDescansos) }
  }, [])

  // ── Memos ─────────────────────────────────────────────────────────────────

  const areas = useMemo(() => ['TODAS', ...Array.from(new Set(asistencias.map(a => a.area).filter(Boolean))).sort()], [asistencias])

  const esHoy = isToday(fechaActual)

  // Hoy: quienes aún no tienen ningún registro (los días pasados ya salen como inasistencia).
  const sinMarcarRows = useMemo<AsistenciaRecord[]>(() => {
    if (!esHoy) return []
    const con = new Set(asistencias.map(a => String(a.dni)))
    const fecha = format(fechaActual, 'yyyy-MM-dd')
    return perfilesActivos
      .filter(p => !con.has(String(p.dni)))
      .map(p => ({
        id: `sin-marca-${p.dni}`, dni: String(p.dni), fecha, hora_ingreso: '', hora_salida: null, estado_ingreso: 'SIN MARCAR',
        nombres_completos: p.nombres_completos, area: getVisibleArea(p.area), foto_url: p.foto_url ?? '', notas: null,
        empresa: p.empresa ?? null, pais: p.pais ?? DEFAULT_COUNTRY, _sinMarca: true,
      }))
      .sort((a, b) => a.nombres_completos.localeCompare(b.nombres_completos))
  }, [esHoy, asistencias, perfilesActivos, fechaActual])

  // Búsqueda, área y empresa (sin el estado): base de la lista y de los contadores de las pestañas.
  const pasaFiltros = (a: AsistenciaRecord) => {
    const q = busqueda.toLowerCase().trim()
    return (!q || a.nombres_completos?.toLowerCase().includes(q) || a.dni?.includes(q)) &&
      (filtroArea === 'TODAS' || a.area === filtroArea) &&
      (filtroEmpresa === 'TODAS' || (filtroEmpresa === 'SIN' ? !a.empresa : a.empresa === filtroEmpresa))
  }
  const base = useMemo(() => marcarReingresos(asistencias).filter(pasaFiltros), [asistencias, busqueda, filtroArea, filtroEmpresa])
  const baseSinMarcar = useMemo(() => sinMarcarRows.filter(pasaFiltros), [sinMarcarRows, busqueda, filtroArea, filtroEmpresa])
  // Hoy, quienes no marcaron pero tienen motivo (vacaciones, descanso, licencia...): se ven debajo de «Sin marcar».
  const baseConMotivo = useMemo(() => {
    if (!esHoy) return []
    const vistos = new Set(asistencias.filter(a => a.estado_ingreso === 'PUNTUAL' || a.estado_ingreso === 'TARDANZA').map(a => String(a.dni)))
    return base.filter(a => ESTADOS_CON_MOTIVO.has(a.estado_ingreso) && !vistos.has(String(a.dni)) && vistos.add(String(a.dni)))
      .sort((a, b) => a.nombres_completos.localeCompare(b.nombres_completos))
  }, [base, asistencias, esHoy])

  const filtradas = useMemo(() => {
    if (filtroEstado === 'SIN MARCAR') return baseSinMarcar
    return sortRecordsByStatus(base.filter(a => filtroEstado === 'TODOS' || (a.estado_ingreso === filtroEstado && !a._primero)))
  }, [base, baseSinMarcar, filtroEstado])

  const tabsEstado = useMemo(() => {
    const n = (e: string) => base.filter(a => a.estado_ingreso === e && !a._primero).length
    const tabs = [
      { id: 'TODOS', label: 'Todos', n: base.length },
      { id: 'PUNTUAL', label: 'Puntuales', n: n('PUNTUAL') },
      { id: 'TARDANZA', label: 'Tardanzas', n: n('TARDANZA') },
    ]
    if (esHoy) tabs.push({ id: 'SIN MARCAR', label: 'Sin marcar', n: baseSinMarcar.length })
    for (const [id, label] of [['INASISTENCIA', 'Faltas'], ['DESCANSO MEDICO', 'Descanso'], ['VACACIONES', 'Vacaciones'], ['LICENCIA', 'Licencia'], ['PERMISO', 'Permiso'], ['OTRO MOTIVO', 'Otro motivo'], ['FERIADO', 'Feriado']] as const) {
      if (n(id) > 0 || filtroEstado === id) tabs.push({ id, label, n: n(id) })
    }
    return tabs
  }, [base, baseSinMarcar, esHoy, filtroEstado])

  // Volver a «Todos» si la pestaña elegida deja de existir (p. ej. Sin marcar al ir a otro día).
  useEffect(() => { if (!tabsEstado.some(t => t.id === filtroEstado)) setFiltroEstado('TODOS') }, [tabsEstado, filtroEstado])

  /** Por persona: su primer ingreso del día decide si llegó puntual o tarde. */
  const resumen = useMemo(() => {
    const porDni = new Map<string, AsistenciaRecord[]>()
    for (const a of asistencias) porDni.set(String(a.dni), [...(porDni.get(String(a.dni)) ?? []), a])
    let puntual = 0, tarde = 0, otros = 0, faltas = 0
    const horasTarde: string[] = []
    const porMotivo = new Map<string, number>()
    for (const regs of porDni.values()) {
      const marcas = regs.filter(r => r.estado_ingreso === 'PUNTUAL' || r.estado_ingreso === 'TARDANZA')
        .sort((x, y) => Date.parse(x.hora_ingreso) - Date.parse(y.hora_ingreso))
      if (marcas.length) {
        if (marcas[0].estado_ingreso === 'PUNTUAL') puntual++
        else { tarde++; horasTarde.push(horaEnPais(marcas[0].hora_ingreso, marcas[0].pais)) }
      } else if (regs.some(r => r.estado_ingreso === 'INASISTENCIA')) faltas++
      else { otros++; const m = MOTIVO_CORTO[regs[0].estado_ingreso] ?? 'otro'; porMotivo.set(m, (porMotivo.get(m) ?? 0) + 1) }
    }
    horasTarde.sort()
    const presencias = asistencias.filter(a => a.estado_ingreso === 'PUNTUAL' || a.estado_ingreso === 'TARDANZA')
    const conSalidaN = presencias.filter(a => a.hora_salida).length
    const marcaron = puntual + tarde
    return {
      total: Math.max(perfilesActivos.length, porDni.size), marcaron, puntual, tarde, otros, faltas,
      detalleOtros: [...porMotivo].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${n} ${m}`).join(' · '),
      sinMarcar: sinMarcarRows.length, conSalida: conSalidaN, abiertos: presencias.length - conSalidaN,
      medianaTarde: horasTarde.length ? horasTarde[Math.floor(horasTarde.length / 2)] : null,
      porOrigen: presencias.reduce((acc, a) => { const k = origenDe(a.notas); acc[k] = (acc[k] ?? 0) + 1; return acc }, {} as Partial<Record<OrigenKey, number>>),
      manuales: presencias.filter(a => esManual(a.notas)).length,
    }
  }, [asistencias, perfilesActivos, sinMarcarRows])

  // Conteo por empresa para las pastillas de pestañas
  const empresaCounts = useMemo(() => {
    const base = asistencias.filter(a => {
      const q = busqueda.toLowerCase()
      return (!q || a.nombres_completos?.toLowerCase().includes(q) || a.dni?.includes(q)) &&
        (filtroArea === 'TODAS' || a.area === filtroArea) &&
        (filtroEstado === 'TODOS' || a.estado_ingreso === filtroEstado)
    })
    const counts: Record<string, number> = { TODAS: base.length, RUAG: 0, ARUG: 0, CG: 0, SIN: 0 }
    for (const a of base) {
      const e = a.empresa
      if (e === 'RUAG' || e === 'ARUG' || e === 'CG') counts[e]++
      else counts.SIN++
    }
    return counts
  }, [asistencias, busqueda, filtroArea, filtroEstado])

  const previewAreas = useMemo(() => ['TODAS', ...Array.from(new Set([previewArea, ...previewData.map(a => a.area)].filter(Boolean))).filter(a => a !== 'TODAS').sort()], [previewData, previewArea])
  const previewFiltradas = useMemo(() => {
    const q = previewBusqueda.toLowerCase().trim()
    return sortRecordsForRange(previewData.filter(a =>
      (!q || a.nombres_completos?.toLowerCase().includes(q) || a.dni?.includes(q)) &&
      (previewArea === 'TODAS' || a.area === previewArea)
    ))
  }, [previewData, previewArea, previewBusqueda])
  const previewConSalida = useMemo(() => previewFiltradas.filter(a => a.hora_salida && a.estado_ingreso !== 'INASISTENCIA' && a.estado_ingreso !== 'DESCANSO MEDICO').length, [previewFiltradas])
  const previewTotalMinutos = useMemo(() => previewFiltradas.reduce((sum, item) => sum + calcMinutos(item.hora_ingreso, item.hora_salida), 0), [previewFiltradas])
  const previewTrabajadores = useMemo(() => new Set(previewFiltradas.map(a => a.dni)).size, [previewFiltradas])

  /**
   * Datos del mapa en 3 grupos:
   *  - campo:        marcaciones con GPS real (obra, externo, nocturno, remoto)
   *  - oficina:      ingresos por QR de oficina. No traen GPS en la nota, pero la app
   *                  valida que estés dentro de 50 m antes de permitir el escaneo,
   *                  así que ubicarlos en la oficina es fiel a la realidad.
   *  - sinUbicacion: marcaciones reales sin forma de ubicarlas (remoto sin GPS, offline).
   *                  NO se inventan coordenadas: se muestran como contador aparte.
   * Los estados sintéticos (inasistencia, vacaciones, feriado, descanso) se excluyen.
   */
  const mapData = useMemo(() => {
    const campo: any[] = []
    const oficina: any[] = []
    const sinUbicacion: any[] = []
    const NO_PRESENCIALES = new Set(['INASISTENCIA', 'VACACIONES', 'FERIADO', 'DESCANSO MEDICO', 'SIN MARCAR'])

    filtradas.forEach(a => {
      if (NO_PRESENCIALES.has(String(a.estado_ingreso))) return
      const d = extraerDetalleNota(a.notas)
      if (d.contieneGPS && d.lat !== null && d.lng !== null) campo.push({ ...a, ...d })
      else if ((a.notas ?? '').startsWith('Escaner Oficina')) oficina.push({ ...a, ...d })
      else sinUbicacion.push({ ...a, ...d })
    })
    return { campo, oficina, sinUbicacion }
  }, [filtradas])

  // Marcadores en campo visibles (filtros de tipo) y agrupados si caen casi en el mismo punto (~10 m).
  const gruposCampo = useMemo(() => {
    const grupos = new Map<string, any[]>()
    for (const m of mapData.campo) {
      if (tiposOcultos.includes(origenDe(m.notas))) continue
      const k = `${m.lat.toFixed(4)},${m.lng.toFixed(4)}`
      grupos.set(k, [...(grupos.get(k) ?? []), m])
    }
    return Array.from(grupos.values())
  }, [mapData, tiposOcultos])
  const seleccionado = useMemo(() => mapData.campo.find(m => m.id === seleccionMapa) ?? null, [mapData, seleccionMapa])
  const enfocarEnMapa = (m: any) => {
    setSeleccionMapa(m.id)
    try {
      const map = mapRef.current?.getMap()
      // El pin baja hacia el borde inferior para que la tarjeta (≈320 px con el pin) quepa encima.
      const alto = map?.getContainer().clientHeight ?? 640
      map?.flyTo({ center: [m.lng, m.lat], zoom: 16, duration: 900, offset: [0, Math.max(0, alto / 2 - 70)] })
    } catch {}
  }
  const enfocarOficina = () => {
    setSeleccionMapa(null); setVerOficinaMapa(true)
    try { mapRef.current?.getMap()?.flyTo({ center: [OFICINA_LON, OFICINA_LAT], zoom: 16.5, duration: 900 }) } catch {}
  }

  const centroMapa = useMemo(() => {
    const pts = [...mapData.campo.map(m => ({ lng: m.lng, lat: m.lat }))]
    if (mapData.oficina.length) pts.push({ lng: OFICINA_LON, lat: OFICINA_LAT })
    if (!pts.length) return { longitude: OFICINA_LON, latitude: OFICINA_LAT }
    return {
      longitude: pts.reduce((s, p) => s + p.lng, 0) / pts.length,
      latitude: pts.reduce((s, p) => s + p.lat, 0) / pts.length,
    }
  }, [mapData])

  // Encuadra a todos (campo + oficina). Se llama al cargar el mapa y cuando cambian los datos.
  const encuadrarMapa = () => {
    const map = mapRef.current?.getMap()
    if (vistaActual !== 'mapa' || !map) return // la cámara se puede mover aunque el estilo 3D siga cargando

    const pts = mapData.campo.map(m => ({ lng: m.lng, lat: m.lat }))
    if (mapData.oficina.length) pts.push({ lng: OFICINA_LON, lat: OFICINA_LAT })
    if (!pts.length) return

    if (pts.length === 1) {
      map.flyTo({ center: [pts[0].lng, pts[0].lat], zoom: 16.5, pitch: 45, bearing: -15, duration: 1300 })
      return
    }
    let [minLng, maxLng, minLat, maxLat] = [pts[0].lng, pts[0].lng, pts[0].lat, pts[0].lat]
    pts.forEach(p => {
      minLng = Math.min(minLng, p.lng); maxLng = Math.max(maxLng, p.lng)
      minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat)
    })
    map.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
      padding: { top: 90, bottom: 70, left: 70, right: 70 },
      maxZoom: 16.5, duration: 1300, pitch: 45, bearing: -15,
    })
  }
  useEffect(encuadrarMapa, [vistaActual, mapData])

  // FIX MÓVIL: mapbox-gl no repinta cuando el contenedor cambia de tamaño después del mount.
  // Forzamos resize al entrar a 'mapa', al rotar la pantalla y cuando el contenedor cambia.
  useEffect(() => {
    if (vistaActual !== 'mapa') return
    const m = mapRef.current?.getMap()
    if (!m) return
    const resize = () => { try { m.resize() } catch {} }
    const t1 = window.setTimeout(resize, 50)
    const t2 = window.setTimeout(resize, 300)
    const t3 = window.setTimeout(resize, 800)
    window.addEventListener('resize', resize)
    window.addEventListener('orientationchange', resize)
    let observer: ResizeObserver | null = null
    const container = m.getContainer?.()
    if (container && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(resize)
      observer.observe(container)
    }
    return () => {
      window.clearTimeout(t1); window.clearTimeout(t2); window.clearTimeout(t3)
      window.removeEventListener('resize', resize)
      window.removeEventListener('orientationchange', resize)
      observer?.disconnect()
    }
  }, [vistaActual])

  // ── Stats — multi-turno ───────────────────────────────────────────────────

  const puntuales  = asistencias.filter(a => a.estado_ingreso === 'PUNTUAL').length
  const tardanzas  = asistencias.filter(a => a.estado_ingreso === 'TARDANZA').length
  const conSalida  = asistencias.filter(a => a.hora_salida).length
  const reingresos = useMemo(() => {
    const cnt: Record<string, number> = {}
    return asistencias.filter(a => { cnt[a.dni] = (cnt[a.dni] ?? 0) + 1; return cnt[a.dni] > 1 }).length
  }, [asistencias])
  const totalOffline      = useMemo(() => asistencias.filter(a => (a.notas ?? '').includes('[OFFLINE]')).length, [asistencias])
  const totalInasistencias = useMemo(() => asistencias.filter(a => a.estado_ingreso === 'INASISTENCIA').length, [asistencias])
  const totalDescansosMedicos = useMemo(() => asistencias.filter(a => a.estado_ingreso === 'DESCANSO MEDICO').length, [asistencias])

  // ── Excel ─────────────────────────────────────────────────────────────────

  const exportarExcel = (data: AsistenciaRecord[], nombre: string) => {
    if (!data.length) { toast.error('Sin registros'); return false }
    const hS = { font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 }, fill: { fgColor: { rgb: '1E293B' } }, alignment: { horizontal: 'center', vertical: 'center' } }
    const pS = { font: { color: { rgb: '059669' }, bold: true }, alignment: { horizontal: 'center' } }
    const tS = { font: { color: { rgb: 'DC2626' }, bold: true }, alignment: { horizontal: 'center' } }
    const iS = { font: { color: { rgb: 'EA580C' }, bold: true }, alignment: { horizontal: 'center' } }
    const mS = { font: { color: { rgb: '7C3AED' }, bold: true }, alignment: { horizontal: 'center' } }
    const cS = { alignment: { horizontal: 'center' } }
    const ord = (s: string) => {
      const p = s?.trim().split(' ')
      const formatted = !p?.length ? '-' : p.length >= 3 ? `${p.slice(-2).join(' ')}, ${p.slice(0,-2).join(' ')}` : p.length === 2 ? `${p[1]}, ${p[0]}` : s
      return String(formatted).toUpperCase()
    }
    const tt = (ts: string, estado?: string) => estado === 'INASISTENCIA'
      ? '11:59 p. m.'
      : estado === 'DESCANSO MEDICO'
        ? 'DESCANSO'
        : new Date(ts).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' })
    const rows: any[][] = [["FECHA","DNI","APELLIDOS Y NOMBRES","ÁREA","INGRESO","ESTADO","SALIDA","DURACIÓN","NOTA","MAPA"]]
    data.forEach(r => {
      const d = extraerDetalleNota(r.notas)
      rows.push([r.fecha, r.dni, ord(r.nombres_completos), String(r.area || '').toUpperCase(), r._motivo ? '—' : tt(r.hora_ingreso, r.estado_ingreso), r._motivo?.etiqueta?.toUpperCase() ?? (r._primero ? 'REINGRESO' : r.estado_ingreso),
        r.hora_salida ? tt(r.hora_salida) : '—', calcHoras(r.hora_ingreso, r.hora_salida),
        d.tieneNota ? d.textoLimpio : '—',
        d.contieneGPS && d.coordenadas ? `http://maps.google.com/?q=${d.coordenadas}` : '—'])
    })
    const ws = XLSX.utils.aoa_to_sheet(rows)
    rows.forEach((_, R) => {
      for (let C = 0; C < 10; C++) {
        const cell = XLSX.utils.encode_cell({ r: R, c: C })
        if (!ws[cell]) continue
        if (R === 0) ws[cell].s = hS
        else {
          if (C === 5) ws[cell].s = ws[cell].v === 'PUNTUAL' ? pS : ws[cell].v === 'INASISTENCIA' ? iS : ws[cell].v === 'TARDANZA' ? tS : mS
          else if ([0,1,3,4,6,7].includes(C)) ws[cell].s = cS
          if (C === 9 && ws[cell].v !== '—') { ws[cell].l = { Target: ws[cell].v }; ws[cell].v = '📍 Ver'; ws[cell].s = { font: { color: { rgb: '2563EB' }, underline: true }, alignment: { horizontal: 'center' } } }
        }
      }
    })
    ws['!cols'] = [80,80,220,110,70,80,70,65,240,80].map(w => ({ wpx: w }))
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Asistencias'); XLSX.writeFile(wb, `${nombre}.xlsx`)
    return true
  }

  const ejecutarExport = async () => {
    try {
      if (tipoExport === 'dia') {
        const ok = exportarExcel(sortRecordsForRange(filtradas), `RUAG_${format(fechaActual,'yyyy-MM-dd')}`)
        if (ok) { toast.success('Excel descargado'); setShowExportar(false) }
      }
      else {
        if (!exportDesde || !exportHasta) { toast.error('Selecciona fechas'); return }
        setExportando(true); toast.loading('Descargando...', { id: 'dl' })
        const data = await loadRangeDataset(exportDesde, exportHasta)
        toast.dismiss('dl')
        const ok = exportarExcel(sortRecordsForRange(marcarReingresos(data)), `RUAG_${exportDesde}_AL_${exportHasta}`)
        if (ok) { toast.success(`${data.length} registros`); setShowExportar(false) }
      }
    } catch { toast.dismiss('dl'); toast.error('Error al exportar') } finally { setExportando(false) }
  }

  // ── Edit helpers ──────────────────────────────────────────────────────────

  const actualizarHora = async (id: string, campo: 'hora_ingreso' | 'hora_salida', hora: string | null, fechaBase: string) => {
    try {
      const current = asistencias.find(item => item.id === id)
      if (current?._syntheticInasistencia) {
        if (campo === 'hora_salida') {
          toast.info('Primero guarda la hora de entrada')
          return
        }
        if (!hora) return
        const [h, m] = hora.split(':').map(Number)
        const [year, month, day] = String(current.fecha).split('-').map(Number)
        const ingreso = new Date(Date.UTC(year, month - 1, day, h + 5, m, 0, 0))
        const estado = (h < 9 || (h === 9 && m <= 5)) ? 'PUNTUAL' : 'TARDANZA'
        const { data, error } = await supabase.from('registro_asistencias').insert({
          dni: current.dni,
          nombres_completos: current.nombres_completos,
          area: current.area,
          foto_url: current.foto_url ?? '',
          fecha: current.fecha,
          hora_ingreso: ingreso.toISOString(),
          estado_ingreso: estado,
          notas: 'Registro corregido desde inasistencia',
        }).select().single()

        if (error) throw error
        toast.success('Inasistencia convertida en asistencia')
        setAsistencias(prev => sortRecordsByStatus(prev.map(item => item.id === id ? data as AsistenciaRecord : item)))
        return
      }

      let upd: any = hora === null ? { [campo]: null } : (() => {
        const [h, m] = hora.split(':').map(Number); const d = new Date(fechaBase); d.setHours(h, m, 0)
        return { [campo]: d.toISOString(), ...(campo === 'hora_ingreso' ? { estado_ingreso: (h < 9 || (h === 9 && m <= 5)) ? 'PUNTUAL' : 'TARDANZA' } : {}) }
      })()
      await supabase.from('registro_asistencias').update(upd).eq('id', id)
      toast.success('Actualizado'); setAsistencias(prev => sortRecordsByStatus(prev.map(a => a.id === id ? { ...a, ...upd } : a)))
    } catch { toast.error('Error') }
  }

  const borrarNota = async (id: string) => {
    try { await supabase.from('registro_asistencias').update({ notas: null }).eq('id', id); toast.success('Nota eliminada'); setAsistencias(prev => prev.map(a => a.id === id ? { ...a, notas: null } : a)) } catch { toast.error('Error') }
  }

  const borrarRegistro = async (id: string, nombre: string) => {
    if (!confirm(`¿Eliminar registro de ${nombre}?`)) return
    try {
      const current = asistencias.find((item) => item.id === id)
      if (current?.estado_ingreso === 'INASISTENCIA') await hideAbsence(current)
      if (!current?._syntheticInasistencia) await supabase.from('registro_asistencias').delete().eq('id', id)
      toast.success('Eliminado')
      setAsistencias(prev => prev.filter(a => a.id !== id))
    } catch (error: any) {
      toast.error(error?.message || 'Error')
    }
  }

  const darDeBajaTrabajador = async (dni: string, nombre: string, areaActual?: string | null) => {
    if (!confirm(`¿Dar de baja a ${nombre}?\n\nSeguirá conservando su historial, pero ya no aparecerá en inasistencias futuras.`)) return
    try {
      const { error } = await supabase
        .from('fotocheck_perfiles')
        .update({ area: makeInactiveArea(areaActual) })
        .eq('dni', dni)

      if (error) throw error

      toast.success(`${nombre} fue dado de baja`)
      await fetchData(fechaActual)
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo dar de baja al trabajador')
    }
  }

  const cambiarEstado = async (id: string, estadoActual: string) => {
    const n = estadoActual === 'PUNTUAL' ? 'TARDANZA' : 'PUNTUAL'
    try { await supabase.from('registro_asistencias').update({ estado_ingreso: n }).eq('id', id); toast.success(`→ ${n}`); setAsistencias(prev => sortRecordsByStatus(prev.map(a => a.id === id ? { ...a, estado_ingreso: n } : a))) } catch { toast.error('Error') }
  }

  const actualizarNombre = async (id: string, dni: string, nuevoNombre: string) => {
    const nombre = nuevoNombre.trim().toUpperCase()
    if (!nombre) { toast.error('El nombre no puede estar vacío'); return }
    try {
      // Actualizar en registro_asistencias
      await supabase.from('registro_asistencias').update({ nombres_completos: nombre }).eq('id', id)
      // Actualizar también en fotocheck_perfiles para que quede sincronizado
      await supabase.from('fotocheck_perfiles').update({ nombres_completos: nombre }).eq('dni', dni)
      toast.success('Nombre actualizado')
      setAsistencias(prev => prev.map(a => a.id === id ? { ...a, nombres_completos: nombre } : a))
    } catch { toast.error('Error al actualizar nombre') }
  }

  const guardarFeriado = async () => {
    if (!feriadoFecha) { toast.error('Selecciona una fecha'); return }
    setFeriadoSaving(true)
    try {
      const response = await fetch('/api/feriados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fecha: feriadoFecha, motivo: feriadoMotivo }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'No se pudo guardar el feriado')
      toast.success(`Feriado activado: ${feriadoFecha}`)
      setShowFeriado(false)
      await fetchData(fechaActual)
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo guardar el feriado')
    } finally {
      setFeriadoSaving(false)
    }
  }

  const quitarMotivo = async (a: AsistenciaRecord) => {
    const m = a._motivo
    if (!m?.licenciaId) return
    const rango = m.desde === m.hasta ? `el ${rangoTexto(m.desde, m.hasta, '')}` : `del ${rangoTexto(m.desde, m.hasta, '')}`
    if (!confirm(`¿Quitar «${m.etiqueta}» de ${nombrePropio(a.nombres_completos)}?

Se quita ${rango} y esos días vuelve a salir sin marcar.`)) return
    try {
      await quitarLicencia(m.licenciaId)
      toast.success('Motivo quitado')
      await fetchData(fechaActual, true)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo quitar el motivo')
    }
  }

  const guardarDescansoMedico = async () => {
    const dni = descansoDni.trim()
    if (!/^\d{8}$/.test(dni)) { toast.error('Ingresa un DNI valido de 8 digitos'); return }
    if (!descansoDesde || !descansoHasta || descansoDesde > descansoHasta) { toast.error('Rango de fechas invalido'); return }

    setDescansoSaving(true)
    try {
      const { data: perfil, error: perfilError } = await supabase
        .from('fotocheck_perfiles')
        .select('dni, nombres_completos, area, foto_url')
        .eq('dni', dni)
        .maybeSingle()

      if (perfilError) throw perfilError
      if (!perfil) throw new Error('No encontre un trabajador con ese DNI')

      const n = await registrarDescansoMedico(perfil, descansoDesde, descansoHasta, descansoMotivo)
      toast.success(`Descanso medico registrado (${n} dia/s)`)
      setShowDescansoMedico(false)
      setDescansoDni('')
      setDescansoMotivo('Descanso medico')
      await fetchData(fechaActual)
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo registrar el descanso medico')
    } finally {
      setDescansoSaving(false)
    }
  }

  const cargarMetricas = async () => {
    setMetricasLoading(true)
    try {
      const endKey = format(fechaActual, 'yyyy-MM-dd')
      const startKey = format(subDays(fechaActual, 13), 'yyyy-MM-dd')
      const rangeData = sortRecordsForRange(await loadRangeDataset(startKey, endKey))
      const createTrendPoint = (fecha: string): TrendPoint => ({ fecha, puntuales: 0, tardanzas: 0, inasistencias: 0, total: 0 })
      const createAreaMetric = (area: string): AreaMetric => ({ area, puntuales: 0, tardanzas: 0, inasistencias: 0, total: 0 })

      const resumenDia = {
        total: asistencias.length,
        puntuales,
        tardanzas,
        inasistencias: totalInasistencias,
        conSalida,
        reingresos,
      }

      const trendMap = new Map<string, TrendPoint>()
      rangeData.forEach((row) => {
        const current = trendMap.get(row.fecha) ?? createTrendPoint(row.fecha)
        if (row.estado_ingreso === 'PUNTUAL') current.puntuales += 1
        else if (row.estado_ingreso === 'TARDANZA') current.tardanzas += 1
        else if (row.estado_ingreso === 'INASISTENCIA') current.inasistencias += 1
        current.total += 1
        trendMap.set(row.fecha, current)
      })

      const areaMap = new Map<string, AreaMetric>()
      asistencias.forEach((row) => {
        const key = row.area || 'SIN AREA'
        const current = areaMap.get(key) ?? createAreaMetric(key)
        if (row.estado_ingreso === 'PUNTUAL') current.puntuales += 1
        else if (row.estado_ingreso === 'TARDANZA') current.tardanzas += 1
        else if (row.estado_ingreso === 'INASISTENCIA') current.inasistencias += 1
        current.total += 1
        areaMap.set(key, current)
      })

      const trend = Array.from(trendMap.values()).sort((a, b) => a.fecha.localeCompare(b.fecha))
      const areaBreakdown = Array.from(areaMap.values()).sort((a, b) => b.total - a.total).slice(0, 8)
      const bestDay = trend.reduce<TrendPoint | null>((best, item) => item.puntuales > (best?.puntuales ?? -1) ? item : best, null)
      const worstDay = trend.reduce<TrendPoint | null>((worst, item) => item.inasistencias > (worst?.inasistencias ?? -1) ? item : worst, null)

      setMetricasData({
        resumenDia,
        trend,
        areaBreakdown,
        bestDay,
        worstDay,
        rangeLabel: `${startKey} al ${endKey}`,
      })
      setShowMetricas(true)
    } catch (error: any) {
      toast.error(error?.message || 'No se pudieron cargar las métricas')
    } finally {
      setMetricasLoading(false)
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  if (!mounted || isInitialLoad) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
      <CustomLoader text="INICIANDO SISTEMA..." />
    </div>
  )

  const meta = getTimeMeta(tod)
  const MetaIcon = meta.icon

  return (
    <div className={`min-h-screen flex flex-col ${modoEdicion ? 'bg-blue-50/30 dark:bg-slate-900' : 'bg-slate-50 dark:bg-slate-950'} transition-colors duration-300`}>
      <Toaster position="top-center" richColors expand />

      {/* Cabecera: título, fecha, rango, tema y reloj (el logo ya está en la barra izquierda) */}
      <header className="sticky top-0 z-50 bg-slate-50/85 dark:bg-slate-950/85 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/70">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-7 py-3 sm:py-4 flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="min-w-0 mr-1 pl-12 lg:pl-0">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              Asistencia
              {modoEdicion && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-600 text-white">Modo edición</span>}
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 first-letter:uppercase">{format(fechaActual, "EEEE d 'de' MMMM", { locale: es })} · Perú</p>
          </div>
          <div className="order-last sm:order-none w-full sm:w-auto flex items-center gap-1.5">
            <button aria-label="Día anterior" onClick={() => setFechaActual(p => subDays(p, 1))} className={ICON_BTN}><ChevronLeft size={18} /></button>
            <button onClick={() => setShowFechaPicker(true)} className={`${BTN} flex-1 sm:flex-none justify-center`}>
              <CalendarDays size={16} className="text-blue-600 dark:text-blue-400" />
              <span className="first-letter:uppercase">{esHoy ? 'Hoy' : format(fechaActual, 'EEE d MMM', { locale: es }).replace('.', '')}</span>
              <span className="hidden sm:inline font-medium text-slate-500 dark:text-slate-400">· {esHoy ? format(fechaActual, "d 'de' MMMM", { locale: es }) : format(fechaActual, 'yyyy')}</span>
              <ChevronDown size={14} className="text-slate-400" />
            </button>
            <button aria-label="Día siguiente" onClick={() => setFechaActual(p => addDays(p, 1))} disabled={esHoy} className={ICON_BTN}><ChevronRight size={18} /></button>
            {!esHoy && <button onClick={() => setFechaActual(new Date())} className={`${BTN} text-blue-600 dark:text-blue-400`}>Volver a hoy</button>}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={openPreviewModal} className={BTN} aria-label="Ver rango de fechas"><CalendarRange size={16} /><span className="hidden md:inline">Ver rango</span></button>
            <button onClick={toggleTheme} aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} className={ICON_BTN}>{isDark ? <Sun size={18} /> : <Moon size={18} />}</button>
            <div className="hidden sm:flex items-center gap-2.5 pl-3 ml-1 border-l border-slate-200 dark:border-slate-800">
              <MetaIcon size={20} className={meta.tone} />
              <LiveClock sub={`${meta.title} · hora Lima`} />
            </div>
          </div>
        </div>
      </header>

      {showFechaPicker && (
        <CalendarPicker
          value={format(fechaActual, 'yyyy-MM-dd')}
          onClose={() => setShowFechaPicker(false)}
          onSelect={(v) => { const [y, m, d] = v.split('-').map(Number); setFechaActual(new Date(y, m - 1, d)) }}
          accent="#2563EB"
          accent2="#06B6D4"
        />
      )}

      {/* Banner de cumpleaños del día */}
      <AnimatePresence>
        {cumpleHoy.length > 0 && (
          <motion.div
            className="max-w-[1600px] mx-auto w-full px-4 sm:px-6 pt-5"
            initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}
          >
            <div className="relative overflow-hidden rounded-3xl border shadow-lg"
              style={{ background: 'linear-gradient(120deg, #FFE4F1, #FFFFFF 45%, #EDE9FE)', borderColor: '#EC489955' }}>
              <div className="pointer-events-none absolute inset-0 opacity-80">
                <LottiePlayer src="/lottie/confetti.json" style={{ width: '100%', height: '100%' }} />
              </div>
              <div className="relative z-10 flex items-center gap-4 p-4 sm:p-5">
                <div className="shrink-0 hidden sm:block">
                  <LottiePlayer src="/lottie/birthday-cake.json" style={{ width: 84, height: 84 }} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1" style={{ color: '#DB2777' }}>
                    <PartyPopper size={16} />
                    <span className="text-[11px] font-black uppercase tracking-[0.16em]">Cumpleaños de hoy</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {cumpleHoy.map((c) => (
                      <span key={c.dni} className="flex items-center gap-2 text-sm sm:text-base font-black text-slate-800 dark:text-slate-100">
                        <span className="inline-flex w-8 h-8 rounded-full overflow-hidden bg-pink-100 items-center justify-center text-[10px] text-pink-600 font-black">
                          {c.foto ? <img src={c.foto} alt="" className="w-full h-full object-cover" /> : c.nombre.split(' ').slice(0, 2).map(w => w[0]).join('')}
                        </span>
                        {c.nombre}{c.turningAge ? <span className="text-pink-600 font-bold">· {c.turningAge} años</span> : null}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs font-semibold mt-1" style={{ color: '#9D174D' }}>¡No olvides saludarlos! 🎂🎈</p>
                </div>
                <Gift size={26} className="shrink-0 hidden md:block" style={{ color: '#DB2777' }} />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Saludo de fiestas (1 dic – 6 ene). La X lo oculta hasta mañana en esta computadora. */}
      {esNavidad() && navOculto !== format(new Date(), 'yyyy-MM-dd') && (
        <div className="max-w-[1600px] mx-auto w-full px-4 sm:px-6 lg:px-7 pt-5">
          <BannerNavidad onOcultar={() => { const k = format(new Date(), 'yyyy-MM-dd'); localStorage.setItem('ruag-navidad-oculto', k); setNavOculto(k) }} />
        </div>
      )}

      <main className="@container max-w-[1600px] mx-auto w-full px-4 sm:px-6 lg:px-7 py-5 flex flex-col gap-4">
        <KpiBand r={resumen} esHoy={esHoy} onSinMarcar={() => { setVistaActual('lista'); setFiltroEstado('SIN MARCAR') }} />

        <div className="flex gap-4 items-start">
          <div className={`${CARD} flex-1 min-w-0 overflow-hidden`}>
            {/* Pestañas por estado + Lista / Mapa */}
            <div className="flex items-end gap-3 px-3 sm:px-4 border-b border-slate-200 dark:border-slate-800">
              <div role="tablist" aria-label="Filtrar por estado" className="flex-1 min-w-0 flex gap-5 overflow-x-auto scrollbar-hide">
                {tabsEstado.map(t => {
                  const on = filtroEstado === t.id
                  return (
                    <button key={t.id} role="tab" aria-selected={on} onClick={() => setFiltroEstado(t.id)}
                      className={`shrink-0 h-12 flex items-center gap-2 border-b-2 text-sm transition-colors ${on ? 'border-blue-600 text-slate-900 dark:text-white font-bold' : 'border-transparent text-slate-500 dark:text-slate-400 font-semibold hover:text-slate-800 dark:hover:text-slate-200'}`}>
                      {t.label}
                      <span className={`text-xs font-bold px-1.5 py-px rounded-full tabular-nums ${on ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}`}>{t.n}</span>
                    </button>
                  )
                })}
              </div>
              <div className="shrink-0 mb-1.5 flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl">
                {([['lista', 'Lista', AlignLeft], ['mapa', 'Mapa', MapIcon]] as const).map(([id, label, Icon]) => (
                  <button key={id} aria-pressed={vistaActual === id} aria-label={label} onClick={() => setVistaActual(id)}
                    className={`h-9 px-3 rounded-[10px] flex items-center gap-1.5 text-sm font-semibold transition-colors ${vistaActual === id ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'}`}>
                    <Icon size={15} /><span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Buscador y filtros */}
            <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div className="relative flex-1 min-w-[200px] sm:max-w-sm">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input type="search" value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar nombre o DNI…" aria-label="Buscar en la lista"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/50 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20" />
              </div>
              <FiltroSelect label="Área" value={filtroArea} onChange={setFiltroArea} options={areas.map(a => ({ v: a, l: a === 'TODAS' ? 'Todas' : a }))} />
              <FiltroSelect label="Empresa" value={filtroEmpresa} onChange={setFiltroEmpresa}
                options={EMPRESA_TABS.map(t => ({ v: t.id, l: `${t.id === 'TODAS' ? 'Todas' : t.label} (${empresaCounts[t.id] ?? 0})` }))} />
              <button onClick={() => setShowExportar(true)} aria-label="Exportar a Excel" className={`${BTN} sm:ml-auto order-2 sm:order-none`}><FileSpreadsheet size={16} className="text-emerald-600 dark:text-emerald-400" /><span className="hidden sm:inline">Exportar</span></button>
            </div>

            <div className="relative">
              {loading ? (
                <div className="flex items-center justify-center py-20"><CustomLoader text="Buscando..." /></div>
              ) : asistencias.length === 0 && filtroEstado !== 'SIN MARCAR' ? (
                <EstadoVacio icon={<Inbox size={26} />} titulo={esHoy ? 'Aún nadie marcó hoy' : 'Nadie marcó este día'}
                  texto="Si alguien trabajó y no pudo marcar, regístralo a mano."
                  accion={<button onClick={() => setShowManual(true)} className={BTN}><UserPlus size={16} className="text-blue-600" /> Asistencia manual</button>} />
              ) : filtradas.length === 0 && !(filtroEstado === 'SIN MARCAR' && baseConMotivo.length) ? (
                <EstadoVacio icon={<Search size={26} />} titulo={busqueda.trim() ? `Sin coincidencias para «${busqueda.trim()}»` : 'Nadie en este filtro'}
                  texto="Prueba con otro nombre o DNI, o quita los filtros."
                  accion={<button onClick={() => { setBusqueda(''); setFiltroArea('TODAS'); setFiltroEmpresa('TODAS'); setFiltroEstado('TODOS') }} className={BTN}>Quitar filtros</button>} />
              ) : vistaActual === 'lista' && filtroEstado === 'SIN MARCAR' ? (
                <ListaSinMarcar sin={baseSinMarcar} con={baseConMotivo} hoy={getLimaDateKey()} filtrando={!!busqueda.trim() || filtroArea !== 'TODAS' || filtroEmpresa !== 'TODAS'}
                  onPoner={setMotivoPara} onQuitar={quitarMotivo} />
              ) : vistaActual === 'lista' ? (
                <div role="table" aria-label="Registros del día">
                  <div role="row" className={`hidden ${filaGrid(modoEdicion)} px-4 py-2.5 bg-slate-50 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400`}>
                    {['Trabajador', 'Empresa', 'Origen', 'Estado', 'Entrada', 'Salida', 'Jornada'].map(h => <span key={h} role="columnheader">{h}</span>)}
                    <span role="columnheader" className="sr-only">Acciones</span>
                  </div>
                  {filtradas.map(a => (
                    <FotocheckRow key={a.id} data={a} esHoy={esHoy} modoEdicion={modoEdicion}
                      onActualizar={actualizarHora} onCambiarEstado={cambiarEstado}
                      onAbrirNota={n => setNotaModal(n)} onBorrarNota={borrarNota}
                      onBorrarRegistro={borrarRegistro} onActualizarNombre={actualizarNombre}
                      onDarDeBaja={darDeBajaTrabajador} />
                  ))}
                  <p className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                    {filtradas.length} {filtradas.length === 1 ? 'registro' : 'registros'}{filtroEstado === 'SIN MARCAR' ? ' · por nombre' : ' · ordenado por estado y hora'}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col lg:flex-row">
                  <div className="relative w-full lg:w-auto lg:flex-1 min-w-0 h-[420px] sm:h-[520px] lg:h-[640px]">
                    {process.env.NEXT_PUBLIC_MAPBOX_TOKEN ? (
                      <MapGL ref={mapRef}
                        mapboxAccessToken={process.env.NEXT_PUBLIC_MAPBOX_TOKEN}
                        initialViewState={{ longitude: centroMapa.longitude, latitude: centroMapa.latitude, zoom: 14.5, pitch: 45, bearing: -15 }}
                        mapStyle="mapbox://styles/mapbox/standard"
                        style={{ width: '100%', height: '100%' }}
                        onLoad={() => { const m = mapRef.current?.getMap(); if (m) aplicarEstiloMapa(m, isDark ? 'night' : tod); encuadrarMapa() }}
                      >
                        {gruposCampo.map(g => g.length > 1 ? (
                          <Marker key={g[0].id} latitude={g[0].lat} longitude={g[0].lng} anchor="center">
                            <button onClick={() => enfocarEnMapa(g[0])} aria-label={`${g.length} personas en el mismo lugar`}
                              className="w-10 h-10 rounded-full bg-slate-900 text-white border-[3px] border-white shadow-lg text-[13px] font-extrabold flex items-center justify-center">+{g.length}</button>
                          </Marker>
                        ) : (
                          <Marker key={g[0].id} latitude={g[0].lat} longitude={g[0].lng} anchor="bottom" style={{ zIndex: g[0].id === seleccionMapa ? 3 : 1 }}>
                            <PinPersona m={g[0]} sel={g[0].id === seleccionMapa} onClick={() => enfocarEnMapa(g[0])} />
                          </Marker>
                        ))}
                        {mapData.oficina.length > 0 && !tiposOcultos.includes('oficina') && (
                          <Marker latitude={OFICINA_LAT} longitude={OFICINA_LON} anchor="bottom">
                            <button onClick={enfocarOficina} aria-label={`Oficina: ${mapData.oficina.length} marcaron con huella`} className="flex flex-col items-center">
                              <span className="relative w-[52px] h-[52px] rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-500 border-[3px] border-white shadow-xl shadow-emerald-600/30 flex items-center justify-center text-white">
                                <Building2 size={22} />
                                <span className="absolute -top-2.5 -right-3 min-w-6 h-[22px] px-1.5 rounded-full bg-slate-900 text-white text-xs font-extrabold flex items-center justify-center border-2 border-white tabular-nums">{mapData.oficina.length}</span>
                              </span>
                              <span className="mt-1.5 px-2 py-0.5 rounded-lg bg-white/95 text-[11px] font-bold text-emerald-800 whitespace-nowrap shadow-sm">Oficina RUAG</span>
                            </button>
                          </Marker>
                        )}
                        {seleccionado && (
                          <Marker latitude={seleccionado.lat} longitude={seleccionado.lng} anchor="bottom" offset={[0, -62]} style={{ zIndex: 10 }}>
                            <TarjetaMapa m={seleccionado} esHoy={esHoy} onCerrar={() => setSeleccionMapa(null)}
                              onVerRegistro={() => { setVistaActual('lista'); setBusqueda(seleccionado.dni) }} />
                          </Marker>
                        )}
                        <NavigationControl position="top-right" visualizePitch />
                        <FullscreenControl position="top-right" />
                      </MapGL>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-slate-500 p-8 text-center bg-slate-100 dark:bg-slate-950">
                        <MapIcon size={36} className="mb-3 opacity-50" />
                        <p className="font-semibold text-sm">Falta NEXT_PUBLIC_MAPBOX_TOKEN</p>
                      </div>
                    )}

                    {/* Tipos: también funcionan como filtros */}
                    <div className="absolute left-3 top-3 right-14 flex flex-wrap gap-1.5 pointer-events-none">
                      {([['oficina', 'Oficina', mapData.oficina.length, '#10B981'],
                        ...(['obra', 'externo', 'nocturno', 'remoto'] as const).map(k => [k, ORIGEN_UI[k].label, mapData.campo.filter(m => origenDe(m.notas) === k).length, ORIGEN_UI[k].color] as const)] as const)
                        .filter(([, , n]) => n > 0)
                        .map(([k, label, n, color]) => {
                          const oculto = tiposOcultos.includes(k)
                          return (
                            <button key={k} aria-pressed={!oculto} onClick={() => setTiposOcultos(t => oculto ? t.filter(x => x !== k) : [...t, k])}
                              className={`pointer-events-auto h-8 px-2.5 rounded-full border text-[13px] font-semibold flex items-center gap-1.5 shadow-sm transition-opacity ${oculto ? 'opacity-50' : ''} bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100`}>
                              <span className="w-2.5 h-2.5 rounded-full" style={{ background: oculto ? '#CBD5E1' : color }} />{label}
                              <span className="font-bold text-slate-500 dark:text-slate-400 tabular-nums">{n}</span>
                            </button>
                          )
                        })}
                    </div>
                    <div className="absolute left-3 bottom-3 flex flex-wrap gap-1.5 pointer-events-none">
                      <span className="h-8 px-3 rounded-full bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 shadow-sm">
                        <MapPin size={13} /> {mapData.campo.length} en campo · {mapData.oficina.length} en oficina
                      </span>
                      {mapData.sinUbicacion.length > 0 && (
                        <span title="Marcas reales sin coordenadas (remoto sin GPS, manuales o sin conexión). No se ubican para no inventar posiciones."
                          className="pointer-events-auto h-8 px-3 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 shadow-sm">
                          <AlertCircle size={13} /> {mapData.sinUbicacion.length} sin ubicación
                        </span>
                      )}
                    </div>
                  </div>

                  <MapaLista oficina={mapData.oficina} campo={mapData.campo} sinUbicacion={mapData.sinUbicacion} seleccion={seleccionMapa}
                    busq={busqMapa} onBusq={setBusqMapa} verOficina={verOficinaMapa} onVerOficina={() => setVerOficinaMapa(v => !v)}
                    onElegir={enfocarEnMapa} onOficina={enfocarOficina} />
                </div>
              )}
            </div>
          </div>

          {vistaActual === 'lista' && (
            <aside className="hidden @min-[1250px]:flex w-[300px] shrink-0 flex-col gap-4">
              <ComoMarcaron r={resumen} />
              <CumpleCard hoy={cumpleHoy} proximos={cumpleProximos} verTodos={verTodosCumple} onVerTodos={() => setVerTodosCumple(v => !v)} />
            </aside>
          )}
        </div>
      </main>

      {/* Modals */}

      <AnimatePresence>
        {motivoPara && (
          <PonerMotivo key={motivoPara.dni} persona={motivoPara} hoy={getLimaDateKey()} onCerrar={() => setMotivoPara(null)}
            onGuardado={msg => { toast.success(msg); setMotivoPara(null); void fetchData(fechaActual, true) }} />
        )}
      </AnimatePresence>

      {/* Export */}
      <AnimatePresence>
        {showExportar && (
          <motion.div className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            style={{ background: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(14px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShowExportar(false)}>
            <motion.div className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl shadow-emerald-500/20"
              initial={{ scale: 0.9, y: 24, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} exit={{ scale: 0.9, y: 24, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              onClick={e => e.stopPropagation()}>
              {/* Hero header */}
              <div className="relative px-6 pt-6 pb-7" style={{ background: 'linear-gradient(135deg, #059669 0%, #10B981 50%, #06B6D4 100%)' }}>
                {/* Decorative blobs */}
                <motion.div className="pointer-events-none absolute -top-12 -right-10 w-40 h-40 rounded-full bg-white/15 blur-3xl"
                  animate={{ scale: [1, 1.2, 1], opacity: [0.4, 0.7, 0.4] }} transition={{ duration: 3.4, repeat: Infinity }} />
                <motion.div className="pointer-events-none absolute -bottom-10 -left-8 w-36 h-36 rounded-full bg-cyan-300/25 blur-3xl"
                  animate={{ scale: [1.1, 1, 1.1], opacity: [0.5, 0.8, 0.5] }} transition={{ duration: 4, repeat: Infinity }} />
                <button onClick={() => setShowExportar(false)}
                  className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-white/20 hover:bg-white/30 backdrop-blur flex items-center justify-center text-white transition">
                  <X size={16} />
                </button>
                <div className="relative flex items-center gap-3.5">
                  <motion.div className="w-14 h-14 rounded-2xl bg-white/95 flex items-center justify-center shadow-lg text-emerald-600"
                    animate={{ y: [0, -4, 0], rotate: [0, -5, 5, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}>
                    <FileSpreadsheet size={26} strokeWidth={2.4} />
                  </motion.div>
                  <div>
                    <p className="text-[10px] font-black text-white/70 uppercase tracking-[0.18em]">Reporte</p>
                    <h3 className="font-black text-xl text-white tracking-tight" style={{ fontFamily: 'Sora, sans-serif' }}>Exportar Excel</h3>
                    <p className="text-[11px] font-bold text-white/70 mt-0.5">Descarga asistencia en XLSX</p>
                  </div>
                </div>
              </div>

              {/* Body */}
              <div className="bg-white dark:bg-slate-900 p-5 space-y-4">
                {/* Tabs */}
                <div className="relative flex bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl">
                  {[{ v: 'dia', l: 'Día actual', icon: <CalendarDays size={12} /> }, { v: 'rango', l: 'Por rango', icon: <Activity size={12} /> }].map(t => (
                    <button key={t.v} onClick={() => setTipoExport(t.v as any)}
                      className={`relative flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-black rounded-xl transition-all ${tipoExport === t.v ? 'text-emerald-600' : 'text-slate-400 hover:text-slate-600'}`}>
                      {tipoExport === t.v && (
                        <motion.span layoutId="export-tab-pill" className="absolute inset-0 bg-white dark:bg-slate-700 rounded-xl shadow-sm"
                          transition={{ type: 'spring', stiffness: 400, damping: 30 }} />
                      )}
                      <span className="relative flex items-center gap-1.5">{t.icon}{t.l}</span>
                    </button>
                  ))}
                </div>

                {/* Content por tipo */}
                <AnimatePresence mode="wait">
                  {tipoExport === 'dia' ? (
                    <motion.div key="dia"
                      initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}
                      transition={{ duration: 0.2 }}
                      className="relative overflow-hidden rounded-2xl border border-emerald-100 dark:border-emerald-500/20 p-5"
                      style={{ background: 'linear-gradient(135deg, #ECFDF5, #F0FDFA)' }}>
                      <div className="flex items-baseline justify-center gap-2">
                        <motion.span
                          className="text-5xl font-black text-emerald-600 tabular-nums"
                          style={{ fontFamily: 'Sora, sans-serif' }}
                          initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 320, damping: 20 }}>
                          {filtradas.length}
                        </motion.span>
                        <span className="text-xs font-black text-emerald-700 uppercase tracking-widest">registros</span>
                      </div>
                      <p className="text-center text-[11px] font-bold text-slate-500 mt-1 capitalize">
                        {format(fechaActual, "EEEE d 'de' MMMM yyyy", { locale: es })}
                      </p>
                    </motion.div>
                  ) : (
                    <motion.div key="rango"
                      initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }}
                      transition={{ duration: 0.2 }}
                      className="grid grid-cols-2 gap-3">
                      {[{ label: 'Desde', value: exportDesde, onChange: setExportDesde }, { label: 'Hasta', value: exportHasta, onChange: setExportHasta }].map(f => (
                        <div key={f.label} className="relative">
                          <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1.5 flex items-center gap-1">
                            <CalendarDays size={9} /> {f.label}
                          </label>
                          <input type="date" value={f.value} onChange={e => f.onChange(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-slate-950/50 border-2 border-slate-200 dark:border-slate-800 px-3 py-2.5 rounded-xl outline-none focus:border-emerald-500 text-sm font-bold transition" />
                        </div>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Format chips */}
                <div className="flex flex-wrap items-center gap-1.5 px-1">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Incluye</span>
                  {['Nombres', 'DNI', 'Área', 'Ingreso/Salida', 'Duración', 'Mapa GPS'].map(c => (
                    <span key={c} className="px-2 py-0.5 rounded-full text-[9px] font-black bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">{c}</span>
                  ))}
                </div>

                {/* Action */}
                <motion.button
                  onClick={ejecutarExport} disabled={exportando}
                  whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}
                  className="relative w-full overflow-hidden text-white font-black py-3.5 rounded-2xl flex justify-center items-center gap-2 disabled:opacity-60 text-sm shadow-lg shadow-emerald-500/30"
                  style={{ background: 'linear-gradient(135deg, #059669, #10B981, #06B6D4)', fontFamily: 'Sora, sans-serif' }}>
                  {exportando
                    ? <><Loader2 className="animate-spin" size={18} /><span>GENERANDO XLSX...</span></>
                    : <><Download size={16} /><span className="tracking-wider">DESCARGAR EXCEL</span></>}
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showPreview && (
          <motion.div className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            style={{ background: 'rgba(15,23,42,0.66)', backdropFilter: 'blur(12px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShowPreview(false)}>
            <motion.div className="w-full max-w-6xl overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
              initial={{ scale: 0.94, y: 18 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.94, y: 18 }}
              transition={{ type: 'spring', stiffness: 360, damping: 30 }}
              onClick={e => e.stopPropagation()}>
              <div className="h-1.5 bg-gradient-to-r from-blue-600 via-sky-500 to-emerald-400" />
              <div className="max-h-[86vh] overflow-y-auto p-5 sm:p-6">
                <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-black uppercase tracking-[0.14em] text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
                      <CalendarDays size={12} /> Vista previa de rango
                    </div>
                    <h3 className="mt-2 text-2xl font-black text-slate-900 dark:text-white">Entradas, salidas y horas</h3>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Selecciona un intervalo, filtra por area y revisa las horas acumuladas antes de exportar.</p>
                  </div>
                  <button onClick={() => setShowPreview(false)} className="self-start rounded-xl border border-slate-200 p-2 text-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><X size={16} /></button>
                </div>

                <div className="grid gap-3 lg:grid-cols-[1fr_1fr_1.25fr_1.25fr_auto]">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Desde</span>
                    <input type="date" value={previewDesde} onChange={e => setPreviewDesde(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-black outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Hasta</span>
                    <input type="date" value={previewHasta} onChange={e => setPreviewHasta(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-black outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Area</span>
                    <select value={previewArea} onChange={e => setPreviewArea(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-black outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950">
                      {previewAreas.map(area => <option key={area} value={area}>{area === 'TODAS' ? 'Todas las areas' : area}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Buscar</span>
                    <div className="relative">
                      <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input value={previewBusqueda} onChange={e => setPreviewBusqueda(e.target.value)} placeholder="Nombre o DNI"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm font-bold outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950" />
                    </div>
                  </label>
                  <div className="flex items-end">
                    <button onClick={() => {
                      const range = weekRangeFor(fechaActual)
                      setPreviewDesde(range.from)
                      setPreviewHasta(range.to)
                    }} className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-[11px] font-black text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                      LUN-DOM
                    </button>
                  </div>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {[
                    { label: 'Registros', value: previewFiltradas.length, color: 'text-blue-600', sub: `${previewTrabajadores} trabajadores` },
                    { label: 'Con salida', value: previewConSalida, color: 'text-emerald-600', sub: 'turnos cerrados' },
                    { label: 'Horas total', value: formatMinutos(previewTotalMinutos), color: 'text-indigo-600', sub: 'del filtro' },
                    { label: 'Promedio', value: formatMinutos(previewConSalida ? Math.round(previewTotalMinutos / previewConSalida) : 0), color: 'text-sky-600', sub: 'por salida' },
                    { label: 'Rango', value: dateKeysBetween(previewDesde, previewHasta).length, color: 'text-slate-700 dark:text-slate-200', sub: 'dias' },
                  ].map(item => (
                    <div key={item.label} className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
                      <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400">{item.label}</p>
                      <p className={`mt-1 text-2xl font-black tabular-nums ${item.color}`}>{item.value}</p>
                      <p className="mt-0.5 text-[10px] font-bold text-slate-400">{item.sub}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <p className="text-[11px] font-black uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">Detalle del intervalo</p>
                    {previewLoading && <span className="inline-flex items-center gap-2 text-[11px] font-black text-blue-600"><Loader2 size={13} className="animate-spin" /> Cargando</span>}
                  </div>
                  <div className="max-h-[420px] overflow-auto">
                    {previewLoading ? (
                      <div className="flex justify-center py-16"><CustomLoader text="Cargando rango..." /></div>
                    ) : previewFiltradas.length === 0 ? (
                      <div className="flex flex-col items-center justify-center gap-2 py-16 text-slate-400">
                        <Search size={34} />
                        <p className="text-sm font-black">Sin registros para ese filtro</p>
                      </div>
                    ) : (
                      <table className="min-w-[920px] w-full text-left text-sm">
                        <thead className="sticky top-0 z-10 bg-slate-100 text-[10px] font-black uppercase tracking-[0.14em] text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                          <tr>
                            <th className="px-4 py-3">Fecha</th>
                            <th className="px-4 py-3">Trabajador</th>
                            <th className="px-4 py-3">Area</th>
                            <th className="px-4 py-3 text-center">Entrada</th>
                            <th className="px-4 py-3 text-center">Salida</th>
                            <th className="px-4 py-3 text-center">Horas</th>
                            <th className="px-4 py-3 text-center">Estado</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {previewFiltradas.map((item) => {
                            const horas = calcHoras(item.hora_ingreso, item.hora_salida)
                            return (
                              <tr key={item.id} className="bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/60">
                                <td className="px-4 py-3 font-black text-slate-600 dark:text-slate-300">
                                  <span className="capitalize">{format(new Date(`${item.fecha}T12:00:00`), 'EEE d MMM', { locale: es })}</span>
                                  <p className="font-mono text-[10px] font-bold text-slate-400">{item.fecha}</p>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-[11px] font-black text-slate-500 dark:bg-slate-800">
                                      {item.foto_url ? <img src={item.foto_url} alt="" className="h-full w-full object-cover" /> : getInitials(item.nombres_completos)}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="max-w-[260px] truncate font-black text-slate-900 dark:text-white">{item.nombres_completos}</p>
                                      <p className="font-mono text-[10px] font-bold text-slate-400">{item.dni}</p>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-xs font-bold text-slate-500 dark:text-slate-400">{item.area || 'SIN AREA'}</td>
                                <td className="px-4 py-3 text-center font-black tabular-nums text-emerald-600">{formatRecordTime(item, item.hora_ingreso)}</td>
                                <td className="px-4 py-3 text-center font-black tabular-nums text-slate-700 dark:text-slate-200">{formatRecordTime(item, item.hora_salida)}</td>
                                <td className="px-4 py-3 text-center font-black tabular-nums text-blue-600">{horas}</td>
                                <td className="px-4 py-3 text-center">
                                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${item.estado_ingreso === 'PUNTUAL' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : item.estado_ingreso === 'INASISTENCIA' ? 'bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300' : item.estado_ingreso === 'DESCANSO MEDICO' ? 'bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-500/10 dark:text-fuchsia-300' : 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'}`}>
                                    {item.estado_ingreso}
                                  </span>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showMetricas && (
          <motion.div className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            style={{ background: 'rgba(15,23,42,0.68)', backdropFilter: 'blur(12px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShowMetricas(false)}>
            <motion.div className="bg-white dark:bg-slate-900 w-full max-w-5xl rounded-[28px] shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
              initial={{ scale: 0.94, y: 18 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.94, y: 18 }}
              transition={{ type: 'spring', stiffness: 360, damping: 30 }}
              onClick={e => e.stopPropagation()}>
              <div className="bg-gradient-to-r from-indigo-600 via-sky-500 to-emerald-500 h-1.5" />
              <div className="p-6 sm:p-7 max-h-[85vh] overflow-y-auto">
                <div className="flex items-start justify-between gap-4 mb-6">
                  <div>
                    <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 dark:bg-indigo-500/10 px-3 py-1 text-[11px] font-black tracking-[0.14em] text-indigo-700 dark:text-indigo-300 uppercase">
                      <TrendingUp size={12} /> Analítica Operativa
                    </div>
                    <h3 className="mt-3 text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">Métricas de Asistencia</h3>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Vista del día seleccionado y tendencia reciente: {metricasData?.rangeLabel}</p>
                  </div>
                  <button onClick={() => setShowMetricas(false)} className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={18} /></button>
                </div>

                {metricasData && (
                  <>
                    <div className="grid grid-cols-2 xl:grid-cols-6 gap-4 mb-6">
                      {[
                        { label: 'Total Día', value: metricasData.resumenDia.total, color: 'from-slate-700 to-slate-900' },
                        { label: 'Puntuales', value: metricasData.resumenDia.puntuales, color: 'from-emerald-500 to-teal-500' },
                        { label: 'Tardanzas', value: metricasData.resumenDia.tardanzas, color: 'from-rose-500 to-red-500' },
                        { label: 'Inasistencias', value: metricasData.resumenDia.inasistencias, color: 'from-orange-500 to-amber-500' },
                        { label: 'Con Salida', value: metricasData.resumenDia.conSalida, color: 'from-blue-500 to-indigo-500' },
                        { label: 'Reingresos', value: metricasData.resumenDia.reingresos, color: 'from-violet-500 to-fuchsia-500' },
                      ].map((item, index) => (
                        <motion.div
                          key={item.label}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: index * 0.04 }}
                          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 shadow-sm"
                        >
                          <div className={`h-1.5 rounded-full bg-gradient-to-r ${item.color} mb-4`} />
                          <p className="text-[10px] font-black tracking-[0.14em] uppercase text-slate-400">{item.label}</p>
                          <p className="mt-2 text-3xl font-black tracking-tight text-slate-900 dark:text-white tabular-nums">{item.value}</p>
                        </motion.div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-[1.35fr_0.95fr] gap-5">
                      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-5">
                        <div className="flex items-center justify-between gap-3 mb-4">
                          <div>
                            <p className="text-[10px] font-black tracking-[0.14em] uppercase text-slate-400">Tendencia 14 días</p>
                            <h4 className="text-lg font-black text-slate-900 dark:text-white">Puntualidad vs tardanza vs inasistencia</h4>
                          </div>
                          <div className="text-right text-[11px] text-slate-400">
                            <div>Mejor: <span className="font-black text-emerald-600">{metricasData.bestDay?.fecha ?? '-'}</span></div>
                            <div>Crítico: <span className="font-black text-orange-600">{metricasData.worstDay?.fecha ?? '-'}</span></div>
                          </div>
                        </div>
                        <div className="space-y-3">
                          {metricasData.trend.map((item: any, index: number) => {
                            const max = Math.max(item.total, 1)
                            return (
                              <motion.div key={item.fecha} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.02 }}>
                                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 mb-1">
                                  <span>{item.fecha}</span>
                                  <span>{item.total} registros</span>
                                </div>
                                <div className="flex h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                  <div className="bg-emerald-500" style={{ width: `${(item.puntuales / max) * 100}%` }} />
                                  <div className="bg-red-500" style={{ width: `${(item.tardanzas / max) * 100}%` }} />
                                  <div className="bg-orange-500" style={{ width: `${(item.inasistencias / max) * 100}%` }} />
                                </div>
                              </motion.div>
                            )
                          })}
                        </div>
                      </div>

                      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-5">
                        <p className="text-[10px] font-black tracking-[0.14em] uppercase text-slate-400">Áreas del día</p>
                        <h4 className="text-lg font-black text-slate-900 dark:text-white mb-4">Distribución operativa</h4>
                        <div className="space-y-3">
                          {metricasData.areaBreakdown.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-6 text-center text-sm text-slate-400">Sin datos para el día seleccionado</div>
                          ) : metricasData.areaBreakdown.map((item: any, index: number) => {
                            const ratio = metricasData.resumenDia.total > 0 ? (item.total / metricasData.resumenDia.total) * 100 : 0
                            return (
                              <motion.div key={item.area} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.03 }}>
                                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 mb-1">
                                  <span className="truncate pr-3">{item.area}</span>
                                  <span className="tabular-nums">{item.total}</span>
                                </div>
                                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-400" style={{ width: `${ratio}%` }} />
                                </div>
                                <div className="mt-1 flex gap-3 text-[10px] font-bold text-slate-400">
                                  <span className="text-emerald-600">P {item.puntuales}</span>
                                  <span className="text-red-500">T {item.tardanzas}</span>
                                  <span className="text-orange-500">I {item.inasistencias}</span>
                                </div>
                              </motion.div>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Manual */}
      <AnimatePresence>
        {showManual && <ModalAsistenciaManual onClose={() => setShowManual(false)} onSuccess={() => { setShowManual(false); void fetchData(fechaActual) }} />}
      </AnimatePresence>

      <AnimatePresence>
        {showFeriado && (
          <motion.div className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            style={{ background: 'rgba(15,23,42,0.58)', backdropFilter: 'blur(10px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShowFeriado(false)}>
            <motion.div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
              initial={{ scale: 0.94, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.94, y: 12 }}
              onClick={e => e.stopPropagation()}>
              <div className="mb-5 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-600">Calendario laboral</p>
                  <h3 className="mt-1 text-lg font-black text-slate-900 dark:text-white">Modo feriado</h3>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">La fecha elegida no generara inasistencias automaticas.</p>
                </div>
                <button onClick={() => setShowFeriado(false)} className="rounded-xl border border-slate-200 p-2 text-slate-400 dark:border-slate-700"><X size={16} /></button>
              </div>
              <div className="space-y-4">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Fecha</span>
                  <input type="date" value={feriadoFecha} onChange={e => setFeriadoFecha(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-black outline-none dark:border-slate-700 dark:bg-slate-950" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Motivo</span>
                  <input value={feriadoMotivo} onChange={e => setFeriadoMotivo(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold outline-none dark:border-slate-700 dark:bg-slate-950"
                    placeholder="Feriado" />
                </label>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button onClick={() => setShowFeriado(false)} className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-black dark:border-slate-700">CANCELAR</button>
                <button onClick={guardarFeriado} disabled={feriadoSaving} className="rounded-xl bg-amber-600 px-4 py-3 text-xs font-black text-white disabled:opacity-50">
                  {feriadoSaving ? 'GUARDANDO...' : 'ACTIVAR'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showDescansoMedico && (
          <motion.div className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            style={{ background: 'rgba(15,23,42,0.58)', backdropFilter: 'blur(10px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setShowDescansoMedico(false)}>
            <motion.div className="w-full max-w-md rounded-2xl border border-rose-100 bg-white p-5 shadow-2xl dark:border-rose-500/20 dark:bg-slate-900"
              initial={{ scale: 0.94, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.94, y: 12 }}
              onClick={e => e.stopPropagation()}>
              <div className="mb-5 flex items-start justify-between gap-3">
                <div className="flex gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300">
                    <Stethoscope size={20} />
                  </div>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.18em] text-rose-600">Justificacion laboral</p>
                    <h3 className="mt-1 text-lg font-black text-slate-900 dark:text-white">Descanso medico</h3>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Registra el rango para que no se marque como inasistencia.</p>
                  </div>
                </div>
                <button onClick={() => setShowDescansoMedico(false)} className="rounded-xl border border-slate-200 p-2 text-slate-400 dark:border-slate-700"><X size={16} /></button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">DNI</span>
                  <input inputMode="numeric" value={descansoDni} onChange={e => setDescansoDni(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-black outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-950"
                    placeholder="12345678" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Desde</span>
                  <input type="date" value={descansoDesde} onChange={e => setDescansoDesde(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-black outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-950" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Hasta</span>
                  <input type="date" value={descansoHasta} onChange={e => setDescansoHasta(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-black outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-950" />
                </label>
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Motivo / nota</span>
                  <textarea value={descansoMotivo} onChange={e => setDescansoMotivo(e.target.value)}
                    className="min-h-[88px] w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-950"
                    placeholder="Diagnostico, descanso, observacion..." />
                </label>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button onClick={() => setShowDescansoMedico(false)} className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-black dark:border-slate-700">CANCELAR</button>
                <button onClick={guardarDescansoMedico} disabled={descansoSaving} className="rounded-xl bg-rose-600 px-4 py-3 text-xs font-black text-white disabled:opacity-50">
                  {descansoSaving ? 'GUARDANDO...' : 'REGISTRAR'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Nota */}
      <AnimatePresence>
        {notaModal && (
          <motion.div className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            style={{ background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(10px)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setNotaModal(null)}>
            <motion.div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
              initial={{ scale: 0.92, y: 16 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.92, y: 16 }}
              transition={{ type: 'spring', stiffness: 500, damping: 32 }}
              onClick={e => e.stopPropagation()}>
              {(() => {
                const grads: Record<TipoMarcacion, string> = { ingreso_obra: 'from-blue-500 to-cyan-400', salida_obra: 'from-red-500 to-rose-400', externo: 'from-purple-500 to-fuchsia-400', nocturno: 'from-amber-500 to-orange-400', remoto: 'from-teal-600 to-indigo-500', nota: 'from-slate-400 to-slate-500', ninguna: 'from-slate-300 to-slate-400' }
                const icons: Record<TipoMarcacion, React.ReactNode> = { ingreso_obra: <HardHat size={20} className="text-blue-500" />, salida_obra: <MapPin size={20} className="text-red-500" />, externo: <Store size={20} className="text-purple-500" />, nocturno: <Moon size={20} className="text-amber-500" />, remoto: <Laptop size={20} className="text-sky-500" />, nota: <MessageSquareText size={20} className="text-slate-500" />, ninguna: <MessageSquareText size={20} className="text-slate-400" /> }
                const lbls: Record<TipoMarcacion, string> = { ingreso_obra: 'Ingreso en Obra', salida_obra: 'Salida de Obra', externo: 'Marcación Externa', nocturno: 'Turno Nocturno', remoto: 'Trabajo Remoto', nota: 'Nota', ninguna: 'Sin tipo' }
                const tipo = notaModal.tipoObra as TipoMarcacion
                return (
                  <>
                    <div className={`h-1.5 w-full bg-gradient-to-r ${grads[tipo] ?? grads.nota}`} />
                    <div className="p-5">
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2">{icons[tipo]}<h3 className="font-black text-base text-slate-900 dark:text-white">{lbls[tipo]}</h3></div>
                        <button onClick={() => setNotaModal(null)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={15} /></button>
                      </div>
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-300">{notaModal.nombre}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5 mb-4 pb-4 border-b border-slate-100 dark:border-slate-800">{notaModal.hora}</p>
                      {notaModal.estadoIngreso && <span className={`inline-flex mb-3 px-2.5 py-1 rounded-lg text-xs font-black ${notaModal.estadoIngreso === 'PUNTUAL' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>{notaModal.estadoIngreso}</span>}
                      <div className="bg-slate-50 dark:bg-slate-950/50 p-4 rounded-xl border border-slate-100 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">{notaModal.nota}</div>
                      <button onClick={() => setNotaModal(null)} className="w-full mt-4 bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-black py-2.5 rounded-xl active:scale-95 transition-all text-sm">Cerrar</button>
                    </div>
                  </>
                )
              })()}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <style dangerouslySetInnerHTML={{ __html: `
        .mq-wrap{overflow:hidden;white-space:nowrap;mask-image:linear-gradient(to right,black 80%,transparent 100%)}
        .mq-inner{display:inline-block;animation:mqx 8s linear infinite}
        .mq-inner:hover{animation-play-state:paused}
        @keyframes mqx{0%,15%{transform:translateX(0)}100%{transform:translateX(calc(-100% + 160px))}}
      `}} />
    </div>
  )
}

// ─── ModalAsistenciaManual ───────────────────────────────────────────────────
// RRHH registra la asistencia de quien no pudo marcar (sin celular, olvido, falla del equipo).
// Si ese día tiene un ingreso sin salida, completa ese registro en vez de crear otro.

type PerfilTrabajador = { dni: string; nombres_completos: string; area: string; foto_url: string; pais?: string | null }
type RegistroDia = { id: string; hora_ingreso: string; hora_salida: string | null; estado_ingreso: string; notas: string | null }

const TIPOS_MANUAL: { key: TipoManual; label: string; hint: string; Icon: typeof HardHat }[] = [
  { key: 'oficina', label: 'Oficina', hint: 'Puntual 9:05', Icon: Building2 },
  { key: 'obra',    label: 'Obra',    hint: 'Puntual 7:35', Icon: HardHat },
  { key: 'externo', label: 'Externo', hint: 'Puntual 9:05', Icon: MapPin },
  { key: 'nocturno', label: 'Nocturno', hint: 'Sin límite', Icon: Moon },
]

/** Origen legible de un registro: «Obra · Chilca (manual)», «Huella · Oficina»… */
function origenRegistro(notas: string | null) {
  const t = (notas ?? '').split('\n')[0]
  if (!t || t.startsWith('Escaner Oficina')) return 'Huella · Oficina'
  const limpio = t.replace(/\s*\[(GPS|Manual RRHH|OFFLINE|OFICINA)[^\]]*\]/g, '').trim()
  const base = limpio.startsWith('Ingreso en:') ? `Obra · ${limpio.slice(11).trim()}`
    : limpio.startsWith('Marcación Externa:') ? `Externo · ${limpio.slice(18).trim()}`
    : limpio || 'Oficina'
  return base + (esManual(notas) ? ' (manual)' : '')
}

function fechaCorta(dateKey: string) {
  const [y, m, d] = dateKey.split('-').map(Number)
  return format(new Date(y, m - 1, d), 'EEE d MMM', { locale: es }).replace('.', '')
}

function ModalAsistenciaManual({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [trabajadores, setTrabajadores] = useState<PerfilTrabajador[]>([])
  const [loadingP, setLoadingP]         = useState(true)
  const [busq, setBusq]                 = useState('')
  const [perfil, setPerfil]             = useState<PerfilTrabajador | null>(null)
  const [fechaSel, setFechaSel]         = useState<'hoy' | 'ayer' | 'otra'>('hoy')
  const [fechaOtra, setFechaOtra]       = useState('')
  const [registros, setRegistros]       = useState<RegistroDia[] | null>(null)
  const [modoSel, setModo]              = useState<'salida' | 'ingreso'>('ingreso')
  const [tipo, setTipo]                 = useState<TipoManual>('obra')
  const [lugar, setLugar]               = useState('')
  const [ingreso, setIngreso]           = useState('')
  const [salida, setSalida]             = useState('')
  const [motivo, setMotivo]             = useState<string | null>(null)
  const [motivoOtro, setMotivoOtro]     = useState('')
  const [intento, setIntento]           = useState(false)
  const [saving, setSaving]             = useState(false)

  useEffect(() => {
    supabase.from('fotocheck_perfiles').select('dni, nombres_completos, area, foto_url, pais').order('nombres_completos')
      .then(({ data }) => {
        if (data) setTrabajadores(data.filter((t: any) => !isInactiveArea(t.area) && !String(t.dni).startsWith('EXCEL-')).map((t: any) => ({ ...t, area: getVisibleArea(t.area) })))
        setLoadingP(false)
      })
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])

  const pais = perfil?.pais ?? DEFAULT_COUNTRY
  const tz = timezoneOf(pais)
  const hoy = localDateKey(pais)
  const ayer = format(subDays(new Date(`${hoy}T12:00:00`), 1), 'yyyy-MM-dd')
  const fecha = fechaSel === 'hoy' ? hoy : fechaSel === 'ayer' ? ayer : fechaOtra

  // Lo que ya tiene ese día
  useEffect(() => {
    if (!perfil || !fecha) { setRegistros(null); return }
    let vivo = true
    setRegistros(null)
    supabase.from('registro_asistencias').select('id, hora_ingreso, hora_salida, estado_ingreso, notas')
      .eq('dni', perfil.dni).eq('fecha', fecha).order('hora_ingreso')
      .then(({ data }) => {
        if (!vivo) return
        const rows = (data ?? []) as RegistroDia[]
        setRegistros(rows)
        setModo(rows.some(r => !r.hora_salida && (r.estado_ingreso === 'PUNTUAL' || r.estado_ingreso === 'TARDANZA')) ? 'salida' : 'ingreso')
      })
    return () => { vivo = false }
  }, [perfil?.dni, fecha])

  const marcas = (registros ?? []).filter(r => r.estado_ingreso === 'PUNTUAL' || r.estado_ingreso === 'TARDANZA')
  const abierto = [...marcas].reverse().find(r => !r.hora_salida) ?? null
  const otros = (registros ?? []).filter(r => !marcas.includes(r))
  const esReingreso = marcas.length > 0
  const modo = abierto ? modoSel : 'ingreso'
  const hhmm = (iso: string) => formatHourInCountry(iso, pais)

  // Validación
  const ahora = Date.now() + 5 * 60_000
  const motivoFinal = motivo === 'Otro' ? motivoOtro.trim() : (motivo ?? '')
  const ingresoIso = modo === 'ingreso' && ingreso && fecha ? isoLocal(fecha, ingreso, tz) : null
  const salidaIso = (() => {
    if (!salida || !fecha) return null
    if (modo === 'salida' && abierto) {
      const iso = isoLocal(fecha, salida, tz)
      return Date.parse(iso) <= Date.parse(abierto.hora_ingreso) ? isoLocal(fecha, salida, tz, 1) : iso
    }
    return ingreso ? isoLocal(fecha, salida, tz, saleAlDiaSiguiente(ingreso, salida) ? 1 : 0) : null
  })()
  const jornada = modo === 'salida' && abierto && salidaIso
    ? Math.round((Date.parse(salidaIso) - Date.parse(abierto.hora_ingreso)) / 60000)
    : ingreso && salida ? jornadaMin(ingreso, salida) : null
  const errFecha = !fecha ? 'Elige la fecha.' : fecha > hoy ? 'No se puede registrar una fecha futura.' : null
  const errIngreso = modo === 'ingreso' && (!ingreso ? 'Pon la hora de ingreso.' : ingresoIso && Date.parse(ingresoIso) > ahora ? 'Esa hora todavía no llega.' : null)
  const errSalida = modo === 'salida' && !salida ? 'Pon la hora de salida.'
    : salidaIso && Date.parse(salidaIso) > ahora ? 'Esa hora de salida todavía no llega.'
    : jornada !== null && jornada > 20 * 60 ? 'La jornada pasa de 20 horas: revisa las horas.' : null
  const errMotivo = !motivoFinal ? (motivo === 'Otro' ? 'Escribe el motivo para poder guardar.' : 'Elige el motivo.') : null
  const errores = [!perfil && 'Elige al trabajador.', errFecha, errIngreso, errSalida, errMotivo].filter(Boolean) as string[]
  const estado = modo === 'ingreso' && ingreso ? estadoManual(tipo, ingreso, esReingreso) : null

  const save = async () => {
    setIntento(true)
    if (errores.length || !perfil || registros === null) return
    setSaving(true)
    try {
      if (modo === 'salida' && abierto) {
        const { error } = await supabase.from('registro_asistencias')
          .update({ hora_salida: salidaIso, notas: notaSalidaManual(abierto.notas, motivoFinal) }).eq('id', abierto.id)
        if (error) throw error
        toast.success(`Salida registrada · ${perfil.nombres_completos}`)
      } else {
        const { error } = await supabase.from('registro_asistencias').insert({
          dni: perfil.dni, nombres_completos: perfil.nombres_completos, area: perfil.area, foto_url: perfil.foto_url ?? '',
          fecha, hora_ingreso: ingresoIso, hora_salida: salidaIso, estado_ingreso: estado,
          notas: notaManual(tipo, lugar, motivoFinal), pais,
        })
        if (error) throw error
        toast.success(`${estado}${esReingreso ? ' · Reingreso' : ''} · ${perfil.nombres_completos}`)
      }
      onSuccess()
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo guardar')
      setSaving(false)
    }
  }

  const filtrados = busq.trim()
    ? trabajadores.filter(t => t.nombres_completos.toLowerCase().includes(busq.toLowerCase()) || t.dni.includes(busq.trim())).slice(0, 6)
    : []
  const lbl = 'flex items-center justify-between text-[11px] font-extrabold tracking-[0.1em] text-slate-500 dark:text-slate-400 uppercase mb-2'
  const opt = (on: boolean) => `min-h-[44px] rounded-2xl border px-3 py-2 text-left transition-colors ${on ? 'border-2 border-blue-600 bg-blue-50 dark:bg-blue-500/10 px-[11px] py-[7px]' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800'}`
  const campo = 'w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/50 px-3 text-sm font-semibold outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20'
  const campoErr = 'border-red-500 bg-red-50 dark:bg-red-500/10'
  const pill = 'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-wide'
  const err = (t: string | null | false) => intento && t ? <p className="mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">{t}</p> : null

  return (
    <motion.div className="fixed inset-0 z-[100] flex items-start sm:items-center justify-center p-0 sm:p-4"
      style={{ background: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(8px)' }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <motion.div role="dialog" aria-modal="true" aria-labelledby="manual-titulo"
        className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-full sm:max-w-[520px] h-[100dvh] sm:h-auto sm:max-h-[calc(100dvh-32px)] sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden"
        initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        onClick={e => e.stopPropagation()}>

        <div className="flex items-center gap-3 px-4 sm:px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 flex items-center justify-center shrink-0"><UserPlus size={20} /></div>
          <div className="flex-1 min-w-0">
            <h3 id="manual-titulo" className="text-lg font-extrabold tracking-tight">Asistencia manual</h3>
            <p className="text-[13px] text-slate-500 dark:text-slate-400">Para quien no pudo marcar ese día</p>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="w-11 h-11 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-500 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 flex flex-col gap-5">
          {/* Trabajador */}
          <div>
            <p className={lbl}>Trabajador {loadingP && <span className="normal-case tracking-normal font-semibold">cargando…</span>}</p>
            {!perfil ? (
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input autoFocus type="text" value={busq} onChange={e => setBusq(e.target.value)} placeholder="Buscar por nombre o DNI…"
                  aria-label="Buscar trabajador" className={`${campo} pl-9 ${intento ? campoErr : ''}`} />
                {filtrados.length > 0 && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl z-10 max-h-64 overflow-y-auto">
                    {filtrados.map(t => (
                      <button key={t.dni} onClick={() => { setPerfil(t); setBusq('') }}
                        className="w-full flex items-center gap-3 px-3 py-2 min-h-[48px] hover:bg-slate-50 dark:hover:bg-slate-800 text-left">
                        <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                          {t.foto_url ? <img src={t.foto_url} alt="" className="w-full h-full object-cover" /> : <span className="text-[11px] font-extrabold text-slate-500">{getInitials(t.nombres_completos)}</span>}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate uppercase">{t.nombres_completos}</p>
                          <p className="text-xs text-slate-500 truncate">{t.dni} · {t.area}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                {busq.trim() && !loadingP && filtrados.length === 0 && <p className="mt-1.5 text-xs text-slate-500">Sin resultados</p>}
                {err('Elige al trabajador.')}
              </div>
            ) : (
              <div className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/40 dark:bg-blue-500/5 p-3 flex flex-col gap-2.5">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                    {perfil.foto_url ? <img src={perfil.foto_url} alt="" className="w-full h-full object-cover" /> : <span className="text-sm font-extrabold text-slate-500">{getInitials(perfil.nombres_completos)}</span>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-extrabold leading-snug uppercase line-clamp-2 break-words">{perfil.nombres_completos}</p>
                    <p className="text-xs text-slate-500 truncate">DNI {perfil.dni}{pais !== DEFAULT_COUNTRY ? ` · ${countryOf(pais).name}` : ''} · {perfil.area}</p>
                  </div>
                  <button onClick={() => { setPerfil(null); setRegistros(null) }} className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold shrink-0">Cambiar</button>
                </div>
                {registros === null ? (
                  <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 size={12} className="animate-spin" /> Revisando sus marcas…</p>
                ) : abierto ? (
                  <p className="flex gap-2 items-start rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-900 dark:text-amber-200 px-3 py-2 text-[13px]">
                    <Clock size={15} className="mt-0.5 shrink-0" /><span><b>Ingreso abierto: {hhmm(abierto.hora_ingreso)}</b> · {origenRegistro(abierto.notas)}. Falta su salida.</span>
                  </p>
                ) : marcas.length ? (
                  <p className="flex gap-2 items-start rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-900 dark:text-indigo-200 px-3 py-2 text-[13px]">
                    <Info size={15} className="mt-0.5 shrink-0" /><span>Ese día ya tiene <b>ingreso {hhmm(marcas[marcas.length - 1].hora_ingreso)}{marcas[marcas.length - 1].hora_salida ? ` y salida ${hhmm(marcas[marcas.length - 1].hora_salida!)}` : ''}</b>. Esto se guardará como <b>reingreso</b>.</span>
                  </p>
                ) : (
                  <p className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400"><span className="w-2 h-2 rounded-full bg-slate-400" />{otros.length ? `Ese día figura con ${otros[0].estado_ingreso.toLowerCase()}` : 'Ese día no tiene marcas'}</p>
                )}
              </div>
            )}
          </div>

          {/* Fecha */}
          <div>
            <p className={lbl}>Fecha</p>
            <div className="grid grid-cols-3 gap-2">
              {([['hoy', 'Hoy', hoy], ['ayer', 'Ayer', ayer]] as const).map(([k, t, d]) => (
                <button key={k} aria-pressed={fechaSel === k} onClick={() => setFechaSel(k)} className={opt(fechaSel === k)}>
                  <span className="block text-sm font-bold">{t}</span><span className="block text-xs text-slate-500">{fechaCorta(d)}</span>
                </button>
              ))}
              <label className={`${opt(fechaSel === 'otra')} cursor-pointer relative`}>
                <span className="flex items-center gap-1.5 text-sm font-bold"><CalendarDays size={15} className="shrink-0" /> Otra</span>
                <span className="block text-xs text-slate-500">{fechaSel === 'otra' && fechaOtra ? fechaCorta(fechaOtra) : 'Elegir'}</span>
                <input type="date" max={hoy} value={fechaOtra} aria-label="Otra fecha"
                  onChange={e => { setFechaOtra(e.target.value); setFechaSel('otra') }}
                  onClick={e => { try { (e.target as HTMLInputElement).showPicker() } catch {} ; setFechaSel('otra') }}
                  className="absolute inset-0 opacity-0 cursor-pointer" />
              </label>
            </div>
            {err(errFecha)}
          </div>

          {/* Modo: si tiene ingreso abierto se ofrece completar la salida */}
          {abierto && (
            <div className="grid grid-cols-2 gap-2">
              {([['salida', 'Registrar salida'], ['ingreso', 'Nuevo ingreso']] as const).map(([k, t]) => (
                <button key={k} aria-pressed={modo === k} onClick={() => setModo(k)} className={`${opt(modo === k)} text-center text-sm font-bold`}>{t}</button>
              ))}
            </div>
          )}

          {modo === 'ingreso' ? (<>
            <div>
              <p className={lbl}>Tipo</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {TIPOS_MANUAL.map(({ key, label, hint, Icon }) => (
                  <button key={key} aria-pressed={tipo === key} onClick={() => setTipo(key)} className={opt(tipo === key)}>
                    <span className="flex items-center gap-1.5 text-sm font-bold"><Icon size={15} className={`shrink-0 max-[359px]:hidden ${tipo === key ? 'text-blue-600' : 'text-slate-500'}`} />{label}</span>
                    <span className="block text-xs text-slate-500">{hint}</span>
                  </button>
                ))}
              </div>
            </div>
            {tipo !== 'oficina' && (
              <div>
                <p className={lbl}>{tipo === 'obra' ? 'Lugar' : 'Lugar o detalle'} <span className="normal-case tracking-normal font-semibold">Opcional</span></p>
                <input value={lugar} onChange={e => setLugar(e.target.value)} maxLength={120} placeholder={tipo === 'obra' ? 'Ej. Obra Chilca' : tipo === 'nocturno' ? 'Ej. Guardia en Obra Chilca' : 'Ej. Reunión con cliente'} className={campo} />
              </div>
            )}
            <div>
              <p className={lbl}>Horario <span className="normal-case tracking-normal font-semibold">Hora de {countryOf(pais).name}</span></p>
              <div className="grid grid-cols-[1fr_20px_1fr] items-end gap-2">
                <label className="block"><span className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">Ingreso</span>
                  <input type="time" value={ingreso} onChange={e => setIngreso(e.target.value)} className={`${campo} ${intento && errIngreso ? campoErr : ''}`} /></label>
                <span className="h-11 flex items-center justify-center text-slate-400"><ChevronRight size={16} /></span>
                <label className="block"><span className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">Salida <span className="font-normal text-slate-500">(opcional)</span></span>
                  <input type="time" value={salida} onChange={e => setSalida(e.target.value)} className={`${campo} ${intento && errSalida ? campoErr : ''}`} /></label>
              </div>
              <div className="flex flex-wrap gap-2 mt-2.5">
                {estado && <span className={`${pill} ${estado === 'PUNTUAL' && !esReingreso ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : esReingreso ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300' : 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300'}`}>{esReingreso ? 'REINGRESO · PUNTUAL' : estado}</span>}
                {ingreso && salida && saleAlDiaSiguiente(ingreso, salida) && <span className={`${pill} bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300`}>SALE AL DÍA SIGUIENTE</span>}
                {jornada !== null && <span className={`${pill} bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300`}><Clock size={11} /> Jornada {jornadaTexto(jornada)}</span>}
              </div>
              {err(errIngreso)}{!errIngreso && err(errSalida)}
            </div>
          </>) : (
            <div>
              <p className={lbl}>Hora de salida <span className="normal-case tracking-normal font-semibold">Hora de {countryOf(pais).name}</span></p>
              <input type="time" value={salida} onChange={e => setSalida(e.target.value)} aria-label="Hora de salida" className={`${campo} max-w-[200px] ${intento && errSalida ? campoErr : ''}`} />
              {jornada !== null && jornada > 0 && <div className="mt-2.5"><span className={`${pill} bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300`}><Clock size={11} /> Jornada {jornadaTexto(jornada)}</span></div>}
              {err(errSalida)}
            </div>
          )}

          {/* Motivo */}
          <div>
            <p className={lbl}>Motivo <span className="normal-case tracking-normal font-semibold">Obligatorio</span></p>
            <div className="flex flex-wrap gap-2">
              {[...MOTIVOS_MANUAL, 'Otro'].map(m => (
                <button key={m} aria-pressed={motivo === m} onClick={() => setMotivo(m)}
                  className={`h-9 px-3.5 rounded-full border text-[13px] font-semibold transition-colors ${motivo === m ? 'bg-slate-900 border-slate-900 text-white dark:bg-white dark:border-white dark:text-slate-900' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>{m}</button>
              ))}
            </div>
            {motivo === 'Otro' && <input autoFocus value={motivoOtro} onChange={e => setMotivoOtro(e.target.value)} maxLength={120} placeholder="Escribe el motivo…" aria-label="Motivo" className={`${campo} mt-2 bg-white dark:bg-slate-900 ${intento && !motivoOtro.trim() ? campoErr : ''}`} />}
            {err(errMotivo)}
          </div>

          {perfil && registros !== null && (
            <p className="flex gap-2 items-start rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/40 px-3.5 py-3 text-[13px] text-slate-700 dark:text-slate-300">
              <Info size={15} className="mt-0.5 shrink-0 text-blue-600" />
              <span>{modo === 'salida'
                ? <>Se completa el registro que ya tiene (no se crea otro). En la lista aparecerá como <b>MANUAL</b>.</>
                : <>Quedará con la etiqueta <b>MANUAL</b> y el motivo en la nota.{!salida && ' Si aún no sale, deja la salida vacía y regístrala después.'}</>}</span>
            </p>
          )}
        </div>

        <div className="flex gap-2.5 px-4 sm:px-5 py-4 border-t border-slate-100 dark:border-slate-800">
          <button onClick={onClose} className="h-12 px-5 rounded-2xl border border-slate-200 dark:border-slate-700 font-bold text-sm">Cancelar</button>
          <button onClick={save} disabled={saving || (intento && errores.length > 0) || (!!perfil && registros === null)}
            className="flex-1 h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed transition-colors">
            {saving ? <Loader2 className="animate-spin" size={16} /> : modo === 'salida' ? 'Registrar salida' : 'Registrar asistencia'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}

// ─── Mapa: pin, tarjeta y lista lateral ───────────────────────────────────────

function PinPersona({ m, sel, onClick }: { m: any; sel: boolean; onClick: () => void }) {
  const o = ORIGEN_UI[origenDe(m.notas)]
  const size = sel ? 46 : 40
  return (
    <button onClick={onClick} aria-label={`${nombrePropio(m.nombres_completos)} · ${o.label}`} className="flex flex-col items-center">
      <span className="relative rounded-full border-[3px] bg-white" style={{ borderColor: o.color, boxShadow: sel ? `0 0 0 4px ${o.color}40, 0 6px 16px rgba(15,23,42,.28)` : '0 4px 12px rgba(15,23,42,.25)' }}>
        <Avatar foto={m.foto_url} nombre={m.nombres_completos} dni={m.dni} size={size - 6} />
        <span className={`absolute -right-1 -bottom-1 w-3.5 h-3.5 rounded-full border-2 border-white ${m.estado_ingreso === 'PUNTUAL' ? 'bg-emerald-500' : 'bg-red-500'}`} />
      </span>
      <span className="w-0 h-0 -mt-px border-x-[6px] border-x-transparent border-t-[8px]" style={{ borderTopColor: o.color }} />
    </button>
  )
}

function TarjetaMapa({ m, esHoy, onCerrar, onVerRegistro }: { m: any; esHoy: boolean; onCerrar: () => void; onVerRegistro: () => void }) {
  const o = ORIGEN_UI[origenDe(m.notas)]
  const est = ESTADO_UI[m.estado_ingreso] ?? ESTADO_UI['SIN MARCAR']
  const pill = 'inline-flex items-center gap-1 h-6 px-2 rounded-full text-xs font-semibold'
  return (
    <div className="w-[280px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-left cursor-default">
      <div className="p-3.5 flex items-center gap-3">
        <Avatar foto={m.foto_url} nombre={m.nombres_completos} dni={m.dni} size={44} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{nombrePropio(m.nombres_completos)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{nombrePropio(m.area)}{m.empresa ? ` · ${m.empresa}` : ''}</p>
        </div>
        <button onClick={onCerrar} aria-label="Cerrar" className="w-8 h-8 shrink-0 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"><X size={16} /></button>
      </div>
      <div className="px-3.5 pb-3 flex flex-wrap gap-1.5">
        <span className={`${pill} ${o.cls}`}><o.Icon size={13} style={{ color: o.color }} />{o.label}</span>
        <span className={`${pill} ${est.cls}`}><span className={`w-1.5 h-1.5 rounded-full ${est.dot}`} />{est.label}</span>
        {esManual(m.notas) && <span className={`${pill} text-blue-700 bg-blue-50 dark:text-blue-300 dark:bg-blue-500/15`}><UserPlus size={13} />Manual</span>}
      </div>
      <div className="mx-3.5 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 grid grid-cols-2 gap-x-3 gap-y-0.5">
        <p className="text-[11px] text-slate-500">Entrada</p><p className="text-[11px] text-slate-500">Salida</p>
        <p className={`text-sm font-bold tabular-nums ${m.estado_ingreso === 'PUNTUAL' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>{horaEnPais(m.hora_ingreso, m.pais)}</p>
        <p className="text-sm font-bold tabular-nums text-slate-800 dark:text-slate-100">{m.hora_salida ? horaEnPais(m.hora_salida, m.pais) : <span className="font-medium text-slate-500">{esHoy ? 'Pendiente' : 'Sin salida'}</span>}</p>
      </div>
      {m.textoLimpio && <p className="px-3.5 pt-2.5 text-[13px] leading-snug text-slate-600 dark:text-slate-300 line-clamp-3"><MapPin size={13} className="inline -mt-0.5 mr-1 text-slate-400" />{m.textoLimpio}</p>}
      <div className="flex gap-2 p-3.5">
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${m.lat},${m.lng}`} target="_blank" rel="noopener noreferrer" className={`${BTN} flex-1 justify-center h-9 px-2 text-[13px] whitespace-nowrap`}><Navigation size={14} /> Cómo llegar</a>
        <button onClick={onVerRegistro} className={`${BTN} flex-1 justify-center h-9 px-2 text-[13px] whitespace-nowrap`}>Ver registro</button>
      </div>
    </div>
  )
}

function MapaLista({ oficina, campo, sinUbicacion, seleccion, busq, onBusq, verOficina, onVerOficina, onElegir, onOficina }: {
  oficina: any[]; campo: any[]; sinUbicacion: any[]; seleccion: string | null; busq: string; onBusq: (v: string) => void
  verOficina: boolean; onVerOficina: () => void; onElegir: (m: any) => void; onOficina: () => void
}) {
  const q = busq.toLowerCase().trim()
  const pasa = (m: any) => !q || m.nombres_completos?.toLowerCase().includes(q) || String(m.dni).includes(q)
  const titulo = (t: string, n: number) => <p className="flex items-center justify-between px-3 pt-3 pb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t}<span className="tabular-nums">{n}</span></p>
  const item = (m: any, modo: 'gps' | 'oficina' | 'sin') => {
    const conGps = modo === 'gps'
    const o = ORIGEN_UI[origenDe(m.notas)]
    const sel = m.id === seleccion
    const sub = conGps ? `${o.label}${m.textoLimpio ? ` · ${m.textoLimpio}` : ''}` : modo === 'oficina' ? `${o.label} · oficina` : `${o.label}${esManual(m.notas) ? ' · manual' : ''} · sin GPS`
    const contenido = (
      <>
        <Avatar foto={m.foto_url} nombre={m.nombres_completos} dni={m.dni} size={34} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">{nombrePropio(m.nombres_completos)}</span>
          <span className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 min-w-0"><o.Icon size={12} className="shrink-0" style={{ color: o.color }} /><span className="truncate">{sub}</span></span>
        </span>
        <span className={`text-[13px] font-bold tabular-nums ${m.estado_ingreso === 'PUNTUAL' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>{horaEnPais(m.hora_ingreso, m.pais)}</span>
      </>
    )
    const cls = `w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left ${sel ? 'bg-blue-50 dark:bg-blue-500/15' : ''}`
    return conGps
      ? <button key={m.id} onClick={() => onElegir(m)} className={`${cls} hover:bg-slate-50 dark:hover:bg-slate-800/60`}>{contenido}</button>
      : <div key={m.id} className={`${cls} opacity-80`}>{contenido}</div>
  }
  const of = oficina.filter(pasa), ca = campo.filter(pasa), su = sinUbicacion.filter(pasa)
  return (
    <div className="lg:w-[330px] shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 flex flex-col lg:h-[640px]">
      <div className="p-3 pb-1">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input type="search" value={busq} onChange={e => onBusq(e.target.value)} placeholder="Buscar en el mapa…" aria-label="Buscar en el mapa"
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/50 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-blue-500" />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {of.length > 0 && (<>
          {titulo('Oficina', of.length)}
          <div className="mx-1 rounded-xl border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2.5 px-3 py-2">
              <button onClick={onOficina} aria-label="Ver la oficina en el mapa" className="w-[34px] h-[34px] shrink-0 rounded-[10px] bg-gradient-to-br from-emerald-600 to-teal-500 text-white flex items-center justify-center"><Fingerprint size={16} /></button>
              <button onClick={onVerOficina} aria-expanded={verOficina} className="min-w-0 flex-1 flex items-center gap-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-slate-900 dark:text-slate-100">{of.length} marcaron en la oficina</span>
                  <span className="flex items-center mt-1">
                    {of.slice(0, 5).map((m, i) => <span key={m.id} className={`rounded-full ring-2 ring-white dark:ring-slate-900 ${i ? '-ml-2' : ''}`}><Avatar foto={m.foto_url} nombre={m.nombres_completos} dni={m.dni} size={24} /></span>)}
                    {of.length > 5 && <span className="ml-1.5 text-[11px] text-slate-500">+{of.length - 5}</span>}
                  </span>
                </span>
                <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${verOficina ? 'rotate-180' : ''}`} />
              </button>
            </div>
            {verOficina && <div className="border-t border-slate-100 dark:border-slate-800 py-1">{of.map(m => item(m, 'oficina'))}</div>}
          </div>
        </>)}
        {titulo('En campo', ca.length)}
        {ca.length ? ca.map(m => item(m, 'gps')) : <p className="px-3 py-2 text-[13px] text-slate-500 dark:text-slate-400">Nadie marcó en campo.</p>}
        {su.length > 0 && (<>{titulo('Sin ubicación', su.length)}{su.map(m => item(m, 'sin'))}</>)}
      </div>
    </div>
  )
}

// ─── Sin marcar: sin motivo / con motivo hoy ──────────────────────────────────

const gridMotivo = 'lg:grid lg:grid-cols-[minmax(0,1.6fr)_72px_172px_minmax(0,1.3fr)_minmax(140px,auto)] lg:gap-x-3 lg:items-center'

/** Comentario útil del motivo (sin los textos automáticos). */
function comentarioMotivo(a: AsistenciaRecord): string | null {
  const t = String((a._motivo ? a._motivo.comentario : a.estado_ingreso === 'DESCANSO MEDICO' ? a.notas : '') ?? '').trim()
  const limpio = t.replace(/^descanso m[eé]dico:\s*/i, '')
  if (!limpio || /solicitud:/i.test(limpio) || /^(registro manual rrhh|actualizado por rrhh|descanso m[eé]dico|sin detalle)$/i.test(limpio)) return null
  return limpio
}

function GrupoTitulo({ titulo, n, texto }: { titulo: string; n: number; texto: string }) {
  return (
    <div role="row" className="px-3 sm:px-4 py-2 bg-slate-50 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
      <span role="rowheader">{titulo} · <span className="tabular-nums">{n}</span></span>
      <span className="ml-2 font-medium text-slate-500 dark:text-slate-400">{texto}</span>
    </div>
  )
}

function FilaMotivo({ a, hoy, onPoner, onQuitar }: { a: AsistenciaRecord; hoy: string; onPoner?: (a: AsistenciaRecord) => void; onQuitar?: (a: AsistenciaRecord) => void }) {
  const sinMotivo = !!a._sinMarca
  const ui = ESTADO_UI[a.estado_ingreso] ?? ESTADO_UI['SIN MARCAR']
  const Icono = ICONO_ESTADO[a.estado_ingreso]
  const m = a._motivo
  const comentario = sinMotivo ? null : comentarioMotivo(a)
  const fechas = sinMotivo ? null : m?.desde && m?.hasta ? rangoTexto(m.desde, m.hasta, hoy) : 'Hoy'
  const vuelve = m?.hasta ? vuelveEl(m.hasta, hoy) : null
  const pill = (
    <span className={`inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-full text-xs font-bold whitespace-nowrap ${ui.cls}`}>
      {Icono ? <Icono size={13} /> : <span className={`w-1.5 h-1.5 rounded-full ${ui.dot}`} />}{m?.etiqueta ?? ui.label}
    </span>
  )
  const boton = 'h-9 lg:h-8 px-3 rounded-[10px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors'
  return (
    <div role="row" className={`group flex items-center gap-3 px-3 sm:px-4 py-3 lg:py-2.5 border-b border-slate-100 dark:border-slate-800/80 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors ${gridMotivo}`}>
      <div role="cell" className={`flex gap-3 min-w-0 flex-1 ${sinMotivo ? 'items-center' : 'items-start lg:items-center'}`}>
        <Avatar foto={a.foto_url} nombre={a.nombres_completos} dni={a.dni} size={38} />
        <div className="min-w-0 flex-1">
          <p title={a.nombres_completos} className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 lg:line-clamp-none lg:truncate break-words">{nombrePropio(a.nombres_completos)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5"><span className="hidden sm:inline lg:inline">{a.dni} · </span>{nombrePropio(a.area)}</p>
          {!sinMotivo && (
            <div className="lg:hidden mt-1.5 flex flex-col items-start gap-1">
              {pill}
              <p className="text-xs text-slate-500 dark:text-slate-400">{fechas}{vuelve && ` · ${vuelve}`}{comentario && ` · «${comentario}»`}</p>
            </div>
          )}
        </div>
      </div>
      <div role="cell" className="hidden lg:flex items-center gap-1.5 text-[13px] font-semibold text-slate-600 dark:text-slate-300 min-w-0">
        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: EMPRESA_DOT[a.empresa] ?? '#94A3B8' }} />
        <span className="truncate">{a.empresa || '—'}</span>
      </div>
      <div role="cell" className="hidden lg:block">{pill}</div>
      <div role="cell" className="hidden lg:block min-w-0">
        {fechas ? (
          <>
            <p className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate">{fechas}{vuelve && <span className="font-normal text-slate-500 dark:text-slate-400"> · {vuelve}</span>}</p>
            {comentario && <p title={comentario} className="text-xs text-slate-500 dark:text-slate-400 truncate">«{comentario}»</p>}
          </>
        ) : <span className="text-sm text-slate-400">—</span>}
      </div>
      <div role="cell" className="flex items-center justify-end shrink-0 self-center">
        {sinMotivo ? (
          <button onClick={() => onPoner?.(a)} aria-label={`Poner motivo a ${nombrePropio(a.nombres_completos)}`}
            className={`${boton} hover:border-blue-500 hover:text-blue-700 hover:bg-blue-50 dark:hover:text-blue-300 dark:hover:bg-blue-500/10 group-hover:border-blue-300 dark:group-hover:border-blue-500/40`}>
            <Plus size={14} /><span className="hidden sm:inline">Poner motivo</span><span className="sm:hidden">Motivo</span>
          </button>
        ) : m?.licenciaId ? (
          <button onClick={() => onQuitar?.(a)} aria-label={`Quitar ${m.etiqueta} de ${nombrePropio(a.nombres_completos)}`}
            className={`${boton} hover:border-red-300 hover:text-red-700 hover:bg-red-50 dark:hover:text-red-300 dark:hover:bg-red-500/10`}>
            <Trash2 size={13} /><span className="hidden sm:inline">Quitar</span>
          </button>
        ) : a.estado_ingreso === 'VACACIONES' ? (
          <Link href="/vacaciones" className={`${boton} max-sm:hidden hover:bg-slate-50 dark:hover:bg-slate-800`}>Ver en Vacaciones <ArrowRight size={13} /></Link>
        ) : null}
      </div>
    </div>
  )
}

function ListaSinMarcar({ sin, con, hoy, filtrando, onPoner, onQuitar }: {
  sin: AsistenciaRecord[]; con: AsistenciaRecord[]; hoy: string; filtrando: boolean
  onPoner: (a: AsistenciaRecord) => void; onQuitar: (a: AsistenciaRecord) => void
}) {
  return (
    <div role="table" aria-label="Sin marcar hoy">
      <div role="row" className={`hidden ${gridMotivo} px-4 py-2.5 bg-slate-50 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400`}>
        {['Trabajador', 'Empresa', 'Motivo', 'Fechas'].map(h => <span key={h} role="columnheader">{h}</span>)}
        <span role="columnheader" className="sr-only">Acciones</span>
      </div>
      <GrupoTitulo titulo="Sin motivo" n={sin.length} texto="No marcaron y no tienen vacaciones, licencia ni descanso registrado" />
      {sin.length ? sin.map(a => <FilaMotivo key={a.id} a={a} hoy={hoy} onPoner={onPoner} />) : (
        <div className="flex items-center gap-3 px-4 py-5 border-b border-slate-100 dark:border-slate-800/80">
          <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0"><CheckCircle2 size={18} /></span>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">Nadie sin motivo</p>
            {!filtrando && <p className="text-xs text-slate-500 dark:text-slate-400">Los que no marcaron tienen vacaciones, licencia o descanso registrado.</p>}
          </div>
        </div>
      )}
      {con.length > 0 && (
        <>
          <GrupoTitulo titulo="Con motivo hoy" n={con.length} texto="No cuentan como falta" />
          {con.map(a => <FilaMotivo key={a.id} a={a} hoy={hoy} onQuitar={onQuitar} />)}
        </>
      )}
      <p className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{sin.length} sin motivo · {con.length} con motivo · por nombre</p>
    </div>
  )
}

// ─── FotocheckRow ─────────────────────────────────────────────────────────────
// Una fila de la tabla (en pantallas angostas, una fila compacta). Mantiene todo el modo edición.

// En modo edición las horas son campos editables y hay más acciones: columnas más anchas.
const filaGrid = (edicion: boolean) => edicion
  ? 'lg:grid lg:grid-cols-[minmax(0,1.5fr)_64px_minmax(0,1fr)_120px_100px_124px_64px_150px] lg:gap-x-3 lg:items-center'
  : 'lg:grid lg:grid-cols-[minmax(0,1.7fr)_72px_minmax(0,1fr)_120px_76px_76px_70px_40px] lg:gap-x-3 lg:items-center'

function FotocheckRow({ data, esHoy, modoEdicion, onActualizar, onCambiarEstado, onAbrirNota, onBorrarNota, onBorrarRegistro, onActualizarNombre, onDarDeBaja }: {
  data: any; esHoy: boolean; modoEdicion: boolean
  onActualizar: (id: string, campo: 'hora_ingreso' | 'hora_salida', hora: string | null, fechaBase: string) => void
  onCambiarEstado: (id: string, estadoActual: string) => void
  onAbrirNota: (n: any) => void
  onBorrarNota: (id: string) => void
  onBorrarRegistro: (id: string, nombre: string) => void
  onActualizarNombre: (id: string, dni: string, nuevoNombre: string) => void
  onDarDeBaja: (dni: string, nombre: string, areaActual?: string | null) => void
}) {
  const [editandoNombre, setEditandoNombre] = useState(false)
  const [nombreTemp, setNombreTemp] = useState(data.nombres_completos)
  const esSinMarca = !!data._sinMarca
  const esSintetica = !!data._syntheticInasistencia
  const esInasistencia = data.estado_ingreso === 'INASISTENCIA'
  const esDescansoMedico = data.estado_ingreso === 'DESCANSO MEDICO'
  const esVacaciones = data.estado_ingreso === 'VACACIONES'
  const esFeriado = data.estado_ingreso === 'FERIADO'
  const esPresencia = data.estado_ingreso === 'PUNTUAL' || data.estado_ingreso === 'TARDANZA'
  const isPuntual = data.estado_ingreso === 'PUNTUAL'
  const entroAyer = !!data._entroAyer
  const saleHoy = !!data._saleHoy
  const nota = extraerDetalleNota(data.notas)
  const origen = ORIGEN_UI[origenDe(data.notas)]
  const OIcon = origen.Icon
  const esReingreso = !!data._primero
  const estadoBase = esReingreso ? ESTADO_UI.REINGRESO : ESTADO_UI[data.estado_ingreso] ?? ESTADO_UI['SIN MARCAR']
  const estadoUi = data._motivo?.etiqueta ? { ...estadoBase, label: data._motivo.etiqueta } : estadoBase
  const horas = esPresencia ? calcHoras(data.hora_ingreso, data.hora_salida) : '—'
  const esOtroPais = Boolean(data.pais) && data.pais !== DEFAULT_COUNTRY
  const esOffline = (data.notas ?? '').includes('[OFFLINE]')
  const manual = esManual(data.notas)
  const puedeEditarRegistro = modoEdicion && !esSinMarca && (!esSintetica || esInasistencia || esDescansoMedico)
  const horaIngreso = esPresencia ? horaEnPais(data.hora_ingreso, data.pais) : '—'
  const horaSalida = data.hora_salida && esPresencia ? horaEnPais(data.hora_salida, data.pais) : null
  const colorEntrada = esReingreso ? 'text-slate-800 dark:text-slate-100' : isPuntual ? 'text-emerald-700 dark:text-emerald-400' : esPresencia ? 'text-red-700 dark:text-red-400' : 'text-slate-400'
  const subEntrada = !esPresencia ? null
    : saleHoy ? 'entró ayer'
    : entroAyer ? 'sale mañana'
    : esOtroPais ? `${horaEnPais(data.hora_ingreso, DEFAULT_COUNTRY)} en Lima` : null
  const sinSalida = esPresencia && !data.hora_salida
  const textoSinSalida = esHoy ? 'Pendiente' : 'Sin salida'
  const pill = 'inline-flex items-center gap-1 h-6 px-2 rounded-full text-xs font-semibold whitespace-nowrap'
  const verNota = () => onAbrirNota({ nombre: nombrePropio(data.nombres_completos), nota: nota.textoLimpio, hora: horaIngreso, tipoObra: nota.tipoMarcacion, estadoIngreso: data.estado_ingreso })
  const horaInput = (iso?: string | null) => (iso ? format(new Date(iso), 'HH:mm') : '')
  const inputHora = 'h-8 w-[96px] rounded-lg border border-blue-300 dark:border-blue-500/40 bg-blue-50/60 dark:bg-blue-500/10 px-1.5 text-sm font-semibold text-blue-700 dark:text-blue-300 outline-none focus:ring-2 focus:ring-blue-500/30'

  const guardarNombre = () => {
    if (nombreTemp.trim() && nombreTemp.trim() !== data.nombres_completos) onActualizarNombre(data.id, data.dni, nombreTemp)
    setEditandoNombre(false)
  }

  return (
    <div role="row" className={`group flex items-center gap-3 px-3 sm:px-4 py-3 lg:py-2.5 border-b border-slate-100 dark:border-slate-800/80 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors ${filaGrid(modoEdicion)}`}>
      {/* Trabajador */}
      <div role="cell" className="flex items-center gap-3 min-w-0 flex-1">
        <div className="relative shrink-0">
          <Avatar foto={data.foto_url} nombre={data.nombres_completos} dni={data.dni} size={38} />
          <span className={`lg:hidden absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 ${estadoUi.dot}`} />
        </div>
        <div className="min-w-0 flex-1">
          {puedeEditarRegistro && editandoNombre ? (
            <input autoFocus value={nombreTemp} aria-label="Nombre del trabajador"
              onChange={e => setNombreTemp(e.target.value.toUpperCase())}
              onBlur={guardarNombre}
              onKeyDown={e => { if (e.key === 'Enter') guardarNombre(); if (e.key === 'Escape') { setNombreTemp(data.nombres_completos); setEditandoNombre(false) } }}
              className="w-full bg-transparent border-b-2 border-blue-500 outline-none text-sm font-semibold text-slate-900 dark:text-white uppercase" />
          ) : (
            <p onClick={() => { if (puedeEditarRegistro) { setNombreTemp(data.nombres_completos); setEditandoNombre(true) } }}
              title={puedeEditarRegistro ? 'Clic para editar el nombre' : data.nombres_completos}
              className={`text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 lg:line-clamp-none lg:truncate break-words ${puedeEditarRegistro ? 'cursor-pointer hover:text-blue-600' : ''}`}>
              {nombrePropio(data.nombres_completos)}
            </p>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {esPresencia && <span className="lg:hidden"><OIcon size={12} className="inline -mt-0.5 mr-1" style={{ color: origen.color }} />{origen.label}{manual ? ' · manual' : ''}{esReingreso ? ' · reingreso' : ''}{saleHoy ? ' · entró ayer' : ''} · </span>}
            <span className="hidden sm:inline lg:inline">{data.dni} · </span>{nombrePropio(data.area)}
          </p>
        </div>
      </div>

      {/* Empresa */}
      <div role="cell" className="hidden lg:flex items-center gap-1.5 text-[13px] font-semibold text-slate-600 dark:text-slate-300 min-w-0">
        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: EMPRESA_DOT[data.empresa] ?? '#94A3B8' }} />
        <span className="truncate">{data.empresa || '—'}</span>
      </div>

      {/* Origen */}
      <div role="cell" className="hidden lg:flex flex-wrap items-center gap-1.5 min-w-0">
        {esPresencia ? (
          <>
            <span className={`${pill} ${origen.cls}`}><OIcon size={13} style={{ color: origenDe(data.notas) === 'huella' || origenDe(data.notas) === 'oficina' ? undefined : origen.color }} />{origen.label}</span>
            {manual && <span className={`${pill} text-blue-700 bg-blue-50 dark:text-blue-300 dark:bg-blue-500/15`} title="Registrado a mano por RRHH"><UserPlus size={13} />Manual</span>}
            {esOffline && <span className={`${pill} text-violet-700 bg-violet-50 dark:text-violet-300 dark:bg-violet-500/15`} title="Se marcó sin conexión y se subió después">Sin conexión</span>}
            {esOtroPais && <span className={`${pill} text-slate-600 bg-slate-100 dark:text-slate-300 dark:bg-slate-800`}><CountryFlag code={data.pais} size={12} />{countryOf(data.pais).name}</span>}
          </>
        ) : <span className="text-sm text-slate-400">—</span>}
      </div>

      {/* Estado */}
      <div role="cell" className="hidden lg:block">
        {puedeEditarRegistro && esPresencia && !esReingreso ? (
          <button onClick={() => onCambiarEstado(data.id, data.estado_ingreso)} title="Cambiar entre puntual y tardanza"
            className={`${pill} ${estadoUi.cls} ring-1 ring-slate-300 dark:ring-slate-600 hover:ring-blue-400`}>
            <span className={`w-1.5 h-1.5 rounded-full ${estadoUi.dot}`} />{estadoUi.label} ⇄
          </button>
        ) : (
          <span className={`${pill} ${estadoUi.cls}`}><span className={`w-1.5 h-1.5 rounded-full ${estadoUi.dot}`} />{estadoUi.label}</span>
        )}
      </div>

      {/* Entrada (en pantallas angostas también muestra la salida) */}
      <div role="cell" className="shrink-0 text-right lg:text-left">
        {puedeEditarRegistro ? (
          <input type="time" aria-label="Hora de entrada" className={inputHora}
            defaultValue={esPresencia ? horaInput(data.hora_ingreso) : ''}
            onBlur={e => { const c = esPresencia ? horaInput(data.hora_ingreso) : ''; if (e.target.value && e.target.value !== c) onActualizar(data.id, 'hora_ingreso', e.target.value, data.hora_ingreso) }} />
        ) : esPresencia ? (
          <p className={`text-sm font-bold tabular-nums ${colorEntrada}`}>{horaIngreso}</p>
        ) : (
          <span className={`lg:hidden ${pill} ${estadoUi.cls}`}>{estadoUi.label}</span>
        )}
        {!esPresencia && !puedeEditarRegistro && <span className="hidden lg:inline text-sm text-slate-400">—</span>}
        {subEntrada && <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums hidden lg:block">{subEntrada}</p>}
        {esPresencia && !puedeEditarRegistro && (
          <p className={`lg:hidden text-xs tabular-nums ${sinSalida ? (esHoy ? 'text-slate-500 dark:text-slate-400' : 'text-amber-700 dark:text-amber-400') : 'text-slate-600 dark:text-slate-300'}`}>
            {horaSalida ?? (esHoy ? 'sin salida' : 'Sin salida')}
          </p>
        )}
      </div>

      {/* Salida */}
      <div role="cell" className="hidden lg:block">
        {puedeEditarRegistro && esPresencia ? (
          <div className="flex items-center gap-1">
            <input type="time" aria-label="Hora de salida" className={inputHora} defaultValue={horaInput(data.hora_salida)}
              onBlur={e => { const c = horaInput(data.hora_salida); if (e.target.value && e.target.value !== c) onActualizar(data.id, 'hora_salida', e.target.value, data.hora_salida || data.hora_ingreso) }} />
            {data.hora_salida && <button onClick={() => onActualizar(data.id, 'hora_salida', null, data.hora_ingreso)} aria-label="Quitar salida" className="text-red-500 hover:text-red-700"><X size={14} /></button>}
          </div>
        ) : horaSalida ? (
          <p className="text-sm font-bold tabular-nums text-slate-800 dark:text-slate-100">{horaSalida}</p>
        ) : sinSalida ? (
          <p className={`text-sm ${esHoy ? 'text-slate-500 dark:text-slate-400' : 'text-amber-700 dark:text-amber-400 font-semibold'}`}>{textoSinSalida}</p>
        ) : <span className="text-sm text-slate-400">—</span>}
      </div>

      {/* Jornada */}
      <div role="cell" className="hidden lg:block text-sm font-semibold tabular-nums text-slate-600 dark:text-slate-300">{horas}</div>

      {/* Acciones */}
      <div role="cell" className="flex items-center justify-end gap-1 shrink-0">
        {nota.tieneNota && !esInasistencia && !esSinMarca && (
          <button onClick={verNota} title={`Ver nota · ${getMarkerTone(nota.tipoMarcacion).label}`} aria-label="Ver nota"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors">
            <MessageSquareText size={16} />
          </button>
        )}
        {puedeEditarRegistro && nota.tieneNota && !esInasistencia && (
          <button onClick={() => onBorrarNota(data.id)} title="Borrar nota" aria-label="Borrar nota"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"><Trash2 size={15} /></button>
        )}
        {puedeEditarRegistro && (
          <button onClick={() => onBorrarRegistro(data.id, data.nombres_completos)} title="Eliminar registro" aria-label="Eliminar registro"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:text-red-400"><X size={15} /></button>
        )}
        {modoEdicion && !esSinMarca && (
          <button onClick={() => onDarDeBaja(data.dni, data.nombres_completos, data.area)} title="Dar de baja trabajador"
            className="h-8 px-2 rounded-lg border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-100">Baja</button>
        )}
      </div>
    </div>
  )
}
