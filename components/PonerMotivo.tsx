'use client'
// Ventana «Poner motivo»: por qué alguien no marcó (vacaciones, descanso médico, licencia, permiso u otro).
import { useEffect, useId, useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, Clock, IdCard, Info, Loader2, Palmtree, Stethoscope, Tag, X, type LucideIcon } from 'lucide-react'
import { buscarCruce, diasEntre, guardarMotivo, vuelveEl, type Persona, type TipoMotivo } from '@/utils/motivos'
import { getInitials, nombrePropio } from '@/utils/texto'

const EASE = [0.23, 1, 0.32, 1] as const

export const MOTIVO_UI: Record<TipoMotivo, { label: string; Icon: LucideIcon; cls: string; sel: string; info: string }> = {
  VACACIONES: { label: 'Vacaciones', Icon: Palmtree, cls: 'text-cyan-700 bg-cyan-50 dark:text-cyan-300 dark:bg-cyan-500/15', sel: 'border-cyan-500 bg-cyan-50/70 dark:bg-cyan-500/10',
    info: 'Se guarda como vacaciones aprobadas y se descuenta de su saldo. La ves también en Vacaciones.' },
  'DESCANSO MEDICO': { label: 'Descanso médico', Icon: Stethoscope, cls: 'text-fuchsia-700 bg-fuchsia-50 dark:text-fuchsia-300 dark:bg-fuchsia-500/15', sel: 'border-fuchsia-500 bg-fuchsia-50/70 dark:bg-fuchsia-500/10',
    info: 'Se guarda como descanso médico en los días laborables del rango.' },
  LICENCIA_CON_GOCE: { label: 'Licencia con goce', Icon: IdCard, cls: 'text-indigo-700 bg-indigo-50 dark:text-indigo-300 dark:bg-indigo-500/15', sel: 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/10',
    info: 'Esos días no cuentan como falta. Sale en la pestaña Licencia y en el Excel.' },
  LICENCIA_SIN_GOCE: { label: 'Licencia sin goce', Icon: IdCard, cls: 'text-indigo-700 bg-indigo-50 dark:text-indigo-300 dark:bg-indigo-500/15', sel: 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/10',
    info: 'Esos días no cuentan como falta. Sale en la pestaña Licencia y en el Excel.' },
  PERMISO: { label: 'Permiso', Icon: Clock, cls: 'text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/15', sel: 'border-amber-500 bg-amber-50/70 dark:bg-amber-500/10',
    info: 'Esos días no cuentan como falta.' },
  OTRO: { label: 'Otro motivo', Icon: Tag, cls: 'text-slate-700 bg-slate-100 dark:text-slate-200 dark:bg-slate-800', sel: 'border-slate-500 bg-slate-50 dark:bg-slate-800/60',
    info: 'Esos días no cuentan como falta. Escribe el motivo.' },
}

/** Ícono por estado del día (para las filas de la lista). */
export const ICONO_ESTADO: Record<string, LucideIcon> = {
  VACACIONES: Palmtree, 'DESCANSO MEDICO': Stethoscope, LICENCIA: IdCard, PERMISO: Clock, 'OTRO MOTIVO': Tag,
}

const ORDEN: TipoMotivo[] = ['VACACIONES', 'DESCANSO MEDICO', 'LICENCIA_CON_GOCE', 'LICENCIA_SIN_GOCE', 'PERMISO', 'OTRO']
const INPUT = 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/40 px-3 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 tabular-nums'

export default function PonerMotivo({ persona, hoy, onCerrar, onGuardado }: {
  persona: Persona; hoy: string; onCerrar: () => void; onGuardado: (mensaje: string) => void
}) {
  const [tipo, setTipo] = useState<TipoMotivo | null>(null)
  const [desde, setDesde] = useState(hoy)
  const [hasta, setHasta] = useState(hoy)
  const [comentario, setComentario] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cruce, setCruce] = useState<string | null>(null)
  const titulo = useId()
  const fechasOk = !!desde && !!hasta && desde <= hasta
  const faltaTexto = tipo === 'OTRO' && !comentario.trim()

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !guardando) onCerrar() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [guardando, onCerrar])

  // Aviso (no bloquea) si ya tiene vacaciones, licencia o descanso en esas fechas.
  useEffect(() => {
    if (!fechasOk) return
    let vivo = true
    const t = setTimeout(() => { buscarCruce(persona.dni, desde, hasta).then(c => { if (vivo) setCruce(c) }).catch(() => {}) }, 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [persona.dni, desde, hasta, fechasOk])

  const guardar = async () => {
    if (!tipo) return
    if (faltaTexto) { setError('Escribe el motivo para guardar.'); return }
    setGuardando(true); setError(null)
    try {
      onGuardado(await guardarMotivo(persona, tipo, desde, hasta, comentario))
    } catch (e) {
      setError(e instanceof Error ? e.message : (e as { message?: string })?.message || 'No se pudo guardar. Revisa tu conexión.')
      setGuardando(false)
    }
  }

  const n = fechasOk ? diasEntre(desde, hasta) : 0
  const resumenFechas = !fechasOk ? '«Hasta» no puede ser antes de «Desde».'
    : `${n === 1 ? (desde === hoy ? 'Solo hoy' : '1 día') : `${n} días`} · ${vuelveEl(hasta, hoy)}`

  return (
    <motion.div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50 backdrop-blur-sm"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
      onClick={() => { if (!guardando) onCerrar() }}>
      <motion.div role="dialog" aria-modal="true" aria-labelledby={titulo} onClick={e => e.stopPropagation()}
        initial={{ y: 28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }} transition={{ duration: 0.26, ease: EASE }}
        className="w-full sm:max-w-[560px] max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-4 sm:p-[22px] pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-4">
        <span className="sm:hidden self-center w-10 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 -mt-1" aria-hidden />
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-blue-600 dark:text-blue-400">Sin marcar hoy</p>
            <h3 id={titulo} className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">Poner motivo</h3>
          </div>
          <button onClick={onCerrar} disabled={guardando} aria-label="Cerrar"
            className="w-10 h-10 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800"><X size={16} /></button>
        </div>

        <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 min-w-0">
          <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 flex items-center justify-center text-sm font-bold bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
            {persona.foto_url ? <img src={persona.foto_url} alt="" className="w-full h-full object-cover" /> : getInitials(persona.nombres_completos)}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{nombrePropio(persona.nombres_completos)}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">DNI {persona.dni} · {nombrePropio(persona.area ?? '')}</p>
          </div>
        </div>

        <div>
          <p id={`${titulo}-tipo`} className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">¿Por qué no marcó?</p>
          <div role="radiogroup" aria-labelledby={`${titulo}-tipo`} className="grid grid-cols-3 gap-2">
            {ORDEN.map(t => {
              const u = MOTIVO_UI[t], on = tipo === t
              return (
                <button key={t} role="radio" aria-checked={on} onClick={() => { setTipo(t); setError(null) }}
                  className={`text-left rounded-2xl border-[1.5px] p-2.5 sm:p-3 flex flex-col gap-2 text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white transition-colors ${on ? u.sel : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'}`}>
                  <span className={`w-8 h-8 rounded-[10px] flex items-center justify-center ${u.cls}`}><u.Icon size={16} /></span>
                  {u.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Desde
            <input type="date" value={desde} onChange={e => { setDesde(e.target.value); if (e.target.value > hasta) setHasta(e.target.value) }} className={`${INPUT} h-11 mt-1.5`} />
          </label>
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Hasta
            <input type="date" value={hasta} min={desde} onChange={e => setHasta(e.target.value)} className={`${INPUT} h-11 mt-1.5`} />
          </label>
        </div>
        <p className={`text-xs -mt-2 ${fechasOk ? 'text-slate-500 dark:text-slate-400' : 'text-red-600 font-semibold'}`}>{resumenFechas}</p>

        <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
          Comentario {tipo !== 'OTRO' && <span className="font-medium text-slate-400">(opcional)</span>}
          <textarea value={comentario} onChange={e => { setComentario(e.target.value); setError(null) }} rows={2} maxLength={300}
            placeholder="Ej. paternidad, duelo, trámite, capacitación…" aria-invalid={!!error && faltaTexto}
            className={`${INPUT} mt-1.5 py-2.5 resize-none font-normal ${error && faltaTexto ? 'border-red-500' : ''}`} />
        </label>

        {fechasOk && cruce && (
          <div className="flex gap-2.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-[13px] font-semibold">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" /><span>{cruce} Puedes guardar igual.</span>
          </div>
        )}
        {tipo && (
          <div className="flex gap-2.5 p-3 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-800 dark:text-blue-300 text-[13px]">
            <Info size={16} className="shrink-0 mt-0.5" /><span>{MOTIVO_UI[tipo].info}</span>
          </div>
        )}
        {error && <p role="alert" className="text-[13px] font-semibold text-red-600 dark:text-red-400">{error}</p>}

        <div className="grid grid-cols-[1fr_2fr] sm:flex sm:justify-end gap-2.5">
          <button onClick={onCerrar} disabled={guardando} className="h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Cancelar</button>
          <button onClick={guardar} disabled={!tipo || !fechasOk || guardando}
            className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-45 disabled:pointer-events-none">
            {guardando && <Loader2 size={16} className="animate-spin" />}{guardando ? 'Guardando…' : 'Guardar motivo'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}
