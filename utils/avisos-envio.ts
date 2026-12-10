// Envío de notificaciones reales (solo servidor). Android: FCM HTTP v1 con la cuenta de servicio
// FIREBASE_SERVICE_ACCOUNT. PWA: Web Push con NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY.
// Suscripciones en `push_subscriptions` (una por DNI, la del celular activo; ver /api/avisos/registrar).
// Solo lo importan rutas del servidor: usa la llave service role.
import { createSign } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'
import { ESTILO_AVISO, type Aviso } from '@/utils/avisos'

export const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

type Suscripcion = { id: string; dni: string; endpoint: string; subscription: unknown; platform: string }

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url')

let tokenFcm: { valor: string; vence: number; proyecto: string } | null = null

/** Token OAuth de la cuenta de servicio (dura 1 h; se reutiliza mientras la función siga viva). */
async function credencialFcm() {
  if (tokenFcm && tokenFcm.vence > Date.now() + 60_000) return tokenFcm
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!raw) return null
  const cuenta = JSON.parse(raw) as { client_email: string; private_key: string; project_id: string }
  const ahora = Math.floor(Date.now() / 1000)
  const cuerpo = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64url(JSON.stringify({
    iss: cuenta.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: ahora, exp: ahora + 3600,
  }))
  const firma = createSign('RSA-SHA256').update(cuerpo).sign(cuenta.private_key.replace(/\\n/g, '\n'), 'base64url')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${cuerpo}.${firma}` }),
  })
  if (!res.ok) throw new Error(`FCM token ${res.status}: ${await res.text()}`)
  const json = await res.json() as { access_token: string; expires_in: number }
  tokenFcm = { valor: json.access_token, vence: Date.now() + json.expires_in * 1000, proyecto: cuenta.project_id }
  return tokenFcm
}

/** true = enviado; false = el token ya no existe (se borra la suscripción). */
async function enviarAndroid(token: string, aviso: Aviso): Promise<boolean> {
  const cred = await credencialFcm()
  if (!cred) throw new Error('Falta FIREBASE_SERVICE_ACCOUNT')
  const estilo = ESTILO_AVISO[aviso.tipo]
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${cred.proyecto}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cred.valor}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: aviso.titulo, body: aviso.cuerpo },
        data: { tipo: aviso.tipo, tag: aviso.tag },
        android: {
          priority: 'HIGH',
          notification: { channel_id: estilo.canal, icon: estilo.icono, color: estilo.color, tag: aviso.tag },
        },
      },
    }),
  })
  if (res.ok) return true
  const texto = await res.text()
  if (res.status === 404 || texto.includes('UNREGISTERED') || texto.includes('registration token is not a valid')) return false
  throw new Error(`FCM ${res.status}: ${texto}`)
}

let vapidListo = false
async function enviarWeb(subscription: unknown, aviso: Aviso): Promise<boolean> {
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, privada = process.env.VAPID_PRIVATE_KEY
  if (!publica || !privada) throw new Error('Faltan las llaves VAPID')
  if (!vapidListo) { webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:soporte@ruag.pe', publica, privada); vapidListo = true }
  try {
    await webpush.sendNotification(subscription as webpush.PushSubscription,
      JSON.stringify({ title: aviso.titulo, body: aviso.cuerpo, tag: aviso.tag, url: '/escaner' }),
      { TTL: 6 * 3600, urgency: 'high' })
    return true
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode
    if (status === 404 || status === 410) return false
    throw e
  }
}

/** Manda el aviso a los celulares de esos DNI. Nunca lanza: registra y sigue (una falla no frena a los demás). */
export async function enviarAviso(dnis: string[], aviso: Aviso): Promise<{ enviados: number; fallidos: number }> {
  if (!dnis.length) return { enviados: 0, fallidos: 0 }
  const { data, error } = await supabaseAdmin.from('push_subscriptions').select('id, dni, endpoint, subscription, platform').in('dni', dnis)
  if (error) { console.error('[avisos] suscripciones', error.message); return { enviados: 0, fallidos: dnis.length } }
  let enviados = 0, fallidos = 0
  await Promise.all(((data ?? []) as Suscripcion[]).map(async (s) => {
    try {
      const vivo = s.platform === 'android' ? await enviarAndroid(s.endpoint, aviso) : await enviarWeb(s.subscription, aviso)
      if (vivo) enviados++
      else { fallidos++; await supabaseAdmin.from('push_subscriptions').delete().eq('id', s.id) }
    } catch (e) {
      fallidos++
      console.error(`[avisos] ${aviso.tipo} a ${s.dni} (${s.platform})`, (e as Error).message)
    }
  }))
  console.log(`[avisos] ${aviso.tipo} «${aviso.titulo}»: ${enviados} enviados, ${fallidos} fallidos`)
  return { enviados, fallidos }
}

/** Reserva un envío único (p. ej. «almuerzo:2026-12-10»). true = es el primero; false = ya se envió. */
export async function reservarEnvio(clave: string): Promise<boolean> {
  const { error } = await supabaseAdmin.from('avisos_enviados').insert({ clave })
  if (!error) return true
  if (error.code === '23505') return false
  throw error
}
