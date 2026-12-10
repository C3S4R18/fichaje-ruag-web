import { NextRequest, NextResponse } from 'next/server'
import { AVISO_ALMUERZO, AVISO_RETORNO, avisoCumpleCompaneros, avisoCumplePropio, enVentana, VENTANAS, type TipoProgramado } from '@/utils/avisos'
import { enviarAviso, reservarEnvio, supabaseAdmin } from '@/utils/avisos-envio'
import { localDateKey } from '@/utils/countries'
import { nombrePropio } from '@/utils/texto'

/**
 * Avisos a hora fija. Los llama pg_cron (Supabase) a las 8:00, 12:00 y 1:55 p. m. de Lima con {"tipo": ...}.
 * No necesita llave: solo envía dentro de su ventana de hora y una vez por día (`avisos_enviados`).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const tipo = String(body.tipo ?? '') as TipoProgramado
  if (!(tipo in VENTANAS)) return NextResponse.json({ error: 'Tipo no válido' }, { status: 400 })

  const ahora = new Date()
  const hoy = localDateKey('PE', ahora)
  const { data: feriado } = await supabaseAdmin.from('sys_doc_cache').select('data_raw')
    .eq('tipo_documento', 'FERIADO_ASISTENCIA').eq('numero_documento', hoy).maybeSingle()
  const esFeriado = Boolean(feriado) && (feriado?.data_raw as { activo?: boolean } | null)?.activo !== false
  if (!enVentana(tipo, ahora, esFeriado)) return NextResponse.json({ ok: true, enviado: false, motivo: 'fuera de horario' })
  if (!(await reservarEnvio(`${tipo}:${hoy}`))) return NextResponse.json({ ok: true, enviado: false, motivo: 'ya enviado' })

  if (tipo === 'cumple') {
    const { data: perfiles, error } = await supabaseAdmin.from('fotocheck_perfiles').select('dni, nombres_completos, area, fecha_cumpleanos')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const activos = (perfiles ?? []).filter((p) => !String(p.area ?? '').startsWith('__INACTIVO__|'))
    const mmdd = hoy.slice(5)
    const cumpleaneros = activos.filter((p) => String(p.fecha_cumpleanos ?? '').slice(5, 10) === mmdd)
    if (!cumpleaneros.length) return NextResponse.json({ ok: true, enviado: false, motivo: 'nadie cumple hoy' })
    const resultados = await Promise.all(cumpleaneros.map((c) => enviarAviso([c.dni], avisoCumplePropio(nombrePropio(c.nombres_completos)))))
    const companeros = avisoCumpleCompaneros(cumpleaneros.map((c) => ({ nombre: nombrePropio(c.nombres_completos), area: nombrePropio(c.area) })))
    const cumple = new Set(cumpleaneros.map((c) => c.dni))
    const resto = companeros ? await enviarAviso(activos.map((p) => p.dni).filter((d) => !cumple.has(d)), companeros) : null
    return NextResponse.json({ ok: true, enviado: true, cumpleaneros: cumpleaneros.length, propios: resultados, companeros: resto })
  }

  // Almuerzo y retorno: solo a quien marcó ingreso hoy (oficina, Obra, Externo o Nocturno).
  const { data: registros, error } = await supabaseAdmin.from('registro_asistencias').select('dni')
    .eq('fecha', hoy).in('estado_ingreso', ['PUNTUAL', 'TARDANZA'])
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const dnis = [...new Set((registros ?? []).map((r) => String(r.dni)))]
  const resultado = await enviarAviso(dnis, tipo === 'almuerzo' ? AVISO_ALMUERZO : AVISO_RETORNO)
  return NextResponse.json({ ok: true, enviado: true, ...resultado })
}
