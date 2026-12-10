import { getDeviceSessionToken } from '@/utils/device-session'

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i)
  return output
}

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/** iPhone/iPad en Safari sin instalar: Web Push solo funciona desde la pantalla de inicio (iOS 16.4+). */
function iphoneSinInstalar(): boolean {
  if (typeof window === 'undefined') return false
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  const instalada = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  return ios && !instalada
}

/** Para la tarjeta «Activa tus avisos». `activo` y `no` = no mostrar nada. */
export function estadoAvisos(): 'activo' | 'pendiente' | 'bloqueado' | 'iphone' | 'no' {
  if (iphoneSinInstalar()) return 'iphone'
  if (!pushSupported() || !VAPID_PUBLIC_KEY) return 'no'
  if (Notification.permission === 'granted') return 'activo'
  return Notification.permission === 'denied' ? 'bloqueado' : 'pendiente'
}

/**
 * Registra el service worker, pide permiso si hace falta, crea la suscripción Web Push y la guarda
 * con /api/avisos/registrar (exige la sesión activa del DNI). Avisos: huella, almuerzo, cumpleaños y vacaciones.
 *
 * @param promptIfNeeded true solo tras un toque del usuario (los navegadores bloquean el permiso pedido solo).
 */
export async function activarAvisos(dni: string, promptIfNeeded = false): Promise<boolean> {
  const sesion = getDeviceSessionToken()
  if (!pushSupported() || !VAPID_PUBLIC_KEY || !dni || !sesion) return false
  try {
    if (Notification.permission === 'denied') return false
    if (Notification.permission === 'default') {
      if (!promptIfNeeded) return false
      if ((await Notification.requestPermission()) !== 'granted') return false
    }
    const registration = await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready

    let subscription = await registration.pushManager.getSubscription()
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
      })
    }
    const res = await fetch('/api/avisos/registrar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dni, sesion, plataforma: 'web', subscription: subscription.toJSON() }),
    })
    return res.ok
  } catch {
    return false
  }
}
