'use client'
// Piezas de animación compartidas por Analítica y Vacaciones.
import { animate, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

export const EASE = [0.23, 1, 0.32, 1] as const

/** Ancho real del contenedor, para dibujar gráficas en píxeles (ignora 0 para no desmontarlas). */
export function useAncho<T extends HTMLElement>() {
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
export function Numero({ valor, formato = (n: number) => Math.round(n).toLocaleString('es-PE') }: { valor: number; formato?: (n: number) => string }) {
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

const AV_COLORES = [['#DBEAFE', '#1D4ED8'], ['#FCE7F3', '#BE185D'], ['#DCFCE7', '#15803D'], ['#FEF3C7', '#B45309'], ['#EDE9FE', '#6D28D9'], ['#E0F2FE', '#0369A1'], ['#FFE4E6', '#BE123C']]

/** Círculo con iniciales; el color sale del DNI para que cada persona tenga siempre el mismo. */
export function Iniciales({ texto, dni, size = 34 }: { texto: string; dni: string; size?: number }) {
  const [bg, fg] = AV_COLORES[Number(String(dni).replace(/\D/g, '').slice(-3) || 0) % AV_COLORES.length]
  return <span className="rounded-full shrink-0 flex items-center justify-center font-bold" style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.35)), background: bg, color: fg }}>{texto}</span>
}
