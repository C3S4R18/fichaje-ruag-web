'use client'

import * as XLSX from 'xlsx-js-style'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { differenceInCalendarDays, format } from 'date-fns'
import { es } from 'date-fns/locale'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import {
  AlertTriangle,
  Archive,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  Download,
  Filter,
  Loader2,
  Moon,
  Pencil,
  RefreshCw,
  Search,
  Sun,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react'
import { Toaster, toast } from 'sonner'

import { supabase } from '@/utils/supabase/client'
import { loadHolidayKeys } from '@/utils/attendance'
import { diaSemana, diasEntre, sumarDias } from '@/utils/analitica'
import { PARTICULAS, getInitials, nombrePropio } from '@/utils/texto'
import { EASE, Iniciales, Numero, useAncho } from '@/components/animado'

type Balance = {
  id: string
  dni: string
  trabajador_nombre: string
  area: string | null
  cargo: string | null
  codigo_excel: string | null
  periodo: number
  saldo_arrastre: number
  gozados_ene: number
  gozados_feb: number
  gozados_mar: number
  gozados_abr: number
  gozados_may: number
  gozados_jun: number
  gozados_jul: number
  gozados_ago: number
  gozados_set: number
  gozados_oct: number
  gozados_nov: number
  gozados_dic: number
  total_gozados: number
  dias_pendientes: number
  fecha_vencimiento: string | null
  vacaciones_por_vencer?: number | null
  vacaciones_pendientes_periodo?: number | null
  renovaciones_aplicadas?: number | null
}

type RequestRow = {
  id: string
  dni: string
  trabajador_nombre: string
  area: string | null
  fecha_inicio: string
  fecha_fin: string
  dias_solicitados: number
  comentario: string | null
  estado: string
  created_at: string
}

type MonthCol = {
  key: keyof Balance
  label: string
  monthIndex: number
}

type MonthDetail = {
  row: Balance
  col: MonthCol
  imported: number
  approved: number
  deducted: number
  visible: number
  requests: RequestRow[]
}

type EditorDraft = {
  id?: string
  dni: string
  trabajador_nombre: string
  area: string
  cargo: string
  codigo_excel: string
  saldo_arrastre: string
  dias_pendientes: string
  fecha_vencimiento: string
  vacaciones_por_vencer: string
}

type ManualRequestDraft = {
  id?: string
  dni: string
  trabajador_nombre: string
  area: string
  fecha_inicio: string
  fecha_fin: string
  comentario: string
  estado: 'aprobada' | 'solicitada' | 'cancelada'
}

const months: MonthCol[] = [
  { key: 'gozados_ene', label: 'ENE', monthIndex: 0 },
  { key: 'gozados_feb', label: 'FEB', monthIndex: 1 },
  { key: 'gozados_mar', label: 'MAR', monthIndex: 2 },
  { key: 'gozados_abr', label: 'ABR', monthIndex: 3 },
  { key: 'gozados_may', label: 'MAY', monthIndex: 4 },
  { key: 'gozados_jun', label: 'JUN', monthIndex: 5 },
  { key: 'gozados_jul', label: 'JUL', monthIndex: 6 },
  { key: 'gozados_ago', label: 'AGO', monthIndex: 7 },
  { key: 'gozados_set', label: 'SET', monthIndex: 8 },
  { key: 'gozados_oct', label: 'OCT', monthIndex: 9 },
  { key: 'gozados_nov', label: 'NOV', monthIndex: 10 },
  { key: 'gozados_dic', label: 'DIC', monthIndex: 11 },
]

const MESES_LARGO = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre']

const preferredAreaOrder = [
  'AREA DE GERENCIA',
  'AREA DE PRESUPUESTO',
  'AREA DE OPERACIONES',
  'AREA CONTABLE',
  'AREA DE FINANZAS',
  'AREA DE LOGISTICA',
  'AREA DE REGURSOS HUMANOS',
  'AREA DE SEGURIDAD',
  'AREA COMERCIAL',
]

const num = (value: unknown) => {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

const cloneDeep = <T,>(value: T): T => JSON.parse(JSON.stringify(value))

const normalizeTemplateName = (value: string | null | undefined) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .toUpperCase()

function toExcelSerial(value: string | null) {
  if (!value) return ''
  const date = asDate(value)
  return Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(1899, 11, 30)) / 86400000)
}

function formatCommentDate(value: string) {
  return format(asDate(value), 'dd/MM', { locale: es })
}

const blankDraft = (): EditorDraft => ({
  dni: '',
  trabajador_nombre: '',
  area: '',
  cargo: '',
  codigo_excel: '',
  saldo_arrastre: '0',
  dias_pendientes: '0',
  fecha_vencimiento: '',
  vacaciones_por_vencer: '0',
})

const blankManualRequestDraft = (): ManualRequestDraft => ({
  dni: '',
  trabajador_nombre: '',
  area: '',
  fecha_inicio: '',
  fecha_fin: '',
  comentario: '',
  estado: 'aprobada',
})

function areaSortValue(value: string | null) {
  const normalized = String(value ?? 'SIN AREA').trim().toUpperCase()
  const index = preferredAreaOrder.indexOf(normalized)
  return index === -1 ? preferredAreaOrder.length + 100 : index
}

const asDate = (value: string) => new Date(value.includes('T') ? value : `${value}T12:00:00Z`)
const longDate = (value: string) => format(asDate(value), 'dd MMM yyyy', { locale: es })
const dateTime = (value: string) => format(asDate(value), 'dd MMM yyyy - HH:mm', { locale: es })
const inputDate = (value: Date) => format(value, 'yyyy-MM-dd')
const todayKey = () => format(new Date(), 'yyyy-MM-dd')
const requestedDays = (start: string, end: string) => {
  if (!start || !end) return 0
  const days = differenceInCalendarDays(asDate(end), asDate(start)) + 1
  return days > 0 ? days : 0
}
function renewalAmount(row: Pick<Balance, 'fecha_vencimiento' | 'vacaciones_por_vencer' | 'renovaciones_aplicadas'>) {
  if (!row.fecha_vencimiento || num(row.renovaciones_aplicadas) > 0) return 0
  const configured = num(row.vacaciones_por_vencer)
  return configured > 0 ? configured : 30
}
function renewalDue(row: Pick<Balance, 'fecha_vencimiento' | 'vacaciones_por_vencer' | 'renovaciones_aplicadas'>, today = todayKey()) {
  return Boolean(row.fecha_vencimiento && row.fecha_vencimiento <= today && renewalAmount(row) > 0)
}
function renewalAvailableCredit(row: Pick<Balance, 'dias_pendientes' | 'fecha_vencimiento' | 'vacaciones_por_vencer' | 'vacaciones_pendientes_periodo'>, today = todayKey()) {
  if (!row.fecha_vencimiento || row.fecha_vencimiento > today) return 0
  const configured = num(row.vacaciones_por_vencer)
  if (configured > 0) return configured
  const appliedPeriod = row.vacaciones_pendientes_periodo == null ? 0 : num(row.vacaciones_pendientes_periodo)
  const inferred = appliedPeriod - num(row.dias_pendientes)
  return inferred > 0 ? inferred : 30
}
const overlapsYear = (item: RequestRow, year: number) => asDate(item.fecha_inicio) <= new Date(Date.UTC(year, 11, 31, 12)) && asDate(item.fecha_fin) >= new Date(Date.UTC(year, 0, 1, 12))
const overlapsMonth = (item: RequestRow, year: number, month: number) => asDate(item.fecha_inicio) <= new Date(Date.UTC(year, month + 1, 0, 12)) && asDate(item.fecha_fin) >= new Date(Date.UTC(year, month, 1, 12))
function overlapDaysInMonth(item: RequestRow, year: number, month: number) {
  const start = asDate(item.fecha_inicio)
  const end = asDate(item.fecha_fin)
  const monthStart = new Date(Date.UTC(year, month, 1, 12))
  const monthEnd = new Date(Date.UTC(year, month + 1, 0, 12))
  const overlapStart = start > monthStart ? start : monthStart
  const overlapEnd = end < monthEnd ? end : monthEnd
  if (overlapStart > overlapEnd) return 0
  return Math.floor((overlapEnd.getTime() - overlapStart.getTime()) / 86400000) + 1
}
function isRetroactiveRequest(item: RequestRow) {
  return item.estado === 'aprobada' && asDate(item.fecha_fin).getTime() < asDate(item.created_at).getTime()
}
function visibleImportedDays(imported: number, approved: number) {
  return Math.max(imported + approved, 0)
}
function buildMonthDetail(row: Balance, col: MonthCol, sourceRequests: RequestRow[]): MonthDetail {
  const imported = num(row[col.key])
  const requests = sourceRequests.filter((item) => item.dni === row.dni && overlapsYear(item, row.periodo) && overlapsMonth(item, row.periodo, col.monthIndex))
  const approved = requests
    .filter((item) => item.estado === 'aprobada')
    .reduce((sum, item) => sum + overlapDaysInMonth(item, row.periodo, col.monthIndex), 0)
  const deducted = requests
    .filter(isRetroactiveRequest)
    .reduce((sum, item) => sum + overlapDaysInMonth(item, row.periodo, col.monthIndex), 0)
  return {
    row,
    col,
    imported,
    approved,
    deducted,
    visible: visibleImportedDays(imported, approved),
    requests,
  }
}
const monthDetailKey = (row: Balance, col: MonthCol) => `${row.id}:${String(col.key)}`

const prevStatus = (estado: string) =>
  estado === 'aprobada'
    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
    : estado === 'cancelada'
      ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'
      : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300'

function MonthModal({
  detail,
  onClose,
  onAddManual,
  onEditRequest,
  onDeleteRequest,
  onClearImported,
  clearingImported,
}: {
  detail: MonthDetail | null
  onClose: () => void
  onAddManual: (row: Balance, monthIndex: number) => void
  onEditRequest: (row: RequestRow) => void
  onDeleteRequest: (row: RequestRow) => void
  onClearImported: (row: Balance, col: MonthCol) => void
  clearingImported: boolean
}) {
  if (!detail) return null
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-slate-200 p-5 dark:border-slate-800">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Detalle {detail.col.label} {detail.row.periodo}</p>
            <h3 className="mt-1 text-lg font-black text-slate-900 dark:text-white">{detail.row.trabajador_nombre}</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">{detail.row.area || 'SIN AREA'} - {detail.row.cargo || 'SIN CARGO'}</p>
          </div>
          <button onClick={onClose} className="rounded-xl border border-slate-200 p-2 dark:border-slate-700"><X size={16} /></button>
        </div>
        <div className="grid gap-3 border-b border-slate-200 p-5 sm:grid-cols-4 dark:border-slate-800">
          <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-950"><p className="text-[10px] font-black uppercase text-slate-400">Importado</p><p className="mt-2 text-2xl font-black">{detail.imported}</p></div>
          <div className="rounded-2xl bg-blue-50 p-4 dark:bg-blue-500/10"><p className="text-[10px] font-black uppercase text-blue-500">Aprobado</p><p className="mt-2 text-2xl font-black text-blue-700 dark:text-blue-300">{detail.approved}</p></div>
          <div className="rounded-2xl bg-red-50 p-4 dark:bg-red-500/10"><p className="text-[10px] font-black uppercase text-red-500">Resta</p><p className="mt-2 text-2xl font-black text-red-700 dark:text-red-300">{detail.deducted}</p></div>
          <div className="rounded-2xl bg-emerald-50 p-4 dark:bg-emerald-500/10"><p className="text-[10px] font-black uppercase text-emerald-500">Visible</p><p className="mt-2 text-2xl font-black text-emerald-700 dark:text-emerald-300">{detail.visible}</p></div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-5 dark:border-slate-800">
          <button
            onClick={() => onAddManual(detail.row, detail.col.monthIndex)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-black text-white"
          >
            <UserPlus size={14} />
            REGISTRAR VACACIONES MANUAL
          </button>
          <button
            onClick={() => onClearImported(detail.row, detail.col)}
            disabled={clearingImported || detail.imported <= 0}
            className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-xs font-black text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-500/30 dark:text-red-300 dark:hover:bg-red-500/10"
          >
            {clearingImported ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
            IMPORTADO A 0
          </button>
        </div>
        <div className="max-h-[420px] space-y-3 overflow-y-auto p-5">
          {detail.requests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-400 dark:border-slate-700">No hay solicitudes en este mes.</div>
          ) : detail.requests.map((item) => (
            <div key={item.id} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-black text-slate-900 dark:text-white">{longDate(item.fecha_inicio)} al {longDate(item.fecha_fin)}</p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Pedido: {item.dias_solicitados} dias - En este mes: {overlapDaysInMonth(item, detail.row.periodo, detail.col.monthIndex)} dias</p>
                  {isRetroactiveRequest(item) && (
                    <p className="mt-2 inline-flex rounded-full bg-red-50 px-2.5 py-1 text-[10px] font-black uppercase text-red-600 dark:bg-red-500/10 dark:text-red-300">
                      Resta al saldo
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button onClick={() => onEditRequest(item)} className="rounded-lg border border-blue-200 p-1.5 text-blue-600 hover:bg-blue-50 dark:border-blue-500/30 dark:text-blue-300 dark:hover:bg-blue-500/10" title="Editar solicitud">
                    <Pencil size={12} />
                  </button>
                  <button onClick={() => onDeleteRequest(item)} className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:text-red-300 dark:hover:bg-red-500/10" title="Eliminar solicitud">
                    <Trash2 size={12} />
                  </button>
                  <span className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase ${prevStatus(item.estado)}`}>{item.estado}</span>
                </div>
              </div>
              {item.comentario && <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-950 dark:text-slate-300">{item.comentario}</p>}
              <p className="mt-3 text-[11px] text-slate-400">Registrada: {dateTime(item.created_at)}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function ManualRequestModal({
  open,
  draft,
  setDraft,
  onClose,
  onSave,
  saving,
  isEdit = false,
  onDelete,
}: {
  open: boolean
  draft: ManualRequestDraft
  setDraft: (next: ManualRequestDraft) => void
  onClose: () => void
  onSave: () => void
  saving: boolean
  isEdit?: boolean
  onDelete?: () => void
}) {
  if (!open) return null

  const totalDias = requestedDays(draft.fecha_inicio, draft.fecha_fin)

  const update = (key: keyof ManualRequestDraft, value: string) => setDraft({ ...draft, [key]: value })

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-slate-200 p-5 dark:border-slate-800">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">RRHH</p>
            <h3 className="mt-1 text-lg font-black text-slate-900 dark:text-white">{isEdit ? 'Editar solicitud de vacaciones' : 'Registrar vacaciones manuales'}</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">{draft.trabajador_nombre || 'Selecciona un trabajador'}{draft.area ? ` - ${draft.area}` : ''}</p>
          </div>
          <button onClick={onClose} className="rounded-xl border border-slate-200 p-2 dark:border-slate-700"><X size={16} /></button>
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Fecha inicio</label>
            <input type="date" value={draft.fecha_inicio} onChange={(e) => update('fecha_inicio', e.target.value)} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Fecha fin</label>
            <input type="date" value={draft.fecha_fin} onChange={(e) => update('fecha_fin', e.target.value)} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Estado</label>
            <select value={draft.estado} onChange={(e) => update('estado', e.target.value as ManualRequestDraft['estado'])} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-black outline-none dark:border-slate-700 dark:bg-slate-950">
              <option value="aprobada">APROBADA</option>
              <option value="solicitada">SOLICITADA</option>
              <option value="cancelada">CANCELADA</option>
            </select>
          </div>
          <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 dark:border-blue-500/30 dark:bg-blue-500/10">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-blue-500">Dias calculados</p>
            <p className="mt-2 text-3xl font-black text-blue-700 dark:text-blue-300">{totalDias}</p>
            <p className="mt-1 text-xs text-blue-600 dark:text-blue-200">Se cuentan dias calendario entre inicio y fin.</p>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Comentario</label>
            <textarea value={draft.comentario} onChange={(e) => update('comentario', e.target.value)} rows={3} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" placeholder="Ej. Registro manual de RRHH" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-5 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Al guardar, los dias se recalculan automaticamente entre fecha inicio y fin.</p>
          <div className="flex flex-wrap gap-2">
            {isEdit && onDelete && (
              <button onClick={onDelete} disabled={saving} className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-4 py-2 text-xs font-black text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-500/30 dark:text-red-300 dark:hover:bg-red-500/10">
                <Trash2 size={13} /> ELIMINAR
              </button>
            )}
            <button onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-black dark:border-slate-700">CANCELAR</button>
            <button onClick={onSave} disabled={saving || totalDias <= 0} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-black text-white disabled:opacity-50">
              {saving ? 'GUARDANDO...' : isEdit ? 'GUARDAR CAMBIOS' : 'GUARDAR VACACIONES'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function EditorModal({
  open,
  draft,
  setDraft,
  onClose,
  onSave,
  saving,
  isEdit,
  areaSuggestions,
}: {
  open: boolean
  draft: EditorDraft
  setDraft: (next: EditorDraft) => void
  onClose: () => void
  onSave: () => void
  saving: boolean
  isEdit: boolean
  areaSuggestions: string[]
}) {
  if (!open) return null

  const update = (key: keyof EditorDraft, value: string) => setDraft({ ...draft, [key]: value })

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-slate-200 p-5 dark:border-slate-800">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">RRHH</p>
            <h3 className="mt-1 text-lg font-black text-slate-900 dark:text-white">{isEdit ? 'Editar trabajador' : 'Nuevo trabajador'}</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">Actualiza categoria, cargo y datos base para vacaciones.</p>
          </div>
          <button onClick={onClose} className="rounded-xl border border-slate-200 p-2 dark:border-slate-700"><X size={16} /></button>
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">DNI</label>
            <input value={draft.dni} onChange={(e) => update('dni', e.target.value.toUpperCase())} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Codigo Excel</label>
            <input value={draft.codigo_excel} onChange={(e) => update('codigo_excel', e.target.value.toUpperCase())} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Trabajador</label>
            <input value={draft.trabajador_nombre} onChange={(e) => update('trabajador_nombre', e.target.value.toUpperCase())} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Categoria / Area</label>
            <input list="vac-area-suggestions" value={draft.area} onChange={(e) => update('area', e.target.value.toUpperCase())} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" />
            <datalist id="vac-area-suggestions">
              {areaSuggestions.map((item) => <option key={item} value={item} />)}
            </datalist>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Cargo</label>
            <input value={draft.cargo} onChange={(e) => update('cargo', e.target.value.toUpperCase())} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Saldo arrastre</label>
            <input type="number" value={draft.saldo_arrastre} onChange={(e) => update('saldo_arrastre', e.target.value)} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Pendientes año previo</label>
            <input type="number" value={draft.dias_pendientes} onChange={(e) => update('dias_pendientes', e.target.value)} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Fecha vencimiento</label>
            <input type="date" value={draft.fecha_vencimiento} onChange={(e) => update('fecha_vencimiento', e.target.value)} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">Vacaciones por vencer</label>
            <input type="number" value={draft.vacaciones_por_vencer} onChange={(e) => update('vacaciones_por_vencer', e.target.value)} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium outline-none dark:border-slate-700 dark:bg-slate-950" />
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 p-5 dark:border-slate-800">
          <button onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-black dark:border-slate-700">CANCELAR</button>
          <button onClick={onSave} disabled={saving} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-black text-white disabled:opacity-50">
            {saving ? 'GUARDANDO...' : isEdit ? 'GUARDAR CAMBIOS' : 'CREAR TRABAJADOR'}
          </button>
        </div>
      </div>
    </div>
  )
}

function DeleteWorkerModal({
  target,
  onClose,
  onConfirm,
  deleting,
}: {
  target: Balance | null
  onClose: () => void
  onConfirm: () => void
  deleting: boolean
}) {
  if (!target) return null
  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onClick={deleting ? undefined : onClose}>
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-4 border-b border-slate-200 p-5 dark:border-slate-800">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300">
            <Trash2 size={22} />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-red-400">Quitar de la tabla</p>
            <h3 className="mt-1 text-lg font-black text-slate-900 dark:text-white">Eliminar fila del trabajador</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">{target.trabajador_nombre} - {target.area || 'SIN AREA'}</p>
          </div>
        </div>
        <div className="p-5">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Se quitara la fila de <span className="font-black">{target.trabajador_nombre}</span> del control de vacaciones {target.periodo}. Esta accion no se puede deshacer.
          </p>
          <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-xs text-slate-500 dark:bg-slate-950 dark:text-slate-400">
            Solo se elimina su fila de esta tabla. Las solicitudes y su fotocheck no se modifican.
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 p-5 dark:border-slate-800">
          <button onClick={onClose} disabled={deleting} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-black disabled:opacity-50 dark:border-slate-700">CANCELAR</button>
          <button onClick={onConfirm} disabled={deleting} className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-black text-white disabled:opacity-50">
            {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            {deleting ? 'ELIMINANDO...' : 'ELIMINAR FILA'}
          </button>
        </div>
      </div>
    </div>
  )
}

function DeleteRequestModal({
  target,
  onClose,
  onConfirm,
  deleting,
}: {
  target: RequestRow | null
  onClose: () => void
  onConfirm: () => void
  deleting: boolean
}) {
  if (!target) return null
  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onClick={deleting ? undefined : onClose}>
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-4 border-b border-slate-200 p-5 dark:border-slate-800">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300">
            <Trash2 size={22} />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-red-400">Eliminar vacaciones</p>
            <h3 className="mt-1 text-lg font-black text-slate-900 dark:text-white">Borrar esta solicitud</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">{target.trabajador_nombre} - {target.area || 'SIN AREA'}</p>
          </div>
        </div>
        <div className="p-5">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Se eliminaran las vacaciones del <span className="font-black">{longDate(target.fecha_inicio)} al {longDate(target.fecha_fin)}</span> ({target.dias_solicitados} dias). Esta accion no se puede deshacer.
          </p>
          <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-xs text-slate-500 dark:bg-slate-950 dark:text-slate-400">
            El detalle mensual y los saldos visibles se recalcularan automaticamente.
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 p-5 dark:border-slate-800">
          <button onClick={onClose} disabled={deleting} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-black disabled:opacity-50 dark:border-slate-700">CANCELAR</button>
          <button onClick={onConfirm} disabled={deleting} className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-black text-white disabled:opacity-50">
            {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            {deleting ? 'ELIMINANDO...' : 'ELIMINAR VACACIONES'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Piezas de la vista nueva (dic 2026) ───────────────────────────────────────

const CARD = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[20px] shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
const BTN = 'h-10 px-3.5 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50'
const ICON_BTN = 'h-10 w-10 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors'
const ACCION = 'h-[30px] w-[30px] rounded-[9px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 inline-flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors'
const MES_LETRA = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']

const sinPunto = (s: string) => s.replace(/\./g, '')
function rangoCorto(inicio: string, fin: string) {
  const a = asDate(inicio), b = asDate(fin), anio = new Date().getFullYear()
  const fa = sinPunto(format(a, a.getUTCFullYear() !== b.getUTCFullYear() ? 'd MMM yyyy' : 'd MMM', { locale: es }))
  const fb = sinPunto(format(b, b.getUTCFullYear() !== anio ? 'd MMM yyyy' : 'd MMM', { locale: es }))
  return inicio === fin ? fb : `${fa} – ${fb}`
}
function haceTexto(iso: string) {
  const d = differenceInCalendarDays(new Date(), asDate(iso))
  return d <= 0 ? 'hoy' : d === 1 ? 'hace 1 día' : `hace ${d} días`
}
const recortar = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t)
/** «Jorge Luis Quispe Huamán» → «Jorge Quispe» (nombre y primer apellido). */
function nombreCorto(nombre: string) {
  const w = nombrePropio(nombre).split(' ').filter((p) => !PARTICULAS.has(p.toLowerCase()))
  if (w.length >= 4) return `${w[0]} ${w[2]}`
  if (w.length === 3) return `${w[0]} ${w[1]}`
  return w.join(' ')
}

function Kpi({ label, children, sub, derecha, tono, onClick }: { label: string; children: React.ReactNode; sub: string; derecha?: React.ReactNode; tono?: 'ambar'; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={`${CARD} text-left px-4 sm:px-[18px] py-4 flex flex-col gap-1 min-w-0 ${tono === 'ambar' ? 'border-amber-300 dark:border-amber-500/40 bg-gradient-to-b from-amber-50 to-white dark:from-amber-500/10 dark:to-slate-900' : ''} ${onClick ? 'hover:shadow-md transition-shadow' : ''}`}>
      <div className="flex items-center justify-between gap-2 min-h-[24px]"><p className={`text-xs font-semibold ${tono === 'ambar' ? 'text-amber-800 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400'}`}>{label}</p>{derecha}</div>
      <div className="text-[28px] font-extrabold tracking-tight tabular-nums leading-tight text-slate-900 dark:text-white">{children}</div>
      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{sub}</p>
    </Tag>
  )
}

type Salida = { id: string; dni: string; nombre: string; area: string; inicio: string; fin: string; estado: string }

/** Calendario de las próximas semanas: aprobadas en azul, por aprobar punteadas. */
function QuienSale({ salidas, feriados, hoy }: { salidas: Salida[]; feriados: Set<string>; hoy: string }) {
  const [ref, w] = useAncho<HTMLDivElement>()
  const compacto = w > 0 && w < 560
  const dias = compacto ? 21 : 42
  const lunes = sumarDias(hoy, 1 - diaSemana(hoy))
  const ultimo = sumarDias(lunes, dias - 1)
  const filas = salidas.filter((s) => s.fin >= lunes && s.inicio <= ultimo).sort((a, b) => a.inicio.localeCompare(b.inicio)).slice(0, 12)
  const lab = compacto ? 0 : 150
  const cw = Math.max(0, (w - lab) / dias)
  const rh = compacto ? 36 : 42
  const h = 30 + rh * Math.max(1, filas.length)
  const idx = (k: string) => diasEntre(lunes, k) - 1
  return (
    <div ref={ref} className="w-full">
      {!filas.length ? (
        <div className="flex flex-col items-center gap-2 text-center py-10 border border-dashed border-slate-200 dark:border-slate-700 rounded-2xl">
          <span className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center"><CalendarDays size={22} /></span>
          <p className="font-bold text-slate-900 dark:text-white">Nadie sale en las próximas semanas</p>
          <p className="text-[13px] text-slate-500 dark:text-slate-400">Las vacaciones aprobadas y por aprobar aparecen aquí.</p>
        </div>
      ) : w > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Quién sale en las próximas semanas">
          {Array.from({ length: dias }, (_, k) => {
            const d = sumarDias(lunes, k), x = lab + k * cw, dow = diaSemana(d)
            return (
              <g key={d}>
                {dow >= 6 && <rect x={x} y={22} width={cw} height={h - 22} className="fill-slate-100 dark:fill-slate-800/60" />}
                {feriados.has(d) && <><rect x={x} y={22} width={cw} height={h - 22} fill="#14B8A6" opacity={0.16}><title>Feriado</title></rect><text x={x + cw / 2} y={h - 4} fontSize={9} textAnchor="middle" className="fill-teal-700 dark:fill-teal-300">fer.</text></>}
                {dow === 1 && <><line x1={x} x2={x} y1={18} y2={h} className="stroke-slate-100 dark:stroke-slate-800" /><text x={x + 3} y={13} fontSize={11} className="fill-slate-500 dark:fill-slate-400">{sinPunto(format(asDate(d), 'd MMM', { locale: es }))}</text></>}
              </g>
            )
          })}
          {filas.map((s, i) => {
            const y = 26 + i * rh
            const x0 = lab + Math.max(0, idx(s.inicio)) * cw, x1 = lab + Math.min(dias, idx(s.fin) + 1) * cw
            const ancho = Math.max(4, x1 - x0 - 2), largo = requestedDays(s.inicio, s.fin)
            const aprobada = s.estado === 'aprobada'
            const texto = compacto ? `${nombreCorto(s.nombre)} · ${largo} d` : `${largo} d`
            const adentro = ancho > texto.length * 6.5 + 14
            const tx = adentro ? x0 + 9 : Math.min(x0 + ancho + 6, w - texto.length * 6.5)
            return (
              <g key={s.id}>
                {!compacto && <><text x={0} y={y + rh / 2 + 1} fontSize={12.5} fontWeight={600} className="fill-slate-900 dark:fill-white">{recortar(nombreCorto(s.nombre), 20)}</text><text x={0} y={y + rh / 2 + 15} fontSize={10.5} className="fill-slate-500 dark:fill-slate-400">{nombrePropio(s.area).replace(/^Area (de )?/i, '')}</text></>}
                <motion.rect x={x0 + 1} y={y + (rh - 22) / 2} width={ancho} height={22} rx={6}
                  fill={aprobada ? '#2563EB' : 'rgba(245,158,11,0.22)'} stroke={aprobada ? undefined : '#F59E0B'} strokeWidth={aprobada ? 0 : 1.5} strokeDasharray={aprobada ? undefined : '4 3'}
                  style={{ transformBox: 'fill-box', originX: 0 }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.5, ease: EASE, delay: 0.05 + i * 0.05 }}>
                  <title>{`${nombrePropio(s.nombre)}: ${rangoCorto(s.inicio, s.fin)} (${largo} días) · ${aprobada ? 'aprobada' : 'por aprobar'}`}</title>
                </motion.rect>
                <motion.text x={tx} y={y + rh / 2 + 4} fontSize={11} fontWeight={700} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 + i * 0.05 }}
                  className={adentro ? (aprobada ? 'fill-white' : 'fill-amber-700 dark:fill-amber-300') : 'fill-slate-600 dark:fill-slate-300'}>{texto}</motion.text>
              </g>
            )
          })}
          {idx(hoy) >= 0 && (() => {
            const hx = lab + idx(hoy) * cw + cw / 2
            return <g><line x1={hx} x2={hx} y1={18} y2={h} stroke="#EF4444" strokeWidth={2} /><rect x={hx - 16} y={0} width={32} height={16} rx={5} fill="#EF4444" /><text x={hx} y={12} fontSize={10} fontWeight={700} fill="#fff" textAnchor="middle">Hoy</text></g>
          })()}
        </svg>
      )}
      {salidas.filter((s) => s.fin >= lunes && s.inicio <= ultimo).length > filas.length && <p className="mt-2 text-xs text-slate-500">y {salidas.filter((s) => s.fin >= lunes && s.inicio <= ultimo).length - filas.length} más</p>}
    </div>
  )
}

function TarjetaSolicitud({ item, saldo, cruce, resolviendo, onAprobar, onRechazar, onEditar, onEliminar }: {
  item: RequestRow; saldo: number | null; cruce: string | null; resolviendo: boolean
  onAprobar: () => void; onRechazar: () => void; onEditar: () => void; onEliminar: () => void
}) {
  const pendiente = item.estado === 'solicitada'
  const queda = saldo == null ? null : saldo - num(item.dias_solicitados)
  const estado = item.estado === 'aprobada' ? ['Aprobada', 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-500/15']
    : item.estado === 'cancelada' ? ['Rechazada', 'text-red-700 bg-red-50 dark:text-red-300 dark:bg-red-500/15'] : null
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }} transition={{ duration: 0.26, ease: EASE }}
      className="border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5 bg-white dark:bg-slate-900">
      <div className="flex items-center gap-2.5 min-w-0">
        <Iniciales texto={getInitials(item.trabajador_nombre)} dni={item.dni} size={36} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{nombrePropio(item.trabajador_nombre)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{nombrePropio(item.area || 'Sin área')} · {haceTexto(item.created_at)}</p>
        </div>
        <button onClick={onEditar} aria-label="Editar solicitud" className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"><Pencil size={14} /></button>
        <button onClick={onEliminar} aria-label="Eliminar solicitud" className="h-8 w-8 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 flex items-center justify-center"><Trash2 size={14} /></button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[13px] font-semibold text-slate-900 dark:text-white"><CalendarDays size={14} />{rangoCorto(item.fecha_inicio, item.fecha_fin)}</span>
        <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">{item.dias_solicitados} días</span>
      </div>
      {pendiente && (
        <p className="text-[12.5px] text-slate-600 dark:text-slate-300">
          {queda == null ? <span className="text-slate-500">Sin saldo cargado para este año</span>
            : queda < 0 ? <span className="font-bold text-red-700 dark:text-red-400">Saldo {saldo} · le faltan {-queda} días</span>
              : <>Saldo {saldo} <span className="text-slate-400">→</span> <b className="text-slate-900 dark:text-white">quedan {queda}</b></>}
        </p>
      )}
      {item.comentario && <p className="text-[13px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-xl px-2.5 py-2 line-clamp-2" title={item.comentario}>«{item.comentario}»</p>}
      {pendiente && cruce && (
        <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 rounded-[10px] px-2.5 py-2 flex gap-1.5 items-start"><AlertTriangle size={14} className="shrink-0 mt-px" /><span>Se cruza con <b>{cruce}</b> de su área</span></p>
      )}
      {pendiente ? (
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onAprobar} disabled={resolviendo} className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors">{resolviendo ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Aprobar</button>
          <button onClick={onRechazar} disabled={resolviendo} className={`${BTN} justify-center text-red-700 dark:text-red-400`}><X size={15} /> Rechazar</button>
        </div>
      ) : estado && <span className={`self-start inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-xs font-semibold ${estado[1]}`}><span className="w-1.5 h-1.5 rounded-full bg-current" />{estado[0]}</span>}
    </motion.div>
  )
}

function VacacionesPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [mounted, setMounted] = useState(false)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [balances, setBalances] = useState<Balance[]>([])
  const [requests, setRequests] = useState<RequestRow[]>([])
  const [query, setQuery] = useState('')
  const [area, setArea] = useState('TODAS')
  const [resolvingId, setResolvingId] = useState<string | null>(null)
  const [detail, setDetail] = useState<MonthDetail | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorSaving, setEditorSaving] = useState(false)
  const [editorDraft, setEditorDraft] = useState<EditorDraft>(blankDraft())
  const [manualOpen, setManualOpen] = useState(false)
  const [manualSaving, setManualSaving] = useState(false)
  const [manualDraft, setManualDraft] = useState<ManualRequestDraft>(blankManualRequestDraft())
  const [editingRequestId, setEditingRequestId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Balance | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteRequestTarget, setDeleteRequestTarget] = useState<RequestRow | null>(null)
  const [deletingRequest, setDeletingRequest] = useState(false)
  const [clearingMonthKey, setClearingMonthKey] = useState<string | null>(null)
  const currentYear = new Date().getFullYear()
  const requestedYear = Number(searchParams.get('year') || 0) || null

  const fetchAll = useCallback(async () => {
    setLoading(true)
    const [balancesRes, requestsRes] = await Promise.all([
      supabase.from('vacaciones_saldos').select('*').order('periodo', { ascending: false }).order('area').order('trabajador_nombre'),
      supabase.from('vacaciones_solicitudes').select('*').order('created_at', { ascending: false }),
    ])
    if (balancesRes.error) toast.error(balancesRes.error.message)
    if (requestsRes.error) toast.error(requestsRes.error.message)
    let nextBalances = (balancesRes.data ?? []) as Balance[]
    const nextRequests = (requestsRes.data ?? []) as RequestRow[]
    const today = todayKey()
    const dueRows = nextBalances.filter((row) => renewalDue(row, today))

    if (dueRows.length) {
      const updates = await Promise.all(dueRows.map((row) => {
        const newPendingPeriod = num(row.dias_pendientes) + renewalAmount(row)
        return supabase
          .from('vacaciones_saldos')
          .update({
            vacaciones_por_vencer: 0,
            vacaciones_pendientes_periodo: newPendingPeriod,
            renovaciones_aplicadas: num(row.renovaciones_aplicadas) + 1,
          })
          .eq('id', row.id)
          .select('*')
          .single()
      }))

      const failed = updates.find((item) => item.error)
      if (failed?.error) toast.error(failed.error.message)
      const updatedById = new Map(updates.filter((item) => item.data).map((item) => [(item.data as Balance).id, item.data as Balance]))
      nextBalances = nextBalances.map((row) => updatedById.get(row.id) ?? row)
      if (updatedById.size) toast.success(`${updatedById.size} vencimiento(s) de vacaciones actualizado(s)`)
    }

    setBalances(nextBalances)
    setRequests(nextRequests)
    setLoading(false)
  }, [])

  useEffect(() => {
    setMounted(true)
    void fetchAll()
    const channel = supabase
      .channel('vacaciones-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vacaciones_saldos' }, () => void fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vacaciones_solicitudes' }, () => void fetchAll())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [fetchAll])

  useEffect(() => {
    setDetail((prev) => {
      if (!prev) return prev
      const nextRow = balances.find((row) => row.id === prev.row.id)
      if (!nextRow) return null
      return buildMonthDetail(nextRow, prev.col, requests)
    })
  }, [balances, requests])

  const years = useMemo(() => Array.from(new Set(balances.map((row) => num(row.periodo)))).filter(Boolean).sort((a, b) => b - a), [balances])
  const activeYear = requestedYear && years.includes(requestedYear) ? requestedYear : (years[0] ?? currentYear)
  const balancesYear = useMemo(() => (
    balances
      .filter((row) => num(row.periodo) === activeYear)
      .slice()
      .sort((a, b) => {
        const areaDiff = areaSortValue(a.area) - areaSortValue(b.area)
        if (areaDiff !== 0) return areaDiff
        const nameDiff = String(a.trabajador_nombre).localeCompare(String(b.trabajador_nombre), 'es', { sensitivity: 'base' })
        if (nameDiff !== 0) return nameDiff
        return String(a.codigo_excel || '').localeCompare(String(b.codigo_excel || ''), 'es', { sensitivity: 'base' })
      })
  ), [balances, activeYear])
  const requestsYear = useMemo(() => requests.filter((row) => overlapsYear(row, activeYear)), [requests, activeYear])
  const areaSuggestions = useMemo(() => {
    const extras = Array.from(new Set(balances.map((row) => String(row.area || '').trim().toUpperCase()).filter(Boolean)))
    return Array.from(new Set([...preferredAreaOrder, ...extras])).filter(Boolean)
  }, [balances])
  const areas = useMemo(() => ['TODAS', ...areaSuggestions], [areaSuggestions])
  const filtered = useMemo(() => balancesYear.filter((row) => {
    const q = query.trim().toLowerCase()
    return (!q || row.trabajador_nombre.toLowerCase().includes(q) || row.dni.includes(q) || (row.cargo || '').toLowerCase().includes(q))
      && (area === 'TODAS' || row.area === area)
  }), [balancesYear, query, area])

  const grouped = useMemo(() => filtered.reduce<Record<string, Balance[]>>((acc, row) => {
    const key = row.area || 'SIN AREA'
    if (!acc[key]) acc[key] = []
    acc[key].push(row)
    return acc
  }, {}), [filtered])

  const groupedAll = useMemo(() => balancesYear.reduce<Record<string, Balance[]>>((acc, row) => {
    const key = row.area || 'SIN AREA'
    if (!acc[key]) acc[key] = []
    acc[key].push(row)
    return acc
  }, {}), [balancesYear])

  const getMonthRequests = useCallback((dni: string, year: number, monthIndex: number) => requestsYear.filter((row) => row.dni === dni && overlapsMonth(row, year, monthIndex)), [requestsYear])
  const getMonthView = useCallback((row: Balance, col: MonthCol) => {
    const monthDetail = buildMonthDetail(row, col, requestsYear)
    return { imported: monthDetail.imported, approved: monthDetail.approved, deducted: monthDetail.deducted, total: monthDetail.visible, requests: monthDetail.requests }
  }, [requestsYear])

  const derived = useCallback((row: Balance) => {
    const visibleGozados = months.reduce((sum, col) => sum + getMonthView(row, col).total, 0)
    const renewalCredit = renewalAvailableCredit(row)
    const rawPrev = num(row.saldo_arrastre) - visibleGozados
    // Si saldo carry no alcanza, el exceso se descuenta del periodo nuevo.
    const pendientesPrev = Math.max(rawPrev, 0)
    const amount = renewalAmount(row)
    const isDue = renewalDue(row)
    const porVencer = isDue ? 0 : amount
    const pendientesPeriodo = Math.max(rawPrev + renewalCredit, 0)
    return { pendientesPrev, pendientesPeriodo, gozados: visibleGozados, porVencer }
  }, [getMonthView])

  // ─── Vista nueva: resumen, solicitudes, calendario y filtros ──────────────
  const hoy = todayKey()
  const [tab, setTab] = useState<'pendientes' | 'recientes'>('pendientes')
  const [chip, setChip] = useState<'todos' | 'vencen' | 'saldo'>('todos')
  const [cerrados, setCerrados] = useState<Set<string>>(new Set())
  const [isDark, setIsDark] = useState(false)
  const [feriados, setFeriados] = useState<Set<string>>(new Set())
  const solicitudesRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const dark = localStorage.getItem('ruag_theme') === 'dark'
    setIsDark(dark)
    document.documentElement.classList.toggle('dark', dark)
  }, [])
  const toggleTheme = () => setIsDark((p) => { const n = !p; document.documentElement.classList.toggle('dark', n); localStorage.setItem('ruag_theme', n ? 'dark' : 'light'); return n })
  useEffect(() => {
    const lunes = sumarDias(hoy, 1 - diaSemana(hoy))
    loadHolidayKeys(lunes, sumarDias(lunes, 41)).then(setFeriados).catch(() => {})
  }, [hoy])

  const saldoPorDni = useMemo(() => new Map(balancesYear.map((row) => [row.dni, derived(row).pendientesPeriodo])), [balancesYear, derived])
  const pendientes = useMemo(() => requests.filter((row) => row.estado === 'solicitada'), [requests])
  const recientes = useMemo(() => requestsYear.filter((row) => row.estado !== 'solicitada').slice(0, 15), [requestsYear])
  const salidas = useMemo(() => requests.filter((r) => r.estado === 'aprobada' || r.estado === 'solicitada')
    .map((r) => ({ id: r.id, dni: r.dni, nombre: r.trabajador_nombre, area: r.area || '', inicio: r.fecha_inicio.slice(0, 10), fin: r.fecha_fin.slice(0, 10), estado: r.estado })), [requests])
  /** Otra persona de la misma área con vacaciones (aprobadas o por aprobar) en esas fechas. */
  const cruceDe = useCallback((item: RequestRow) => {
    const otros = requests.filter((o) => o.id !== item.id && o.dni !== item.dni && (o.estado === 'aprobada' || o.estado === 'solicitada')
      && (o.area || '') === (item.area || '') && o.fecha_inicio <= item.fecha_fin && o.fecha_fin >= item.fecha_inicio)
    if (!otros.length) return null
    return `${nombreCorto(otros[0].trabajador_nombre)} (${rangoCorto(otros[0].fecha_inicio, otros[0].fecha_fin)})${otros.length > 1 ? ` y ${otros.length - 1} más` : ''}`
  }, [requests])

  const resumen = useMemo(() => {
    const masAntigua = pendientes.reduce<string | null>((m, r) => (!m || r.created_at < m ? r.created_at : m), null)
    const deVacaciones = requests.filter((r) => r.estado === 'aprobada' && r.fecha_inicio.slice(0, 10) <= hoy && r.fecha_fin.slice(0, 10) >= hoy)
    const en30 = sumarDias(hoy, 30)
    const salen = requests.filter((r) => (r.estado === 'aprobada' || r.estado === 'solicitada') && r.fecha_inicio.slice(0, 10) > hoy && r.fecha_inicio.slice(0, 10) <= en30)
    const porMes = months.map((col) => balancesYear.reduce((s, row) => s + getMonthView(row, col).total, 0))
    const limite = sumarDias(hoy, 45)
    let saldo = 0, porVencer = 0, vencen = 0
    for (const row of balancesYear) {
      const d = derived(row)
      saldo += d.pendientesPeriodo
      if (row.fecha_vencimiento && row.fecha_vencimiento >= hoy && row.fecha_vencimiento <= limite && d.porVencer > 0) { porVencer += d.porVencer; vencen++ }
    }
    const gozados = porMes.reduce((s, n) => s + n, 0)
    return { masAntigua, deVacaciones, salen, salenAprobadas: salen.filter((r) => r.estado === 'aprobada').length, porMes, gozados, mejorMes: porMes.indexOf(Math.max(...porMes)), saldo, porVencer, vencen, limite }
  }, [pendientes, requests, balancesYear, getMonthView, derived, hoy])

  const vencePronto = useCallback((row: Balance) => Boolean(row.fecha_vencimiento && row.fecha_vencimiento >= hoy && row.fecha_vencimiento <= sumarDias(hoy, 45) && derived(row).porVencer > 0), [derived, hoy])
  const saldoAlto = useCallback((row: Balance) => derived(row).pendientesPeriodo >= 60, [derived])
  const gruposControl = useMemo(() => Object.entries(grouped)
    .map(([g, rows]) => [g, rows.filter((r) => chip === 'todos' || (chip === 'vencen' ? vencePronto(r) : saldoAlto(r)))] as const)
    .filter(([, rows]) => rows.length), [grouped, chip, vencePronto, saldoAlto])
  const conteoChips = useMemo(() => ({ vencen: filtered.filter(vencePronto).length, saldo: filtered.filter(saldoAlto).length }), [filtered, vencePronto, saldoAlto])
  const mesActual = activeYear === currentYear ? new Date().getMonth() : -1
  const totalFilas = gruposControl.reduce((s, [, rows]) => s + rows.length, 0)
  const irASolicitudes = () => { setTab('pendientes'); solicitudesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }

  const exportExcel = useCallback(async () => {
    if (!balancesYear.length) return toast.error('No hay datos para exportar')
    setExporting(true)
    try {
      const response = await fetch('/vacaciones-template.xlsx')
      if (!response.ok) throw new Error('No se encontro la plantilla del Excel')

      const buffer = await response.arrayBuffer()
      const wb = XLSX.read(buffer, { type: 'array', cellStyles: true })
      const targetSheetName = `vacaciones ${activeYear}`
      const sourceSheetName =
        wb.SheetNames.find((name) => String(name).toLowerCase() === targetSheetName.toLowerCase()) ||
        wb.SheetNames.find((name) => /^vacaciones \d{4}$/i.test(String(name)))

      if (!sourceSheetName) throw new Error('La plantilla no tiene una hoja de vacaciones base')

      const templateSheet = cloneDeep(wb.Sheets[sourceSheetName])
      const titleRowIndex = 0
      const headerRowIndex = 1
      const areaRowIndex = 2
      const employeeRowIndex = 3
      const titleStyles = Array.from({ length: 21 }, (_, c) => cloneDeep(templateSheet[XLSX.utils.encode_cell({ r: titleRowIndex, c })]?.s || null))
      const headerStyles = Array.from({ length: 21 }, (_, c) => cloneDeep(templateSheet[XLSX.utils.encode_cell({ r: headerRowIndex, c })]?.s || null))
      const areaStyles = Array.from({ length: 21 }, (_, c) => cloneDeep(templateSheet[XLSX.utils.encode_cell({ r: areaRowIndex, c })]?.s || null))
      const employeeStyles = Array.from({ length: 21 }, (_, c) => cloneDeep(templateSheet[XLSX.utils.encode_cell({ r: employeeRowIndex, c })]?.s || null))
      const templateRowsMeta = cloneDeep(templateSheet['!rows'] || [])

      const templateMatrix = XLSX.utils.sheet_to_json(templateSheet, { header: 1, raw: true, defval: '' }) as Array<Array<string | number>>
      const templateAreaOrder: string[] = []
      const templatePeopleByArea: Record<string, string[]> = {}
      let currentArea = ''
      for (let i = 2; i < templateMatrix.length; i++) {
        const nombre = String(templateMatrix[i]?.[1] ?? '').trim()
        const cargo = String(templateMatrix[i]?.[2] ?? '').trim()
        if (!nombre) continue
        if (/^AREA\b/i.test(nombre)) {
          currentArea = nombre.toUpperCase()
          if (!templateAreaOrder.includes(currentArea)) templateAreaOrder.push(currentArea)
          if (!templatePeopleByArea[currentArea]) templatePeopleByArea[currentArea] = []
          continue
        }
        if (!cargo || !currentArea) continue
        templatePeopleByArea[currentArea] ||= []
        templatePeopleByArea[currentArea].push(normalizeTemplateName(nombre))
      }

      const rowsByArea = new Map<string, Balance[]>()
      balancesYear.forEach((row) => {
        const key = String(row.area || 'SIN AREA').trim().toUpperCase()
        if (!rowsByArea.has(key)) rowsByArea.set(key, [])
        rowsByArea.get(key)!.push(row)
      })

      const orderedAreas = [
        ...templateAreaOrder,
        ...Array.from(rowsByArea.keys()).filter((area) => !templateAreaOrder.includes(area)).sort((a, b) => areaSortValue(a) - areaSortValue(b) || a.localeCompare(b, 'es', { sensitivity: 'base' })),
      ]

      const rows: Array<Array<string | number>> = [
        ['', 'REPORTE DE VACACIONES'],
        ['', 'EMPLEADOS', '', `SALDOS DE DIAS POR GOZAR ${activeYear - 1}`, 'ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SET', 'OCT', 'NOV', 'DIC', 'Total días gozados', `PENDIENTES POR GOZAR ${activeYear - 1}`, `FECHAS DE VENCIMIENTO ${activeYear}`, `VACACIONES POR VENCER ${activeYear}`, `Vacaciones Pendientes por gozar ${activeYear}`],
      ]

      orderedAreas.forEach((groupName) => {
        const sourceRows = [...(rowsByArea.get(groupName) ?? [])]
        if (!sourceRows.length && !templateAreaOrder.includes(groupName)) return

        rows.push(['', groupName])
        const used = new Set<number>()
        const templatePeople = templatePeopleByArea[groupName] ?? []

        templatePeople.forEach((personName) => {
          const index = sourceRows.findIndex((row, idx) => !used.has(idx) && normalizeTemplateName(row.trabajador_nombre) === personName)
          if (index === -1) return
          used.add(index)
          const row = sourceRows[index]
          const d = derived(row)
          rows.push([
            row.codigo_excel || '',
            row.trabajador_nombre,
            row.cargo || '',
            num(row.saldo_arrastre),
            ...months.map((col) => getMonthView(row, col).total),
            d.gozados,
            d.pendientesPrev,
            toExcelSerial(row.fecha_vencimiento),
            d.porVencer,
            d.pendientesPeriodo,
          ])
        })

        sourceRows
          .filter((_, idx) => !used.has(idx))
          .sort((a, b) => String(a.codigo_excel || '').localeCompare(String(b.codigo_excel || ''), 'es', { sensitivity: 'base' }) || a.trabajador_nombre.localeCompare(b.trabajador_nombre, 'es', { sensitivity: 'base' }))
          .forEach((row) => {
            const d = derived(row)
            rows.push([
              row.codigo_excel || '',
              row.trabajador_nombre,
              row.cargo || '',
              num(row.saldo_arrastre),
              ...months.map((col) => getMonthView(row, col).total),
              d.gozados,
              d.pendientesPrev,
              toExcelSerial(row.fecha_vencimiento),
              d.porVencer,
              d.pendientesPeriodo,
            ])
          })
      })

      const ws = cloneDeep(templateSheet)
      ws['!merges'] = cloneDeep(templateSheet['!merges'] || [{ s: { r: 0, c: 1 }, e: { r: 0, c: 20 } }])
      ws['!cols'] = cloneDeep(templateSheet['!cols'] || [])
      const areaHeight = templateRowsMeta[areaRowIndex]?.hpx || templateRowsMeta[areaRowIndex]?.hpt || 22
      const employeeHeight = templateRowsMeta[employeeRowIndex]?.hpx || templateRowsMeta[employeeRowIndex]?.hpt || 22
      ws['!rows'] = rows.map((row, index) => {
        if (index < 2) return cloneDeep(templateRowsMeta[index] || {})
        const isAreaRow = Boolean(row[1] && !row[2] && !row[3])
        return cloneDeep(isAreaRow ? { hpx: areaHeight } : { hpx: employeeHeight })
      })

      const templateRowCount = XLSX.utils.decode_range(templateSheet['!ref'] || 'A1:U1').e.r + 1
      for (let r = 0; r < templateRowCount; r++) {
        for (let c = 0; c <= 20; c++) {
          const address = XLSX.utils.encode_cell({ r, c })
          if (!ws[address]) ws[address] = { t: 's', v: '' }
          ws[address].v = ''
          ws[address].t = 's'
          delete ws[address].c
        }
      }

      rows.forEach((row, r) => {
        const isAreaRow = r >= 2 && Boolean(row[1] && !row[2] && !row[3])
        for (let c = 0; c <= 20; c++) {
          const address = XLSX.utils.encode_cell({ r, c })
          const value = row[c] ?? ''
          const existing = ws[address] || { v: '', t: 's' }
          ws[address] = {
            ...existing,
            v: value,
            t: typeof value === 'number' ? 'n' : 's',
            s:
              r === 0
                ? cloneDeep(titleStyles[c])
                : r === 1
                  ? cloneDeep(headerStyles[c])
                  : isAreaRow
                    ? {
                        ...(cloneDeep(areaStyles[c]) || {}),
                        fill: { patternType: 'solid', fgColor: { rgb: 'BDD7EE' } },
                        font: { ...((cloneDeep(areaStyles[c]) || {}).font || {}), bold: true, color: { rgb: '000000' } },
                      }
                    : cloneDeep(employeeStyles[c]),
          }
        }
      })

      rows.forEach((row, r) => {
        if (r < 2) return
        const isAreaRow = Boolean(row[1] && !row[2] && !row[3])
        if (isAreaRow) return
        const workerName = String(row[1] || '')
        const worker = balancesYear.find((item) => normalizeTemplateName(item.trabajador_nombre) === normalizeTemplateName(workerName))
        if (!worker) return

        months.forEach((col, index) => {
          const monthRequests = getMonthRequests(worker.dni, activeYear, col.monthIndex).filter((item) => item.estado === 'aprobada')
          if (!monthRequests.length) return

          const address = XLSX.utils.encode_cell({ r, c: 4 + index })
          const commentLines = monthRequests.map((item) => {
            const start = formatCommentDate(item.fecha_inicio)
            const end = formatCommentDate(item.fecha_fin)
            return start === end ? `VACACIONES ${start}` : `VACACIONES ${start} AL ${end}`
          })

          ws[address] = ws[address] || { t: 'n', v: 0 }
          ws[address].c = [
            {
              a: 'RUAG',
              t: `RUAG:\n${commentLines.join('\n')}`,
            },
          ] as any
          ;(ws[address].c as any).hidden = true
        })
      })

      ws['!ref'] = XLSX.utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: Math.max(rows.length - 1, 1), c: 20 },
      })

      if (!wb.SheetNames.includes(targetSheetName)) wb.SheetNames.push(targetSheetName)
      wb.Sheets[targetSheetName] = ws
      if (sourceSheetName !== targetSheetName) {
        wb.SheetNames = wb.SheetNames.filter((name, index, arr) => arr.indexOf(name) === index)
      }

      XLSX.writeFile(wb, `119 Control de vacaciones al ${format(new Date(), 'dd.MM.yy')} RGA.xlsx`)
      toast.success(`Excel ${activeYear} descargado`)
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo exportar el Excel')
    } finally {
      setExporting(false)
    }
  }, [activeYear, balancesYear, derived, getMonthRequests, getMonthView, groupedAll])

  const resolveRequest = useCallback(async (row: RequestRow, estado: 'aprobada' | 'cancelada') => {
    setResolvingId(row.id)
    const { error } = await supabase.from('vacaciones_solicitudes').update({ estado }).eq('id', row.id)
    setResolvingId(null)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success(estado === 'aprobada' ? `Vacaciones aprobadas para ${row.trabajador_nombre}` : `Vacaciones rechazadas para ${row.trabajador_nombre}`)
    // Actualización optimista de UI antes de que realtime/fetchAll resuelvan.
    setRequests((prev) => prev.map((r) => r.id === row.id ? { ...r, estado } : r))
    void fetchAll()
  }, [fetchAll])

  const confirmDeleteRequest = useCallback(async () => {
    if (!deleteRequestTarget) return
    setDeletingRequest(true)
    const { error } = await supabase.from('vacaciones_solicitudes').delete().eq('id', deleteRequestTarget.id)
    setDeletingRequest(false)
    if (error) {
      toast.error(error.message)
      return
    }
    setRequests((prev) => prev.filter((row) => row.id !== deleteRequestTarget.id))
    setDetail((prev) => prev ? { ...prev, requests: prev.requests.filter((r) => r.id !== deleteRequestTarget.id) } : prev)
    toast.success(`Vacaciones eliminadas de ${deleteRequestTarget.trabajador_nombre}`)
    setDeleteRequestTarget(null)
    void fetchAll()
  }, [deleteRequestTarget, fetchAll])

  const clearImportedMonth = useCallback(async (row: Balance, col: MonthCol) => {
    const imported = num(row[col.key])
    if (imported <= 0) {
      toast.info('El importado de este mes ya esta en 0')
      return
    }

    const key = monthDetailKey(row, col)
    const nextTotalGozados = months.reduce((sum, month) => sum + (month.key === col.key ? 0 : num(row[month.key])), 0)
    setClearingMonthKey(key)

    const payload = {
      [col.key]: 0,
      total_gozados: nextTotalGozados,
    }
    const { data, error } = await supabase
      .from('vacaciones_saldos')
      .update(payload)
      .eq('id', row.id)
      .select('*')
      .single()

    setClearingMonthKey(null)

    if (error) {
      toast.error(error.message)
      return
    }

    const updatedRow = (data ?? { ...row, [col.key]: 0, total_gozados: nextTotalGozados }) as Balance
    setBalances((prev) => prev.map((item) => item.id === row.id ? updatedRow : item))
    setDetail((prev) => prev && prev.row.id === row.id && prev.col.key === col.key ? buildMonthDetail(updatedRow, prev.col, requests) : prev)
    toast.success(`Importado ${col.label} puesto en 0`)
  }, [requests])

  const openNewEditor = useCallback(() => {
    setEditorDraft(blankDraft())
    setEditorOpen(true)
  }, [])

  const openEditEditor = useCallback((row: Balance) => {
    setEditorDraft({
      id: row.id,
      dni: row.dni,
      trabajador_nombre: row.trabajador_nombre,
      area: row.area || '',
      cargo: row.cargo || '',
      codigo_excel: row.codigo_excel || '',
      saldo_arrastre: String(num(row.saldo_arrastre)),
      dias_pendientes: String(num(row.dias_pendientes)),
      fecha_vencimiento: row.fecha_vencimiento || '',
      vacaciones_por_vencer: String(row.vacaciones_por_vencer != null ? num(row.vacaciones_por_vencer) : (row.fecha_vencimiento ? 30 : 0)),
    })
    setEditorOpen(true)
  }, [])

  const openManualRequest = useCallback((row: Balance, monthIndex?: number) => {
    const now = new Date()
    let startDate = activeYear === now.getFullYear() ? now : new Date(activeYear, 0, 1)
    let endDate = startDate

    if (typeof monthIndex === 'number') {
      const monthStart = new Date(activeYear, monthIndex, 1)
      const monthEnd = new Date(activeYear, monthIndex + 1, 0)
      if (activeYear === now.getFullYear() && monthIndex === now.getMonth()) {
        startDate = now > monthStart ? now : monthStart
        endDate = monthEnd
      } else {
        startDate = monthStart
        endDate = monthEnd
      }
    }

    setManualDraft({
      dni: row.dni,
      trabajador_nombre: row.trabajador_nombre,
      area: row.area || '',
      fecha_inicio: inputDate(startDate),
      fecha_fin: inputDate(endDate),
      comentario: 'Registro manual RRHH',
      estado: 'aprobada',
    })
    setEditingRequestId(null)
    setManualOpen(true)
  }, [activeYear])

  const openEditRequest = useCallback((row: RequestRow) => {
    setManualDraft({
      id: row.id,
      dni: row.dni,
      trabajador_nombre: row.trabajador_nombre,
      area: row.area || '',
      fecha_inicio: row.fecha_inicio,
      fecha_fin: row.fecha_fin,
      comentario: row.comentario || '',
      estado: row.estado === 'cancelada' ? 'cancelada' : row.estado === 'solicitada' ? 'solicitada' : 'aprobada',
    })
    setEditingRequestId(row.id)
    setManualOpen(true)
  }, [])

  const saveManualRequest = useCallback(async () => {
    const totalDias = requestedDays(manualDraft.fecha_inicio, manualDraft.fecha_fin)
    if (!manualDraft.dni || !manualDraft.trabajador_nombre) {
      toast.error('Selecciona un trabajador')
      return
    }
    if (!manualDraft.fecha_inicio || !manualDraft.fecha_fin) {
      toast.error('Completa el rango de fechas')
      return
    }
    if (totalDias <= 0) {
      toast.error('El rango de fechas no es valido')
      return
    }

    setManualSaving(true)
    const payload = {
      dni: manualDraft.dni,
      trabajador_nombre: manualDraft.trabajador_nombre,
      area: manualDraft.area || null,
      fecha_inicio: manualDraft.fecha_inicio,
      fecha_fin: manualDraft.fecha_fin,
      dias_solicitados: totalDias,
      comentario: manualDraft.comentario.trim() || (editingRequestId ? 'Actualizado por RRHH' : 'Registro manual RRHH'),
      estado: manualDraft.estado,
    }
    const { error } = editingRequestId
      ? await supabase.from('vacaciones_solicitudes').update(payload).eq('id', editingRequestId)
      : await supabase.from('vacaciones_solicitudes').insert(payload)
    setManualSaving(false)

    if (error) {
      toast.error(error.message)
      return
    }

    toast.success(editingRequestId ? 'Solicitud de vacaciones actualizada' : manualDraft.estado === 'aprobada' ? 'Vacaciones registradas y aprobadas' : 'Solicitud manual registrada')
    setManualOpen(false)
    setManualDraft(blankManualRequestDraft())
    setEditingRequestId(null)
    void fetchAll()
  }, [editingRequestId, fetchAll, manualDraft])

  const saveEditor = useCallback(async () => {
    if (!editorDraft.dni.trim() || !editorDraft.trabajador_nombre.trim() || !editorDraft.area.trim() || !editorDraft.cargo.trim()) {
      toast.error('Completa DNI, trabajador, categoria y cargo')
      return
    }

    setEditorSaving(true)
    const profileDni = editorDraft.dni.trim().toUpperCase()
    const profileName = editorDraft.trabajador_nombre.trim().toUpperCase()
    const profileArea = editorDraft.area.trim().toUpperCase()

    const { data: existingProfile, error: profileFetchError } = await supabase
      .from('fotocheck_perfiles')
      .select('dni, foto_url')
      .eq('dni', profileDni)
      .maybeSingle()

    if (profileFetchError) {
      setEditorSaving(false)
      toast.error(profileFetchError.message)
      return
    }

    const profileMutation = existingProfile
      ? await supabase
          .from('fotocheck_perfiles')
          .update({
            nombres_completos: profileName,
            area: profileArea,
          })
          .eq('dni', profileDni)
      : await supabase
          .from('fotocheck_perfiles')
          .insert({
            dni: profileDni,
            nombres_completos: profileName,
            area: profileArea,
            foto_url: '',
          })

    if (profileMutation.error) {
      setEditorSaving(false)
      toast.error(profileMutation.error.message)
      return
    }

    const payload = {
      dni: profileDni,
      trabajador_nombre: profileName,
      area: profileArea,
      cargo: editorDraft.cargo.trim().toUpperCase(),
      codigo_excel: editorDraft.codigo_excel.trim().toUpperCase() || null,
      periodo: activeYear,
      saldo_arrastre: num(editorDraft.saldo_arrastre),
      dias_extra: 0,
      gozados_ene: 0,
      gozados_feb: 0,
      gozados_mar: 0,
      gozados_abr: 0,
      gozados_may: 0,
      gozados_jun: 0,
      gozados_jul: 0,
      gozados_ago: 0,
      gozados_set: 0,
      gozados_oct: 0,
      gozados_nov: 0,
      gozados_dic: 0,
      total_gozados: 0,
      dias_pendientes: num(editorDraft.dias_pendientes),
      fecha_vencimiento: editorDraft.fecha_vencimiento || null,
      vacaciones_por_vencer: num(editorDraft.vacaciones_por_vencer),
      vacaciones_pendientes_periodo: num(editorDraft.dias_pendientes),
    }

    const { error } = editorDraft.id
      ? await supabase.from('vacaciones_saldos').update({
          dni: payload.dni,
          trabajador_nombre: payload.trabajador_nombre,
          area: payload.area,
          cargo: payload.cargo,
          codigo_excel: payload.codigo_excel,
          saldo_arrastre: payload.saldo_arrastre,
          dias_pendientes: payload.dias_pendientes,
          fecha_vencimiento: payload.fecha_vencimiento,
          vacaciones_por_vencer: payload.vacaciones_por_vencer,
          vacaciones_pendientes_periodo: payload.vacaciones_pendientes_periodo,
        }).eq('id', editorDraft.id)
      : await supabase.from('vacaciones_saldos').insert(payload)

    setEditorSaving(false)

    if (error) {
      toast.error(error.message)
      return
    }

    toast.success(editorDraft.id ? 'Trabajador actualizado' : 'Trabajador agregado a vacaciones')
    setEditorOpen(false)
    setEditorDraft(blankDraft())
    void fetchAll()
  }, [activeYear, editorDraft, fetchAll])

  const confirmDeleteWorker = useCallback(async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const { error } = await supabase.from('vacaciones_saldos').delete().eq('id', deleteTarget.id)
    setDeleting(false)
    if (error) {
      toast.error(error.message)
      return
    }
    setBalances((prev) => prev.filter((row) => row.id !== deleteTarget.id))
    toast.success(`${deleteTarget.trabajador_nombre} fue eliminado de la tabla`)
    setDeleteTarget(null)
    void fetchAll()
  }, [deleteTarget, fetchAll])

  if (!mounted) return <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950"><Loader2 className="animate-spin text-blue-600" size={28} /></div>

  const anios = Array.from(new Set([currentYear, ...years])).sort((a, b) => b - a)
  const vuelven = resumen.deVacaciones.map((r) => sinPunto(format(asDate(sumarDias(r.fecha_fin.slice(0, 10), 1)), 'd MMM', { locale: es })))
  const celdaMes = (row: Balance, col: MonthCol, movil = false) => {
    const view = getMonthView(row, col)
    const pendiente = view.requests.some((r) => r.estado === 'solicitada')
    const alfa = Math.min(1, 0.25 + view.total / 20)
    const base = movil ? 'h-6 w-full rounded-md text-[11px]' : 'h-[26px] min-w-[26px] px-1.5 rounded-[7px] text-xs'
    const vacia = movil ? 'bg-slate-100 dark:bg-slate-800 text-transparent' : 'text-slate-300 dark:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'
    return (
      <button onClick={() => setDetail(buildMonthDetail(row, col, requestsYear))} aria-label={`${col.label}: ${view.total} días${pendiente ? ', con solicitud por aprobar' : ''}`}
        className={`${base} font-bold tabular-nums inline-flex items-center justify-center transition-transform hover:scale-110 ${pendiente ? 'border-[1.5px] border-dashed border-amber-500 text-amber-700 dark:text-amber-300' : view.total > 0 ? '' : vacia}`}
        style={view.total > 0 ? { background: `rgba(37,99,235,${alfa})`, color: alfa > 0.6 ? '#fff' : undefined } : undefined}>
        {view.total > 0 ? <span className={alfa > 0.6 ? '' : 'text-blue-700 dark:text-blue-100'}>{view.total}</span> : movil && !pendiente ? '0' : '·'}
      </button>
    )
  }
  const acciones = (row: Balance) => (
    <>
      <button onClick={() => openManualRequest(row)} aria-label={`Registrar vacaciones de ${nombrePropio(row.trabajador_nombre)}`} title="Registrar vacaciones" className={`${ACCION} text-blue-600 dark:text-blue-400`}><CalendarPlus size={14} /></button>
      <button onClick={() => openEditEditor(row)} aria-label={`Editar a ${nombrePropio(row.trabajador_nombre)}`} title="Editar trabajador" className={`${ACCION} text-slate-600 dark:text-slate-300`}><Pencil size={14} /></button>
      <button onClick={() => setDeleteTarget(row)} aria-label={`Quitar a ${nombrePropio(row.trabajador_nombre)} de la tabla`} title="Eliminar de la tabla" className={`${ACCION} text-red-600 dark:text-red-400`}><Trash2 size={14} /></button>
    </>
  )
  const venceCelda = (row: Balance) => {
    if (!row.fecha_vencimiento) return <span className="text-slate-400">—</span>
    const dias = differenceInCalendarDays(asDate(row.fecha_vencimiento), asDate(hoy))
    return (
      <span className="inline-flex flex-col items-center gap-0.5">
        <span className="text-[12.5px] text-slate-600 dark:text-slate-300 whitespace-nowrap">{sinPunto(format(asDate(row.fecha_vencimiento), 'd MMM yy', { locale: es }))}</span>
        {vencePronto(row) && <span className="h-[19px] px-1.5 rounded-full text-[10.5px] font-semibold text-amber-800 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/15 inline-flex items-center">en {dias} d</span>}
      </span>
    )
  }
  const chipCls = (on: boolean) => `h-7 px-2.5 rounded-full border text-xs font-semibold whitespace-nowrap transition-colors ${on ? 'bg-slate-900 border-slate-900 text-white dark:bg-white dark:border-white dark:text-slate-900' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}`
  const TH = 'px-1.5 py-2.5 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 whitespace-nowrap'
  const listaSolicitudes = tab === 'pendientes' ? pendientes : recientes

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white transition-colors duration-300">
      <Toaster position="top-center" richColors />
      <MonthModal
        detail={detail}
        onClose={() => setDetail(null)}
        onAddManual={openManualRequest}
        onEditRequest={openEditRequest}
        onDeleteRequest={setDeleteRequestTarget}
        onClearImported={clearImportedMonth}
        clearingImported={Boolean(detail && clearingMonthKey === monthDetailKey(detail.row, detail.col))}
      />
      <EditorModal
        open={editorOpen}
        draft={editorDraft}
        setDraft={setEditorDraft}
        onClose={() => setEditorOpen(false)}
        onSave={() => void saveEditor()}
        saving={editorSaving}
        isEdit={Boolean(editorDraft.id)}
        areaSuggestions={areaSuggestions}
      />
      <ManualRequestModal
        open={manualOpen}
        draft={manualDraft}
        setDraft={setManualDraft}
        onClose={() => { setManualOpen(false); setEditingRequestId(null); setManualDraft(blankManualRequestDraft()) }}
        onSave={() => void saveManualRequest()}
        saving={manualSaving}
        isEdit={Boolean(editingRequestId)}
        onDelete={() => {
          const row = requests.find((r) => r.id === editingRequestId)
          if (!row) return
          setManualOpen(false)
          setEditingRequestId(null)
          setManualDraft(blankManualRequestDraft())
          setDeleteRequestTarget(row)
        }}
      />
      <DeleteWorkerModal
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteWorker()}
        deleting={deleting}
      />
      <DeleteRequestModal
        target={deleteRequestTarget}
        onClose={() => setDeleteRequestTarget(null)}
        onConfirm={() => void confirmDeleteRequest()}
        deleting={deletingRequest}
      />

      <header className="sticky top-0 z-40 bg-slate-50/85 dark:bg-slate-950/85 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/70">
        <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-7 py-3 sm:py-4 flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="min-w-0 pl-12 lg:pl-0 flex-1 sm:flex-none order-1">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight flex items-center gap-2">Vacaciones {loading && balances.length > 0 && <Loader2 size={16} className="animate-spin text-slate-400" aria-label="Actualizando" />}</h1>
            <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 truncate">Periodo {activeYear} · {balancesYear.length} trabajadores en {Object.keys(groupedAll).length} áreas · <span className="text-emerald-700 dark:text-emerald-400 font-semibold">● en vivo</span></p>
          </div>
          <div className="basis-full h-0 order-3 sm:hidden" aria-hidden="true" />
          <div role="radiogroup" aria-label="Año" className="order-4 sm:order-2 inline-flex bg-slate-100 dark:bg-slate-800 rounded-xl p-[3px] gap-0.5 overflow-x-auto max-w-full">
            {anios.map((year) => (
              <button key={year} role="radio" aria-checked={year === activeYear} onClick={() => router.push(year === currentYear ? '/vacaciones' : `/vacaciones?year=${year}`)}
                className={`h-[34px] px-3 rounded-[9px] text-[13px] font-semibold whitespace-nowrap transition-colors ${year === activeYear ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-[0_1px_3px_rgba(15,23,42,0.1)]' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}>
                {year < (years[0] ?? currentYear) ? `Archivo ${year}` : year}
              </button>
            ))}
          </div>
          <div className="order-5 sm:order-3 ml-auto flex items-center gap-2">
            <Link href="/vacaciones/historico" className={BTN} aria-label="Histórico"><Archive size={15} /><span className="hidden md:inline">Histórico</span></Link>
            <button onClick={openNewEditor} className={BTN} aria-label="Nuevo trabajador"><UserPlus size={15} /><span className="hidden md:inline">Nuevo trabajador</span></button>
          </div>
          <div className="order-2 sm:order-4 flex items-center gap-2">
            <button onClick={() => void fetchAll()} aria-label="Actualizar" title="Actualizar" className={`${ICON_BTN} hidden sm:flex`}><RefreshCw size={17} className={loading ? 'animate-spin' : ''} /></button>
            <button onClick={toggleTheme} aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} className={ICON_BTN}>{isDark ? <Sun size={18} /> : <Moon size={18} />}</button>
            <button onClick={exportExcel} disabled={exporting || !balancesYear.length} aria-label="Exportar Excel de vacaciones" className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 transition-colors">
              {exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}<span className="hidden sm:inline">Exportar Excel</span>
            </button>
          </div>
        </div>
      </header>

      <main className="@container max-w-[1800px] mx-auto w-full px-4 sm:px-6 lg:px-7 py-5 flex flex-col gap-4">
        {/* Números del periodo */}
        <div className="grid grid-cols-2 @min-[760px]:grid-cols-3 @min-[1150px]:grid-cols-5 gap-3">
          <Kpi label="Por aprobar" tono={pendientes.length ? 'ambar' : undefined} onClick={irASolicitudes}
            derecha={<Clock size={18} className={pendientes.length ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'} />}
            sub={resumen.masAntigua ? `La más antigua, ${haceTexto(resumen.masAntigua)} →` : 'Todo al día'}>
            <Numero valor={pendientes.length} />
          </Kpi>
          <Kpi label="De vacaciones hoy" sub={!vuelven.length ? 'Nadie está de vacaciones hoy' : vuelven.length === 1 ? `Vuelve el ${vuelven[0]}` : `Vuelven el ${vuelven.slice(0, 2).join(' y el ')}${vuelven.length > 2 ? '…' : ''}`}
            derecha={<div className="flex">{resumen.deVacaciones.slice(0, 3).map((r, i) => <span key={r.id} className={`rounded-full ring-2 ring-white dark:ring-slate-900 ${i ? '-ml-2' : ''}`}><Iniciales texto={getInitials(r.trabajador_nombre)} dni={r.dni} size={26} /></span>)}</div>}>
            <Numero valor={resumen.deVacaciones.length} />
          </Kpi>
          <Kpi label="Salen en 30 días" sub={resumen.salen.length ? `${resumen.salenAprobadas} aprobadas · ${resumen.salen.length - resumen.salenAprobadas} por aprobar` : 'Nadie sale pronto'}>
            <Numero valor={resumen.salen.length} />
          </Kpi>
          <Kpi label={`Días gozados ${activeYear}`} sub={resumen.gozados ? `${MESES_LARGO[resumen.mejorMes]}, el mes con más` : 'Aún nadie gozó vacaciones'}>
            <div className="flex items-end justify-between gap-3">
              <Numero valor={resumen.gozados} />
              <div className="hidden @min-[480px]:flex items-end gap-[2px] h-[30px] w-24 shrink-0" aria-hidden="true">
                {resumen.porMes.map((v, i) => (
                  <motion.span key={i} className="flex-1 rounded-[2px] bg-blue-600" style={{ height: `${Math.max(8, (v / Math.max(1, ...resumen.porMes)) * 100)}%`, opacity: i === mesActual ? 1 : 0.4, originY: 1 }}
                    initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.4, ease: EASE, delay: i * 0.03 }} />
                ))}
              </div>
            </div>
          </Kpi>
          <div className="col-span-2 @min-[760px]:col-span-1 grid">
            <Kpi label="Saldo por gozar" sub={resumen.vencen ? `${resumen.vencen} ${resumen.vencen === 1 ? 'persona vence' : 'personas vencen'} antes del ${sinPunto(format(asDate(resumen.limite), 'd MMM', { locale: es }))}` : 'Nada vence en los próximos 45 días'}
              derecha={resumen.porVencer > 0 ? <span className="inline-flex items-center gap-1 h-[22px] px-2 rounded-full text-[11px] font-bold text-amber-800 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/15 whitespace-nowrap"><AlertTriangle size={12} />{resumen.porVencer} por vencer</span> : null}>
              <Numero valor={resumen.saldo} /><span className="text-[15px] font-semibold text-slate-500 ml-1">días</span>
            </Kpi>
          </div>
        </div>

        {/* Quién sale + solicitudes */}
        <div className="grid gap-3 @min-[1000px]:grid-cols-[minmax(0,1fr)_380px] items-stretch">
          <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease: EASE }} className={`${CARD} p-4 sm:p-5 flex flex-col gap-3.5 min-w-0 @min-[1000px]:min-h-[440px]`}>
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div><h2 className="text-[15px] font-bold">¿Quién sale?</h2><p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Próximas semanas · aprobadas y por aprobar</p></div>
              <div className="flex gap-3 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
                <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-2.5 rounded-[3px] bg-blue-600" />Aprobada</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-2.5 rounded-[3px] bg-amber-500/20 border-[1.5px] border-dashed border-amber-500" />Por aprobar</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-2.5 rounded-[3px] bg-teal-500/20" />Feriado</span>
              </div>
            </div>
            <QuienSale salidas={salidas} feriados={feriados} hoy={hoy} />
          </motion.section>

          <section ref={solicitudesRef} className={`${CARD} order-first @min-[1000px]:order-none flex flex-col overflow-hidden scroll-mt-24 @min-[1000px]:relative @min-[1000px]:min-h-[440px]`}>
            <div className="@min-[1000px]:absolute @min-[1000px]:inset-0 flex flex-col min-h-0">
              <div className="px-4 sm:px-5 pt-4 pb-3 flex flex-col gap-2.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-[15px] font-bold">Solicitudes</h2>
                <div role="tablist" aria-label="Solicitudes" className="inline-flex self-start bg-slate-100 dark:bg-slate-800 rounded-xl p-[3px] gap-0.5">
                  {([['pendientes', 'Por aprobar', pendientes.length], ['recientes', 'Recientes', null]] as const).map(([id, label, n]) => (
                    <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                      className={`h-8 px-3 rounded-[9px] text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors ${tab === id ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-[0_1px_3px_rgba(15,23,42,0.1)]' : 'text-slate-600 dark:text-slate-400'}`}>
                      {label}{n != null && <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center ${n ? 'bg-amber-500 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500'}`}>{n}</span>}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-2.5 max-h-[640px] @min-[1000px]:max-h-none">
                {listaSolicitudes.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 text-center py-9 px-4">
                    <span className={`w-12 h-12 rounded-[14px] flex items-center justify-center ${tab === 'pendientes' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'}`}>{tab === 'pendientes' ? <Check size={24} /> : <CalendarDays size={22} />}</span>
                    <p className="font-bold">{tab === 'pendientes' ? 'Todo al día' : 'Sin movimientos'}</p>
                    <p className="text-[13px] text-slate-500 dark:text-slate-400">{tab === 'pendientes' ? 'No hay solicitudes por aprobar. Las nuevas aparecen aquí al instante.' : `No hay solicitudes resueltas en ${activeYear}.`}</p>
                  </div>
                ) : (
                  <AnimatePresence initial={false} mode="popLayout">
                    {listaSolicitudes.map((item) => (
                      <TarjetaSolicitud key={item.id} item={item} saldo={saldoPorDni.get(item.dni) ?? null} cruce={item.estado === 'solicitada' ? cruceDe(item) : null}
                        resolviendo={resolvingId === item.id} onAprobar={() => void resolveRequest(item, 'aprobada')} onRechazar={() => void resolveRequest(item, 'cancelada')}
                        onEditar={() => openEditRequest(item)} onEliminar={() => setDeleteRequestTarget(item)} />
                    ))}
                  </AnimatePresence>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Control anual (la tabla de siempre) */}
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease: EASE, delay: 0.08 }} className={`${CARD} overflow-hidden`}>
          <div className="p-4 sm:p-5 flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div><h2 className="text-[15px] font-bold">Control anual {activeYear}</h2><p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Días gozados por mes · toca un mes para ver o registrar</p></div>
              <div className="hidden md:flex gap-3 items-center text-xs text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5"><span className="h-[18px] min-w-[18px] rounded-[5px] bg-blue-600/50 text-white text-[10px] font-bold inline-flex items-center justify-center">5</span>gozados</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-[18px] min-w-[18px] rounded-[5px] border-[1.5px] border-dashed border-amber-500 text-amber-700 dark:text-amber-300 text-[10px] font-bold inline-flex items-center justify-center">·</span>por aprobar</span>
                {mesActual >= 0 && <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-3.5 rounded bg-blue-50 dark:bg-blue-500/15" />mes actual</span>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="w-full sm:w-72 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center gap-2 px-3 text-sm">
                <Search size={16} className="text-slate-400 shrink-0" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nombre, cargo o DNI" aria-label="Buscar trabajador" className="bg-transparent outline-none flex-1 min-w-0 placeholder:text-slate-400" />
              </label>
              <label className={`${BTN} relative grow sm:grow-0`}>
                <Filter size={15} className="text-slate-500" />
                <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Área" className="appearance-none bg-transparent outline-none pr-5 cursor-pointer flex-1 sm:flex-none sm:max-w-[200px] truncate">
                  {areas.map((item) => <option key={item} value={item}>{item === 'TODAS' ? 'Todas las áreas' : nombrePropio(item)}</option>)}
                </select>
                <ChevronDown size={14} className="absolute right-3 pointer-events-none text-slate-400" />
              </label>
              <div className="flex gap-1.5 overflow-x-auto max-w-full">
                <button onClick={() => setChip('todos')} aria-pressed={chip === 'todos'} className={chipCls(chip === 'todos')}>Todos</button>
                <button onClick={() => setChip(chip === 'vencen' ? 'todos' : 'vencen')} aria-pressed={chip === 'vencen'} className={chipCls(chip === 'vencen')}>Vencen pronto <span className="opacity-70 tabular-nums">{conteoChips.vencen}</span></button>
                <button onClick={() => setChip(chip === 'saldo' ? 'todos' : 'saldo')} aria-pressed={chip === 'saldo'} className={chipCls(chip === 'saldo')}>Saldo alto (60+) <span className="opacity-70 tabular-nums">{conteoChips.saldo}</span></button>
              </div>
              <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">{totalFilas} {totalFilas === 1 ? 'persona' : 'personas'}</span>
            </div>
          </div>

          {loading && !balances.length ? (
            <div className="p-5 flex flex-col gap-2.5 animate-pulse" aria-label="Cargando">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
          ) : !balancesYear.length ? (
            <div className="flex flex-col items-center gap-2 text-center py-14 px-6">
              <span className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center"><CalendarDays size={22} /></span>
              <p className="font-bold">No hay saldos para {activeYear}</p>
              <p className="text-[13px] text-slate-500 dark:text-slate-400">Agrega trabajadores para empezar el control del año.</p>
              <button onClick={openNewEditor} className={BTN}><UserPlus size={15} /> Nuevo trabajador</button>
            </div>
          ) : !totalFilas ? (
            <div className="flex flex-col items-center gap-2 text-center py-14 px-6">
              <span className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center"><Search size={22} /></span>
              <p className="font-bold">Nadie coincide{query.trim() ? ` con «${query.trim()}»` : ''}</p>
              <p className="text-[13px] text-slate-500 dark:text-slate-400">Prueba con el DNI o quita los filtros.</p>
              <button onClick={() => { setQuery(''); setArea('TODAS'); setChip('todos') }} className={BTN}>Limpiar filtros</button>
            </div>
          ) : (
            <>
              {/* Escritorio: la tabla */}
              <div className="hidden lg:block max-h-[75vh] overflow-auto">
                <table className="w-full border-collapse text-[13px] tabular-nums">
                  <thead className="sticky top-0 z-20">
                    <tr className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      <th className={`${TH} w-10 hidden @min-[1200px]:table-cell`}>#</th>
                      <th className={`${TH} sticky left-0 z-10 text-left min-w-[220px]`}>Empleado</th>
                      <th className={TH}>Saldo {activeYear - 1}</th>
                      {months.map((col) => <th key={col.key} className={`px-1 py-2.5 border-b border-slate-200 dark:border-slate-700 ${col.monthIndex === mesActual ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300' : 'bg-slate-50 dark:bg-slate-800'}`}>{col.label}</th>)}
                      {['Gozados', `Pend. ${activeYear - 1}`, 'Vence', 'Por vencer', `Pend. ${activeYear}`].map((t) => <th key={t} className={TH}>{t}</th>)}
                    </tr>
                  </thead>
                  {gruposControl.map(([groupName, rows]) => {
                    const cerrado = cerrados.has(groupName)
                    const totales = rows.reduce((acc, row) => { const d = derived(row); return { goz: acc.goz + d.gozados, pend: acc.pend + d.pendientesPeriodo } }, { goz: 0, pend: 0 })
                    return (
                      <tbody key={groupName}>
                        <tr>
                          <td colSpan={21} className="p-0 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800">
                            <button onClick={() => setCerrados((s) => { const n = new Set(s); if (n.has(groupName)) n.delete(groupName); else n.add(groupName); return n })} aria-expanded={!cerrado}
                              className="sticky left-0 w-max px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                              <ChevronDown size={14} className={`transition-transform ${cerrado ? '-rotate-90' : ''}`} />{nombrePropio(groupName)}
                              <span className="font-medium text-slate-500 dark:text-slate-400 ml-1.5">{rows.length} {rows.length === 1 ? 'persona' : 'personas'} · {totales.goz} días gozados · {totales.pend} por gozar</span>
                            </button>
                          </td>
                        </tr>
                        {!cerrado && rows.map((row) => {
                          const d = derived(row)
                          return (
                            <tr key={row.id} className="group border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                              <td className="px-1.5 py-2 text-center text-xs text-slate-400 hidden @min-[1200px]:table-cell">{row.codigo_excel || '—'}</td>
                              <td className="sticky left-0 z-[1] px-2 py-2 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 transition-colors max-w-[300px]">
                                <div className="relative flex items-center gap-2.5 min-w-0">
                                  <Iniciales texto={getInitials(row.trabajador_nombre)} dni={row.dni} size={32} />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate" title={nombrePropio(row.trabajador_nombre)}>{nombrePropio(row.trabajador_nombre)}</p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate" title={`${row.cargo || 'Sin cargo'} · ${row.dni}`}>{row.cargo ? nombrePropio(row.cargo) : 'Sin cargo'} · {row.dni}</p>
                                  </div>
                                  <div className="absolute right-0 top-1/2 -translate-y-1/2 pl-6 flex gap-1 bg-gradient-to-r from-transparent via-slate-50 to-slate-50 dark:via-slate-800 dark:to-slate-800 opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">{acciones(row)}</div>
                                </div>
                              </td>
                              <td className="px-1.5 py-2 text-center font-bold">{num(row.saldo_arrastre)}</td>
                              {months.map((col) => <td key={col.key} className={`px-0.5 py-2 text-center ${col.monthIndex === mesActual ? 'bg-blue-50/70 dark:bg-blue-500/10' : ''}`}>{celdaMes(row, col)}</td>)}
                              <td className="px-1.5 py-2 text-center">
                                <div className="inline-flex flex-col items-center gap-1"><b className="text-blue-700 dark:text-blue-300">{d.gozados}</b>
                                  <span className="w-9 h-[3px] rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><span className="block h-full bg-blue-600" style={{ width: `${Math.min(100, (d.gozados * 100) / Math.max(1, num(row.saldo_arrastre)))}%` }} /></span></div>
                              </td>
                              <td className="px-1.5 py-2 text-center font-semibold">{d.pendientesPrev}</td>
                              <td className="px-1.5 py-2 text-center">{venceCelda(row)}</td>
                              <td className="px-1.5 py-2 text-center font-bold text-amber-700 dark:text-amber-400">{d.porVencer}</td>
                              <td className="px-1.5 py-2 text-center"><span className={`inline-flex h-[26px] min-w-[34px] px-2 rounded-[7px] items-center justify-center font-bold ${d.pendientesPeriodo > 0 ? 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-500/15' : 'text-slate-500 bg-slate-100 dark:bg-slate-800'}`}>{d.pendientesPeriodo}</span></td>
                            </tr>
                          )
                        })}
                      </tbody>
                    )
                  })}
                </table>
              </div>

              {/* Celular y tablet: tarjetas con los 12 meses */}
              <div className="lg:hidden">
                {gruposControl.map(([groupName, rows]) => (
                  <div key={groupName}>
                    <p className="px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800">{nombrePropio(groupName)} <span className="font-medium text-slate-500">· {rows.length} {rows.length === 1 ? 'persona' : 'personas'}</span></p>
                    {rows.map((row) => {
                      const d = derived(row)
                      return (
                        <div key={row.id} className="px-4 py-3 border-b border-slate-100 dark:border-slate-800/70 flex flex-col gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Iniciales texto={getInitials(row.trabajador_nombre)} dni={row.dni} size={34} />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold truncate">{nombrePropio(row.trabajador_nombre)}</p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{row.cargo ? nombrePropio(row.cargo) : 'Sin cargo'} · saldo {activeYear - 1}: {num(row.saldo_arrastre)}</p>
                            </div>
                            <div className="text-right shrink-0"><p className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">{d.pendientesPeriodo}</p><p className="text-[11px] text-slate-500">por gozar</p></div>
                          </div>
                          <div className="grid grid-cols-12 gap-[3px]">
                            {months.map((col) => (
                              <div key={col.key} className="flex flex-col items-center gap-0.5 min-w-0">
                                <span className={`text-[9.5px] ${col.monthIndex === mesActual ? 'font-bold text-blue-700 dark:text-blue-300' : 'text-slate-400'}`}>{MES_LETRA[col.monthIndex]}</span>
                                {celdaMes(row, col, true)}
                              </div>
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {vencePronto(row) && <span className="inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-semibold text-amber-800 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/15"><AlertTriangle size={12} />Vence {sinPunto(format(asDate(row.fecha_vencimiento!), 'd MMM', { locale: es }))} · {d.porVencer} días</span>}
                            <div className="ml-auto flex gap-1">{acciones(row)}</div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            </>
          )}
        </motion.section>
      </main>
    </div>
    </MotionConfig>
  )
}

export default function VacacionesPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950"><Loader2 className="animate-spin text-blue-600" size={28} /></div>}>
      <VacacionesPageContent />
    </Suspense>
  )
}
