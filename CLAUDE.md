# RUAG Jornada — web (PWA del trabajador + panel RRHH + API)

Next.js 16 / React 19 / Tailwind v4 / framer-motion / anime.js, desplegado en Vercel (`fichaje-ruag-web.vercel.app`, push a `main` = producción). Supabase compartido con la app Android `C:\Users\cesar\AndroidStudioProjects\FichajeRuag`.

## Reloj facial (ADMS)

- `app/iclock/[...path]/route.ts` recibe al ZKTeco SenseFace M2F-LR (serie `UFS2261400067`; `ZK_DEVICE_SN` en Vercel reemplaza la lista). Rutas: `GET /iclock/cdata` (configuración), `POST /iclock/cdata?table=ATTLOG` (marcas), `GET /iclock/getrequest`.
- Lógica pura y probada en `utils/zkteco.ts` (`node scripts/zkteco-check.mjs`): PIN = DNI (se prueba con cero inicial), marca = ingreso (`notas = "Escaner Oficina"`), con ingreso abierto se ignora, estado 1/5 = salida, reenvíos/dobles lecturas (2 min) y marcas de más de 24 h se descartan. Reingreso tras salida = PUNTUAL (como Android).
- Logs: Vercel → runtime logs con `[zkteco]` (plan Hobby: solo 1 hora).

## PWA del trabajador (`app/escaner/page.tsx`)

- Sin QR ni cámara (se quitó `@yudiel/react-qr-scanner`) y sin entrada de oficina sin conexión.
- **Inicio = dashboard** (VISTA 1): `HoyCard` (espera del facial cada 5 s con la pestaña visible / ingreso con Ver fotocheck y Marcar salida → `handleSalida`), Obra/Externo/Nocturno dentro de la tarjeta Hoy, `SemanaCard`, `DatoTile` Ranking/Vacaciones, `ProximoCard`. El fotocheck (VISTA 2) se abre encima con "‹ Inicio" (`verFotocheck`).
- Mismas reglas que Android: faltas como el Historial, ranking = llegadas de oficina hoy (Lima), vacaciones con `derivedVacationBalances`, feriados por `/api/feriados` (la tabla `sys_doc_cache` no es legible con la llave anónima).

## Panel RRHH

- `app/vacaciones/page.tsx`: las solicitudes **pendientes** se muestran siempre (aunque sean de otro año) y no las corta el límite de 12.

## Reglas de diseño

- Tokens de `.worker-theme` (`--bg`, `--surface`, `--surface-2`, `--border`, `--text-1/2/3`, `--blue(-light)`, `--green(-light)`, `--amber(-light)`, `--red(-light)`). Texto gris de detalle: `#64748B` (`--text-3` no alcanza 4.5:1 en texto pequeño). Verde texto `#047857`, ámbar texto `#B45309`.
- Tarjetas: `rounded-3xl`, borde 1 px, `p-[18px]`, `gap-4` entre tarjetas.
- Movimiento: entrada del inicio 260 ms `out(3)` con stagger 40 ms, sin rebote; cambios de estado fundido 200 ms o spring `bounce: 0`; respetar `prefers-reduced-motion`. Nada de `outBack` ni duraciones de 600 ms en pantallas diarias.
- Probar a 320, 375 y 1280 px: sin desborde horizontal; en <350 px las píldoras Obra/Externo/Nocturno muestran solo texto.

## Reglas de trabajo (del dueño del proyecto)

1. Antes de programar cambios de UI: lienzo Design con antes/después y casos extremos; esperar su visto bueno. Lienzo actual: https://claude.ai/artifact/WkPDpW9xvvf5Kobk33Msws
2. Implementar por partes y probar cada una en el navegador (celular y escritorio) con datos simulados (`page.route`), nunca escribiendo en producción.
3. **No hacer push a `main` sin su confirmación** (es producción). El retiro del QR espera a que Diego confirme que todos están registrados en el facial con su DNI.
4. Al terminar, actualizar este archivo.

## Pruebas locales

- El puerto 3000 lo ocupa otra app: usar el servidor de vista previa `ruag-web-3001`.
- Playwright: `C:/Users/cesar/AppData/Local/npm-cache/_npx/9833c18b2d85bc59/node_modules/playwright-core` (canal `chrome`). En `page.route`, la ruta registrada al final se aplica primero.
