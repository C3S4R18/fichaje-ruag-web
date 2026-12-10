import { createClient } from '@supabase/supabase-js'
import { after, NextRequest } from 'next/server'
import { avisoMarca, MARCA_VIEJA_MS } from '@/utils/avisos'
import { enviarAviso } from '@/utils/avisos-envio'
import { DEFAULT_COUNTRY, localDateKey, officeStatusForCountry, timezoneOf } from '@/utils/countries'
import { nombrePropio } from '@/utils/texto'
import { decidirMarcacion, dnisCandidatos, parseAttlog, type Marca } from '@/utils/zkteco'

/**
 * Reloj facial ZKTeco (SenseFace M2F-LR) en modo ADMS.
 * El equipo llama solo a: GET /iclock/cdata (configuración), POST /iclock/cdata?table=ATTLOG (marcas),
 * GET /iclock/getrequest (comandos pendientes) y POST /iclock/devicecmd (respuestas).
 * Solo se aceptan los números de serie autorizados (ver leerPeticion).
 */

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

const texto = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/plain' } })

function leerPeticion(req: NextRequest) {
  const sn = req.nextUrl.searchParams.get('SN') ?? ''
  // UFS2261400067 = SenseFace M2F-LR de la oficina. ZK_DEVICE_SN en Vercel reemplaza la lista si se agrega otro equipo.
  const seriales = (process.env.ZK_DEVICE_SN ?? 'UFS2261400067').split(',').map((s) => s.trim()).filter(Boolean)
  const ruta = (req.nextUrl.pathname.split('/')[2] ?? '').replace(/\.aspx$/i, '')
  if (!seriales.includes(sn)) console.warn(`[zkteco] equipo no autorizado SN=${sn} ${req.method} ${req.nextUrl.pathname}`)
  return { sn, ruta, autorizado: seriales.includes(sn) }
}

export async function GET(req: NextRequest) {
  const { sn, ruta, autorizado } = leerPeticion(req)
  if (!autorizado) return texto('Unauthorized', 403)

  if (ruta === 'cdata') {
    console.log(`[zkteco] conexión SN=${sn} ${req.nextUrl.search}`)
    return texto([
      `GET OPTION FROM: ${sn}`,
      'ATTLOGStamp=None',
      'OPERLOGStamp=9999',
      'ATTPHOTOStamp=None',
      'ErrorDelay=30',
      'Delay=10',
      'TransTimes=00:00;14:05',
      'TransInterval=1',
      'TransFlag=TransData AttLog',
      'TimeZone=-5',
      'Realtime=1',
      'Encrypt=None',
    ].join('\n'))
  }
  return texto('OK') // getrequest: no hay comandos para el equipo
}

export async function POST(req: NextRequest) {
  const { sn, ruta, autorizado } = leerPeticion(req)
  if (!autorizado) return texto('Unauthorized', 403)

  const body = await req.text()
  // Usuarios, huellas, fotos y respuestas de comandos no se usan: solo se confirman.
  if (ruta !== 'cdata' || req.nextUrl.searchParams.get('table') !== 'ATTLOG') return texto('OK')

  try {
    for (const marca of parseAttlog(body)) {
      const resultado = await registrarMarca(marca)
      console.log(`[zkteco] SN=${sn} PIN=${marca.pin} ${marca.at.toISOString()} estado=${marca.status} verif=${marca.verify} -> ${resultado}`)
    }
  } catch (error) {
    // 500 hace que el equipo reintente el lote; las marcas ya guardadas se descartan como duplicadas.
    console.error('[zkteco] error guardando marcas', error)
    return texto('ERROR', 500)
  }
  return texto(`OK: ${body.split(/\r?\n/).filter((line) => line.trim()).length}`)
}

async function registrarMarca(marca: Marca) {
  const { data: perfiles, error: perfilError } = await supabaseAdmin
    .from('fotocheck_perfiles')
    .select('dni, nombres_completos, area, foto_url, pais')
    .in('dni', dnisCandidatos(marca.pin))
    .limit(1)
  if (perfilError) throw perfilError
  const perfil = perfiles?.[0]
  if (!perfil) return 'sin-perfil'

  const fecha = localDateKey(perfil.pais, marca.at)
  const { data: ultimo, error: ultimoError } = await supabaseAdmin
    .from('registro_asistencias')
    .select('id, hora_ingreso, hora_salida')
    .eq('dni', perfil.dni)
    .eq('fecha', fecha)
    .order('hora_ingreso', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (ultimoError) throw ultimoError

  const decision = decidirMarcacion(marca, ultimo)
  if (decision === 'salida') {
    const { error } = await supabaseAdmin.from('registro_asistencias').update({ hora_salida: marca.at.toISOString() }).eq('id', ultimo!.id)
    if (error) throw error
  } else if (decision === 'ingreso') {
    const { error } = await supabaseAdmin.from('registro_asistencias').insert({
      dni: perfil.dni,
      nombres_completos: perfil.nombres_completos,
      area: perfil.area,
      foto_url: perfil.foto_url,
      // Reingreso tras marcar salida hoy = puntual (misma regla que la app Android).
      estado_ingreso: ultimo?.hora_salida ? 'PUNTUAL' : officeStatusForCountry(perfil.pais, marca.at),
      fecha,
      hora_ingreso: marca.at.toISOString(),
      // Mismo origen que el QR de oficina: ranking, dashboard y reportes lo cuentan igual.
      notas: 'Escaner Oficina',
      pais: perfil.pais ?? DEFAULT_COUNTRY,
    })
    if (error) throw error
  }
  if ((decision === 'ingreso' || decision === 'salida') && Date.now() - marca.at.getTime() < MARCA_VIEJA_MS) {
    // Después de responder al equipo: el aviso no demora la marca.
    after(() => avisarMarca(perfil, fecha, decision, marca.at, Boolean(ultimo?.hora_salida)))
  }
  return decision
}

async function avisarMarca(perfil: { dni: string; nombres_completos: string; pais: string | null }, fecha: string, decision: 'ingreso' | 'salida', at: Date, reingreso: boolean) {
  let jornadaMin = 0
  if (decision === 'salida') {
    const { data } = await supabaseAdmin.from('registro_asistencias').select('hora_ingreso, hora_salida').eq('dni', perfil.dni).eq('fecha', fecha)
    for (const r of data ?? []) if (r.hora_salida) jornadaMin += Math.max(0, Math.round((Date.parse(r.hora_salida) - Date.parse(r.hora_ingreso)) / 60000))
  }
  await enviarAviso([perfil.dni], avisoMarca({ decision, at, nombre: nombrePropio(perfil.nombres_completos), zona: timezoneOf(perfil.pais), reingreso, jornadaMin }))
}
