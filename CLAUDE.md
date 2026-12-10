# RUAG Jornada — web (PWA del trabajador + panel RRHH + API)

Next.js 16 / React 19 / Tailwind v4 / framer-motion / anime.js, desplegado en Vercel (`fichaje-ruag-web.vercel.app`, push a `main` = producción). Supabase compartido con la app Android `C:\Users\cesar\AndroidStudioProjects\FichajeRuag`.

## Reloj facial (ADMS)

- `app/iclock/[...path]/route.ts` recibe al ZKTeco SenseFace M2F-LR (serie `UFS2261400067`; `ZK_DEVICE_SN` en Vercel reemplaza la lista). Rutas: `GET /iclock/cdata` (configuración), `POST /iclock/cdata?table=ATTLOG` (marcas), `GET /iclock/getrequest`.
- Lógica pura y probada en `utils/zkteco.ts` (`node scripts/zkteco-check.mjs`). PIN = DNI (se prueba con cero inicial). **Huella = asistencia, rostro = solo puerta**:
  - Verificación 15 (rostro) → `solo-puerta`, no se registra nada.
  - Huella sin ingreso abierto → ingreso (`notas = "Escaner Oficina"`); tras una salida es reingreso PUNTUAL (como Android).
  - Huella con ingreso abierto de cualquier tipo (oficina, Obra, Externo, Nocturno) → salida.
  - Marcas a menos de 30 min del último evento (doble lectura, reenvío, "por si acaso") y de más de 24 h → se descartan.
- Requisito: cada trabajador con su huella registrada en el equipo y su DNI como número de usuario. Los códigos 1 = huella y 15 = rostro son los del protocolo PUSH; confirmarlos en los logs (`verif=`) con una marca real.
- Logs: Vercel → runtime logs con `[zkteco]` (plan Hobby: solo 1 hora).

## PWA del trabajador (`app/escaner/page.tsx`)

- Sin QR ni cámara (se quitó `@yudiel/react-qr-scanner`) y sin entrada de oficina sin conexión.
- **Inicio = dashboard** (VISTA 1): menú a la izquierda + saludo, `HoyCard`, `SemanaCard`, `DatoTile` Ranking/Vacaciones, `ProximoCard`. `HoyCard` recibe el registro de hoy (abierto o cerrado):
  - Sin ingreso: "Marca tu ingreso con tu huella" + aviso "el rostro solo abre la puerta" + Obra/Externo/Nocturno.
  - Ingreso con huella (`ingresoConHuella`): solo Ver fotocheck; la salida es con huella.
  - Obra/Externo/Nocturno: Ver fotocheck + Marcar salida (`handleSalida`).
  - Día cerrado: ingreso, salida, jornada; Obra/Externo/Nocturno para reingreso.
- Consulta del equipo: con la pestaña visible, cada 5 s sin ingreso y cada 15 s con el día abierto o cerrado (detecta ingreso, salida y reingreso).
- **Fotocheck** (VISTA 2, `verFotocheck`): credencial sin botones de salida, franja `.holo-strip` (en `globals.css`, quieta con `prefers-reduced-motion`) con la hora en segundos (`validoHoy`).
- **Menú lateral**: sale por la izquierda (`drawerX` negativo; arrastrar a la derecha abre), cabecera clara, opciones con color, Soporte/RRHH fijos abajo.
- Mismas reglas que Android: faltas como el Historial, ranking = llegadas de oficina hoy (Lima), vacaciones con `derivedVacationBalances`, feriados por `/api/feriados` (la tabla `sys_doc_cache` no es legible con la llave anónima).
- **Licencias** (tabla `licencias`, las registra RRHH): «Esta semana» las muestra (Licencia / Permiso / Otro) y no son falta.
- **Calendario moderno** (dic 2026, lienzo «Calendario moderno: app Android y PWA»), `components/CalendarioMes.tsx`; cálculo puro `armarMes` / `filasMes` en `utils/analitica.ts` (prueba `node scripts/calendario-check.mjs`; la app Android tiene la misma regla en `data/Calendario.kt` con `CalendarioTest`).
  - Día: manda la marca (primer ingreso decide a tiempo/tarde; minutos tarde desde 9:05 oficina/externo, 7:35 obra, nocturno sin límite); si no, descanso médico, vacaciones aprobadas o licencia; si no, feriado; si no, falta en laborables pasados desde su primer registro.
  - Resumen (puntualidad %, A tiempo, Tarde con minutos, Falta, Con motivo), grilla con ícono por estado (punto ámbar = sin salida, anillo = hoy), leyenda solo con lo del mes, «Día por día» (rangos juntos) y detalle que sube desde abajo. «Volver a este mes» fuera del mes actual; error con Reintentar.
- **Logros** (dic 2026, lienzo «Logros»): 22 en 5 grupos (Puntualidad, Constancia, Oficina, Terreno, Especiales) + Flash retirado (solo lo ve quien lo ganó). Lista y regla pura en `utils/analitica.ts` (`LOGROS`, `avanceLogros`, `mejorPuesto`, `tieneNotaPropia`; prueba `node scripts/logros-check.mjs`, mismo caso que `LogrosTest` de Android).
  - Se ganan solos desde el historial con `armarMes` (rachas: tardanza corta la de puntualidad, falta corta ambas; motivos, feriados y fines de semana no cortan). Oficina = mejor puesto de llegada en los últimos 14 días.
  - `components/Logros.tsx`: `revisarLogros` lee historial + `logros_usuarios`, inserta los nuevos (insertar con éxito = nuevo = festejo una vez) y cuenta compañeros. Pantalla: anillo, «Ya casi los tienes» (3 más cerca), grilla por grupo, detalle desde abajo (Escape cierra).
  - Se evalúa al abrir y tras cada marca; varios nuevos = un festejo «y N logros más».
- **Registro y Recuperar** (`app/setup/page.tsx`, dic 2026, igual que la app): bienvenida (Crear / Recuperar), 4 pasos con barra (DNI+nombre, empresa+área+país, foto con consejos, cumpleaños+vista previa) y «¡Listo!». Reglas puras en `utils/registro.ts` (prueba `node scripts/registro-check.mjs`). Si el DNI ya existe no se sobrescribe: se ofrece recuperarlo (y se vuelve a revisar justo antes de `insert`). Recuperar: DNI → día y mes de cumpleaños (3 intentos, nombre enmascarado; sin cumpleaños guardado → RRHH; dados de baja no entran) → fotocheck → Entrar.
- **Navidad** (`components/Navidad.tsx`, mismo diseño que la app; `esNavidad()` = 1 dic – 6 ene hora de Lima): ilustraciones en `public/navidad/*.webp`, animaciones `.nav-*` en `globals.css` (quietas con `prefers-reduced-motion`). PWA: `CabeceraNavidad` en el inicio, `GorraNieve` y luces en Hoy/Semana, adornos en `DatoTile`, `PieNavidad`, `ScreenTopBar` → `BarraNavidad`, fotocheck (`FondoBandaNavidad`, `holo-navidad`) y menú (luces + gorro). Panel RRHH: `BannerNavidad` (texto según el día con `textoNavidad`, X = oculto hasta mañana en `localStorage` `ruag-navidad-oculto`), nieve en las tarjetas de `KpiBand` y gorro en el logo de la barra.
- **Aviso de versión nueva** (`components/AvisoVersion.tsx`): compara `NEXT_PUBLIC_VERSION_APP` (en `next.config.ts`, = commit de Vercel; `dev` en local = apagado) con `/api/version` cada 5 min y al volver a la pestaña. Banner abajo «Hay una versión nueva · Actualizar» que recarga.

## Panel RRHH

- **Inicio (`app/page.tsx`), rediseño dic 2026** (lienzo, sección «Panel RRHH: rediseño»):
  - Cabecera sin logo (ya está en la barra): «Asistencia», fecha con flechas y calendario, «Ver rango», modo claro/oscuro y reloj con el momento del día.
  - `KpiBand`: «X de N marcaron» por **persona** (su primer ingreso decide puntual/tarde; N = `perfilesActivos`), Puntuales, Tardanzas (mediana), Con salida y, hoy, **Sin marcar** (`sinMarcarRows`, filas sintéticas `_sinMarca`, sin edición) o, días pasados, Faltas. En celular, una sola tarjeta con 4 números.
  - Pestañas por estado con cantidades (`tabsEstado`) + Lista/Mapa; debajo buscador («Buscar en la lista»), `FiltroSelect` Área y Empresa, Exportar.
  - Lista = tabla (`FotocheckRow`, `filaGrid(modoEdicion)`: en modo edición columnas más anchas). Debajo de `lg` es una fila compacta. Nombres y áreas con `nombrePropio` (solo visual). Origen con `origenDe(notas)` + `ORIGEN_UI`; estado con `ESTADO_UI`.
  - Columna derecha (≥1400 px, solo en Lista): «Cómo marcaron» y Cumpleaños compacto.
  - Mapa: ancho completo + `MapaLista` (Oficina / En campo / Sin ubicación). Pines `PinPersona` (borde del color del tipo), grupos «+n» si caen a ~10 m, `TarjetaMapa` al elegir (Cómo llegar, Ver registro), tipos como filtros (`tiposOcultos`). Inclinación 45°, `encuadrarMapa()` al cargar. En celular el mapa necesita alto fijo (`w-full lg:flex-1`, no `flex-1`).
  - El modo edición sigue con el atajo de teclado EDITAR.
  - **Motivos en «Sin marcar»** (dic 2026, lienzo «Asistencia: motivo en «Sin marcar»»). La pestaña tiene dos grupos (`ListaSinMarcar`, `FilaMotivo`): «Sin motivo» con botón **Poner motivo** y «Con motivo hoy» (`baseConMotivo`: estados de `ESTADOS_CON_MOTIVO`) con etiqueta, fechas, «vuelve …» y comentario. La tarjeta «Con motivo» de `KpiBand` dice el detalle (`detalleOtros`).
    - Ventana `components/PonerMotivo.tsx`; guardado en `utils/motivos.ts` (`guardarMotivo`): Vacaciones = fila `aprobada` en `vacaciones_solicitudes` (descuenta saldo, igual que el registro manual de Vacaciones); Descanso médico = filas `DESCANSO MEDICO` en `registro_asistencias` (`registrarDescansoMedico`, también la usa la ventana Descanso médico); Licencia con/sin goce, Permiso y Otro = tabla **`licencias`** (dni, tipo `LICENCIA_CON_GOCE|LICENCIA_SIN_GOCE|PERMISO|OTRO`, fecha_inicio, fecha_fin, comentario; RLS anon igual que `descansos_medicos_solicitudes`; en realtime). Aviso si se cruza con otro motivo (`buscarCruce`, no bloquea). Solo las licencias se quitan desde la fila.
    - `fetchData` arma registros sintéticos `LICENCIA` / `PERMISO` / `OTRO MOTIVO` con `_motivo` (`etiqueta`, `desde`, `hasta`, `comentario`, `licenciaId`); vacaciones y descansos aprobados también llevan `_motivo`. Esos días no son falta en el día, en el Excel por rango ni en Analítica (`loadLicenciaKeys` en `utils/attendance.ts`).
    - Hoy, la lista se recarga sola (`fetchData(fecha, true)`, sin «Buscando…») cuando cambian `vacaciones_solicitudes`, `descansos_medicos_solicitudes` o `licencias`.
    - La app Android no lee `licencias`: su historial todavía muestra esos días como falta.
- **Analítica (`app/metricas/page.tsx`), rediseño dic 2026** (lienzo, «Panel RRHH: Analítica nueva»). Cálculos puros en `utils/analitica.ts` (`node scripts/analitica-check.mjs`):
  - Unidad = persona-día: el primer ingreso decide puntual/tarde; los reingresos no suman y feriado/vacaciones/descanso no cuentan. Minutos tarde desde el límite (9:05 oficina y externo, 7:35 obra; nocturno sin límite). «Sin salida» solo cuenta días ya cerrados.
  - Rango con atajos (7 días, 30 días, Este mes, Mes pasado, Elegir) que se guarda en la URL (`?from=&to=`); área; Exportar = Excel con gráficas (cada tarjeta con `exportRef`) o Imprimir. Carga también el periodo anterior del mismo largo para las flechas de los 5 números.
  - Gráficas: por día (barras apiladas; más de 45 días = por semana; clic abre `/?fecha=AAAA-MM-DD` en el inicio), día de la semana, hora de llegada (tramos de 5 min que cortan justo en el límite), llegada mediana por día, mes de un vistazo (calendario de calor), por área, cómo marcaron, duración de la jornada; tabla por persona ordenable con tira de los últimos 22 días.
  - Animaciones con framer-motion: barras crecen desde abajo (`originY: 1`, no `transformOrigin`), líneas se dibujan (`pathLength`), números suben (`Numero`). `MotionConfig reducedMotion="user"`. Las gráficas miden su ancho con `useAncho` (ResizeObserver; ignora 0 para no desmontarse).
  - Ojo al probar: la captura de página completa de Playwright redibuja las gráficas a mitad de animación; alargar la ventana y esperar.
- `utils/texto.ts`: `nombrePropio`, `getInitials`, `PARTICULAS`. `components/animado.tsx`: `useAncho`, `Numero`, `EASE`, `Iniciales` (Analítica y Vacaciones).
- **Vacaciones (`app/vacaciones/page.tsx`), rediseño dic 2026** (lienzo, «Panel RRHH: Vacaciones nueva»). Solo cambió la vista; saldos, vencimientos, renovación (`fetchAll` escribe en `vacaciones_saldos` al abrir si toca renovar), Excel de plantilla y ventanas siguen igual.
  - 5 números (Por aprobar lleva a la lista, De vacaciones hoy, Salen en 30 días, Días gozados con barras por mes, Saldo por gozar con lo que vence en 45 días).
  - «¿Quién sale?» (`QuienSale`): 6 semanas (3 en celular) desde el lunes; aprobadas azul, por aprobar punteadas, feriados de `/api/feriados`.
  - Solicitudes (`TarjetaSolicitud`): pestañas Por aprobar / Recientes; saldo que le queda, aviso si se cruza con alguien de su área o si no le alcanza (no bloquea). Las **pendientes** se muestran siempre (aunque sean de otro año) y no las corta el límite.
  - Control anual: mismas columnas, empleado fijo a la izquierda, meses con color, mes actual, acciones al pasar el mouse (siempre visibles en pantallas táctiles), áreas plegables, filtros Vencen pronto / Saldo alto. En celular, tarjetas con los 12 meses. Cabe sin deslizar desde 1280 px (la columna # se oculta si el contenedor mide menos de 1200 px).
- La barra izquierda es `components/AdminSidebarShell.tsx` (abre ventanas del inicio con eventos `ruag-open-<x>` o `/?open=<x>`). Diseño «opción B» (dic 2026): íconos lucide en cuadritos con color propio (sin GIF), grupos Asistencia / Solicitudes / Reportes / Ajustes, activo con fondo azul y barrita, pendientes en rojo, 72 px cerrada (nombre al pasar el mouse con `Tooltip`) y 248 px abierta, pie con «Reloj de oficina» (última marca de hoy con huella; no sabe si el equipo está conectado) y Contraer. En celular el mismo menú sale desde la izquierda (Escape cierra). Las fechas de los enlaces se calculan en hora de Lima para que servidor y navegador coincidan (evita el error de hidratación).
- **Notificaciones reales** (dic 2026, lienzo «Notificaciones reales»): textos y reglas en `utils/avisos.ts` (prueba `node scripts/avisos-check.mjs`), envío en `utils/avisos-envio.ts` (Android: FCM HTTP v1 con `FIREBASE_SERVICE_ACCOUNT`; PWA: Web Push con `NEXT_PUBLIC_VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`, librería `web-push`). Suscripciones en `push_subscriptions`, una por DNI, solo vía `/api/avisos/registrar` (exige la sesión activa; sin políticas anon).
  - Huella: `app/iclock` avisa ingreso (a tiempo / «N min tarde» desde 9:05), reingreso y salida (jornada del día) con `after()`; marcas de más de 2 h no avisan.
  - `/api/avisos/programados` {tipo: cumple | almuerzo | retorno}: lo llama pg_cron (8:00, 12:00 y 1:55 p. m. Lima). Sin llave: solo dentro de su ventana y una vez al día (`avisos_enviados`). Almuerzo/retorno: lun–vie, sin feriados, a quien tiene ingreso hoy.
  - `/api/avisos/vacacion` {id}: lo llama un trigger de `vacaciones_solicitudes` (pg_net) al pasar a `aprobada`; una vez por solicitud, nunca de vacaciones ya pasadas.
  - Ojo al probar en local: dentro de la ventana de hora, `programados` envía de verdad.
  - PWA: tarjeta «Activa tus avisos» (`TarjetaAvisos` en `app/escaner/page.tsx`, «Ahora no» 7 días; en iPhone sin instalar explica «Agregar a inicio»). El permiso se pide solo con un toque.
- **Reingresos en la lista del inicio** (`marcarReingresos` en `app/page.tsx`, dic 2026): el primer ingreso del día (por DNI y `fecha`) decide puntual/tarde; los siguientes llevan `_primero`, se ven como «Reingreso» (celeste, hora en gris, sin botón ⇄) justo debajo del primero, no suman en Puntuales/Tardanzas y en el Excel salen como REINGRESO.
- La columna derecha del inicio depende del ancho disponible (`@container` en `<main>`, `@min-[1250px]`), así se oculta si la barra está abierta en pantallas de 1440.
- **Asistencia manual** (`ModalAsistenciaManual` en `app/page.tsx`, lógica en `utils/manual.ts`, prueba `node scripts/manual-check.mjs`): segundo ítem de la barra, para quien no pudo marcar (sin celular, olvido, falla del equipo).
  - Trabajador → muestra lo que ya tiene ese día (por `fecha`). Con ingreso sin salida ofrece «Registrar salida» sobre ese registro (PATCH, no crea otro).
  - Nuevo ingreso: Oficina/Externo puntual hasta 9:05, Obra hasta 7:35, **Nocturno** (dic 2026, pedido de RRHH) y reingreso siempre puntual. Tipos en 4 columnas (2×2 en celular). Salida opcional; si es más temprano que el ingreso, es del día siguiente. Sin fechas ni horas futuras.
  - Horas en el reloj del país del trabajador (`isoLocal`), nunca el de la computadora (el registro manual antiguo usaba `new Date('yyyy-MM-dd').setHours`, que corría el día).
  - Nota: `Ingreso en: <lugar> [Manual RRHH: <motivo>]` (Obra), `Marcación Externa: …` (Externo), `Turno Nocturno[: lugar] [Manual RRHH: …]` (Nocturno) o `[Manual RRHH: …]` (Oficina). La lista muestra la etiqueta MANUAL (`esManual`). Lo manual no entra al ranking; una salida manual sobre un registro de oficina suma ` [OFICINA]` para que siga en el ranking.

## Reglas de diseño

- Tokens de `.worker-theme` (`--bg`, `--surface`, `--surface-2`, `--border`, `--text-1/2/3`, `--blue(-light)`, `--green(-light)`, `--amber(-light)`, `--red(-light)`). Texto gris de detalle: `#64748B` (`--text-3` no alcanza 4.5:1 en texto pequeño). Verde texto `#047857`, ámbar texto `#B45309`.
- Tarjetas: `rounded-3xl`, borde 1 px, `p-[18px]`, `gap-4` entre tarjetas.
- Movimiento: entrada del inicio 260 ms `out(3)` con stagger 40 ms, sin rebote; cambios de estado fundido 200 ms o spring `bounce: 0`; respetar `prefers-reduced-motion`. Nada de `outBack` ni duraciones de 600 ms en pantallas diarias.
- Probar a 320, 375 y 1280 px: sin desborde horizontal; en <350 px las píldoras Obra/Externo/Nocturno muestran solo texto.

## Reglas de trabajo (del dueño del proyecto)

1. Antes de programar cambios de UI: lienzo Design con antes/después y casos extremos; esperar su visto bueno. Lienzo actual: https://claude.ai/artifact/WkPDpW9xvvf5Kobk33Msws
2. Implementar por partes y probar cada una en el navegador (celular y escritorio) con datos simulados (`page.route`), nunca escribiendo en producción.
3. **No hacer push a `main` sin su confirmación** (es producción). Publicar recién cuando Diego confirme que todos tienen su **huella** registrada en el equipo con su DNI (al publicar, el rostro deja de contar como asistencia).
4. Al terminar, actualizar este archivo.

## Pruebas locales

- El puerto 3000 lo ocupa otra app: usar el servidor de vista previa `ruag-web-3001`.
- Playwright: `C:/Users/cesar/AppData/Local/npm-cache/_npx/9833c18b2d85bc59/node_modules/playwright-core` (canal `chrome`). En `page.route`, la ruta registrada al final se aplica primero.
