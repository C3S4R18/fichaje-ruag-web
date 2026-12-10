import { NextRequest, NextResponse } from 'next/server'
import { avisoVacaciones } from '@/utils/avisos'
import { enviarAviso, reservarEnvio, supabaseAdmin } from '@/utils/avisos-envio'
import { localDateKey } from '@/utils/countries'

/**
 * «Vacaciones aprobadas». Lo llama un trigger de Supabase (pg_net) cuando una solicitud pasa a `aprobada`.
 * No necesita llave: lee la solicitud de la base, avisa una sola vez por solicitud y nunca de vacaciones ya pasadas.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const id = String(body.id ?? '').trim()
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Id no válido' }, { status: 400 })

  const { data: s, error } = await supabaseAdmin.from('vacaciones_solicitudes')
    .select('dni, estado, fecha_inicio, fecha_fin, dias_solicitados').eq('id', id).maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!s || s.estado !== 'aprobada') return NextResponse.json({ ok: true, enviado: false, motivo: 'no aprobada' })
  if (String(s.fecha_fin) < localDateKey('PE')) return NextResponse.json({ ok: true, enviado: false, motivo: 'ya pasaron' })
  if (!(await reservarEnvio(`vacaciones:${id}`))) return NextResponse.json({ ok: true, enviado: false, motivo: 'ya enviado' })

  const resultado = await enviarAviso([String(s.dni)], avisoVacaciones(String(s.fecha_inicio), String(s.fecha_fin), Number(s.dias_solicitados) || 0))
  return NextResponse.json({ ok: true, enviado: true, ...resultado })
}
