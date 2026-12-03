'use client'
// «Hay una versión nueva · Actualizar»: compara la versión con la que se cargó la página con la que está en línea.
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Sparkles } from 'lucide-react'

const MIA = process.env.NEXT_PUBLIC_VERSION_APP

export default function AvisoVersion() {
  const [hayNueva, setHayNueva] = useState(false)
  useEffect(() => {
    if (!MIA || MIA === 'dev') return
    const revisar = () => {
      if (document.visibilityState !== 'visible') return
      fetch('/api/version', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null))
        .then(d => { if (d?.version && d.version !== MIA) setHayNueva(true) }).catch(() => {})
    }
    const t = window.setInterval(revisar, 5 * 60_000)
    document.addEventListener('visibilitychange', revisar)
    revisar()
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', revisar) }
  }, [])
  return (
    <AnimatePresence>
      {hayNueva && (
        <motion.div role="status" className="fixed inset-x-0 z-[90] flex justify-center px-4 pointer-events-none" style={{ bottom: 'calc(env(safe-area-inset-bottom) + 16px)' }}
          initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} transition={{ duration: 0.26, ease: [0.23, 1, 0.32, 1] }}>
          <div className="pointer-events-auto w-full max-w-md flex items-center gap-3 rounded-[18px] pl-4 pr-3 py-3 text-white" style={{ background: '#0F172A', boxShadow: '0 12px 30px rgba(15,23,42,.25)' }}>
            <Sparkles size={18} color="#93C5FD" aria-hidden />
            <p className="flex-1 text-[13.5px] font-semibold">Hay una versión nueva</p>
            <button onClick={() => window.location.reload()} className="h-9 px-3.5 rounded-[11px] text-[13px] font-bold" style={{ background: '#2563EB' }}>Actualizar</button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
