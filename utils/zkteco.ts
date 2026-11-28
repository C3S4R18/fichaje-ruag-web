/**
 * Lógica pura del reloj facial ZKTeco (protocolo ADMS / PUSH).
 * Sin imports para poder probarla con `node scripts/zkteco-check.mjs`.
 */

export type Marca = { pin: string; at: Date; status: string; verify: string }
export type UltimoRegistro = { hora_ingreso: string; hora_salida: string | null } | null
export type Decision = 'ingreso' | 'salida' | 'duplicada' | 'salida-sin-ingreso' | 'fuera-de-rango' | 'solo-puerta'

/** Verificación del protocolo PUSH (4.ª columna): 1 = huella, 15 = rostro. El rostro solo abre la puerta. */
export const VERIFICACION_ROSTRO = '15'
/**
 * Una huella a menos de esto del último evento no cuenta: cubre la doble lectura, los reenvíos del equipo
 * y a quien repite la huella para "asegurarse" (no debe cerrarle el día ni abrirle un reingreso).
 */
export const VENTANA_DUPLICADO_MS = 30 * 60_000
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
    .map(([pin, fecha, status, verify]) => ({ pin, at: new Date(`${fecha.replace(' ', 'T')}-05:00`), status: status ?? '0', verify: verify ?? '' }))
}

/**
 * La asistencia se marca con huella: sin ingreso abierto es ingreso (o reingreso), con ingreso abierto
 * (de oficina, Obra, Externo o Nocturno) es salida. El rostro solo abre la puerta.
 * Si el trabajador elige "Salida" en el equipo (estado 1 o 5) sin ingreso abierto, no se registra nada.
 */
export function decidirMarcacion(marca: Marca, ultimo: UltimoRegistro, ahora: Date = new Date()): Decision {
  const t = marca.at.getTime()
  if (Number.isNaN(t) || ahora.getTime() - t > MAX_ANTIGUEDAD_MS || t - ahora.getTime() > 10 * 60_000) return 'fuera-de-rango'
  if (marca.verify === VERIFICACION_ROSTRO) return 'solo-puerta'

  const ultimoEvento = ultimo
    ? Math.max(Date.parse(ultimo.hora_ingreso), ultimo.hora_salida ? Date.parse(ultimo.hora_salida) : 0)
    : 0
  if (t <= ultimoEvento + VENTANA_DUPLICADO_MS) return 'duplicada'

  if (ultimo && !ultimo.hora_salida) return 'salida'
  return marca.status === '1' || marca.status === '5' ? 'salida-sin-ingreso' : 'ingreso'
}

/** Variantes del PIN a buscar: los equipos a veces quitan el cero inicial del DNI. */
export function dnisCandidatos(pin: string): string[] {
  return pin.length < 8 ? [pin, pin.padStart(8, '0')] : [pin]
}
