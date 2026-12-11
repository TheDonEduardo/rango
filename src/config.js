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
// MEDICION_URL: dirección que recibe los eventos de uso anónimos (ver src/medicion.js). Vacío: no se mide nada.
// Si la pones, añade su dominio a «connect-src» de la política de seguridad (meta Content-Security-Policy de index.html).
export const MEDICION_URL='';
// SUPABASE_URL y SUPABASE_ANON: proyecto de Supabase para las cuentas y la sincronización (ver docs/persistencia.md
// y docs/supabase.sql). La clave «anon» es pública por diseño; la de servicio no va nunca aquí. Vacías: sin cuentas.
export const SUPABASE_URL='';
export const SUPABASE_ANON='';
// TITULAR: datos del responsable del tratamiento (aviso legal y política de privacidad). Rellenar antes de publicar.
// Si falta alguno, la política muestra «(pendiente de completar)» y `npm test` avisa. Si `correo` está vacío se usa CONTACTO.
export const TITULAR={nombre:'', nif:'', domicilio:'', correo:'rangoapp.info@gmail.com'};
// PLUS: interruptor de la división gratis/de pago (ver src/plus.js). false = todo abierto, como siempre.
// Pon true solo cuando haya cuentas y cobro (y el acceso se verifique en el servidor).
export const PLUS=false;
// ABIERTO: modo pruebas: todo desbloqueado (cualquier lección de cualquier ruta, sin tocar el progreso guardado);
// poner false al lanzar.
export const ABIERTO=true;
