'use client'
// Crea tu fotocheck por pasos y Recuperar (lienzo «Crea tu fotocheck por pasos y Recuperar cuenta»; igual que la app Android).

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, Loader2, RotateCcw, Cake, User, IdCard, Globe, Check, CheckCircle2, ImagePlus, Pencil, ScanFace, SunMedium, GlassesIcon, ShieldCheck, MessageCircle, AlertCircle, Smartphone, Info } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/utils/supabase/client'
import { motion, AnimatePresence, MotionConfig } from 'framer-motion'
import { activateDeviceSession } from '@/utils/device-session'
import CalendarPicker from '@/components/CalendarPicker'
import { COUNTRIES, DEFAULT_COUNTRY, countryOf, detectCountryFromDevice, localHourMinute } from '@/utils/countries'
import { AREAS_REGISTRO, EMPRESAS_REGISTRO, MESES_CORTOS, INTENTOS_RECUPERAR, dniValido, nombreValido, enmascararNombre, cumpleCoincide } from '@/utils/registro'

const MESES_LABEL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const fechaLarga = (v: string) => { const [y, m, d] = v.split('-').map(Number); return `${d} de ${MESES_LABEL[m - 1] ?? ''} de ${y}` }
const INACTIVE_AREA_PREFIX = '__INACTIVO__|'
const EASE = [0.23, 1, 0.32, 1] as const
const TEXTO_DETALLE = '#64748B'
const RRHH_TEL = '51987834538'

type Perfil = { dni: string; nombres_completos: string; area: string; foto_url: string; fecha_cumpleanos?: string | null; empresa?: string | null; pais?: string | null }
type Vista = 'bienvenida' | 'crear' | 'recuperar' | 'listo'

// localStorage con manejo de errores (Safari modo privado lanza excepciones)
function safeLocalStorage() {
  try {
    return { get: (k: string) => localStorage.getItem(k), set: (k: string, v: string) => localStorage.setItem(k, v) }
  } catch {
    return { get: () => null, set: () => {} }
  }
}

const primerNombre = (n: string) => { const p = n.trim().split(/\s+/)[0] ?? ''; return p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : '' }

async function buscarPerfil(dni: string): Promise<Perfil | null> {
  const { data, error } = await supabase.from('fotocheck_perfiles').select('*').eq('dni', dni).maybeSingle()
  if (error) throw error
  return data as Perfil | null
}

export default function SetupProfileWeb() {
  const router = useRouter()
  const store = safeLocalStorage()
  const [isChecking, setIsChecking] = useState(true)

  const [vista, setVista] = useState<Vista>('bienvenida')
  const [paso, setPaso] = useState(1)
  const [pasoRec, setPasoRec] = useState(1)
  const [dir, setDir] = useState(1)
  const [intento, setIntento] = useState(false)
  const [ocupado, setOcupado] = useState(false)

  const [dni, setDni] = useState('')
  const [nombres, setNombres] = useState('')
  const [empresa, setEmpresa] = useState('')
  const [area, setArea] = useState('')
  const [pais, setPais] = useState<string>(() => detectCountryFromDevice() ?? DEFAULT_COUNTRY)
  const [verPaises, setVerPaises] = useState(false)
  const [foto, setFoto] = useState<File | null>(null)
  const [fotoUrl, setFotoUrl] = useState<string | null>(null)
  const [cumple, setCumple] = useState('')
  const [verCalendario, setVerCalendario] = useState(false)
  const [dniExiste, setDniExiste] = useState(false)
  const [listo, setListo] = useState<Perfil | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const [dniRec, setDniRec] = useState('')
  const [perfilRec, setPerfilRec] = useState<Perfil | null>(null)
  const [noEncontrado, setNoEncontrado] = useState<string | null>(null)
  const [dia, setDia] = useState('')
  const [mes, setMes] = useState(0)
  const [intentosRec, setIntentosRec] = useState(0)
  const [fechaMal, setFechaMal] = useState(false)

  useEffect(() => {
    if (store.get('RUAG_DNI') && store.get('RUAG_NOMBRE')) router.push('/escaner')
    else setIsChecking(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router])

  const ir = (v: Vista, p = 1, adelante = true) => {
    setDir(adelante ? 1 : -1); setIntento(false)
    if (v === 'crear') setPaso(p)
    if (v === 'recuperar') setPasoRec(p)
    setVista(v)
  }
  const atras = () => {
    if (vista === 'crear' && paso > 1) ir('crear', paso - 1, false)
    else if (vista === 'recuperar' && pasoRec > 1) ir('recuperar', pasoRec - 1, false)
    else ir('bienvenida', 1, false)
  }
  const rrhh = () => window.open(`https://wa.me/${RRHH_TEL}?text=${encodeURIComponent(`Hola RRHH, soy ${nombres || 'un trabajador'} DNI ${dniRec || dni}. No puedo entrar a RUAG Jornada (recuperar fotocheck).`)}`, '_blank')

  const guardar = (p: Perfil) => {
    store.set('RUAG_DNI', p.dni); store.set('RUAG_NOMBRE', p.nombres_completos); store.set('RUAG_AREA', p.area)
    store.set('RUAG_FOTO', p.foto_url); if (p.empresa) store.set('RUAG_EMPRESA', p.empresa); if (p.pais) store.set('RUAG_PAIS', p.pais)
  }

  const elegirFoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    if (f.size > 5 * 1024 * 1024) { toast.error('La foto no puede superar 5 MB'); return }
    setFoto(f); setFotoUrl(URL.createObjectURL(f))
  }

  const continuarPaso1 = async () => {
    setIntento(true)
    if (!dniValido(dni) || !nombreValido(nombres)) return
    setOcupado(true)
    try {
      if (await buscarPerfil(dni)) setDniExiste(true)
      else ir('crear', 2)
    } catch { toast.error('Sin conexión. Revisa tu internet e intenta de nuevo.') }
    setOcupado(false)
  }

  const crear = async () => {
    setIntento(true)
    if (!cumple || !foto) return
    setOcupado(true)
    try {
      // Otra persona pudo registrar este DNI mientras tanto: no se sobrescribe.
      if (await buscarPerfil(dni)) throw new Error('Este DNI ya tiene fotocheck. Usa «Recuperar».')
      const ext = foto.name.split('.').pop()
      const archivo = `${dni}_${Date.now()}.${ext}`
      const { error: e1 } = await supabase.storage.from('fotos_perfil').upload(archivo, foto, { upsert: true })
      if (e1) throw e1
      const url = supabase.storage.from('fotos_perfil').getPublicUrl(archivo).data.publicUrl
      const perfil: Perfil = { dni, nombres_completos: nombres.trim(), area, foto_url: url, fecha_cumpleanos: cumple, empresa, pais }
      const { error: e2 } = await supabase.from('fotocheck_perfiles').insert(perfil)
      if (e2) throw e2
      guardar(perfil)
      await activateDeviceSession(dni, perfil.nombres_completos, 'web-pwa')
      setListo(perfil); ir('listo')
    } catch (e) {
      toast.error((e as Error)?.message || 'No se pudo crear el fotocheck')
    }
    setOcupado(false)
  }

  const buscarRec = async (valor = dniRec) => {
    setIntento(true)
    if (!dniValido(valor)) return
    setOcupado(true); setNoEncontrado(null)
    try {
      const p = await buscarPerfil(valor)
      if (!p) setNoEncontrado('No hay ningún fotocheck con este DNI.')
      else if (String(p.area ?? '').startsWith(INACTIVE_AREA_PREFIX)) setNoEncontrado('Este trabajador fue dado de baja y ya no puede ingresar.')
      else { setPerfilRec(p); setDia(''); setMes(0); setFechaMal(false); ir('recuperar', 2) }
    } catch { toast.error('Sin conexión. Revisa tu internet e intenta de nuevo.') }
    setOcupado(false)
  }

  const confirmarRec = () => {
    setIntento(true)
    const d = Number(dia)
    if (!perfilRec || !(d >= 1 && d <= 31) || !mes || intentosRec >= INTENTOS_RECUPERAR) return
    if (cumpleCoincide(perfilRec.fecha_cumpleanos, d, mes) === true) { setFechaMal(false); ir('recuperar', 3) }
    else { setIntentosRec((n) => n + 1); setFechaMal(true) }
  }

  const entrarRec = async () => {
    if (!perfilRec) return
    setOcupado(true)
    try {
      await activateDeviceSession(perfilRec.dni, perfilRec.nombres_completos, 'web-pwa')
      guardar(perfilRec)
      toast.success(`¡Bienvenido de nuevo, ${primerNombre(perfilRec.nombres_completos)}!`)
      router.push('/escaner')
    } catch (e) {
      toast.error((e as Error)?.message || 'No se pudo entrar')
      setOcupado(false)
    }
  }

  if (isChecking) {
    return (
      <div className="worker-theme min-h-screen flex flex-col items-center justify-center" style={{ background: 'var(--bg)' }}>
        <Loader2 className="animate-spin" size={28} style={{ color: 'var(--blue)' }} />
      </div>
    )
  }

  const sinCumple = perfilRec ? cumpleCoincide(perfilRec.fecha_cumpleanos, 1, 1) === null : false
  const clave = `${vista}-${paso}-${pasoRec}`

  return (
    <MotionConfig reducedMotion="user">
    <div className="worker-theme min-h-[100dvh] overflow-x-hidden" style={{ background: 'var(--bg)', color: 'var(--text-1)', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <input type="file" accept="image/*" ref={fileRef} onChange={elegirFoto} className="hidden" />
      <div className="max-w-sm mx-auto min-h-[100dvh] flex flex-col">
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div
            key={clave}
            className="flex-1 flex flex-col"
            initial={{ opacity: 0, x: 32 * dir }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 * dir }}
            transition={{ duration: 0.26, ease: EASE }}
          >
            {vista === 'bienvenida' && (
              <div className="flex-1 flex flex-col px-6">
                <div className="pt-4 flex items-center gap-2.5">
                  <img src="/icon.png" alt="" className="w-10 h-10 rounded-xl" />
                  <p className="font-extrabold">RUAG Jornada</p>
                </div>
                <div className="flex-1 flex flex-col items-center justify-center gap-7">
                  <div className="-rotate-[4deg]"><Credencial nombre="Tu nombre aquí" area="Tu área" empresa="RUAG" dni="········" pais={DEFAULT_COUNTRY} ancho={228} /></div>
                  <div className="text-center">
                    <h1 className="text-[28px] font-extrabold tracking-tight leading-tight">Tu asistencia,<br />en tu bolsillo</h1>
                    <p className="mt-2 text-sm" style={{ color: 'var(--text-2)' }}>Crea tu fotocheck una sola vez y marca con tu huella cada día.</p>
                  </div>
                </div>
                <div className="pb-5 flex flex-col gap-2.5">
                  <BotonP onClick={() => ir('crear', 1)}>Crear mi fotocheck</BotonP>
                  <button onClick={() => { setDniRec(''); setNoEncontrado(null); ir('recuperar', 1) }} className="h-14 rounded-2xl border-[1.5px] bg-white font-bold" style={{ borderColor: 'var(--border)' }}>Ya tengo cuenta · Recuperar</button>
                  <p className="text-center text-xs" style={{ color: TEXTO_DETALLE }}>Toma menos de 2 minutos</p>
                </div>
              </div>
            )}

            {vista === 'listo' && listo && (
              <div className="flex-1 flex flex-col px-6">
                <div className="flex-1 flex flex-col items-center justify-center gap-5 text-center">
                  <motion.div initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', bounce: 0.45, duration: 0.5 }}
                    className="w-[84px] h-[84px] rounded-full flex items-center justify-center" style={{ background: 'var(--green-light)', boxShadow: '0 0 0 12px rgba(16,185,129,.10)' }}>
                    <Check size={44} strokeWidth={2.8} style={{ color: '#10B981' }} />
                  </motion.div>
                  <div>
                    <h1 className="text-[26px] font-extrabold">¡Listo, {primerNombre(listo.nombres_completos)}!</h1>
                    <p className="mt-1.5 text-sm" style={{ color: 'var(--text-2)' }}>Tu fotocheck ya está activo en este celular.<br />Mañana marca tu ingreso con tu huella.</p>
                  </div>
                  <Credencial nombre={listo.nombres_completos} area={listo.area} empresa={listo.empresa ?? ''} dni={listo.dni} pais={listo.pais ?? DEFAULT_COUNTRY} cumple={listo.fecha_cumpleanos ?? ''} foto={fotoUrl ?? listo.foto_url} ancho={280} />
                </div>
                <div className="pb-5"><BotonP onClick={() => router.push('/escaner')}>Empezar</BotonP></div>
              </div>
            )}

            {vista === 'crear' && (
              <Paso n={paso} total={4} etiqueta={`PASO ${paso} DE 4`} onAtras={atras} ocupado={ocupado}
                boton={paso === 3 && !foto ? 'Elige una foto para continuar' : paso === 4 ? 'Crear mi fotocheck' : 'Continuar'}
                activo={paso === 2 ? !!empresa && !!area : paso === 3 ? !!foto : true}
                onBoton={() => paso === 1 ? continuarPaso1() : paso === 2 ? ir('crear', 3) : paso === 3 ? ir('crear', 4) : crear()}>
                {paso === 1 && <>
                  <Titulo t="¿Quién eres?" s="Con tu DNI te reconoce el equipo de huella de la oficina." />
                  <CampoDni valor={dni} onValor={setDni} error={intento && !dniValido(dni) ? 'El DNI tiene 8 números.' : null} onListo={continuarPaso1} />
                  <Campo etiqueta="Nombres y apellidos" icono={<User size={20} />} valor={nombres} onValor={setNombres} ok={nombreValido(nombres)}
                    ayuda="Tal como aparece en tu DNI." error={intento && !nombreValido(nombres) ? 'Escribe tu nombre y al menos un apellido.' : null}
                    autoCapitalize="words" autoComplete="name" onEnter={continuarPaso1} />
                </>}
                {paso === 2 && <>
                  <Titulo t="¿Dónde trabajas?" s="Elige tu empresa y tu área." />
                  <Etiqueta t="Empresa" />
                  <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Empresa">
                    {EMPRESAS_REGISTRO.map((e) => (
                      <button key={e} role="radio" aria-checked={empresa === e} onClick={() => setEmpresa(e)}
                        className="relative h-[76px] rounded-2xl border-[1.5px] text-[17px] font-extrabold transition-colors"
                        style={empresa === e ? { borderColor: 'var(--blue)', background: 'var(--blue-light)', color: '#1D4ED8' } : { borderColor: 'var(--border)', background: '#fff' }}>
                        {e}
                        {empresa === e && <span className="absolute top-2 right-2 w-5 h-5 rounded-full flex items-center justify-center text-white" style={{ background: 'var(--blue)' }}><Check size={13} strokeWidth={3} /></span>}
                      </button>
                    ))}
                  </div>
                  <Etiqueta t="Área" />
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Área">
                    {AREAS_REGISTRO.map((a) => <Chip key={a} on={area === a} onClick={() => setArea(a)}>{a}</Chip>)}
                  </div>
                  <Etiqueta t="País" d="Define tu horario" />
                  <button onClick={() => setVerPaises(true)} className="h-14 rounded-2xl border-[1.5px] bg-white flex items-center gap-2.5 px-4 text-left" style={{ borderColor: 'var(--border)' }}>
                    <Globe size={20} style={{ color: TEXTO_DETALLE }} />
                    <span className="flex-1">{countryOf(pais).flag} {countryOf(pais).name} · <span style={{ color: TEXTO_DETALLE }}>{(() => { const { hour, minute } = localHourMinute(pais); return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` })()}</span></span>
                    <span className="text-sm font-bold" style={{ color: 'var(--blue)' }}>Cambiar</span>
                  </button>
                </>}
                {paso === 3 && <>
                  <Titulo t="Tu foto" s="Así se verá en tu fotocheck. Usa una foto reciente." />
                  <div className="flex justify-center">
                    <button onClick={() => fileRef.current?.click()} aria-label="Elegir foto"
                      className="relative w-[190px] h-[222px] rounded-[28px] overflow-hidden flex flex-col items-center justify-center gap-2.5"
                      style={fotoUrl ? { background: 'var(--surface-2)' } : { background: 'var(--blue-light)', border: '2.5px dashed #93C5FD', color: 'var(--blue)' }}>
                      {fotoUrl ? <>
                        <img src={fotoUrl} alt="Tu foto" className="absolute inset-0 w-full h-full object-cover" />
                        <span className="absolute bottom-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-[13px] font-bold" style={{ color: 'var(--blue)' }}><Pencil size={14} /> Cambiar</span>
                      </> : <>
                        <User size={72} strokeWidth={1.2} style={{ color: '#93C5FD' }} />
                        <span className="inline-flex items-center gap-1.5 font-bold"><ImagePlus size={20} /> Elegir foto</span>
                      </>}
                    </button>
                  </div>
                  <div className="flex flex-col gap-2.5 p-3.5 rounded-[18px] bg-white border" style={{ borderColor: 'var(--border)' }}>
                    <Consejo icono={<ScanFace size={18} />} bg="var(--blue-light)" c="var(--blue)">De frente, que se vea toda tu cara</Consejo>
                    <Consejo icono={<SunMedium size={18} />} bg="var(--amber-light)" c="#B45309">Con buena luz, sin sombras</Consejo>
                    <Consejo icono={<GlassesIcon size={18} />} bg="#F5F3FF" c="#7C3AED">Sin lentes oscuros ni gorra</Consejo>
                  </div>
                </>}
                {paso === 4 && <>
                  <Titulo t="Revisa tu fotocheck" s="Solo falta tu cumpleaños. Toca Atrás para corregir otro dato." />
                  <Etiqueta t="Cumpleaños" />
                  <button onClick={() => setVerCalendario(true)} className="h-14 rounded-2xl border-[1.5px] bg-white flex items-center gap-2.5 px-4 text-left"
                    style={{ borderColor: cumple ? '#10B981' : intento ? 'var(--red)' : 'var(--border)' }}>
                    <Cake size={20} style={{ color: 'var(--blue)' }} />
                    <span className="flex-1" style={{ color: cumple ? 'var(--text-1)' : TEXTO_DETALLE }}>{cumple ? fechaLarga(cumple) : 'Elige tu fecha de cumpleaños'}</span>
                    {cumple && <CheckCircle2 size={20} style={{ color: '#10B981' }} />}
                  </button>
                  {intento && !cumple && <ErrorTxt>Elige tu fecha de cumpleaños.</ErrorTxt>}
                  <div className="flex justify-center pt-1">
                    <Credencial nombre={nombres.trim()} area={area} empresa={empresa} dni={dni} pais={pais} cumple={cumple} foto={fotoUrl} ancho={300} />
                  </div>
                </>}
              </Paso>
            )}

            {vista === 'recuperar' && (
              <Paso n={pasoRec} total={3} etiqueta={`RECUPERAR · PASO ${pasoRec} DE 3`} onAtras={atras} ocupado={ocupado}
                boton={pasoRec === 1 ? 'Buscar mi fotocheck' : pasoRec === 2 ? 'Confirmar' : 'Entrar'}
                activo={!(pasoRec === 2 && (intentosRec >= INTENTOS_RECUPERAR || sinCumple))}
                onBoton={() => pasoRec === 1 ? buscarRec() : pasoRec === 2 ? confirmarRec() : entrarRec()}
                extra={pasoRec < 3 && (
                  <button onClick={rrhh} className="h-11 w-full inline-flex items-center justify-center gap-1.5 text-sm font-bold" style={{ color: 'var(--blue)' }}>
                    <MessageCircle size={18} /> {noEncontrado || intentosRec >= INTENTOS_RECUPERAR || sinCumple ? 'Escribir a RRHH' : '¿Problemas? Escribe a RRHH'}
                  </button>
                )}>
                {pasoRec === 1 && <>
                  <IconoGrande bg={noEncontrado ? 'var(--red-light)' : 'var(--blue-light)'} c={noEncontrado ? '#B91C1C' : 'var(--blue)'}><RotateCcw size={26} /></IconoGrande>
                  {noEncontrado ? <Titulo t="No encontramos ese DNI" s="Revisa el número o crea tu fotocheck si eres nuevo." />
                    : <Titulo t="Recupera tu fotocheck" s="¿Cambiaste de celular o reinstalaste la app? Trae tus datos con tu DNI." />}
                  <CampoDni valor={dniRec} onValor={(v) => { setDniRec(v); setNoEncontrado(null) }} error={noEncontrado ?? (intento && !dniValido(dniRec) ? 'El DNI tiene 8 números.' : null)} onListo={() => buscarRec()} />
                  {noEncontrado && <button onClick={() => { setDni(dniRec); ir('crear', 1) }} className="h-[52px] rounded-2xl border-[1.5px] bg-white font-bold" style={{ borderColor: 'var(--border)' }}>Crear mi fotocheck</button>}
                </>}
                {pasoRec === 2 && perfilRec && <>
                  <Titulo t="Confirma que eres tú" />
                  <p className="text-sm leading-snug -mt-2" style={{ color: 'var(--text-2)' }}>
                    Encontramos el fotocheck de <b style={{ color: 'var(--text-1)' }}>{enmascararNombre(perfilRec.nombres_completos)}</b> · {perfilRec.area.toLowerCase().replace(/^./, (c) => c.toUpperCase())}. ¿Qué día es tu cumpleaños?
                  </p>
                  {sinCumple ? (
                    <Aviso icono={<Info size={18} />} bg="var(--surface-2)">Tu fotocheck no tiene cumpleaños guardado. Escribe a RRHH y te ayudan a entrar.</Aviso>
                  ) : <>
                    <div>
                      <Etiqueta t="Día" />
                      <input inputMode="numeric" value={dia} aria-label="Día de tu cumpleaños" maxLength={2}
                        onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 2); setDia(v); setFechaMal(false) }}
                        onKeyDown={(e) => { if (e.key === 'Enter') confirmarRec() }}
                        className="mt-2 w-[120px] h-14 rounded-2xl border-[1.5px] bg-white text-center text-[22px] font-extrabold outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-600/15"
                        style={{ borderColor: fechaMal || (intento && !(Number(dia) >= 1 && Number(dia) <= 31)) ? 'var(--red)' : 'var(--border)' }} />
                      {intentosRec >= INTENTOS_RECUPERAR ? <ErrorTxt>Ya no quedan intentos. Escribe a RRHH.</ErrorTxt>
                        : fechaMal ? <ErrorTxt>La fecha no coincide. {INTENTOS_RECUPERAR - intentosRec === 1 ? 'Te queda 1 intento.' : `Te quedan ${INTENTOS_RECUPERAR - intentosRec} intentos.`}</ErrorTxt>
                        : intento && !(Number(dia) >= 1 && Number(dia) <= 31) ? <ErrorTxt>Escribe el día (1 a 31).</ErrorTxt> : null}
                    </div>
                    <Etiqueta t="Mes" />
                    <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Mes de tu cumpleaños">
                      {MESES_CORTOS.map((m, i) => <Chip key={m} on={mes === i + 1} alto={40} onClick={() => { setMes(i + 1); setFechaMal(false) }}>{m}</Chip>)}
                    </div>
                    {intento && !mes && <ErrorTxt>Elige el mes.</ErrorTxt>}
                    <Aviso icono={<ShieldCheck size={18} style={{ color: '#047857' }} />} bg="var(--green-light)">Así nadie más puede entrar con tu DNI.</Aviso>
                  </>}
                </>}
                {pasoRec === 3 && perfilRec && <>
                  <Titulo t={`¡Hola de nuevo, ${primerNombre(perfilRec.nombres_completos)}!`} s="Este es tu fotocheck. Entra para seguir marcando." />
                  <div className="flex justify-center"><Credencial nombre={perfilRec.nombres_completos} area={perfilRec.area} empresa={perfilRec.empresa ?? ''} dni={perfilRec.dni} pais={perfilRec.pais ?? DEFAULT_COUNTRY} cumple={perfilRec.fecha_cumpleanos ?? ''} foto={perfilRec.foto_url} ancho={300} /></div>
                  <Aviso icono={<Smartphone size={18} />} bg="var(--surface-2)">Este celular quedará como tu dispositivo. Si tenías la app abierta en otro celular, se cerrará allí.</Aviso>
                </>}
              </Paso>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* DNI que ya existe: no se sobrescribe, se ofrece recuperarlo. */}
      <Hoja abierta={dniExiste} onCerrar={() => setDniExiste(false)}>
        <IconoGrande bg="var(--amber-light)" c="#B45309"><AlertCircle size={26} /></IconoGrande>
        <Titulo t="Este DNI ya tiene fotocheck" s="Si es tuyo, recupéralo. Crear otro borraría el que ya existe." />
        <BotonP onClick={() => { setDniExiste(false); setDniRec(dni); ir('recuperar', 1); buscarRec(dni) }}>Recuperar mi fotocheck</BotonP>
        <button onClick={() => setDniExiste(false)} className="h-[52px] rounded-2xl border-[1.5px] bg-white font-bold" style={{ borderColor: 'var(--border)' }}>Corregir el DNI</button>
      </Hoja>
      <Hoja abierta={verPaises} onCerrar={() => setVerPaises(false)}>
        <p className="text-lg font-bold">Tu país</p>
        <div className="max-h-[50vh] overflow-y-auto -mx-2">
          {COUNTRIES.map((c) => (
            <button key={c.code} onClick={() => { setPais(c.code); setVerPaises(false) }} className="w-full min-h-12 px-2 flex items-center gap-2 text-left rounded-xl hover:bg-slate-50">
              <span className="flex-1">{c.flag} {c.name}</span>{c.code === pais && <Check size={18} style={{ color: 'var(--blue)' }} />}
            </button>
          ))}
        </div>
      </Hoja>
      {verCalendario && <CalendarPicker value={cumple} onClose={() => setVerCalendario(false)} onSelect={setCumple} />}
    </div>
    </MotionConfig>
  )
}

// ── Piezas ──────────────────────────────────────────────────────────────────

function Paso({ n, total, etiqueta, onAtras, boton, activo, ocupado, onBoton, extra, children }: {
  n: number; total: number; etiqueta: string; onAtras: () => void; boton: string; activo: boolean; ocupado: boolean; onBoton: () => void; extra?: React.ReactNode; children: React.ReactNode
}) {
  return (
    <div className="flex-1 flex flex-col">
      <div className="px-5 pt-3 flex items-center gap-3">
        <button onClick={onAtras} aria-label="Atrás" className="w-11 h-11 rounded-[14px] border bg-white flex items-center justify-center shrink-0" style={{ borderColor: 'var(--border)' }}><ArrowLeft size={20} /></button>
        <div className="flex-1">
          <p className="text-xs font-bold tracking-[0.05em]" style={{ color: 'var(--blue)' }}>{etiqueta}</p>
          <div className="mt-1.5 flex gap-1.5" aria-hidden>
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className="flex-1 h-[5px] rounded-full overflow-hidden" style={{ background: 'var(--border)' }}>
                <motion.span className="block h-full" style={{ background: 'var(--blue)' }} initial={false} animate={{ width: i < n ? '100%' : '0%' }} transition={{ duration: 0.3, ease: EASE }} />
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="flex-1 px-5 pt-[22px] pb-2 flex flex-col gap-4">{children}</div>
      <div className="px-5 pt-2 pb-5 flex flex-col">
        <BotonP onClick={onBoton} disabled={!activo} ocupado={ocupado}>{boton}</BotonP>
        {extra}
      </div>
    </div>
  )
}

function BotonP({ children, onClick, disabled, ocupado }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; ocupado?: boolean }) {
  return (
    <motion.button onClick={onClick} disabled={disabled || ocupado} whileTap={{ scale: 0.98 }}
      className="h-14 w-full rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 transition-colors disabled:cursor-not-allowed"
      style={disabled ? { background: 'var(--border)', color: TEXTO_DETALLE } : { background: 'var(--blue)', color: '#fff', boxShadow: '0 8px 20px rgba(37,99,235,.25)' }}>
      {ocupado ? <Loader2 size={22} className="animate-spin" /> : <>{children}{!disabled && <ArrowRight size={20} />}</>}
    </motion.button>
  )
}

const Titulo = ({ t, s }: { t: string; s?: string }) => (
  <div><h1 className="text-[26px] font-extrabold tracking-tight leading-[1.15]">{t}</h1>{s && <p className="mt-1.5 text-sm leading-snug" style={{ color: 'var(--text-2)' }}>{s}</p>}</div>
)
const Etiqueta = ({ t, d }: { t: string; d?: string }) => (
  <p className="flex justify-between items-center text-[13px] font-bold">{t}{d && <span className="text-xs font-semibold" style={{ color: TEXTO_DETALLE }}>{d}</span>}</p>
)
const ErrorTxt = ({ children }: { children: React.ReactNode }) => <p className="mt-1.5 text-xs font-semibold" style={{ color: '#B91C1C' }} role="alert">{children}</p>

function Campo({ etiqueta, icono, valor, onValor, ok, ayuda, error, derecha, inputMode, autoCapitalize, autoComplete, onEnter, espaciado }: {
  etiqueta: string; icono: React.ReactNode; valor: string; onValor: (v: string) => void; ok?: boolean; ayuda?: string; error?: string | null; derecha?: string
  inputMode?: 'numeric' | 'text'; autoCapitalize?: string; autoComplete?: string; onEnter?: () => void; espaciado?: boolean
}) {
  return (
    <div>
      <Etiqueta t={etiqueta} d={derecha} />
      <label className="mt-2 h-14 rounded-2xl border-[1.5px] bg-white flex items-center gap-2.5 px-4 focus-within:border-blue-600 focus-within:ring-4 focus-within:ring-blue-600/15"
        style={{ borderColor: error ? 'var(--red)' : ok ? '#10B981' : 'var(--border)' }}>
        <span style={{ color: TEXTO_DETALLE }}>{icono}</span>
        <input value={valor} onChange={(e) => onValor(e.target.value)} aria-label={etiqueta} aria-invalid={!!error} inputMode={inputMode} autoCapitalize={autoCapitalize} autoComplete={autoComplete}
          onKeyDown={(e) => { if (e.key === 'Enter') onEnter?.() }}
          className={`flex-1 min-w-0 bg-transparent outline-none text-base ${espaciado ? 'font-bold tracking-[0.2em] tabular-nums' : ''}`} />
        {ok && !error && <CheckCircle2 size={20} style={{ color: '#10B981' }} />}
      </label>
      {error ? <ErrorTxt>{error}</ErrorTxt> : ayuda ? <p className="mt-1.5 text-xs" style={{ color: TEXTO_DETALLE }}>{ayuda}</p> : null}
    </div>
  )
}

const CampoDni = ({ valor, onValor, error, onListo }: { valor: string; onValor: (v: string) => void; error: string | null; onListo?: () => void }) => (
  <Campo etiqueta="Número de DNI" derecha={`${valor.length} de 8`} icono={<IdCard size={20} />} valor={valor}
    onValor={(v) => onValor(v.replace(/\D/g, '').slice(0, 8))} ok={dniValido(valor)} error={error} inputMode="numeric" autoComplete="off" onEnter={onListo} espaciado />
)

const Chip = ({ on, onClick, children, alto = 44 }: { on: boolean; onClick: () => void; children: React.ReactNode; alto?: number }) => (
  <button role="radio" aria-checked={on} onClick={onClick} className="rounded-xl border-[1.5px] px-2 text-[13px] font-semibold whitespace-nowrap truncate transition-colors"
    style={{ height: alto, ...(on ? { borderColor: 'var(--blue)', background: 'var(--blue-light)', color: '#1D4ED8' } : { borderColor: 'var(--border)', background: '#fff', color: '#334155' }) }}>{children}</button>
)

const Consejo = ({ icono, bg, c, children }: { icono: React.ReactNode; bg: string; c: string; children: React.ReactNode }) => (
  <div className="flex items-center gap-2.5 text-sm" style={{ color: '#334155' }}><span className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0" style={{ background: bg, color: c }}>{icono}</span>{children}</div>
)
const IconoGrande = ({ bg, c, children }: { bg: string; c: string; children: React.ReactNode }) => (
  <span className="w-14 h-14 rounded-[18px] flex items-center justify-center" style={{ background: bg, color: c }}>{children}</span>
)
const Aviso = ({ icono, bg, children }: { icono: React.ReactNode; bg: string; children: React.ReactNode }) => (
  <p className="flex gap-2 items-start p-3 rounded-[14px] text-[13px] leading-snug" style={{ background: bg, color: 'var(--text-2)' }}><span className="shrink-0 mt-px">{icono}</span><span>{children}</span></p>
)

function Hoja({ abierta, onCerrar, children }: { abierta: boolean; onCerrar: () => void; children: React.ReactNode }) {
  useEffect(() => {
    if (!abierta) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [abierta, onCerrar])
  return (
    <AnimatePresence>
      {abierta && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center" style={{ background: 'rgba(15,23,42,.45)' }} onClick={onCerrar}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-t-[28px] px-5 pt-2.5 flex flex-col gap-3.5" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 28px)' }}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ duration: 0.28, ease: EASE }}>
            <span className="mx-auto mb-1.5 w-10 h-[5px] rounded-full" style={{ background: '#CBD5E1' }} aria-hidden />
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Vista previa del fotocheck con los datos del registro. */
function Credencial({ nombre, area, empresa, dni, pais, cumple = '', foto, ancho }: { nombre: string; area: string; empresa: string; dni: string; pais: string; cumple?: string; foto?: string | null; ancho: number }) {
  const c = countryOf(pais)
  return (
    <div className="rounded-[22px] bg-white border overflow-hidden" style={{ width: ancho, borderColor: 'var(--border)', boxShadow: '0 12px 30px rgba(15,23,42,.10)' }}>
      <div className="h-16 px-3.5 py-3 flex justify-between items-start text-white" style={{ background: 'linear-gradient(135deg,#0F172A,#1E293B 55%,#1E3A8A)' }}>
        <div><p className="text-sm font-extrabold tracking-[0.17em]">{empresa || 'RUAG'}</p><p className="text-[8px] font-semibold tracking-[0.15em] opacity-60">FOTOCHECK DIGITAL</p></div>
        <span className="text-[10px] font-bold" style={{ color: '#A7F3D0' }}>● Vigente</span>
      </div>
      <div className="-mt-[34px] px-3.5 pb-3.5 flex flex-col items-center">
        <div className="w-[68px] h-20 rounded-[14px] border-[3px] border-white overflow-hidden flex items-center justify-center" style={{ background: 'var(--surface-2)', boxShadow: '0 6px 16px rgba(15,23,42,.18)' }}>
          {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : <User size={44} style={{ color: '#CBD5E1' }} />}
        </div>
        <p className="mt-2 text-sm font-extrabold text-center leading-tight">{nombre}</p>
        {area && <span className="mt-1.5 px-2 py-0.5 rounded-md text-[9.5px] font-bold tracking-wide uppercase" style={{ background: 'var(--blue-light)', color: '#1D4ED8' }}>{area}</span>}
        <div className="mt-2.5 w-full grid grid-cols-2 gap-px rounded-[10px] overflow-hidden border text-[11px]" style={{ background: 'var(--border)', borderColor: 'var(--border)' }}>
          <div className="px-2 py-1.5" style={{ background: 'var(--bg)' }}><p className="text-[8px] font-bold tracking-wider" style={{ color: TEXTO_DETALLE }}>DNI</p><p className="font-bold tabular-nums">{dni}</p></div>
          <div className="px-2 py-1.5" style={{ background: 'var(--bg)' }}><p className="text-[8px] font-bold tracking-wider" style={{ color: TEXTO_DETALLE }}>PAÍS</p><p className="font-bold truncate">{c.flag} {c.name}</p></div>
          {cumple && <div className="px-2 py-1.5 col-span-2" style={{ background: 'var(--bg)' }}><p className="text-[8px] font-bold tracking-wider" style={{ color: TEXTO_DETALLE }}>CUMPLEAÑOS</p><p className="font-bold">{fechaLarga(cumple).replace(/ de \d{4}$/, '')}</p></div>}
        </div>
      </div>
    </div>
  )
}
