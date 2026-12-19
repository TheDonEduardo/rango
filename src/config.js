// Configuración del despliegue (cámbiala al publicar).
// CONTACTO: correo al que llegan los avisos de «¿Ves un error?». Vacío: el aviso se copia al portapapeles
// para que el usuario lo envíe por donde quiera.
export const CONTACTO='rangoapp.info@gmail.com';
// OPINION: dirección de un formulario de opinión (Tally, Google Forms…). Con ella, «Danos tu opinión» (menú e inicio) la abre
// en una pestaña nueva; vacía, abre un correo a CONTACTO («Opinión sobre Rango»); sin ninguna de las dos, el botón no se muestra.
export const OPINION='';
// LISTA_ESPERA: dirección de un formulario que acepte envíos POST con un campo «email» (Formspree, Tally,
// un formulario de Google…), para la lista de espera de bienvenida.html. Vacío: se usa CONTACTO o no se muestra.
export const LISTA_ESPERA='';
// LISTA_PROVEEDOR: nombre del proveedor que gestiona ese formulario (Formspree, Tally…). Se muestra en la política de privacidad
// y bajo el formulario; vacío: «el proveedor del formulario». Rellénalo al fijar LISTA_ESPERA.
export const LISTA_PROVEEDOR='';
// MEDICION_URL: Edge Function «medir» (supabase/functions/medir) que suma recuentos diarios anónimos (ver src/medicion.js). Solo se usa en CUENTAS_HOST y localhost. Vacío: no se mide nada.
// Si la pones, añade su dominio a «connect-src» de la política de seguridad (meta Content-Security-Policy de index.html).
export const MEDICION_URL='https://awzrpdiksgbzfpxszpso.supabase.co/functions/v1/medir';
// VIDEO_BASE: origen de los vídeos introductorios de unidad (Cloudflare R2, streaming bajo demanda; mapeo en src/videos.js).
// Debe coincidir con `media-src` de la política de seguridad (index.html y _headers). Los vídeos nunca van en el repositorio ni en la precarga.
export const VIDEO_BASE='https://videos.getrango.app/';
// SUPABASE_URL y SUPABASE_ANON: proyecto de Supabase para las cuentas y la sincronización (ver docs/persistencia.md
// y docs/supabase.sql). La clave «anon» es pública por diseño; la de servicio no va nunca aquí. Vacías: sin cuentas.
export const SUPABASE_URL='https://awzrpdiksgbzfpxszpso.supabase.co';
export const SUPABASE_ANON='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF3enJwZGlrc2diemZweHN6cHNvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5ODgyNDksImV4cCI6MjExMjU2NDI0OX0.oZ6HFP8XEhn6uNV1YfyE1cKOQZKiIk7BQDpg_FfH36g';
// TURNSTILE_SITEKEY: clave PÚBLICA del CAPTCHA de Cloudflare Turnstile para pedir el código de acceso (ver src/captcha.js).
// Vacía: sin CAPTCHA. La clave SECRETA va en Supabase (Authentication → Attack Protection), nunca aquí.
export const TURNSTILE_SITEKEY='0x4AAAAAAGvFN49UvVtGliwq';
// CUENTAS_HOST: las cuentas solo se ofrecen en este hostname (y en localhost/127.0.0.1 para desarrollo y pruebas): el origen
// de github.io se comparte entre páginas del mismo usuario y no es seguro para sesiones. Ver hostPermitido().
export const CUENTAS_HOST='getrango.app';
export const esLocal=h=>h==='localhost'||h==='127.0.0.1';
export const hostPermitido=h=>h===CUENTAS_HOST||esLocal(h);
// Mudanza desde GitHub Pages (la beta): en BETA_HOST la app no arranca: main.js muestra la pantalla de mudanza a DESTINO_URL (mudanza.js). Los tests de
// navegador simulan ese host reescribiendo esta constante al servir config.js; en producción no hay ningún interruptor.
export const BETA_HOST='thedoneduardo.github.io';
export const DESTINO_URL='https://getrango.app/';
export const esBeta=h=>h===BETA_HOST;
// TITULAR: datos del responsable del tratamiento (aviso legal y política de privacidad). Rellenar antes de publicar.
// Solo el nombre es público (aviso legal y privacidad). nif y domicilio vacíos: se muestra «se facilita a quien lo solicite en <correo>» (t.privFacilita) y `npm test` avisa.
// Nunca pongas aquí el NIF ni el domicilio sin decidirlo antes. Si falta el nombre, «(pendiente de completar)». Si `correo` está vacío se usa CONTACTO.
export const TITULAR={nombre:'Eduardo Lumbreras Jadraque', nif:'', domicilio:'', correo:'rangoapp.info@gmail.com'};
// PLUS: interruptor de la división gratis/de pago (ver src/plus.js). false = todo abierto, como siempre.
// Pon true solo cuando haya cuentas y cobro (y el acceso se verifique en el servidor).
export const PLUS=false;
// ABIERTO: modo pruebas: todo desbloqueado (cualquier lección de cualquier ruta, sin tocar el progreso guardado).
// false desde el estreno (1 ene 2027); ponlo a true solo para probar.
export const ABIERTO=false;
// PAGOS: muestra los pagos de Rango Plus (planes, «Gestionar suscripción», pantalla de vuelta de Stripe). Stripe está en MODO PRUEBA
// (docs/pagos.md): false en producción, así que en getrango.app no se ve nada de pago. Con `pagosVisibles` también salen en
// localhost/127.0.0.1 para poder probarlos. El acceso real no depende de esto, sino de la fila `suscripciones` del servidor.
export const PAGOS=false;
// FUNDADORES: ofrece el plan de fundadores (39,99 €/año) en la vista de planes. El servidor lo exige además con FUNDADORES_ACTIVO=true.
export const FUNDADORES=false;
export const pagosVisibles=h=>PAGOS||h==='localhost'||h==='127.0.0.1';
