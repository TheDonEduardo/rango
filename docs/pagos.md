# Pagos de Rango Plus (Stripe)

Estado: **modo prueba**, de extremo a extremo y sin activar para los usuarios (`PLUS=false`, `PAGOS=false`, `ABIERTO=false` en `src/config.js`). En getrango.app no se ve nada de pago; en `localhost` y `127.0.0.1` sí (`pagosVisibles`), para probar.

## Arquitectura

```
Navegador (Rango, getrango.app)                Supabase (Irlanda, eu-west-1)                     Stripe (modo prueba)
-------------------------------                ------------------------------                    --------------------
sync.js: crearPago(plan) ---JWT usuario---->   Edge Function crear-pago ------------------------> Customer + Checkout Session
   <---------- {url} ------------------------    (verifica JWT con Auth, guarda stripe_customer)    (suscripción; 7 días solo anual)
location.assign(url) ---------------------------------------------------------------------------> checkout.stripe.com
                                                                                                    (Managed Payments: Stripe vende y gestiona el IVA)
sync.js: abrirPortal() ---JWT usuario---->     Edge Function portal --------------------------> Billing Portal Session
                                                                                                          |
                                               Edge Function stripe-webhook  <---- firma Stripe-Signature +  eventos
                                                 (verify_jwt=false; vuelve a pedir la suscripción a Stripe y
                                                  hace upsert con service_role)
                                                         |
                                               tabla public.suscripciones (RLS: el usuario solo SELECT de su fila)
sync.js: leerSuscripcion() --GET REST------->  (select precio, estado, fin_periodo, cancela_al_final)
   -> suscripcion.js (MEMORIA de la sesión) -> acceso.js tienePlus() / plus.js accesoPlus()
```

Regla de oro: **el acceso no sale nunca de lo que guarda el navegador**. `suscripcion.js` guarda la última fila del servidor solo en memoria; `S.plus`, copias y estados remotos se descartan (`plusLimpio`). Sin conexión al abrir la app no hay Plus hasta la primera sincronización (decisión consciente: preferimos no dar acceso a darlo por una copia local manipulable).

### Quién tiene acceso (`accesoDe` en `src/suscripcion.js`)

Acceso si `estado` es `trialing`, `active` o `past_due` **y** `fin_periodo` es futuro. Sin `fin_periodo` válido no hay acceso. `past_due` (cobro fallido, Stripe reintenta) da acceso solo con un margen corto: hasta 7 días (`GRACIA_PAGO_DIAS`) desde `fallo_desde`, el primer fallo, que pone el webhook al ver `past_due` y limpia al salir de ese estado; sin `fallo_desde` no hay acceso, y nunca pasa del fin del periodo. `unpaid`, `canceled`, `incomplete`, `incomplete_expired` y `paused` no dan acceso. Una suscripción con `cancela_al_final` sigue activa hasta `fin_periodo`. La pantalla de un `past_due` dice «Hay un problema con tu pago: actualiza tu método de pago en Gestionar suscripción» (sin fecha de fin).

**Configuración en Stripe (la hace el propietario, también en live):** Panel → Configuración → Facturación → Suscripciones y correos → «Gestionar pagos fallidos de suscripciones» (Manage failed payments for subscriptions) → «Si fallan todos los reintentos» (If all retries for a payment fail): elegir **«Cancelar la suscripción» (Cancel the subscription)**, no «Marcar la suscripción como impagada». Así `past_due` no se queda abierto indefinidamente; el webhook recibe `customer.subscription.deleted`.

### Qué ve el usuario según el estado (app)

- Botón de la cuenta y de planes según el ESTADO, no según la existencia de la fila: `trialing|active|past_due|unpaid|paused` → «Gestionar suscripción»; sin fila, `incomplete`, `canceled` o `incomplete_expired` → «Ver planes» (`situacionPlan` en `suscripcion.js`).
- «Empezar 7 días gratis» solo si nunca hubo suscripción (sin fila, o fila `incomplete` sin `stripe_subscription`: `puedePrueba`); si no, «Suscribirme al plan anual».
- Sin haber podido leer el servidor en esta sesión (sin conexión) no es lo mismo que «sin suscripción»: «No hemos podido comprobar tu plan sin conexión» y no se ofrece pagar.
- Al volver de Stripe (`?pago=ok`, tratado antes del primer `render()` y solo con cuenta y sesión) `ses.pagoConfirmando` desactiva los pagos mientras se lee la suscripción con espera creciente (~60 s, `confirmarSuscripcion`); si se agota, «Aún no la hemos confirmado; vuelve a abrir esta pantalla en unos minutos» y sin planes.

## IDs de Stripe (modo prueba; no son secretos)

| Cosa | Id |
|---|---|
| Producto «Rango Plus» (`txcd_10103000`) | `prod_VoGBZGsZPWbH9u` |
| Mensual, 6,99 €/mes (`rango_mensual`) | `price_1Umdf0DjlXom3h14MWuakMiE` |
| Anual, 49,99 €/año (`rango_anual`), 7 días de prueba en la sesión | `price_1Umdf0DjlXom3h14PLf53Wu3` |
| Fundadores, 39,99 €/año (`rango_fundadores`) | `price_1Umdf0DjlXom3h1424bL4WQu` |
| Portal de cliente (por defecto) | `bpc_1Umdf7DjlXom3h14O0QVFGof` |
| Webhook endpoint | `we_1UmdieDjlXom3h14NFmJJSr0` |

Los precios llevan IVA incluido (`tax_behavior: inclusive`). Las funciones buscan el precio por `lookup_key` (no llevan ids dentro): al pasar a modo real basta con crear los mismos `lookup_key` en live.

Managed Payments: la cuenta lo tiene activo por defecto (`managed_payments.enabled=true` en cada sesión de Checkout); no hace falta ningún parámetro ni versión de API especial. Con el cliente ya creado, la sesión lleva `customer_update[address]=auto` y `[name]=auto` (necesario con impuestos automáticos).

## Tabla `public.suscripciones` (`docs/supabase.sql`)

`user_id` (PK, `auth.users` con `on delete cascade`), `stripe_customer` (único), `stripe_subscription`, `precio` (`mensual|anual|fundadores`), `estado`, `fin_periodo`, `cancela_al_final`, `actualizado`, `fallo_desde` (primer cobro fallido). RLS activado; el usuario autenticado solo tiene `SELECT` sobre su fila; `anon` y `authenticated` no tienen ningún otro privilegio. Escribe solo `service_role` (las funciones).

### Borrar la cuenta con suscripción

Lo más seguro, sin dar a la app poder alguno sobre Stripe: `borrar_cuenta()` **se niega** (`raise exception 'suscripcion_activa'`) si hay una suscripción viva (`trialing`, `active`, `past_due`, `unpaid`, `paused`) que no esté ya marcada para cancelarse. La app lo traduce a «Cancélala antes en Gestionar suscripción» (`t.cuentaBorrarSusc`). También se niega con una fila `incomplete` con `actualizado` de hace menos de 1 h (pago recién iniciado). Con `cancela_al_final=true` sí se puede borrar (la baja ya está programada; si llega un evento de un usuario ya borrado, el guardado falla por clave ajena 23503 y el webhook responde 200 «usuario borrado» sin reintentos). Así nunca queda un cobro vivo sobre una cuenta borrada. El cliente de Stripe y sus facturas se conservan en Stripe por obligación legal.

## Edge Functions (`supabase/functions/`, Deno)

| Función | JWT | Qué hace |
|---|---|---|
| `crear-pago` | sí (y se verifica con Auth) | Recibe `{plan}`. Reutiliza o crea el Customer (idempotency key `rango-cliente-<user>`), crea la sesión de Checkout y devuelve `{url}`. Antes de crear el Checkout consulta en Stripe las suscripciones del customer (`GET /v1/subscriptions?customer=…&status=all`): si hay alguna viva (`trialing`, `active`, `past_due`, `unpaid`, `paused`, o `incomplete` de menos de 1 h) o la fila lo dice, devuelve `{url, portal:true}` (portal) en vez de otro Checkout, para no duplicar suscripciones si el webhook aún no ha escrito la fila (`decidirPago` en `_shared/comun.ts`, probada en `test/pagos.mjs`). La prueba de 7 días solo va en el anual y solo si el usuario nunca ha tenido suscripción. `fundadores` exige `FUNDADORES_ACTIVO=true` en Supabase. |
| `portal` | sí | Sesión del portal de cliente para su `stripe_customer`; `{url}`. |
| `stripe-webhook` | no (firma) | Verifica `Stripe-Signature` (HMAC-SHA256, comparación en tiempo constante, tolerancia 5 min). Gestiona `checkout.session.completed`, `customer.subscription.created|updated|deleted` e `invoice.payment_failed`: vuelve a pedir la suscripción a Stripe (estado actual, así es idempotente y no depende del orden) y hace upsert con `service_role`. Una suscripción antigua cancelada no pisa la vigente. Devuelve 2xx; si falla Stripe o la base, 500 para que Stripe reintente. Los registros solo llevan el tipo de evento y el mensaje técnico. |

Código compartido en `_shared/comun.ts`; la lógica del webhook en `stripe-webhook/firma.ts` (sin globales de Deno, se prueba con `node test/pagos.mjs`). CORS: solo `https://getrango.app` y `http://localhost:5173` (cualquier otro origen recibe 403). `success_url`/`cancel_url`: `https://getrango.app/?pago=ok|cancelado` (o localhost si el Origin es localhost:5173).

### Secretos (por nombre)

- `STRIPE_SECRET_KEY`: **la pone el propietario a mano** en Supabase (Edge Functions → Secrets). Sin ella, `crear-pago` y `portal` responden 503 y el webhook 500.
- `STRIPE_WEBHOOK_SECRET`: puesto (modo prueba).
- `FUNDADORES_ACTIVO` (opcional): `true` para vender el plan de fundadores.
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`: los provee Supabase.

### Despliegue

Con la API de gestión (el CLI `supabase` rechaza el token inyectado por formato): `POST /v1/projects/<ref>/functions/deploy?slug=<nombre>` multipart con `metadata` (`name`, `entrypoint_path`, `verify_jwt`) y los archivos (`<nombre>/index.ts`, `_shared/comun.ts`, y `stripe-webhook/firma.ts`). Con el CLI normal: `npx supabase functions deploy --project-ref awzrpdiksgbzfpxszpso` (`supabase/config.toml` ya fija `verify_jwt`).

## App

- `src/suscripcion.js`: fila en memoria (`fijarSuscripcion`), `accesoDe`, `pagosActivos()`.
- `src/sync.js`: `leerSuscripcion()` (tras cada sincronización, solo si `PLUS` o pagos activos), `crearPago(plan)`, `abrirPortal()` (solo aceptan direcciones `checkout.stripe.com` / `billing.stripe.com`).
- `src/acceso.js`: `tienePlus()`. `src/plus.js`: `accesoPlus` también mira la suscripción.
- `src/views/plus.js` (planes y estado), `src/views/cuenta.js` («Tu plan» y «Gestionar suscripción»), vuelta `?pago=ok|cancelado` en `app.js` (con `ok`, `confirmarSuscripcion` lee con espera creciente hasta ~60 s porque el webhook puede tardar).
- Política de privacidad: la sección «Pagos de la suscripción» (Stripe Payments Europe, Managed Payments) solo aparece con `PLUS` o pagos activos.
- CSP: `connect-src` ya incluye el proyecto de Supabase (las funciones están en ese dominio); ir a Stripe es navegación (`location.assign`), no necesita CSP.

## Probar en modo prueba (manual)

1. El propietario pega `STRIPE_SECRET_KEY` (clave secreta de prueba `sk_test_…`) en Supabase.
2. `npm run dev`, abrir `http://localhost:5173`, entrar con un correo, «Ver planes» desde la cuenta o una lección de pago (con `plusParaTest` o `PLUS=true` en local).
3. Pagar con la tarjeta de prueba `4242 4242 4242 4242`, cualquier fecha futura y CVC. Debe volver con `?pago=ok` y aparecer el plan en «Tu plan». Comprobar la fila en `suscripciones` y el evento entregado en Stripe (Developers → Webhooks).
4. Cobro fallido: `4000 0000 0000 0341`; cancelar desde «Gestionar suscripción» (debe marcar `cancela_al_final`).
5. Borrar la cuenta con suscripción viva debe negarse.

## Paso a modo real

1. Crear en Stripe (live) producto, precios con los mismos `lookup_key`, `tax_behavior: inclusive`, portal de cliente y comprobar Managed Payments.
2. Crear un webhook live con los mismos cinco eventos apuntando a `https://awzrpdiksgbzfpxszpso.supabase.co/functions/v1/stripe-webhook`.
3. Sustituir `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET` por los live **solo en Supabase** (nunca en el repositorio ni en el navegador). Hay un único proyecto de Supabase: al cambiar las claves, el modo prueba deja de funcionar a la vez.
4. Revisar precios y el plan de fundadores (`FUNDADORES_ACTIVO=true` y `FUNDADORES=true` en config.js).

## Lista de comprobación antes de cobrar

- [ ] **BLOQUEANTE (seguridad): el contenido de pago se descarga sin pagar.** `cuerpos-<ruta>.json`, `casos.json` y `semana.json` son archivos estáticos públicos, así que cualquiera puede leerlos sin suscripción (el candado de la app solo oculta la interfaz). Antes de cobrar hay que servir los cuerpos de pago desde una Edge Function que compruebe la suscripción del usuario (`tienePlus` en el servidor) y dejar en `PRECACHE`/estático solo lo gratuito (Básico, la primera lección y guía de cada ruta, las 8 unidades gratis de Finanzas). Lo mismo vale para los vídeos de unidad: los MP4 de R2 (`videos.getrango.app`) son públicos y cualquiera con la URL los ve; al activar el cobro, los de unidades de pago deben servirse con URL firmadas o con un Worker que compruebe la suscripción. Sin esto, cobrar no protege nada.
- [ ] **Hacerse Plus «a golpe de clic» (decisión del propietario, 19/12/2026; sin implementar).** Objetivo: al tocar una lección, unidad, guía, vídeo, herramienta o zona de pago sin Plus, aparece en el momento una explicación breve de por qué es de pago y qué incluye Plus, con el plan anual preseleccionado y un botón que lleva directo a Stripe Checkout; sin cuenta, se crea la cuenta y se sigue al pago sin perder el contexto. Hoy (con `PLUS` activo y pagos visibles, p. ej. en localhost): tocar algo de pago llama a `puede(...)` (`plus.js`) y, si falla, `abrirPlus()` (app.js) abre la vista `plus` completa (`views/plus.js`: qué incluye, qué es gratis y los planes), sin decir qué se tocó ni por qué es de pago. Ahí hay que pulsar «Elegir» en un plan (`pagar`): sin sesión, `pagar` abre la vista `cuenta` (código por correo, Turnstile, casilla de 14 años) y al volver regresa a `plusDesde`/`cuentaDesde`, no al pago ni al elemento tocado; con sesión, `irAStripe(crearPago(plan))` llama a `crear-pago` y redirige. Con sesión son 3 pasos (tocar, elegir plan, Stripe); sin cuenta, unos 6 (tocar, plan, cuenta, código, volver, plan de nuevo, Stripe). Y en la demo sin cuenta `bloqueado()` manda a la cuenta con el aviso de demo, sin mencionar Plus. Falta: (1) un panel/hoja breve (no la vista entera) que reciba la cosa tocada y diga por qué es de pago y qué incluye Plus, con textos en `textos.js`; (2) el plan anual preseleccionado y un solo botón primario que llame a `pagar` con `anual` (los otros planes como enlace secundario); (3) para quien no tiene cuenta, recordar la intención de pago (plan y elemento tocado, solo en memoria de sesión, `ses`) y, al iniciar sesión, continuar a `crear-pago` en vez de volver al inicio, teniendo en cuenta la lectura de `situacionPlan()` antes de ofrecer pagar; (4) tras la vuelta `?pago=ok`, llevar a lo que se quería abrir; (5) cubrir los puntos de entrada (`puede`/`puedeGuia`, vídeo, herramientas, ramas, casos, semana), con tests de humo y e2e; (6) la demo: que lo de pago, no solo lo no-demo, ofrezca crear cuenta y pagar de una vez.
- [ ] **Sugerencia periódica de Plus (decisión del propietario, 19/12/2026; sin implementar).** Como la parte gratuita no lleva publicidad, de vez en cuando se sugiere pasarse a Plus para apoyar el proyecto y agradecer la calidad del contenido. Criterios: tono de agradecimiento, nunca agresivo; nunca durante una lección ni bloqueando nada; solo en momentos buenos (al terminar una unidad, un hito de racha o en el resultado de una lección); baja frecuencia (como mucho una vez cada 2-3 semanas y nunca en los primeros días); se descarta con «Ahora no» y se respeta esa elección durante el intervalo; nunca a quien ya es Plus (`tienePlus()`) ni mientras haya un pago sin confirmar; va en el hueco de avisos del inicio o en el resultado (un solo aviso y un solo botón ámbar); el estado de frecuencia (fecha de la última sugerencia y del descarte) se guarda en `S`, con su saneado en `limpiarEscalares` y, si hay fusión con cuenta, en `fusionar` (campo nuevo con valor por defecto en `DEF()`: sin migración); sin medición nueva salvo que se decida (y entonces, lista blanca de `medicion.js`, `logica.ts` y la política); el botón lleva al mismo pago de un clic de la decisión anterior (plan anual preseleccionado). Encaje en el código: la lógica pura (cuándo toca) en `src/plus.js` o un módulo nuevo sin DOM (con su entrada en `PRECACHE`); el aviso en `views/home.js` (hueco del aviso de empezar, que ya admite uno solo), en `views/unidadfin.js` y en el resultado de `views/lesson.js`; textos en `textos.js`; el botón «Ahora no» como acción nueva en `ACCIONES` de `app.js`.
- [ ] Configurar en Stripe «Gestionar pagos fallidos» → cancelar la suscripción tras agotar los reintentos (ver «Quién tiene acceso»).
- [ ] Alta de autónomo o gestoría y datos fiscales del titular en Stripe.
- [ ] Revisión legal del aviso legal, la política de privacidad y las **condiciones de venta** (desistimiento de 14 días, renovación, cancelación, precios con IVA).
- [ ] Datos con licencia en lugar de Yahoo Finance (`docs/publicar.md`).
- [ ] Pasada de prueba completa en modo prueba (alta, prueba de 7 días, renovación, fallo de cobro, cancelación, borrado de cuenta).
- [ ] Claves live y webhook live puestos; endpoint de prueba desactivado.
- [ ] `PLUS=true` (`ABIERTO=false` ya desde el estreno) (y, si se quiere, `PAGOS=true`) en `src/config.js`.
- [ ] `TITULAR` completo; correo de soporte en Stripe.
