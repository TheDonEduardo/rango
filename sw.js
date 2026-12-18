// Service worker de Rango: permite usar la app sin conexión.
// Todo va red primero (código, contenido y fuentes llegan siempre de la misma versión); sin conexión, la caché.
// Las fuentes se sirven desde fonts/: la app no pide nada a terceros.
// Subir CACHE ya no es necesario para publicar código nuevo; solo sirve para vaciar la caché antigua.
const CACHE = 'rango-v5';
const PRECACHE = [
  './',
  'manifest.webmanifest',
  'src/app.js',
  'src/bienvenida.js',
  'src/main.js',
  'src/mudanza.js',
  'src/charts.js',
  'src/compartir.js',
  'src/config.js',
  'src/content.js',
  'src/figuras.js',
  'src/glosario.js',
  'src/medicion.js',
  'src/sonido.js',
  'src/plus.js',
  'src/acceso.js',
  'src/suscripcion.js',
  'src/icons.js',
  'src/util.js',
  'src/styles.css',
  'src/state.js',
  'src/captcha.js',
  'src/sync.js',
  'src/textos.js',
  'src/ui.js',
  'src/drag.js',
  'src/exercises/choice.js',
  'src/exercises/index.js',
  'src/exercises/num.js',
  'src/exercises/ordenar.js',
  'src/exercises/plan.js',
  'src/exercises/slide.js',
  'src/exercises/velas.js',
  'src/exercises/zona.js',
  'src/views/calc.js',
  'src/views/ctrl.js',
  'src/views/calculadoras.js',
  'src/views/tamano.js',
  'src/views/plus.js',
  'src/views/pago.js',
  'src/views/dcf.js',
  'src/herramientas.js',
  'src/diario.js',
  'src/logros.js',
  'src/misiones.js',
  'src/views/logros.js',
  'src/views/semana.js',
  'src/views/misiones.js',
  'src/views/unidadfin.js',
  'src/views/ascenso.js',
  'src/views/intro.js',
  'src/ia.js',
  'src/rangos.js',
  'src/reto.js',
  'src/views/diario.js',
  'src/ramas.js',
  'src/views/rama.js',
  'src/views/glosario.js',
  'src/views/itinerarios.js',
  'src/itinerarios.js',
  'src/views/guia.js',
  'src/views/home.js',
  'src/views/legal.js',
  'src/views/lesson.js',
  'src/views/sim.js',
  'src/views/stats.js',
  'src/videos.js',
  'src/videounidad.js',
  'src/views/cuenta.js',
  'src/content/units.json',
  'src/content/cuerpos-basico.json',
  'src/content/cuerpos-personal.json',
  'src/content/cuerpos-pasiva.json',
  'src/content/cuerpos-materias.json',
  'src/content/cuerpos-fundamental.json',
  'src/content/cuerpos-tecnico.json',
  'src/content/cuerpos-derivados.json',
  'src/content/cuerpos-cripto.json',
  'src/content/glosario.json',
  'src/content/casos.json',
  'src/content/ramas/index.json',
  'src/content/ramas/tecnico-brisal-01.json',
  'src/content/ramas/pasiva-caida-01.json',
  'src/content/ramas/fundamental-tesis-01.json',
  'src/content/ramas/cripto-caida-01.json',
  'src/content/ramas/opciones-collar-01.json',
  'src/content/ramas/finanzas-hipoteca-01.json',
  'src/content/ramas/basico-primera-01.json',
  'src/content/ramas/materias-roll-01.json',
  'fonts/fuentes.css',
  'fonts/bricolage-grotesque-latin.woff2',
  'fonts/ibm-plex-sans-latin.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png'
];
// Opcionales: la app funciona sin ellos (si faltan en el servidor, no debe fallar la instalación).
const OPCIONALES = [
  'src/content/semana.json',
  'src/content/historico.json',
  'src/content/mercado.json'
];

// Núcleo: lo mínimo para arrancar sin conexión (página, código, estilos, esqueleto de unidades y fuentes).
// Si falta algo del núcleo, la instalación falla y se reintenta más tarde (mejor que dejar un SW roto).
const esNucleo = u => u === './' || u === 'src/content/units.json' || /\.(js|css)$/.test(u) || u.startsWith('fonts/');

// Descarga un archivo y lo guarda; un reintento si falla. cache: 'reload' salta la caché HTTP del navegador.
function guardar(c, u) {
  const una = () => {
    const ac = new AbortController();
    const plazo = setTimeout(() => ac.abort(), 10000);
    return fetch(new Request(u, {cache: 'reload'}), {signal: ac.signal}).then(res => {
      if (res.status !== 200 || res.type !== 'basic' || res.redirected) throw new Error(u + ' ' + res.status);
      return c.put(u, res);
    }).finally(() => clearTimeout(plazo));
  };
  return una().catch(() => una());
}

// Completa lo que falte (copias no esenciales que no llegaron en la instalación). Sin conexión no hace nada.
function completar() {
  return caches.open(CACHE).then(c => c.keys().then(ks => {
    const hay = new Set(ks.map(r => new URL(r.url).pathname));
    const faltan = PRECACHE.concat(OPCIONALES).filter(u => !hay.has(new URL(u, self.location).pathname));
    return Promise.allSettled(faltan.map(u => guardar(c, u)));
  }));
}

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(PRECACHE.filter(esNucleo).map(u => guardar(c, u)))
      .then(() => Promise.allSettled(PRECACHE.filter(u => !esNucleo(u)).concat(OPCIONALES).map(u => guardar(c, u)))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()).catch(() => {}));
});

// completar() va fuera de activate (waitUntil retiene los fetch de la página mientras el worker está «activating»):
// se lanza una sola vez por arranque del worker, desde el primer fetch.
let completado = false;

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Vídeos de unidad: otro origen (videos.getrango.app, nunca interceptado ni guardado) y peticiones Range (streaming parcial: un 206 no se puede guardar): se dejan pasar.
  if (url.origin !== location.origin || req.headers.has('range')) return;
  if (!completado) { completado = true; e.waitUntil(completar().catch(() => {})); }

  // Página, código y contenido: red primero (siempre la misma versión de todo); sin conexión, la copia guardada.
  // no-cache: revalida con el servidor (ETag) en vez de usar la caché HTTP, que podría mezclar versiones.
  // Solo la navegación tiene límite (LIMITE_RED): si la red tarda más y hay copia, se sirve la copia y durante VENTANA_COPIA
  // se sirve TODO desde la copia (misma versión de página, módulos y contenido). La red nunca se cancela: termina y actualiza la caché.
  // Fuera de ese modo, módulos y contenido van red primero sin límite.
  e.respondWith(respuesta(e, req));
});

const LIMITE_RED = 4000;
const VENTANA_COPIA = 30000;
let copiaDesde = 0; // marca de tiempo (ms) en que una navegación lenta cayó a la copia; 0 = no
// Lógica de decisión pura (la prueba de test/smoke.mjs la extrae de aquí): 'copia' = servir la copia si existe (y la red actualiza la caché),
// 'limite' = red con límite y copia como alternativa (solo navegación), 'red' = red sin límite.
function planDe(esNavegacion, desde, ahora) {
  if (desde && ahora - desde < VENTANA_COPIA) return 'copia';
  return esNavegacion ? 'limite' : 'red';
}
const copiaDe = req => caches.match(req, {ignoreSearch: true})
  .then(m => m || (req.mode === 'navigate' ? caches.match('./') : null));
const guardarCopia = (e, req, res) => {
  if (res && res.status === 200) { const copia = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(req, copia)).catch(() => {})); }
};

async function respuesta(e, req) {
  const plan = planDe(req.mode === 'navigate', copiaDesde, Date.now());
  const red = fetch(req, {cache: 'no-cache'});
  if (plan === 'copia') {
    const m = await copiaDe(req);
    if (m) {
      // La red sigue y actualiza la caché para la próxima vez; no se cancela.
      e.waitUntil(red.then(r => { if (r.status === 200) return caches.open(CACHE).then(c => c.put(req, r)); }).catch(() => {}));
      return m;
    }
  }
  let res;
  if (plan === 'limite') {
    let reloj;
    const limite = new Promise(r => { reloj = setTimeout(() => r(null), LIMITE_RED); });
    try { res = await Promise.race([red, limite]); }
    catch (err) { clearTimeout(reloj); return (await copiaDe(req)) || Response.error(); }
    clearTimeout(reloj);
    if (!res) {
      const m = await copiaDe(req);
      if (m) {
        copiaDesde = Date.now();
        e.waitUntil(red.then(r => { if (r.status === 200) return caches.open(CACHE).then(c => c.put(req, r)); }).catch(() => {}));
        return m;
      }
      try { res = await red; } catch (err) { return Response.error(); }
    }
  } else {
    try { res = await red; } catch (err) { return (await copiaDe(req)) || Response.error(); }
  }
  // Caída del servidor (5xx): fetch no rechaza, así que se sirve la copia si la hay.
  if (res.status >= 500) return (await copiaDe(req)) || res;
  // Solo se guarda un 200 completo (put lanza con 206) y se espera a que termine de escribirse.
  guardarCopia(e, req, res);
  return res;
}
