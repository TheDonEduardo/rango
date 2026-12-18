# Persistencia real: opciones y recomendación

**Estado: hecho en código y proyecto de Supabase creado y configurado en `src/config.js` (cuentas activas solo en getrango.app).** `src/sync.js` (cuentas con código de un solo uso, fusión y sincronización) y `docs/supabase.sql` (tabla `progreso`, seguridad por fila y `borrar_cuenta()`). Para activarlo:

1. (Hecho) Crea un proyecto en supabase.com, en la región de Irlanda (eu-west-1, UE).
2. (Hecho) En el editor SQL, ejecuta `docs/supabase.sql`.
3. En Authentication → URL Configuration, pon la dirección donde publiques Rango como «Site URL» (ya puesta: `https://getrango.app`). Ya no hace falta añadirla a «Redirect URLs» para el acceso: la app no usa redirección (solo hace falta si otra función de Supabase la pide).
4. (Hecho) Copia la URL del proyecto y la clave «anon» (Project Settings → API) en `SUPABASE_URL` y `SUPABASE_ANON` de `src/config.js`. Las cuentas solo se ofrecen en el hostname de `CUENTAS_HOST` (`getrango.app`; también `localhost` y `127.0.0.1` para desarrollo y e2e): en `thedoneduardo.github.io` quedan desactivadas aunque estén las claves. La clave «service_role» no va nunca en la app ni en el repositorio.
5. Personaliza el correo en Authentication → Email Templates: las plantillas **Magic Link** (acceso de quien ya tiene cuenta) y **Confirm signup** (la que Supabase usa la primera vez, con `create_user:true`) DEBEN incluir el código con `{{ .Token }}` (p. ej. «Tu código de Rango: {{ .Token }}») y NO deben llevar `{{ .ConfirmationURL }}` (un enlace abriría otro navegador y no entraría en la app), en español; si «Confirm signup» no lleva `{{ .Token }}`, quien se registra por primera vez no recibe código; en Authentication → Sign In / Providers → Email pon la longitud del OTP en 6 (o hasta 8: el campo de la app acepta de 6 a 8 dígitos) y, antes de abrirlo al público, configura un SMTP propio: el de Supabase solo envía unos pocos correos por hora.
6. Revisa con un profesional la política de privacidad de la app (Privacidad, en el pie del inicio): ya explica qué guarda la cuenta y dónde.

Seguridad del acceso: la app pide a Supabase un código de 6 dígitos (`POST /auth/v1/otp`, `create_user:true`, sin `redirect_to`) y lo canjea en `POST /auth/v1/verify` (`type:'email'`, correo y código); la respuesta trae la sesión. No hay enlace, redirección ni tokens en la dirección, así que funciona en la PWA instalada de iOS (un enlace abriría Safari, con otro almacenamiento) y no existe la fijación de sesión por enlace que cubría el antiguo nonce. Supabase limita los intentos de verificación (error 429, que la app muestra como «demasiados intentos»); ese límite es por IP, así que revisa «token verifications» en Authentication → Rate Limits (varias personas tras la misma IP, p. ej. un aula, comparten cupo). Un código de 6 dígitos tiene un millón de combinaciones: valora subir el OTP a 8 dígitos en Providers → Email (la app acepta de 6 a 8 dígitos). Si hay una sesión de otro usuario, pide confirmación antes de cambiar. Al arrancar, la app borra la marca `rango.pendiente` del sistema anterior y limpia de la dirección cualquier `#access_token` heredado sin usarlo. Las copias y los estados remotos se sanean antes de aplicarlos (`limpiarEscalares` en `src/state.js`).

Progreso de varias cuentas en el mismo navegador: el progreso local lleva un dueño (`rango.dueno`, el id de la última cuenta con la que se sincronizó o cerró sesión). Al entrar con otra cuenta no se fusiona: se aparca en `rango.v1.aparcado.<id>` (en este navegador, no se sube) y la cuenta nueva parte de su fila del servidor (o de cero); al volver la primera, se recupera lo aparcado y se fusiona con su fila. Si el progreso no tiene dueño (se usó sin cuenta), se fusiona con la primera cuenta que entre, que es el caso «empecé sin cuenta y creo una». Cerrar sesión no borra el progreso, solo lo deja marcado con su dueño. Borrar la cuenta quita el dueño: el progreso local pasa a ser de quien use el dispositivo. Rango Plus no usa nada de esto: el acceso nunca sale del estado guardado (ver «Antes de cobrar»).

## Antes de activar cuentas

Configuración del panel de Supabase que no está en el código (hazla antes de poner `SUPABASE_URL` y `SUPABASE_ANON`):

- **CAPTCHA** (hecho: Turnstile activo en Supabase): implementado con Cloudflare Turnstile (`src/captcha.js`). La clave pública (`TURNSTILE_SITEKEY` en `src/config.js`, vacía = sin CAPTCHA) vale solo en `getrango.app`; la SECRETA va solo en Supabase → Authentication → Attack Protection (Enable CAPTCHA protection, proveedor Turnstile), nunca en el repositorio. El widget se carga desde `challenges.cloudflare.com` solo al mostrar el formulario de correo (la CSP lo admite en `script-src` y `frame-src`, en index.html y `_headers`) y el token (de un solo uso) viaja en `gotrue_meta_security.captcha_token` de `POST /auth/v1/otp`. Para probar en localhost usa la clave de pruebas `1x00000000000000000000AA` (siempre pasa) solo en un script de prueba. Si activas la protección en Supabase sin clave pública en la app, nadie podrá pedir códigos.
- **SMTP propio con límite (HECHO, 18 dic 2026)**: el correo del código sale por Cloudflare Email Service (smtp.mx.cloudflare.net, puerto 465, usuario `api_token`, contraseña = token de API con solo el permiso «Email Sending: Edit», guardado únicamente en Supabase → Authentication → Emails → SMTP Settings). Remitente «Rango <no-reply@getrango.app>». Dominio dado de alta en Email Sending: SPF y DKIM en `cf-bounce.getrango.app`, DMARC `p=reject` en `_dmarc.getrango.app`; plan Workers Paid. Límite de Supabase: 150 correos por hora (Rate Limits); pon también el límite por dirección bajo (un código por usuario cada 60 s; la app ya espera 60 s para reenviar). Para rotar el token: crear uno nuevo en Cloudflare con el mismo permiso, pegarlo en Supabase → Authentication → Emails → SMTP Settings y revocar el anterior. Antes de la mudanza se usó Gmail (smtp.gmail.com, ~500 correos al día).
- **Caducidad corta del código**: Authentication → Sign In / Providers → Email → «OTP expiry» en 900 s (15 minutos) o menos; con el código caducado la app dice que no es correcto o ha caducado y se pide otro. Longitud del OTP: 6.
- **Redirect URLs exactas**: el acceso por código no las usa; deja solo la dirección de producción (y, si hace falta, `http://localhost:5173` mientras pruebas), sin comodines. El «Site URL» es la misma dirección. Quita cualquier `*` o dominio de prueba antes de abrir.
- **Permisos de la tabla**: tras ejecutar `docs/supabase.sql`, comprueba en el editor SQL con `\dp public.progreso` que `authenticated` solo tiene `arwd` (select, insert, update, delete) y no `D` (truncate) ni `x`/`t`, y que `anon` no aparece. La seguridad por filas (RLS) no protege contra `TRUNCATE`.
- **Reutilización del refresh token**: deja activada la detección de reutilización (Authentication → Sessions, «Detect and revoke potentially compromised refresh tokens») y fija un tiempo máximo de sesión y de inactividad (esas opciones son del plan Pro).
- **`create_user`**: la app pide el código con `create_user: true` (crea la cuenta si no existe). Valora ponerlo a `false` y separar «Crear cuenta» de «Entrar», o desactivar los registros nuevos si lo abres solo a un grupo.
- **Dominio propio**: cumplido (https://getrango.app/, Cloudflare Pages). El origen de `*.github.io` se comparte entre páginas del mismo usuario y no debe usarse con cuentas: `CUENTAS_HOST` (`src/config.js`) las desactiva fuera de getrango.app, así que GitHub Pages puede seguir publicado. Queda el CAPTCHA y fijar `connect-src` (siguiente punto).
- **Cloudflare Pages y `frame-ancestors`**: la cabecera `Content-Security-Policy` de `_headers` lleva `frame-ancestors 'none'`; solo funciona como cabecera, no como meta, y GitHub Pages no la sirve. Con Cloudflare Pages (ya en uso) nadie puede meter Rango en un iframe ajeno.
- **`connect-src` exacto** (hecho): en `_headers` y en la meta de `index.html` y `bienvenida.html`, cambia `https://*.supabase.co` por la URL exacta del proyecto (`https://<ref>.supabase.co`), para que un script inyectado no pueda enviar datos a otro proyecto de Supabase.
- Ejecuta `docs/supabase.sql` completo: lleva la restricción de tamaño del estado (1 MiB), `actualizado` puesto por el servidor, `revoke all … from anon` y `borrar_cuenta()` con `search_path` vacío.

## Antes de cobrar

Hoy `PLUS=false` y la app es idéntica a antes. Con `PLUS=true` ya no se concede acceso con nada que venga del usuario (`S.plus` se descarta siempre: `plusLimpio` devuelve `null` para `localStorage`, copias importadas y la fila remota, y `fusionar` no lo mezcla). `accesoPlus(s, acceso)` en `src/plus.js` solo mira el `acceso` del servidor (`fijarAcceso({hasta:'AAAA-MM-DD'})`, en memoria). Falta:

1. **Tabla `suscripciones`** (`user_id`, `hasta`, `estado`, `stripe_id`) con RLS de solo lectura de la fila propia (`select` con `auth.uid() = user_id`) y sin `insert`/`update`/`delete` para `authenticated` ni `anon`. La escribe únicamente el webhook de Stripe, en una Edge Function que verifica la firma del evento y usa la clave de servicio (`service_role`, solo en los secretos de la función, nunca en la app).
2. **Lectura en `src/sync.js`**: tras iniciar sesión (y al renovar el token), leer la fila de `suscripciones` y llamar a `fijarAcceso({hasta})`; sin fila o vencida, `fijarAcceso(null)`. Al cerrar sesión, `fijarAcceso(null)`.
3. **Contenido de pago servido por un endpoint autenticado**: los `src/content/cuerpos-<ruta>.json` son públicos y contienen todos los ejercicios y guías (`units.json` es solo el esqueleto: ids, tipos y títulos), así que bloquear la interfaz no basta (cualquiera los descarga). Hay que servir los cuerpos de pago (ya están separados por ruta) desde una Edge Function que compruebe la suscripción. El service worker (`sw.js`, `PRECACHE`) solo debe precachear lo gratuito; lo de pago, solo con sesión de pago y sin guardarlo en la caché compartida.
4. **Prueba de que editar `localStorage` no da acceso**: ya hay un test (`test/smoke.mjs`, «Rango Plus») que importa una copia con `plus:{hasta:'2099-01-01'}` y comprueba que, con `PLUS` simulado, no abre lo de pago; añade uno equivalente contra el endpoint de contenido cuando exista.
5. Datos con licencia, revisión legal y cobro con Stripe (ver `docs/publicar.md`).

Pendiente: avisos de racha (web push), que necesitan una función programada en el servidor.

Estado actual: todo el progreso (XP, racha, lecciones hechas, repaso espaciado) vive en `localStorage` (`rango.v1`). Se pierde al borrar los datos del navegador o cambiar de dispositivo, y no permite avisos de racha.

## Qué necesita Rango

- **Cuentas** sencillas: código por correo y, opcionalmente, Google o Apple.
- **Guardar un objeto pequeño por usuario** (el estado `S`, unos pocos KB) y sincronizarlo entre dispositivos.
- **Seguir funcionando sin conexión** (es una PWA): localStorage como caché y sincronización cuando haya red.
- **Avisos de racha** (web push): requieren un servidor que envíe la notificación a la hora adecuada.
- **RGPD**: datos alojados en la UE, política de privacidad y borrado de cuenta.

El volumen es mínimo: con 10.000 usuarios activos, cada uno sincronizando unas pocas veces al día, hablamos de decenas de miles de escrituras diarias y unos pocos cientos de MB.

## Comparativa

Precios de 2026 según fuentes de terceros (ver al final). **Confírmalos en la página oficial antes de contratar.**

| | Supabase | Firebase | Cloudflare Workers + D1 | Backend propio (VPS + PocketBase) |
|---|---|---|---|---|
| Base de datos | PostgreSQL | Firestore (documentos) | SQLite gestionado | SQLite |
| Cuentas incluidas | Sí (correo, enlace mágico, Google, Apple) | Sí (correo, Google, Apple) | No: hay que montarlas o usar otro servicio | Sí (PocketBase las trae) |
| Plan gratuito | 500 MB de base de datos, 50.000 usuarios activos/mes; **el proyecto se pausa tras una semana sin actividad** | Firestore 1 GiB, 50.000 lecturas y 20.000 escrituras al día; al agotar la cuota deja de responder hasta el día siguiente | 5 GB, 5 M filas leídas y 100.000 escritas al día | No hay: pagas el servidor |
| Plan de pago | Pro: 25 $/mes | Blaze: pago por uso (céntimos a esta escala) | Workers Paid: ~5 $/mes | VPS: ~5 €/mes |
| Avisos de racha | Edge Functions + tareas programadas (pg_cron) con web push | Cloud Messaging (gratis) + Cloud Functions programadas (requiere Blaze) | Workers con cron | Tarea programada en el servidor |
| Alojamiento en la UE | Sí (región Irlanda, entre otras) | Sí (ubicaciones europeas) | Sí, con restricción de jurisdicción | Donde elijas |
| Código en la app | Cliente JS oficial o llamadas REST; seguridad con políticas por fila | SDK de Firebase (pesado) | Todo a medida | SDK pequeño |
| Dependencia del proveedor | Baja: es Postgres estándar, exportable | Alta: modelo y SDK propios | Media | Ninguna |
| Mantenimiento | Bajo | Bajo | Medio (más código propio) | Alto (copias, actualizaciones, seguridad) |
| Esfuerzo de integración | Bajo | Bajo-medio | Alto | Medio |

## Recomendación: Supabase

1. **Encaja con la app tal como es**: front estático sin servidor propio; las políticas de seguridad por fila permiten que cada usuario lea y escriba solo su fila directamente desde el navegador.
2. **Cuentas resueltas** con código por correo, sin contraseñas que gestionar.
3. **Datos en la UE** (Irlanda) para el RGPD.
4. **Sin atarse**: es PostgreSQL; si algún día conviene, se exporta y se lleva a cualquier sitio.
5. **Coste**: gratis para probar con un grupo cerrado; 25 $/mes en cuanto haya usuarios reales. El plan Pro hace falta antes del lanzamiento porque el gratuito **pausa el proyecto tras una semana sin actividad**.

Firebase sería la alternativa si los avisos push fueran lo prioritario (Cloud Messaging es gratis y muy probado), a cambio de más dependencia de Google y un SDK más pesado.

## Stack: no hace falta migrar

La persistencia no exige cambiar a Vite + TypeScript. Se añade un módulo `src/sync.js` (unas 200 líneas) y la app sigue en JavaScript sin dependencias de compilación. Migrar el stack es una decisión aparte, para cuando el código crezca.

## Diseño de la sincronización (propuesta)

- **Tabla** `progreso (user_id, estado jsonb, actualizado timestamptz)`, una fila por usuario, con política «solo el propio usuario».
- **Sin conexión primero**: la app sigue escribiendo en localStorage; al haber red, sube el estado con unos segundos de retraso para agrupar cambios.
- **Fusión** al entrar desde otro dispositivo, campo a campo para no perder nada:
  - `done`: unión, con la mejor precisión de cada lección.
  - `xp`: el mayor de los dos.
  - `srs`: por ejercicio, el registro con la fecha de repaso más reciente.
  - Racha y meta diaria: la del último día con actividad.
- **Cuenta opcional**: se puede usar sin registrarse, como ahora; al crear cuenta, el progreso local se sube.
- **Borrado de cuenta** desde la app (RGPD).

## Qué hace falta de ti

1. Elegir proveedor (recomendado: Supabase).
2. Crear el proyecto en la región de Irlanda y darme la URL del proyecto y la clave pública («anon key»). La clave pública está pensada para ir en el navegador; la de servicio nunca debe compartirse ni subirse al repo.
3. Decidir el nombre y el remitente de los correos de acceso.
4. Una política de privacidad (la redacto como borrador; conviene que la revise un profesional, igual que el aviso legal).

## Fuentes

- Supabase: [Jetadmin, guía de precios 2026](https://www.jetadmin.io/blog/supabase-pricing-2026-guide-to-plans-limits-and-real-world-costs/), [MakerKit](https://makerkit.dev/blog/saas/supabase-pricing), [Costbench, plan gratuito](https://costbench.com/software/database-as-service/supabase/free-plan/). Oficial: supabase.com/pricing.
- Firebase: [Activepieces, precios 2026](https://www.activepieces.com/blog/firebase-pricing-2026-plans-costs-and-free-limits.md), [Magora](https://magora-systems.com/firebase-pricing/), [DEV Community, Spark frente a Blaze](https://dev.to/androve2k/spark-vs-blaze-the-firebase-pricing-guide-i-wish-id-read-sooner-onb). Oficial: firebase.google.com/pricing.
- Cloudflare: [documentación de precios de D1](https://9a51ac8b.previews.developers.cloudflare.com/d1/platform/pricing/index.md), [Cloud Pricing Tracker](https://cloud-pricing-tracker.pages.dev/services), [Activepieces, precios de Workers](https://www.activepieces.com/blog/cloudflare-workers-pricing-2026-free-vs-paid-plans.md). Oficial: developers.cloudflare.com/d1/platform/pricing.
