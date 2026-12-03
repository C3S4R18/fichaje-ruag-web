import { NextResponse } from 'next/server'

// Versión del despliegue que está en línea (la PWA la compara con la suya para avisar de una nueva).
export const dynamic = 'force-dynamic'

export function GET() {
  return NextResponse.json({ version: process.env.NEXT_PUBLIC_VERSION_APP }, { headers: { 'Cache-Control': 'no-store' } })
}
