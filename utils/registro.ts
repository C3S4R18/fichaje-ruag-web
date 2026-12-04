// Registro y recuperación del fotocheck (mismas reglas que la app Android: data/Registro.kt).

export const AREAS_REGISTRO = ['Operaciones/Proyectos', 'Presupuesto', 'Contabilidad', 'Ssoma', 'Rrhh', 'Logística', 'Finanzas', 'Área comercial', 'Software', 'Mantenimiento', 'Almacén']
export const EMPRESAS_REGISTRO = ['RUAG', 'ARUG', 'CG']
export const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
export const INTENTOS_RECUPERAR = 3

export const dniValido = (dni: string) => /^\d{8}$/.test(dni)

/** Nombre y al menos un apellido. */
export const nombreValido = (nombre: string) => nombre.trim().split(/\s+/).filter((p) => p.length >= 2).length >= 2

/** «JORGAN CÉSAR NEYRA CUMPA» → «J*** N*** C***» (primer nombre y los dos últimos apellidos). */
export function enmascararNombre(nombre: string): string {
  const p = nombre.trim().split(/\s+/).filter(Boolean)
  const elegidas = p.length <= 3 ? p : [p[0], ...p.slice(-2)]
  return elegidas.map((w) => w[0].toUpperCase() + '***').join(' ')
}

/** ¿El día y mes coinciden con el cumpleaños guardado («yyyy-MM-dd» o «dd/MM/yyyy»)? null = no tiene cumpleaños. */
export function cumpleCoincide(guardado: string | null | undefined, dia: number, mes: number): boolean | null {
  const g = (guardado ?? '').trim()
  let m: number, d: number
  const iso = g.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  const lat = g.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (iso) { m = Number(iso[2]); d = Number(iso[3]) } else if (lat) { m = Number(lat[2]); d = Number(lat[1]) } else return null
  return m === mes && d === dia
}
