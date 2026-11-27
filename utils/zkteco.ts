/**
 * Lógica pura del reloj facial ZKTeco (protocolo ADMS / PUSH).
 * Sin imports para poder probarla con `node scripts/zkteco-check.mjs`.
 */

export type Marca = { pin: string; at: Date; status: string }
export type UltimoRegistro = { hora_ingreso: string; hora_salida: string | null } | null
export type Decision = 'ingreso' | 'salida' | 'duplicada' | 'ya-dentro' | 'salida-sin-ingreso' | 'fuera-de-rango'

/** Marcas a menos de esto del último evento se toman como repetidas (doble lectura, reenvío del equipo). */
export const VENTANA_DUPLICADO_MS = 2 * 60_000
/** Marcas más antiguas que esto no se registran (historial de pruebas guardado en el equipo). */
export const MAX_ANTIGUEDAD_MS = 24 * 60 * 60_000

/**
 * Cuerpo de `POST /iclock/cdata?table=ATTLOG`: una marca por línea,
 * `PIN \t yyyy-MM-dd HH:mm:ss \t Estado \t Verificación \t ...`.
 * shortcut: asume el reloj del equipo en hora de Lima (Perú, sin horario de verano); cambiar si se instala otro equipo fuera de Perú.
 */
export function parseAttlog(body: string): Marca[] {
  return body
    .split(/\r?\n/)
    .map((line) => line.split('\t').map((part) => part.trim()))
    .filter(([pin, fecha]) => pin && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(fecha ?? ''))
    .map(([pin, fecha, status]) => ({ pin, at: new Date(`${fecha.replace(' ', 'T')}-05:00`), status: status ?? '0' }))
}

/**
 * El equipo está en la entrada: cada marca es un ingreso, igual que el QR que reemplaza.
 * La salida sigue marcándose en la app, salvo que el trabajador elija "Salida" en el equipo (estado 1 o 5).
 */
export function decidirMarcacion(marca: Marca, ultimo: UltimoRegistro, ahora: Date = new Date()): Decision {
  const t = marca.at.getTime()
  if (Number.isNaN(t) || ahora.getTime() - t > MAX_ANTIGUEDAD_MS || t - ahora.getTime() > 10 * 60_000) return 'fuera-de-rango'

  const ultimoEvento = ultimo
    ? Math.max(Date.parse(ultimo.hora_ingreso), ultimo.hora_salida ? Date.parse(ultimo.hora_salida) : 0)
    : 0
  if (t <= ultimoEvento + VENTANA_DUPLICADO_MS) return 'duplicada'

  const abierto = !!ultimo && !ultimo.hora_salida
  if (marca.status === '1' || marca.status === '5') return abierto ? 'salida' : 'salida-sin-ingreso'
  return abierto ? 'ya-dentro' : 'ingreso'
}

/** Variantes del PIN a buscar: los equipos a veces quitan el cero inicial del DNI. */
export function dnisCandidatos(pin: string): string[] {
  return pin.length < 8 ? [pin, pin.padStart(8, '0')] : [pin]
}
