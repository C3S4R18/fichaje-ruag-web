import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/utils/avisos-envio'

/**
 * Guarda dónde mandarle avisos al trabajador: token FCM (app Android) o suscripción Web Push (PWA).
 * Solo con la sesión activa del DNI (/api/device-session): así nadie se suscribe a los avisos de otro.
 * Una sola por DNI: la del celular activo reemplaza a las demás.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const dni = String(body.dni ?? '').trim()
  const sesion = String(body.sesion ?? '').trim()
  const plataforma = body.plataforma === 'android' ? 'android' : 'web'
  const subscription = plataforma === 'web' ? body.subscription : null
  const endpoint = plataforma === 'android' ? String(body.token ?? '').trim() : String(subscription?.endpoint ?? '').trim()

  if (!/^\d{8}$/.test(dni) || !sesion || !endpoint || endpoint.length > 2000) {
    return NextResponse.json({ error: 'Datos incompletos' }, { status: 400 })
  }

  const { data: activa, error: sesionError } = await supabaseAdmin
    .from('sys_doc_cache')
    .select('data_raw')
    .eq('tipo_documento', 'ACTIVE_DEVICE_SESSION')
    .eq('numero_documento', dni)
    .order('consultado_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (sesionError) return NextResponse.json({ error: sesionError.message }, { status: 500 })
  if ((activa?.data_raw as { token?: string } | null)?.token !== sesion) {
    return NextResponse.json({ error: 'Sesión no activa' }, { status: 403 })
  }

  const ahora = new Date().toISOString()
  const { error } = await supabaseAdmin.from('push_subscriptions').upsert(
    { dni, endpoint, subscription: subscription ?? { token: endpoint }, platform: plataforma, updated_at: ahora },
    { onConflict: 'endpoint' },
  )
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await supabaseAdmin.from('push_subscriptions').delete().eq('dni', dni).neq('endpoint', endpoint)
  return NextResponse.json({ ok: true })
}
