// Nombres para mostrar (en la base quedan en mayúsculas). Lo usan el inicio y Analítica.

export const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'van', 'von'])

export function getInitials(name: string) {
  if (!name) return '??'
  const w = name.trim().split(' ').filter(p => p && !PARTICULAS.has(p.toLowerCase()))
  if (!w.length) return '??'
  return w.length === 1 ? w[0].substring(0, 2).toUpperCase() : (w[0][0] + w[1][0]).toUpperCase()
}

/** «MARÍA DE LOS ÁNGELES» → «María de los Ángeles». Solo para mostrar: en la base queda igual. */
export function nombrePropio(nombre?: string | null) {
  const cap = (w: string) => w.replace(/(^|[-/])([a-zà-ÿ])/g, (_m, d: string, c: string) => d + c.toUpperCase())
  return String(nombre ?? '').toLowerCase().split(/\s+/).filter(Boolean)
    .map((w, i) => (i > 0 && PARTICULAS.has(w) ? w : cap(w))).join(' ')
}
