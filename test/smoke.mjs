// Test de humo sin navegador: valida el contenido y recorre todas las lecciones.
// Uso: npm test
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const store = {};
const el = () => ({focus(){}, innerHTML:'', textContent:'', hidden:true, addEventListener(){}, querySelector(){return null}, querySelectorAll(){return []}});
const app = el();
const def = (k, v) => Object.defineProperty(globalThis, k, {value: v, configurable: true, writable: true});
def('document', {getElementById: id => id === 'app' ? app : el(), addEventListener(){}, querySelector(){return null}});
def('window', {scrollTo(){}, scrollY: 0});
def('localStorage', {getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; }});
def('fetch', async u => ({ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(fileURLToPath(u), 'utf8'))}));

const errs = [];
const C = createRequire(import.meta.url)('./contenido.cjs');
const udir = C.dirUnidades(root), indice = C.indice(root), units = C.unidades(root);
// La app carga units.json (el esqueleto de todas las unidades) y un cuerpos-<ruta>.json por ruta (ejercicios y guías completos):
// tienen que coincidir con los archivos por unidad, sin sobrar ni faltar ninguno.
const generados = C.archivos(root);
for (const [f, txt] of Object.entries(generados)) if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== txt) errs.push(path.relative(root, f) + ' no está al día con src/content/units/: ejecuta npm run empaquetar');
for (const f of C.cuerposExistentes(root)) if (!(f in generados)) errs.push(path.relative(root, f) + ' sobra (ninguna unidad de esa ruta): ejecuta npm run empaquetar');
// Numeración: en cada ruta, las unidades van 1, 2, 3… en el orden del índice.
const porRuta = {};
for (const u of units) { const r = u.track || 'tecnico'; porRuta[r] = (porRuta[r] || 0) + 1; if (u.n !== porRuta[r]) errs.push(`${u.id}: n = ${u.n}, debería ser ${porRuta[r]} (orden del índice en la ruta ${r})`); }
// Cada archivo de unidad está en el índice y se llama como su unidad.
for (const f of fs.readdirSync(udir).filter(f => f !== 'index.json')) if (!indice.includes(f.replace(/\.json$/, ''))) errs.push('unidad fuera del índice: ' + f);
units.forEach((u, i) => { if (u.id !== indice[i]) errs.push(`el archivo ${indice[i]}.json contiene la unidad ${u.id}`); });
// Ids de ejercicio: presentes, únicos y con el formato «lección-n».
const exIds = new Set();
for (const u of units) for (const l of u.lessons || []) for (const ex of l.ex) {
  if (!ex.id || !ex.id.startsWith(l.id + '-') || !/^\d+$/.test(ex.id.slice(l.id.length + 1))) errs.push(`${l.id}: id de ejercicio ausente o mal formado: ${ex.id}`);
  if (exIds.has(ex.id)) errs.push('id de ejercicio repetido: ' + ex.id);
  if (!(l.ultimo >= +ex.id.slice(l.id.length + 1))) errs.push(`${ex.id}: supera «ultimo» de su lección (${l.ultimo}); usa tools/contenido.py o súbelo`);
  exIds.add(ex.id);
}
// Vídeos de unidad (src/videos.js): una unidad = un vídeo en videos.getrango.app (R2). Solo el mapeo: ningún MP4 en el repo ni en la precarga.
{
  const V = await import(pathToFileURL(path.join(root, 'src/videos.js')).href), CFG = await import(pathToFileURL(path.join(root, 'src/config.js')).href);
  const swTxt = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), pre = JSON.parse(swTxt.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
  const CARPETA = {basico: 'basico', personal: 'finanzas-personales', pasiva: 'pasiva', materias: 'materias-primas', fundamental: 'fundamental', tecnico: 'tecnico', derivados: 'opciones', cripto: 'cripto'};  // ruta de la app → carpeta del bucket
  const claves = Object.keys(V.VIDEOS), vals = Object.values(V.VIDEOS), ids = new Set(units.map(u => u.id));
  const SV = (await import(pathToFileURL(path.join(root, 'src/videounidad.js')))).SIN_VIDEO;
  for (const u of units) if (!V.VIDEOS[u.id] && !SV.includes(u.id)) errs.push('la unidad ' + u.id + ' no tiene vídeo en src/videos.js (ni está en SIN_VIDEO)');
  for (const k of SV) { if (!ids.has(k)) errs.push('SIN_VIDEO: ' + k + ' no es una unidad'); if (V.VIDEOS[k]) errs.push('SIN_VIDEO: ' + k + ' ya tiene vídeo en src/videos.js; quítala de la lista'); }
  for (const k of claves) if (!ids.has(k)) errs.push('src/videos.js: la clave ' + k + ' no es una unidad');
  if (new Set(vals).size !== vals.length) errs.push('src/videos.js: hay claves de vídeo repetidas');
  if (claves.join() !== indice.filter(i => !SV.includes(i)).join()) errs.push('src/videos.js debe ir en el orden de src/content/units/index.json');
  // El NN del nombre del vídeo es el orden con que se publicó, no el `n` de hoy (al anteponer «porque» a Básico los ya publicados no se renombraron): solo debe ser único dentro de su carpeta.
  for (const u of units.filter(u => !SV.includes(u.id))) { const v = V.VIDEOS[u.id] || '', m = v.match(/^([a-z-]+)\/(\d{2})-[a-z0-9-]+\.mp4$/), r = u.track || 'tecnico';
    if (!m) errs.push(u.id + ': la clave de vídeo «' + v + '» no tiene la forma carpeta/NN-nombre.mp4');
    else if (CARPETA[r] !== m[1]) errs.push(u.id + ': el vídeo «' + v + '» no corresponde a la ruta ' + r); }
  { const nn = vals.map(v => v.match(/^[a-z-]+\/\d{2}/)?.[0]); if (new Set(nn).size !== nn.length) errs.push('src/videos.js: el orden NN de un vídeo se repite en su carpeta'); }
  if (CFG.VIDEO_BASE !== 'https://videos.getrango.app/') errs.push('VIDEO_BASE debe ser https://videos.getrango.app/ (igual que media-src)');
  if (pre.some(u => /\.(mp4|webm|mov|m4v)$/i.test(u) || /videos/.test(u) && u !== 'src/videos.js')) errs.push('sw.js: ningún vídeo en PRECACHE');
  if (!pre.includes('src/videos.js')) errs.push('sw.js no precarga src/videos.js');
  if (!/url\.origin !== location\.origin \|\| req\.headers\.has\('range'\)\) return;/.test(swTxt)) errs.push('sw.js: el fetch debe ignorar otros orígenes y las peticiones Range (vídeos)');
  const hdApp = fs.readFileSync(path.join(root, '_headers'), 'utf8'), idx = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const media = s => (s.match(/media-src ([^;]*);/) || [])[1];
  const cabApp = (hdApp.match(/^\s*Content-Security-Policy: (.*)$/m) || [])[1] || '';
  if (media(idx) !== 'https://videos.getrango.app' || media(cabApp) !== media(idx)) errs.push('media-src debe coincidir en index.html y en la cabecera de _headers de la app');
  // Todo el mapeo ocupa una sola idea: el guardián de tamaño evita que alguien pegue datos de vídeo en el repo.
  for (const f of fs.readdirSync(root, {recursive: true})) if (!/node_modules|\.git[\\/]|graphify-out/.test(String(f)) && /\.(mp4|webm|mov|m4v)$/i.test(String(f))) errs.push('hay un vídeo en el repositorio: ' + f);
}
const casosPath = path.join(root, 'src/content/casos.json');
const casos = fs.existsSync(casosPath) ? JSON.parse(fs.readFileSync(casosPath, 'utf8')) : null;

// Guías de unidad: 2-6 tarjetas cortas con id único; cada ejercicio con «guia» apunta a una tarjeta de su unidad.
for (const u of units) {
  const ids = new Set();
  if (u.guia !== undefined) {
    if (!Array.isArray(u.guia) || u.guia.length < 2 || u.guia.length > 6) errs.push(u.id + ': la guía debe tener de 2 a 6 tarjetas');
    for (const c of u.guia || []) {
      if (!c.id || !c.titulo || !c.texto || ids.has(c.id)) errs.push(`${u.id}: tarjeta de guía incompleta o repetida (${c.id})`);
      ids.add(c.id);
      if (c.figura) {
        const f = c.figura, w = `${u.id}/${c.id}`;
        if (!['velas', 'curvas', 'barras'].includes(f.type) || !f.alt) errs.push(w + ': figura sin tipo válido o sin alt');
        const n = f.type === 'barras' ? (f.barras || []).length : f.type === 'velas' ? (f.data || []).length : Math.max(0, ...(f.series || []).map(se => se.data.length));
        if (!n) errs.push(w + ': figura sin datos');
        if (f.type === 'velas' && !f.data.every(v => v === null || v.length === 4 && v[1] >= Math.max(v[0], v[3]) && v[2] <= Math.min(v[0], v[3]))) errs.push(w + ': vela mal formada en la figura');
        if (f.type === 'barras') {
          const ok = v => typeof v === 'number' && v >= 0;
          for (const b of f.barras || []) {
            if (!b.texto || !(b.segmentos ? b.segmentos.length && b.segmentos.every(g => ok(g.valor) && g.valor > 0 && (g.texto || g.hueco || b.rotulo)) : ok(b.valor))) errs.push(w + ': barra mal formada en la figura');
            if (b.rotulo !== undefined && (typeof b.rotulo !== 'string' || !b.rotulo.trim())) errs.push(w + ': rótulo de barra mal formado en la figura');
          }
          for (const l of f.lineas || []) if (!ok(l.y)) errs.push(w + ': línea de referencia mal formada en la figura');
        }
        if (f.x !== undefined) {
          if (f.type !== 'curvas' || !Array.isArray(f.x) || !f.x.every(v => typeof v === 'number') || (f.series || []).some(se => se.data.length !== f.x.length)) errs.push(w + ': x debe ser numérica, solo en curvas y de la misma longitud que cada serie');
          else if (f.x.some((v, i) => i && v < f.x[i - 1])) errs.push(w + ': x decreciente en la figura');
        }
        for (const a of [...(f.llaves || []), ...(f.marcas || [])]) if (!(a.i >= 0 && a.i < n) || !a.texto) errs.push(w + ': anotación fuera de la figura');
        for (const z of f.zonas || []) if (!(z.i1 >= 0 && z.i2 < n && z.i1 <= z.i2)) errs.push(w + ': zona fuera de la figura');
      }
      const pal = (c.texto + ' ' + (c.ejemplo || '')).split(/\s+/).length;
      if (pal > 70) errs.push(`${u.id}/${c.id}: tarjeta de guía demasiado larga (${pal} palabras; máximo 70)`);
    }
  }
  for (const l of u.lessons || []) for (const ex of l.ex) if (ex.guia !== undefined && !ids.has(ex.guia)) errs.push(`${ex.id}: «guia» apunta a una tarjeta inexistente (${ex.guia})`);
}

// 1) Lint de contenido
const ids = new Set();
const lint = (ex, w) => {
      if (ex.table && !(Array.isArray(ex.table.cols) && ex.table.rows.every(r => r.length === ex.table.cols.length))) errs.push(w + ': tabla mal formada');
      if (ex.t === 'num' && ex.a < 0) errs.push(w + ': respuesta negativa (el teclado decimal del móvil no tiene signo menos)');
      if (!ex.q || !ex.why) errs.push(w + ': falta q o why');
      if (ex.t === 'choice' && !(Number.isInteger(ex.a) && ex.a >= 0 && ex.a < ex.opts.length)) errs.push(w + ': a fuera de rango');
      if (ex.t === 'choice' && ex.opts.length > 2) {
        // La correcta no puede delatarse por ser mucho más larga que todas las demás.
        const c = ex.opts[ex.a].length, o = Math.max(...ex.opts.filter((_, k) => k !== ex.a).map(t => t.length));
        if (c > 1.25 * o) errs.push(`${w}: la opción correcta (${c} caracteres) es mucho más larga que las demás (${o})`);
      }
      if (ex.t === 'num' && typeof ex.a !== 'number') errs.push(w + ': a no numérico');
      // Variantes de un ejercicio de cálculo: mismas reglas que el original y enunciados distintos entre sí.
      if (ex.variantes !== undefined) {
        if (ex.t !== 'num' || !Array.isArray(ex.variantes) || !ex.variantes.length) errs.push(w + ': variantes solo en ejercicios de cálculo y no vacías');
        else {
          const vistos = new Set([ex.q]);
          for (const v of ex.variantes) {
            if (typeof v.q !== 'string' || typeof v.why !== 'string' || typeof v.a !== 'number' || !(v.a >= 0 && v.a < 1000)) errs.push(w + ': variante mal formada');
            else if (vistos.has(v.q)) errs.push(w + ': variante con el mismo enunciado que otra');
            else if (v.a === ex.a && ex.variantes.every(x => x.a === ex.a)) errs.push(w + ': todas las variantes dan la misma respuesta que el original');
            vistos.add(v.q);
          }
        }
      }
      if (ex.t === 'choice' && ex.porque === undefined && !ex.caso) errs.push(w + ': falta porque (por qué no es correcta cada opción)');
      if (ex.porque !== undefined) {
        if (ex.t !== 'choice' || !Array.isArray(ex.porque) || ex.porque.length !== ex.opts.length || ex.porque[ex.a] !== null || ex.porque.some((p, k) => k !== ex.a && !(typeof p === 'string' && p.length > 10)))
          errs.push(w + ': porque debe tener una explicación por opción incorrecta y null en la correcta');
        else for (const p of ex.porque) if (p && p.split(/\s+/).length > 35) errs.push(w + ': explicación de opción demasiado larga');
      }
      if (ex.chart?.trend !== undefined || ex.chart?.ind !== undefined) {
        const ch = ex.chart, n = ch.data?.length || 0;
        if (ch.type !== 'candles') errs.push(w + ': trend/ind solo en gráficos de velas');
        if (ch.trend !== undefined) {
          if (!Array.isArray(ch.trend) || !ch.trend.length) errs.push(w + ': trend debe ser una lista no vacía');
          else for (const l of ch.trend) if (![l.i1, l.i2].every(Number.isInteger) || !(l.i1 >= 0 && l.i1 < l.i2 && l.i2 < n) || ![l.y1, l.y2].every(Number.isFinite)) errs.push(w + ': trend con índices fuera de rango, i1 >= i2 o precios no numéricos');
        }
        if (ch.ind !== undefined) {
          const ind = ch.ind;
          if (!ind || !Array.isArray(ind.data) || ind.data.length !== n || ind.data.some(v => v !== null && !Number.isFinite(v)) || ind.data.every(v => v === null)) errs.push(w + ': ind.data debe tener el mismo largo que data (null para huecos)');
          if (typeof ind?.label !== 'string' || !ind.label) errs.push(w + ': ind.label obligatorio');
          for (const l of ind?.levels || []) if (!Number.isFinite(l.y)) errs.push(w + ': ind.levels con y no numérico');
          if (ind?.min != null && ind?.max != null && !(ind.min < ind.max)) errs.push(w + ': ind.min debe ser menor que ind.max');
        }
      }
      if (ex.t === 'tap' && !(ex.chart && ex.a >= 0 && ex.a < ex.chart.data.length)) errs.push(w + ': vela fuera de rango');
      if (ex.t === 'level' && !(ex.chart?.levels || []).some(v => v.id === ex.a)) errs.push(w + ': nivel inexistente');
      if (ex.t === 'order' && !(Array.isArray(ex.items) && ex.items.length >= 3 && new Set(ex.items).size === ex.items.length)) errs.push(w + ': order necesita 3+ elementos distintos');
      if (ex.t === 'match' && !(Array.isArray(ex.pairs) && ex.pairs.length >= 3 && new Set(ex.pairs.map(p => p[0])).size === ex.pairs.length && new Set(ex.pairs.map(p => p[1])).size === ex.pairs.length)) errs.push(w + ': match necesita 3+ parejas distintas');
      if (ex.t === 'zone') {
        const top = (ex.place || []).find(p => p.id === 'top'), bot = (ex.place || []).find(p => p.id === 'bottom');
        if (!top || !bot || ex.place.length !== 2 || !(top.a > bot.a)) errs.push(w + ': zone necesita place top y bottom con top.a > bottom.a');
      }
      if (ex.t === 'plan' || ex.t === 'zone') {
        if (ex.chart?.type !== 'candles' || !Array.isArray(ex.place) || !ex.place.length) errs.push(w + ': plan necesita gráfico de velas y place');
        for (const p of ex.place || []) {
          const tol = p.tol == null ? 0.1 : p.tol;
          if (!p.id || !p.label || typeof p.a !== 'number' || typeof p.start !== 'number') errs.push(w + ': línea de plan incompleta');
          else if (Math.abs(p.start - p.a) <= tol + 1e-9) errs.push(w + ': la línea ' + p.id + ' empieza ya en la respuesta');
        }
      }
      if (ex.t === 'slide') {
        const nums = ['min', 'max', 'step', 'start', 'a'].every(k => typeof ex[k] === 'number');
        const tol = ex.tol == null ? ex.step / 2 : ex.tol, enRejilla = v => Math.abs((v - ex.min) / ex.step - Math.round((v - ex.min) / ex.step)) < 1e-6;
        if (!nums || !ex.label) errs.push(w + ': slide necesita min, max, step, start, a y label');
        else if (!(ex.min < ex.max && ex.a >= ex.min && ex.a <= ex.max && ex.start >= ex.min && ex.start <= ex.max)) errs.push(w + ': slide con valores fuera de rango');
        else if (!enRejilla(ex.a) || !enRejilla(ex.start)) errs.push(w + ': a o start no caen en un paso del deslizador');
        else if (Math.abs(ex.start - ex.a) <= tol + 1e-9) errs.push(w + ': el deslizador empieza ya en la respuesta');
        for (const s of ex.show || []) if (!s.label || typeof s.k !== 'number') errs.push(w + ': show mal formado');
      }
      if (!['choice', 'num', 'tap', 'level', 'order', 'match', 'plan', 'slide', 'zone'].includes(ex.t)) errs.push(w + ': tipo desconocido ' + ex.t);
};
for (const u of units) {
  if (!['basico', 'personal', 'pasiva', 'materias', 'tecnico', 'fundamental', 'derivados', 'cripto', undefined].includes(u.track)) errs.push('ruta desconocida en ' + u.id);
  for (const l of u.lessons || []) {
    if (ids.has(l.id)) errs.push('id duplicado ' + l.id);
    ids.add(l.id);
    l.ex.forEach((ex, i) => lint(ex, `${l.id}#${i + 1}`));
  }
}
// Cada enunciado es único (evita confundir ejercicios distintos en repasos y pruebas).
const vistos = new Map();
for (const u of units) for (const l of u.lessons || []) l.ex.forEach((ex, i) => {
  if (vistos.has(ex.q)) errs.push(`enunciado repetido en ${vistos.get(ex.q)} y ${l.id}#${i + 1}`);
  vistos.set(ex.q, `${l.id}#${i + 1}`);
});
if (casos) {
  if (!casos.fecha || !casos.fuente) errs.push('casos.json: falta fecha o fuente');
  for (const [id, list] of Object.entries(casos.ex)) {
    if (!ids.has(id)) errs.push('casos.json: lección inexistente ' + id);
    list.forEach((ex, i) => { if (!ex.caso) errs.push(`casos ${id}#${i + 1}: falta caso`); lint(ex, `casos ${id}#${i + 1}`); });
  }
}

// PWA: todo lo que precarga el service worker y los iconos del manifiesto deben existir.
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
// Service worker: decisión red/copia (función pura planDe extraída del propio sw.js).
{
  const f = sw.match(/const VENTANA_COPIA = (\d+);[\s\S]*?\nfunction planDe\([\s\S]*?\n\}\n/);
  if (!f) errs.push('sw.js: no se encuentra planDe()');
  else {
    const planDe = new Function(f[0] + '; return planDe;')();
    const ahora = 1e6;
    if (planDe(true, 0, ahora) !== 'limite') errs.push('sw: una navegación sin modo copia debe ir a la red con límite');
    if (planDe(false, 0, ahora) !== 'red') errs.push('sw: un recurso con la red bien debe ir a la red sin límite');
    if (planDe(false, ahora - 5000, ahora) !== 'copia' || planDe(true, ahora - 5000, ahora) !== 'copia') errs.push('sw: tras una navegación lenta, todo debe servirse de la copia durante la ventana');
    if (planDe(false, ahora - 31000, ahora) !== 'red') errs.push('sw: pasada la ventana (30 s), el recurso vuelve a la red');
    if (/ctl\.abort/.test(sw)) errs.push('sw: nunca se debe cancelar la descarga de red al servir la copia');
  }
}
const pre = JSON.parse(sw.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
const preOpc = JSON.parse(sw.match(/const OPCIONALES = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
for (const f of pre) if (f !== './' && !fs.existsSync(path.join(root, f))) errs.push('sw.js precarga un archivo obligatorio que no existe: ' + f);
for (const f of preOpc) if (pre.includes(f)) errs.push('sw.js: ' + f + ' está en PRECACHE y en OPCIONALES');
// Los opcionales (la app los trata como ausentes si faltan) se precargan aparte; los archivos de src/ cuentan en cualquiera de las dos listas.
for (const f of fs.readdirSync(path.join(root, 'src'), {recursive: true}).map(f => f.split(path.sep).join('/')).filter(f => /\.(js|css)$/.test(f))) if (!pre.includes('src/' + f) && !preOpc.includes('src/' + f)) errs.push('sw.js no precarga src/' + f);
const man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
for (const ic of man.icons) if (!fs.existsSync(path.join(root, ic.src))) errs.push('icono del manifiesto inexistente: ' + ic.src);
if (!man.icons.some(i => i.purpose === 'maskable')) errs.push('falta icono maskable en el manifiesto');
// Carga en paralelo: index.html precarga todos los módulos de la app (si falta uno, vuelve a llegar en cadena).
{ const h = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const f of fs.readdirSync(path.join(root, 'src'), {recursive: true}).map(f => f.split(path.sep).join('/')).filter(f => /\.js$/.test(f) && f !== 'bienvenida.js'))
    if (!h.includes(`<link rel="modulepreload" href="src/${f}">`)) errs.push('index.html no precarga el módulo src/' + f);
  for (const m of h.matchAll(/rel="modulepreload" href="([^"]+)"/g)) if (!fs.existsSync(path.join(root, m[1]))) errs.push('index.html precarga un módulo que no existe: ' + m[1]); }
// Seguridad: las dos páginas llevan política de seguridad de contenido y ningún script en línea (los bloquearía).
for (const f of ['index.html', 'bienvenida.html']) {
  const h = fs.readFileSync(path.join(root, f), 'utf8');
  if (!/http-equiv="Content-Security-Policy"[^>]*script-src 'self'/.test(h)) errs.push(f + ': falta la política de seguridad de contenido');
  // Único tercero admitido: Cloudflare Turnstile (CAPTCHA de las cuentas), solo en index.html (scripts y marcos).
  { const csp = (h.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/) || [])[1] || '';
    const ext = [...csp.matchAll(/https?:\/\/[^\s;]+/g)].map(m => m[0]).filter(u => u !== 'https://awzrpdiksgbzfpxszpso.supabase.co' && u !== 'https:');
    const ok = f === 'index.html' ? ['https://challenges.cloudflare.com', 'https://videos.getrango.app'] : [];
    for (const u of ext) if (!ok.includes(u)) errs.push(f + ': la política de seguridad admite un origen no previsto: ' + u);
    if (f === 'index.html' && !/script-src 'self' https:\/\/challenges\.cloudflare\.com;/.test(csp)) errs.push(f + ': script-src debe admitir challenges.cloudflare.com (Turnstile)');
    if (f === 'index.html' && !/frame-src https:\/\/challenges\.cloudflare\.com;/.test(csp)) errs.push(f + ': falta frame-src de Turnstile');
    if (f === 'index.html' && !/media-src https:\/\/videos\.getrango\.app;/.test(csp)) errs.push(f + ': falta media-src de los vídeos de unidad (videos.getrango.app)');
    if (f === 'bienvenida.html' && /media-src/.test(csp)) errs.push(f + ': bienvenida no carga vídeos: no debe llevar media-src');
    if (/'unsafe-eval'|script-src[^;]*'unsafe-inline'/.test(csp)) errs.push(f + ': la política permite scripts en línea o eval'); }
  // Los bloques de datos `application/ld+json` no se ejecutan: se admiten (futuro JSON-LD) si su contenido es JSON válido.
  for (const m of h.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/type="application\/ld\+json"/.test(m[1])) { try { JSON.parse(m[2]); } catch { errs.push(f + ': JSON-LD no válido'); } }
    else errs.push(f + ': script en línea (la política de seguridad lo bloquea)');
  }
  if (/\son\w+="/.test(h)) errs.push(f + ': manejador en un atributo (la política de seguridad los bloquea)');
  // SEO básico: idioma, título y descripción con longitud útil, un solo h1 en la portada e imágenes con alt y tamaño.
  if (!/<html lang="es"/.test(h)) errs.push(f + ': falta lang="es"');
  const ti = (h.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  if (ti.length < 30 || ti.length > 60) errs.push(f + ': el título mide ' + ti.length + ' caracteres (30-60)');
  const de = (h.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  if (de.length < 120 || de.length > 160) errs.push(f + ': la descripción mide ' + de.length + ' caracteres (120-160)');
  if (f === 'bienvenida.html' && (h.match(/<h1[\s>]/g) || []).length !== 1) errs.push(f + ': debe tener exactamente un h1');
  for (const m of h.matchAll(/<img\b[^>]*>/g)) if (!/\balt="[^"]+"/.test(m[0]) || !/\bwidth="\d+"/.test(m[0]) || !/\bheight="\d+"/.test(m[0])) errs.push(f + ': imagen sin alt, width o height: ' + m[0].slice(0, 60));
  if (!h.includes('property="og:image"')) errs.push(f + ': faltan los metadatos para compartir el enlace');
}
// Fuentes propias: ninguna página pide recursos a Google (privacidad) y el service worker las precarga.
for (const f of ['index.html', 'bienvenida.html', 'sw.js', 'src/styles.css']) if (/fonts\.(googleapis|gstatic)\.com/.test(fs.readFileSync(path.join(root, f), 'utf8'))) errs.push(f + ' sigue pidiendo fuentes a Google');
for (const f of fs.readdirSync(path.join(root, 'fonts')).filter(f => /\.(woff2|css)$/.test(f))) if (!pre.includes('fonts/' + f)) errs.push('sw.js no precarga fonts/' + f);
for (const m of fs.readFileSync(path.join(root, 'fonts/fuentes.css'), 'utf8').matchAll(/url\(([^)]+)\)/g)) if (!fs.existsSync(path.join(root, 'fonts', m[1]))) errs.push('fuente inexistente: ' + m[1]);

// Publicación (Cloudflare Workers Builds, assets en «.»): .assetsignore deja fuera todo lo que no es la app y no excluye nada de lo que la app necesita.
{
  const ai = fs.readFileSync(path.join(root, '.assetsignore'), 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  // Réplica mínima de la sintaxis de .gitignore para estas reglas: «/x/» (carpeta en la raíz), «/x» (archivo en la raíz), «/x*» (prefijo).
  const ignorado = rel => ai.some(r => { const a = r.replace(/^\//, ''); if (a.endsWith('/')) return rel.startsWith(a); if (a.endsWith('*')) return rel.split('/')[0].startsWith(a.slice(0, -1)); return rel === a || rel.startsWith(a + '/'); });
  for (const x of ['docs/estado.md', 'tools/casos.py', 'test/smoke.mjs', '.claude/settings.json', 'supabase/config.toml', 'CLAUDE.md', 'README.md', 'package.json', '.mcp.json', 'graphify-out/graph.json', '.github/workflows/rango_test.yml', '.assetsignore', '.gitignore'])
    if (!ignorado(x)) errs.push('.assetsignore no cubre ' + x + ' (se publicaría en la web)');
  const necesarios = ['index.html', 'bienvenida.html', 'sw.js', '_headers', 'manifest.webmanifest', 'robots.txt', 'sitemap.xml', 'src/main.js', 'src/app.js', 'src/styles.css', 'src/content/units.json', 'icons/og.png', 'fonts/fuentes.css'];
  for (const x of necesarios.concat(pre.map(u => u.replace(/^\.\//, '')).filter(u => u && !u.endsWith('/'))))
    if (ignorado(x)) errs.push('.assetsignore excluye ' + x + ', que la app necesita');
  // robots.txt y sitemap.xml: dirección canónica y las dos páginas públicas.
  const rb = fs.readFileSync(path.join(root, 'robots.txt'), 'utf8'), sm = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  if (!/^Sitemap: https:\/\/getrango\.app\/sitemap\.xml$/m.test(rb) || /^Disallow:\s*\/\s*$/m.test(rb)) errs.push('robots.txt: falta el Sitemap o bloquea todo el sitio');
  for (const u of ['https://getrango.app/', 'https://getrango.app/bienvenida']) if (!sm.includes('<loc>' + u + '</loc>')) errs.push('sitemap.xml no lista ' + u);
  // bienvenida.js no hace peticiones: su política no admite Supabase (ni en la meta ni en _headers).
  const bv = fs.readFileSync(path.join(root, 'bienvenida.html'), 'utf8'), hd = fs.readFileSync(path.join(root, '_headers'), 'utf8');
  if (/supabase/.test(bv)) errs.push('bienvenida.html: su política de seguridad no debe admitir Supabase');
  if (/fetch\(|XMLHttpRequest|sendBeacon/.test(fs.readFileSync(path.join(root, 'src/bienvenida.js'), 'utf8'))) errs.push('src/bienvenida.js hace peticiones: revisa connect-src de bienvenida.html');
  const secBv = hd.slice(hd.indexOf('/bienvenida\n')); if (/supabase/.test(secBv)) errs.push('_headers: las reglas de /bienvenida no deben admitir Supabase');
  // `?dev` solo existe en localhost: la comprobación vive en config.js (esLocal).
  const {esLocal} = await import(pathToFileURL(path.join(root, 'src/config.js')).href);
  if (!esLocal('localhost') || !esLocal('127.0.0.1') || esLocal('getrango.app') || esLocal('thedoneduardo.github.io') || esLocal('localhost.evil.com')) errs.push('esLocal: solo localhost y 127.0.0.1');
  if (!/export const DEV=[^;]*esLocal\(location\.hostname\)/.test(fs.readFileSync(path.join(root, 'src/views/home.js'), 'utf8'))) errs.push('home.js: DEV debe exigir esLocal(location.hostname)');
}
// esc/tx escapan también la comilla simple (atributos con comillas simples).
{ const U = await import(pathToFileURL(path.join(root, 'src/util.js')).href); if (U.esc(`a'b"c<d>&`) !== 'a&#39;b&quot;c&lt;d&gt;&amp;' || !U.tx(`l'a`).includes('&#39;')) errs.push('esc/tx deben escapar & < > " \''); }

// Textos de la interfaz: toda clave t.xxx usada en src/ existe en textos.js (evita «undefined» en pantalla).
{
  const {t} = await import(pathToFileURL(path.join(root, 'src/textos.js')));
  // Notas del resultado: solo lo que aplica (sin fallos no se habla de fallos; con el bonus ganado no se pide ganarlo).
  if (/fallo|fallad|para ganar/i.test(t.notaRapida(0, 5)) || !/bonus/.test(t.notaRapida(0, 5)) || !/fallos/.test(t.notaRapida(2, 5)) || /fallad/.test(t.notaDebiles(0, 5)) || /fallad|fallo/.test(t.notaRepaso(0, 5)) || /acertad/.test(t.notaRepaso(3, 3))) errs.push('las notas del resultado no distinguen aciertos y fallos');
  for (const f of fs.readdirSync(path.join(root, 'src'), {recursive: true}).filter(f => f.endsWith('.js') && !f.endsWith('textos.js'))) {
    const src = fs.readFileSync(path.join(root, 'src', f), 'utf8');
    if (!/import \{t\} from/.test(src)) continue;
    for (const [, k] of src.matchAll(/\bt\.([a-zA-Z0-9]+)/g)) if (!(k in t)) errs.push(`textos.js no tiene la clave t.${k} (usada en ${f})`);
  }
}

// 2) Recorrido completo de cada lección
const {api: T} = await import(pathToFileURL(path.join(root, 'src/app.js')));
const {ses: UIses} = await import(pathToFileURL(path.join(root, 'src/ui.js')));
// Modo demo (sin cuenta, src/acceso.js): en el resto de pruebas se fuerza apagado (las cuentas están activas por la configuración y no hay sesión); su sección lo prueba aparte.
T.demoParaTest(false);
// Los ejercicios y las guías completos llegan aparte del esqueleto (content.js): los tests juegan con todo cargado.
const CT = await import(pathToFileURL(path.join(root, 'src/content.js')));
await CT.cuerpos();
await CT.cargarExtras();  // casos, glosario, semana, mercado, ramas e histórico llegan aparte del esqueleto (también en segundo plano en la app)
{ // Dos capas: el esqueleto basta para el inicio y los cuerpos se funden en los mismos objetos, ruta a ruta.
  const K = await import(pathToFileURL(path.join(root, 'src/content.js')).href + '?esqueleto');
  const sinTexto = rs => K.UNITS.filter(u => rs.includes(K.trackOf(u))).flatMap(u => (u.lessons || []).flatMap(l => l.ex)).every(e => e.q === undefined);
  const conTexto = rs => K.UNITS.filter(u => rs.includes(K.trackOf(u))).flatMap(u => (u.lessons || []).flatMap(l => l.ex)).every(e => typeof e.q === 'string' && e.why);
  const tracks = K.TRACKS.map(r => r.id);
  if (K.UNITS.length !== units.length || !sinTexto(tracks)) errs.push('contenido: el esqueleto no debería traer el texto de los ejercicios');
  if (K.UNITS.some((u, i) => (u.lessons || []).some((l, j) => l.ex.length !== units[i].lessons[j].ex.length || l.ex.some((e, k) => e.id !== units[i].lessons[j].ex[k].id || e.t !== units[i].lessons[j].ex[k].t)))) errs.push('contenido: el esqueleto no coincide con las unidades (ids, tipos o número de ejercicios)');
  if (K.UNITS.some((u, i) => !!u.guia !== !!units[i].guia || (u.guia || []).length !== (units[i].guia || []).length)) errs.push('contenido: el esqueleto no conserva el número de tarjetas de guía');
  if (K.cuerpos([]) !== null) errs.push('contenido: sin rutas no debería esperar');
  const idRef = K.EXBYID.get(units[0].lessons[0].ex[0].id), uRef = K.UNITS[0];
  const p = K.cuerpos(['basico']);
  if (!p || K.cuerpos(['basico']) === null) errs.push('contenido: pedir una ruta sin cargar debería devolver una promesa');
  await p;
  if (K.cuerpos(['basico']) !== null || !conTexto(['basico']) || !sinTexto(tracks.filter(r => r !== 'basico'))) errs.push('contenido: cargar una ruta debe llenar solo esa');
  if (K.UNITS[0] !== uRef || K.EXBYID.get(idRef.id) !== idRef || !idRef.q || !K.UNITS[0].guia.every(c => c.titulo && c.texto)) errs.push('contenido: los cuerpos deben fundirse en los mismos objetos (también la guía)');
  // Lo diferido (casos, glosario, hoy, histórico): no está en el esqueleto, se pide con esencial() y se funde en su sitio.
  if (K.CASOS !== null || K.GLOSARIO.length || K.RAMAS.length || K.FLAT.some(l => l.casos && l.casos.length)) errs.push('contenido: casos, glosario y ramas no deberían bloquear el primer pintado');
  const pe = K.esencial();
  if (!pe) errs.push('contenido: esencial() debería devolver una promesa mientras faltan casos y glosario');
  await pe;
  if (K.esencial() !== null || !K.GLOSARIO.length || (casos && (!K.CASOS || !K.FLAT.some(l => l.casos && l.casos.length)))) errs.push('contenido: esencial() debe dejar casos y glosario cargados');
  await K.cargarExtras();
  if (!K.RAMAS.length || (fs.existsSync(path.join(root, 'src/content/mercado.json')) && !K.MERCADO)) errs.push('contenido: cargarExtras() debe cargar ramas y mercado');
  await K.cuerpos();
  if (K.cuerpos() !== null || !conTexto(tracks)) errs.push('contenido: tras cargar todas las rutas faltan ejercicios');
  const disco = JSON.stringify(units.flatMap(u => (u.lessons || []).flatMap(l => l.ex)).map(e => e)), memoria = JSON.stringify(K.UNITS.flatMap(u => (u.lessons || []).flatMap(l => l.ex)).map(e => { const c = {...e}; delete c.lesson; return c; }));
  if (Object.keys(JSON.parse(disco)[0]).sort().join() !== Object.keys(JSON.parse(memoria)[0]).sort().join() || JSON.parse(disco).some((e, i) => JSON.stringify(Object.entries(e).sort()) !== JSON.stringify(Object.entries(JSON.parse(memoria)[i]).sort()))) errs.push('contenido: los ejercicios fundidos no coinciden con los de las unidades');
}
// Las lecciones intercalan tarjetas de teoría (paso «tarjeta») hasta que la guía está leída. Salvo los bloques de tarjetas (que usan
// T.startRun0), las pruebas juegan sin ellas: mientras se arranca la lección, la guía de su unidad cuenta como leída.
const startRun0 = T.startRun;
T.startRun = (L, pre) => { const S0 = T.getState(), u = L && L.unit, marca = !!(u && u.id && u.guia && !S0.leidas[u.id]); if (marca) S0.leidas[u.id] = '2000-01-01'; try { startRun0(L, pre); } finally { if (marca) delete S0.leidas[u.id]; } };
T.startRun0 = startRun0;
T.abiertoParaTest(false);  // el resto de pruebas comprueba el comportamiento con bloqueo; el modo ABIERTO tiene su bloque aparte
// Mudanza de la web antigua (mudanza.js): detecta progreso, la copia descargada la acepta leerCopia y el destino conserva query y fragmento. Estreno: ABIERTO=false.
{ const M = await import(pathToFileURL(path.join(root, 'src/mudanza.js'))), CF = await import(pathToFileURL(path.join(root, 'src/config.js')));
  if (CF.ABIERTO !== false) errs.push('ABIERTO debe ser false desde el estreno (modo pruebas fuera)');
  if (!CF.esBeta(CF.BETA_HOST) || CF.esBeta('getrango.app')) errs.push('esBeta debe ser verdadero solo en BETA_HOST');
  const k0 = store['rango.v1'];
  try {
    delete store['rango.v1']; if (M.progresoGuardado()) errs.push('mudanza: sin estado guardado no hay progreso');
    store['rango.v1'] = JSON.stringify({v: 1, xp: 0, done: {}}); if (M.progresoGuardado()) errs.push('mudanza: un estado sin nada hecho no cuenta como progreso');
    store['rango.v1'] = '{roto'; if (M.progresoGuardado()) errs.push('mudanza: un estado ilegible no debe romper');
    store['rango.v1'] = JSON.stringify({v: 1, xp: 30, done: {a1: {acc: 1}}}); const pg = M.progresoGuardado();
    if (!pg) errs.push('mudanza: con lecciones hechas hay progreso');
    else { const c = T.leerCopia(M.copiaDe(pg.estado)); if (!c || c === 'nueva' || c.resumen.xp !== 30 || c.resumen.lecciones !== 1) errs.push('mudanza: leerCopia no acepta la copia que genera la pantalla'); }
  store['rango.v1'] = JSON.stringify({v: 1, xp: 0, done: {}, diario: [{f: '2026-01-01'}]}); if (!M.progresoGuardado()) errs.push('mudanza: un estado con solo diario cuenta como progreso');
  store['rango.v1'] = '{roto'; store['rango.v1.respaldo'] = '{"app":"x"}'; { const r = M.progresoGuardado(); if (!r || r.crudo !== '{"app":"x"}' || r.estado) errs.push('mudanza: con el estado ilegible y un respaldo debe ofrecer el respaldo crudo'); }
  delete store['rango.v1.respaldo'];
  } finally { if (k0 === undefined) delete store['rango.v1']; else store['rango.v1'] = k0; }
  if (M.destino({search: '?ruta=cripto&utm_source=x', hash: '#f'}) !== 'https://getrango.app/?ruta=cripto&utm_source=x#f' || M.destino({search: '', hash: ''}) !== 'https://getrango.app/') errs.push('mudanza: el destino debe conservar query y fragmento');
}
// Progresión fuera de orden (ABIERTO=false): la lección cuya anterior de la MISMA unidad está hecha se puede jugar; en orden no cambia nada.
{ const st = T.getState(), d0 = st.done, sk0 = st.skipBasics, all0 = st.all; T.abiertoParaTest(false);
  try {
    const bas = T.FLAT.filter(l => l.unit.track === 'basico' && l.kind === 'lesson'), u = bas.find((l, i) => i > 4 && bas.filter(x => x.unit === l.unit).length >= 2), ls = bas.filter(x => x.unit === u.unit), antes = T.FLAT.filter(l => l.unit.track === 'basico' && T.FLAT.indexOf(l) < T.FLAT.indexOf(ls[0]));  // incluye los repasos de las unidades anteriores
    st.skipBasics = false; st.all = false;
    st.done = {[ls[0].id]: {acc: 1}}; let ss = T.statuses();
    if (ss[ls[1].id] === 'locked' || ss[ls[1].id] === 'done') errs.push('fuera de orden: la lección siguiente a la última hecha de su unidad debe poder jugarse (' + ss[ls[1].id] + ')');
    const sig = T.FLAT.find(l => l.unit.track === 'basico' && l.unit !== u.unit && T.FLAT.indexOf(l) > T.FLAT.indexOf(ls[ls.length - 1]) && l.kind === 'lesson'); if (ss[sig.id] !== 'locked') errs.push('fuera de orden: no abre otras unidades');
    if (T.FLAT.some(l => l.kind !== 'lesson' && l.unit === u.unit && ss[l.id] !== 'locked')) errs.push('fuera de orden: el repaso o examen de la unidad no debe abrirse');
    st.done = Object.fromEntries(antes.concat([ls[0]]).map(l => [l.id, {acc: 1}])); ss = T.statuses();
    const libres = bas.filter(l => ss[l.id] !== 'done' && ss[l.id] !== 'locked').map(l => l.id);
    if (libres.length !== 1 || libres[0] !== ls[1].id || ss[ls[1].id] !== 'current') errs.push('en orden: solo la lección actual está abierta (' + libres.join() + '; esperada ' + ls[1].id + ' ' + ss[ls[1].id] + ')');
    // La lección de prueba de una ruta cerrada no abre la ruta ni las siguientes de su unidad.
    st.done = {}; ss = T.statuses(); const tec = T.FLAT.filter(l => (l.unit.track || 'tecnico') === 'tecnico' && l.unit.n === 1 && l.kind === 'lesson'), pr = tec[0];
    st.done = {[pr.id]: {acc: 1}}; ss = T.statuses(); if (tec[1].unit === pr.unit && ss[tec[1].id] !== 'locked') errs.push('la lección de prueba no debe abrir la ruta ni la siguiente (' + ss[tec[1].id] + ' ' + tec[1].id + ' ' + tec[0].id + ' ' + st.all + T.getState().all + ')');
  } finally { st.done = d0; st.skipBasics = sk0; st.all = all0; }
}

const ident = ex => (ex.items || ex.pairs).map((_, i) => i);
const planOf = (ex, k) => Object.fromEntries(ex.place.map(p => [p.id, p[k]]));
const wrong = ex => ex.t === 'num' ? '999' : ex.t === 'tap' ? 0 : ex.t === 'level' ? 'Z' : ex.t === 'order' || ex.t === 'match' ? ident(ex).reverse() : ex.t === 'plan' || ex.t === 'zone' ? planOf(ex, 'start') : ex.t === 'slide' ? ex.start : (ex.a + 1) % ex.opts.length;
const right = ex => ex.t === 'num' ? String(ex.a).replace('.', ',') : ex.t === 'order' || ex.t === 'match' ? ident(ex) : ex.t === 'plan' || ex.t === 'zone' ? planOf(ex, 'a') : ex.a;
const give = (ex, v) => ex.t === 'num' ? T.setVal(v) : T.setSel(v);

// Primera pantalla (bienvenida): un solo botón «Empezar», la línea de aceptación con el aviso legal y la privacidad, y nada de contenido antes.
if (!app.innerHTML.includes('Aprende a invertir jugando') || !/<button class="btn primary" data-act="empezar">Empezar</.test(app.innerHTML)) errs.push('no aparece la bienvenida con «Empezar» en el primer uso');
if ((app.innerHTML.match(/class="btn primary/g) || []).length !== 1 || (app.innerHTML.match(/<h1\b/g) || []).length !== 1) errs.push('bienvenida: un solo botón principal y un h1');
if (!/Al empezar aceptas el <button class="link" data-act="legal">aviso legal<\/button> y la <button class="link" data-act="privacidad">política de privacidad<\/button>\./.test(app.innerHTML)) errs.push('bienvenida: falta la línea «Al empezar aceptas el aviso legal y la política de privacidad» con sus enlaces');
if (app.innerHTML.includes('data-act="open"') || app.innerHTML.includes('data-act="objetivo"') || app.innerHTML.includes('data-act="intronext"') || app.innerHTML.includes('legalok')) errs.push('bienvenida: no debe mostrar el camino, el objetivo ni la guía de cuatro tarjetas');
if (T.getState().legal) errs.push('bienvenida: no debe contar como aceptado antes de pulsar «Empezar»');
{ const antes = T.getView(); T.act('legal'); const ok1 = T.getView() === 'legal' && app.innerHTML.includes('Titular') && !app.innerHTML.includes('legalok'); T.act('home'); const ok2 = app.innerHTML.includes('data-act="empezar"');
  T.act('privacidad'); const ok3 = T.getView() === 'privacidad'; T.act('privvolver'); const ok4 = app.innerHTML.includes('data-act="empezar"') && T.getView() === 'home';
  if (!ok1 || !ok2 || !ok3 || !ok4 || antes !== 'home') errs.push('bienvenida: el aviso legal y la privacidad deben abrirse y volver a la bienvenida sin aceptar'); }
// «Empezar»: acepta el aviso (LEGAL_V), abre la primera lección de Básico (o su guía) sin la guía de cuatro tarjetas ni la tarjeta de objetivo, y no marca objetivo.
{ const s0 = T.getState(), g0 = s0.guias; s0.guias = {...g0};
  T.act('empezar');
  if (!['lesson', 'guia'].includes(T.getView()) || T.getState().legal < 2 || T.getState().objetivo || T.getState().track !== 'basico') errs.push('«Empezar» debe aceptar el aviso y abrir la primera lección de Básico sin marcar objetivo (vista: ' + T.getView() + ')');
  if (T.getRun() && T.getRun().L.id !== T.FLAT.find(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'basico').id) errs.push('«Empezar» no abre la primera lección de Básico');
  s0.guias = g0; T.goHome(); }
if (T.getView() !== 'home' || app.innerHTML.includes('data-act="empezar"') || T.getState().intro) errs.push('tras «Empezar» no debe volver la bienvenida ni marcarse la guía de cuatro tarjetas como vista');
{ const h1 = T.homeHTML(); if (h1.includes('<section class="objetivo"') || h1.includes('data-act="test"') || !/class="node current"[^>]*data-act="open"/.test(h1)) errs.push('antes de completar la primera lección no debe salir «¿Qué quieres aprender?» ni el test, y la primera lección debe ser la actual'); }
// Hacer la lección de prueba (la primera) de una ruta avanzada no abre la ruta: la segunda sigue cerrada.
{ const s0 = T.getState(), d0 = s0.done, sk0 = s0.skipBasics; s0.skipBasics = false;
  const Lt = T.FLAT.filter(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'tecnico'); s0.done = {[Lt[0].id]: {acc: 1}};
  if (T.statuses()[Lt[1].id] !== 'locked' || T.statuses()[Lt[0].id] !== 'done') errs.push('la primera lección de Técnico hecha no debe abrir la segunda sin Básico');
  s0.done = {[Lt[0].id]: {acc: 1}, [Lt[1].id]: {acc: 1}}; if (!T.FLAT.some(l => (l.unit.track || 'tecnico') === 'tecnico' && T.statuses()[l.id] === 'current')) errs.push('con progreso real en Técnico la ruta debe abrirse');
  s0.done = d0; s0.skipBasics = sk0; }
// Reaceptación del aviso legal (LEGAL_V sube): con aviso aceptado antes o progreso, no sale la bienvenida de usuario nuevo y aceptar no abre lecciones ni cambia la ruta.
{ const s0 = T.getState(), l0 = s0.legal, tr0 = s0.track; s0.legal = 1; s0.track = 'tecnico'; T.goHome();
  if (!app.innerHTML.includes('data-act="legalok"') || app.innerHTML.includes('data-act="empezar"') || !app.innerHTML.includes('Titular')) errs.push('reaceptación: debe mostrarse el aviso actualizado con «Aceptar y seguir» y sin la bienvenida');
  T.act('legalok'); if (T.getView() !== 'home' || s0.legal < 2 || s0.track !== 'tecnico' || app.innerHTML.includes('data-act="legalok"')) errs.push('reaceptación: aceptar debe volver al inicio sin tocar la ruta');
  s0.legal = l0; s0.track = tr0; T.goHome(); }
// Enlace de un vídeo (?ruta=tecnico; app.js lo valida y lo deja en ses.rutaEnlace): la bienvenida nombra la ruta y «Empezar» abre su primera lección
// aunque la ruta esté cerrada, fija la ruta y el objetivo (ya elegido) y no cambia nada más. Un valor desconocido no llega a ses.rutaEnlace.
{ const s0 = T.getState(), g0 = s0.guias, l0 = s0.legal; s0.guias = {...g0}; s0.legal = 0; UIses.rutaEnlace = 'tecnico'; T.goHome();
  if (!app.innerHTML.includes('Empiezas por la ruta Técnico.') || !app.innerHTML.includes('data-act="empezar"')) errs.push('?ruta: la bienvenida debe nombrar la ruta del enlace');
  T.act('empezar');
  const Lt0 = T.FLAT.find(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'tecnico');
  if (!['lesson', 'guia'].includes(T.getView()) || s0.legal < 2 || s0.track !== 'tecnico' || s0.objetivo !== 'tecnico' || UIses.rutaEnlace || (T.getRun() && T.getRun().L.id !== Lt0.id)) errs.push('?ruta: «Empezar» debe abrir la primera lección de Técnico, fijar ruta y objetivo y consumir el enlace (vista: ' + T.getView() + ')');
  s0.guias = g0; s0.legal = l0; s0.track = 'basico'; s0.objetivo = null; UIses.rutaEnlace = null; T.goHome(); }
// La guía de cuatro tarjetas es opcional: se consulta con la acción «intro» (modo consulta, con «X» y sin «Saltar»), nunca se impone.
T.act('intro');
if (T.getView() !== 'intro' || !app.innerHTML.includes('data-act="intronext"') || !app.innerHTML.includes('1 de 4') || app.innerHTML.includes('intro-saltar')) errs.push('intro: la consulta debe mostrar la tarjeta 1 de 4 con «Siguiente» y sin «Saltar»');
if ((app.innerHTML.match(/<h1\b/g) || []).length !== 1 || app.innerHTML.includes('data-act="introprev"')) errs.push('intro: cada tarjeta lleva un solo h1 y la primera no tiene «Anterior»');
T.act('introprev'); if (!app.innerHTML.includes('1 de 4')) errs.push('intro: «Anterior» en la primera tarjeta no debe mover');
for (let i = 2; i <= 4; i++) { T.act('intronext'); if (!app.innerHTML.includes(i + ' de 4') || (app.innerHTML.match(/<h1\b/g) || []).length !== 1 || !app.innerHTML.includes('<svg viewBox="0 0 300 120" role="img"')) errs.push('intro: la tarjeta ' + i + ' no se dibuja bien'); }
if (!/data-act="introfin">Empezar</.test(app.innerHTML) || app.innerHTML.includes('data-act="intronext"')) errs.push('intro: la última tarjeta debe tener «Empezar» como único botón principal');
T.act('intronext'); if (!app.innerHTML.includes('4 de 4')) errs.push('intro: no se puede pasar de la última tarjeta');
if (T.getState().intro) errs.push('intro: no debe guardarse como vista antes de salir');
T.act('introfin');
if (T.getView() !== 'home' || !/^\d{4}-\d{2}-\d{2}$/.test(T.getState().intro)) errs.push('intro: «Empezar» debe guardar la fecha y llevar al inicio');
T.render(); if (T.getView() !== 'home') errs.push('intro: no debe volver a salir tras verla');
T.getState().intro = ''; T.render(); if (T.getView() !== 'home') errs.push('intro: sin fecha guardada NO debe imponerse al abrir el inicio'); T.goHome();
if (app.innerHTML.includes('Aprende a invertir jugando') || !app.innerHTML.includes('Rango')) errs.push('aceptar el aviso legal no lleva al inicio');
if (!T.homeHTML().includes('data-act="legal"')) errs.push('falta el enlace al aviso legal en el inicio');
if (!T.homeHTML().includes('Rango')) errs.push('home no renderiza');
// Primera lección completada: entonces (y no antes) sale «¿Qué quieres aprender?», con la guía de cuatro tarjetas como enlace opcional.
const primeraBasico = T.FLAT.find(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'basico');
T.getState().done[primeraBasico.id] = {acc: 1}; T.getState().xp = 10;
if (!T.homeHTML().includes('data-act="objetivo"') || T.homeHTML().includes('data-act="test"')) errs.push('un usuario nuevo no elige primero su objetivo');
{ const h0 = T.homeHTML();
  if (!/class="btn (primary|line) rec" data-act="objetivo" data-track="basico"/.test(h0) || (h0.match(/class="btn primary/g) || []).length !== 1 || !h0.includes('Recomendado si empiezas') || h0.indexOf('data-track="basico"') > h0.indexOf('data-track="personal"')) errs.push('«Empezar desde cero» no va primero como opción recomendada');
  if (!/data-act="intro">¿Cómo funciona Rango\?</.test(h0)) errs.push('la tarjeta de objetivo debe ofrecer «¿Cómo funciona Rango?» mientras no se haya visto');
  T.getState().intro = '2026-01-01'; if (/data-act="intro">¿Cómo funciona/.test(T.homeHTML())) errs.push('«¿Cómo funciona Rango?» no debe salir si la guía ya se vio'); T.getState().intro = '';
  T.getState().xp = 0; if (T.homeHTML().includes('class="chip fire"') || T.homeHTML().includes('class="chip xp"')) errs.push('la cabecera muestra racha y XP a un usuario nuevo con ambas a 0'); T.getState().xp = 10; }
if (/animoFallo:\[[^\]]*después/i.test(fs.readFileSync(path.join(root, 'src/textos.js'), 'utf8'))) errs.push('un ánimo al fallar contradice que se muestre la respuesta');
{ // Con el selector de objetivo, la lección actual no compite con el botón ámbar: sin énfasis «current».
  const hn = T.homeHTML();
  if (!hn.includes('<section class="objetivo"')) errs.push('el usuario nuevo no ve el selector de objetivo');
  if (hn.includes('node current') || !/class="node calma"[^>]*data-act="open"[^>]*aria-label="[^"]+, /.test(hn)) errs.push('con el selector de objetivo, el nodo actual debe ser neutro (node calma) y seguir siendo un botón con nombre');
}
{ // Las demás rutas van plegadas tras «Ya sé algo»; el aviso del test lleva «Hacer el test» secundario y «Ahora no».
  const hn = T.homeHTML();
  if (!/data-act="objmas" aria-expanded="false" aria-controls="obj-mas">Ya sé algo: elegir mi ruta/.test(hn) || !/id="obj-mas" hidden>/.test(hn)) errs.push('el selector de objetivo no pliega las demás rutas tras «Ya sé algo»');
  if ((hn.match(/<button[^>]*data-act="objetivo"/g) || []).length !== 8) errs.push('el selector de objetivo no ofrece las ocho rutas'); }
{ // «Empezar desde cero» (con la primera lección ya hecha) abre la siguiente lección de Básico, no la hecha.
  const s0 = T.getState(), g0 = s0.guias; s0.guias = {...g0};
  T.act('objetivo', {track: 'basico'});
  if (!['lesson', 'guia'].includes(T.getView())) errs.push('«Empezar desde cero» debe abrir la siguiente lección de Básico (vista: ' + T.getView() + ')');
  if (T.getRun() && T.getRun().L.id === primeraBasico.id) errs.push('«Empezar desde cero» no debe reabrir la lección ya hecha');
  s0.guias = g0; s0.objetivo = null; T.goHome(); }
delete T.getState().done[primeraBasico.id]; T.getState().xp = 0;
T.getState().objetivo = 'basico';
// Los bloques siguientes prueban «Hoy» completo (misiones, reto, casos…): salen de modo novato con tres días con XP de hace más de un mes.
const diasViejos = () => Object.fromEntries([-45, -44, -43].map(n => { const d = new Date(); d.setDate(d.getDate() + n); return [d.toLocaleDateString('sv'), 10]; }));
T.getState().diasXp = diasViejos();
if (!T.homeHTML().includes('data-act="test"')) errs.push('no se ofrece el test de nivel a un usuario nuevo');
{ const ht = T.homeHTML();
  if (!/class="btn line" data-act="test"/.test(ht) || !/class="btn ghost" data-act="notest">Ahora no</.test(ht) || /class="btn primary"[^>]*data-act="test"/.test(ht)) errs.push('el aviso del test de nivel debe llevar «Hacer el test» secundario y «Ahora no»'); }
const lecDe = id => id.slice(0, id.lastIndexOf('-'));
for (const id of T.PLACEMENT) if (!exIds.has(id)) errs.push('el test de nivel usa un ejercicio inexistente: ' + id);
for (const u of units.filter(u => u.track === 'basico' && u.gate !== false && u.lessons))
  if (T.PLACEMENT.filter(x => u.lessons.some(l => l.id === lecDe(x))).length !== 2) errs.push('el test de nivel no tiene dos preguntas de ' + u.id);
// Usuario nuevo: empieza en Básico y las otras rutas están bloqueadas hasta completarlo o saltarlo.
if (!T.homeHTML().includes('Acciones y órdenes')) errs.push('un usuario nuevo no empieza en la ruta básica');
T.setTrack('tecnico');
{ const Lt = T.FLAT.filter(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'tecnico'), ss = T.statuses(), hT = T.homeHTML();
  // Solo la primera lección de la ruta (la de prueba) se puede abrir antes de completar Básico; el resto sigue cerrado.
  if (!hT.includes('data-act="skipbasics"') || ss[Lt[0].id] !== 'current' || Lt.slice(1).some(l => ss[l.id] !== 'locked') || (hT.match(/class="node current/g) || []).length !== 1) errs.push('la ruta técnica solo debe tener abierta su primera lección para un usuario nuevo'); }
{ const hC = T.homeHTML(), nC = (hC.match(/class="btn primary/g) || []).length;
  if (!hC.includes('class="gate"') || nC !== 1 || !/class="btn primary"[^>]*data-track="basico"/.test(hC)) errs.push(`ruta cerrada sin «Hoy»: ${nC} botones principales y «Ir a básicos» debe ser el único`); }
// Modo pruebas (ABIERTO=true): todo se puede abrir sin tocar el progreso; con ABIERTO=false, lo anterior.
{ T.abiertoParaTest(true);
  const st = T.getState(), antes = JSON.stringify([st.done, st.all, st.skipBasics, st.xp]);
  try {
    for (const tr of ['tecnico', 'personal', 'cripto']) {
      T.setTrack(tr);
      const h = T.homeHTML();
      if (h.includes('class="gate"')) errs.push('ABIERTO: sale el aviso de ruta cerrada en ' + tr);
      if (h.includes('aria-disabled') || h.includes('node locked')) errs.push('ABIERTO: hay nodos bloqueados en ' + tr);
      const L = T.FLAT.filter(l => l.kind === 'lesson' &&(l.unit.track || 'tecnico') === tr);
      const mid = L[Math.floor(L.length / 2)];
      if (!mid || T.statuses()[mid.id] === 'locked') errs.push('ABIERTO: no se puede abrir una lección de mitad de ' + tr);
    }
    T.setTrack('tecnico');
    { const hb = T.homeHTML(); if (!hb.includes('data-act="baseunidad"')) errs.push('ABIERTO: falta el aviso de base en Técnico para un usuario nuevo'); }
    st.avisoBase = true;
    if (!T.homeHTML().includes('data-act="nivel"')) errs.push('ABIERTO: la prueba por unidades desaparece');
    st.avisoBase = false;
    if (JSON.stringify([st.done, st.all, st.skipBasics, st.xp]) !== antes) errs.push('ABIERTO: modifica el progreso guardado');
  } finally { T.abiertoParaTest(false); T.setTrack('tecnico'); }
  if (!T.homeHTML().includes('class="gate"')) errs.push('ABIERTO=false no restablece el aviso de ruta cerrada');
}
// Aviso de base (ruta avanzada sin nada de Básico): cuándo sale y cuándo no, con ABIERTO=true y false.
{ const st = T.getState(), g0 = {done: st.done, skip: st.skipBasics, ab: st.avisoBase, pr: st.pruebas};
  const hay = () => T.homeHTML().includes('data-act="baseunidad"');
  const acciones = h => (h.match(/<button[^>]*data-act="baseunidad"[^>]*>/g) || []);
  try {
    st.done = {}; st.skipBasics = false; st.avisoBase = false; st.pruebas = {};
    T.abiertoParaTest(true);
    for (const tr of ['pasiva', 'materias', 'fundamental', 'tecnico', 'derivados', 'cripto']) {
      T.setTrack(tr); const h = T.homeHTML(), b = acciones(h);
      if (b.length !== 3) errs.push('aviso de base: ' + tr + ' debe ofrecer 3 unidades (' + b.length + ')');
      if (h.includes('data-act="nivel"') || (h.match(/class="btn primary/g) || []).length > 0 && (/class="test base"[\s\S]*?<\/section>/.exec(h) || [''])[0].includes('btn primary')) errs.push('aviso de base: ' + tr + ' apila otro aviso o usa un botón principal');
      if (!/data-act="nobase">Ahora no</.test(h)) errs.push('aviso de base: falta «Ahora no» en ' + tr);
      for (const x of b) if (!/class="btn line"/.test(x)) errs.push('aviso de base: los enlaces deben ser secundarios');
    }
    T.setTrack('fundamental');
    if (!acciones(T.homeHTML()).some(x => x.includes('data-id="' + T.FLAT.find(l => l.unit.id === 'ficha').id + '"'))) errs.push('aviso de base: Fundamental debe ofrecer «Leer la ficha de una acción»');
    if (!acciones(T.homeHTML()).some(x => x.includes('data-id="qc1"'))) errs.push('aviso de base: falta «Las cuentas que vas a usar»');
    T.setTrack('basico'); if (hay()) errs.push('aviso de base: no debe salir en Básico');
    T.setTrack('personal'); if (hay()) errs.push('aviso de base: no debe salir en Finanzas');
    T.setTrack('tecnico');
    st.skipBasics = true; if (hay()) errs.push('aviso de base: sale tras saltar los básicos'); st.skipBasics = false;
    st.done = {bb1: {acc: 1}}; if (hay()) errs.push('aviso de base: sale con una lección de Básico hecha'); st.done = {};
    const lt = T.FLAT.find(l => (l.unit.track || 'tecnico') === 'tecnico'); st.done = {[lt.id]: {acc: 1}}; if (hay()) errs.push('aviso de base: sale con progreso en la propia ruta'); st.done = {};
    // «Ahora no» lo oculta para siempre (y entonces sale la prueba por unidades).
    if (!hay()) errs.push('aviso de base: no sale en Técnico con estado nuevo');
    T.act('nobase'); if (st.avisoBase !== true || hay() || !T.homeHTML().includes('data-act="nivel"')) errs.push('aviso de base: «Ahora no» no lo oculta');
    // El enlace abre la primera lección de la unidad de Básico, también con la ruta cerrada (ABIERTO=false).
    st.avisoBase = false; T.abiertoParaTest(false); st.skipBasics = false; st.all = true;
    T.act('baseunidad', {id: 'qc1'}); if (!['lesson', 'guia'].includes(T.getView())) errs.push('aviso de base: el enlace no abre la lección (' + T.getView() + ')'); T.goHome();
    st.all = false;
    // Saneado y fusión.
    { const A = JSON.parse(JSON.stringify(st)), B = JSON.parse(JSON.stringify(st)); A.avisoBase = true; B.avisoBase = false;
      if (!T.fusionar(A, B).avisoBase || !T.fusionar(B, A).avisoBase || T.fusionar(B, B).avisoBase) errs.push('avisoBase: la fusión debe ser un OR'); }
  } finally { st.done = g0.done; st.skipBasics = g0.skip; st.avisoBase = g0.ab; st.pruebas = g0.pr; st.all = false; T.abiertoParaTest(false); T.setTrack('tecnico'); T.goHome(); }
}
// Unidades complementarias y lección actual: una sin hacer que queda antes del progreso no fija la actual ni bloquea; sin progreso posterior, sí.
{ const st = T.getState(), d0 = st.done, sk0 = st.skipBasics, tr0 = st.track;
  const B = T.FLAT.filter(l => l.unit.track === 'basico'), ids = u => B.filter(l => l.unit.id === u).map(l => l.id);
  try {
    for (const ab of [false, true]) {
      T.abiertoParaTest(ab); T.setTrack('basico'); st.skipBasics = false;
      st.done = {}; for (const id of [...ids('acciones'), ...ids('rentriesgo'), ids('grafico')[0]]) st.done[id] = {acc: 1};
      let ss = T.statuses(); const sig = ids('grafico')[1] || B[B.findIndex(l => l.id === ids('grafico')[0]) + 1].id;
      if (ss.qc1 === 'locked' || ss.qc1 === 'current' || ss.qc2 === 'locked') errs.push('complementaria (ABIERTO=' + ab + '): cuentas con progreso posterior debe quedar abierta, no actual ni bloqueada: ' + ss.qc1);
      if (ss[sig] !== 'current') errs.push('complementaria (ABIERTO=' + ab + '): la lección actual debe seguir en Leer un gráfico (' + ss[sig] + ')');
      { const rv = T.FLAT.find(l => l.unit.id === 'cuentas' && l.kind !== 'lesson').id;
        for (const hechas of [[], ['qc2']]) { st.done = {}; for (const id of [...ids('acciones'), ...ids('rentriesgo'), ids('grafico')[0], ...hechas]) st.done[id] = {acc: 1};
          ss = T.statuses(); if (ss[rv] === 'current' || (!ab && ss[rv] !== 'locked') || (ab && ss[rv] !== 'open')) errs.push('complementaria (ABIERTO=' + ab + '): el examen de cuentas con qc1 sin hacer debe quedar ' + (ab ? 'open' : 'locked') + ' y nunca actual (' + ss[rv] + ', hechas: ' + hechas + ')');
          if (hechas.length && ss.qc1 !== 'open') errs.push('complementaria: con qc2 hecha, qc1 debe seguir abierta (' + ss.qc1 + ')'); }
        st.done = {}; for (const id of [...ids('acciones'), ...ids('rentriesgo'), ids('grafico')[0], 'qc1', 'qc2']) st.done[id] = {acc: 1};
        ss = T.statuses(); if (ss[rv] === 'locked') errs.push('complementaria: con sus lecciones hechas el examen no debe quedar bloqueado'); }
      st.done = {}; for (const id of ids('acciones')) st.done[id] = {acc: 1};
      ss = T.statuses(); if (ss.qc1 !== 'current') errs.push('complementaria (ABIERTO=' + ab + '): un usuario nuevo debe tener qc1 como actual tras acciones (' + ss.qc1 + ')');
      st.done = {}; ss = T.statuses(); if (ss.zq1 !== 'current' || ss.ba1 === 'current') errs.push('complementaria: sin progreso, la actual es la primera lección de «porque» (zq1)');
      // Quien ya avanzó en Básico no vuelve a «porque»: queda abierta, ni actual ni bloqueada; «Continuar» sigue donde iba.
      { const rvP = T.FLAT.find(l => l.unit.id === 'porque' && l.kind !== 'lesson').id;
        st.done = {}; for (const id of [...ids('acciones'), ...ids('rentriesgo'), ids('grafico')[0], 'zq1', 'zq2']) st.done[id] = {acc: 1}; ss = T.statuses();
        if (ss[rvP] === 'current' || ss[sig] !== 'current') errs.push('porque (ABIERTO=' + ab + '): con progreso posterior y sus dos lecciones hechas, el examen no debe ser la actual y la siguiente lección real sí (' + ss[rvP] + ', ' + ss[sig] + ')'); }
      for (const hechas of [['ba1'], ids('acciones'), [...ids('acciones'), ids('rentriesgo')[0]]]) { st.done = {}; for (const id of hechas) st.done[id] = {acc: 1}; ss = T.statuses();
        if (ss.zq1 === 'current' || ss.zq1 === 'locked' || ss.zq2 === 'locked') errs.push('porque (ABIERTO=' + ab + '): con progreso posterior debe quedar abierta, no actual ni bloqueada (' + hechas.join() + ': ' + ss.zq1 + ')');
        if (Object.values(ss).filter(v => v === 'current').length && B.find(l => ss[l.id] === 'current')?.unit.id === 'porque') errs.push('porque: «Continuar» no debe devolver a quien ya avanzó (' + hechas.join() + ')'); }
    }
  } finally { st.done = d0; st.skipBasics = sk0; T.abiertoParaTest(false); T.setTrack(tr0); }
}
// Completar solo las unidades básicas obligatorias abre la ruta técnica (las de gate:false no bloquean).
for (const l of T.FLAT) if (l.unit.track === 'basico' && l.unit.gate !== false) T.getState().done[l.id] = {acc: 1};
if (T.homeHTML().includes('data-act="skipbasics"')) errs.push('completar los básicos obligatorios no abre la ruta técnica');
T.getState().done = {};
T.skipBasics();
if (T.homeHTML().includes('data-act="skipbasics"') || !T.homeHTML().includes('node current')) errs.push('saltar los básicos no abre la ruta técnica');
T.setTrack('fundamental');
if (!T.homeHTML().includes('Crecimiento del beneficio')) errs.push('la ruta fundamental no renderiza');
T.setTrack('pasiva');
if (!T.homeHTML().includes('Inversión pasiva') || !T.homeHTML().includes('Renta fija')) errs.push('la ruta Pasiva no muestra sus unidades');
T.setTrack('basico');
if (T.homeHTML().includes('Inversión pasiva')) errs.push('la ruta Básico muestra unidades de Pasiva');
T.setTrack('tecnico');
if (T.homeHTML().includes('Crecimiento del beneficio')) errs.push('la ruta técnica muestra unidades fundamentales');
for (const L of T.FLAT) {
  T.startRun0(L);  // con las tarjetas de teoría intercaladas (cada una se pasa con «Entendido»)
  let first = true, guard = 0;
  while (guard++ < 60 && !app.innerHTML.includes('Lección completada')) {
    const ex = T.getRun().queue[0];
    if (ex.t === 'tarjeta') {
      const h = T.lessonHTML();
      if (/undefined|NaN|\[object/.test(h) || !h.includes('data-act="entendido"') || h.includes('data-act="check"') || h.includes('data-act="conf"') || !h.includes('<h1 class="q">')) errs.push('tarjeta rota en ' + L.id + ' / ' + ex.tarjeta.id);
      T.act('entendido'); continue;
    }
    if (/undefined|NaN|\[object/.test(T.lessonHTML())) errs.push('HTML roto en ' + L.id);
    if (ex.table && !T.lessonHTML().includes('<table>')) errs.push('tabla no renderizada en ' + L.id);
    if (first) { give(ex, wrong(ex)); T.check(); first = false; }
    else { give(ex, right(ex)); T.check(); if (!T.getRun().ok) errs.push(`respuesta correcta rechazada: ${L.id} ${ex.q}`); }
    T.next();
  }
  if (!app.innerHTML.includes('Lección completada')) errs.push('no completa ' + L.id);
}

// «¿Ves un error?» en la explicación de cada ejercicio.
{ const L = T.FLAT.find(l => l.kind === 'lesson'); T.startRun(L); const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check();
  if (!app.innerHTML.includes('data-act="reportar"')) errs.push('la explicación no ofrece avisar de un error'); T.goHome(); }

// Glosario: entradas completas y sin repetir; los términos se marcan una vez, respetan palabras y exclusiones.
{
  const G = JSON.parse(fs.readFileSync(path.join(root, 'src/content/glosario.json'), 'utf8')), vistos = new Set();
  for (const g of G) { if (!g.termino || !g.d || vistos.has(g.termino)) errs.push('entrada de glosario incompleta o repetida: ' + g.termino); vistos.add(g.termino); }
  const h = T.glos('El ATR mide el ATR y el PERímetro no es el PER.');
  if ((h.match(/data-act="term"/g) || []).length !== 2 || /PERímetro<\/button>|>PERí/.test(h)) errs.push('el glosario no marca bien los términos: ' + h);
  if (/data-act="term"/.test(T.glos('desempleo de larga duración'))) errs.push('el glosario ignora sus exclusiones');
  if (!/línea RS<\/button>/.test(T.glos('La línea RS sube'))) errs.push('el glosario no prefiere el término más largo');
  T.openGlosario(); if (!app.innerHTML.includes('glos-q') || !app.innerHTML.includes('ATR')) errs.push('la pantalla del glosario no se dibuja'); T.goHome();
  // Aviso: términos que no aparecen en ningún enunciado, explicación ni guía.
  const textos = units.flatMap(u => [...(u.guia || []).flatMap(c => [c.texto, c.ejemplo || '']), ...(u.lessons || []).flatMap(l => l.ex.flatMap(e => [e.q, e.why]))]).join(' ');
  const glosTodo = T.glos(textos.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
  const sinUso = G.filter(g => !glosTodo.includes(`data-k="${G.indexOf(g)}"`));
  if (sinUso.length) console.warn('AVISO: términos del glosario que no aparecen en el contenido: ' + sinUso.map(g => g.termino).join(', '));
}

// Botón «Vídeo explicativo» en la cabecera de la unidad (data-act=video) junto a «Guía».
{ const s0 = T.getState(), tr0 = s0.track; s0.track = 'basico'; const hv = T.homeHTML(); s0.track = tr0;
  if (!/data-act="guia" data-id="acciones"[^>]*>[^<]*<\/button>(?:<span class="leida">.*?<\/span>)?<button class="btn ghost unfold vid-btn" data-act="video" data-id="acciones"/.test(hv)) errs.push('la cabecera de la unidad no ofrece «Vídeo explicativo» a la derecha de «Guía»');
  if (!/data-act="video" data-id="porque"/.test(hv)) errs.push('«porque» tiene vídeo y debe ofrecer «Vídeo explicativo»');
  { const V = await import(pathToFileURL(path.join(root, 'src/videos.js'))); if (V.VIDEOS.porque !== 'basico/00-basico-porque-por-que-aprender-a-invertir.mp4') errs.push('«porque»: clave de vídeo incorrecta'); } }
// Medición anónima: solo en CUENTAS_HOST (en Node no hay location: no envía nada ni se ofrece en estadísticas).
{ const {medir, origenVisita} = await import(pathToFileURL(path.join(root, 'src/medicion.js'))); T.getState().medir = true;
  if (medir('visita', {o: 'tiktok'})) errs.push('la medición envía datos fuera de getrango.app y localhost');
  T.openStats(); if (app.innerHTML.includes('data-act="medir"')) errs.push('se ofrece la medición donde no se mide'); T.goHome();
  // Origen de la visita: canal de una lista cerrada (utm_source o dominio del referrer externo), con alias; lo demás, «otro».
  const SV = await import(pathToFileURL(path.join(root, 'supabase/functions/medir/logica.ts')).href), {canal, CANALES} = await import(pathToFileURL(path.join(root, 'src/medicion.js')));
  for (const v of ['TikTok', 'ig', 'l.instagram.com', 'youtu.be', 'twitter', 't.co', 'www.bing.com', 'ana.garcia', 'otro', 'constructor', 'a'.repeat(80), '', null]) if (canal(v) !== SV.canal(v)) errs.push('medición: el canal «' + v + '» se normaliza distinto en cliente y servidor');
  { const {EVENTOS} = await import(pathToFileURL(path.join(root, 'src/medicion.js'))); if (EVENTOS.join() !== SV.EVENTOS.join()) errs.push('medición: los eventos de cliente y servidor difieren'); if (!/'video'/.test(fs.readFileSync(path.join(root, 'docs/supabase.sql'), 'utf8').match(/p_evento not in \(([^)]*)\)/)[1])) errs.push('sumar_metrica no admite el evento video'); }
  if (CANALES.join() !== SV.CANALES.join()) errs.push('medición: las listas de canales de cliente y servidor difieren');
  const ov = origenVisita;
  if (ov('?utm_source=TikTok', '', 'getrango.app') !== 'tiktok' || ov('?utm_source=ig', '', 'getrango.app') !== 'instagram' || ov('?utm_source=ana.garcia.42', '', 'getrango.app') !== 'otro' || ov('?utm_source=' + 'a'.repeat(50), '', 'getrango.app') !== 'otro') errs.push('medición: origen por utm_source mal normalizado');
  if (ov('', 'https://l.instagram.com/?u=1', 'getrango.app') !== 'instagram' || ov('', 'https://www.google.com/search?q=x', 'getrango.app') !== 'google' || ov('', 'https://t.co/abc', 'getrango.app') !== 'x' || ov('', 'https://youtu.be/x', 'getrango.app') !== 'youtube' || ov('', 'https://blog.ejemplo.es/', 'getrango.app') !== 'otro' || ov('', 'https://getrango.app/otra', 'getrango.app') !== '' || ov('', 'basura', 'getrango.app') !== '' || ov('', '', 'getrango.app') !== '') errs.push('medición: origen por referrer mal reducido');
  if (ov('?utm_source=tiktok', 'https://www.google.com/', 'getrango.app') !== 'tiktok') errs.push('medición: utm_source debe ganar al referrer');
  // Estado: activa por defecto; desactivada con Global Privacy Control o No Rastrear; booleano estricto; migración 3 → 4; fusión restrictiva.
  const sm0 = await import(pathToFileURL(path.join(root, 'src/state.js')));
  if (sm0.DEF().medir !== true) errs.push('medición: debe estar activa por defecto');
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'navigator', {value: {globalPrivacyControl: true}, configurable: true}); if (sm0.DEF().medir !== false) errs.push('medición: Global Privacy Control debe desactivarla');
    Object.defineProperty(globalThis, 'navigator', {value: {doNotTrack: '1'}, configurable: true}); if (sm0.DEF().medir !== false) errs.push('medición: No Rastrear debe desactivarla');
  } finally { if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator; }
  const Zm = o => sm0.limpiarEscalares({...sm0.DEF(), ...o});
  if (Zm({medir: false}).medir !== false || Zm({medir: true}).medir !== true || Zm({medir: 'false'}).medir !== sm0.DEF().medir) errs.push('medición: medir debe ser booleano y respetar la elección');
  if (sm0.migrar({v: 3, medir: false}).medir !== sm0.DEF().medir) errs.push('medición: la migración 3 → 4 debe volver al valor por defecto');
  const fm = (x, y) => T.fusionar({...sm0.DEF(), medir: x, mod: 1}, {...sm0.DEF(), medir: y, mod: 2}).medir;
  if (fm(true, false) !== false || fm(false, true) !== true || fm(true, true) !== true) errs.push('medición: en la fusión gana el lado más reciente'); }

// Textos con números: plurales y tiempo de estudio redondeado.
{ const {t} = await import(pathToFileURL(path.join(root, 'src/textos.js')));
  if (t.vidas(1) !== '1 vida' || t.nEjercicios(1) !== '1 ejercicio' || t.tiempo(59.7) !== '1 h 0 min' || t.tiempo(119.6) !== '2 h 0 min' || t.tiempo(12.2) !== '12 min') errs.push('plurales o tiempo mal formados'); }

// Variantes: en el examen de la unidad, un ejercicio con variantes sale con cifras distintas alguna vez y se corrige con ellas.
{ const R = T.FLAT.find(l => l.kind === 'review' && l.unit.lessons.some(x => x.ex.some(e => e.variantes)));
  const base = R.unit.lessons.flatMap(x => x.ex).find(e => e.variantes), vistos = new Set();
  for (let k = 0; k < 60 && vistos.size < 2; k++) {
    T.startRun(R); const run = T.getRun(), e = run.queue.find(x => x.id === base.id);
    if (e) { vistos.add(e.q);
      if (e.q !== base.q) { run.queue = [e]; T.setVal(String(e.a).replace('.', ',')); T.check(); if (!T.getRun().ok) errs.push('una variante no se corrige con su propia respuesta'); if (e.id !== base.id || e.unit !== base.unit) errs.push('la variante pierde el id o la unidad'); } }
    T.goHome();
  }
  if (vistos.size < 2) errs.push('el examen no usa las variantes numéricas'); }

// Las opciones se barajan (salvo las de orden fijo) y cada botón conserva su índice original.
{ const L = T.FLAT.find(l => l.kind === 'lesson' && l.ex.some(e => e.t === 'choice' && !T.ordenFijo(e.opts))), ex = L.ex.find(e => e.t === 'choice' && !T.ordenFijo(e.opts));
  const ordenes = new Set();
  for (let k = 0; k < 30; k++) {
    T.startRun(Object.assign({}, L, {ex: [ex], casos: []}));
    const h = app.innerHTML, ids = [...h.matchAll(/data-act="pick" data-i="(\d)"/g)].map(m => m[1]).join('');
    ordenes.add(ids);
    if (!new RegExp(`data-i="${ex.a}"[^>]*>${ex.opts[ex.a].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 15)}`).test(h)) errs.push('el botón de la opción correcta no lleva su texto');
    T.goHome();
  }
  if (ordenes.size < 2) errs.push('las opciones de elegir no se barajan');
  if (!T.ordenFijo(['A', 'B', 'C', 'Ninguna']) || !T.ordenFijo(['Fase 1 (base)', 'Fase 2 (avance)', 'Fase 3 (techo)', 'Fase 4 (declive)'])) errs.push('se barajan opciones cuyo orden tiene sentido'); }

// Al fallar una pregunta con «porque», se explica por qué la opción elegida no es correcta.
{ const L = T.FLAT.find(l => l.kind === 'lesson' && l.ex.some(e => e.porque)), ex = L.ex.find(e => e.porque);
  T.startRun(Object.assign({}, L, {ex: [ex], casos: []})); const mala = (ex.a + 1) % ex.opts.length; T.setSel(mala); T.check();
  // Se compara el texto sin etiquetas: el glosario convierte algunos términos de la explicación en botones.
  if (!app.innerHTML.includes('class="porque"') || !app.innerHTML.replace(/<[^>]+>/g, '').includes(ex.porque[mala].slice(0, 20))) errs.push('el fallo no explica por qué la opción elegida no es correcta'); T.goHome(); }

// 3) Pantalla sin vidas
T.startRun(T.FLAT[0]);
for (let i = 0; i < 3; i++) { const ex = T.getRun().queue[0]; give(ex, wrong(ex)); T.check(); T.next(); }
if (!app.innerHTML.includes('Sin vidas')) errs.push('no aparece la pantalla de sin vidas');

// 3b) Sin vidas: «Repetir las que faltan» sigue la misma lección con lo que falta, con 3 vidas y conservando aciertos, XP y precisión.
{
  const st = T.getState(), L = T.FLAT.find(l => l.kind === 'lesson' && l.ex.length >= 5), done0 = st.done, xp0 = st.xp;
  st.done = {};
  const {ses: sesR} = await import(pathToFileURL(path.join(root, 'src/ui.js')).href);
  T.startRun(L); const run = T.getRun(), total = run.total;
  { const ex = run.queue[0]; give(ex, right(ex)); T.check(); T.next(); }
  for (let i = 0; i < 3; i++) { const ex = T.getRun().queue[0]; give(ex, wrong(ex)); T.check(); T.next(); }
  const N = total - 1, hf = app.innerHTML;
  if (T.getView() !== 'fail' || run.queue.length !== N) errs.push(`sin vidas: deberían faltar ${N} ejercicios y faltan ${run.queue.length}`);
  if (!hf.includes(`Repetir las que faltan (${N})`) || !hf.includes('Conservas tus aciertos') || !hf.includes('data-act="home"') || hf.includes('Reintentar lección')) errs.push('sin vidas: el botón o la nota no corresponden a repetir solo lo que falta');
  if ((hf.match(/btn primary/g) || []).length !== 1) errs.push('sin vidas: debe haber un solo botón principal');
  T.act('retry');
  if (T.getView() !== 'lesson' || T.getRun() !== run || run.lives !== 3 || run.queue.length !== N || run.firstWrong !== 3 || run.done !== 1 || run.seen.size !== 4 || run.total !== total || run.checked) errs.push('sin vidas: repetir debe seguir la misma lección con 3 vidas y lo ya acertado');
  if ((app.innerHTML.match(/class="heart on"/g) || []).length !== 3) errs.push('sin vidas: tras repetir deben verse 3 vidas');
  let g = 0; while (g++ < 40 && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
  const r = sesR.lastRes;
  if (T.getView() !== 'result' || !r || r.fallos !== 3 || r.total !== total || Math.abs(r.acc - (total - 3) / total) > 1e-9 || r.xp !== (total - 3) * 10 || st.xp - xp0 !== r.xp) errs.push(`sin vidas: tras repetir, la precisión y el XP deben seguir contando el primer intento (xp ${r && r.xp}, acc ${r && r.acc})`);
  if (!st.done[L.id] || Math.abs(st.done[L.id].acc - (total - 3) / total) > 1e-9) errs.push('sin vidas: la lección completada tras repetir debe guardarse con su precisión');
  if (!app.innerHTML.includes('Lección completada')) errs.push('sin vidas: tras repetir debe llegar al resultado de la lección');
  // Sin nada que repetir (N = 0): termina la lección con normalidad.
  T.goHome(); T.startRun(L); { const run2 = T.getRun(); run2.queue = []; run2.firstWrong = 1; sesR.view = 'fail'; T.act('retry'); if (T.getView() !== 'result') errs.push('sin vidas: con 0 ejercicios pendientes debe terminar la lección'); }
  st.done = done0; T.goHome();
}

// 4) Repaso espaciado: los fallos a la primera quedan para mañana; al acertarlos en el repaso, pasan al siguiente intervalo.
const srs = T.getState().srs, nFallos = Object.keys(srs).length;
// Cada lección normal falla su primer ejercicio y sus ejercicios no se repiten entre lecciones (los repasos de unidad sí pueden repetir).
const nLecciones = T.FLAT.filter(l => l.kind === 'lesson').length;
if (nFallos < nLecciones) errs.push(`repaso espaciado: ${nFallos} fallos registrados para ${nLecciones} lecciones`);
if (T.srsDue().length) errs.push('repaso espaciado: hay ejercicios para hoy que deberían ser para mañana');
const hoy = new Date(), dk = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
for (const u in srs) srs[u].due = dk(hoy);
if (!T.homeHTML().includes('Repaso del día')) errs.push('el inicio no muestra el repaso del día');
T.startSrs();
const enRepaso = T.getRun().queue.slice();
if (enRepaso.length !== 10) errs.push('el repaso del día no limita a 10 ejercicios');
let g = 0;
while (g++ < 40 && !app.innerHTML.includes('Repaso completado')) { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
for (const ex of enRepaso) { const r = srs[ex.id]; if (!r || r.step !== 1 || r.due <= dk(hoy)) errs.push('repaso espaciado no avanza ' + ex.id); }
// Aprendidos: un ejercicio que supera todos los intervalos sale del repaso y cuenta como aprendido; si se vuelve a fallar, deja de contar.
{
  const ex = enRepaso[0], st = T.getState();
  const otras = {}; for (const u in st.srs) if (u !== ex.id) { otras[u] = st.srs[u].due; st.srs[u].due = '2999-01-01'; }
  for (let k = 1; k < 4; k++) { st.srs[ex.id].due = dk(hoy); T.startSrs(); const cur = T.getRun().queue[0]; give(cur, right(cur)); T.check(); T.next(); }  // cur: el repaso puede servir una variante numérica
  for (const u in otras) if (st.srs[u]) st.srs[u].due = otras[u];
  if (st.srs[ex.id] || !st.aprendidos[ex.id]) errs.push('un ejercicio que supera todos los intervalos no queda aprendido');
  if (!T.homeHTML().includes('aprendido') && Object.keys(st.srs).some(u => st.srs[u].due <= dk(hoy))) errs.push('el inicio no muestra los aprendidos');
  T.openStats(); if (!app.innerHTML.includes('Aprendidos')) errs.push('las estadísticas no muestran los aprendidos'); T.goHome();
}
if (T.getState().done.srs) errs.push('el repaso del día se guarda como lección completada');

// Migración del estado guardado: la versión 1 (repaso por posición) pasa a ids estables.
{
  const m = T.migrar({xp: 50, srs: {'ba1#0': {step: 1, due: '2026-01-01'}, 'r2#4': {step: 0, due: '2026-01-02'}}});
  if (m.v !== 4 || !m.srs['ba1-1'] || m.srs['ba1-1'].step !== 1 || !m.srs['r2-5'] || m.srs['ba1#0'] || m.xp !== 50) errs.push('la migración del estado 1 → 2 falla: ' + JSON.stringify(m));
  if (Object.keys(m.srs).some(k => !exIds.has(k))) errs.push('la migración deja ids de repaso inexistentes');
  // 2 → 3: los planes de la Operación de la semana sin resultado (versión anterior) se descartan; los resueltos se conservan.
  const m3 = T.migrar({v: 2, sim: {'2026-W40': {ticker: 'A', plan: {}, res: {estado: 'stop', r: -1, nombre: 'A'}}, '2026-W45': {ticker: 'B', plan: {entry: 1, stop: 0.5, target: 2}}}});
  if (m3.v !== 4 || !m3.sim['2026-W40'] || m3.sim['2026-W45']) errs.push('la migración 2 → 3 no descarta los planes pendientes: ' + JSON.stringify(m3.sim));
  if (T.migrar({v: 1, sim: []}).sim === undefined || Array.isArray(T.migrar({v: 1, sim: []}).sim)) errs.push('la migración deja un sim no válido');
  if (T.migrar({v: 2, srs: {'ba1-1': {}}}).srs['ba1-1'] === undefined) errs.push('la migración toca un estado ya actualizado');
}

// 6) Operación de la semana: reglas de la simulación y vistas.
const plan = {entry: 10, stop: 9, target: 12};
const casosSim = [
  ['sin entrada', [[9.5, 9.8, 9.4, 9.6]], 'sin entrada', 0],
  ['objetivo', [[9.8, 10.5, 9.7, 10.3], [10.3, 12.5, 10.2, 12.2]], 'objetivo', 2],
  ['hueco al alza: entra a la apertura', [[10.5, 11, 10.4, 10.8]], 'abierta', 0.3],
  ['hueco bajo el stop: sale a la apertura', [[9.8, 10.2, 9.9, 10.1], [8.5, 8.8, 8.2, 8.6]], 'stop', -1.5],
  ['stop y objetivo el mismo día: cuenta el stop', [[9.8, 10.2, 9.9, 10.1], [10, 12.5, 8.9, 11]], 'stop', -1],
  ['abre sobre el objetivo y cierra debajo: sale a la apertura', [[12.5, 13, 11.5, 12.2]], 'objetivo', 0],
  ['abre y cierra sobre el objetivo: sale a la apertura', [[12.5, 13, 12.3, 12.8]], 'objetivo', 0],
  ['stop el mismo día de la entrada', [[9.9, 10.2, 8.8, 9]], 'stop', -1],
];
for (const [nom, velas, estado, r] of casosSim) {
  const res = T.simulate(plan, velas);
  if (res.estado !== estado || Math.abs(res.r - r) > 1e-9) errs.push(`simulación «${nom}»: ${res.estado} ${res.r}, se esperaba ${estado} ${r}`);
}
const semPath = path.join(root, 'src/content/semana.json');
if (fs.existsSync(semPath)) {
  const sem = JSON.parse(fs.readFileSync(semPath, 'utf8'));
  const okVelas = d => Array.isArray(d) && d.every(c => c.length === 4 && c[1] >= Math.max(c[0], c[3]) && c[2] <= Math.min(c[0], c[3]));
  if (!/^\d{4}-W\d{2}$/.test(sem.semana) || !okVelas(sem.data) || sem.data.length !== 30 || !(sem.step > 0) || sem.vol.length !== 30) errs.push('semana.json mal formado');
  if (!okVelas(sem.despues) || !sem.despues.length || sem.despues.length > 5 || sem.prev || !sem.fuente) errs.push('semana.json: sesiones siguientes mal formadas');
  T.openSim();
  if (!app.innerHTML.includes('Operación de la semana') || !/class="svg\s+plan"/.test(app.innerHTML)) errs.push('la vista del simulador no se dibuja');
  if (!app.innerHTML.includes('no una recomendación') || !app.innerHTML.includes('Ejercicio con datos históricos') || !app.innerHTML.includes('Yahoo Finance')) errs.push('la intro de la Operación de la semana no lleva el aviso de formación y la fuente');
  if (/Plan de compra en ruptura|Monta tu operación|class="split"/.test(app.innerHTML)) errs.push('antes de comprobar se ven las sesiones siguientes o el texto antiguo');
  // Flujo retrospectivo: plan → resultado inmediato, una sola vez por semana, con historial.
  const st = T.getState(), c = sem.data[sem.data.length - 1][3];
  T.simDraftSet({entry: c * 1.02, stop: c * 0.95, target: c * 1.1}); T.act('simsave');
  const g = st.sim[sem.semana], esp = T.simulate({entry: c * 1.02, stop: c * 0.95, target: c * 1.1}, sem.despues);
  if (!g || !g.res || g.res.estado !== esp.estado || Math.abs(g.res.r - esp.r) > 0.01) errs.push('al comprobar no se guarda el plan con su resultado');
  if (!app.innerHTML.includes('Resultado de tu operación') || !app.innerHTML.includes('class="split"')) errs.push('al comprobar no se ve el resultado con las sesiones siguientes');
  T.simDraftSet({entry: c * 1.01, stop: c * 0.5, target: c * 3}); T.simSave();
  if (Math.abs(st.sim[sem.semana].plan.entry - c * 1.02) > 1e-9) errs.push('la operación de la semana se puede repetir');
  T.openSim();
  if (!app.innerHTML.includes('Resultado de tu operación')) errs.push('con la semana hecha, la vista no muestra el resultado');
  st.sim['2000-W01'] = {ticker: 'X', plan: {}, res: {estado: 'stop', r: -1, nombre: 'Prueba'}};
  if (T.simHist().length !== 2) errs.push('el historial del simulador no reúne las semanas');
  T.setTrack('tecnico'); st.skipBasics = true;
  const hh = T.homeHTML();
  if (!hh.includes('Tu historial') || !hh.includes('Ver resultado')) errs.push('la tarjeta no muestra el resultado y el historial');
  T.openSim();
  if (!app.innerHTML.includes('class="histl"')) errs.push('el resultado no lista el historial');
  delete st.sim['2000-W01']; delete st.sim[sem.semana];
  if (!T.homeHTML().includes('Practica con el gráfico de')) errs.push('la tarjeta no ofrece el ejercicio');
  T.goHome();
}

// 10) Guía de la unidad: ya no sale sola; su teoría se intercala en la lección (ver 10c), se consulta desde el inicio y se repasa desde un fallo.
{
  const st = T.getState(), guias = st.guias, tarjetas = st.tarjetas, leidas = st.leidas, all = st.all; st.guias = {}; st.tarjetas = {}; st.leidas = {}; st.all = true;
  const conGuia = units.find(u => u.guia), L1 = conGuia.lessons[0];
  T.act('open', {id: L1.id});
  if (T.getView() !== 'lesson' || T.getRun().L.id !== L1.id) errs.push('abrir una lección de una unidad nueva debe ir directo a la lección (la guía no sale sola)');
  { const q = T.getRun().queue, i = q.findIndex(e => e.t !== 'tarjeta'); if (!(i >= 0) || q.slice(0, i).some(e => e.t !== 'tarjeta')) errs.push('las tarjetas intercaladas deben ir antes del ejercicio que las usa');
    if (!q.some(e => e.t === 'tarjeta')) errs.push('la primera lección de una unidad con guía debe intercalar tarjetas'); }
  while (T.getRun().queue[0].t === 'tarjeta') T.act('entendido');
  // Repaso desde un fallo: vuelve a la misma lección con la explicación a la vista.
  const run = T.getRun(), ex = run.queue[0];
  give(ex, wrong(ex)); T.check();
  if (ex.guia) {
    if (!app.innerHTML.includes('data-act="guiarepaso"')) errs.push('el fallo no ofrece repasar la teoría');
    T.act('guiarepaso', {g: ex.guia});
    if (T.getView() !== 'guia' || !app.innerHTML.includes(conGuia.guia.find(c => c.id === ex.guia).titulo)) errs.push('repasar la teoría no abre su tarjeta');
    T.act('guiafin');
    if (T.getView() !== 'lesson' || T.getRun() !== run || !run.checked) errs.push('cerrar la guía no vuelve a la lección');
  }
  T.goHome();
  // Una unidad con las tarjetas ya vistas no las repite al reabrir la lección.
  { const visto = new Set(st.tarjetas[conGuia.id] || []); T.act('open', {id: L1.id});
    if (T.getRun().queue.some(e => e.t === 'tarjeta' && visto.has(e.tarjeta.id))) errs.push('una tarjeta ya vista vuelve a salir al reabrir la lección'); T.goHome(); }
  T.act('guia', {id: conGuia.id}); if (!app.innerHTML.includes(conGuia.guia[0].titulo)) errs.push('el botón Guía no abre la primera tarjeta');
  T.act('guianext'); if (!app.innerHTML.includes(conGuia.guia[1].titulo)) errs.push('la guía no pasa a la tarjeta siguiente');
  T.act('guiaprev'); if (!app.innerHTML.includes(conGuia.guia[0].titulo)) errs.push('la guía no vuelve a la tarjeta anterior');
  T.act('guiafin'); if (T.getView() !== 'home') errs.push('la guía consultada desde el inicio no vuelve al inicio');
  if (!st.guias[conGuia.id]) errs.push('la guía vista no se guarda');
  st.guias = guias; st.tarjetas = tarjetas; st.leidas = leidas; st.all = all;
}

// 10b) Leer la teoría da XP: 10 por unidad y una sola vez, solo viendo todas las tarjetas;
// «Ver teoría» durante la lección, fila en «Hoy», marca en la unidad y recuento en estadísticas.
{
  const st = T.getState(), guias = st.guias, tarjetas = st.tarjetas, leidas = st.leidas, all = st.all, xp0 = st.xp, done = st.done, track = st.track, day = st.day, dayXp = st.dayXp;
  // Independiente de la fecha: las misiones del día dependen de un hash de la fecha (si sale «guia», leer la teoría cobraría +10 y +20 de más).
  // Se fijan tres que esta prueba no puede cumplir y se restauran al final.
  const misiones0 = st.misiones;
  st.misiones = {fecha: new Date().toLocaleDateString('sv'), ids: ['lec2', 'racha5', 'repaso'], prog: {lecciones: 0, racha: 0, repaso: 0, perfecta: 0, rapida: 0, xp0: 0}, cobradas: []};
  st.guias = {}; st.tarjetas = {}; st.leidas = {}; st.all = true; st.done = {}; st.track = 'basico'; st.skipBasics = st.skipBasics || false;
  const conGuia = units.filter(u => u.guia), U = conGuia[0], U2 = conGuia[1], n = U.guia.length, L1 = U.lessons[0];
  if (!('leidas' in T.leerCopia(JSON.stringify({app: 'rango', v: st.v, fecha: '2026-01-01', estado: (({leidas: _, ...r}) => r)(st)})).estado)) errs.push('una copia sin «leidas» no se completa con el valor por defecto');
  if (T.leerCopia(JSON.stringify({app: 'rango', v: st.v, fecha: '2026-01-01', estado: {...st, leidas: null}})) !== null) errs.push('una copia con «leidas» inválido se acepta');
  // Ver solo una tarjeta no da XP
  st.xp = 100; st.dayXp = 0; st.day = null;
  T.act('guia', {id: U.id}); T.act('guianext'); T.act('guiafin');
  if (st.xp !== 100 || st.leidas[U.id]) errs.push('ver solo parte de la guía da XP o la marca como leída');
  T.goHome();
  // Pasar por todas las tarjetas: +10 XP, meta diaria y racha; la marca sale en la unidad
  T.act('guia', {id: U.id}); for (let i = 1; i < n; i++) { if (st.xp !== 100) errs.push('la teoría da XP antes de llegar a la última tarjeta'); T.act('guianext'); }
  if (st.xp !== 110 || st.dayXp !== 10 || !st.leidas[U.id] || !st.last) errs.push(`leer la guía entera no suma 10 XP (xp ${st.xp}, dayXp ${st.dayXp})`);
  if (!st.diasXp || !(st.diasXp[st.day] >= 10)) errs.push('leer la guía no suma sus 10 XP a S.diasXp');
  if (!app.innerHTML.includes('Guía leída')) errs.push('la última tarjeta no avisa de los XP de la teoría');
  T.act('guiafin');
  if (!T.homeHTML().includes('class="leida"')) errs.push('la unidad con la teoría leída no lleva su marca');
  // Una sola vez: volver a leerla (o ir y venir) no suma
  T.act('guia', {id: U.id}); for (let i = 1; i < n; i++) T.act('guianext'); T.act('guiaprev'); T.act('guianext'); T.act('guiafin');
  if (st.xp !== 110) errs.push('la teoría da XP más de una vez por unidad');
  // Desde «Repasar la teoría» empezando en una tarjeta intermedia: hay que ver también la primera
  T.startRun(T.FLAT.find(l => l.id === U2.lessons[0].id));
  const run = T.getRun(), ex = run.queue[0];
  const gid = U2.guia[1].id;
  T.act('guiarepaso', {g: gid}); for (let i = 2; i < U2.guia.length; i++) T.act('guianext');
  if (st.xp !== 110 || st.leidas[U2.id]) errs.push('la teoría da XP sin haber visto todas las tarjetas');
  if (U2.guia.length > 2) {
  // Cada «Ver en la guía» abre la tarjeta enlazada (no un índice viejo), con su posición y «Ver desde el principio»
  T.act('guiaprev'); T.act('guiafin'); T.render();
  T.act('guiarepaso', {g: gid});
  if (!app.innerHTML.includes(`Tarjeta 2 de ${U2.guia.length}`) || !app.innerHTML.includes('data-act="guiainicio"')) errs.push('guía en repaso: falta la posición o «Ver desde el principio»');
  T.act('guiainicio');
  if (!app.innerHTML.includes(`Tarjeta 1 de ${U2.guia.length}`) || app.innerHTML.includes('data-act="guiainicio"')) errs.push('«Ver desde el principio» no lleva a la tarjeta 1');
  T.act('guiafin');
  if (T.getView() !== 'lesson' || T.getRun() !== run || run.lives !== 3) errs.push('«Ver desde el principio» rompe la vuelta a la lección');
  }
  T.act('guiarepaso', {g: gid}); for (let i = 2; i < U2.guia.length; i++) T.act('guianext');
  for (let i = 0; i < U2.guia.length - 1; i++) T.act('guiaprev'); T.act('guiafin');
  if (st.xp !== 120 || !st.leidas[U2.id]) errs.push('la teoría leída desde una pregunta no da XP');
  // «Ver teoría» antes de responder: sin perder la selección
  T.goHome(); st.leidas = {}; st.xp = 100;
  const conL = T.FLAT.find(l => l.kind === 'lesson' && l.unit.id === U.id && l.ex.some(e => e.guia && e.t === 'choice')), con = conL && conL.ex.find(e => e.guia && e.t === 'choice');
  if (con) {
    T.startRun(conL);
    const r2 = T.getRun(); r2.queue.unshift(con); r2.sel = null;
    T.render();
    if (!app.innerHTML.includes('class="link teoria previa" data-act="guiarepaso"')) errs.push('un ejercicio con teoría no ofrece «Ver teoría» antes de responder');
    T.setSel(con.a); T.act('guiarepaso', {g: con.guia});
    if (T.getView() !== 'guia') errs.push('«Ver teoría» no abre la guía');
    T.act('guiafin');
    if (T.getView() !== 'lesson' || T.getRun() !== r2 || r2.sel !== con.a || r2.checked || r2.lives !== 3) errs.push('«Ver teoría» pierde la selección o penaliza');
  }
  const sin = units.flatMap(u => (u.lessons || []).flatMap(l => l.ex)).find(e => !e.guia && e.t === 'choice');
  if (sin) { const r3 = T.getRun(); r3.queue.unshift(sin); T.render(); if (app.innerHTML.includes('teoria previa')) errs.push('«Ver teoría» sale en un ejercicio sin teoría'); }
  // Fila de «Hoy»: con la guía de la unidad actual sin leer y con XP; sin ella cuando está leída
  T.goHome(); st.done = {}; st.track = 'basico'; st.xp = 100; st.leidas = {}; st.all = false;
  const cur = T.FLAT.find(l => l.unit.track === 'basico'), uc = cur.unit;
  if (!T.homeHTML().includes('data-act="guiahoy"') || !T.homeHTML().includes('Guía de ' + uc.title)) errs.push('«Hoy» no recuerda la teoría de la unidad actual');
  st.leidas[uc.id] = '2026-01-01';
  if (T.homeHTML().includes('data-act="guiahoy"')) errs.push('«Hoy» recuerda una teoría ya leída');
  st.leidas = {}; st.xp = 0;
  if (T.homeHTML().includes('data-act="guiahoy"')) errs.push('«Hoy» recuerda la teoría a quien aún no tiene XP');
  st.xp = 100; T.act('guiahoy', {id: uc.id});
  if (T.getView() !== 'guia') errs.push('la fila de «Hoy» no abre la guía');
  T.act('guiafin'); if (T.getView() !== 'home') errs.push('la guía abierta desde «Hoy» no vuelve al inicio');
  // Estadísticas
  st.leidas = {[U.id]: '2026-01-01'}; T.openStats();
  if (!app.innerHTML.includes(`Guías leídas: 1 de ${conGuia.length}`)) errs.push('estadísticas: falta el recuento de guías leídas');
  T.goHome();
  st.guias = guias; st.tarjetas = tarjetas; st.leidas = leidas; st.all = all; st.xp = xp0; st.done = done; st.track = track; st.day = day; st.dayXp = dayXp; st.misiones = misiones0;
}

// 10c) Teoría intercalada: una tarjeta antes de la primera pregunta que la usa (no en repasos), sin repetir, nada con la guía leída;
// el premio de la guía (una sola vez) cae en el resultado de la lección que completa las tarjetas; saneado y fusión de S.tarjetas.
{
  const st = T.getState(), tarjetas = st.tarjetas, leidas = st.leidas, xp0 = st.xp, misiones0 = st.misiones, day = st.day, dayXp = st.dayXp, last = st.last, streak = st.streak, done = st.done, diasXp = st.diasXp;
  const hoy = new Date().toLocaleDateString('sv');
  const fijarMis = ids => { st.misiones = {fecha: hoy, ids, prog: {lecciones: 0, racha: 0, repaso: 0, perfecta: 0, rapida: 0, xp0: 0}, cobradas: []}; };
  const jugar = L => { T.startRun0(L); let g = 0; while (g++ < 80 && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; if (ex.t === 'tarjeta') { T.act('entendido'); continue; } give(ex, right(ex)); T.check(); T.next(); } };
  const lecs = T.FLAT.filter(l => l.kind === 'lesson' && l.unit.guia && l.unit.guia.length);
  const unidadDe = L => L.unit, enlazadas = u => new Set(u.lessons.flatMap(l => l.ex.map(e => e.guia)).filter(Boolean));
  // Inserción: cada lección, con el estado vacío.
  let malas = 0;
  for (const L of lecs) {
    st.tarjetas = {}; st.leidas = {};
    T.startRun0(L); const q = T.getRun().queue, u = unidadDe(L), enl = enlazadas(u), primera = u.lessons[0].id === L.id;
    const cards = q.filter(e => e.t === 'tarjeta'), ids = cards.map(c => c.tarjeta.id), exs = q.filter(e => e.t !== 'tarjeta');
    const esperado = new Set([...L.ex.map(e => e.guia).filter(Boolean), ...(primera ? u.guia.filter(c => !enl.has(c.id)).map(c => c.id) : [])]);
    let mal = new Set(ids).size !== ids.length || ids.length !== esperado.size || ids.some(i => !esperado.has(i)) || exs[0] !== L.ex[0] || T.getRun().total !== exs.length || T.getRun().tarj !== cards.length;
    const sueltas = u.guia.filter(c => !enl.has(c.id) && esperado.has(c.id)).map(c => c.id), iEx = q.findIndex(e => e.t !== 'tarjeta');
    if (primera && (q.slice(0, sueltas.length).map(c => c.tarjeta && c.tarjeta.id).join() !== sueltas.join())) mal = true;
    q.forEach((e, i) => { if (e.t !== 'tarjeta' || sueltas.includes(e.tarjeta.id)) return; const sig = q[i + 1]; if (!sig || sig.guia !== e.tarjeta.id || q.slice(0, i).some(x => x.guia === e.tarjeta.id)) mal = true; });
    if (mal && malas++ < 3) errs.push('tarjetas: orden o conjunto incorrecto en ' + L.id);
    // Con la guía leída no se intercala nada; con una tarjeta ya vista, esa no sale.
    st.leidas = {[u.id]: '2026-01-01'}; T.startRun0(L); if (T.getRun().queue.some(e => e.t === 'tarjeta') && malas++ < 3) errs.push('tarjetas: con la guía leída no debe intercalarse nada (' + L.id + ')');
    if (ids.length) { st.leidas = {}; st.tarjetas = {[u.id]: [ids[0]]}; T.startRun0(L); if (T.getRun().queue.some(e => e.t === 'tarjeta' && e.tarjeta.id === ids[0]) && malas++ < 3) errs.push('tarjetas: una tarjeta ya vista vuelve a salir (' + L.id + ')'); }
  }
  // Unidades con una tarjeta que ningún ejercicio enlaza (climax y mpcaso): su primera lección empieza por ella.
  for (const id of ['climax', 'mpcaso']) {
    const u = T.FLAT.find(l => l.unit.id === id).unit, g1 = u.guia.find(c => c.id === 'g1'), enl = enlazadas(u);
    if (!g1 || enl.has('g1')) { errs.push(`tarjetas: ${id} debería tener una g1 sin ejercicio enlazado`); continue; }
    st.tarjetas = {}; st.leidas = {}; T.startRun0(T.FLAT.find(l => l.id === u.lessons[0].id));
    const q0 = T.getRun().queue[0]; if (q0.t !== 'tarjeta' || q0.tarjeta.id !== 'g1') errs.push(`tarjetas: la primera lección de ${id} debe empezar con su g1`);
    T.goHome();
  }
  // Repasos y exámenes no intercalan tarjetas.
  st.tarjetas = {}; st.leidas = {};
  { const R = T.FLAT.find(l => l.kind === 'review'); T.startRun0(R); if (T.getRun().queue.some(e => e.t === 'tarjeta')) errs.push('tarjetas: el examen de la unidad no debe llevarlas'); T.goHome(); }
  // El paso tarjeta: etiqueta, un solo botón principal, nada de «Comprobar», confianza ni «Ver en la guía»; no cuenta en estadísticas ni repaso ni medición.
  { const L = lecs[0], u = L.unit; T.startRun0(L); const run = T.getRun(); let g = 0;
    while (run.queue[0].t !== 'tarjeta' && g++ < 5) { const ex = run.queue[0]; give(ex, right(ex)); T.check(); T.next(); }
    const h = app.innerHTML, c = run.queue[0].tarjeta, pasos = run.total + run.tarj, ex0 = Object.keys(st.stats.ex).length, srs0 = Object.keys(st.srs).length, lives = run.lives, hecho0 = run.done + run.tDone;
    if (!h.includes('Idea nueva') || !h.includes('data-act="entendido"') || (h.match(/btn primary/g) || []).length !== 1 || h.includes('data-act="check"') || h.includes('data-act="conf"') || h.includes('data-act="guiarepaso"') || !h.includes(`aria-valuemax="${pasos}"`)) errs.push('tarjeta en la lección: faltan la etiqueta, «Entendido» como único botón principal o el progreso con tarjetas');
    if (!new RegExp('<h1 class="q">[^<]*').test(h) || !h.includes(c.titulo.replace(/&/g, '&amp;').slice(0, 8))) errs.push('tarjeta en la lección: falta el título como h1');
    T.act('check'); if (!run.queue[0] || run.queue[0].t !== 'tarjeta' || run.checked) errs.push('tarjeta en la lección: «Comprobar» no debe hacer nada');
    T.act('entendido');
    if (run.lives !== lives || Object.keys(st.stats.ex).length !== ex0 || Object.keys(st.srs).length !== srs0 || run.done + run.tDone !== hecho0 + 1 || !st.tarjetas[u.id].includes(c.id)) errs.push('tarjeta en la lección: «Entendido» no debe quitar vidas ni tocar estadísticas o repaso, y debe guardar la tarjeta como vista');
    if (run.firstWrong !== 0 || run.seen.size > run.done) errs.push('tarjeta en la lección: no cuenta como ejercicio');
    T.goHome(); }
  // Robustez: un segundo «Comprobar» (doble toque) no vuelve a corregir (ni quita otra vida); abrir una lección que no existe no lanza.
  { const L = lecs[0]; T.startRun0(L); const run = T.getRun(); let g = 0; while (run.queue[0].t === 'tarjeta' && g++ < 9) T.act('entendido');
    const ex = run.queue[0]; give(ex, wrong(ex)); T.check(); const vidas = run.lives, msg = run.msg; T.check(); T.act('check');
    if (!run.checked || run.lives !== vidas || run.msg !== msg || vidas !== 2) errs.push('check: un segundo «Comprobar» no debe repetir la corrección (vidas ' + vidas + ' → ' + run.lives + ')');
    if (!/<button[^>]*class="btn primary"[^>]*data-act="next"/.test(app.innerHTML)) errs.push('check: falta el botón «Continuar» tras comprobar');
    T.goHome();
    let lanzo = false; try { T.act('open', {id: 'no-existe'}); } catch { lanzo = true; }
    if (lanzo || T.getView() !== 'home') errs.push('open: una lección inexistente no debe lanzar ni cambiar de pantalla'); }
  // Premio único: tarjetas repartidas entre dos lecciones; el XP de la guía llega en el resultado de la segunda, sin aviso en la lección.
  { const U = lecs.map(l => l.unit).find((u, i, a) => a.indexOf(u) === i && u.lessons.length >= 2 && (() => { const enl = enlazadas(u), vistas = new Set([...u.guia.filter(c => !enl.has(c.id)).map(c => c.id), ...u.lessons[0].ex.map(e => e.guia).filter(Boolean)]); return vistas.size > 0 && vistas.size < u.guia.length; })());
    if (!U) errs.push('tarjetas: no hay una unidad con tarjetas repartidas en dos lecciones para probar el premio');
    else {
      const [F1, F2] = U.lessons.map(l => T.FLAT.find(f => f.id === l.id)), {ses: sesT} = await import(pathToFileURL(path.join(root, 'src/ui.js')).href);
      st.tarjetas = {}; st.leidas = {}; st.done = {}; st.xp = 1000; st.day = hoy; st.dayXp = 0; fijarMis(['guia', 'reto', 'rapida']);
      jugar(F1);
      if (st.leidas[U.id] || sesT.lastRes.xpGuia !== 0 || sesT.lastRes.xpMis !== 0 || st.xp !== 1000 + sesT.lastRes.xp) errs.push('tarjetas: la guía no debe premiarse con tarjetas a medias');
      const xpA = st.xp; jugar(F2); const r = sesT.lastRes, h = app.innerHTML;
      if (T.getView() !== 'result' || r.xpGuia !== 10 || r.xpMis !== 10 || !st.leidas[U.id] || st.xp - xpA !== r.xp + 20) errs.push(`tarjetas: el premio de la guía debe sumarse una vez al completar la unidad (guía ${r.xpGuia}, misiones ${r.xpMis}, xp ${st.xp - xpA}/${r.xp})`);
      if (!h.includes(`data-cuenta="${r.xp + 20}"`) || !h.includes(`${r.xp} de la lección · 10 de la guía · 10 de misiones`) || !h.includes('Guía de la unidad completa: +10 XP') || !r.misiones || r.misiones.nuevas.join() !== 'guia') errs.push('tarjetas: el resultado debe sumar la guía y las misiones con su desglose y una línea de hito');
      if (!st.diasXp[hoy]) errs.push('tarjetas: el XP de la guía debe contar en el día');
      const xpB = st.xp; jugar(F2); if (sesT.lastRes.xpGuia !== 0 || sesT.lastRes.xpMis !== 0 || st.xp - xpB !== sesT.lastRes.xp || app.innerHTML.includes('de la guía')) errs.push('tarjetas: la guía no debe premiarse una segunda vez');
      // Sin misión de guía: solo «de la lección · de la guía».
      st.tarjetas = {}; st.leidas = {}; fijarMis(['reto', 'rapida', 'repaso']); jugar(F1); jugar(F2);
      if (sesT.lastRes.xpGuia !== 10 || sesT.lastRes.xpMis !== 0 || !app.innerHTML.includes(`${sesT.lastRes.xp} de la lección · 10 de la guía`) || app.innerHTML.includes('de misiones')) errs.push('tarjetas: sin misiones, el desglose debe ser «de la lección · de la guía»');
      // Una tarjeta vista en la guía normal también cuenta (y completa lo que falta).
      st.tarjetas = {}; st.leidas = {}; fijarMis(['reto', 'rapida', 'repaso']); jugar(F1);
      const resto = U.guia.filter(c => !(st.tarjetas[U.id] || []).includes(c.id));
      T.act('guia', {id: U.id}); for (let i = 0; i < U.guia.length - 1; i++) T.act('guianext'); T.act('guiafin');
      if (!U.guia.every(c => st.tarjetas[U.id].includes(c.id)) || !st.leidas[U.id] || !resto.length) errs.push('tarjetas: pasar las tarjetas en la guía debe marcarlas como vistas y premiar la guía');
      T.goHome();
      // Abandonar la lección tras completar las tarjetas: el XP ya está sumado y el día cuenta para la racha.
      { const enl = enlazadas(U), ult = U.guia[U.guia.length - 1].id, previo = U.guia.filter(c => c.id !== ult).map(c => c.id), L = lecs.find(l => l.unit === U && (l.ex.some(e => e.guia === ult) || (U.lessons[0].id === l.id && !enl.has(ult))));
        st.tarjetas = {[U.id]: previo}; st.leidas = {}; st.last = null; st.streak = 0; st.xp = 500; fijarMis(['reto', 'rapida', 'repaso']);
        T.startRun0(L); let g = 0; while (g++ < 80 && !st.leidas[U.id] && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; if (ex.t === 'tarjeta') { T.act('entendido'); continue; } give(ex, right(ex)); T.check(); T.next(); }
        if (!st.leidas[U.id] || st.xp !== 510 || T.getView() !== 'lesson') errs.push('tarjetas: completar la guía en plena lección debe sumar 10 XP sin salir de la lección');
        if (st.last !== hoy || st.streak !== 1) errs.push('tarjetas: el premio de la guía dentro de la lección debe contar el día en la racha al instante (sin finish ni salir)');
        T.act('quit'); if (st.last !== hoy || st.streak !== 1) errs.push('tarjetas: abandonar tras ganar el XP de la guía no debe alterar la racha'); T.goHome(); }
    }
  }
  // Saneado, copia y fusión de S.tarjetas.
  { const base = JSON.parse(JSON.stringify(st)), conv = o => T.leerCopia(JSON.stringify({app: 'rango', v: base.v, fecha: '2026-01-01', estado: {...base, ...o}}));
    const c = conv({tarjetas: JSON.parse('{"u1":["g1","g1","x","g2","G3",7,"g1234"],"__proto__":["g1"],"a b":["g1"],"u2":"g1","u3":[],"u4":["g3"]}')});
    if (!c || JSON.stringify(c.estado.tarjetas) !== '{"u1":["g1","g2"],"u4":["g3"]}') errs.push('tarjetas: el saneado debe dejar solo ids g<número> sin repetir y unidades válidas: ' + (c && JSON.stringify(c.estado.tarjetas)));
    if (conv({tarjetas: null}) !== null || conv({tarjetas: ['g1']}) !== null) errs.push('tarjetas: una copia con «tarjetas» que no es un objeto se acepta');
    delete base.tarjetas; const c2 = T.leerCopia(JSON.stringify({app: 'rango', v: base.v, fecha: '2026-01-01', estado: base}));
    if (!c2 || JSON.stringify(c2.estado.tarjetas) !== '{}') errs.push('tarjetas: una copia sin «tarjetas» debe completarse con {}');
    st.tarjetas = {uA: ['g1', 'g2']}; if (!JSON.parse(T.exportar()).estado.tarjetas || JSON.parse(T.exportar()).estado.tarjetas.uA.join() !== 'g1,g2') errs.push('tarjetas: la copia exportada no lleva las tarjetas vistas');
    const f = T.fusionar({...JSON.parse(JSON.stringify(st)), tarjetas: {u1: ['g1'], u2: ['g1']}, mod: 1}, {...JSON.parse(JSON.stringify(st)), tarjetas: {u1: ['g2', 'g1'], u3: ['g4']}, mod: 2});
    if (!f.tarjetas || [...f.tarjetas.u1].sort().join() !== 'g1,g2' || f.tarjetas.u2.join() !== 'g1' || f.tarjetas.u3.join() !== 'g4') errs.push('tarjetas: la fusión debe unir las tarjetas vistas de los dos dispositivos'); }
  st.tarjetas = tarjetas; st.leidas = leidas; st.xp = xp0; st.misiones = misiones0; st.day = day; st.dayXp = dayXp; st.last = last; st.streak = streak; st.done = done; st.diasXp = diasXp; T.goHome();
}

// Examen de la unidad: 8 ejercicios; sin fallos marca la unidad como dominada.
{
  const st = T.getState(), R = T.FLAT.find(l => l.kind === 'review');
  T.startRun(R);
  if (T.getRun().total !== 8) errs.push('el examen de la unidad no tiene 8 ejercicios');
  let k = 0; while (k++ < 20 && !app.innerHTML.includes('Lección completada')) { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
  if (!st.dominadas[R.unit.id] || !app.innerHTML.includes('unidad dominada')) errs.push('un examen sin fallos no marca la unidad como dominada');
  T.goHome(); st.track = R.unit.track || 'tecnico';
  if (!T.homeHTML().includes('Dominada')) errs.push('el inicio no muestra la unidad dominada');
}

// Prueba de nivel de una ruta avanzada: supera dos unidades, falla en la tercera y se para ahí.
{
  const st = T.getState(), antes = st.done; st.done = {}; st.pruebas = {}; st.skipBasics = true; st.track = 'tecnico';
  if (!T.homeHTML().includes('data-act="nivel"')) errs.push('la ruta técnica no ofrece la prueba de nivel');
  { const ht = T.homeHTML();
    if (!/class="btn line" data-act="nivel"/.test(ht) || !/class="btn ghost" data-act="nonivel"[^>]*>Ahora no</.test(ht) || /class="btn primary"[^>]*data-act="nivel"/.test(ht)) errs.push('el aviso de la prueba por unidades debe llevar «Hacer la prueba» secundario y «Ahora no»'); }
  T.startNivel('tecnico');
  const run = T.getRun();
  const nTec = 2 * new Set(T.FLAT.filter(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'tecnico').map(l => l.unit.id)).size;
  if (run.total !== nTec || run.lives !== 3 || app.innerHTML.includes('class="lives"')) errs.push(`la prueba de nivel no tiene ${nTec} preguntas (2 por unidad) sin vidas`);
  for (let k = 0; k < 4; k++) { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
  { const ex = T.getRun().queue[0]; give(ex, wrong(ex)); T.check(); T.next(); }
  const tec = units.filter(u => (u.track || 'tecnico') === 'tecnico');
  const hechas = tec.filter(u => u.lessons.every(l => st.done[l.id])).map(u => u.id);
  if (hechas.join() !== tec.slice(0, 2).map(u => u.id).join() || !app.innerHTML.includes('Prueba completada') || st.pruebas.tecnico?.unidades !== 2) errs.push('la prueba de nivel no marca justo las unidades superadas: ' + hechas.join());
  if (T.homeHTML().includes('data-act="nivel"')) errs.push('la prueba de nivel se vuelve a ofrecer tras hacerla');
  if (!tec.slice(0, 2).every(u => st.done[u.id + '-rev'])) errs.push('la prueba de nivel no completa el examen de las unidades superadas');
  if (!T.homeHTML().includes(`node current" style="--i:0;--off:0" data-act="open" data-id="${tec[2].lessons[0].id}"`) && !new RegExp(`node current[^>]*data-id="${tec[2].lessons[0].id}"`).test(T.homeHTML())) errs.push('tras la prueba de nivel, la lección actual no es la primera de la unidad siguiente');
  st.done = antes; T.goHome();
}

// Racha: un día sin practicar gasta un protector; cada 7 días seguidos se gana uno (máximo 2). Meta diaria y objetivo inicial.
{
  const st = T.getState(), copia = JSON.stringify(st), dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return dk(d); };
  Object.assign(st, {last: dia(-2), streak: 5, protector: 1});
  let r = T.sumarRacha(); if (!r.usado || st.streak !== 6 || st.protector !== 0) errs.push('el protector de racha no salva un día perdido');
  Object.assign(st, {last: dia(-2), streak: 5, protector: 0});
  T.sumarRacha(); if (st.streak !== 1) errs.push('sin protector, un día perdido no reinicia la racha');
  Object.assign(st, {last: dia(-1), streak: 6, protector: 2});
  r = T.sumarRacha(); if (st.streak !== 7 || st.protector !== 2 || r.ganado) errs.push('se gana un protector por encima del máximo');
  Object.assign(st, {last: dia(-1), streak: 13, protector: 0});
  r = T.sumarRacha(); if (!r.ganado || st.protector !== 1) errs.push('7 días seguidos no dan un protector');
  // Último día = mañana (otro huso): la racha no se pierde, no suma dos veces y no gasta protectores.
  { const {streakNow} = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
    Object.assign(st, {last: dia(1), streak: 5, protector: 1});
    if (streakNow() !== 5) errs.push('racha: con last = mañana, streakNow devuelve ' + streakNow());
    r = T.sumarRacha(); if (st.streak !== 5 || st.protector !== 1 || st.last !== dia(1) || r.usado || r.ganado) errs.push('racha: con last = mañana, sumarRacha suma, gasta protector o cambia last');
    Object.assign(st, {last: dia(2), streak: 5, protector: 1});
    if (streakNow() !== 0) errs.push('racha: last dos días por delante no se descarta'); }
  // Racha en peligro: racha ≥ 2, sin XP hoy y desde las 18:00 locales (reloj inyectado); línea dentro de «Hoy», no un botón.
  { const S2 = await import(pathToFileURL(path.join(root, 'src/state.js')).href), U2 = await import(pathToFileURL(path.join(root, 'src/util.js')).href);
    const hora = (h, m = 0) => () => { const d = new Date(); d.setHours(h, m, 0, 0); return d; };
    const salvo = {xp: st.xp, day: st.day, dayXp: st.dayXp, diasXp: st.diasXp, done: st.done, objetivo: st.objetivo, last: st.last, streak: st.streak, protector: st.protector};
    const hay = (h, extra = {}) => { Object.assign(st, {xp: Math.max(50, st.xp), day: dia(-1), dayXp: 0, diasXp: {}, last: dia(-1), streak: 4, protector: 0}, extra); U2.ponerReloj(hora(h)); return T.homeHTML().includes('class="racha-p'); };
    if (!hay(18)) errs.push('racha en peligro: no aparece a las 18:00 con racha 4 y sin XP');
    if (!T.homeHTML().includes('Tu racha de 4 días acaba hoy: una lección la mantiene<')) errs.push('racha en peligro: texto');
    if (T.homeHTML().includes('gastará un protector')) errs.push('racha en peligro: habla de protector sin que aplique');
    if (hay(17)) errs.push('racha en peligro: aparece antes de las 18:00');
    if (hay(23)) { if (!S2.rachaEnPeligro(hora(23)())) errs.push('racha en peligro: no sale a las 23:00'); } else errs.push('racha en peligro: no aparece a las 23:00');
    if (hay(19, {day: dia(0), dayXp: 10})) errs.push('racha en peligro: aparece con XP hoy (dayXp)');
    if (hay(19, {day: dia(-1), diasXp: {[dia(0)]: 20}})) errs.push('racha en peligro: aparece con XP hoy (diasXp)');
    if (hay(19, {streak: 1, last: dia(-1)})) errs.push('racha en peligro: aparece con racha 1');
    if (hay(19, {streak: 6, last: dia(-5)})) errs.push('racha en peligro: aparece con la racha ya perdida');
    if (!hay(19, {streak: 6, last: dia(-2), protector: 1}) || !T.homeHTML().includes('gastará un protector')) errs.push('racha en peligro: con protector no avisa de que se gastará');
    if (T.homeHTML().includes('<section class="hoy"') && /<button[^>]*racha-p/.test(T.homeHTML())) errs.push('racha en peligro: es un botón');
    U2.ponerReloj(); Object.assign(st, salvo); }
  // migrar con v corrupto: no lanza y deja la versión actual.
  for (const v of [1.5, -1, true, 'abc', NaN, null]) {
    try { const m = T.migrar({v, xp: 3}); if (m.v !== (await import(pathToFileURL(path.join(root, 'src/state.js')))).STATE_V || m.xp !== 3) errs.push('migrar: v corrupto ' + String(v) + ' no se normaliza'); }
    catch (e) { errs.push('migrar lanza con v = ' + String(v) + ': ' + e.message); } }
  st.meta = 80; if (!T.homeHTML().includes('/ 80 XP')) errs.push('la meta diaria elegida no se usa en el inicio');
  T.openStats(); if (!app.innerHTML.includes('data-act="meta"') || !app.innerHTML.includes('Protectores:')) errs.push('las estadísticas no permiten elegir la meta ni muestran los protectores'); T.goHome();
  const done = st.done, nv0 = st.novedades, dx0 = st.diasXp; st.done = {[T.FLAT.find(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'basico').id]: {acc: 1}}; st.objetivo = null; st.novedades = {}; st.diasXp = {}; const xpTop = st.xp; st.xp = 10;
  if (!T.homeHTML().includes('data-act="objetivo"')) errs.push('un usuario nuevo no elige objetivo tras su primera lección');
  st.done = {}; if (T.homeHTML().includes('data-act="objetivo"')) errs.push('sin ninguna lección hecha no debe salir la elección de objetivo');
  st.done = {[T.FLAT.find(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'basico').id]: {acc: 1}};
  { const xp0 = st.xp, tr0 = st.track; st.xp = Math.max(st.xp, 10); st.track = 'basico';
    const n = (T.homeHTML().match(/class="btn primary/g) || []).length;
    if (n > 1) errs.push('un usuario con XP y sin objetivo ve ' + n + ' botones principales en el inicio');
    st.xp = xp0; st.track = tr0; }
  st.done = done; st.novedades = nv0; st.diasXp = dx0; st.xp = xpTop;
  Object.assign(st, JSON.parse(copia));
}

// 9) Estadísticas: cada primer intento queda registrado; los fallados forman los «puntos débiles» y se pueden practicar.
{
  const st = T.getState(), reg = st.stats.ex, ids = Object.keys(reg);
  if (ids.length < nLecciones) errs.push('estadísticas: faltan registros de ejercicios');
  if (ids.some(id => !exIds.has(id))) errs.push('estadísticas: registran ejercicios sin id (casos reales)');
  T.openStats();
  if (!app.innerHTML.includes('Tu progreso') || !app.innerHTML.includes('Tus puntos débiles')) errs.push('la pantalla de estadísticas no se dibuja');
  const flojo = ids.find(id => !reg[id].u);
  if (!flojo) errs.push('estadísticas: no hay ningún punto débil tras fallar ejercicios');
  else {
    T.startWeak();
    const cola = T.getRun().queue.slice();
    if (!cola.length || cola.length > 10 || cola.some(ex => reg[ex.id].u)) errs.push('puntos débiles: la práctica no usa los ejercicios fallados');
    let k = 0;
    while (k++ < 40 && !app.innerHTML.includes('Repaso completado')) { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
    if (cola.some(ex => !reg[ex.id].u)) errs.push('puntos débiles: acertar no saca el ejercicio de la lista');
    if (st.done.weak) errs.push('la práctica de puntos débiles se guarda como lección');
  }
  if (!(st.stats.min > 0)) errs.push('estadísticas: no se suma tiempo de estudio');
  T.goHome();
}

// Copia de seguridad: se exporta, se lee y se recupera igual; un archivo ajeno se rechaza sin tocar nada.
{
  const st = T.getState(), copia = T.exportar(), c = T.leerCopia(copia);
  if (!c || c.resumen.xp !== st.xp || JSON.stringify(c.estado) !== JSON.stringify(st)) errs.push('la copia de seguridad no recupera el mismo progreso' + (process.env.DBG ? ' ' + Object.keys(st).filter(k => JSON.stringify(c && c.estado[k]) !== JSON.stringify(st[k])).map(k => k + ':' + JSON.stringify(c && c.estado[k]).slice(0, 150) + ' vs ' + JSON.stringify(st[k]).slice(0, 150)).join(' | ') : ''));
  if (T.leerCopia('{"xp":5}') || T.leerCopia('no es json') || T.leerCopia(JSON.stringify({app: 'rango', estado: {xp: 'mucho'}}))) errs.push('se acepta una copia no válida');
  if (T.leerCopia(JSON.stringify({app: 'rango', estado: {xp: 1, done: {}, srs: null}})) || T.leerCopia(JSON.stringify({app: 'rango', estado: {xp: 1, done: null}}))) errs.push('se acepta una copia con colecciones nulas');
  if (T.leerCopia(JSON.stringify({app: 'rango', estado: {v: 99, xp: 1, done: {}}})) !== 'nueva') errs.push('se acepta una copia de una versión más nueva');
  const vieja = T.leerCopia(JSON.stringify({app: 'rango', estado: {xp: 10, done: {}, srs: {'ba1#0': {step: 0, due: '2026-01-01'}}}}));
  if (!vieja || !vieja.estado.srs['ba1-1'] || vieja.estado.v !== st.v) errs.push('una copia antigua no se migra al recuperarla');
  T.openStats(); if (!app.innerHTML.includes('data-act="compartir"')) errs.push('las estadísticas no permiten compartir el progreso');
  T.openStats(); if (!app.innerHTML.includes('data-act="exportar"') || !app.innerHTML.includes('data-act="importar"')) errs.push('las estadísticas no ofrecen la copia de seguridad');
  T.goHome();
}

// Una copia con escalares manipulados se lee sin error, queda saneada (valores por defecto) y no inyecta marcado.
{
  const antes = JSON.parse(JSON.stringify(T.getState()));
  const mala = T.leerCopia(JSON.stringify({app: 'rango', fecha: '<img src=x>', estado: {xp: 5, done: {}, fecha: '<img src=x>', track: '"><b>x', meta: '40" onmouseover="x', streak: '<b>', protector: 99, last: '<img src=x>', day: 'x', dayXp: -3}}));
  const e = mala && mala.estado;
  if (!e || e.track !== 'basico' || e.meta !== 40 || e.streak !== 0 || e.protector !== 0 || e.last !== null || e.day !== null || e.dayXp !== 0 || mala.resumen.fecha !== '' || e.xp !== 5) errs.push('copia: los escalares manipulados no se sanean');
  const inmo = T.leerCopia(JSON.stringify({app: 'rango', estado: {xp: 5, done: {}, track: 'inmobiliaria'}}));
  if (!inmo || inmo.estado.track !== 'basico') errs.push('copia: una ruta retirada («inmobiliaria») no vuelve a Básico');
  const ok = T.leerCopia(JSON.stringify({app: 'rango', fecha: '2026-11-01', estado: {xp: 7, done: {}, track: 'cripto', meta: 80, streak: 3, protector: 1, last: '2026-11-01', day: '2026-11-01', dayXp: 20}}));
  if (!ok || ok.estado.track !== 'cripto' || ok.estado.meta !== 80 || ok.estado.streak !== 3 || ok.estado.protector !== 1 || ok.estado.last !== '2026-11-01' || ok.resumen.fecha !== '2026-11-01') errs.push('copia: se descartan escalares válidos');
  if (e) {
    T.importar(e);
    const h = T.homeHTML();
    if (/<img|onmouseover|"><b>x/.test(h)) errs.push('copia: el inicio inyecta marcado de una copia manipulada');
    T.importar(antes);
  }
}

// 8) Inicio con progreso: atajo «Continuar» y unidades completadas plegadas.
{
  const st = T.getState(); const antes = st.done; st.done = {}; st.skipBasics = true; T.setTrack('tecnico');
  for (const l of T.FLAT.filter(l => l.unit.id === 'velas')) st.done[l.id] = {acc: 1};
  const h = T.homeHTML();
  if (!h.includes('data-act="unfold"') || !h.includes('Completada')) errs.push('la unidad completada no se pliega');
  if (!/class="hoy-row cont"[\s\S]*data-id="r1"/.test(h)) errs.push('falta el atajo «Continuar» a la siguiente lección');
  // Inicio ordenado: una sola tarjeta «Hoy» y, como mucho, un aviso de los de empezar.
  if ((h.match(/class="hoy"/g) || []).length !== 1) errs.push('el inicio no reúne meta, continuar y repaso en una tarjeta «Hoy»');
  if ((h.match(/class="(objetivo|gate|test)"/g) || []).length > 1) errs.push('el inicio apila varios avisos');
  if (h.includes('data-id="v1"')) errs.push('las lecciones de la unidad completada siguen visibles');
  // Unidades lejanas sin progreso: plegadas con «Ver lecciones»; la actual y la siguiente, desplegadas; con progreso, no se pliegan.
  {
    const us = [...new Set(T.FLAT.filter(l => (l.unit.track || 'tecnico') === 'tecnico' && l.unit.lessons).map(l => l.unit))];
    const primera = u => T.FLAT.find(l => l.unit === u).id, hecha = us.indexOf(T.FLAT.find(l => l.id === 'v1').unit);
    const h2 = T.homeHTML(), i0 = hecha + 1;  // unidad actual
    if (!h2.includes('data-id="' + primera(us[i0]) + '"')) errs.push('plegado: la unidad actual debe estar desplegada');
    if (!h2.includes('data-id="' + primera(us[i0 + 1]) + '"')) errs.push('plegado: la unidad siguiente debe estar desplegada');
    if (h2.includes('data-id="' + primera(us[i0 + 2]) + '"')) errs.push('plegado: una unidad lejana sin progreso debe salir plegada');
    if (!new RegExp('data-act="unfold" data-id="' + us[i0 + 2].id + '"').test(h2)) errs.push('plegado: falta «Ver lecciones» en la unidad lejana');
    st.done[primera(us[i0 + 3])] = {acc: 1};
    if (!T.homeHTML().includes('data-id="' + T.FLAT.filter(l => l.unit === us[i0 + 3])[1].id + '"')) errs.push('plegado: una unidad con progreso no debe plegarse');
    delete st.done[primera(us[i0 + 3])];
    st.all = true; if (!T.homeHTML().includes('data-id="' + primera(us[i0 + 2]) + '"')) errs.push('plegado: con «Desbloquear todo» no debe plegarse');
    st.all = false;
    // Desplegar una unidad plegada y volver a plegarla (estado solo en la sesión)
    const idL = us[i0 + 2].id; T.act('unfold', {id: idL});
    const h3 = T.homeHTML();
    if (!new RegExp('data-act="unfold" data-id="' + idL + '" aria-expanded="true" aria-controls="camino-' + idL + '">Ocultar lecciones').test(h3) || !h3.includes('id="camino-' + idL + '"')) errs.push('plegado: la unidad desplegada no ofrece «Ocultar lecciones»');
    T.act('unfold', {id: idL});
    const h4 = T.homeHTML();
    if (h4.includes('data-id="' + primera(us[i0 + 2]) + '"') || !new RegExp('data-act="unfold" data-id="' + idL + '" aria-expanded="false">Ver lecciones').test(h4)) errs.push('plegado: «Ocultar lecciones» no vuelve a plegar la unidad');
  }
  st.done = antes;
}
// Reto del día: una pregunta de lo ya completado, la misma todo el día; acertarla da 20 XP y queda hecho hasta mañana.
{
  const st = T.getState(), antes = st.done, retoAntes = st.reto, xp0 = st.xp, cob0 = st.misiones.fecha === new Date().toLocaleDateString('sv') ? st.misiones.cobradas.length : 0;
  const bonoMis = n => n * 10 + (n >= 3 ? 20 : 0);
  st.done = {}; st.reto = null;
  if (T.retoHoy()) errs.push('reto del día sin lecciones completadas');
  for (const l of T.FLAT.filter(l => l.unit.id === 'velas' && l.kind === 'lesson')) st.done[l.id] = {acc: 1};
  const r = T.retoHoy();
  if (!r || !['choice', 'num'].includes(r.t) || !['v1', 'v2'].includes(r.id.split('-')[0]) || T.retoHoy() !== r) errs.push('el reto del día no sale de lo completado o cambia en el mismo día');
  if (!T.homeHTML().includes('data-act="reto"')) errs.push('el inicio no ofrece el reto del día');
  T.startReto(); give(r, right(r)); T.check(); T.next();
  if (!st.reto || !st.reto.ok || st.xp - xp0 !== 20 + bonoMis(st.misiones.cobradas.length) - bonoMis(cob0)) errs.push('el reto acertado no da 20 XP o no queda anotado: ' + JSON.stringify(st.reto));
  if (T.homeHTML().includes('data-act="reto"') || !T.homeHTML().includes('Mañana, otro')) errs.push('el reto hecho se sigue ofreciendo');
  if (st.done.reto) errs.push('el reto se guarda como lección completada');
  T.goHome(); st.done = antes; st.reto = retoAntes;
}

// 7) Simulador de aportaciones: valores de referencia calculados aparte.
const cerca = (x, y) => Math.abs(x - y) < 0.05;
const r1 = T.aportaciones({inicial: 0, mensual: 200, anos: 20, rent: 6, ter: 0});
const r2 = T.aportaciones({inicial: 0, mensual: 200, anos: 20, rent: 6, ter: 1.8});
const r3 = T.aportaciones({inicial: 5000, mensual: 0, anos: 10, rent: 7, ter: 0});
if (!cerca(r1.final, 90687.73) || r1.aportado !== 48000 || !cerca(r2.final, 74363.05) || !cerca(r2.sinComision, 90687.73) || !cerca(r3.final, 5000 * 1.07 ** 10) || r1.serie.length !== 21)
  errs.push(`simulador de aportaciones: ${r1.final} ${r2.final} ${r3.final}`);
T.setTrack('pasiva'); T.skipBasics();
// Mercado de la semana: archivo bien formado; hacerlo lo marca como hecho y no entra en el repaso.
{
  const mp = path.join(root, 'src/content/mercado.json');
  if (fs.existsSync(mp)) {
    const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
    if (!/^\d{4}-W\d{2}$/.test(m.semana) || !m.hasta || !m.fuente || !Array.isArray(m.ex) || m.ex.length < 3 || m.ex.length > 6) errs.push('mercado.json mal formado');
    for (const e of m.ex || []) {
      if (!e.q || !e.why || !e.caso || !['num', 'choice'].includes(e.t)) errs.push('mercado.json: pregunta incompleta: ' + e.q);
      if (e.t === 'num' && !(e.a >= 0 && e.a < 1000)) errs.push('mercado.json: respuesta fuera de rango: ' + e.q);
      if (e.t === 'choice' && !(e.opts && e.opts[e.a])) errs.push('mercado.json: opción correcta inexistente: ' + e.q);
      if (/NaN|undefined|None/.test(e.q + e.why)) errs.push('mercado.json: texto roto: ' + e.q);
    }
  }
  if (T.MERCADO) {
    const st = T.getState(), nSrs = Object.keys(st.srs).length; st.mercado = null; st.xp = st.xp || 10;
    T.act('home');
    if (!T.homeHTML().includes('data-act="mercado"')) errs.push('el inicio no ofrece el mercado de la semana');
    T.act('mercado');
    if (!app.innerHTML.includes(T.MERCADO.fuente) || !app.innerHTML.includes('no una recomendación')) errs.push('el mercado de la semana no muestra fuente y aviso de formación');
    let g = 0;
    while (g++ < 30 && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
    if (!st.mercado || st.mercado.semana !== T.MERCADO.semana || st.mercado.ok !== T.MERCADO.ex.length) errs.push('el mercado de la semana no queda hecho: ' + JSON.stringify(st.mercado));
    if (!app.innerHTML.includes('Mercado de la semana completado')) errs.push('el resultado del mercado de la semana no se dibuja');
    if (!app.innerHTML.includes(T.MERCADO.fuente + ' a ')) errs.push('la nota del mercado no indica la fuente y la fecha');
    if (Object.keys(st.srs).length !== nSrs) errs.push('el mercado de la semana entra en el repaso');
    T.act('home');
    if (T.homeHTML().includes('data-act="mercado"') || !T.homeHTML().includes('El sábado, otro')) errs.push('el mercado de la semana hecho se sigue ofreciendo');
  }
}
// Itinerarios: lecciones existentes y sin repetir; elegir uno lo muestra en «Hoy» y abre su siguiente lección aunque esté bloqueada en su ruta.
{
  const {t} = await import(pathToFileURL(path.join(root, 'src/textos.js')));
  for (const it of T.ITINERARIOS) {
    if (!t.itin[it.id] || !t.itinLogros[it.id] || t.itinLogros[it.id].length !== 3) errs.push(`itinerario ${it.id}: faltan sus textos`);
    const malos = it.pasos.filter(id => !T.FLAT.some(l => l.id === id && l.kind === 'lesson'));
    if (malos.length || new Set(it.pasos).size !== it.pasos.length) errs.push(`itinerario ${it.id}: lecciones inexistentes o repetidas ${malos}`);
  }
  const st = T.getState(), hechas = st.done; st.done = {}; st.itin = null;
  T.act('itinerarios');
  if (!app.innerHTML.includes('Itinerarios guiados') || /undefined|NaN/.test(app.innerHTML)) errs.push('la pantalla de itinerarios no se dibuja bien');
  { const o = st.objetivo, x = st.xp, d0 = st.done, nv = st.novedades, dx = st.diasXp; st.objetivo = null; st.xp = 0; st.novedades = {}; st.diasXp = {}; st.done = {[T.FLAT.find(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'basico').id]: {acc: 1}};
    if (!T.homeHTML().includes('O sigue un itinerario guiado')) errs.push('la pantalla de objetivo no ofrece los itinerarios'); st.objetivo = o; st.xp = x; st.done = d0; st.novedades = nv; st.diasXp = dx; }
  T.act('itinsel', {id: 'compra'});
  if (st.itin !== 'compra' || !T.homeHTML().includes('data-act="itinsig"')) errs.push('elegir un itinerario no lo muestra en el inicio');
  st.done.f1a = {acc: 1};
  if (T.itinActual().sig.id !== 'f2a' || T.itinActual().hechas !== 1) errs.push('el itinerario no avanza a la siguiente lección pendiente');
  st.guias = Object.assign({}, st.guias, {valoracion: 1});
  T.act('itinsig');
  if (T.getView() !== 'lesson' || T.getRun().L.id !== 'f2a') errs.push('«Seguir» no abre la siguiente lección del itinerario');
  // Itinerario terminado: «Hoy» ofrece el resumen y la pantalla propone el siguiente.
  for (const id of T.ITINERARIOS.find(x => x.id === 'compra').pasos) st.done[id] = {acc: 1};
  T.act('home');
  if (!T.homeHTML().includes('Itinerario completado') || T.itinActual().sig) errs.push('el itinerario terminado no se marca en el inicio');
  // Con el itinerario terminado, el reto y el repaso pendientes no pueden ser ambos ámbar: un solo botón principal.
  { const sr = st.srs, rt = st.reto; st.srs = {'f1a-1': {step: 0, due: dk(new Date())}}; st.reto = null;
    const hI = T.homeHTML(), nP = (hI.match(/class="btn primary/g) || []).length;
    if (!hI.includes('data-act="reto"') || !hI.includes('data-act="srs"') || nP !== 1) errs.push(`inicio con itinerario terminado, reto y repaso: ${nP} botones principales (debe ser 1)`);
    st.srs = sr; st.reto = rt; }
  T.act('itinerarios');
  if (!app.innerHTML.includes('Lo que ya sabes hacer') || !app.innerHTML.includes('Siguiente: Tu primera cartera') || /undefined/.test(app.innerHTML)) errs.push('el cierre del itinerario no se dibuja bien');
  T.act('home'); T.act('itindejar');
  if (st.itin !== null) errs.push('no se puede dejar un itinerario');
  st.done = hechas;
}
// Simulador con datos reales: archivo bien formado y cálculo comprobado a mano con dos años inventados.
{
  const hp = path.join(root, 'src/content/historico.json');
  if (fs.existsSync(hp)) {
    const h = JSON.parse(fs.readFileSync(hp, 'utf8'));
    if (!h.fuente || h.anos.length < 15 || h.acciones.length !== h.anos.length || h.bonos.length !== h.anos.length || h.anos.some((a, i) => i && a !== h.anos[i - 1] + 1)
      || h.acciones.concat(h.bonos).some(v => typeof v !== 'number' || v < -90 || v > 150)) errs.push('historico.json mal formado');
    if (h.eur && (h.eur.anos.length < 12 || h.eur.acciones.length !== h.eur.anos.length || h.eur.bonos.length !== h.eur.anos.length)) errs.push('historico.json: serie en euros mal formada');
  }
  const H2 = {anos: [1, 2], acciones: [100, -50], bonos: [0, 0]};
  const con = T.historia(50, true, H2), sin = T.historia(50, false, H2);
  // Con rebalanceo: 15.000 tras el año 1 (7.500 + 7.500) y 11.250 tras el 2. Sin él: 10.000 + 5.000 y luego 5.000 + 5.000.
  if (Math.abs(con.final - 11250) > 0.01 || Math.abs(sin.final - 10000) > 0.01 || Math.abs(con.peor - 25) > 0.01 || Math.abs(sin.caida - 100 / 3) > 0.01 || Math.abs(sin.pesoFinal - 50) > 0.01)
    errs.push(`simulador con datos reales: ${con.final} ${sin.final} ${con.peor} ${sin.caida}`);
}
if (!T.homeHTML().includes('data-act="calc"')) errs.push('la ruta Pasiva no ofrece el simulador de aportaciones');
T.openCalc();
if (!app.innerHTML.includes('¿Cuánto tendrías?') || !app.innerHTML.includes('calcsvg') || /NaN|undefined/.test(app.innerHTML)) errs.push('la vista del simulador de aportaciones no se dibuja bien');
// Caída simulada: sin rentabilidad, 10.000 € que caen un 30 % en el año 5 se quedan en 7.000 €; con 100 € al mes, (10.000 + 6.000) × 0,7 + 6.000 = 17.200 €.
{
  const c1 = T.aportaciones({inicial: 10000, mensual: 0, anos: 10, rent: 0, ter: 0, caida: 30, anoCaida: 5});
  const c2 = T.aportaciones({inicial: 10000, mensual: 100, anos: 10, rent: 0, ter: 0, caida: 30, anoCaida: 5});
  const c3 = T.aportaciones({inicial: 10000, mensual: 0, anos: 4, rent: 0, ter: 0, caida: 30, anoCaida: 5});
  if (Math.abs(c1.final - 7000) > 0.01 || Math.abs(c2.final - 17200) > 0.01 || Math.abs(c3.final - 10000) > 0.01) errs.push(`simulador: caída mal aplicada ${c1.final} ${c2.final} ${c3.final}`);
  T.getState().calc.crash = true; T.openCalc();
  if (!app.innerHTML.includes('Con una caída del') || /NaN|undefined/.test(app.innerHTML)) errs.push('el simulador no muestra el resultado de la caída');
  T.getState().calc.crash = false;
}
T.getState().calc.cmp = true; T.openCalc();
if (!app.innerHTML.includes('class="cv-b"') || !app.innerHTML.includes('menos que con')) errs.push('la comparación de carteras no se dibuja');
// Un estado manipulado (copia de seguridad o servidor) no puede colar marcado por los valores del simulador.
{
  const c = T.getState().calc;
  c.mensual = '"><b id="inyectado">x</b>'; c.cmp = 'sí'; T.openCalc();
  if (app.innerHTML.includes('id="inyectado"')) errs.push('el simulador pinta valores del estado sin limpiar');
  if (T.getState().calc.mensual !== 200 || T.getState().calc.cmp !== false) errs.push('el simulador no restablece los valores no válidos');
}
// 7b) Calculadora de tamaño de posición y curva de pago de opciones: valores de referencia calculados a mano.
{
  const H = await import(pathToFileURL(path.join(root, 'src/herramientas.js')).href);
  const casi = (a, b) => Math.abs(a - b) < 1e-6;
  const base = {capital: 20000, riesgo: 1, entrada: 25, stop: 23, atr: 2, mult: 2, usarAtr: false, objetivoR: 2, tope: 25};
  // 20.000 € al 1 % = 200 €; 2 € por acción = 100 acciones (12,5 % de la cuenta, bajo el tope del 25 %); objetivo 2R = 29 €, ganancia 400 €.
  const a = T.tamanoPosicion(base);
  if (!a.ok || a.acciones !== 100 || a.manda !== 'riesgo' || !casi(a.importe, 2500) || !casi(a.peso, 12.5) || !casi(a.objetivo, 29) || !casi(a.ganancia, 400) || !casi(a.riesgoReal, 200)) errs.push('tamanoPosicion (riesgo): ' + JSON.stringify(a));
  // Tope del 8 %: 1.600 € / 25 = 64 acciones; manda el peso y el riesgo real baja a 128 € (como en la unidad planejecucion).
  const b = T.tamanoPosicion({...base, tope: 8});
  if (b.acciones !== 64 || b.manda !== 'peso' || b.porRiesgo !== 100 || !casi(b.riesgoReal, 128) || !casi(b.pesoRiesgo, 12.5) || !casi(b.ganancia, 256)) errs.push('tamanoPosicion (peso): ' + JSON.stringify(b));
  // Redondeo hacia abajo: 100 € de riesgo / 1,70 € = 58,8 → 58 acciones.
  const c = T.tamanoPosicion({...base, capital: 10000, entrada: 30, stop: 28.3});
  if (c.acciones !== 58) errs.push('tamanoPosicion no redondea hacia abajo: ' + c.acciones);
  // Cociente exacto: 75 € / 3 € = 25 (sin perder una acción por decimales); con el ATR, stop = 50 − 2 × 1,5 = 47.
  const d = T.tamanoPosicion({...base, capital: 15000, riesgo: 0.5, entrada: 50, atr: 1.5, mult: 2, usarAtr: true});
  if (d.acciones !== 25 || !casi(d.stop, 47) || !casi(d.porAccion, 3) || !casi(d.importe, 1250)) errs.push('tamanoPosicion con ATR: ' + JSON.stringify(d));
  // Con 0,1 € de diferencia no caben acciones enteras de más: 200 € / 0,1 = 2.000 (sin 1.999 por coma flotante).
  if (T.tamanoPosicion({...base, capital: 100000, entrada: 10.1, stop: 10, tope: 100}).porRiesgo !== 10000) errs.push('tamanoPosicion pierde una acción por coma flotante');
  // Ni una acción: 1.000 € al 0,25 % = 2,50 € de riesgo con 4 € por acción.
  if (T.tamanoPosicion({...base, capital: 1000, riesgo: 0.25, entrada: 50, stop: 46}).acciones !== 0) errs.push('tamanoPosicion: debería salir 0 acciones');
  // Stop inválido: en la entrada, por encima, o a 0 o menos con el ATR.
  if (T.tamanoPosicion({...base, stop: 25}).ok || T.tamanoPosicion({...base, stop: 30}).motivo !== 'stop' || T.tamanoPosicion({...base, usarAtr: true, atr: 20, mult: 2}).motivo !== 'cero') errs.push('tamanoPosicion acepta un stop inválido');
  // Saneado del estado: números fuera de rango, texto y booleanos.
  const tl = H.tamanoLimpio({capital: 1e12, riesgo: -4, entrada: '5', stop: NaN, atr: 99, mult: 0, objetivoR: 50, tope: 3, usarAtr: 'sí'});
  if (tl.capital !== 200000 || tl.riesgo !== 0.25 || tl.entrada !== 50 || tl.stop !== 46 || tl.atr !== 25 || tl.mult !== 0.5 || tl.objetivoR !== 5 || tl.tope !== 5 || tl.usarAtr !== false) errs.push('tamanoLimpio no acota los valores: ' + JSON.stringify(tl));
  // Curva de pago, por contrato de 100 acciones (acción a 100 $).
  const P = est => T.pagoEstrategia(est, H.pagoPreset(est));
  const ref = {  // estrategia: [pérdida máx., ganancia máx., equilibrios, resultado con la acción a 100]
    callc: [400, Infinity, [104], -400], putc: [350, 9650, [96.5], -350], cubierta: [9800, 700, [98], 200], putv: [9300, 200, [93], 200],
    spread: [300, 700, [103], -300], collar: [1050, 950, [100.5], -50], condor: [300, 200, [88, 112], 200]
  };
  for (const [est, [per, gan, eq, hoy]] of Object.entries(ref)) {
    const r = P(est);
    if (!r.ok || !casi(r.perdidaMax, per) || r.gananciaMax !== gan && !casi(r.gananciaMax, gan) || r.equilibrios.length !== eq.length || eq.some((e, i) => !casi(r.equilibrios[i], e)) || !casi(r.alPrecio, hoy))
      errs.push(`pagoEstrategia(${est}): ${JSON.stringify({per: r.perdidaMax, gan: r.gananciaMax, eq: r.equilibrios, hoy: r.alPrecio})}`);
  }
  if (T.pagoEstrategia('callc', H.pagoPreset('callc')).f(130) !== 2600 || P('condor').f(60) !== -300 || P('condor').f(100) !== 200) errs.push('pagoEstrategia: resultado f(s) incorrecto');
  // Casos que no forman la estrategia.
  if (T.pagoEstrategia('spread', {...H.pagoPreset('spread'), k1: 110, k2: 100}).motivo !== 'orden' || T.pagoEstrategia('spread', {...H.pagoPreset('spread'), p1: 1, p2: 2}).motivo !== 'debito'
    || T.pagoEstrategia('condor', {...H.pagoPreset('condor'), k2: 80}).motivo !== 'orden' || T.pagoEstrategia('collar', {...H.pagoPreset('collar'), k1: 120}).motivo !== 'orden') errs.push('pagoEstrategia acepta cifras que no forman la estrategia');
  // Débito igual o mayor que la anchura: no se disfraza la ganancia máxima negativa.
  if (T.pagoEstrategia('spread', {...H.pagoPreset('spread'), p1: 12, p2: 2}).motivo !== 'debitoAncho' || T.pagoEstrategia('spread', {...H.pagoPreset('spread'), p1: 13, p2: 2}).motivo !== 'debitoAncho' || !T.pagoEstrategia('spread', {...H.pagoPreset('spread'), p1: 9.9, p2: 0}).ok) errs.push('pagoEstrategia: spread con débito ≥ anchura debe dar motivo debitoAncho');
  // Tramos planos en cero: una call comprada sin prima nunca pierde y no tiene equilibrio; con prima, uno.
  { const r0 = T.pagoEstrategia('callc', {...H.pagoPreset('callc'), p1: 0}); if (!r0.ok || r0.equilibrios.length !== 0 || r0.perdidaMax !== 0) errs.push('pagoEstrategia: callc con prima 0 no debe tener equilibrios: ' + JSON.stringify(r0.equilibrios));
    const r1 = T.pagoEstrategia('putc', {...H.pagoPreset('putc'), p1: 0}); if (!r1.ok || r1.equilibrios.length !== 0) errs.push('pagoEstrategia: putc con prima 0 no debe tener equilibrios: ' + JSON.stringify(r1.equilibrios)); }
  const pl = H.pagoLimpio({est: '<b>', precio: 1e9, k1: 'x', p1: -3});
  if (pl.est !== 'callc' || pl.precio !== 300 || pl.k1 !== 100 || pl.p1 !== 0) errs.push('pagoLimpio no sanea: ' + JSON.stringify(pl));
  if (H.pagoCambiar({precio: 120}, 'collar').precio !== 120 || H.pagoCambiar({precio: 120}, 'x').est !== 'callc') errs.push('pagoCambiar');
  // Calculadora de DCF: valores calculados con python3 sin redondeos intermedios.
  const aprox = (a, b) => Math.abs(a - b) < 1e-4;
  const B = {precio: 16, acciones: 50, deuda: 200, fcf: 50, anos: 5, ge: 10, r: 9, gp: 3};
  const d1 = H.dcfValor(B);
  if (!d1.ok || !aprox(d1.vpExp, 256.965483) || !aprox(d1.vpVT, 898.435522) || !aprox(d1.ev, 1155.401006) || !aprox(d1.valor, 19.108020) || !aprox(d1.ms, 16.2655) || !aprox(d1.pesoVT, 77.7596) || d1.suelo || d1.estrecho) errs.push('dcfValor caso 1: ' + JSON.stringify(d1));
  if (!aprox(d1.sensBaja, 23.864105) || !aprox(d1.sensAlta, 15.714286)) errs.push('dcfValor sensibilidad: ' + d1.sensBaja + ' / ' + d1.sensAlta);
  const i1 = H.dcfInverso(B);
  if (!i1.ok || !aprox(i1.ge, 6.555931) || !aprox(i1.pesoVT, 76.6323) || !aprox(i1.fcfEv, 5) || !aprox(i1.fcfCap, 6.25) || !aprox(i1.ev, 1000) || !aprox(i1.evMkt, 1000)) errs.push('dcfInverso caso 2: ' + JSON.stringify(i1));
  // Ida y vuelta: el crecimiento implícito devuelve el precio (valor = precio, margen 0).
  for (const b of [B, {...B, precio: 30, acciones: 20, deuda: -100, fcf: 20, anos: 4, r: 10, gp: 2}, {...B, precio: 10, acciones: 50, deuda: 0, anos: 9}]) {
    const i = H.dcfInverso(b), v = i.ok && H.dcfValor({...b, ge: i.ge});
    if (!i.ok || Math.abs(v.valor - b.precio) > 1e-3 || Math.abs(v.ms) > 0.01) errs.push('dcf ida y vuelta: ' + JSON.stringify([b, i, v]));
  }
  if (!aprox(H.dcfInverso({...B, precio: 10, acciones: 50, deuda: 0}).ge, -8.931049)) errs.push('dcfInverso con crecimiento implícito negativo');
  const d3 = H.dcfValor({precio: 25, acciones: 40, deuda: 100, fcf: 50, anos: 5, ge: 8, r: 8, gp: 3});   // ge = r: cada flujo vale 50
  if (!aprox(d3.vpExp, 250) || !aprox(d3.vpVT, 1030) || !aprox(d3.valor, 29.5) || !aprox(d3.ms, 15.254237)) errs.push('dcfValor ge = r: ' + JSON.stringify(d3));
  const d4 = H.dcfValor({precio: 30, acciones: 20, deuda: -100, fcf: 20, anos: 4, ge: 5, r: 10, gp: 2});   // caja neta, precio sobre el valor
  if (!aprox(d4.ev, 283.015825) || !aprox(d4.valor, 19.150791) || !aprox(d4.ms, -56.651493) || d4.suelo) errs.push('dcfValor caja neta: ' + JSON.stringify(d4));
  const d5 = H.dcfValor({precio: 4, acciones: 50, deuda: 400, fcf: 15, anos: 5, ge: 2, r: 10, gp: 2});   // deuda neta sobre el valor de empresa: suelo en 0
  if (!aprox(d5.ev, 191.25) || d5.valor !== 0 || d5.equity !== 0 || d5.ms !== null || !d5.suelo) errs.push('dcfValor suelo en 0: ' + JSON.stringify(d5));
  const d4s = H.dcfValor({...B, r: 5, gp: 5.0}), d4t = H.dcfValor({...B, r: 5, gp: 4});
  if (d4s.ok || d4s.motivo !== 'GP_GE_R' || !d4t.ok || d4t.sensBaja !== null || !d4t.estrecho) errs.push('dcf: crecimiento perpetuo igual o cerca de la tasa');
  for (const gp of [6, 7]) for (const f of [H.dcfValor, H.dcfInverso]) { const x = f({...B, r: 6, gp}); if (x.ok || x.motivo !== 'GP_GE_R') errs.push('dcf: gp ≥ r debe fallar'); }
  if (H.dcfValor({...B, fcf: 0}).motivo !== 'DATOS' || H.dcfInverso({...B, precio: 0}).motivo !== 'DATOS') errs.push('dcf: datos no positivos');
  if (H.dcfInverso({precio: 5, acciones: 20, deuda: -120, fcf: 50, anos: 5, r: 10, gp: 3}).motivo !== 'EV_MKT_NO_POS') errs.push('dcfInverso: valor de empresa de mercado no positivo');
  const alto = H.dcfInverso({precio: 200, acciones: 50, deuda: 0, fcf: 10, anos: 5, r: 10, gp: 3}), bajo = H.dcfInverso({precio: 1, acciones: 50, deuda: 0, fcf: 100, anos: 5, r: 10, gp: 3});
  if (alto.motivo !== 'FUERA_RANGO_ALTO' || bajo.motivo !== 'FUERA_RANGO_BAJO') errs.push('dcfInverso sin solución: ' + alto.motivo + ' / ' + bajo.motivo);
  const dl = H.dcfLimpio({modo: '<b>', precio: 1e9, acciones: 'x', deuda: -1e9, fcf: NaN, anos: 7.4, ge: 99, r: 0, gp: -2});
  if (dl.modo !== 'directo' || dl.precio !== 300 || dl.acciones !== 50 || dl.deuda !== -500 || dl.fcf !== 50 || dl.anos !== 7 || dl.ge !== 40 || dl.r !== 5 || dl.gp !== 0 || H.dcfLimpio({modo: 'inverso'}).modo !== 'inverso') errs.push('dcfLimpio no sanea: ' + JSON.stringify(dl));
  // Vistas: sin NaN, con su h1, su gráfico accesible y sin inyección por el estado.
  const stH = T.getState();
  T.openTamano();
  if (!app.innerHTML.includes('¿Cuántas acciones?') || !app.innerHTML.includes('role="img"') || !app.innerHTML.includes('Formación: comprueba siempre comisiones y liquidez') || /NaN|undefined/.test(app.innerHTML)) errs.push('la calculadora de tamaño no se dibuja bien');
  stH.tamano.stop = 60; T.openTamano();
  if (!app.innerHTML.includes('por debajo de la entrada') || /NaN|undefined/.test(app.innerHTML)) errs.push('la calculadora de tamaño no avisa de un stop inválido');
  stH.tamano.stop = 46; stH.tamano.tope = 5; T.openTamano();
  if (!app.innerHTML.includes('el límite de peso manda')) errs.push('la calculadora de tamaño no avisa del tope de peso');
  stH.tamano = {capital: '"><b id="inyectado">x</b>', usarAtr: 'sí'}; T.openTamano();
  if (app.innerHTML.includes('id="inyectado"') || T.getState().tamano.capital !== 20000) errs.push('la calculadora pinta valores del estado sin limpiar');
  for (const est of H.PAGO_EST) {
    stH.pago = H.pagoPreset(est); T.openPago();
    if (!app.innerHTML.includes('¿Cuánto ganas o pierdes al vencimiento?') || !app.innerHTML.includes('pg-curva') || !app.innerHTML.includes('no una recomendación') || /NaN|undefined|nominal/.test(app.innerHTML)) errs.push('la curva de pago no se dibuja bien: ' + est);
  }
  stH.pago = H.pagoPreset('spread'); stH.pago.k1 = 120; T.openPago();
  if (!app.innerHTML.includes('tiene que ser menor') || app.innerHTML.includes('pg-curva')) errs.push('la curva de pago no avisa de ejercicios desordenados');
  stH.pago = {est: '"><b id="inyectado">x</b>', p1: '"><i id="inyectado2">'}; T.openPago();
  if (app.innerHTML.includes('id="inyectado') || T.getState().pago.est !== 'callc') errs.push('la curva de pago pinta valores del estado sin limpiar');
  for (const modo of ['directo', 'inverso']) {
    stH.dcf = H.dcfLimpio({modo}); T.openDcf();
    if (!app.innerHTML.includes('¿Qué valor sale y qué descuenta el precio?') || !app.innerHTML.includes('role="img"') || !app.innerHTML.includes('no una recomendación') || /NaN|undefined|Infinity/.test(app.innerHTML)
      || app.innerHTML.includes('id="ctl-dcf-ge"') === (modo === 'inverso') || !app.innerHTML.includes('aria-pressed="true"')) errs.push('la calculadora de DCF no se dibuja bien: ' + modo);
  }
  stH.dcf = H.dcfLimpio({modo: 'directo'}); T.openDcf();
  if (!app.innerHTML.includes('19,11 €') || !app.innerHTML.includes('+16,3 %') || !app.innerHTML.includes('23,86 €') || !app.innerHTML.includes('15,71 €')) errs.push('la calculadora de DCF no muestra el caso de referencia');
  stH.dcf.r = 5; stH.dcf.gp = 5; T.openDcf();
  if (!app.innerHTML.includes('tiene que ser menor que la tasa') || app.innerHTML.includes('<svg class="svg calcsvg"')) errs.push('la calculadora de DCF no avisa de g ≥ r');
  stH.dcf = H.dcfLimpio({modo: 'directo', precio: 4, acciones: 50, deuda: 400, fcf: 15, anos: 5, ge: 2, r: 10, gp: 2}); T.openDcf();
  if (!app.innerHTML.includes('0,00 €') || !app.innerHTML.includes('Sin valor residual') || /NaN|Infinity/.test(app.innerHTML)) errs.push('la calculadora de DCF no avisa del suelo en 0');
  stH.dcf = {modo: '"><b id="inyectado">x</b>', precio: '"><i id="inyectado2">'}; T.openDcf();
  if (app.innerHTML.includes('id="inyectado') || T.getState().dcf.modo !== 'directo' || T.getState().dcf.precio !== 16) errs.push('la calculadora de DCF pinta valores del estado sin limpiar');
  stH.dcf = H.dcfLimpio({modo: 'inverso'}); T.openDcf(); T.act('dcfmodo', {modo: 'directo'});
  if (T.getState().dcf.modo !== 'directo') errs.push('dcfmodo no cambia de modo');
  stH.tamano = H.tamanoLimpio(null); stH.pago = H.pagoLimpio(null); stH.dcf = H.dcfLimpio(null);
  // Acceso desde el inicio: Técnico (en la tarjeta de la Operación de la semana, sin botón principal nuevo) y Opciones.
  T.goHome(); T.setTrack('tecnico');
  const hT = T.homeHTML();
  if (!hT.includes('data-act="tamano"') || hT.includes('class="btn primary" data-act="tamano"')) errs.push('Técnico no ofrece la calculadora de tamaño (o la ofrece como botón principal)');
  T.setTrack('fundamental');
  const hF = T.homeHTML();
  if (!hF.includes('data-act="dcf"') || hF.includes('class="btn primary" data-act="dcf"')) errs.push('Fundamental no ofrece la calculadora de DCF (o la ofrece como botón principal)');
  T.setTrack('derivados');
  const hD = T.homeHTML();
  if (!hD.includes('data-act="pago"') || hD.includes('class="btn primary" data-act="pago"')) errs.push('Opciones no ofrece la curva de pago');
  T.setTrack('pasiva');
}
// Herramientas: calculadoras rápidas (motor RAPIDAS). Valores de referencia calculados aparte con python3, sin redondeos intermedios.
{
  const H = await import(pathToFileURL(path.join(root, 'src/herramientas.js')).href), {t: TX} = await import(pathToFileURL(path.join(root, 'src/textos.js')).href);
  const ap = (a, b, tol = 1e-4) => Math.abs(a - b) < tol;
  const fila = (r, k) => r.filas.find(f => f.k === k).v;
  const C = (id, e) => H.rapidaCalc(id, {...H.rapidaDef(id), ...e});
  if (H.RAPIDAS_IDS.join() !== 'meta,aportar,anualizar,caida,real,prestamo,esperanza') errs.push('RAPIDAS: ids inesperados ' + H.RAPIDAS_IDS);
  // Préstamo: 150.000 € al 3 % a 25 años (sistema francés, tipo mensual = TIN ÷ 12).
  const pr = C('prestamo', {capital: 150000, tin: 3, anos: 25});
  if (!ap(fila(pr, 'cuota'), 711.316971) || !ap(fila(pr, 'intereses'), 63395.091236) || !ap(fila(pr, 'total'), 213395.091236)) errs.push('prestamo: ' + JSON.stringify(pr));
  const pr0 = C('prestamo', {capital: 12000, tin: 0, anos: 5});
  if (fila(pr0, 'cuota') !== 200 || fila(pr0, 'intereses') !== 0) errs.push('prestamo con TIN 0: ' + JSON.stringify(pr0));
  // Meta: 10.000 € + 300 €/mes al 5 % hasta 100.000 € = 180 meses justos (179,665 meses exactos).
  const me = C('meta', {inicial: 10000, mensual: 300, rent: 5, meta: 100000});
  if (fila(me, 'tiempo') !== 180 || !ap(fila(me, 'aportado'), 64000) || !ap(fila(me, 'rendimiento'), 36236.660178, 1e-3) || !ap(fila(me, 'duplicar'), 14.206699) || !ap(fila(me, 'regla72'), 14.4)) errs.push('meta: ' + JSON.stringify(me));
  // Ida y vuelta: la aportación que da «aportar» lleva a «meta» al mismo plazo (con y sin rentabilidad, con y sin capital).
  for (const [meta, anos, inicial, rent] of [[100000, 15, 5000, 5], [250000, 30, 0, 7], [50000, 10, 0, 0], [80000, 20, 20000, 0], [300000, 25, 1000, 12.5]]) {
    const a = C('aportar', {meta, anos, inicial, rent}), cuota = fila(a, 'cuota'), back = C('meta', {inicial, mensual: cuota, rent, meta});
    if (!(cuota > 0) || fila(back, 'tiempo') !== anos * 12 || !ap(fila(a, 'final'), meta, 1e-3)) errs.push('aportar y meta no son coherentes: ' + JSON.stringify([meta, anos, inicial, rent, cuota, fila(back, 'tiempo')]));
  }
  if (!ap(fila(C('aportar', {meta: 100000, anos: 15, inicial: 5000, rent: 5}), 'cuota'), 338.357392, 1e-5)) errs.push('aportar: valor de referencia');
  // Casos límite de meta y aportar.
  const m0 = C('meta', {inicial: 0, mensual: 500, rent: 0, meta: 100000});
  if (fila(m0, 'tiempo') !== 200 || fila(m0, 'duplicar') !== null || fila(m0, 'regla72') !== null) errs.push('meta con rentabilidad 0: ' + JSON.stringify(m0));
  const mYa = C('meta', {inicial: 100000, mensual: 0, rent: 5, meta: 100000});
  if (mYa.aviso !== 'ya' || fila(mYa, 'tiempo') !== 0) errs.push('meta ya alcanzada: ' + JSON.stringify(mYa));
  for (const e of [{inicial: 0, mensual: 0, rent: 0}, {inicial: 0, mensual: 0, rent: 5}, {inicial: 0, mensual: 50, rent: 0, meta: 1000000}]) {
    const x = C('meta', e);
    if (x.aviso !== 'nunca' || fila(x, 'tiempo') !== null) errs.push('meta sin aportación o a más de 100 años debe dar «nunca»: ' + JSON.stringify([e, x]));
  }
  const m1 = C('meta', {inicial: 10000, mensual: 0, rent: 5, meta: 20000}), n1 = Math.ceil(Math.log(2) / Math.log(1.05) * 12 - 1e-7);   // sin aportar: solo crece el capital
  if (fila(m1, 'tiempo') !== n1) errs.push('meta sin aportación: ' + fila(m1, 'tiempo') + ' ≠ ' + n1);
  const aCub = C('aportar', {meta: 10000, anos: 20, inicial: 50000, rent: 5});
  if (aCub.aviso !== 'cubierta' || fila(aCub, 'cuota') !== 0) errs.push('aportar con el capital ya cubierto: ' + JSON.stringify(aCub));
  // Anualizar, caída, real, esperanza.
  const an = C('anualizar', {inicial: 1000, final: 2000, anos: 10});
  if (!ap(fila(an, 'acumulada'), 100) || !ap(fila(an, 'anualizada'), 7.177346) || !ap(fila(an, 'dividir'), 10) || !ap(fila(an, 'error'), 2.822654)) errs.push('anualizar: ' + JSON.stringify(an));
  if (!ap(fila(C('anualizar', {inicial: 2000, final: 1000, anos: 10}), 'anualizada'), -6.696701)) errs.push('anualizar con pérdida');
  const ca = C('caida', {caida: 50, peso: 40});
  if (!ap(fila(ca, 'subeActivo'), 100) || !ap(fila(ca, 'perdidaCartera'), 20) || !ap(fila(ca, 'subeCartera'), 25)) errs.push('caida: ' + JSON.stringify(ca));
  const re = C('real', {importe: 10000, anos: 20, inflacion: 2, nominal: 4});
  if (!ap(fila(re, 'hoy'), 6729.713331, 1e-3) || !ap(fila(re, 'nominalFin'), 21911.231430, 1e-3) || !ap(fila(re, 'realFin'), 14745.630626, 1e-3) || !ap(fila(re, 'realAnual'), 1.960784) || !ap(fila(re, 'aprox'), 2)) errs.push('real: ' + JSON.stringify(re));
  const es = C('esperanza', {acierto: 40, ganancia: 2, seguidas: 8});
  if (!ap(fila(es, 'esperanza'), 0.2) || !ap(fila(es, 'minimo'), 33.333333) || !ap(fila(es, 'racha'), 1.679616)) errs.push('esperanza: ' + JSON.stringify(es));
  // Nunca NaN ni Infinity: se recorren los extremos de todos los controles (esquinas) de cada calculadora.
  for (const id of H.RAPIDAS_IDS) {
    const cs = H.RAPIDAS[id].ctrl;
    for (let m = 0; m < 2 ** cs.length; m++) {
      const e = Object.fromEntries(cs.map(([k, mi, ma], i) => [k, m >> i & 1 ? ma : mi])), r = H.rapidaCalc(id, e);
      if (!r.ok || r.filas.some(f => f.v !== null && !Number.isFinite(f.v) || f.v === null && !r.aviso && !['duplicar', 'regla72'].includes(f.k))) errs.push(`${id}: valor no finito en ${JSON.stringify(e)}: ${JSON.stringify(r)}`);
    }
  }
  // Saneado: números dentro de los límites y nada de marcado ni claves peligrosas.
  const lim = H.rapidaLimpia('prestamo', {capital: 1e12, tin: -5, anos: '"><b id="inyectado">x</b>', extra: 1});
  if (lim.capital !== 500000 || lim.tin !== 0 || lim.anos !== 25 || 'extra' in lim) errs.push('rapidaLimpia no sanea: ' + JSON.stringify(lim));
  if (H.rapidaLimpia('__proto__', {}) !== null || H.rapidaLimpia('constructor', {}) !== null) errs.push('rapidaLimpia acepta ids que no son calculadoras');
  const sl = H.rapidasLimpias(JSON.parse('{"__proto__":{"x":1},"meta":"x","caida":{"caida":999,"peso":"a"}}'));
  if (sl.meta.meta !== 100000 || sl.caida.caida !== 90 || sl.caida.peso !== 40 || Object.keys(sl).length !== 7 || H.rapidasLimpias([1]).meta.rent !== 5 || H.rapidasLimpias(null).prestamo.tin !== 3) errs.push('rapidasLimpias: ' + JSON.stringify(sl));
  // Estado: campo nuevo con valor por defecto, saneado al cargar (sin migración).
  const stR = T.getState();
  if (!stR.rapidas || Object.keys(stR.rapidas).length !== 7) errs.push('el estado no lleva S.rapidas');
  // Vistas: Herramientas y cada calculadora, con su h1, resumen aria-live y sin NaN.
  const vistaOk = (id, extra) => /NaN|undefined|Infinity/.test(app.innerHTML) || !app.innerHTML.includes('<h1 class="q">') || extra;
  const all0 = stR.all, sk0 = stR.skipBasics, done0 = stR.done;
  stR.all = false; stR.skipBasics = false; stR.done = {};
  T.openHerramientas();
  let h = app.innerHTML;
  if (!h.includes('<h1 class="q">Herramientas</h1>') || H.RAPIDAS_IDS.some(id => !h.includes(`data-act="rapida" data-id="${id}"`)) || /btn primary/.test(h) || /NaN|undefined/.test(h)) errs.push('Herramientas no se dibuja bien');
  if (/data-act="(tamano|dcf|pago|calc)"/.test(h) || !h.includes('se abren con las rutas avanzadas')) errs.push('Herramientas ofrece las calculadoras de las rutas con la ruta avanzada cerrada');
  stR.skipBasics = true; T.openHerramientas(); h = app.innerHTML;
  if (['tamano', 'dcf', 'pago', 'calc'].some(a => !h.includes(`data-act="${a}"`)) || h.includes('se abren con las rutas avanzadas')) errs.push('Herramientas no ofrece las calculadoras de las rutas con la ruta avanzada abierta');
  stR.all = all0; stR.skipBasics = sk0; stR.done = done0;
  for (const id of H.RAPIDAS_IDS) {
    T.openRapida(id); h = app.innerHTML;
    if (vistaOk(id, !h.includes(`<h1 class="q">${TX.rapidas[id].titulo}</h1>`) || !h.includes('id="rapRes" aria-live="polite"') || !h.includes('aria-valuetext=') || !h.includes('id="rapOut"') || h.includes('id="inyectado"'))) errs.push('la calculadora rápida no se dibuja bien: ' + id);
  }
  // Textos: cada calculadora lleva todo lo que usa el motor (etiquetas de cada control y de cada fila).
  for (const id of H.RAPIDAS_IDS) {
    const x = TX.rapidas[id], r = H.rapidaCalc(id, null);
    if (!x.titulo || !x.desc || !x.nota || !x.resumen || H.RAPIDAS[id].ctrl.some(([k]) => !x.ctrl[k]) || r.filas.some(f => !x.filas[f.k])) errs.push('t.rapidas.' + id + ' incompleto');
  }
  stR.rapidas.prestamo = {capital: '"><b id="inyectado">x</b>', tin: 99, anos: 'x'}; T.openRapida('prestamo');
  if (app.innerHTML.includes('id="inyectado"') || T.getState().rapidas.prestamo.tin !== 12 || T.getState().rapidas.prestamo.anos !== 25) errs.push('la calculadora rápida pinta valores del estado sin limpiar');
  // Valores de referencia en pantalla.
  stR.rapidas.prestamo = H.rapidaLimpia('prestamo', {capital: 150000, tin: 3, anos: 25}); T.openRapida('prestamo');
  if (!app.innerHTML.includes('711,32 €') || !app.innerHTML.includes('63.395 €') || !app.innerHTML.includes('no es la TAE')) errs.push('el préstamo no muestra el caso de referencia');
  T.openRapida('esperanza');
  if (!app.innerHTML.includes('+0,20 R') || !app.innerHTML.includes('33,3 %') || !app.innerHTML.includes('1,7 %')) errs.push('la esperanza no muestra el caso de referencia');
  T.openRapida('meta');
  if (!app.innerHTML.includes('15 años') || !app.innerHTML.includes('64.000 €')) errs.push('la meta no muestra el caso de referencia');
  stR.rapidas = H.rapidasLimpias(null);
  // «Volver»: a Herramientas si se abrió desde allí; al inicio si se abrió desde el inicio.
  T.goHome(); T.act('herramientas'); T.act('rapida', {id: 'meta'});
  if (T.getView() !== 'rapida' || !app.innerHTML.includes('data-act="herrvolver"')) errs.push('una calculadora abierta desde Herramientas no vuelve a Herramientas');
  T.act('herrvolver');
  if (T.getView() !== 'herramientas') errs.push('«Volver» de una calculadora no regresa a Herramientas');
  T.act('home');
  if (T.getView() !== 'home') errs.push('«Volver» de Herramientas no regresa al inicio');
  T.act('rapida', {id: 'zzz'});
  if (T.getView() !== 'home') errs.push('rapida acepta un id que no existe');
  T.openRapida('meta'); T.act('herrvolver');
  if (T.getView() !== 'home') errs.push('una calculadora sin origen en Herramientas debe volver al inicio');
  // Enlace en el pie del inicio.
  if (!T.homeHTML().includes('<button class="link" data-act="herramientas">Herramientas</button>')) errs.push('el pie del inicio no enlaza a Herramientas');
  // Menú de la cabecera: botón con aria-expanded y panel con las acciones del pie (el panel solo existe abierto).
  { const hm = T.homeHTML(), mn = T.menuHTML();
    if (!/<button[^>]*id="menu-b"[^>]*aria-expanded="false"[^>]*aria-label="Menú"/.test(hm)) errs.push('el inicio no tiene el botón de menú accesible (sin aria-controls hasta abrir el panel)');
    for (const a of ['herramientas', 'itinerarios', 'glosario', 'stats', 'legal', 'privacidad']) if (!mn.includes('data-act="' + a + '"')) errs.push('el menú no ofrece ' + a);
    if (hm.includes('id="menu-p"')) errs.push('el panel del menú no debe estar en el DOM cerrado'); }
  T.goHome();
}

T.goHome(); T.setTrack('tecnico');

// 5) Test de nivel: todo bien abre las rutas y marca Básico; solo una unidad bien marca solo esa unidad.
const st = T.getState();
const hacerTest = acierta => {
  st.done = {}; st.skipBasics = false; delete st.placement;
  const srsAntes = JSON.stringify(st.srs), statsAntes = JSON.stringify(st.stats.ex);
  T.startTest();
  if (T.lessonHTML().includes('class="lives"')) errs.push('el test de nivel muestra vidas');
  let k = 0;
  while (k++ < 40 && !app.innerHTML.includes('Test completado')) { const ex = T.getRun().queue[0]; give(ex, acierta(ex) ? right(ex) : wrong(ex)); T.check(); T.next(); }
  if (!app.innerHTML.includes('Test completado')) errs.push('el test de nivel no termina');
  if (JSON.stringify(st.srs) !== srsAntes) errs.push('el test de nivel modifica el repaso espaciado');
  if (JSON.stringify(st.stats.ex) !== statsAntes) errs.push('el test de nivel modifica las estadísticas');
};
hacerTest(() => true);
const obligatorias = T.FLAT.filter(l => l.unit.track === 'basico' && l.unit.gate !== false);
if (!st.skipBasics || !obligatorias.every(l => st.done[l.id])) errs.push('test perfecto: no abre las rutas o no marca Básico');
if (T.FLAT.some(l => l.unit.gate === false && st.done[l.id])) errs.push('el test marca unidades complementarias');
hacerTest(ex => ['ba1', 'ba2'].includes(lecDe(ex.id)));
const marcadas = Object.keys(st.done);
if (st.skipBasics || !marcadas.length || marcadas.some(id => !T.FLAT.find(l => l.id === id && l.unit.id === 'acciones'))) errs.push('test parcial: marca de más o abre las rutas: ' + marcadas.join(','));
if (st.placement?.score !== 2) errs.push('test parcial: puntuación mal guardada');

// 5) Todos los casos reales con respuesta correcta
if (casos) for (const L of T.FLAT.filter(l => l.casos && l.casos.length)) for (const ex of L.casos) {
  T.startRun(Object.assign({}, L, {ex: [], casos: [ex]}));
  give(ex, right(ex)); T.check();
  if (!T.getRun().ok) errs.push('caso real rechazado: ' + ex.q);
  if (/undefined|NaN|\[object/.test(T.lessonHTML())) errs.push('HTML roto en caso ' + ex.caso);
  if (!T.lessonHTML().includes(casos.fuente) || !T.lessonHTML().includes(casos.fecha) || !T.lessonHTML().includes('no una recomendación')) errs.push('el caso real no muestra fuente, fecha y aviso de formación: ' + ex.caso);
}

// Contenido con fecha de revisión («revisar»: "AAAA-MM» en la unidad o en el ejercicio): normas fiscales, garantías,
// datos de informes. Al llegar la fecha se avisa (no falla) para revisarlo y mover la fecha.
const mes = new Date().toISOString().slice(0, 7), caducados = [];
for (const u of units) {
  if (u.revisar !== undefined && !/^\d{4}-\d{2}$/.test(u.revisar)) errs.push(u.id + ': revisar debe ser AAAA-MM');
  if (u.revisar && u.revisar <= mes) caducados.push(`unidad ${u.id} (${u.revisar})`);
  for (const l of u.lessons || []) for (const ex of l.ex) {
    if (ex.revisar !== undefined && !/^\d{4}-\d{2}$/.test(ex.revisar)) errs.push(ex.id + ': revisar debe ser AAAA-MM');
    if (ex.revisar && ex.revisar <= mes) caducados.push(`${ex.id} (${ex.revisar})`);
  }
}
if (caducados.length) console.warn('AVISO: contenido pendiente de revisar (normas o datos que pueden haber cambiado):\n- ' + caducados.join('\n- '));

// «Danos tu opinión»: sin formulario ni correo no hay botón; con cualquiera de los dos, sí, y el formulario manda.
{
  const {opinionEnlace} = await import(pathToFileURL(path.join(root, 'src/util.js')).href);
  if (opinionEnlace('', '', 'x') !== '') errs.push('opinión: sin destino debería ser vacío');
  if (opinionEnlace('https://example.com/f', 'a@b.es', 'x') !== 'https://example.com/f') errs.push('opinión: el formulario debe mandar sobre el correo');
  if (opinionEnlace('', 'a@b.es', 'Opinión sobre Rango') !== 'mailto:a@b.es?subject=Opini%C3%B3n%20sobre%20Rango') errs.push('opinión: mailto mal formado');
  const {t: TX} = await import(pathToFileURL(path.join(root, 'src/textos.js')).href);
  if (!TX.opinion || !TX.opinionAsunto) errs.push('opinión: faltan textos');
  const {CONTACTO: CT, OPINION: OP} = await import(pathToFileURL(path.join(root, 'src/config.js')).href);
  const hayBoton = T.homeHTML().includes('data-act="opinion"') || T.menuHTML().includes('data-act="opinion"');
  if (!CT && !OP && hayBoton) errs.push('opinión: sin OPINION ni CONTACTO no debe haber botón');
  if ((CT || OP) && !hayBoton) errs.push('opinión: con OPINION o CONTACTO debe haber botón');
}

// Política de privacidad: enlazada en el pie; «Volver» regresa al inicio o a Tu progreso, según desde dónde se abrió.
{
  if (!T.homeHTML().includes('data-act="privacidad"')) errs.push('falta el enlace a la política de privacidad en el inicio');
  T.goHome(); T.act('privacidad');
  if (T.getView() !== 'privacidad' || !app.innerHTML.includes('Política de privacidad') || !app.innerHTML.includes('aepd.es')) errs.push('la política de privacidad no se muestra');
  T.act('privvolver'); if (T.getView() !== 'home') errs.push('privacidad: «Volver» no regresa al inicio');
  T.openStats(); T.act('privacidad'); T.act('privvolver'); if (T.getView() !== 'stats') errs.push('privacidad: «Volver» no regresa a Tu progreso');
  T.goHome();
  // Dos capas: lo esencial arriba y el detalle por tratamiento debajo; la cuenta dice que incluye los simuladores.
  T.goHome(); T.act('privacidad');
  for (const x of ['Lo esencial', 'Información completa', 'Responsable', 'art. 6.1.b', 'simuladores', 'Operación de la semana', 'recuentos diarios', 'Global Privacy Control', 'art. 6.1.f', '12 meses', 'mayores de 14', 'Marco de Privacidad de Datos'])
    if (!app.innerHTML.includes(x)) errs.push('la política de privacidad no menciona: ' + x);
  T.act('privvolver'); T.goHome();
  // Datos del titular (config.js): si faltan, la política lo dice y el test avisa sin fallar.
  const {titularFalta, LEGAL_V, privacidadHTML} = await import(pathToFileURL(path.join(root, 'src/views/legal.js')));
  // Política de privacidad: la sección «Lista de espera» y los destinatarios dependen del modo (formulario o correo).
  {
    const form = privacidadHTML(true), corr = privacidadHTML(false);
    if (!/casilla que debes marcar/.test(form) || !/lo gestiona un proveedor externo/.test(form)) errs.push('privacidad (formulario): falta el texto del formulario y su casilla');
    if (/programa de correo/.test(form)) errs.push('privacidad (formulario): no debería hablar del modo correo');
    if (!/programa de correo/.test(corr) || !/Google \(Gmail\)/.test(corr) || !/pedir la baja escribiendo/.test(corr)) errs.push('privacidad (correo): falta el texto del modo correo');
    if (/casilla|proveedor externo|proveedor del formulario/.test(corr)) errs.push('privacidad (correo): habla de casilla o de proveedor de formulario');
  }
  const falta = titularFalta();
  {
    const {TITULAR, CONTACTO} = await import(pathToFileURL(path.join(root, 'src/config.js')));
    const pol = T.privacidadHTML(), av = T.legalHTML(false), correo = TITULAR.correo || CONTACTO;
    if (!TITULAR.nombre && !pol.includes('(pendiente de completar)')) errs.push('la política no marca el nombre del titular que falta');
    if (TITULAR.nombre && (!pol.includes(TITULAR.nombre) || !av.includes(TITULAR.nombre))) errs.push('el nombre del titular no sale en el aviso legal y la política');
    if (correo) for (const [k, h] of [['política', pol], ['aviso legal', av]]) {
      if ((!TITULAR.nif || !TITULAR.domicilio) && !h.includes('se facilita a quien lo solicite en ' + correo)) errs.push(k + ': sin NIF o domicilio no ofrece facilitarlos por correo');
      if (!TITULAR.nif && !TITULAR.domicilio && (h.match(/\(pendiente de completar\)/g) || []).length !== (TITULAR.nombre ? 0 : 1)) errs.push(k + ': NIF y domicilio vacíos no deben salir como «(pendiente de completar)»');
    }
    // El nombre solo sale en el aviso legal y la política (no en bienvenida, manifiesto ni metadatos).
    if (TITULAR.nombre) for (const f of ['bienvenida.html', 'index.html', 'manifest.webmanifest', 'src/bienvenida.js', 'README.md'])
      if (fs.existsSync(path.join(root, f)) && fs.readFileSync(path.join(root, f), 'utf8').includes(TITULAR.nombre)) errs.push('el nombre del titular aparece en ' + f);
  }
  if (LEGAL_V < 2) errs.push('LEGAL_V debe ser 2 o más: el aviso legal ahora incluye al titular');
  if (!T.legalHTML(false).includes('Titular')) errs.push('el aviso legal no incluye al titular');
  // «./?legal»: bienvenida enlaza a él y app.js abre la vista de lectura (sin botón de aceptar), no la de aceptación.
  if (!fs.readFileSync(path.join(root, 'bienvenida.html'), 'utf8').includes('<a href="./?legal">Aviso legal</a>')) errs.push('el pie de bienvenida.html no enlaza a ./?legal');
  if (!/\[\?&\]legal\\b[\s\S]{0,120}ses\.view='legal'/.test(fs.readFileSync(path.join(root, 'src/app.js'), 'utf8'))) errs.push('app.js no abre el aviso legal con ?legal');
  if (T.legalHTML(false).includes('data-act="legalok"') || !T.legalHTML(false).includes('data-act="home"')) errs.push('el aviso legal en lectura no debe pedir aceptar y debe tener «Volver»');
  if (falta.length) console.warn('AVISO: faltan datos del titular en src/config.js (TITULAR): ' + falta.join(', ') + '. Rellénalos antes de publicar.');
}

// Buscador del glosario: ordena por rango (empieza por, contiene, definición) y no busca en la definición con menos de 3 caracteres.
{
  const {listaGlosario, rangoGlosario} = await import(pathToFileURL(path.join(root, 'src/views/glosario.js')).href);
  const {GLOSARIO: GL} = await import(pathToFileURL(path.join(root, 'src/content.js')).href);
  const sin = x => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const dts = h => [...h.matchAll(/<dt>(.*?)<\/dt>/g)].map(m => m[1]);
  const escH = x => x.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const porTermino = nombre => GL.find(g => escH(g.termino) === nombre);
  if (dts(listaGlosario('')).length !== GL.length) errs.push('glosario: sin filtro deben salir todos los términos');
  for (const q of ['p', 'a', 'r', 'e']) {
    const r = dts(listaGlosario(q)).map(porTermino);
    if (!r.length || r.some(g => !g)) { errs.push('glosario: «' + q + '» no devuelve términos reconocibles'); continue; }
    const rangos = r.map(g => rangoGlosario(g, q));
    if (rangos.some(x => x === null || x === 4)) errs.push('glosario: «' + q + '» no debe buscar en la definición con un solo carácter');
    if (rangos.some((x, i) => i && x < rangos[i - 1])) errs.push('glosario: «' + q + '» no está ordenado por rango');
    if (rangos[0] !== 0) errs.push('glosario: «' + q + '» debe empezar por términos que empiezan por esa letra (sale «' + r[0].termino + '»)');
    const r0 = r.filter((g, i) => rangos[i] === 0).map(g => g.termino);
    if (r0.join('|') !== [...r0].sort((a, b) => a.localeCompare(b, 'es', {sensitivity: 'base'})).join('|')) errs.push('glosario: «' + q + '» no conserva el orden alfabético dentro del mismo rango');
  }
  if (dts(listaGlosario('a')).length >= GL.length) errs.push('glosario: «a» sigue devolviendo todo el glosario');
  if (!listaGlosario('zzzqq').includes('class="note"')) errs.push('glosario: sin coincidencias debe avisarlo');
  if (rangoGlosario({termino: 'Riesgo de mercado', alias: ['volatilidad'], d: 'Cuánto sube y baja un precio'}, 'm') !== 0) errs.push('glosario: una palabra del término que empieza por el texto es rango 0');
  if (rangoGlosario({termino: 'Riesgo', alias: ['Volatilidad histórica'], d: 'x'}, 'hist') !== 1) errs.push('glosario: una palabra de un alias que empieza por el texto es rango 1');
  if (rangoGlosario({termino: 'Riesgo', alias: [], d: 'x'}, 'sgo') !== 2 || rangoGlosario({termino: 'A', alias: ['Riesgo'], d: 'x'}, 'sgo') !== 3 || rangoGlosario({termino: 'A', d: 'el riesgo sube'}, 'sgo') !== 4) errs.push('glosario: rangos 2, 3 y 4');
  if (rangoGlosario({termino: 'A', d: 'el riesgo sube'}, 'r') !== null) errs.push('glosario: la definición no cuenta con un solo carácter');
}

// «Pregúntaselo a una IA»: el texto copiado (antes y después de responder, y de una tarjeta de guía) es texto plano y no revela la respuesta antes.
{
  const IA = await import(pathToFileURL(path.join(root, 'src/ia.js')).href);
  const todas = units.flatMap(u => (u.lessons || []).flatMap(l => l.ex));
  const ch = todas.find(e => e.t === 'choice'), nu = todas.find(e => e.t === 'num'), tb = todas.find(e => e.table), gr = todas.find(e => e.t === 'tap'), pl = todas.find(e => e.t === 'plan');
  const ws = x => x.replace(/\s+/g, ' ').trim();
  const plano = (x, w) => { if (/<\/?[a-z][^>]*>|&(amp|lt|gt|quot);|data-act/i.test(x)) errs.push('ia: el texto de ' + w + ' lleva marcado HTML'); };
  { const a = IA.textoIA('antes', {ex: ch, respuesta: ch.opts[ch.a]}), d = IA.textoIA('despues', {ex: ch, respuesta: ch.opts[ch.a]});
    plano(a, 'choice antes'); plano(d, 'choice después');
    if (!a.startsWith('Estoy aprendiendo a invertir con una app de formación.') || !a.includes('solo pistas paso a paso') || !a.includes(ws(ch.q)) || !a.endsWith('Mi duda: ')) errs.push('ia: el texto previo no sigue la plantilla');
    for (let i = 0; i < ch.opts.length; i++) if (!a.includes((i + 1) + ') ' + ws(ch.opts[i]))) errs.push('ia: el texto previo no lista la opción ' + (i + 1));
    // Con el orden de pantalla (run.perm) las opciones se copian en ese orden, numeradas 1, 2, 3… y la correcta lleva su número de pantalla.
    { const perm = ch.opts.map((_, i) => i).reverse(), ap = IA.textoIA('antes', {ex: ch, respuesta: '', orden: perm}), dp = IA.textoIA('despues', {ex: ch, respuesta: '', orden: perm});
      perm.forEach((i, k) => { if (!ap.includes((k + 1) + ') ' + ws(ch.opts[i]))) errs.push('ia: las opciones no siguen el orden de pantalla'); });
      if (!dp.includes('Respuesta correcta: ' + (perm.indexOf(ch.a) + 1) + ') ' + ws(ch.opts[ch.a]))) errs.push('ia: la respuesta correcta debe llevar su número de pantalla'); }
    if (/Respuesta correcta|Explicación de la app/.test(a) || a.includes(ws(ch.why))) errs.push('ia: el texto previo revela la respuesta o la explicación');
    if (!d.includes('Respuesta correcta: ' + (ch.a + 1) + ') ') || !d.includes('Explicación de la app: ' + ws(ch.why)) || !d.includes('Explícamelo paso a paso, con un ejemplo sencillo') || !d.includes('No me des recomendaciones de inversión') || !d.endsWith('Mi duda: ')) errs.push('ia: el texto posterior no sigue la plantilla'); }
  { const a = IA.textoIA('antes', {ex: nu, respuesta: ''}), d = IA.textoIA('despues', {ex: nu, respuesta: '12,50 €'});
    plano(a, 'num antes'); plano(d, 'num después');
    if (!a.includes('Hay que escribir un número') || (nu.unit && !a.includes('en ' + nu.unit)) || /Respuesta correcta/.test(a)) errs.push('ia: un ejercicio numérico debe indicar la unidad sin revelar la respuesta: ' + a);
    if (!d.includes('Respuesta correcta: 12,50 €')) errs.push('ia: el texto posterior de un num debe llevar la respuesta'); }
  if (tb) { const a = IA.textoIA('antes', {ex: tb, respuesta: ''}); if (!a.includes(ws(tb.table.cols[0])) || !a.includes(' | ') || /<table|<td/.test(a)) errs.push('ia: la tabla debe copiarse como texto'); }
  if (gr) { const a = IA.textoIA('antes', {ex: gr, respuesta: ''}); if (!a.includes('gráfico de velas que no se puede copiar') || !a.includes(ws(gr.q))) errs.push('ia: un ejercicio con gráfico debe avisar de que no se copia y llevar el enunciado'); }
  if (pl) { const a = IA.textoIA('antes', {ex: pl, respuesta: ''}); if (!a.includes(ws(pl.place[0].label)) || !a.includes('gráfico de velas')) errs.push('ia: plan debe listar las líneas a colocar'); }
  { const u = units.find(x => x.guia), c = u.guia[0], x = IA.textoIA('tarjeta', {tarjeta: c});
    plano(x, 'tarjeta'); if (!x.includes(ws(c.titulo)) || !x.includes(ws(c.texto)) || (c.ejemplo && !x.includes(ws(c.ejemplo))) || !x.includes('Explícamelo con otras palabras y un ejemplo cotidiano') || !x.endsWith('Mi duda: ')) errs.push('ia: el texto de una tarjeta no sigue la plantilla'); }
  // Orden y emparejar: la lista copiada nunca coincide en ninguna posición con la respuesta (con y sin orden de pantalla, y con uno que tenga elementos en su sitio).
  for (const ex of todas.filter(e => e.t === 'order' || e.t === 'match')) {
    const n = (ex.items || ex.pairs).length, correcto = ex.t === 'order' ? ex.items : ex.pairs.map(x => x[1]);
    const ident = Array.from({length: n}, (_, i) => i), parcial = ident.map(i => i === 0 ? 0 : i === 1 ? n - 1 : i === n - 1 ? 1 : i);
    for (const orden of [undefined, ident, parcial, ident.slice().reverse(), ident.map(i => (i + 2) % n)]) {
      const a = IA.textoIA('antes', {ex, respuesta: '', orden}), cab = ex.t === 'order' ? 'Hay que ordenar estos pasos' : 'Descripciones (sin ordenar):';
      const bloque = a.slice(a.indexOf(cab) + cab.length).split('\n').filter(l => l.startsWith('- ')).slice(0, n).map(l => l.slice(2));
      if (bloque.length !== n) { errs.push('ia: no se leen los ' + n + ' elementos copiados de ' + ex.id); continue; }
      bloque.forEach((x, i) => { if (x === correcto[i].replace(/\s+/g, ' ').trim()) errs.push('ia: ' + ex.id + ' copia el elemento ' + (i + 1) + ' en su posición correcta (orden ' + JSON.stringify(orden) + ')'); });
    }
  }
  // Todos los ejercicios del contenido generan texto en los dos modos, sin valores rotos.
  for (const ex of todas) { try { const a = IA.textoIA('antes', {ex, respuesta: ''}), d = IA.textoIA('despues', {ex, respuesta: 'x'}); if (!d.includes('Mi duda:') || /undefined|NaN|\[object/.test(a + d)) errs.push('ia: texto roto en ' + ex.id); } catch (e) { errs.push('ia: falla con ' + ex.id + ': ' + e.message); } }
  // Dónde se ofrece: antes de responder solo en lecciones, práctica rápida, repaso y puntos débiles (sin casos reales); después, siempre.
  { const L = T.FLAT.find(l => l.kind === 'lesson'); T.startRun(L);
    if (!app.innerHTML.includes('data-act="preguntaia"')) errs.push('ia: la lección normal debe ofrecer «Pregúntaselo a una IA» antes de responder');
    const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check();
    if (!/class="fb[^"]*"[\s\S]*data-act="preguntaia"[\s\S]*data-act="reportar"/.test(app.innerHTML)) errs.push('ia: la explicación debe ofrecer «Pregúntaselo a una IA» junto a «¿Ves un error?»');
    T.act('quit'); T.goHome(); }
  { T.startTest(); if (app.innerHTML.includes('data-act="preguntaia"')) errs.push('ia: el test de nivel no debe ofrecerlo antes de responder');
    const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); if (!app.innerHTML.includes('data-act="preguntaia"')) errs.push('ia: el test de nivel debe ofrecerlo tras responder'); T.act('quit'); T.goHome(); }
  { T.startReto(); if (app.innerHTML.includes('data-act="preguntaia"')) errs.push('ia: el reto del día no debe ofrecerlo antes de responder'); T.act('quit'); T.goHome(); }
  { const u = units.find(x => x.guia && T.FLAT.some(l => l.unit && l.unit.id === x.id)); T.act('guia', {id: u.id});
    if (!app.innerHTML.includes('data-act="preguntaia"') || !app.innerHTML.includes('data-act="reportar"')) errs.push('ia: la tarjeta de la guía debe ofrecer «Pregúntaselo a una IA» junto a «¿Ves un error?»'); T.act('guiafin'); T.goHome(); }
  // Acción: copia al portapapeles sin tocar la lección (ni vidas) y avisa.
  { const L = T.FLAT.find(l => l.kind === 'lesson'); T.startRun(L); const run = T.getRun(), vidas = run.lives; let copiado = null;
    def('navigator', {clipboard: {writeText: async x => { copiado = x; }}}); T.act('preguntaia');
    await new Promise(r => setTimeout(r, 20));
    if (!copiado || !copiado.includes('Mi duda: ') || run.lives !== vidas || T.getRun() !== run) errs.push('ia: la acción debe copiar el texto sin cambiar la lección');
    delete globalThis.navigator; T.act('quit'); T.goHome(); }
}

// Bienvenida: un estado con progreso sin la clave `intro` se marca como visto; uno nuevo no; se sanea y se fusiona; Herramientas la abre en modo consulta.
{
  const base = JSON.parse(JSON.stringify(T.getState())); delete base.intro;
  const conv = o => T.leerCopia(JSON.stringify({app: 'rango', v: base.v, fecha: '2026-01-01', estado: {...base, ...o}}));
  const FE = /^\d{4}-\d{2}-\d{2}$/;
  const viejo = conv({xp: 50, done: {}}), viejo2 = conv({xp: 0, done: {'ba1': {acc: 1}}}), nuevo = conv({xp: 0, done: {}, legal: 0, objetivo: null, diario: []});
  if (!viejo || !FE.test(viejo.estado.intro) || !viejo2 || !FE.test(viejo2.estado.intro)) errs.push('intro: un estado con progreso sin «intro» debe marcarse como visto');
  if (!nuevo || nuevo.estado.intro !== '') errs.push('intro: un estado sin progreso y sin «intro» debe verla (valor vacío)');
  for (const o of [{legal: 2}, {objetivo: 'basico'}, {diario: [{id: 'd1', fecha: '2026-01-02', activo: 'X', lado: 'largo', entrada: 10, stop: 9, salida: null, acciones: 5, comision: 0, plan: {siguio: null}, nota: '', mod: 1}]}]) { const c = conv({xp: 0, done: {}, legal: 0, objetivo: null, diario: [], ...o}); if (!c || !FE.test(c.estado.intro)) errs.push('intro: un estado existente sin progreso pero con ' + Object.keys(o)[0] + ' debe marcarse como visto'); }
  const con = conv({xp: 50, intro: ''}); if (!con || con.estado.intro !== '') errs.push('intro: un estado que ya tiene la clave vacía no se marca');
  for (const mal of ['ayer', '2026-02-31', 5, null]) { const c = conv({intro: mal}); if (c && c.estado.intro !== '') errs.push('intro: un valor no válido se sanea a vacío: ' + String(mal)); }
  if (conv({intro: '2026-03-04'}).estado.intro !== '2026-03-04') errs.push('intro: una fecha válida se conserva');
  if (JSON.parse(T.exportar()).estado.intro === undefined) errs.push('intro: la copia exportada debe llevar «intro»');
  const A = JSON.parse(JSON.stringify(T.getState())), B = JSON.parse(JSON.stringify(T.getState()));
  const f1 = T.fusionar({...A, intro: '', mod: 1}, {...B, intro: '2026-05-01', mod: 2}), f2 = T.fusionar({...A, intro: '2026-06-01', mod: 3}, {...B, intro: '2026-05-01', mod: 2}), f3 = T.fusionar({...A, intro: '', mod: 1}, {...B, intro: '', mod: 2});
  if (f1.intro !== '2026-05-01' || f2.intro !== '2026-05-01' || f3.intro !== '') errs.push('intro: la fusión debe quedarse con la fecha no vacía (la más antigua)');
  T.openHerramientas(); if (!app.innerHTML.includes('data-act="intro"') || !app.innerHTML.includes('Cómo funciona Rango')) errs.push('intro: Herramientas debe ofrecer «Cómo funciona Rango»');
  T.act('intro'); if (T.getView() !== 'intro' || app.innerHTML.includes('intro-saltar') || !app.innerHTML.includes('aria-label="Volver a Herramientas"')) errs.push('intro: la consulta desde Herramientas no lleva «Saltar» y sí «Volver a Herramientas»');
  T.act('introfin'); if (T.getView() !== 'herramientas') errs.push('intro: al terminar la consulta debe volver a Herramientas');
  T.openHerramientas(); T.act('intro'); T.act('intronext'); T.act('intronext'); T.act('intronext'); T.act('introfin'); if (T.getView() !== 'herramientas') errs.push('intro: «Empezar» en la consulta debe volver a Herramientas');
  T.goHome();
  const tx2 = (await import(pathToFileURL(path.join(root, 'src/textos.js')).href)).t;
  if (!/Pregúntaselo a una IA:<\/b>[^"]*solo copia/.test(JSON.stringify(tx2.privSecciones[0]))) errs.push('privacidad: falta la frase de «Pregúntaselo a una IA» en «Sin cuenta»');
  for (const c of tx2.introTarjetas) if (c.texto.split(/\s+/).length > 70 || /\p{Extended_Pictographic}/u.test(c.texto + c.titulo)) errs.push('intro: tarjeta de más de 70 palabras o con emojis: ' + c.titulo);
  if (tx2.introTarjetas.length !== 4) errs.push('intro: deben ser 4 tarjetas');
  const ht = fs.readFileSync(path.join(root, 'index.html'), 'utf8'); if (!/<\/svg><b>Rango<\/b><p>Cargando/.test(ht.match(/<div class="arranque"[\s\S]*?<\/div>/)[0])) errs.push('index.html: el nombre «Rango» debe ir bajo las velas de la pantalla de carga');
}

// Cuentas solo en getrango.app (y localhost/127.0.0.1 para desarrollo): github.io y otros hosts no las ofrecen.
{ const {hostPermitido: hp, CUENTAS_HOST} = await import(pathToFileURL(path.join(root, 'src/config.js')).href);
  if (CUENTAS_HOST !== 'getrango.app') errs.push('CUENTAS_HOST debe ser getrango.app');
  for (const [h, ok] of [['getrango.app', true], ['localhost', true], ['127.0.0.1', true], ['thedoneduardo.github.io', false], ['www.getrango.app', false], ['getrango.app.evil.com', false], ['', false]])
    if (hp(h) !== ok) errs.push(`hostPermitido(${h}) debería ser ${ok}`); }

// Cuentas (src/sync.js): sin proyecto configurado no se ofrece nada; la fusión no pierde progreso de ningún
// dispositivo; y el flujo completo funciona contra un servidor simulado (enlace, retorno, bajada, fusión y subida).
{
  { const {SUPABASE_URL: su, SUPABASE_ANON: sa} = await import(pathToFileURL(path.join(root, 'src/config.js')).href);
    T.openCuenta(); const hay = app.innerHTML.includes('cuenta-email');
    if (su && sa) { if (!hay) errs.push('no se ofrece la cuenta con Supabase configurado'); }
    else if (hay) errs.push('se ofrece la cuenta sin Supabase configurado');
    T.goHome();
    // Pantalla de la cuenta y sus entradas: solo con cuentas activas.
    const {menuHTML} = await import(pathToFileURL(path.join(root, 'src/views/home.js')).href);
    const {cuentaVistaHTML, cuentaResumenHTML} = await import(pathToFileURL(path.join(root, 'src/views/cuenta.js')).href);
    const act = !!(su && sa);
    if (menuHTML().includes('data-act="cuenta"') !== act) errs.push('la entrada «Entrar o crear cuenta» del menú debe salir solo con cuentas activas');
    if (cuentaResumenHTML().includes('data-act="cuenta"') !== act) errs.push('el resumen de Estadísticas debe enlazar a la cuenta solo con cuentas activas');
    if (act) { const h = cuentaVistaHTML(); if (!h.includes('<h1') || !h.includes('id="cuenta-email"') || (h.match(/btn primary/g) || []).length !== 1) errs.push('la pantalla de la cuenta debe tener h1, correo y un solo botón principal'); }
    if (!fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').includes('cuenta:cuentaVistaHTML')) errs.push('la vista cuenta no está registrada en VISTAS'); }
  const a = {xp: 300, mod: 2, done: {x1: {acc: 0.5}, x2: {acc: 1}}, srs: {e1: {step: 1, due: '2026-11-20'}, e2: {step: 0, due: '2026-11-12'}},
    aprendidos: {e3: '2026-10-01'}, stats: {ex: {e1: {n: 3, f: 1, u: 1}}, min: 10}, guias: {g: 1}, leidas: {u1: '2026-11-01'}, dominadas: {}, pruebas: {}, sim: {},
    streak: 4, last: '2026-11-10', meta: 80, track: 'tecnico'};
  const b = {xp: 500, mod: 1, done: {x1: {acc: 1}, x3: {acc: 0.75}}, srs: {e1: {step: 2, due: '2026-11-25'}, e3: {step: 0, due: '2026-11-12'}},
    aprendidos: {}, stats: {ex: {e1: {n: 5, f: 2, u: 1}, e9: {n: 1, f: 1, u: 0}}, min: 30}, guias: {h: 1}, leidas: {u2: '2026-11-02'}, dominadas: {u: '2026-11-01'}, pruebas: {}, sim: {},
    streak: 9, last: '2026-11-09', meta: 20, track: 'basico', skipBasics: true};
  const f = T.fusionar(a, b);
  if (f.xp !== 500 || f.done.x1.acc !== 1 || !f.done.x2 || !f.done.x3) errs.push('fusión: se pierden lecciones o XP');
  if (f.srs.e1.step !== 2 || !f.srs.e2 || f.srs.e3) errs.push('fusión: repaso mal combinado (o un aprendido vuelve al repaso)');
  if (f.stats.ex.e1.n !== 5 || !f.stats.ex.e9 || f.stats.min !== 30) errs.push('fusión: estadísticas mal combinadas');
  if (!f.guias.g || !f.guias.h || !f.dominadas.u || !f.skipBasics) errs.push('fusión: se pierden guías, unidades dominadas o el salto de básicos');
  if (!f.leidas || !f.leidas.u1 || !f.leidas.u2) errs.push('fusión: se pierden guías leídas');
  if (f.streak !== 4 || f.last !== '2026-11-10' || f.meta !== 80 || f.track !== 'tecnico') errs.push('fusión: racha o preferencias del dispositivo equivocado');
  const canon = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);
  if (canon(T.fusionar(b, a)) !== canon(f)) errs.push('fusión: el resultado depende del orden');

  // Servidor simulado
  const st = T.getState(), copia = JSON.parse(JSON.stringify(st)), llamadas = [];
  let guardado = {v: st.v, xp: 99999, done: {zz: {acc: 1}}, srs: {}, mod: 1};
  const fetchAntes = globalThis.fetch;
  let usuarioOtp = 'u1', otpFallo = null;
  globalThis.fetch = async (url, o = {}) => {
    llamadas.push([o.method || 'GET', url.replace('https://x.supabase.co', ''), o.headers, o.body]);
    const ok = (d, s = 200) => ({ok: s < 300, status: s, text: async () => d == null ? '' : JSON.stringify(d)});
    if (url.includes('/auth/v1/otp')) return otpFallo ? ok(otpFallo.cuerpo, otpFallo.status) : ok({});
    if (url.includes('/auth/v1/verify')) { const b = JSON.parse(o.body); return b.token === '123456' ? ok({access_token: 'T1', refresh_token: 'R1', expires_in: 3600, user: {id: usuarioOtp, email: b.email}}) : b.token === '999999' ? ok({}, 429) : ok({}, 403); }
    if (url.includes('/rest/v1/progreso?select')) return ok(guardado ? [{estado: guardado}] : []);
    if (url.endsWith('/rest/v1/progreso')) { guardado = JSON.parse(o.body).estado; return ok(null, 201); }
    if (url.includes('/rpc/borrar_cuenta')) { guardado = null; return ok(null, 204); }
    if (url.includes('/auth/v1/logout')) return ok(null, 204);
    return ok(null, 404);
  };
  T.configurar({url: 'https://x.supabase.co/', anon: 'ANON'});
  // Código de un solo uso: se pide sin redirect_to ni nonce y no queda marca pendiente.
  await T.pedirCodigo('a@b.es');
  if (llamadas[0][1] !== '/auth/v1/otp' || llamadas[0][0] !== 'POST' || llamadas[0][2].apikey !== 'ANON') errs.push('cuenta: el código no se pide bien (POST /auth/v1/otp sin redirect_to)');
  if (store['rango.pendiente']) errs.push('cuenta: pedir el código deja la marca pendiente del enlace');
  { const c0 = JSON.parse(llamadas[0][3]); if (c0.gotrue_meta_security || c0.email !== 'a@b.es' || c0.create_user !== true) errs.push('cuenta: sin CAPTCHA, el cuerpo del código debe ser solo {email, create_user}');
    await T.pedirCodigo('a@b.es', 'TK'); const c1 = JSON.parse(llamadas[llamadas.length - 1][3]);
    if (!c1.gotrue_meta_security || c1.gotrue_meta_security.captcha_token !== 'TK' || c1.email !== 'a@b.es') errs.push('cuenta: con CAPTCHA, el código debe llevar gotrue_meta_security.captcha_token'); }
  // Código erróneo, caducado o con demasiados intentos: lanza con su estado y no guarda nada.
  for (const [cod, est] of [['000000', 403], ['999999', 429]]) {
    let e = null; try { await T.verificarCodigo('a@b.es', cod, null); } catch (x) { e = x; }
    if (!e || e.status !== est || T.sesion()) errs.push('cuenta: un código ' + cod + ' debe fallar con ' + est + ' y no abrir sesión');
  }
  if (store['rango.sesion'] || store['rango.dueno']) errs.push('cuenta: un código erróneo guarda algo');
  // Código correcto: sesión guardada con usuario y caducidad.
  if ((await T.verificarCodigo('a@b.es', ' 123456 ', null)) !== true || !T.sesion() || T.sesion().user.id !== 'u1' || T.sesion().user.email !== 'a@b.es' || T.sesion().access_token !== 'T1') errs.push('cuenta: no se abre sesión con un código correcto');
  // Respuesta sin usuario válido: no se guarda.
  delete store['rango.sesion'];
  usuarioOtp = '../x'; { let e = null; try { await T.verificarCodigo('a@b.es', '123456', null); } catch (x) { e = x; } if (!e || T.sesion()) errs.push('cuenta: se acepta una respuesta con un id de usuario no válido'); }
  usuarioOtp = 'u1'; await T.verificarCodigo('a@b.es', '123456', null);
  // Sesión de otro usuario: no se sustituye sin confirmar.
  { const prev = T.sesion(); store['rango.sesion'] = JSON.stringify({...prev, user: {id: 'u0', email: 'otro@b.es'}});
    let msg = '';
    if ((await T.verificarCodigo('a@b.es', '123456', () => false)) !== 'rechazado' || T.sesion().user.id !== 'u0') errs.push('cuenta: se cambia de cuenta sin confirmar');
    if ((await T.verificarCodigo('a@b.es', '123456', m => { msg = m; return true; })) !== true || T.sesion().user.id !== 'u1') errs.push('cuenta: no se cambia de cuenta al confirmar');
    if (!msg.includes('otro@b.es') || !msg.includes('aparte') || msg.includes('se unirá')) errs.push('cuenta: el texto de confirmación del cambio de cuenta no dice que el progreso queda aparte: ' + msg);
    delete store['rango.dueno']; }
  // Vista: sin sesión pide el correo; con el correo pendiente muestra el campo de código accesible.
  const sesionGuardada = store['rango.sesion']; delete store['rango.sesion'];
  T.openCuenta(); if (!app.innerHTML.includes('id="cuenta-email"') || !app.innerHTML.includes('for="cuenta-email"') || !app.innerHTML.includes('aria-live="polite"')) errs.push('cuenta: la pantalla no pide el correo con etiqueta y aviso aria-live');
  UIses.cuenta = {email: 'a@b.es', hasta: Date.now() + 60000, error: ''}; T.openCuenta();
  if (!/id="cuenta-codigo"[^>]*inputmode="numeric"[^>]*autocomplete="one-time-code"/.test(app.innerHTML) || !app.innerHTML.includes('data-act="cuentacodigo"') || !/id="cuenta-reenviar" disabled/.test(app.innerHTML) || !app.innerHTML.includes('data-act="cuentacambiar"')) errs.push('cuenta: la pantalla del código no tiene campo numérico, Entrar, Reenviar con espera y Cambiar correo');
  // CAPTCHA (Turnstile) con un window.turnstile simulado: solo se monta con intención del usuario, el envío sin token espera,
  // los botones siguen al token, un fallo de carga reintenta, re-montar vacía el token y el error de CAPTCHA de Supabase se avisa como tal.
  { const TXc = (await import(pathToFileURL(path.join(root, 'src/textos.js')))).t, {captchaActivo: cAct, ponerClaveCaptcha: ponerClave} = await import(pathToFileURL(path.join(root, 'src/captcha.js')).href);
    ponerClave('CLAVE-TEST');  // no depende de config.js; al final del bloque se vacía y se comprueba el flujo sin CAPTCHA
    if (!cAct()) errs.push('captcha: la clave simulada no activa el CAPTCHA');
    const qAntes = app.querySelector, stAntes = globalThis.setTimeout, ctAntes = globalThis.clearTimeout, ceAntes = document.createElement, hdAntes = document.head;
    const temp = []; globalThis.setTimeout = (f, ms) => { temp.push({f, ms, activo: true}); return temp.length; }; globalThis.clearTimeout = id => { if (temp[id - 1]) temp[id - 1].activo = false; };
    const tick = () => new Promise(r => stAntes(r, 5)), pend = () => temp.filter(x => x.activo);
    const ts = {n: 0, rend: [], resets: [], removes: [], render(c, o) { this.rend.push({c, o}); return 'w' + (++this.n); }, reset(w) { this.resets.push(w); }, remove(w) { this.removes.push(w); }};
    window.turnstile = ts;
    const mkCont = () => ({dataset: {}, isConnected: true, after() {}});
    let cont = mkCont();
    UIses.cuentaEdad = true;
    const email = {id: 'cuenta-email', value: 'a@b.es', focus() {}}, btn = {disabled: false, id: '', dataset: {act: 'cuentaenviar'}, isConnected: true, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }}, bloq = () => btn.disabled || btn.attrs['aria-disabled'] === 'true', msg = {textContent: ''};
    app.querySelector = sel => sel === '#cuenta-captcha' ? cont : sel === '#cuenta-email' ? email : sel === '#cuenta-msg' ? msg : sel.includes('data-act=cuentaenviar') ? btn : null;
    document.createElement = () => ({setAttribute() {}});
    const otps = () => llamadas.filter(l => l[1] === '/auth/v1/otp'), cb = (k, v) => ts.rend[ts.rend.length - 1].o[k](v);
    const reiniciar = () => { UIses.cuenta = null; UIses.cuentaErr = ''; UIses.captcha = ''; UIses.captchaQuiere = false; UIses.captchaPend = ''; msg.textContent = ''; btn.disabled = false; btn.attrs = {}; };
    reiniciar();
    // 1. Abrir la pantalla de la cuenta (y redibujarla) no pide nada a Cloudflare: ni script ni widget.
    T.openCuenta(); T.openCuenta(); await tick();
    if (ts.rend.length || cont.dataset.montado) errs.push('captcha: se monta el widget sin intención del usuario');
    if (!app.innerHTML.includes('id="cuenta-captcha"') || /data-act="cuentaenviar" disabled/.test(app.innerHTML)) errs.push('captcha: sin intención el botón «Enviar código» debe estar habilitado');
    // 2. Al enfocar el correo se monta; el botón espera al token y se libera con él.
    T.activarCaptcha(); await tick();
    if (ts.rend.length !== 1 || !T.hayWidget() || !bloq()) errs.push('captcha: al enfocar el correo debe montarse el widget y bloquear el envío hasta el token');
    T.activarCaptcha(); await tick(); if (ts.rend.length !== 1) errs.push('captcha: enfocar dos veces monta dos widgets');
    cb('callback', 'TK1'); if (UIses.captcha !== 'TK1' || bloq()) errs.push('captcha: con token el botón debe habilitarse');
    cb('expired-callback'); if (UIses.captcha !== '' || !bloq()) errs.push('captcha: al caducar el token el botón debe bloquearse');
    // 2b. Edad mínima: sin la casilla «Tengo 14 años o más» no se envía nada ni se espera al CAPTCHA, y se avisa; al marcarla (evento change) se envía.
    { const nE = otps().length, pend0 = UIses.captchaPend; UIses.cuentaEdad = false; T.act('cuentaenviar');
      if (otps().length !== nE || msg.textContent !== TXc.cuentaEdadFalta || UIses.captchaPend !== pend0) errs.push('edad: sin marcar «Tengo 14 años o más» no debe enviarse el código y debe avisar');
      UIses.cuentaEdad = true; msg.textContent = ''; }
    // 3. Envío sin token: no se pide el código, se avisa y se envía solo cuando llega el token.
    const n0 = otps().length; T.act('cuentaenviar');
    if (otps().length !== n0 || msg.textContent !== TXc.cuentaCaptchaFalta || UIses.captchaPend !== 'a@b.es') errs.push('captcha: un envío sin token debe bloquearse con aviso y quedar pendiente');
    cb('callback', 'TK2'); await tick();
    { const o = otps(); if (o.length !== n0 + 1 || JSON.parse(o[o.length - 1][3]).gotrue_meta_security.captcha_token !== 'TK2') errs.push('captcha: el envío pendiente no sale con el token nuevo'); }
    if (msg.textContent === TXc.cuentaCaptchaFalta || UIses.captchaPend) errs.push('captcha: tras llegar el token debe borrarse el aviso de espera');
    if (!ts.resets.length || UIses.captcha) errs.push('captcha: el token es de un solo uso: debe descartarse y reiniciar el widget tras enviar');
    // 4. Salir de la pantalla de la cuenta quita el widget y el token; volver no monta nada; pulsar sin token monta y envía.
    UIses.captcha = 'RESTO'; const rm0 = ts.removes.length; T.goHome();
    if (ts.removes.length !== rm0 + 1 || UIses.captcha !== '' || UIses.captchaQuiere || T.hayWidget()) errs.push('captcha: al salir de la pantalla de la cuenta debe quitarse el widget, el token y la intención');
    reiniciar(); cont = mkCont(); const r0 = ts.rend.length; T.openCuenta(); await tick();
    if (ts.rend.length !== r0) errs.push('captcha: al volver a la pantalla de la cuenta no debe montarse sin intención');
    T.act('cuentaenviar'); await tick();
    if (ts.rend.length !== r0 + 1 || otps().length !== n0 + 1 || UIses.captchaPend !== 'a@b.es') errs.push('captcha: pulsar «Enviar código» sin widget debe montarlo y esperar al token');
    cb('callback', 'TK3'); await tick(); if (otps().length !== n0 + 2) errs.push('captcha: pulsar sin widget no acaba enviando el código');
    // 5. Re-montar (redibujar la cuenta con intención) descarta el token anterior.
    UIses.cuenta = null; cont = mkCont(); UIses.captcha = 'VIEJO'; const rm1 = ts.removes.length; T.openCuenta(); await tick();
    if (UIses.captcha !== '' || ts.removes.length !== rm1 + 1 || !bloq()) errs.push('captcha: re-montar el widget debe vaciar el token, quitar el anterior y bloquear el envío');
    // 6. error-callback: reinicia con espera creciente (3 s, 6 s…) y, agotados los intentos, avisa y libera el botón.
    temp.length = 0; cb('error-callback'); cb('error-callback');
    { const p = pend().map(x => x.ms); if (p.length !== 1 || p[0] !== 6000) errs.push('captcha: error-callback debe sustituir el reinicio por otro con espera creciente (6000), hay ' + p); }
    pend()[0].f(); if (!ts.resets.length) errs.push('captcha: el reinicio tras un error no se ejecuta');
    for (let i = 0; i < 5; i++) cb('error-callback');
    if (UIses.captchaQuiere || bloq() || msg.textContent !== TXc.cuentaCaptchaError) errs.push('captcha: agotados los reinicios debe avisar y dejar volver a pulsar');
    reiniciar(); T.goHome();
    // 7. Fallo de carga del script: reintenta el montaje con espera creciente (3, 6, 12, 24 s) y, al agotarlos, para y avisa.
    delete window.turnstile; temp.length = 0;
    document.head = {appendChild(s) { queueMicrotask(() => s.onerror()); }}; document.createElement = () => ({remove() {}, setAttribute() {}});
    cont = mkCont(); UIses.captchaQuiere = true; T.openCuenta(); await tick();
    const esperas = [];
    for (let i = 0; i < 6; i++) { const x = pend()[0]; if (!x) break; esperas.push(x.ms); x.activo = false; x.f(); await tick(); }
    if (esperas.join() !== '3000,6000,12000,24000') errs.push('captcha: los reintentos de carga deben esperar 3, 6, 12 y 24 s y parar (' + esperas + ')');
    if (UIses.captchaQuiere || msg.textContent !== TXc.cuentaCaptchaError || cont.dataset.montado) errs.push('captcha: agotada la carga debe avisar y permitir volver a empezar');
    // Un reintento pendiente se descarta si el contenedor ya no está en la página.
    reiniciar(); temp.length = 0; cont = mkCont(); UIses.captchaQuiere = true; T.openCuenta(); await tick(); cont.isConnected = false;
    { const x = pend()[0]; if (!x) errs.push('captcha: falta el reintento de carga'); else { const antes = temp.length; x.f(); await tick(); if (temp.length !== antes) errs.push('captcha: reintenta el montaje en un contenedor desconectado'); } }
    window.turnstile = ts; document.head = hdAntes; document.createElement = () => ({setAttribute() {}}); reiniciar(); T.goHome();
    // 8. Supabase rechaza el CAPTCHA (400 captcha_failed): se avisa del CAPTCHA, no de un fallo de envío, y se espera otro token.
    cont = mkCont(); UIses.captchaQuiere = true; T.openCuenta(); await tick(); cb('callback', 'TK4');
    otpFallo = {status: 400, cuerpo: {error_code: 'captcha_failed', msg: 'captcha verification process failed'}}; const rs0 = ts.resets.length;
    T.act('cuentaenviar'); await tick();
    if (msg.textContent !== TXc.cuentaCaptchaError || !bloq() || ts.resets.length <= rs0) errs.push('captcha: un error captcha_failed de Supabase debe mostrar el aviso de CAPTCHA, reiniciar el widget y esperar token');
    cb('callback', 'TK5'); if (msg.textContent === TXc.cuentaCaptchaError || bloq()) errs.push('captcha: con un token nuevo debe borrarse el aviso de CAPTCHA y liberarse el botón');
    otpFallo = {status: 400, cuerpo: {error_code: 'validation_failed', msg: 'otro'}}; T.act('cuentaenviar'); await tick();
    if (msg.textContent !== TXc.cuentaEnviarError) errs.push('captcha: un 400 que no es de CAPTCHA debe seguir mostrando el error de envío');
    otpFallo = null; reiniciar(); T.goHome();
    // 9. «Cambiar correo» descarta el envío pendiente (no sale solo cuando llegue un token).
    UIses.captchaPend = 'a@b.es'; UIses.cuenta = {email: 'a@b.es', hasta: 0, error: ''}; T.openCuenta(); T.act('cuentacambiar');
    if (UIses.captchaPend !== '' || UIses.cuenta) errs.push('captcha: «Cambiar correo» debe vaciar el envío pendiente');
    reiniciar(); T.goHome();
    // 10. Un fallo de carga con el contenedor ya desconectado no avisa ni reintenta ni toca el contenedor nuevo.
    delete window.turnstile; temp.length = 0;
    document.head = {appendChild(s) { queueMicrotask(() => s.onerror()); }}; document.createElement = () => ({remove() {}, setAttribute() {}});
    cont = mkCont(); UIses.captchaQuiere = true; T.openCuenta(); cont.isConnected = false; msg.textContent = ''; await tick();
    if (msg.textContent || pend().length || !cont.dataset.montado) errs.push('captcha: el rechazo de carga en un contenedor desconectado debe ignorarse (sin aviso ni reintento)');
    window.turnstile = ts; document.head = hdAntes; document.createElement = () => ({setAttribute() {}}); reiniciar(); T.goHome();
    // 11. Con espera de token el botón usa aria-disabled enlazado a la nota (sigue enfocable); sin CAPTCHA no hay nada.
    UIses.captchaQuiere = true; T.openCuenta();
    if (!/data-act="cuentaenviar" aria-disabled="true" aria-describedby="cuenta-captcha-nota"/.test(app.innerHTML) || /data-act="cuentaenviar"[^>]* disabled/.test(app.innerHTML) || !/id="cuenta-captcha-nota" role="status"/.test(app.innerHTML)) errs.push('captcha: esperando el token, «Enviar código» debe llevar aria-disabled y aria-describedby a la nota viva (sin disabled)');
    reiniciar(); T.goHome();
    ponerClave('');
    { const r0 = ts.rend.length, o0 = otps().length; cont = mkCont(); T.openCuenta(); T.activarCaptcha(); await tick();
      if (app.innerHTML.includes('id="cuenta-captcha"') || /data-act="cuentaenviar"[^>]*(disabled|aria-disabled)/.test(app.innerHTML)) errs.push('captcha: sin sitekey no debe haber contenedor ni botón bloqueado');
      if (ts.rend.length !== r0 || cont.dataset.montado || bloq()) errs.push('captcha: sin sitekey no se monta nada');
      T.act('cuentaenviar'); await tick(); const o = otps();
      if (o.length !== o0 + 1 || JSON.parse(o[o.length - 1][3]).gotrue_meta_security) errs.push('captcha: sin sitekey el código se pide sin gotrue_meta_security y sin esperar'); }
    ponerClave('CLAVE-TEST'); reiniciar(); T.goHome();
    ponerClave('');
    app.querySelector = qAntes; globalThis.setTimeout = stAntes; globalThis.clearTimeout = ctAntes; document.createElement = ceAntes; document.head = hdAntes; delete window.turnstile; }
  UIses.cuenta = null; T.goHome(); store['rango.sesion'] = sesionGuardada;
  // Los textos del nuevo flujo existen.
  { const tx = (await import(pathToFileURL(path.join(root, 'src/textos.js')))).t;
    for (const k of ['cuentaEnviar', 'cuentaEnviado', 'cuentaCodigoEtq', 'cuentaEntrar', 'cuentaReenviar', 'cuentaCambiarCorreo', 'cuentaCodigoMal', 'cuentaCodigoFormato', 'cuentaMuchos', 'cuentaEnviarError']) if (!tx[k]) errs.push('cuenta: falta el texto ' + k); }
  const xpLocal = st.xp, cambio = await T.sincronizar(), S2 = T.getState();
  if (!cambio || S2.xp !== 99999 || !S2.done.zz || Object.keys(copia.done).some(k => !S2.done[k])) errs.push('cuenta: la sincronización no fusiona lo local con lo guardado');
  if (!guardado || guardado.xp !== 99999 || !guardado.done.zz) errs.push('cuenta: no se sube el estado fusionado');
  const sube = llamadas.find(l => l[1] === '/rest/v1/progreso');
  if (!sube || sube[2].Authorization !== 'Bearer T1' || sube[2].Prefer !== 'resolution=merge-duplicates') errs.push('cuenta: la subida no va autenticada o no actualiza la fila');
  T.openCuenta(); if (!app.innerHTML.includes('a@b.es') || !app.innerHTML.includes('data-act="cuentacerrar"')) errs.push('cuenta: la pantalla no muestra la sesión'); T.goHome();
  guardado = {v: 999, xp: 1};
  if (await T.sincronizar() || T.getState().xp === 1) errs.push('cuenta: se aplica una copia de una versión más nueva');
  await T.borrarCuenta();
  if (T.sesion() || guardado !== null || T.getState().xp !== 99999) errs.push('cuenta: el borrado no cierra la sesión o borra el progreso local');
  // Sin sesión válida el borrado falla (no se da por hecho) y no toca nada.
  { let e = null, rpc = 0; const f0 = globalThis.fetch; globalThis.fetch = async (u, o) => { if (String(u).includes('borrar_cuenta')) rpc++; return f0(u, o); };
    try { await T.borrarCuenta(); } catch (x) { e = x; }
    if (!e || !e.sinSesion || rpc) errs.push('cuenta: borrar sin sesión debe lanzar un error y no llamar al servidor');
    // Con sesión pero el servidor rechaza: error y la sesión sigue.
    store['rango.sesion'] = JSON.stringify({access_token: 'T1', refresh_token: 'R1', expires_at: Date.now() + 3600000, user: {id: 'u1', email: 'a@b.es'}});
    globalThis.fetch = async (u, o) => String(u).includes('borrar_cuenta') ? {ok: false, status: 500, text: async () => ''} : f0(u, o);
    e = null; try { await T.borrarCuenta(); } catch (x) { e = x; }
    if (!e || !T.sesion()) errs.push('cuenta: un fallo del servidor al borrar debe lanzar error y conservar la sesión');
    globalThis.fetch = f0; delete store['rango.sesion']; }
  { const tx = (await import(pathToFileURL(path.join(root, 'src/textos.js')))).t;
    if (!tx.cuentaBorrarError || !tx.cuentaBorrarSinSesion) errs.push('cuenta: faltan los textos de error de borrado'); }
  // Deja el estado como estaba para el resto del test.
  delete store['rango.dueno'];
  T.importar(copia); st.xp = xpLocal; T.configurar({url: '', anon: ''}); globalThis.fetch = fetchAntes;
}

// Robustez del estado guardado: carga con JSON corrupto o de una versión más nueva, entradas malformadas, simulador y fusión.
{
  const stUrl = pathToFileURL(path.join(root, 'src/state.js')).href, KEY = 'rango.v1', RES = KEY + '.respaldo';
  const guardadoAntes = store[KEY], respAntes = store[RES];
  // JSON corrupto: se arranca vacío, pero el texto original se conserva en el respaldo y no se pisa antes de guardar.
  store[KEY] = '{"xp":12,"done":{'; delete store[RES];
  const m1 = await import(stUrl + '?corrupto');
  if (m1.S.xp !== 0 || store[RES] !== '{"xp":12,"done":{') errs.push('carga: un JSON corrupto no deja respaldo');
  // v > STATE_V: no se migra ni se reescribe; save() no escribe hasta importar o reiniciar.
  const nueva = JSON.stringify({v: 999, xp: 777, done: {}});
  store[KEY] = nueva; delete store[RES];
  const m2 = await import(stUrl + '?nueva');
  m2.save();
  if (!m2.soloLectura() || store[KEY] !== nueva || store[RES] !== nueva) errs.push('carga: un estado de versión más nueva se reescribe o no se respalda');
  m2.importar(m2.DEF());
  if (m2.soloLectura() || JSON.parse(store[KEY]).v !== m2.STATE_V) errs.push('carga: importar no sale del modo solo lectura');
  // Entradas malformadas: se descartan y el inicio no falla.
  store[KEY] = JSON.stringify({v: m2.STATE_V, xp: 1, srs: {a: null, b: {step: 'x', due: 'ayer'}, c: {step: 1.5, due: '2026-01-01'}, ok: {step: 1, due: '2026-01-01'}},
    done: {a: null, b: {acc: 'x'}, c: {acc: 5}, ok: {acc: 0.5}}, stats: {ex: {a: null, b: {n: 'x', f: 1, u: 1}, ok: {n: 1, f: 0, u: 1}}, min: 'x'},
    aprendidos: {a: 5, ok: '2026-01-01'}});
  const m3 = await import(stUrl + '?malo'), x = m3.S;
  if (Object.keys(x.srs).join() !== 'ok' || Object.keys(x.done).join() !== 'ok' || Object.keys(x.stats.ex).join() !== 'ok' || Object.keys(x.aprendidos).join() !== 'ok' || x.stats.min !== 0) errs.push('carga: no se descartan las entradas malformadas');
  try { m3.srsDue(); } catch (e) { errs.push('srsDue falla con entradas malformadas: ' + e.message); }
  m3.S.srs.n = null;
  try { m3.srsDue(); } catch (e) { errs.push('srsDue falla con una entrada nula: ' + e.message); }
  const cp = m3.leerCopia(JSON.stringify({app: 'rango', estado: {xp: 1, done: {}, srs: {a: {step: 1}}}}));
  if (!cp || Object.keys(cp.estado.srs).length) errs.push('copia: no se descartan repasos sin fecha');
  if (guardadoAntes === undefined) delete store[KEY]; else store[KEY] = guardadoAntes;
  if (respAntes === undefined) delete store[RES]; else store[RES] = respAntes;
  delete store[RES + '2'];
  // Simulador: valores acotados a los controles y años enteros.
  const {calcLimpio} = await import(pathToFileURL(path.join(root, 'src/views/calc.js')));
  const cl = calcLimpio({anos: 9999, mensual: -5, rent: 50, ter: -1, anoCaida: 3.4, peso: 500, inicial: 1e12, caida: 0});
  if (cl.anos !== 40 || cl.mensual !== 0 || cl.rent !== 10 || cl.ter !== 0 || cl.anoCaida !== 3 || cl.peso !== 100 || cl.inicial !== 50000 || cl.caida !== 10) errs.push('calcLimpio no acota los valores: ' + JSON.stringify(cl));
  if (calcLimpio({anos: 7.6}).anos !== 8 || calcLimpio({anos: 'x'}).anos !== 20) errs.push('calcLimpio: años no enteros o texto');
  { // S.calc se sanea también al cargar (limpiarEscalares), sin tener que abrir la vista.
    const sm0 = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
    const c0 = sm0.limpiarEscalares({...sm0.DEF(), calc: {anos: 9999, mensual: '<img>', hist: 'si', rent: 50}}).calc;
    if (!c0 || c0.anos !== 40 || c0.mensual !== 200 || c0.hist !== false || c0.rent !== 10) errs.push('estado: S.calc no se sanea al cargar: ' + JSON.stringify(c0));
    if (sm0.limpiarEscalares({...sm0.DEF(), calc: 'x'}).calc !== null) errs.push('estado: S.calc no objeto debe quedar en null'); }
  // Fusión: reto hecho y XP del día.
  const hoy = '2026-11-20';
  const f1 = T.fusionar({xp: 1, mod: 5, day: hoy, dayXp: 10, reto: {fecha: hoy, ok: false}, mercado: {semana: '2026-W46', ok: 1, total: 6}},
    {xp: 1, mod: 3, day: hoy, dayXp: 30, reto: {fecha: hoy, ok: true}, mercado: {semana: '2026-W46', ok: 4, total: 6}});
  if (f1.dayXp !== 30 || !f1.reto || f1.reto.ok !== true || f1.mercado.ok !== 4 || f1.mod !== 5) errs.push('fusión: reto, mercado, XP del día o mod mal conservados');
  const f2 = T.fusionar({xp: 1, mod: 1, reto: {fecha: '2026-11-19', ok: true}}, {xp: 1, mod: 2, reto: {fecha: hoy, ok: false}});
  if (f2.reto.fecha !== hoy || f2.reto.ok !== false) errs.push('fusión: un reto antiguo gana al de hoy');
}

// Saneado completo (M1): sim, guías, pruebas, objetivo y placement malformados se descartan, con la versión actual y en la carga;
// una pantalla que falla muestra la recuperación (no se queda en blanco); importar sin poder guardar no cambia el progreso (B4).
{
  const sm = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
  const ok = {entry: 10, stop: 9, target: 13}, res = {estado: 'stop', r: -1, nombre: 'Meta', sesiones: 5};
  const malo = sm.completar({v: sm.STATE_V, xp: 1, done: {}, objetivo: 'hacker', placement: 'x',
    sim: {'2026-W01': {plan: ok, res, fecha: '2026-01-05', ticker: 'META'}, '2026-W02': {res}, '2026-W03': {plan: {entry: 'a', stop: 1, target: 2}, res}, '2026-W04': null, '2026-W05': {plan: ok, res: {estado: 'raro', r: 1, nombre: 'x', sesiones: 1}},
      '2026-W06': {plan: {entry: 5, stop: 9, target: 13}, res}, '2026-W07': {plan: ok, res: {...res, r: NaN}}, constructor: {plan: ok, res}, '__proto__': {plan: ok, res}, 'x<img>': {plan: ok, res}},
    guias: {u1: 1, u2: true, u3: 'hoy', u4: {}, constructor: 1, prototype: 1}, leidas: {u1: '2026-01-02', u2: 5, u3: 'ayer', prototype: '2026-01-01'},
    dominadas: {u1: '2026-01-02', 'a b': '2026-01-02', constructor: '2026-01-01'}, pruebas: {tecnico: {unidades: 3, date: '2026-01-01'}, pasiva: {saltada: true}, cripto: {unidades: 'x', date: 'y'}, derivados: null}});
  if (Object.keys(malo.sim).join() !== '2026-W01' || malo.sim['2026-W01'].ticker !== 'META') errs.push('M1: sim no descarta las entradas malformadas: ' + Object.keys(malo.sim));
  if (Object.keys(malo.guias).join() !== 'u1,u2' || Object.keys(malo.leidas).join() !== 'u1' || Object.keys(malo.dominadas).join() !== 'u1') errs.push('M1: guias/leidas/dominadas no descartan valores o claves raras');
  if (Object.keys(malo.pruebas).sort().join() !== 'pasiva,tecnico') errs.push('M1: pruebas no descarta las entradas malformadas: ' + Object.keys(malo.pruebas));
  if (malo.objetivo !== null || malo.placement !== null) errs.push('M1: objetivo fuera de la lista o placement malformado no se descartan');
  if (sm.completar({v: sm.STATE_V, objetivo: 'ninguno', placement: {skipped: true}}).objetivo !== 'ninguno' || sm.completar({v: sm.STATE_V, placement: {score: 9, total: 12, date: '2026-01-01'}}).placement.score !== 9 || sm.completar({v: sm.STATE_V, objetivo: 'tecnico'}).objetivo !== 'tecnico') errs.push('M1: el saneado rechaza valores válidos de objetivo o placement');
  // Un estado guardado con sim: null (que antes rompía el inicio) se carga y la app dibuja.
  const KEY = 'rango.v1', antes = store[KEY];
  for (const raro of [{sim: null}, {sim: {'2026-W48': {ticker: 'X'}}}, {guias: null, leidas: 5, dominadas: [], pruebas: 'x'}]) {
    store[KEY] = JSON.stringify({v: sm.STATE_V, xp: 3, done: {}, ...raro});
    const m = await import(pathToFileURL(path.join(root, 'src/state.js')).href + '?raro' + Math.random());
    if (typeof m.S.sim !== 'object' || !m.S.sim || Array.isArray(m.S.sim) || Object.keys(m.S.sim).length || !m.S.guias || !m.S.pruebas || !m.S.dominadas || !m.S.leidas) errs.push('M1: una colección malformada en lo guardado no vuelve a {}: ' + JSON.stringify(raro));
  }
  if (antes === undefined) delete store[KEY]; else store[KEY] = antes;
  // Copias con límite de entradas.
  const gorda = {app: 'rango', estado: {xp: 1, done: {}, stats: {ex: Object.fromEntries(Array.from({length: 20001}, (_, i) => ['e' + i, {n: 1, f: 0, u: 1}]))}}};
  if (sm.leerCopia(JSON.stringify(gorda)) !== null) errs.push('copia: no se limita el número de entradas');
  // Pantalla de recuperación: si dibujar falla, hay h1, texto y los dos botones.
  const st = T.getState(), hecho = st.done, ce = console.error; let logs = 0; console.error = () => { logs++; };
  try {
    T.goHome(); st.done = null; T.render();
    const h = app.innerHTML;
    if (!h.includes('<h1') || !h.includes('data-act="home"') || !h.includes('data-act="exportar"') || !h.includes('Volver al inicio') || !h.includes('Descargar copia del progreso') || !logs) errs.push('render: sin pantalla de recuperación o sin registro del error');
  } finally { st.done = hecho; console.error = ce; T.goHome(); }
  // B4: si no se puede guardar, importar no sustituye el progreso en memoria.
  const gs = localStorage.setItem, xp0 = st.xp, antesMod = st.mod;
  localStorage.setItem = () => { const e = new Error('cuota'); e.name = 'QuotaExceededError'; throw e; };
  let r4; try { r4 = T.importar({...sm.DEF(), xp: 123456}); } finally { localStorage.setItem = gs; }
  if (r4 !== false || T.getState() !== st || T.getState().xp !== xp0 || T.getState().mod !== antesMod) errs.push('B4: importar sin poder guardar sustituye el progreso en memoria');
  const tx = (await import(pathToFileURL(path.join(root, 'src/textos.js')))).t;
  if (!tx.copiaNoGuardada) errs.push('B4: falta el texto copiaNoGuardada');
  const cp = JSON.parse(JSON.stringify(st)); if (T.importar(cp) !== true || T.getState() !== cp) errs.push('B4: importar con espacio debe devolver true y sustituir'); T.importar(st);
}

// Subida: antes de subir se baja el remoto y se fusiona (no se pisa lo de otro dispositivo); lo pendiente se marca y se borra al subir.
{
  const st = T.getState(), copia = JSON.parse(JSON.stringify(st));
  let guardado = {v: st.v, xp: 5, done: {remoto1: {acc: 1}}, srs: {}, mod: 1}, gets = 0;
  const fetchAntes = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    const ok = (d, s = 200) => ({ok: s < 300, status: s, text: async () => d == null ? '' : JSON.stringify(d)});
    if (url.includes('/rest/v1/progreso?select')) { gets++; return ok([{estado: guardado}]); }
    if (url.endsWith('/rest/v1/progreso')) { guardado = JSON.parse(o.body).estado; return ok(null, 201); }
    return ok(null, 404);
  };
  T.configurar({url: 'https://x.supabase.co/', anon: 'ANON', espera: 20});
  store['rango.sesion'] = JSON.stringify({access_token: 'T1', refresh_token: 'R1', expires_at: Date.now() + 3600000, user: {id: 'u1', email: 'a@b.es'}});
  st.done.local1 = {acc: 1};
  T.importar(st);  // guarda y programa la subida
  if (store['rango.subirPendiente'] !== '1') errs.push('cuenta: guardar no marca la subida como pendiente');
  await new Promise(r => setTimeout(r, 300));
  if (!gets || !guardado.done.remoto1 || !guardado.done.local1) errs.push('cuenta: la subida programada no baja y fusiona antes de subir');
  if (!T.getState().done.remoto1) errs.push('cuenta: lo bajado no se aplica en local');
  if (store['rango.subirPendiente']) errs.push('cuenta: la marca de subida pendiente no se borra tras subir');
  delete store['rango.sesion']; delete store['rango.subirPendiente']; delete store['rango.dueno'];
  T.importar(copia); T.configurar({url: '', anon: ''}); globalThis.fetch = fetchAntes;
}

// Sincronización: limpieza al cerrar sesión o cambiar de cuenta, refresco de token (único y con fallo) y subida solo si hace falta.
{
  const st = T.getState(), copia = JSON.parse(JSON.stringify(st));
  let guardado = null, posts = 0, refrescos = 0, refrescoEstado = 200, fusion = 0;
  const fetchAntes = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    const ok = (d, s = 200) => ({ok: s < 300, status: s, text: async () => d == null ? '' : JSON.stringify(d)});
    if (url.includes('grant_type=refresh_token')) { refrescos++; await new Promise(r => setTimeout(r, 20)); return refrescoEstado === 200 ? ok({access_token: 'T2', refresh_token: 'R2', expires_in: 3600}) : ok(null, refrescoEstado); }
    if (url.includes('/rest/v1/progreso?select')) { fusion++; return ok(guardado ? [{estado: guardado}] : []); }
    if (url.endsWith('/rest/v1/progreso')) { posts++; guardado = JSON.parse(o.body).estado; return ok(null, 201); }
    if (url.includes('/auth/v1/logout')) return ok(null, 204);
    if (url.includes('/rpc/borrar_cuenta')) return ok(null, 204);
    return ok(null, 404);
  };
  const sesionDe = (id, expira) => JSON.stringify({access_token: 'T1', refresh_token: 'R1', expires_at: expira, user: {id, email: id + '@b.es'}});
  T.configurar({url: 'https://x.supabase.co/', anon: 'ANON', espera: 60000});
  store['rango.sesion'] = sesionDe('u1', Date.now() + 3600000);
  // Sin cambios no se vuelve a subir: la primera sincronización sube (no hay remoto); la segunda no.
  await T.sincronizar(); const p1 = posts;
  await T.sincronizar();
  if (p1 !== 1 || posts !== 1) errs.push('cuenta: se sube sin cambios (POST ' + posts + ')');
  // Un cambio local pendiente sí sube.
  st.xp += 1; T.importar(st);
  await T.sincronizar(); if (posts !== 2) errs.push('cuenta: un cambio local pendiente no se sube');
  // Cerrar sesión limpia lo pendiente: el temporizador no sube nada después y no queda marca.
  st.xp += 1; T.importar(st);
  if (store['rango.subirPendiente'] !== '1') errs.push('cuenta: no queda marca pendiente antes de cerrar');
  await T.cerrarSesion();
  if (store['rango.subirPendiente'] || T.sesion()) errs.push('cuenta: cerrar sesión deja la marca de subida pendiente o la sesión');
  // Tras cerrar, una subida al salir no sube (no está fusionado ni hay sesión).
  const antesP = posts; T.subirAlSalir?.(); await new Promise(r => setTimeout(r, 30));
  if (posts !== antesP) errs.push('cuenta: se sube tras cerrar sesión');
  // Cambio de cuenta confirmado: se reinicia lo fusionado y la marca pendiente.
  store['rango.sesion'] = sesionDe('u1', Date.now() + 3600000);
  await T.sincronizar(); st.xp += 1; T.importar(st);
  const antesU = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => url.includes('/auth/v1/verify') ? {ok: true, status: 200, text: async () => JSON.stringify({access_token: 'T9', refresh_token: 'R9', expires_in: 3600, user: {id: 'u9', email: 'u9@b.es'}})} : antesU(url, o);
  await T.verificarCodigo('u9@b.es', '123456', () => true);
  globalThis.fetch = antesU;
  if (T.sesion().user.id !== 'u9' || store['rango.subirPendiente']) errs.push('cuenta: cambiar de cuenta no limpia la marca de subida pendiente');
  // Refresco concurrente: una sola petición aunque varias llamadas lo pidan a la vez.
  store['rango.sesion'] = sesionDe('u1', Date.now() + 1000);
  refrescos = 0;
  await Promise.all([T.sincronizar(), T.sincronizar().catch(() => {}), T.borrarCuenta()]);
  if (refrescos !== 1) errs.push('cuenta: refresco concurrente lanzó ' + refrescos + ' peticiones');
  // Refresco rechazado (401): se cierra la sesión local sin tocar el progreso.
  store['rango.sesion'] = sesionDe('u1', Date.now() + 1000); refrescoEstado = 401;
  const xpAntes = T.getState().xp;
  let fallo = null; try { await T.sincronizar(); } catch (e) { fallo = e; }
  if (T.sesion() || fallo || T.getState().xp !== xpAntes) errs.push('cuenta: un refresco rechazado no cierra la sesión local o toca el progreso');
  // Un fallo de red (500) en el refresco NO cierra la sesión.
  store['rango.sesion'] = sesionDe('u1', Date.now() + 1000); refrescoEstado = 500;
  try { await T.sincronizar(); } catch (e) {}
  if (!T.sesion()) errs.push('cuenta: un fallo 500 del refresco cierra la sesión');
  delete store['rango.sesion']; delete store['rango.subirPendiente']; delete store['rango.dueno'];
  T.importar(copia); T.configurar({url: '', anon: ''}); globalThis.fetch = fetchAntes;
}

// Varias cuentas en el mismo navegador (C1): el progreso de una no pasa a la siguiente; se recupera al volver.
{
  const st0 = T.getState(), copia = JSON.parse(JSON.stringify(st0));
  const filas = {}, posts = [];
  const fetchAntes = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    const ok = (d, s = 200) => ({ok: s < 300, status: s, text: async () => d == null ? '' : JSON.stringify(d)});
    const m = /user_id=eq\.([\w-]+)/.exec(url);
    if (url.includes('/rest/v1/progreso?select')) return ok(filas[m[1]] ? [{estado: filas[m[1]]}] : []);
    if (url.endsWith('/rest/v1/progreso')) { const b = JSON.parse(o.body); filas[b.user_id] = b.estado; posts.push(b); return ok(null, 201); }
    if (url.includes('/auth/v1/logout')) return ok(null, 204);
    return ok(null, 404);
  };
  const ses = id => JSON.stringify({access_token: 'T' + id, refresh_token: 'R' + id, expires_at: Date.now() + 3600000, user: {id, email: id + '@b.es'}});
  T.configurar({url: 'https://x.supabase.co/', anon: 'ANON', espera: 60000});
  const limpiar = () => { for (const k of Object.keys(store)) if (k.startsWith('rango.v1.aparcado.')) delete store[k]; delete store['rango.dueno']; delete store['rango.sesion']; delete store['rango.subirPendiente']; };
  limpiar();
  // A empieza sin cuenta (sin dueño), entra y sube: se fusiona con lo local como siempre.
  const sa = T.getState(); sa.xp = 4242; sa.done = {a1: {acc: 1}, a2: {acc: 1}};
  T.importar(sa);
  store['rango.sesion'] = ses('uA'); await T.sincronizar();
  if (store['rango.dueno'] !== 'uA' || !filas.uA || filas.uA.xp !== 4242 || !filas.uA.done.a1) errs.push('C1: el progreso sin dueño no se fusiona y sube con la primera cuenta');
  // Cierra sesión: el progreso se queda y sigue siendo de A.
  await T.cerrarSesion();
  if (store['rango.dueno'] !== 'uA' || T.getState().xp !== 4242) errs.push('C1: cerrar sesión borra el progreso o pierde su dueño');
  // B entra: no hereda nada de A.
  store['rango.sesion'] = ses('uB'); await T.sincronizar();
  const fb = filas.uB, sb = T.getState();
  if (!fb || fb.xp === 4242 || fb.done.a1 || fb.done.a2 || Object.keys(fb.done).length) errs.push('C1: la fila de B contiene el progreso de A: ' + JSON.stringify(fb && {xp: fb.xp, done: Object.keys(fb.done)}));
  if (sb.xp === 4242 || sb.done.a1 || store['rango.dueno'] !== 'uB') errs.push('C1: B ve el progreso de A o no es su dueño');
  if (!store['rango.v1.aparcado.uA'] || JSON.parse(store['rango.v1.aparcado.uA']).xp !== 4242) errs.push('C1: el progreso de A no queda aparcado');
  if (filas.uA.xp !== 4242) errs.push('C1: la fila de A cambió al entrar B');
  // B progresa, cierra; A vuelve: recupera lo suyo y no ve nada de B.
  sb.xp = 77; sb.done = {b1: {acc: 1}}; T.importar(sb);
  await T.sincronizar(); await T.cerrarSesion();
  store['rango.sesion'] = ses('uA'); await T.sincronizar();
  const sa2 = T.getState();
  if (sa2.xp !== 4242 || !sa2.done.a1 || !sa2.done.a2 || sa2.done.b1 || store['rango.dueno'] !== 'uA') errs.push('C1: A no recupera su progreso (o ve el de B): ' + JSON.stringify({xp: sa2.xp, done: Object.keys(sa2.done)}));
  if (filas.uA.done.b1 || filas.uA.xp !== 4242) errs.push('C1: la fila de A recibió el progreso de B');
  if (!filas.uB.done.b1 || filas.uB.done.a1) errs.push('C1: la fila de B se mezcló al volver A');
  if (store['rango.v1.aparcado.uA']) errs.push('C1: el progreso aparcado de A no se retira al recuperarlo');
  if (!store['rango.v1.aparcado.uB'] || JSON.parse(store['rango.v1.aparcado.uB']).xp !== 77) errs.push('C1: el progreso de B no queda aparcado al volver A');
  // Sin sesión previa y con progreso de otro dueño, entrar con código pide confirmación y, si se rechaza, no abre sesión.
  await T.cerrarSesion();
  const f1 = globalThis.fetch; globalThis.fetch = async (u, o) => String(u).includes('/auth/v1/verify') ? {ok: true, status: 200, text: async () => JSON.stringify({access_token: 'TC', refresh_token: 'RC', expires_in: 3600, user: {id: 'uC', email: 'c@b.es'}})} : f1(u, o);
  let pregunta = '';
  if ((await T.verificarCodigo('c@b.es', '123456', m => { pregunta = m; return false; })) !== 'rechazado' || T.sesion() || !pregunta.includes('aparte')) errs.push('C1: entrar con progreso local de otra cuenta debe pedir confirmación (y avisar de que queda aparte)');
  globalThis.fetch = f1;
  limpiar(); T.importar(copia); T.configurar({url: '', anon: ''}); globalThis.fetch = fetchAntes;
}

// Límite de tamaño de la subida (M2): un estado de más de ~900 KB no se sube.
{
  const st0 = T.getState(), copia = JSON.parse(JSON.stringify(st0));
  let posts = 0; const fetchAntes = globalThis.fetch, warn = console.warn; let avisos = 0; console.warn = () => { avisos++; };
  globalThis.fetch = async (url, o = {}) => {
    const ok = (d, s = 200) => ({ok: s < 300, status: s, text: async () => d == null ? '' : JSON.stringify(d)});
    if (url.includes('/rest/v1/progreso?select')) return ok([]);
    if (url.endsWith('/rest/v1/progreso')) { posts++; return ok(null, 201); }
    return ok(null, 404);
  };
  T.configurar({url: 'https://x.supabase.co/', anon: 'ANON', espera: 60000});
  store['rango.sesion'] = JSON.stringify({access_token: 'T1', refresh_token: 'R1', expires_at: Date.now() + 3600000, user: {id: 'uG', email: 'g@b.es'}});
  const g = T.getState(); g.stats.ex = {}; for (let i = 0; i < 12000; i++) g.stats.ex['x' + i + '-' + 'y'.repeat(60)] = {n: 1, f: 0, u: 1};
  T.importar(g); await T.sincronizar();
  if (posts !== 0 || !avisos) errs.push('M2: se sube (o no avisa) un estado de más de 900 KB (POST ' + posts + ')');
  console.warn = warn; delete store['rango.sesion']; delete store['rango.dueno']; delete store['rango.subirPendiente'];
  T.importar(copia); T.configurar({url: '', anon: ''}); globalThis.fetch = fetchAntes;
}

// Resultado con siguiente paso: destino del botón principal en varios casos.
{
  const st = T.getState(), guarda = {done: st.done, itin: st.itin, all: st.all, skip: st.skipBasics, track: st.track, guias: st.guias, xp: st.xp, objetivo: st.objetivo};
  st.done = {}; st.itin = null; st.all = false; st.skipBasics = false; st.track = 'basico'; st.objetivo = 'basico';
  const F = T.FLAT, normal = l => l.kind === 'lesson' && !l.unit.caso;
  const L0 = F.find(l => normal(l) && (l.unit.track || 'tecnico') === 'basico');
  const i0 = F.indexOf(L0), N = F[i0 + 1];
  st.done[L0.id] = {acc: 1};
  let r = T.siguientePaso(L0);
  if (!r || r.id !== N.id || r.examen !== (N.kind === 'review')) errs.push('siguiente paso: no apunta a la lección siguiente de la ruta: ' + JSON.stringify(r));
  // Última lección de una unidad: el siguiente es el examen.
  const Lu = F.find((l, i) => normal(l) && F[i + 1] && F[i + 1].kind === 'review' && F[i + 1].unit === l.unit && (l.unit.track || 'tecnico') === 'basico');
  const hechasU = F.filter(l => l.unit === Lu.unit && l.kind === 'lesson'); hechasU.forEach(l => { st.done[l.id] = {acc: 1}; });
  r = T.siguientePaso(Lu);
  if (!r || !r.examen || r.id !== Lu.unit.id + '-rev') errs.push('siguiente paso: tras la última lección de la unidad no propone el examen: ' + JSON.stringify(r));
  // Examen, caso final y siguiente bloqueada: vuelta al inicio.
  if (T.siguientePaso(F.find(l => l.kind === 'review')) !== null) errs.push('siguiente paso: un examen no debe proponer siguiente');
  const Lc = F.filter(l => l.unit.caso && l.kind === 'lesson')[0];
  if (T.siguientePaso(Lc) !== null) errs.push('siguiente paso: un caso final no debe proponer siguiente');
  // Siguiente bloqueada (la lección no está hecha, así que la siguiente sigue cerrada).
  st.done = {};
  if (T.siguientePaso(L0) !== null) errs.push('siguiente paso: propone una lección bloqueada');
  // Ruta avanzada cerrada: la siguiente está bloqueada y no se propone.
  const A = F.find(l => normal(l) && (l.unit.track || 'tecnico') === 'tecnico');
  st.done = {};
  if (T.siguientePaso(A) !== null) errs.push('siguiente paso: propone una lección de una ruta cerrada o bloqueada');
  // Itinerario activo: el siguiente paso es el del itinerario.
  st.done = {f1a: {acc: 1}}; st.itin = 'compra';
  r = T.siguientePaso(F.find(l => l.id === 'f1a'));
  if (!r || r.id !== 'f2a') errs.push('siguiente paso: no sigue el itinerario activo: ' + JSON.stringify(r));
  for (const id of T.ITINERARIOS.find(x => x.id === 'compra').pasos) st.done[id] = {acc: 1};
  if (T.siguientePaso(F.find(l => l.id === 'zt2')) !== null) errs.push('siguiente paso: itinerario terminado debe volver al inicio');
  // Resultado real: botón principal «Siguiente lección», «Volver al inicio» aparte, y el botón abre la lección.
  st.itin = null; st.done = {}; st.track = 'basico';
  const {ses: sesUi} = await import(pathToFileURL(path.join(root, 'src/ui.js')).href);
  const dia0 = {day: st.day, dayXp: st.dayXp, last: st.last, streak: st.streak, xp: st.xp, meta: st.meta};
  st.day = null; st.dayXp = 0; st.last = null; st.streak = 0; sesUi.anim = null;
  T.startRun(L0);
  let g = 0; while (g++ < 30 && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
  const h = T.resultHTML();
  // Hitos: primera lección del día sin fallos = perfecta, cruza la meta (si da XP de sobra), racha nueva y su unidad aún no está completa.
  { const r1 = sesUi.lastRes;
    if (r1.perfecta !== true || r1.meta !== (r1.xp >= st.meta) || r1.rachaNueva !== true || r1.unidadHecha !== false) errs.push('hitos: lección perfecta del día mal calculada: ' + JSON.stringify(r1));
    if (!h.includes('class="hitos"') || !h.includes('Lección perfecta') || !h.includes('Empiezas una racha') || (h.match(/btn primary/g) || []).length !== 1) errs.push('hitos: el resultado no muestra sus líneas o añade un segundo botón principal');
    if (r1.meta && !h.includes('Meta diaria cumplida')) errs.push('hitos: falta la línea de la meta diaria');
    if (h.includes('velas-sube') || sesUi.anim.hecho !== L0.id || sesUi.anim.xpDe !== dia0.xp) errs.push('hitos: sin movimiento no deben salir velas, y el inicio debe guardar la vela hecha y el XP anterior: ' + JSON.stringify(sesUi.anim)); }
  if (T.getView() !== 'result' || !/data-act="siguiente" data-id="[^"]+">(Siguiente: [^<]+)</.test(h) || !h.includes('btn ghost" data-act="home">Volver al inicio') || (h.match(/btn primary/g) || []).length !== 1) errs.push('el resultado no ofrece «Siguiente lección» como único botón principal');
  T.act('siguiente', {id: N.id});
  if (!['lesson', 'guia'].includes(T.getView())) errs.push('«Siguiente lección» no abre la lección siguiente');
  // Itinerario activo con ABIERTO=false: «Siguiente lección» abre el paso del itinerario aunque su ruta lo tenga bloqueado.
  st.itin = 'cartera'; st.done = {}; st.track = 'basico';
  if (T.statuses().bb1 !== 'locked') errs.push('itinerario: se esperaba bb1 bloqueada con ba1 sin hacer en una cuenta nueva');
  T.startRun(F.find(l => l.id === 'ba1')); g = 0;
  while (g++ < 30 && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
  if (!sesUi.lastRes || !sesUi.lastRes.sig || sesUi.lastRes.sig.id !== 'bb1' || sesUi.lastRes.sig.itin !== true) errs.push('itinerario: el resultado de ba1 no propone bb1 como paso del itinerario: ' + JSON.stringify(sesUi.lastRes && sesUi.lastRes.sig));
  else {
    T.act('siguiente', {id: 'bb1'});
    if (!['lesson', 'guia'].includes(T.getView()) || (T.getView() === 'lesson' && T.getRun().L.id !== 'bb1')) errs.push('itinerario: «Siguiente lección» no abre bb1 con ABIERTO=false (' + T.getView() + ')');
  }
  st.itin = null; st.done = {[L0.id]: {acc: 1}}; T.goHome();
  // Repaso del día y reto: «Continuar» al inicio.
  st.done = {[L0.id]: {acc: 1}}; st.srs = {}; T.startReto();
  g = 0; while (g++ < 5 && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
  if (T.getView() === 'result') { const hr = T.resultHTML(); if (!hr.includes('data-act="home">Continuar') || hr.includes('Volver al inicio') || hr.includes('data-act="siguiente"') || hr.includes('data-act="practica"') || hr.includes('data-act="srs"')) errs.push('el reto debe terminar solo con «Continuar»'); }
  // Segunda lección del mismo día con un fallo a la primera: ni perfecta, ni meta (ya cruzada), ni racha nueva. Si completa su unidad, lo marca.
  st.done = {}; T.startRun(L0);
  let primera = true; g = 0;
  while (g++ < 30 && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; give(ex, primera ? wrong(ex) : right(ex)); primera = false; T.check(); T.next(); }
  { const r2 = sesUi.lastRes;
    if (T.getView() !== 'result' || r2.perfecta !== false || r2.meta !== false || r2.rachaNueva !== false || r2.unidadHecha !== false) errs.push('hitos: segunda lección con fallo mal calculada: ' + JSON.stringify(r2)); }
  st.done = {}; for (const l of F.filter(l => l.unit === L0.unit && l !== L0)) st.done[l.id] = {acc: 1};
  T.startRun(L0); g = 0;
  while (g++ < 30 && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
  if (sesUi.lastRes.unidadHecha !== true || !T.resultHTML().includes('Unidad completada')) errs.push('hitos: la última lección pendiente de la unidad no marca «unidad completada»');
  T.startRun(L0); g = 0;  // repetirla (ya hecha) no vuelve a celebrar la unidad
  while (g++ < 30 && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
  if (sesUi.lastRes.unidadHecha !== false) errs.push('hitos: repetir una lección ya hecha celebra de nuevo la unidad');
  Object.assign(st, dia0); sesUi.anim = null;
  Object.assign(st, {done: guarda.done, itin: guarda.itin, all: guarda.all, skipBasics: guarda.skip, track: guarda.track, guias: guarda.guias, xp: guarda.xp, objetivo: guarda.objetivo});
  T.act('home');
}
// Pista al fallar un cálculo: heurísticas y casos sin pista.
{
  const {pista} = await import(pathToFileURL(path.join(root, 'src/exercises/num.js')).href);
  const {t} = await import(pathToFileURL(path.join(root, 'src/textos.js')).href);
  const caso = (ex, val, esperada, nombre) => { const p = pista(ex, val); if (p !== esperada) errs.push(`pista (${nombre}): «${val}» da «${p}»`); };
  caso({a: 5, tol: 0.05}, '0,05', t.pistaDecimal, '5 % escrito como 0,05');
  caso({a: 0.05, tol: 0.0005}, '5', t.pistaDecimal, '0,05 escrito como 5');
  caso({a: 7.36, tol: 0.005}, '7,4', t.pistaRedondeo, 'redondeo');
  caso({a: 7.36, tol: 0.005}, '7,32', t.pistaRedondeo, 'decimales');
  caso({a: 1.06, tol: 0.005}, '1060', t.pistaMiles, 'factor 1000');
  caso({a: 1060, tol: 0.5}, '1,06', t.pistaMiles, 'factor 1000 al revés');
  caso({a: 7.36, tol: 0.005}, '42', '', 'sin pista');
  caso({a: 4, unit: '€', tol: 0.005, q: 'Comisión del 0,1 %'}, '40', t.pistaDiez(true), 'factor 10 con %');
  caso({a: 4, unit: '€', tol: 0.005, q: 'Comisión del 0,1 %'}, '0,4', t.pistaDiez(true), 'factor 10 al revés con %');
  caso({a: 120, unit: '€', tol: 0.5, q: 'Cuota'}, '12', t.pistaDiez(false), 'factor 10 sin %');
  caso({a: 0.05, tol: 0.005, q: 'x'}, '0,005', t.pistaRedondeo, 'a pequeño: manda el redondeo');
  caso({a: 0, tol: 0.005, q: 'x'}, '0', '', 'a = 0 sin pista de factor 10');
  caso({a: 0.5, tol: 0.005}, '0,01', '', 'tol escalada: 0,01 no es 0,5 ÷ 100');
  caso({a: 450, unit: '€', tol: 0.5}, '4,5', '', 'sin pista de porcentaje en euros');
  caso({a: 5, unit: '%', tol: 0.05}, '0,05', t.pistaDecimal, 'porcentaje con unidad %');
  caso({a: 7.36}, 'abc', '', 'texto no numérico');
  caso({a: 7.36}, '', '', 'vacío');
  caso({a: 0, tol: 0.005}, '3', '', 'respuesta 0');
  caso({a: 4, tol: 0.5}, '4,3', '', 'dentro de la tolerancia no se pide pista (la comprueba correct)');
  caso({a: 7.36, tol: 0.005}, '-7,36', t.pistaSigno, 'valor absoluto correcto con signo menos');
  caso({a: 7.36, tol: 0.005}, '\u22127,36', t.pistaSigno, 'signo menos tipográfico (U+2212)');
  caso({a: 7.36, tol: 0.005}, '-3', '', 'negativo sin relación con la respuesta');
  { const {evaluar, formatear} = await import(pathToFileURL(path.join(root, 'src/exercises/num.js')).href);
    const v = (x) => { const r = evaluar(x); return r.ok ? r.valor : r.error; };
    const casos = [['2+3×4', 14], ['(2+3)×4', 20], ['10−4−3', 3], ['100÷4÷5', 5], ['2×3+4×5', 26], ['1,5+2,25', 3.75], ['1.5*2', 3], ['−3+5', 2], ['-(2+3)', -5], ['2×−3', -6], ['--4', 4], ['+7', 7], ['((1+2))×3', 9], ['.5+,5', 1], ['5÷0', 'div0'], ['1÷(2−2)', 'div0'], ['', 'vacio'], ['2+', 'sintaxis'], ['(2+3', 'sintaxis'], ['2+3)', 'sintaxis'], ['1,2,3', 'sintaxis'], ['abc', 'sintaxis'], ['2 3', 23], ['alert(1)', 'sintaxis'], ['×3', 'sintaxis'], ['()', 'sintaxis']];
    for (const [x, esp] of casos) { const r = v(x); if (typeof esp === 'number' ? Math.abs(r - esp) > 1e-9 : r !== esp) errs.push(`calculadora: «${x}» da ${r} y debería dar ${esp}`); }
    if (formatear(evaluar('0,1+0,2').valor) !== '0,3' || formatear(10 / 3) !== '3,3333' || formatear(-2.5) !== '-2,5' || formatear(1234) !== '1234' || formatear(-0.00001) !== '0' || formatear(2.00004) !== '2') errs.push('calculadora: formatear no redondea a 4 decimales sin ceros sobrantes');
    const {parseNum: pn} = await import(pathToFileURL(path.join(root, 'src/util.js')).href);
    if (pn(formatear(-12.5)) !== -12.5 || pn(formatear(7 / 8)) !== 0.875) errs.push('calculadora: el resultado formateado no se lee con parseNum'); }
  // Calculadora: «=» deja el resultado como operación y se sigue desde él.
  { const {default: NUM} = await import(pathToFileURL(path.join(root, 'src/exercises/num.js')).href);
    const run = {calc: {ex: {}, open: true, expr: '', res: null, err: '', fresco: false}};
    const tk = (...ks) => ks.forEach(k => NUM.calcKey({key: k, target: {closest: () => null}}, run));
    const E = () => run.calc.expr;
    tk('1', '0', '0', '*', '1', '5', 'Enter');
    if (E() !== '1500') errs.push('calculadora: «100×15» y «=» debe dejar 1500 y deja «' + E() + '»');
    tk('/', '1', '0', '0', 'Enter');
    if (E() !== '15') errs.push('calculadora: 1500 ÷ 100 = debe dejar 15 y deja «' + E() + '»');
    tk('3');
    if (E() !== '3') errs.push('calculadora: un dígito tras «=» debe empezar una operación nueva');
    tk('Enter', '+');
    if (E() !== '3+') errs.push('calculadora: tras «=» un operador continúa desde el resultado');
    tk('Enter');
    if (E() !== '3+' || run.calc.fresco) errs.push('calculadora: «=» con expresión inválida no debe cambiar nada');
    tk('C', '2', '−', '5', 'Enter');
    if (E() !== '-3') errs.push('calculadora: 2−5 debe dejar -3 y deja «' + E() + '»');
    tk('×', '2', ',', '5', 'Enter');
    if (E() !== '-7,5') errs.push('calculadora: -3 × 2,5 debe dejar -7,5 y deja «' + E() + '»');
    tk('Backspace');
    if (E() !== '-7,') errs.push('calculadora: ⌫ tras «=» borra sobre el resultado');
    tk('C', '1', '/', '3', 'Enter', '*', '3', '0', '0', 'Enter');
    if (E() !== '100') errs.push('calculadora: «1÷3 = ×300 =» debe dar 100 y da «' + E() + '»');
    tk('C', '1', '/', '3', '0', '0', '0', '0', 'Enter');
    if (E() !== '0') errs.push('calculadora: 1÷30000 se muestra «' + E() + '»');
    tk('*', '3', '0', '0', '0', '0', 'Enter');
    if (E() !== '1') errs.push('calculadora: «1÷30000 = ×30000 =» debe dar 1 y da «' + E() + '»');
    tk('C', '1', '0', 'Enter', '(');
    if (E() !== '(') errs.push('calculadora: «(» tras «=» empieza una operación nueva'); }
  { const {parseNum} = await import(pathToFileURL(path.join(root, 'src/util.js')).href);
    if (parseNum('\u22125,5') !== -5.5 || parseNum('-5,5') !== -5.5 || parseNum('5,5') !== 5.5) errs.push('parseNum: no acepta el signo menos U+2212'); }
  for (const k of ['pistaDecimal', 'pistaRedondeo', 'pistaMiles']) if (/\b7,36\b|\b4\b/.test(t[k])) errs.push('la pista revela la respuesta: ' + k);
  for (const v of [true, false]) if (/\b7,36\b|\b4\b/.test(t.pistaDiez(v))) errs.push('la pista revela la respuesta: pistaDiez(' + v + ')');
  // En la pantalla: antes del «why».
  const ex = {id: 'x-1', t: 'num', q: 'Pregunta de prueba', unit: '%', a: 5, tol: 0.05, why: 'PORQUE-XYZ'};
  T.startRun({id: 'p', kind: 'lesson', title: 'p', unit: {n: 1, id: 'p', title: 'p'}, ex: [ex], casos: []});
  T.setVal('0,05'); T.check();
  const h = app.innerHTML;
  if (!h.includes('0,05 es un 5 %') || h.indexOf('0,05 es un 5 %') > h.indexOf('PORQUE-XYZ')) errs.push('la pista no se muestra antes de la explicación');
  T.act('quit');
}
// Semana de actividad: XP por día (S.diasXp), poda a 60 días, saneado, fusión por máximo y fila de siete velas.
{
  const E = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
  const {fusionar} = await import(pathToFileURL(path.join(root, 'src/sync.js')).href);
  const {semanaHTML} = await import(pathToFileURL(path.join(root, 'src/views/semana.js')).href);
  const {addDays, today} = await import(pathToFileURL(path.join(root, 'src/util.js')).href);
  const st = T.getState(), g = {xp: st.xp, day: st.day, dayXp: st.dayXp, diasXp: st.diasXp, meta: st.meta};
  st.diasXp = {}; st.day = null; st.dayXp = 0;
  const hoy = today();
  E.sumarXp(10); E.sumarXp(20);
  if (st.diasXp[hoy] !== 30 || st.dayXp !== 30) errs.push('semana: sumarXp no acumula el XP del día (' + JSON.stringify(st.diasXp) + ')');
  E.sumarXp(5, '2026-01-02'); E.sumarXp(7, '2026-01-02');
  if (st.diasXp['2026-01-02'] !== 12 || st.day !== '2026-01-02' || st.dayXp !== 12) errs.push('semana: sumarXp con otra fecha no separa los días');
  // Poda: al sumar hoy se descartan los días de hace más de 60 días y se conservan los de los últimos 60.
  st.diasXp = {[addDays(-59)]: 5, [addDays(-60)]: 6, [addDays(-200)]: 7}; st.day = null;
  E.sumarXp(10);
  if (st.diasXp[addDays(-60)] || st.diasXp[addDays(-200)] || st.diasXp[addDays(-59)] !== 5 || st.diasXp[hoy] !== 10) errs.push('semana: la poda a 60 días falla ' + JSON.stringify(st.diasXp));
  // Saneado: basura fuera, enteros 0..10000, fechas reales y como mucho 60 días.
  const l = E.diasLimpios({'2026-02-31': 5, 'x': 5, '2026-03-01': -1, '2026-03-02': 1.5, '2026-03-03': 10001, '2026-03-04': '9', '2026-03-05': 0, '2026-03-06': 10000, __proto__: {a: 1}, constructor: 3});
  if (JSON.stringify(l) !== '{"2026-03-05":0,"2026-03-06":10000}') errs.push('semana: diasLimpios no sanea ' + JSON.stringify(l));
  if (JSON.stringify(E.diasLimpios([1, 2])) !== '{}' || JSON.stringify(E.diasLimpios(null)) !== '{}' || JSON.stringify(E.diasLimpios('2026-03-05')) !== '{}') errs.push('semana: diasLimpios acepta lo que no es un objeto');
  const muchos = Object.fromEntries(Array.from({length: 90}, (_, i) => [new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), i + 1]));
  const lm = E.diasLimpios(muchos), ks = Object.keys(lm);
  if (ks.length !== 60 || ks[0] !== '2026-01-31' || lm['2026-03-31'] !== 90) errs.push('semana: diasLimpios no se queda con los 60 días más recientes (' + ks.length + ')');
  // Una copia con basura se sanea al leerla y el campo viaja en la copia exportada.
  const cp = E.leerCopia(JSON.stringify({app: 'rango', fecha: '2026-11-01', estado: {xp: 5, done: {}, diasXp: {'2026-11-01': 40, 'malo': 9, '2026-11-02': -4}}}));
  if (!cp || JSON.stringify(cp.estado.diasXp) !== '{"2026-11-01":40}') errs.push('semana: la copia no sanea diasXp');
  if (E.leerCopia(JSON.stringify({app: 'rango', estado: {xp: 5, done: {}, diasXp: [1]}})) !== null) errs.push('semana: una copia con diasXp que no es un objeto se acepta');
  st.diasXp = {[hoy]: 12}; if (JSON.parse(E.exportar()).estado.diasXp[hoy] !== 12) errs.push('semana: la copia exportada no lleva diasXp');
  // Fusión: el mayor de cada día, y se unen los días de los dos estados.
  const fu = fusionar({xp: 1, mod: 5, diasXp: {'2026-11-02': 10, '2026-11-03': 50}}, {xp: 1, mod: 3, diasXp: {'2026-11-02': 30, '2026-11-04': 5}});
  if (JSON.stringify(fu.diasXp) !== '{"2026-11-02":30,"2026-11-03":50,"2026-11-04":5}') errs.push('semana: fusión por máximo ' + JSON.stringify(fu.diasXp));
  if (JSON.stringify(fusionar({xp: 1}, {xp: 1}).diasXp) !== '{}') errs.push('semana: fusión sin diasXp');
  // Semana de lunes a domingo: el miércoles 2026-12-02, lunes 11-30 y domingo 12-06.
  const sem = E.semanaXp(new Date(2026, 11, 2, 12), {'2026-11-30': 40, '2026-12-01': 10, '2026-12-02': 0, '2026-12-05': 99}, 40);
  if (sem.length !== 7 || sem[0].fecha !== '2026-11-30' || sem[6].fecha !== '2026-12-06' || sem.map(d => d.estado).join() !== 'meta,practica,vacio,vacio,vacio,meta,vacio' || sem.filter(d => d.hoy).length !== 1 || !sem[2].hoy || !sem[3].futuro || sem[1].futuro) errs.push('semana: semanaXp mal calculada ' + JSON.stringify(sem.map(d => d.estado)));
  const dom = E.semanaXp(new Date(2026, 11, 6, 12), {}, 40);
  if (dom[0].fecha !== '2026-11-30' || !dom[6].hoy || dom.some(d => d.futuro)) errs.push('semana: el domingo debe cerrar la semana');
  // Render: con días vacíos y por venir, sin romper; con nombre accesible y resumen; versión mínima sin texto.
  st.meta = 40; st.diasXp = {};
  const dias7 = E.semanaXp(new Date());
  st.diasXp = {[dias7[0].fecha]: 50, [dias7[1].fecha]: 10};
  const f = semanaHTML();
  if ((f.match(/class="sd /g) || []).length !== 7 || !/role="img" aria-label="Esta semana: 60 XP y 2 días con práctica/.test(f) || !f.includes('Esta semana: 60 XP · 2 días con práctica') || !/class="sd meta/.test(f) || !/class="sd practica/.test(f) || !/class="sd vacio|class="sd futuro/.test(f) || (f.match(/class="sd [a-z]+ es-hoy"/g) || []).length !== 1) errs.push('semana: la fila completa no se pinta bien: ' + f.slice(0, 300));
  const mi = semanaHTML({mini: true});
  if ((mi.match(/class="sd /g) || []).length !== 7 || mi.includes('<b>') || mi.includes('semana-res') || !mi.includes('role="img"')) errs.push('semana: la fila mínima lleva texto o no tiene nombre accesible');
  st.diasXp = {}; st.meta = g.meta;
  const vacia = semanaHTML();
  if (!vacia.includes('0 XP y 0 días con práctica') || /class="sd (meta|practica)/.test(vacia)) errs.push('semana: la fila sin XP no se pinta como doji');
  // Inicio: la fila mínima sale solo con XP y no añade botones.
  const b0 = {track: st.track, objetivo: st.objetivo, xp: st.xp}; st.track = 'basico'; st.objetivo = 'basico';
  st.xp = 0; if (T.homeHTML().includes('class="semana mini"')) errs.push('semana: la fila mínima sale sin XP');
  const ayer = new Date(hoy + 'T12:00:00'); ayer.setDate(ayer.getDate() - 1); const ayerS = ayer.toISOString().slice(0, 10);
  st.xp = 60; st.diasXp = {[hoy]: 10}; if (T.homeHTML().includes('class="semana mini"')) errs.push('semana: la fila mínima no debe salir con un solo día con XP');
  st.diasXp = {[hoy]: 10, [ayerS]: 10}; const hi = T.homeHTML();
  if (!hi.includes('class="semana mini"') || hi.indexOf('class="goal"') > hi.indexOf('class="semana mini"')) errs.push('semana: la fila mínima no sale bajo la meta de «Hoy»');
  Object.assign(st, b0);
  Object.assign(st, {xp: g.xp, day: g.day, dayXp: g.dayXp, diasXp: g.diasXp, meta: g.meta});
}
// Aviso para guardar el progreso: condiciones y efectos.
{
  const {respaldoPendiente, limpiarEscalares, DEF} = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
  const {addDays} = await import(pathToFileURL(path.join(root, 'src/util.js')).href);
  const st = T.getState(), guarda = {done: st.done, respaldo: st.respaldo, track: st.track, objetivo: st.objetivo, itin: st.itin};
  // Con ids inexistentes no hay reto del día: «Hoy» queda en menos de 3 filas y el aviso de copia puede salir (con 3 filas o más no sale).
  const lec = n => Object.fromEntries(Array.from({length: n}, (_, i) => ['zz' + i, {acc: 1}]));
  const lecReales = n => Object.fromEntries(T.FLAT.slice(0, n).map(l => [l.id, {acc: 1}]));
  st.track = 'basico'; st.objetivo = 'basico'; st.itin = null; st.srs = {};
  const leidas0 = st.leidas; st.leidas = Object.fromEntries(T.FLAT.map(l => [l.unit.id, '2026-01-01']));  // sin la fila de teoría de «Hoy»
  const aviso = () => T.homeHTML().includes('data-act="norespaldo"');
  st.done = lec(2); st.respaldo = {fecha: null, n: 0, oculto: null};
  if (respaldoPendiente(false) || aviso()) errs.push('aviso de copia con menos de 3 lecciones');
  st.done = lec(3);
  if (!respaldoPendiente(false) || !aviso()) errs.push('no hay aviso de copia con 3 lecciones, sin cuenta ni copia');
  const hh = T.homeHTML();
  if (!hh.includes('Guarda tu progreso') || !hh.includes('data-act="exportar">Descargar copia') || !hh.includes('Ahora no')) errs.push('el aviso de copia no tiene sus textos y botones');
  if (hh.includes('Crear cuenta')) errs.push('el aviso de copia ofrece crear cuenta con las cuentas desactivadas');
  if (respaldoPendiente(true)) errs.push('aviso de copia con sesión de cuenta');
  // Un solo botón principal: «Continuar» en «Hoy» (hay progreso); el aviso de copia, debajo de «Hoy», siempre es secundario.
  { const xp = st.xp, reto = st.reto, hechas = st.done; st.reto = null;
    const u0 = T.FLAT.find(l => l.kind === 'lesson'), otra = T.FLAT.find(l => l.kind === 'lesson' && l.unit.track === 'personal');
    st.done = lec(3);
    st.xp = 0; st.srs = {}; const solo = T.homeHTML();
    if (!/class="btn ghost" data-act="exportar"/.test(solo) || (solo.match(/class="btn primary"/g) || []).length !== 1 || !/class="btn primary" data-act="open"/.test(solo)) errs.push('el aviso de copia no es secundario o «Continuar» no es el único botón principal');
    if (solo.indexOf('class="hoy"') > solo.indexOf('class="respaldo-fila"')) errs.push('el aviso de copia no va debajo de «Hoy»');
    st.xp = 50; st.done = lecReales(3); const con = T.homeHTML();
    if (!con.includes('data-act="reto"') || !/class="btn line" data-act="reto"/.test(con) || (con.match(/class="btn primary"/g) || []).length !== 1 || !/class="hoy-row cont"[\s\S]*class="btn primary" data-act="open"/.test(con)) errs.push('con el reto pendiente, el inicio no tiene «Continuar» como único botón principal');
    st.xp = xp; st.reto = reto; st.done = hechas; }
  // «Hoy» con 3 filas o más (reto, Mercado de la semana…): el aviso de copia sale igual (no depende de las filas de «Hoy»).
  { const xp = st.xp, hechas = st.done; st.xp = 50; st.done = lecReales(3);
    const h3 = T.homeHTML(), filas = (h3.match(/class="hoy-row /g) || []).length;
    if (filas < 3) errs.push('el test del aviso de copia necesita «Hoy» con 3 filas o más (hay ' + filas + ')');
    else if (!h3.includes('data-act="norespaldo"') || h3.indexOf('class="hoy"') > h3.indexOf('class="respaldo-fila"')) errs.push('el aviso de copia no sale debajo de «Hoy» con 3 filas o más');
    st.xp = xp; st.done = hechas; }
  // «Hoy» plegable: «Más para hoy (N)» solo si quedarían 2 filas o más ocultas; con una sola de sobra, se ve sin plegar.
  { const xp = st.xp, hechas = st.done; st.xp = 50; st.done = lecReales(3);
    const h4 = T.homeHTML(), filas = (h4.match(/class="hoy-row /g) || []).length, vis = (h4.split('id="hoy-mas"')[0].match(/class="hoy-row /g) || []).length;
    if (filas >= 5 && (!/id="hoy-mas" hidden/.test(h4) || !/class="btn ghost hoy-toggle" data-act="hoymas" aria-expanded="false"/.test(h4) || vis !== 3 || !h4.includes(`data-n="${filas - 3}"`))) errs.push('«Hoy» no pliega las filas de cinco o más');
    if (filas <= 4 && h4.includes('hoy-toggle')) errs.push('«Hoy» ofrece plegar con cuatro filas o menos (' + filas + ')');
    st.xp = xp; st.done = hechas; }
  // Vela del resultado: el relleno crece con la precisión y el ✓ solo con precisión completa.
  { const {glyph} = await import(pathToFileURL(path.join(root, 'src/charts.js')).href);
    const alto = g => +(g.match(/class="rel"[^>]*height="([\d.]+)"/) || [0, 0])[1];
    if (!(alto(glyph('done', 0.5)) < alto(glyph('done', 0.8)) && alto(glyph('done', 0.8)) < alto(glyph('done', 1)))) errs.push('la vela no distingue 50 %, 80 % y 100 %');
    if (glyph('done', 0.8).includes('class="ck"') || !glyph('done', 1).includes('class="ck"')) errs.push('el ✓ de la vela solo debe salir con precisión completa'); }
  T.act('norespaldo');
  if (st.respaldo.oculto !== addDays(0) || respaldoPendiente(false) || aviso()) errs.push('«Ahora no» no oculta el aviso');
  st.respaldo = {fecha: null, n: 0, oculto: addDays(-31)};
  if (!respaldoPendiente(false)) errs.push('el aviso no vuelve a los 30 días de «Ahora no»');
  // Descargar copia (exportar) cuenta como copia hecha.
  st.respaldo = {fecha: null, n: 0, oculto: null};
  const lastDoc = globalThis.document; globalThis.URL.createObjectURL ??= () => 'blob:x'; globalThis.URL.revokeObjectURL ??= () => {};
  const mk = () => ({href: '', download: '', click(){}, remove(){}});
  def('document', {...lastDoc, createElement: mk, body: {appendChild(){}}});
  T.act('exportar');
  def('document', lastDoc);
  if (st.respaldo.fecha !== addDays(0) || st.respaldo.n !== 3 || respaldoPendiente(false)) errs.push('exportar no cuenta como copia hecha');
  st.leidas = leidas0;
  // Copia antigua: vuelve si pasaron más de 60 días y hay lecciones nuevas.
  st.respaldo = {fecha: addDays(-61), n: 3, oculto: null};
  if (respaldoPendiente(false)) errs.push('el aviso vuelve sin lecciones nuevas');
  st.done = lec(4);
  if (!respaldoPendiente(false)) errs.push('el aviso no vuelve con copia de más de 60 días y lecciones nuevas');
  st.respaldo = {fecha: addDays(-30), n: 3, oculto: null};
  if (respaldoPendiente(false)) errs.push('el aviso vuelve con una copia de menos de 60 días');
  // Prioridad más baja: la pantalla de objetivo y la prueba de nivel van antes.
  st.respaldo = {fecha: null, n: 0, oculto: null}; st.objetivo = null; st.done = {};
  if (aviso()) errs.push('el aviso de copia aparece sin lecciones');
  // Saneado.
  const bien = limpiarEscalares({...DEF(), respaldo: {fecha: '2026-01-02', n: 4, oculto: '2026-02-03'}}).respaldo;
  if (bien.fecha !== '2026-01-02' || bien.n !== 4 || bien.oculto !== '2026-02-03') errs.push('limpiarEscalares estropea respaldo válido');
  for (const v of [null, 'x', [], {fecha: '<b>', n: -1, oculto: 5}]) { const r = limpiarEscalares({...DEF(), respaldo: v}).respaldo; if (r.fecha !== null || r.n !== 0 || r.oculto !== null) errs.push('limpiarEscalares no sanea respaldo = ' + JSON.stringify(v)); }
  if (!DEF().respaldo || DEF().respaldo.fecha !== null) errs.push('DEF() sin respaldo');
  Object.assign(st, guarda); T.act('home');
}

// Refuerzo y sonido: textos, preferencia por defecto y módulo precargado.
{
  const src = fs.readFileSync(path.join(root, 'src/textos.js'), 'utf8');
  for (const k of ['animoOk', 'animoRacha', 'animoFallo', 'sonidos', 'sonidosNota']) if (!new RegExp('\\b' + k + ':').test(src)) errs.push('textos: falta ' + k);
  if (T.getState().sonido !== true) errs.push('S.sonido no es true por defecto');
  if (!pre.includes('src/sonido.js')) errs.push('src/sonido.js no está en PRECACHE');
}

// Figuras con datos degenerados y saneado de S.sonido.
{
  const {figuraSVG} = await import(pathToFileURL(path.join(root, 'src/figuras.js')));
  const malo = svg => /NaN|Infinity|height="-/.test(svg);
  const casosFig = {
    'barras vacías': {type: 'barras', barras: [], alt: 'x'},
    'barras a cero': {type: 'barras', barras: [{texto: 'a', valor: 0}, {texto: 'b', segmentos: [{valor: 0}]}], alt: 'x'},
    'barras negativas': {type: 'barras', barras: [{texto: 'a', valor: -5}, {texto: 'b', valor: 10}], alt: 'x'},
    'curvas con un punto': {type: 'curvas', series: [{data: [5], texto: 's'}], zonas: [{i1: 0, i2: 0, texto: 'z'}], alt: 'x'},
    'curvas con x irregular': {type: 'curvas', series: [{data: [1, 2, 3, 4]}], x: [0, 0, 1, 10], zonas: [{i1: 1, i2: 2, texto: 'z'}], alt: 'x'},
    'curvas con x iguales': {type: 'curvas', series: [{data: [1, 2]}], x: [3, 3], alt: 'x'},
  };
  for (const [k, f] of Object.entries(casosFig)) { let svg; try { svg = figuraSVG(f); } catch (e) { errs.push('figura ' + k + ': lanza ' + e.message); continue; } if (malo(svg)) errs.push('figura ' + k + ': SVG con NaN, Infinity o alturas negativas'); }
  const {limpiarEscalares, DEF} = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
  for (const v of ['false', 0, null, undefined]) if (limpiarEscalares({...DEF(), sonido: v}).sonido !== true) errs.push('limpiarEscalares no sanea sonido = ' + String(v));
  if (limpiarEscalares({...DEF(), sonido: false}).sonido !== false) errs.push('limpiarEscalares cambia sonido = false');
}

// Estadísticas: un solo botón principal, interruptor de sonidos y meta con un solo botón activo.
{
  const {ses} = await import(pathToFileURL(path.join(root, 'src/ui.js')).href);
  const st = T.getState(), antes = {ex: st.stats.ex, sonido: st.sonido, meta: st.meta}, copiaAntes = ses.copia;
  const pr = h => (h.match(/class="btn primary"/g) || []).length;
  const vista = () => { T.openStats(); return app.innerHTML; };
  st.stats.ex = {}; ses.copia = null;
  let h = vista();
  if (pr(h) !== 0) errs.push('estadísticas sin puntos débiles: no debe haber botón principal (' + pr(h) + ')');
  const id = Object.keys(antes.ex)[0] || [...(await import(pathToFileURL(path.join(root, 'src/content.js')).href)).EXBYID.keys()][0];
  st.stats.ex = {[id]: {n: 2, f: 2, u: 0}};
  h = vista();
  if (pr(h) !== 1 || !/class="btn primary" data-act="weak"/.test(h)) errs.push('estadísticas con puntos débiles: el único principal debe ser «Practicar»');
  ses.copia = {resumen: {fecha: '2026-01-01', xp: 1, lecciones: 1}};
  h = vista();
  if (pr(h) !== 1 || !/class="btn primary" data-act="impok"/.test(h)) errs.push('estadísticas con copia: el único principal debe ser «Sustituir»');
  ses.copia = null;
  for (const v of [true, false]) {
    st.sonido = v; h = vista();
    if (!new RegExp('class="switch" role="switch" data-act="sonido" aria-checked="' + v + '"').test(h)) errs.push('sonidos: el interruptor no refleja S.sonido = ' + v);
  }
  for (const m of [20, 40, 80]) {
    st.meta = m; h = vista();
    if ((h.match(/data-act="meta"[^>]*aria-pressed="true"/g) || []).length !== 1 || !new RegExp('data-m="' + m + '" aria-pressed="true"').test(h) || /data-act="meta"[^>]*primary/.test(h)) errs.push('meta: debe haber exactamente un botón activo (' + m + ')');
  }
  st.stats.ex = antes.ex; st.sonido = antes.sonido; st.meta = antes.meta; ses.copia = copiaAntes; T.goHome();
}

// Destrezas en estadísticas y recordatorio .ics.
{
  const {destrezasStats, flojos, icsRecordatorio, DESTREZAS} = await import(pathToFileURL(path.join(root, 'src/views/stats.js')).href);
  const {EXBYID} = await import(pathToFileURL(path.join(root, 'src/content.js')).href);
  const {limpiarEscalares, DEF} = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
  const de = (tipo, k) => [...EXBYID.values()].filter(e => e.t === tipo)[k].id;
  const reg = {[de('num', 0)]: {n: 10, f: 5, u: 0}, [de('slide', 0)]: {n: 5, f: 0, u: 1}, [de('tap', 0)]: {n: 12, f: 1, u: 1}, [de('choice', 0)]: {n: 20, f: 2, u: 1}, [de('order', 0)]: {n: 5, f: 1, u: 0}};
  const d = Object.fromEntries(destrezasStats(reg, EXBYID).map(o => [o.id, o]));
  if (d.calculo.n !== 15 || d.calculo.ejercicios !== 2 || d.calculo.pct !== 67) errs.push('destrezas: cálculo mal agrupado ' + JSON.stringify(d.calculo));
  if (d.graficos.pct !== 92 || d.criterio.pct !== 88 || d.criterio.ejercicios !== 2) errs.push('destrezas: % de gráficos o criterio mal');
  if (!d.calculo.floja || d.graficos.floja || d.criterio.floja) errs.push('destrezas: la más floja no es cálculo');
  const poco = Object.fromEntries(destrezasStats({[de('num', 0)]: {n: 9, f: 9, u: 0}, [de('choice', 0)]: {n: 20, f: 0, u: 1}}, EXBYID).map(o => [o.id, o]));
  if (Object.values(poco).some(o => o.floja)) errs.push('destrezas: marca la más floja sin datos suficientes');
  if (destrezasStats({}, EXBYID).some(o => o.pct !== null || o.floja)) errs.push('destrezas: sin datos debe quedar vacío');
  const st = T.getState(), antes = st.stats.ex;
  st.stats.ex = reg;
  const fc = flojos(Infinity, 'calculo').map(e => e.id), fk = flojos(Infinity, 'criterio').map(e => e.id);
  if (fc.join() !== de('num', 0) || fk.join() !== de('order', 0) || flojos(Infinity, 'graficos').length) errs.push('flojos: el filtro por destreza no separa los tipos');
  if (flojos(Infinity).length !== 2) errs.push('flojos: sin filtro devuelve todos');
  T.openStats();
  if (!app.innerHTML.includes('Tus destrezas') || !app.innerHTML.includes('data-d="calculo"') || !app.innerHTML.includes('data-d="criterio"') || app.innerHTML.includes('data-d="graficos"')) errs.push('estadísticas: destrezas o botones de práctica mal dibujados');
  T.act('weakd', {d: 'criterio'});
  if (T.getRun().queue.map(e => e.id).join() !== de('order', 0)) errs.push('práctica por destreza: no usa solo los ejercicios de esa destreza');
  T.goHome(); st.stats.ex = antes;
  // .ics
  const hoy = new Date(2026, 10, 27, 9, 30);  // viernes
  const ics = icsRecordatorio({hora: '20:00', laborables: false, url: 'https://x.es/rango/', hoy});
  const ls = ics.split('\r\n');
  if (ls.length < 12 || ls.pop() !== '' || /[^\r]\n/.test(ics.replace(/\r\n/g, ''))) errs.push('ics: no usa CRLF');
  for (const l of ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'DTSTART:20261128T200000', 'DTEND:20261128T201000', 'RRULE:FREQ=DAILY', 'SUMMARY:Rango: 5 minutos de práctica', 'BEGIN:VALARM', 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR']) if (!ls.includes(l)) errs.push('ics: falta ' + l);
  if (!ls.some(l => /^UID:\S+@rango$/.test(l)) || !ls.some(l => /^DTSTAMP:\d{8}T\d{6}Z$/.test(l))) errs.push('ics: UID o DTSTAMP');
  if (!ics.includes('https://x.es/rango/')) errs.push('ics: sin la URL');
  const lv = icsRecordatorio({hora: '07:05', laborables: true, url: '', hoy}).split('\r\n');
  if (!lv.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR') || !lv.includes('DTSTART:20261130T070500')) errs.push('ics: modo lunes a viernes (el sábado pasa al lunes) mal: ' + lv.filter(l => /DTSTART|RRULE/.test(l)).join('|'));
  const esc = icsRecordatorio({hora: '20:00', url: 'https://x.es/a,b;c', hoy}).replace(/\r\n /g, '');
  if (!esc.includes('a\\,b\\;c')) errs.push('ics: no escapa comas y punto y coma en la descripción');
  if (icsRecordatorio({hora: 'zz', hoy}).indexOf('DTSTART:20261128T200000') < 0) errs.push('ics: hora inválida no vuelve a las 20:00');
  if (icsRecordatorio({hora: '23:55', hoy}).indexOf('DTEND:20261129T000500') < 0) errs.push('ics: el fin no cruza la medianoche');
  if (ics.split('\r\n').some(l => new TextEncoder().encode(l).length > 75)) errs.push('ics: líneas de más de 75 octetos sin plegar');
  // estado
  if (DEF().recordatorio.hora !== '20:00' || DEF().recordatorio.laborables !== false) errs.push('DEF sin recordatorio');
  for (const v of [null, 'x', [], {hora: '25:99', laborables: 'sí'}]) { const r = limpiarEscalares({...DEF(), recordatorio: v}).recordatorio; if (r.hora !== '20:00' || r.laborables !== false) errs.push('limpiarEscalares no sanea recordatorio = ' + JSON.stringify(v)); }
  const ok = limpiarEscalares({...DEF(), recordatorio: {hora: '08:15', laborables: true}}).recordatorio;
  if (ok.hora !== '08:15' || ok.laborables !== true) errs.push('limpiarEscalares cambia un recordatorio válido');
}

// Confianza antes de comprobar: botones, calibración, efectos en el repaso, estadísticas, ajuste y fusión.
{
  const sm = await import(pathToFileURL(path.join(root, 'src/state.js')).href), stm = await import(pathToFileURL(path.join(root, 'src/views/stats.js')).href);
  const {ses} = await import(pathToFileURL(path.join(root, 'src/ui.js')).href);
  const src = fs.readFileSync(path.join(root, 'src/textos.js'), 'utf8');
  for (const k of ['confGrupo', 'confSeguro', 'confDudas', 'confSeguroFallo', 'confDudaOk', 'confTitulo', 'confBtn', 'calTitulo', 'calSeguro', 'calDudas', 'calFalla', 'calSabes', 'calBien']) if (!new RegExp('\\b' + k + ':').test(src)) errs.push('textos: falta ' + k);
  const st = T.getState(), guarda = {srs: st.srs, ap: st.aprendidos, stats: st.stats, conf: st.confianza};
  st.srs = {}; st.aprendidos = {}; st.stats = {ex: {}, min: 0, conf: sm.confVacia()}; st.confianza = true;
  const L = T.FLAT.find(l => l.kind === 'lesson' && l.ex.filter(e => e.t === 'choice').length >= 4), [e1, e2, e3, e4] = L.ex.filter(e => e.t === 'choice');
  const mal = e => (e.a + 1) % e.opts.length;
  // Grupo de confianza: presente en lecciones (oculto sin respuesta), no en el test de nivel, el mercado ni los casos reales.
  T.startRun(Object.assign({}, L, {ex: [e1], casos: []}));
  let h = app.innerHTML;
  if (!/role="group" aria-label="[^"]+"/.test(h.match(/<div class="conf[^>]*>/)?.[0] || '') || (h.match(/data-act="conf"[^>]*aria-pressed="false"/g) || []).length !== 2) errs.push('confianza: falta el grupo con dos botones en la lección');
  if (!/class="conf off"/.test(h)) errs.push('confianza: debe estar oculto sin respuesta lista');
  if (/data-act="conf"[^>]*primary/.test(h)) errs.push('confianza: los botones no deben ser principales');
  T.setSel(e1.a); T.act('conf', {c: 's'});
  if (T.getRun().conf !== 's') errs.push('confianza: elegir «Seguro» no se anota');
  T.act('conf', {c: 's'});
  if (T.getRun().conf) errs.push('confianza: volver a pulsar no desmarca');
  T.act('conf', {c: 's'}); T.check();
  if (st.stats.conf.sOk !== 1 || st.srs[e1.id]) errs.push('confianza: acierto seguro mal contado o enviado al repaso');
  T.goHome();
  // Fallo «Seguro»: prioridad en el repaso, aviso y calibración.
  T.startRun(Object.assign({}, L, {ex: [e2], casos: []})); T.setSel(mal(e2)); T.act('conf', {c: 's'}); T.check();
  if (st.stats.conf.sFallo !== 1 || st.srs[e2.id]?.seguro !== true || !app.innerHTML.includes('class="confnota"')) errs.push('confianza: fallo seguro sin prioridad, sin contar o sin aviso');
  T.goHome();
  // Fallo sin marcar: sin prioridad y sin calibración.
  T.startRun(Object.assign({}, L, {ex: [e3], casos: []})); T.setSel(mal(e3)); T.check();
  if (st.srs[e3.id]?.seguro || st.stats.conf.sFallo !== 1 || app.innerHTML.includes('confnota')) errs.push('confianza: un fallo sin marcar no debe contar ni priorizar');
  T.goHome();
  // Acierto con dudas: entra al repaso a los 3 días; si ya es aprendido, no.
  T.startRun(Object.assign({}, L, {ex: [e4], casos: []})); T.setSel(e4.a); T.act('conf', {c: 'd'}); T.check();
  const en3 = new Date(); en3.setDate(en3.getDate() + 3);
  const f3 = en3.getFullYear() + '-' + String(en3.getMonth() + 1).padStart(2, '0') + '-' + String(en3.getDate()).padStart(2, '0');
  if (st.stats.conf.dOk !== 1 || !st.srs[e4.id] || st.srs[e4.id].due !== f3 || !app.innerHTML.includes('class="confnota"')) errs.push('confianza: acierto con dudas no vuelve a los 3 días');
  T.goHome();
  delete st.srs[e4.id]; st.aprendidos[e4.id] = '2026-01-01';
  sm.srsRecord(e4, true, false, 'd');
  if (st.srs[e4.id]) errs.push('confianza: un ejercicio aprendido no debe volver por acertar con dudas');
  // El repaso del día pone primero los fallos seguros.
  const otros = L.ex.filter(e => ![e2, e4].includes(e)).slice(0, 3);
  st.srs = {}; for (const e of otros) st.srs[e.id] = {step: 0, due: '2000-01-01'};
  st.srs[e2.id] = {step: 0, due: '2000-01-01', seguro: true};
  if (T.srsDue()[0].id !== e2.id) errs.push('confianza: el fallo seguro no sale primero en srsDue');
  for (let k = 0; k < 10; k++) { T.startRun({id: 'srs', title: 'x', kind: 'srs'}); if (T.getRun().queue[0].id !== e2.id) { errs.push('confianza: el repaso del día no empieza por el fallo seguro'); T.goHome(); break; } T.goHome(); }
  // No se ofrece en el test de nivel, la prueba por unidades, el mercado ni los casos reales.
  T.startRun({id: 'test', title: 't', kind: 'test'}); if (app.innerHTML.includes('data-act="conf"')) errs.push('confianza: no debe aparecer en el test de nivel'); T.goHome();
  T.startRun(Object.assign({}, L, {ex: [], casos: [Object.assign({}, e1, {caso: 'Empresa (XX)'})]})); if (app.innerHTML.includes('data-act="conf"')) errs.push('confianza: no debe aparecer en un caso real'); T.goHome();
  st.confianza = false; T.startRun(Object.assign({}, L, {ex: [e1], casos: []})); if (app.innerHTML.includes('data-act="conf"')) errs.push('confianza: con el ajuste apagado no debe verse'); T.goHome(); st.confianza = true;
  // Estadísticas: bloque solo con 10 o más respuestas marcadas.
  st.stats.conf = {sOk: 3, sFallo: 2, dOk: 2, dFallo: 2};
  T.openStats(); if (app.innerHTML.includes('class="cal"')) errs.push('calibración: no debe verse con menos de 10 respuestas');
  st.stats.conf = {sOk: 6, sFallo: 4, dOk: 1, dFallo: 1};
  T.openStats(); h = app.innerHTML;
  if (!h.includes('class="cal"') || !h.includes('aciertas el 60 %') || !h.includes('aciertas el 50 %') || !h.includes('fallas más de lo que crees')) errs.push('calibración: bloque o lectura «Seguro» incorrectos');
  st.stats.conf = {sOk: 9, sFallo: 1, dOk: 9, dFallo: 1};
  T.openStats(); if (!app.innerHTML.includes('Sabes más de lo que crees')) errs.push('calibración: falta la lectura de dudas > 80 %');
  for (const v of [true, false]) { st.confianza = v; T.openStats(); if (!new RegExp('role="switch" data-act="confianza" aria-checked="' + v + '"').test(app.innerHTML)) errs.push('confianza: el interruptor no refleja el ajuste = ' + v); }
  T.goHome();
  // Saneado y fusión.
  const c = sm.limpiarEscalares({...sm.DEF(), confianza: 'no', stats: {ex: {}, min: 0, conf: {sOk: -1, sFallo: 2.5, dOk: '3', dFallo: 4}}, srs: {a: {step: 0, due: '2026-01-01', seguro: 'x'}}});
  if (c.confianza !== true || JSON.stringify(c.stats.conf) !== JSON.stringify({sOk: 0, sFallo: 0, dOk: 0, dFallo: 4}) || 'seguro' in c.srs.a) errs.push('confianza: el saneado de confianza, conf o seguro falla');
  const fu = T.fusionar({xp: 1, mod: 1, stats: {ex: {}, min: 0, conf: {sOk: 5, sFallo: 1, dOk: 0, dFallo: 2}}}, {xp: 1, mod: 2, stats: {ex: {}, min: 0, conf: {sOk: 3, sFallo: 4, dOk: 1, dFallo: 0}}});
  if (JSON.stringify(fu.stats.conf) !== JSON.stringify({sOk: 5, sFallo: 4, dOk: 1, dFallo: 2})) errs.push('fusión: conf debe tomar el mayor de cada campo');
  { const fs = T.fusionar({xp: 1, mod: 1, srs: {x: {step: 1, due: '2026-12-01', seguro: true}}}, {xp: 1, mod: 2, srs: {x: {step: 1, due: '2026-12-09'}}});
    const fs2 = T.fusionar({xp: 1, mod: 2, srs: {x: {step: 1, due: '2026-12-09'}}}, {xp: 1, mod: 1, srs: {x: {step: 1, due: '2026-12-01', seguro: true}}});
    if (fs.srs.x.due !== '2026-12-09' || !fs.srs.x.seguro || !fs2.srs.x.seguro) errs.push('fusión: el registro con due mayor debe conservar seguro si cualquiera lo tenía'); }
  Object.assign(st, {srs: guarda.srs, aprendidos: guarda.ap, stats: guarda.stats, confianza: guarda.conf}); T.goHome();
}


// 12) Casos ramificados: esquema, grafo, todos los caminos con el motor y la partida completa en la vista.
{
  const R = await import(pathToFileURL(path.join(root, 'src/ramas.js')).href);
  const sm = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
  const {t: TX} = await import(pathToFileURL(path.join(root, 'src/textos.js')).href);
  const rdir = path.join(root, 'src/content/ramas');
  const rids = JSON.parse(fs.readFileSync(path.join(rdir, 'index.json'), 'utf8'));
  for (const f of fs.readdirSync(rdir).filter(f => f !== 'index.json')) if (!rids.includes(f.replace(/\.json$/, ''))) errs.push('caso ramificado fuera del índice: ' + f);
  if (new Set(rids).size !== rids.length) errs.push('ramas: ids repetidos en el índice');
  const MARCAS = /\b(Apple|Tesla|Microsoft|Amazon|Google|Alphabet|Nvidia|Meta Platforms|Netflix|Inditex|Santander|BBVA|Telef[oó]nica|Iberdrola|Repsol|Endesa|Naturgy|CaixaBank|Mercedes|Volkswagen|Toyota|Intel|AMD|Samsung|Facebook|AAPL|TSLA|MSFT|AMZN|GOOGL?|NVDA|INTC|ITX|SAN|IBE|REP|S&P|Nasdaq)\b/;
  const palabras = x => x.trim().split(/\s+/).length;
  const num2 = x => Number(x.replace(/\./g, '').replace(',', '.'));
  const casosR = [];
  for (const id of rids) {
    const f = path.join(rdir, id + '.json');
    if (!fs.existsSync(f)) { errs.push('ramas: falta el archivo de ' + id); continue; }
    const c = JSON.parse(fs.readFileSync(f, 'utf8')), w = 'ramas/' + id;
    casosR.push(c);
    if (c.id !== id) errs.push(`${w}: el id del archivo no coincide`);
    for (const k of ['titulo', 'empresa', 'aviso', 'reglas', 'inicio']) if (typeof c[k] !== 'string' || !c[k]) errs.push(`${w}: falta ${k}`);
    if (!['basico', 'tecnico', 'pasiva', 'materias', 'fundamental', 'cripto', 'derivados', 'personal'].includes(c.track)) errs.push(`${w}: track no válido`);
    const PCT = c.medida === 'pct';   // sin stop: cartera con fondo y liquidez, resultado en % sobre lo aportado
    const OPC = c.medida === 'opciones', HIP = c.medida === 'hipoteca', MODO = c.medida === undefined ? 'stop' : c.medida;   // opciones: acciones con opciones en $; hipoteca: coste en intereses y comisiones
    if (c.medida !== undefined && !PCT && !OPC && !HIP) errs.push(`${w}: medida no válida`);
    if (c.unidad !== undefined && !['semana', 'sesión', 'año'].includes(c.unidad)) errs.push(`${w}: unidad de vela no válida`);
    if (c.vocab !== undefined && !(PCT && c.vocab && typeof c.vocab === 'object' && ['del', 'pesoDe', 'al', 'aLiq', 'deLiq', 'en'].every(k => typeof c.vocab[k] === 'string') && c.vocab.estado && ['liq', 'part', 'fondo', 'peso'].every(k => typeof c.vocab.estado[k] === 'string'))) errs.push(`${w}: vocab solo en casos sin stop y con todas sus palabras`);
    for (const k of PCT ? ['capital', 'liquidez', 'pesoObjetivo', 'banda', 'aporteMensual', 'entrada'] : OPC ? ['acciones', 'efectivo', 'comision', 'comisionContrato', 'entrada'] : HIP ? ['capital', 'anios', 'ingresos', 'tope', 'ahorro', 'ahorroAnual', 'colchon', 'comisionAmort', 'velaInicio'] : ['capital', 'comision', 'riesgoPct', 'topePeso', 'atr', 'entrada', 'stopPlan']) if (!(Number.isFinite(c[k]) && c[k] > 0)) errs.push(`${w}: ${k} no válido`);
    if (OPC && (!Number.isInteger(c.acciones) || c.acciones % 100 || c.moneda !== '$')) errs.push(`${w}: las acciones deben ser múltiplo de 100 (contratos) y la moneda $`);
    if (HIP && !(c.productos && c.productos.fija && c.productos.variable && c.productos.mixta && c.productos.mixta.fijoAnios > 0 && c.unidad === 'año')) errs.push(`${w}: la hipoteca necesita los productos fija, variable y mixta y la unidad «año»`);
    if (PCT && !(c.comision >= 0 && c.liquidez < c.capital && c.pesoObjetivo < 1 && c.banda < 0.5)) errs.push(`${w}: comisión, liquidez, peso o banda no válidos`);
    if (!/ficticio|ficticia/i.test(c.aviso) || !/no .*recomienda|no es una recomendaci/i.test(c.aviso)) errs.push(`${w}: el aviso debe decir que es ficticio y que no recomienda`);
    const V = c.velas;
    if (!Array.isArray(V) || !V.length || !V.every(v => Array.isArray(v) && v.length === 4 && v.every(Number.isFinite) && v[1] >= Math.max(v[0], v[3]) && v[2] <= Math.min(v[0], v[3]) && v[2] > 0)) { errs.push(`${w}: velas mal formadas`); continue; }
    if (MARCAS.test(JSON.stringify(c))) errs.push(`${w}: contiene una marca o un ticker real: ${JSON.stringify(c).match(MARCAS)[0]}`);
    const N = c.nodos, ids = Object.keys(N);
    if (!N[c.inicio]) { errs.push(`${w}: el nodo inicial no existe`); continue; }
    // Esquema de nodos
    for (const [nid, n] of Object.entries(N)) {
      const q = `${w}/${nid}`;
      if (!['decision', 'fin'].includes(n.tipo)) { errs.push(`${q}: tipo no válido`); continue; }
      if (!(Number.isInteger(n.hasta) && n.hasta >= 0 && n.hasta < V.length) || !n.alt || /respuesta|correcta/i.test(n.alt)) errs.push(`${q}: hasta o alt no válidos`);
      if (n.tipo === 'fin') continue;
      for (const k of ['titulo', 'pregunta', 'situacion']) if (!n[k]) errs.push(`${q}: falta ${k}`);
      if (!Number.isInteger(n.paso)) errs.push(`${q}: falta paso`);
      if (!Array.isArray(n.opciones) || n.opciones.length < 2 || n.opciones.length > 4) { errs.push(`${q}: de 2 a 4 opciones`); continue; }
      if (new Set(n.opciones.map(o => o.id)).size !== n.opciones.length) errs.push(`${q}: ids de opción repetidos`);
      let maxIdx = n.hasta;
      for (const o of n.opciones) {
        const oq = `${q}/${o.id}`;
        if (!o.label || !['buena', 'aceptable', 'mala'].includes(o.calidad) || !o.motivo) errs.push(`${oq}: faltan label, calidad o motivo`);
        else if (palabras(o.motivo) > 35) errs.push(`${oq}: motivo de ${palabras(o.motivo)} palabras (máximo 35)`);
        if (!N[o.next]) errs.push(`${oq}: destino inexistente (${o.next})`);
        else if (N[o.next].hasta < n.hasta) errs.push(`${oq}: el destino retrocede en el gráfico`);
        if (!Number.isInteger(o.revela) || o.revela < n.hasta || o.revela >= V.length || (N[o.next] && o.revela > N[o.next].hasta)) errs.push(`${oq}: revela fuera de rango`);
        else maxIdx = Math.max(maxIdx, o.revela);
        if (!Array.isArray(o.efectos) || !o.efectos.length) errs.push(`${oq}: sin efectos`);
        for (const e of o.efectos || []) {
          if (!(PCT ? ['aporte', 'avanzar', 'rebalancear', 'invertir', 'desinvertir', 'perder'] : OPC ? ['sell', 'opcion', 'cerrarOpcion', 'vencer', 'valorar'] : HIP ? ['prestamo', 'avanzarAnios', 'amortizar', 'cambiar'] : ['buy', 'sell', 'setStop', 'run', 'trail']).includes(e.op)) errs.push(`${oq}: efecto desconocido ${e.op}`);
          if (e.op === 'opcion' && !(['call', 'put'].includes(e.tipo) && ['compra', 'venta'].includes(e.lado) && e.ejercicio > 0 && e.prima >= 0)) errs.push(`${oq}: opción no válida`);
          if (e.op === 'cerrarOpcion' && !(['call', 'put'].includes(e.tipo) && (e.prima >= 0 || (Number.isInteger(e.vela) && e.tv >= 0)))) errs.push(`${oq}: cerrarOpcion sin prima ni vela y valor temporal`);
          if (['vencer', 'valorar'].includes(e.op) || (e.op === 'cerrarOpcion' && e.vela !== undefined)) if (!(Number.isInteger(e.vela) && e.vela >= n.hasta && e.vela <= (N[o.next] || {hasta: -1}).hasta && e.vela <= o.revela)) errs.push(`${oq}: vela del efecto fuera de lo que enseña el destino`);
          if (e.op === 'prestamo' && !c.productos[e.tipo]) errs.push(`${oq}: producto inexistente`);
          if (e.op === 'avanzarAnios' && !(Number.isInteger(e.desde) && Number.isInteger(e.hasta) && e.desde >= 1 && e.desde <= e.hasta && e.hasta <= c.anios && c.velaInicio + e.hasta - 1 <= (N[o.next] || {hasta: V.length}).hasta && o.revela >= c.velaInicio + e.hasta - 1)) errs.push(`${oq}: años fuera de lo que enseña el destino`);
          if (e.op === 'amortizar' && !((e.todo === true || e.importe > 0) && ['plazo', 'cuota'].includes(e.modo))) errs.push(`${oq}: amortizar sin importe o modo`);
          if (e.op === 'cambiar' && !(['fija', 'variable', 'mixta'].includes(e.tipo) && e.comision >= 0 && e.comision < 0.1 && (e.tipo !== 'fija' || e.tin > 0))) errs.push(`${oq}: cambiar no válido`);
          for (const k of ['price', 'shares', 'fraction', 'dist', 'peso', 'banda']) if (e[k] !== undefined && e[k] !== null && !(Number.isFinite(e[k]) && e[k] > 0 && (k === 'price' || k === 'shares' || k === 'dist' || e[k] <= 1))) errs.push(`${oq}: ${k} no válido`);
          if (e.op === 'aporte' && !(Number.isFinite(e.importe) && e.importe >= 0 && (e.aFondo === undefined || (e.aFondo >= 0 && e.aFondo <= 1)))) errs.push(`${oq}: aporte no válido`);
          if (e.op === 'rebalancear' && !(e.peso > 0)) errs.push(`${oq}: rebalancear sin peso`);
          if (e.op === 'invertir' && !(e.todo === true || e.importe > 0)) errs.push(`${oq}: invertir sin importe`);
          if (e.op === 'desinvertir' && !(e.todo === true || e.fraction > 0)) errs.push(`${oq}: desinvertir sin fracción`);
          if (e.op === 'perder' && !(e.todo === true || e.fraction > 0)) errs.push(`${oq}: perder sin fracción`);
          if (['rebalancear', 'invertir', 'desinvertir'].includes(e.op) && !(Number.isInteger(e.vela) && e.vela >= n.hasta && e.vela <= (N[o.next] || {hasta: -1}).hasta && e.vela <= o.revela)) errs.push(`${oq}: vela del efecto fuera de lo que enseña el destino`);
          if (['run', 'trail', 'avanzar'].includes(e.op) && !(Number.isInteger(e.desde) && Number.isInteger(e.hasta) && e.desde >= 0 && e.desde <= e.hasta && e.hasta < V.length && e.hasta <= (N[o.next] || {hasta: V.length}).hasta)) errs.push(`${oq}: velas del efecto fuera de lo que enseña el destino`);
        }
      }
      // Reglas de opciones: longitudes comparables y una sola «buena».
      for (const o of n.opciones) { const otras = Math.max(...n.opciones.filter(x => x !== o).map(x => x.label.length)); if (o.label.length > 1.25 * otras) errs.push(`${q}/${o.id}: opción demasiado larga frente a la más larga de las demás (${o.label.length} > 1,25 × ${otras})`); }
      if (n.opciones.filter(o => o.calidad === 'buena').length !== 1) errs.push(`${q}: debe haber exactamente una opción «buena»`);
      // Cifras de precio de los textos: salen de las velas visibles, de los efectos o del plan.
      // Casos de velas mensuales (pct): los precios de los textos son cierres de meses ya visibles.
      const permitidos = new Set(PCT ? [c.entrada] : [c.entrada, c.stopPlan, c.objetivo]);
      V.slice(0, maxIdx + 1).forEach(v => PCT ? permitidos.add(v[3]) : v.forEach(x => permitidos.add(x)));
      n.opciones.forEach(o => o.efectos.forEach(e => { if (e.price) permitidos.add(e.price); }));
      const textos = [n.situacion, ...n.opciones.flatMap(o => [o.label, o.motivo, o.suceso || ''])];
      for (const tx of textos) {
        for (const m of tx.matchAll(/(\d{1,3}(?:\.\d{3})*,\d{2}) €/g)) { const v = num2(m[1]); if (v >= 40 && v <= (PCT ? 200 : 100) && !permitidos.has(v)) errs.push(`${q}: precio ${m[1]} € que no sale de las velas visibles ni de los efectos`); }
        for (const m of tx.matchAll(/(?:sesi[oó]n(?:es)?|semanas?|mes(?:es)?) (\d+)/g)) if (+m[1] > maxIdx + 2) errs.push(`${q}: menciona la sesión o el mes ${m[1]}, aún no visto`);
      }
    }
    for (const n of Object.values(N)) if (n.tipo === 'fin' && n.cierre) for (const m of n.cierre.matchAll(/(?:sesi[oó]n(?:es)?|semanas?|mes(?:es)?) (\d+)/g)) if (+m[1] > V.length) errs.push(`${w}: cierre menciona una sesión inexistente`);
    // Acíclico, todos los nodos alcanzables y todos los caminos terminan en un fin.
    const estado = {}, vistos = new Set();
    const dfs = nid => {
      if (estado[nid] === 1) { errs.push(`${w}: ciclo en ${nid}`); return; }
      if (estado[nid] === 2) return;
      estado[nid] = 1; vistos.add(nid);
      for (const o of N[nid].opciones || []) if (N[o.next]) dfs(o.next);
      estado[nid] = 2;
    };
    dfs(c.inicio);
    for (const nid of ids) if (!vistos.has(nid)) errs.push(`${w}: nodo inalcanzable ${nid}`);
    if (errs.some(e => e.startsWith(w))) continue;
    // ATR de 14 sesiones del primer gráfico y regla de tamaño del plan (independiente del motor).
    if (MODO === 'stop') {
    const h0 = N[c.inicio].hasta, trs = [];
    for (let i = h0 - 13; i <= h0; i++) { const [, h, l] = V[i], pc = V[i - 1][3]; trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc))); }
    const atr = trs.reduce((a, b) => a + b, 0) / 14;
    if (Math.abs(atr - c.atr) > 0.005) errs.push(`${w}: el ATR declarado (${c.atr}) no coincide con las velas (${atr.toFixed(3)})`);
    const nPlan = Math.min(Math.floor(c.capital * c.riesgoPct / 100 / (c.entrada - c.stopPlan)), Math.floor(c.capital * c.topePeso / c.entrada));
    const bPlan = N[c.inicio].opciones.find(o => o.calidad === 'buena');
    if (bPlan.efectos[0].shares !== nPlan) errs.push(`${w}: el tamaño «bueno» (${bPlan.efectos[0].shares}) no sigue la regla (${nPlan})`);
    } else if (PCT) {
      // El preludio (meses ya vividos) llega justo hasta la primera decisión y empieza en la vela 1.
      const pre = c.preludio || [], av = pre.filter(x => x.op === 'avanzar');
      if (!av.length || av[0].desde !== 1 || av.some((x, i) => i && x.desde !== av[i - 1].hasta + 1) || av[av.length - 1].hasta !== N[c.inicio].hasta) errs.push(`${w}: el preludio debe avanzar sin huecos desde la vela 1 hasta la primera decisión`);
    }
    // Todos los caminos con el motor.
    let P;
    try { P = R.caminos(c); } catch (e) { errs.push(`${w}: el motor falla en algún camino: ${e.message}`); continue; }
    if (P.length < 2 || P.length > 100) errs.push(`${w}: ${P.length} caminos (máximo 100)`);
    for (const p of P) {
      const nom = p.decisiones.map(d => d.opcion).join(' > '), e = p.estado, r = R.resultado(c, e);
      if (![e.cash, e.pos, e.costo, e.last, r.neto, r.r].every(Number.isFinite) || e.cash < -1e-9 || e.pos < -1e-9) errs.push(`${w}: camino ${nom} con estado no válido`);
      p.decisiones.forEach((d, i) => { if (N[d.nodo].paso !== i + 1) errs.push(`${w}: camino ${nom}: paso ${N[d.nodo].paso} en la posición ${i + 1}`); });
      if (PCT && !(r.aportado > 0 && Number.isFinite(r.pct))) errs.push(`${w}: camino ${nom} sin total aportado`);
      for (const ev of p.eventos) if (ev.t === 'sell' && !(ev.n > 0)) errs.push(`${w}: camino ${nom}: venta de 0 acciones`);
      // Ninguna vela queda sin comprobar con el stop mientras se tiene la posición: los tramos (run/trail) son contiguos.
      if (MODO === 'stop') { let cub = null;
        for (const d of p.decisiones) for (const x of c.nodos[d.nodo].opciones.find(o => o.id === d.opcion).efectos) {
          if (x.op === 'run') { if (cub !== null && x.desde !== cub + 1) errs.push(`${w}: camino ${nom}: velas ${cub + 1}-${x.desde - 1} sin comprobar con el stop`); cub = x.hasta; }
          if (x.op === 'trail') { if (cub !== null && x.desde !== cub) errs.push(`${w}: camino ${nom}: el seguimiento empieza en la vela ${x.desde}, no en ${cub}`); cub = x.hasta; }
        } }
      // Casos mensuales: los meses se avanzan sin huecos ni solapes, uno tras otro, desde el preludio hasta el final.
      if (PCT) { let cub = c.preludio.filter(x => x.op === 'avanzar').pop().hasta;
        for (const d of p.decisiones) for (const x of c.nodos[d.nodo].opciones.find(o => o.id === d.opcion).efectos) {
          if (x.op === 'avanzar') { if (x.desde !== cub + 1) errs.push(`${w}: camino ${nom}: los meses ${cub + 1}-${x.desde - 1} quedan sin avanzar o se repiten`); cub = x.hasta; }
        }
        if (cub !== c.nodos[p.fin].hasta) errs.push(`${w}: camino ${nom}: termina en el mes ${cub + 1}, no en el del final`); }
      // Lo que el motor consume del gráfico coincide con lo que la consecuencia enseña (revela).
      let es = R.estadoInicial(c);
      for (const d of p.decisiones) {
        const r = R.elegir(c, es, d.nodo, d.opcion), op = r.opcion, fx = op.efectos.filter(x => ['run', 'trail', 'avanzar'].includes(x.op));
        for (const ev of r.eventos) if (ev.i !== undefined && ev.i > op.revela) errs.push(`${w}/${d.nodo}/${d.opcion}: el stop salta en la vela ${ev.i}, después de lo que revela (${op.revela})`);
        if (fx.length && !r.eventos.some(ev => ev.i !== undefined) && Math.max(...fx.map(x => x.hasta)) > op.revela) errs.push(`${w}/${d.nodo}/${d.opcion}: se consumen velas que la consecuencia no enseña`);
        es = r.estado;
      }
    }
    // Opciones: nada queda abierto y las acciones se valoran al último día. Hipoteca: los años se avanzan sin huecos hasta el final del préstamo.
    if (OPC) for (const p of P) {
      const nom = p.decisiones.map(x => x.opcion).join(' > ');
      if (p.estado.ops.length) errs.push(`${w}: camino ${nom}: quedan opciones abiertas al final`);
      if (p.estado.pos > 0 && p.estado.last !== V[N[p.fin].hasta][3]) errs.push(`${w}: camino ${nom}: las acciones no se valoran al último día`);
    }
    if (HIP) for (const p of P) {
      const nom = p.decisiones.map(x => x.opcion).join(' > ');
      let cub = 0;
      for (const d of p.decisiones) for (const x of c.nodos[d.nodo].opciones.find(o => o.id === d.opcion).efectos) if (x.op === 'avanzarAnios') { if (x.desde !== cub + 1) errs.push(`${w}: camino ${nom}: los años ${cub + 1}-${x.desde - 1} quedan sin avanzar o se repiten`); cub = x.hasta; }
      if (cub !== c.anios || N[p.fin].hasta !== c.velaInicio + c.anios - 1) errs.push(`${w}: camino ${nom}: debe llegar al año ${c.anios} y al último Euríbor`);
      if (p.estado.n !== 0 || p.estado.cap !== 0) errs.push(`${w}: camino ${nom}: el préstamo debe estar pagado al final`);
    }
    // Ninguna pareja de opciones con el mismo efecto (mismo estado resultante y mismo destino) puede tener calidad distinta, en ningún camino de entrada al nodo.
    { const dup = [], rec = (nid, est, camino) => {
        const n = N[nid]; if (n.tipo === 'fin') return;
        const rs = n.opciones.map(o => ({o, r: R.elegir(c, est, nid, o.id)}));
        for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (rs[i].o.next === rs[j].o.next && JSON.stringify(rs[i].r.estado) === JSON.stringify(rs[j].r.estado)) dup.push({nid, a: rs[i].o, b: rs[j].o, camino});
        rs.forEach(x => rec(x.o.next, x.r.estado, camino.concat(x.o.id)));
      };
      rec(c.inicio, R.estadoInicial(c), []);
      for (const d of dup) if (d.a.calidad !== d.b.calidad) errs.push(`${w}/${d.nid}: «${d.a.id}» y «${d.b.id}» tienen el mismo efecto con calidad distinta (${d.a.calidad}/${d.b.calidad}) tras ${d.camino.join(' > ') || 'el inicio'}`);
      if (id === 'materias-roll-01' && dup.length) errs.push(`${w}: opciones con efecto idéntico en ${[...new Set(dup.map(d => d.nid + ':' + d.a.id + '=' + d.b.id))].join(', ')}`); }
    const met = P.filter(p => p.buenas === p.decisiones.length);
    if (met.length !== 1) errs.push(`${w}: hay ${met.length} caminos con todas las decisiones «buenas» (debe haber 1)`);
    if (!R.caminoMetodo(c)) errs.push(`${w}: sin camino del método`);
    const posB = N[c.inicio] && Object.values(N).filter(n => n.tipo === 'decision').map(n => n.opciones.findIndex(o => o.calidad === 'buena'));
    if (new Set(posB).size < 2) errs.push(`${w}: la opción «buena» está siempre en la misma posición`);
    // Debe haber un camino de buen proceso con peor resultado que otro de mal proceso (la lección sobre método y resultado).
    const rn = p => R.resultado(c, p.estado).neto;
    if (!P.some(a => a.buenas === a.decisiones.length && P.some(b => b.buenas < b.decisiones.length * 0.5 && rn(b) > rn(a)))) errs.push(`${w}: ningún camino de mal proceso supera al del método (falta la lección «bien decidido, peor resultado»)`);
    // Valores de referencia independientes (caso Brisal: cierres de las velas 40 y 44, salida del seguimiento en 57,40 €).
    if (id === 'tecnico-brisal-01') {
      const c2 = x => Math.round(x * 100) / 100;
      for (const p of P) {
        const d = Object.fromEntries(p.decisiones.map(x => [x.nodo, x.opcion]));
        const n = {a66: 66, a48: 48, a30: 30}[d.tamano], stop = {s49: 49, s47: 47, s44: 44}[d.stop];
        let neto;
        if (d.stop === 's49') neto = n * (49 - 50) - 2;
        else if (d.resultados === 'panico') neto = n * (50.1 - 50) - 2;
        else {
          const N2 = d.resultados === 'promediar' ? n + 40 : n, costo = 50 * n + (d.resultados === 'promediar' ? 40 * 50.1 : 0), com = d.resultados === 'promediar' ? 2 : 1;
          if (d.salida === 'todo') neto = N2 * 56 - costo - com - 1;
          else if (d.salida === 'mitad') { const h = Math.floor(N2 / 2); neto = h * 56 + (N2 - h) * 57.4 - costo - com - 2; }
          else neto = N2 * 50.8 - costo - com;
        }
        const e = p.estado, r = R.resultado(c, e), nom = p.decisiones.map(x => x.opcion).join(' > ');
        if (Math.abs(r.neto - c2(neto)) > 0.005) errs.push(`ramas: ${nom}: neto ${r.neto} ≠ referencia ${c2(neto)}`);
        const riesgo = n * (50 - stop);
        if (Math.abs(r.r - neto / riesgo) > 1e-9) errs.push(`ramas: ${nom}: R ${r.r} ≠ referencia ${neto / riesgo}`);
      }
      const m = R.caminoMetodo(c), rm = R.resultado(c, m.estado);
      if (m.decisiones.map(x => x.opcion).join() !== 'a48,s47,mantener,mitad' || rm.neto !== 318.6 || Math.abs(rm.r - 318.6 / 144) > 1e-9) errs.push('ramas: el camino del método debe dar 318,60 € y 2,2 R: ' + rm.neto);
      if (P.length !== 45) errs.push('ramas: Brisal debe tener 45 caminos, tiene ' + P.length);
    }
    // Caso de la caída del 30 %: calculadora independiente (sin el motor) con las reglas del texto, cifras de los enunciados y pesos frente a la banda.
    if (id === 'pasiva-caida-01') {
      const cierre = V.map(v => v[3]), c2 = x => Math.round(x * 100) / 100;
      const sim = d => {
        let liq = c.liquidez, part = (c.capital - c.liquidez) / cierre[0], ap = 0, af = 0.8, aportado = c.capital;
        const val = i => part * cierre[i], peso = i => val(i) / (val(i) + liq);
        const meses = (a, b) => { for (let i = a; i <= b; i++) if (ap) { part += ap * af / cierre[i]; liq += ap * (1 - af); aportado += ap; } };
        const comprar = (imp, i) => { part += imp / cierre[i]; liq -= imp; };
        const aObjetivo = (i, banda) => { if (banda !== undefined && Math.abs(peso(i) - 0.8) <= banda) return; comprar(0.8 * (val(i) + liq) - val(i), i); };
        const vender = i => { liq += val(i); part = 0; };
        ap = 250; meses(1, 11); aObjetivo(11); meses(12, 15);
        const w = {};
        w.a15 = peso(15);
        if (d.caida15 === 'seguir') meses(16, 20);
        else if (d.caida15 === 'pausar') { ap = 0; meses(16, 20); }
        else { const m = val(15) / 2; part /= 2; liq += m; ap = 250; meses(16, 20); }
        w.a20 = peso(20);
        if (d.caida30 === 'reb') aObjetivo(20);
        else if (d.caida30 === 'todo') { vender(20); ap = 0; }
        meses(21, 25);
        w.a25 = peso(25);
        if (d.rebote === 'plan') { ap = 250; af = 0.8; aObjetivo(25, 0.05); }
        else if (d.rebote === 'colchon') { comprar(liq, 25); ap = 250; af = 0.8; }
        else ap = 0;
        meses(26, 40);
        w.a40 = peso(40);
        if (d.maximos === 'plan') { ap = 250; af = 0.8; aObjetivo(40, 0.05); }
        else if (d.maximos === 'cien') { comprar(liq, 40); ap = 250; af = 1; }
        else { vender(40); ap = 0; }
        meses(41, 47);
        const total = val(47) + liq;
        return {neto: total - aportado, pct: (total - aportado) / aportado * 100, aportado, w, peso: peso(47)};
      };
      for (const p of P) {
        const d = Object.fromEntries(p.decisiones.map(x => [x.nodo, x.opcion])), nom = p.decisiones.map(x => x.opcion).join(' > ');
        const ref = sim(d), r = R.resultado(c, p.estado);
        if (Math.abs(r.neto - c2(ref.neto)) > 0.02) errs.push(`ramas: ${nom}: neto ${r.neto} ≠ referencia ${c2(ref.neto)}`);
        if (Math.abs(r.pct - ref.pct) > 0.001) errs.push(`ramas: ${nom}: % ${r.pct} ≠ referencia ${ref.pct}`);
        if (Math.abs(r.aportado - ref.aportado) > 0.001) errs.push(`ramas: ${nom}: aportado ${r.aportado} ≠ referencia ${ref.aportado}`);
        if (Math.abs(R.pesoFondo(p.estado) - ref.peso) > 1e-6) errs.push(`ramas: ${nom}: peso final del fondo ${R.pesoFondo(p.estado)} ≠ referencia ${ref.peso}`);
        if (r.r !== 0) errs.push(`ramas: ${nom}: un caso sin stop no debe tener R`);
      }
      if (P.length !== 81) errs.push('ramas: la caída del 30 % debe tener 81 caminos, tiene ' + P.length);
      // Cifras de los enunciados frente a las velas: máximo de cierre, caídas, rebote y plan.
      const mx = Math.max(...cierre.slice(0, 12)), mn = Math.min(...cierre);
      const caida = i => (1 - cierre[i] / mx) * 100;
      if (mx !== 120 || cierre[11] !== mx || cierre.slice(0, 11).some(x => x >= mx)) errs.push('ramas: el máximo de cierre debe ser 120,00 € en el mes 12');
      if (Math.abs(caida(15) - 15) > 0.01 || Math.abs(caida(20) - 30) > 0.01 || mn !== cierre[20]) errs.push(`ramas: las caídas no son del 15 % (${caida(15)}) y del 30 % (${caida(20)}) desde el máximo`);
      if (Math.abs((cierre[25] / mn - 1) * 100 - 20) > 0.01 || Math.abs((1 - cierre[25] / mx) * 100 - 16) > 0.01) errs.push('ramas: el rebote debe ser del 20 % sobre el mínimo y dejar un 16 % bajo el máximo');
      if (!(cierre[40] > mx) || cierre.slice(12, 40).some(x => x >= mx)) errs.push('ramas: el mes 41 debe ser el primero que supera el máximo');
      if (cierre[47] !== 125 || cierre.slice(41).some(x => x > 125)) errs.push('ramas: el final debe ser 125,00 €');
      const w0 = sim({caida15: 'seguir', caida30: 'reb', rebote: 'plan', maximos: 'plan'}).w;
      if (!(Math.abs(w0.a15 - 0.8) <= 0.05 && Math.abs(w0.a20 - 0.8) > 0.05 && w0.a20 < 0.8)) errs.push(`ramas: el peso debe seguir en la banda a −15 % (${w0.a15}) y salir por debajo a −30 % (${w0.a20})`);
      if (!(Math.abs(w0.a40 - 0.8) <= 0.05)) errs.push('ramas: el camino del método debe seguir dentro de la banda a máximos (no hay rebalanceo que hacer)');
      if (Math.abs(200 / 102 - 1.96) > 0.005 || Math.abs(200 / 120 - 1.67) > 0.005) errs.push('ramas: cifras de participaciones del motivo');
      const m = R.caminoMetodo(c), rm = R.resultado(c, m.estado);
      if (m.decisiones.map(x => x.opcion).join() !== 'seguir,reb,plan,plan' || rm.neto !== 5032.65 || Math.abs(rm.pct - 5032.65 / 26750 * 100) > 1e-9 || rm.aportado !== 26750) errs.push('ramas: el camino del método debe dar +5.032,65 € y +18,8 % sobre 26.750 €: ' + JSON.stringify(rm));
    }
    // Caso de la tesis de Corvalis (velas semanales): simulación independiente, semana a semana, con las reglas del texto.
    if (id === 'fundamental-tesis-01') {
      const c2 = x => Math.round(x * 100) / 100, cl = V.map(v => v[3]);
      const sim = d => {
        let acc = {a30: 30, a62: 62, a40: 40}[d.tamano], efectivo = c.capital - acc * 50 - 1, stop = 46;
        const riesgo = acc * (50 - stop), vender = (n, p) => { efectivo += n * p - 1; acc -= n; };
        const recorrer = (a, b) => { for (let i = a; i <= b && acc > 0; i++) if (V[i][2] <= stop) { vender(acc, V[i][0] < stop ? V[i][0] : stop); break; } };
        const seguir = (a, b, dist) => { let hh = V[a][1]; stop = Math.max(stop, c2(hh - dist)); for (let i = a + 1; i <= b && acc > 0; i++) { if (V[i][2] <= stop) { vender(acc, V[i][0] < stop ? V[i][0] : stop); break; } hh = Math.max(hh, V[i][1]); stop = Math.max(stop, c2(hh - dist)); } };
        recorrer(30, 32);
        if (d.mercado === 'todo') { recorrer(33, 33); if (acc > 0) vender(acc, 49.4); }
        else if (d.mercado === 'mitad') { recorrer(33, 33); if (acc > 0) vender(Math.floor(acc / 2), 49.4); recorrer(34, 45); }
        else recorrer(33, 45);
        if (d.mercado !== 'todo') {
          if (d.tesis === 'salir') { recorrer(46, 46); if (acc > 0) vender(acc, 54.2); }
          else { if (d.tesis === 'subirstop') stop = 53; recorrer(46, 52); }
          const ult = d.recompra || d.desenlace;
          if (d.recompra) {
            recorrer(47, 52);
            if (ult === 'recomprar') { efectivo -= 40 * 57.4 + 1; acc += 40; stop = 46; }
            if (ult === 'pocas') { efectivo -= 20 * 57.4 + 1; acc += 20; stop = 53; }
            recorrer(53, 62);
          } else if (ult === 'esperar') recorrer(53, 62);
          else if (ult === 'trail') seguir(52, 62, 3);
          else if (acc > 0) vender(acc, 57.4);
        }
        return {neto: efectivo + acc * cl[62] - c.capital, riesgo};
      };
      for (const p of P) {
        const d = Object.fromEntries(p.decisiones.map(x => [x.nodo, x.opcion])), nom = p.decisiones.map(x => x.opcion).join(' > ');
        const ref = sim(d), r = R.resultado(c, p.estado);
        if (Math.abs(r.neto - c2(ref.neto)) > 0.005) errs.push(`ramas: ${nom}: neto ${r.neto} ≠ referencia ${c2(ref.neto)}`);
        if (Math.abs(r.r - ref.neto / ref.riesgo) > 1e-9) errs.push(`ramas: ${nom}: R ${r.r} ≠ referencia ${ref.neto / ref.riesgo}`);
        if (p.estado.pos !== 0) errs.push(`ramas: ${nom}: la posición debería estar cerrada al final`);
      }
      if (P.length !== 57) errs.push('ramas: Corvalis debe tener 57 caminos, tiene ' + P.length);
      // Cifras de los enunciados frente a las velas: base, caída semanal, umbral de la tesis, stops y subida posterior.
      const base = V.slice(0, 29);
      if (Math.max(...base.map(v => v[1])) !== 50 || Math.min(...base.map(v => v[2])) !== 46.6 || V[29][3] !== 50.5 || V[30][0] !== 50) errs.push('ramas: la base debe ir de 46,60 € a 50,00 €, cerrar en 50,50 € y abrir la semana 31 en 50,00 €');
      if (V.slice(30, 46).some(v => v[2] <= 46) || V.slice(46, 53).some(v => v[2] <= 53)) errs.push('ramas: el stop de 46,00 € (o el de 53,00 € desde la semana 47) no debe saltar antes de la última decisión');
      if (Math.round((1 - cl[33] / cl[32]) * 1000) / 10 !== 6.4 || cl[32] !== 52.8 || cl[33] !== 49.4 || c2((cl[33] - 46) / cl[33] * 100) !== 6.88 ) errs.push('ramas: la caída de la semana 34 (−6,4 %, a 49,40 €) y su distancia al stop (6,9 %) no coinciden con las velas');
      if (c2((cl[46] / cl[45] - 1) * 100) !== 0.74 || cl[46] !== 54.2 || (54.2 - 46) / 54.2 < 0.15) errs.push('ramas: la semana de resultados debe cerrar en 54,20 € (+0,7 %) con el stop a más del 15 %');
      if (c2((cl[52] / 54.2 - 1) * 100) !== 5.9 || cl[52] !== 57.4 || Math.round((V[59][0] / cl[58] - 1) * 1000) / 10 !== -10.3 || V[59][0] !== 45.4 || cl[58] !== 50.6) errs.push('ramas: las cifras de la subida posterior (+5,9 %) o del hueco de la semana 60 (−10,3 %) no coinciden');
      if (Math.round(20 * (57.4 - 53) * 100) !== 8800 || V.slice(53, 55).some(v => v[2] <= 53) || V[55][2] > 53 || Math.round(88 / c.capital * 1e5) !== 352) errs.push('ramas: recomprar 20 acciones con stop en 53,00 € arriesga 88 € (0,35 %) y el stop salta en la semana 56');
      if (Math.round(40 * (57.4 - 46)) !== 456 || 456 / c.capital * 100 > 1.83 || 456 / c.capital * 100 < 1.82) errs.push('ramas: el riesgo de recomprar 40 acciones debe ser 456 € (1,8 %)');
      const mT = R.caminoMetodo(c), rT = R.resultado(c, mT.estado);
      if (mT.decisiones.map(x => x.opcion).join() !== 'a40,mantener,salir,esperar' || rT.neto !== 166 || Math.abs(rT.r - 166 / 160) > 1e-9) errs.push('ramas: el camino del método de Corvalis debe dar +166,00 € y +1,0 R: ' + JSON.stringify(rT));
      const peorC = P.filter(p => p.buenas < p.decisiones.length * 0.5 && R.resultado(c, p.estado).neto > rT.neto);
      if (!peorC.length) errs.push('ramas: Corvalis necesita un camino de mal proceso que supere al método');
    }
    // Caso de Moneda Norte (sin stop, velas mensuales, con riesgo de plataforma): calculadora independiente con las reglas del texto.
    if (id === 'cripto-caida-01') {
      const cierre = V.map(v => v[3]), c2 = x => Math.round(x * 100) / 100;
      const sim = d => {
        let liq = c.liquidez, part = (c.capital - c.liquidez) / cierre[0], ap = 400, af = 0.05, aportado = c.capital;
        const val = i => part * cierre[i], peso = i => val(i) / (val(i) + liq);
        const meses = (a, b) => { for (let i = a; i <= b; i++) if (ap) { part += ap * af / cierre[i]; liq += ap * (1 - af); aportado += ap; } };
        const comprar = (imp, i) => { part += imp / cierre[i]; liq -= imp; };
        const aObjetivo = (i, banda) => { if (banda !== undefined && Math.abs(peso(i) - 0.05) <= banda) return; comprar(0.05 * (val(i) + liq) - val(i), i); };
        const w = {};
        meses(1, 8); w.a8 = peso(8); aObjetivo(8); meses(9, 14); w.a14 = peso(14);
        if (d.caida60 === 'reb') aObjetivo(14); else if (d.caida60 === 'mitad') { liq += val(14) / 2; part /= 2; }
        w.d1 = peso(14);
        meses(15, 17);
        if (d.plataforma === 'todo') part = 0; else if (d.plataforma === 'mitad') part /= 2;   // lo prestado no se recupera: no se cobra nada
        meses(18, 22);
        if (d.colchon === 'colchon') comprar(6000, 22); else if (d.colchon === 'pausar') af = 0; else aObjetivo(22, 0.02);
        meses(23, 34);
        w.a34 = peso(34);
        af = 0.05;
        if (d.rebote === 'plan') aObjetivo(34, 0.02); else if (d.rebote === 'mitad') { liq += val(34) / 2; part /= 2; } else comprar(4000, 34);
        meses(35, 40);
        const total = val(40) + liq;
        return {neto: total - aportado, pct: (total - aportado) / aportado * 100, aportado, w, peso: peso(40)};
      };
      for (const p of P) {
        const d = Object.fromEntries(p.decisiones.map(x => [x.nodo, x.opcion])), nom = p.decisiones.map(x => x.opcion).join(' > ');
        const ref = sim(d), r = R.resultado(c, p.estado);
        if (Math.abs(r.neto - c2(ref.neto)) > 0.02) errs.push(`ramas: ${nom}: neto ${r.neto} ≠ referencia ${c2(ref.neto)}`);
        if (Math.abs(r.pct - ref.pct) > 0.001) errs.push(`ramas: ${nom}: % ${r.pct} ≠ referencia ${ref.pct}`);
        if (Math.abs(r.aportado - ref.aportado) > 0.001) errs.push(`ramas: ${nom}: aportado ${r.aportado} ≠ referencia ${ref.aportado}`);
        if (Math.abs(R.pesoFondo(p.estado) - ref.peso) > 1e-6) errs.push(`ramas: ${nom}: peso final ${R.pesoFondo(p.estado)} ≠ referencia ${ref.peso}`);
        if (r.r !== 0) errs.push(`ramas: ${nom}: un caso sin stop no debe tener R`);
      }
      if (P.length !== 81) errs.push('ramas: Moneda Norte debe tener 81 caminos, tiene ' + P.length);
      // Cifras de los enunciados frente a las velas y a la calculadora: máximo, caída del 60 %, mínimo, rebote y pesos.
      const mx = Math.max(...cierre);
      if (cierre[8] !== 250 || cierre.slice(0, 8).some(x => x >= 250) || cierre.slice(9).some(x => x > 250)) errs.push('ramas: el máximo de cierre debe ser 250,00 € en el mes 9');
      if (Math.abs((1 - cierre[14] / 250) * 100 - 60) > 1e-9 || cierre[14] !== 100 || cierre[17] !== 106 || cierre[22] !== 92 || Math.min(...cierre) !== 92 || Math.round((1 - 92 / 250) * 100) !== 63) errs.push('ramas: la caída del 60 % (100,00 €), el mes 18 (106,00 €) y el mínimo del mes 23 (92,00 €, −63 %) no coinciden con las velas');
      if (cierre[34] !== 175 || Math.round((175 / 92 - 1) * 100) !== 90 || Math.round((1 - 175 / 250) * 100) !== 30 || cierre[40] !== 212 || cierre.findIndex((x, i) => i > 22 && x > 200) - 22 !== 17) errs.push('ramas: rebote del 90 % a 175,00 €, 30 % bajo el máximo, final en 212,00 € y 17 meses hasta superar 200,00 € no coinciden');
      const w0 = sim({caida60: 'reb', plataforma: 'guardar', colchon: 'plan', rebote: 'plan'}).w;
      if (c2(w0.a8 * 100) !== 11.09 || c2(w0.a14 * 100) !== 2.21 || !(w0.a14 < c.pesoObjetivo - c.banda) || !(w0.a34 > c.pesoObjetivo + c.banda)) errs.push(`ramas: el peso debe pasar del 11,1 % al 2,2 % (fuera de banda por abajo) y volver a salir por arriba en el mes 35: ${JSON.stringify(w0)}`);
      const wm = sim({caida60: 'mitad', plataforma: 'guardar', colchon: 'plan', rebote: 'plan'}).w;
      if (Math.abs(wm.d1 - w0.a14 / 2) > 0.002) errs.push('ramas: vender la mitad debe dejar el peso en torno al 1 %');
      if (Math.abs(0.05 * 0.12 - 0.006) > 1e-12 || 6000 * 0.6 !== 3600 || 4000 * 0.4 !== 1600) errs.push('ramas: cifras de los motivos (0,6 %, 3.600 €, 1.600 €)');
      // Revisiones del peso en los meses fijos del plan (15, 23 y 35): el método no debe estar obligado a rebalancear entre decisiones.
      if (!c.reglas.includes('meses 15, 23 y 35')) errs.push('ramas: las reglas deben fijar las revisiones del peso en los meses 15, 23 y 35');
      if (Math.abs(sim({caida60: 'reb', plataforma: 'guardar', colchon: 'plan', rebote: 'plan'}).w.a34 * 100 - 8.15) > 0.01) errs.push('ramas: el peso del método en el mes 35 debe ser del 8,2 %');
      const mC = R.caminoMetodo(c), rC = R.resultado(c, mC.estado);
      if (mC.decisiones.map(x => x.opcion).join() !== 'reb,guardar,plan,plan' || rC.neto !== 2380.55 || Math.abs(rC.pct - 2380.55 / 36000 * 100) > 1e-9 || rC.aportado !== 36000) errs.push('ramas: el camino del método de Moneda Norte debe dar +2.380,55 € sobre 36.000 €: ' + JSON.stringify(rC));
    }
    // Caso de la primera inversión (Básico, velas mensuales, sin stop): calculadora independiente con las reglas del texto.
    if (id === 'basico-primera-01') {
      const cierre = V.map(v => v[3]), c2 = x => Math.round(x * 100) / 100;
      const sim = d => {
        let liq = c.liquidez, part = (c.capital - c.liquidez) / cierre[0], ap = 200, aportado = c.capital;
        const val = i => part * cierre[i], peso = i => val(i) / (val(i) + liq);
        const meses = (a, b) => { for (let i = a; i <= b; i++) if (ap) { part += ap * 0.9 / cierre[i]; liq += ap * 0.1; aportado += ap; } };
        const comprar = (imp, i) => { part += imp / cierre[i]; liq -= imp; };
        const aPeso = (p, i, banda) => { if (banda !== undefined && Math.abs(peso(i) - p) <= banda) return; comprar(p * (val(i) + liq) - val(i), i); };
        const vender = (f, i) => { liq += val(i) * f; part *= 1 - f; };
        meses(1, 8);
        const w = {a8: peso(8), v8: val(8) + liq, aportado8: aportado};
        if (d.caida15 === 'pausar') ap = 0; else if (d.caida15 === 'vender') { vender(1, 8); ap = 0; }
        meses(9, 14);
        w.a14 = peso(14);
        if (d.caida30 === 'mitad') { vender(0.5, 14); ap = 0; } else if (d.caida30 === 'seguir') ap = 200; else if (d.caida30 === 'todo') { comprar(liq, 14); ap = 200; }
        else if (d.fuera === 'volver') { aPeso(0.9, 14); ap = 200; } else if (d.fuera === 'parte') { aPeso(0.45, 14); ap = 200; } else ap = 0;
        meses(15, 20);
        w.a20 = peso(20);
        if (d.rebote === 'plan') { ap = 200; aPeso(0.9, 20, 0.1); } else if (d.rebote === 'todo') { comprar(liq, 20); ap = 200; } else ap = 0;
        meses(21, 38);
        if (d.maximos === 'subir') ap = 300; else if (d.maximos === 'mantener') ap = 200; else { vender(1, 38); ap = 0; }
        meses(39, 44);
        const total = val(44) + liq;
        return {neto: total - aportado, pct: (total - aportado) / aportado * 100, aportado, w, peso: peso(44)};
      };
      for (const p of P) {
        const d = Object.fromEntries(p.decisiones.map(x => [x.nodo, x.opcion])), nom = p.decisiones.map(x => x.opcion).join(' > ');
        const ref = sim(d), r = R.resultado(c, p.estado);
        if (Math.abs(r.neto - c2(ref.neto)) > 0.02) errs.push(`ramas: ${nom}: neto ${r.neto} ≠ referencia ${c2(ref.neto)}`);
        if (Math.abs(r.pct - ref.pct) > 0.001) errs.push(`ramas: ${nom}: % ${r.pct} ≠ referencia ${ref.pct}`);
        if (Math.abs(r.aportado - ref.aportado) > 0.001) errs.push(`ramas: ${nom}: aportado ${r.aportado} ≠ referencia ${ref.aportado}`);
        if (Math.abs(R.pesoFondo(p.estado) - ref.peso) > 1e-6) errs.push(`ramas: ${nom}: peso final ${R.pesoFondo(p.estado)} ≠ referencia ${ref.peso}`);
        if (r.r !== 0) errs.push(`ramas: ${nom}: un caso sin stop no debe tener R`);
      }
      if (P.length !== 81) errs.push('ramas: la primera inversión debe tener 81 caminos, tiene ' + P.length);
      // Cifras de los textos frente a las velas: máximo de 110,00 € en el mes 5, caídas del 15 % y del 30 %, rebote del 20 % y nuevo máximo en el mes 39.
      const mx = Math.max(...cierre.slice(0, 5)), caida = i => (1 - cierre[i] / mx) * 100;
      if (mx !== 110 || cierre[4] !== mx || cierre.slice(0, 4).some(x => x >= mx) || cierre.slice(5, 38).some(x => x >= mx)) errs.push('ramas: el máximo de cierre debe ser 110,00 € en el mes 5 y no repetirse hasta el mes 39');
      if (Math.abs(caida(8) - 15) > 0.01 || Math.abs(caida(14) - 30) > 0.01 || Math.min(...cierre) !== cierre[14] || cierre[14] !== 77) errs.push(`ramas: las caídas no son del 15 % (${caida(8)}) y del 30 % (${caida(14)}), o el mínimo no es 77,00 €`);
      if (Math.abs((cierre[20] / 77 - 1) * 100 - 20) > 0.01 || Math.round((1 - cierre[20] / mx) * 100) !== 16) errs.push('ramas: el rebote debe ser del 20 % sobre 77,00 € y dejar un 16 % bajo el máximo');
      if (cierre[38] !== 112.2 || !(cierre[38] > mx) || cierre[44] !== 118 || cierre.slice(39).some(x => x > 118)) errs.push('ramas: el mes 39 (112,20 €) debe ser el primero sobre el máximo y el final, 118,00 €');
      // Meses citados en los textos frente a `hasta` del JSON (el cierre del mes n está en cierre[n - 1]).
      const N = c.nodos, mot = (n, o) => N[n].opciones.find(x => x.id === o).motivo, mes = n => N[n].hasta + 1;
      if (N.caida15.hasta !== 8 || N.caida30.hasta !== 14 || N.maximos.hasta !== 38) errs.push('ramas: los nodos caida15, caida30 y maximos deben terminar en las velas 8, 14 y 38');
      if (!N.caida15.situacion.includes(`mes ${mes('caida15')}`) || !N.caida30.situacion.includes(`mes ${mes('caida30')}`) || !N.maximos.situacion.includes(`mes ${mes('maximos')}`) || !N.maximos.situacion.includes(`${mes('maximos') - 5} meses después`) || !N.fin.cierre.includes(`${mes('caida30') - 5 === 10 ? 'diez' : '?'} meses`) || !N.fin.cierre.includes(`${mes('maximos') - 5} meses en superar`)) errs.push('ramas: los meses citados en los textos no coinciden con las velas (9, 15, 39; 34 meses; diez meses)');
      const fm = (x, d) => Number(x).toLocaleString('es-ES', {minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always'});
      const part = (imp, i) => imp / cierre[i], aporteFondo = N.caida15.opciones.find(x => x.id === 'seguir').efectos[0], fondo = aporteFondo.importe * aporteFondo.aFondo;
      const pct43 = Math.round((part(fondo, 14) / part(fondo, 4) - 1) * 100), extra = (N.maximos.opciones.find(x => x.id === 'subir').efectos[0].importe - N.maximos.opciones.find(x => x.id === 'mantener').efectos[0].importe) * 12;
      const falta = [[mot('caida15', 'seguir'), fm(c2(part(fondo, 8)), 2)], [mot('caida15', 'seguir'), fm(c2(part(fondo, 4)), 2)], [mot('caida30', 'seguir'), fm(c2(part(fondo, 14)), 2)], [mot('caida30', 'seguir'), pct43 + ' %'], [mot('fuera', 'fuera'), Math.round((110 / 77 - 1) * 100) + ' %'], [mot('maximos', 'mantener'), fm(extra, 0) + ' €']].filter(([m, s]) => !m.includes(s));
      if (fondo !== 180 || pct43 !== 43 || Math.round((110 / 77 - 1) * 100) !== 43 || extra !== 1200 || falta.length) errs.push('ramas: las cifras de los motivos (1,93; 1,64; 2,34; 43 %; 1.200 €) deben salir de las velas y la aportación y estar en el JSON: ' + JSON.stringify(falta.map(x => x[1])));
      const w0 = sim({caida15: 'seguir', caida30: 'seguir', rebote: 'plan', maximos: 'subir'});
      if (!(w0.w.v8 < w0.w.aportado8) || w0.w.aportado8 !== 11600) errs.push('ramas: en el mes 9 la cartera debe valer menos de lo aportado (11.600 €)');
      if (!(Math.abs(w0.w.a14 - 0.9) <= 0.1 && Math.abs(sim({caida15: 'vender', fuera: 'volver', rebote: 'plan', maximos: 'subir'}).w.a14 - 0.9) > 0.1)) errs.push('ramas: el método debe seguir dentro de la banda y vender debe dejar el peso fuera de ella');
      const m = R.caminoMetodo(c), rm = R.resultado(c, m.estado);
      if (m.decisiones.map(x => x.opcion).join() !== 'seguir,seguir,plan,subir' || rm.neto !== 3277.34 || Math.abs(rm.pct - 3277.34 / 19400 * 100) > 1e-9 || rm.aportado !== 19400) errs.push('ramas: el camino del método debe dar +3.277,34 € y +16,9 % sobre 19.400 €: ' + JSON.stringify(rm));
      if (!P.some(p => p.buenas < m.buenas && R.resultado(c, p.estado).neto > rm.neto)) errs.push('ramas: la primera inversión necesita un camino de peor proceso que supere al método');
    }
    // Caso de las materias primas (Fondo Materias Primas, velas mensuales, sin stop): calculadora independiente y contado frente al fondo.
    if (id === 'materias-roll-01') {
      const cierre = V.map(v => v[3]), cont = c.contado, c2 = x => Math.round(x * 100) / 100;
      const fm = (x, d) => Number(x).toLocaleString('es-ES', {minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always'});
      if (!Array.isArray(cont) || cont.length !== V.length || !cont.every(x => x > 0)) errs.push('ramas: el contado debe tener un precio por mes');
      else {
        // El fondo sigue al contado y cede un 1 % cada mes al renovar sus futuros (contango): cierre = anterior × contado ÷ contado anterior × 0,99, a céntimos.
        for (let i = 1; i < V.length; i++) if (Math.abs(cierre[i] - cierre[i - 1] * cont[i] / cont[i - 1] * 0.99) > 0.0051) errs.push(`ramas: el mes ${i + 1} del fondo no es el contado con el coste del 1 % de renovar (${cierre[i]} frente a ${c2(cierre[i - 1] * cont[i] / cont[i - 1] * 0.99)})`);
        if (cierre[0] !== 100 || cont[0] !== 70 || c.entrada !== 100) errs.push('ramas: el mes 1 debe ser 100,00 € con el petróleo a 70 $');
        if (!/cada renovaci[oó]n le cuesta un 1 %/.test(c.reglas) || !c.reglas.includes('del 6 % al 14 %') || !c.reglas.includes('20.000 €') || !c.reglas.includes('6.000 €') || !c.reglas.includes('30 € al fondo y 270 € al resto')) errs.push('ramas: las reglas deben decir el coste del 1 %, la banda del 6 % al 14 %, 20.000 €, el colchón de 6.000 € y el reparto 30 + 270');
      }
      if (c.aporteMensual !== 300 || c.pesoObjetivo !== 0.1 || c.banda !== 0.04 || c.capital !== 20000 || c.liquidez !== 18000) errs.push('ramas: capital, aportación, peso o banda no coinciden con las reglas');
      const sim = d => {
        let liq = c.liquidez, part = (c.capital - c.liquidez) / cierre[0], ap = 300, af = 0.1, aportado = c.capital;
        const val = i => part * cierre[i], peso = i => val(i) / (val(i) + liq);
        const meses = (a, b) => { for (let i = a; i <= b; i++) if (ap) { part += ap * af / cierre[i]; liq += ap * (1 - af); aportado += ap; } };
        const aPeso = (p, i, banda) => { if (banda !== undefined && Math.abs(peso(i) - p) <= banda + 1e-9) return; const imp = p * (val(i) + liq) - val(i); part += imp / cierre[i]; liq -= imp; };
        const w = {};
        meses(1, 11); w.d1 = peso(11);
        if (d.contado === 'subir') { aPeso(0.2, 11); af = 0.2; } else if (d.contado === 'recoger') aPeso(0.1, 11);
        meses(12, 19); w.d2 = peso(19);
        if (d.inflacion === 'subir') { aPeso(0.2, 19); af = 0.2; } else if (d.inflacion === 'reb') { aPeso(0.1, 19, 0.04); af = 0.1; } else af = 0;
        meses(20, 29); w.d3 = peso(29);
        if (d.caida === 'reb') { aPeso(0.1, 29, 0.04); af = 0.1; } else if (d.caida === 'doblar') { aPeso(0.2, 29); af = 0.2; } else af = 0;
        meses(30, 45); w.d4 = peso(45);
        if (d.recupera === 'plan') { af = 0.1; aPeso(0.1, 45, 0.04); } else if (d.recupera === 'bajar') { af = 0.05; aPeso(0.05, 45); } else { aPeso(0, 45); af = 0; }
        meses(46, 51);
        const total = val(51) + liq;
        return {neto: total - aportado, pct: (total - aportado) / aportado * 100, aportado, w, peso: peso(51)};
      };
      for (const p of P) {
        const d = Object.fromEntries(p.decisiones.map(x => [x.nodo, x.opcion])), nom = p.decisiones.map(x => x.opcion).join(' > ');
        const ref = sim(d), r = R.resultado(c, p.estado);
        if (Math.abs(r.neto - c2(ref.neto)) > 0.02) errs.push(`ramas: ${nom}: neto ${r.neto} ≠ referencia ${c2(ref.neto)}`);
        if (Math.abs(r.pct - ref.pct) > 0.001) errs.push(`ramas: ${nom}: % ${r.pct} ≠ referencia ${ref.pct}`);
        if (Math.abs(r.aportado - ref.aportado) > 0.001) errs.push(`ramas: ${nom}: aportado ${r.aportado} ≠ referencia ${ref.aportado}`);
        if (Math.abs(R.pesoFondo(p.estado) - ref.peso) > 1e-6) errs.push(`ramas: ${nom}: peso final ${R.pesoFondo(p.estado)} ≠ referencia ${ref.peso}`);
        if (r.r !== 0) errs.push(`ramas: ${nom}: un caso sin stop no debe tener R`);
      }
      if (P.length !== 81) errs.push('ramas: el caso de las materias primas debe tener 81 caminos, tiene ' + P.length);
      // Cifras de los textos frente al contado y las velas: subidas desde la compra, máximo, caída, recuperación y final.
      const pc = (a, b) => Math.round((b / a - 1) * 100), mx = Math.max(...cierre), imx = cierre.indexOf(mx), mn = Math.min(...cierre), imn = cierre.indexOf(mn);
      if (imx !== 19 || mx !== 177.02 || imn !== 29 || mn !== 87.51 || cont[19] !== 150 || Math.max(...cont) !== 150 || cont[11] !== 105 || cont[29] !== 82 || cont[45] !== 140 || cont[51] !== 140 || cierre[11] !== 134.3 || cierre[45] !== 127.21 || cierre[51] !== 119.77) errs.push('ramas: el máximo (177,02 € en el mes 20), el mínimo (87,51 € en el mes 30) y los cierres de los meses 12, 46 y 52, o el contado (105, 150, 82, 140, 140 $), no coinciden');
      const N2 = c.nodos, sit = (n, ...xs) => xs.filter(x => !N2[n].situacion.includes(x));
      const f1 = sit('contado', '70 $ a 105 $, un ' + pc(70, 105) + ' %', '100,00 € a ' + fm(cierre[11], 2) + ' €, un ' + pc(100, cierre[11]) + ' %');
      if (f1.length) errs.push('ramas: las cifras del mes 12 no salen del contado y las velas: ' + JSON.stringify(f1));
      const f2 = sit('inflacion', '150 $, un ' + pc(70, 150) + ' % más', fm(mx, 2) + ' €, un ' + pc(100, mx) + ' % más');
      const f3 = sit('caida', '82 $, un ' + -pc(150, 82) + ' % menos', fm(mn, 2) + ' €, un ' + -pc(mx, mn) + ' % por debajo', fm(mx, 2) + ' €');
      const f4 = sit('recupera', '140 $', '150 $, a un ' + -pc(150, 140) + ' % de él', fm(cierre[45], 2) + ' €, todavía un ' + -pc(mx, cierre[45]) + ' % por debajo');
      for (const f of [f2, f3, f4]) if (f.length) errs.push('ramas: cifras de una decisión que no salen del contado y las velas: ' + JSON.stringify(f));
      const mot = (n, o) => N2[n].opciones.find(x => x.id === o).motivo;
      const fa = [[mot('contado', 'subir'), pc(100, cierre[11]) + ' %'], [mot('contado', 'subir'), pc(70, 105) + ' %'], [mot('contado', 'mantener'), pc(100, cierre[11]) + ' %'], [mot('contado', 'mantener'), pc(70, 105) + ' %'], [mot('inflacion', 'subir'), pc(100, mx) + ' %'], [mot('caida', 'reb'), fm(mn, 2) + ' €'], [mot('caida', 'reb'), -pc(mx, mn) + ' %'], [mot('caida', 'reb'), fm(mx, 2) + ' €'], [mot('recupera', 'vender'), -pc(mx, cierre[45]) + ' %']].filter(([m, x]) => !m.includes(x));
      if (fa.length) errs.push('ramas: cifras de los motivos que no salen de las velas: ' + JSON.stringify(fa.map(x => x[1])));
      const sf = [[N2.contado.opciones[0].suceso, '150 $', fm(mx, 2) + ' €'], [N2.inflacion.opciones[0].suceso, '82 $', fm(mn, 2) + ' €'], [N2.caida.opciones[0].suceso, '140 $', fm(cierre[45], 2) + ' €'], [N2.recupera.opciones[0].suceso, '140 $', fm(cierre[51], 2) + ' €']].filter(([m, ...xs]) => xs.some(x => !m.includes(x)));
      if (sf.length) errs.push('ramas: los sucesos no coinciden con el contado y las velas');
      const fin = N2.fin.cierre;
      if (!fin.includes('70 $ a 140 $, un ' + pc(70, 140) + ' % más') || !fin.includes('100,00 € a ' + fm(cierre[51], 2) + ' €, un ' + fm((cierre[51] / 100 - 1) * 100, 1) + ' % más') || !fin.includes('cedió un ' + fm((1 - cierre[51] / cierre[45]) * 100, 1) + ' %') || cont[45] !== cont[51]) errs.push('ramas: el cierre (+100 %, +19,8 % y −5,8 % con el contado quieto) no coincide con el contado y las velas');
      // Meses citados frente a `hasta` (el cierre del mes n está en cierre[n − 1]).
      if (N2.contado.hasta !== 11 || N2.inflacion.hasta !== 19 || N2.caida.hasta !== 29 || N2.recupera.hasta !== 45 || N2.fin.hasta !== 51 || !N2.inflacion.situacion.includes('mes 20') || !N2.caida.situacion.includes('mes 30') || !N2.recupera.situacion.includes('mes 46') || !N2.contado.situacion.includes('12 meses')) errs.push('ramas: los nodos deben terminar en las velas 11, 19, 29, 45 y 51 y citar los meses 12, 20, 30 y 46');
      // Pesos frente a la banda (6 % a 14 %) en el camino del método: dentro en el mes 12, fuera por arriba en el 20, fuera por abajo en el 30 y dentro en el 46.
      const w0 = sim({contado: 'mantener', inflacion: 'reb', caida: 'reb', recupera: 'plan'}).w, lo = c.pesoObjetivo - c.banda, hi = c.pesoObjetivo + c.banda;
      if (!(w0.d1 > lo && w0.d1 < hi && Math.round(w0.d1 * 1000) / 10 === 12.8 && w0.d2 > hi && w0.d3 < lo && w0.d4 > lo && w0.d4 < hi)) errs.push('ramas: los pesos del método deben ser 12,8 % (dentro), por encima de la banda, por debajo y dentro en el mes 46: ' + JSON.stringify(w0));
      const w1 = sim({contado: 'recoger', inflacion: 'reb', caida: 'reb', recupera: 'plan'}).w;
      if (!(w1.d2 > lo && w1.d2 < hi)) errs.push('ramas: tras vender hasta el 10 % en el mes 12 el peso del mes 20 debería seguir dentro de la banda (el efecto con banda no hace nada)');
      const m = R.caminoMetodo(c), rm = R.resultado(c, m.estado);
      if (m.decisiones.map(x => x.opcion).join() !== 'mantener,reb,reb,plan' || rm.neto !== 1396.98 || Math.abs(rm.pct - 1396.98 / 35300 * 100) > 1e-9 || rm.aportado !== 35300) errs.push('ramas: el camino del método debe dar +1.396,98 € y +4,0 % sobre 35.300 €: ' + JSON.stringify(rm));
      const ganan = P.filter(p => p.buenas < m.buenas && R.resultado(c, p.estado).neto > rm.neto);
      if (ganan.length !== 28 || !P.some(p => p.buenas === 0 && R.resultado(c, p.estado).neto > rm.neto)) errs.push('ramas: debe haber 28 caminos de peor proceso que ganan más que el método (alguno con 0 decisiones buenas), hay ' + ganan.length);
    }
    // Caso del collar (opciones, en $): calculadora independiente con las reglas del texto y la curva de pago de herramientas.js.
    if (id === 'opciones-collar-01') {
      const cl = V.map(v => v[3]), c2 = x => Math.round(x * 100) / 100, T = JSON.stringify(c), HE = await import(pathToFileURL(path.join(root, 'src/herramientas.js')).href);
      const iv = (t, k, S) => t === 'call' ? Math.max(S - k, 0) : Math.max(k - S, 0);
      const sim = d => {
        let cash = 3000, acc = 100, ops = [];
        const abre = (t, l, k, p) => { cash += (l === 'venta' ? 1 : -1) * p * 100 - 1; ops.push({t, l, k}); };
        const cierra = (t, S, tv) => { for (const o of ops.filter(x => x.t === t)) cash += (o.l === 'compra' ? 1 : -1) * (iv(o.t, o.k, S) + tv) * 100 - 1; ops = ops.filter(x => x.t !== t); };
        const vence = S => { for (const o of ops) cash += (o.l === 'compra' ? 1 : -1) * iv(o.t, o.k, S) * 100; ops = []; };
        const vende = p => { cash += acc * p - 2; acc = 0; };
        const cierre = x => { if (x === 'vender') vende(cl[64]); else if (x === 'collar2') { abre('put', 'compra', 85, 1.1); abre('call', 'venta', 95, 0.7); vence(cl[84]); } };
        if (d.proteger === 'vender') vende(100);
        else if (d.proteger === 'put') {
          abre('put', 'compra', 95, 1.95);
          if (d.gestion_put === 'rolar') { cierra('put', cl[54], 0.6); abre('put', 'compra', 88, 1.9); vence(cl[84]); }
          else { if (d.gestion_put === 'cerrar') cierra('put', cl[54], 0.6); else vence(cl[64]); cierre(d.cierre_put); }
        } else if (d.proteger === 'nada') {
          if (d.gestion_nada === 'vender') vende(cl[54]); else if (d.gestion_nada === 'put') { abre('put', 'compra', 88, 1.9); vence(cl[84]); }
        } else {
          const [k1, p1, k2, p2] = {sincoste: [95, 1.95, 103, 1.95], lejano: [90, 0.85, 112, 0.45], equilibrado: [93, 1.35, 109, 0.75]}[d.strikes];
          abre('put', 'compra', k1, p1); abre('call', 'venta', k2, p2);
          if (d.gestion_collar === 'rolar') { cierra('put', cl[54], 0.6); cierra('call', cl[54], 0.1); abre('put', 'compra', 88, 1.9); abre('call', 'venta', 94, 0.9); vence(cl[84]); }
          else { if (d.gestion_collar === 'cerrar') { cierra('put', cl[54], 0.6); cierra('call', cl[54], 0.1); } else vence(cl[64]); cierre(d.cierre); }
        }
        return acc * (acc > 0 ? cl[84] : 0) + cash - 3000 - 10000;
      };
      for (const p of P) {
        const d = Object.fromEntries(p.decisiones.map(x => [x.nodo, x.opcion])), nom = p.decisiones.map(x => x.opcion).join(' > '), r = R.resultado(c, p.estado), ref = sim(d);
        if (Math.abs(r.neto - c2(ref)) > 0.005) errs.push(`ramas: ${nom}: neto ${r.neto} ≠ referencia ${c2(ref)}`);
        if (Math.abs(r.pct - ref / 100) > 1e-9) errs.push(`ramas: ${nom}: % ${r.pct} ≠ referencia ${ref / 100}`);
        if (r.r !== 0) errs.push(`ramas: ${nom}: un caso con opciones no debe tener R`);
      }
      if (P.length !== 32) errs.push('ramas: el collar debe tener 32 caminos, tiene ' + P.length);
      // Cifras de los enunciados frente a las velas, la curva de pago de herramientas.js y los límites del propio caso.
      if (cl[39] !== 100 || cl[53] !== 102.4 || V[54][0] !== 90.2 || cl[54] !== 89.6 || cl[64] !== 88.4 || cl[84] !== 93.3) errs.push('ramas: cierres del collar: 100,00 $ (sesión 40), 102,40 $, hueco a 90,20 $, 89,60 $, 88,40 $ y 93,30 $ final');
      if (Math.round((V[54][0] / cl[53] - 1) * 1000) / 10 !== -11.9 || c2((1 - cl[84] / 100) * 100) !== 6.7 || c2(100 - cl[54]) !== 10.4) errs.push('ramas: hueco del −11,9 %, caída final del 6,7 % o 10,40 $ de pérdida no coinciden con las velas');
      if (Math.max(...cl.slice(40, 54)) > 105 || Math.min(...cl.slice(40, 54)) < 99 || cl.slice(54, 65).some(x => x > 91) || cl.slice(40, 54).some((x, i) => V[40 + i][2] <= 93)) errs.push('ramas: antes de los resultados la acción no debe tocar el suelo de 93 $ ni superar 105 $, y después del hueco no pasa de 91 $');
      if (c2(3.3 + 3.2) !== 6.5 || c2((3.3 + 3.2) / 100 * 100) !== 6.5) errs.push('ramas: movimiento descontado de 6,50 $ (6,5 %)');
      const co = (k1, p1, k2, p2) => HE.pagoEstrategia('collar', {precio: 100, k1, p1, k2, p2});
      const A = co(93, 1.35, 109, 0.75), B = co(95, 1.95, 103, 1.95), C = co(90, 0.85, 112, 0.45);
      const f2 = x => c2(x).toFixed(2).replace('.', ',');
      if (A.perdidaMax !== 760 || A.gananciaMax !== 840 || B.perdidaMax !== 500 || B.gananciaMax !== 300 || C.perdidaMax !== 1040 || C.gananciaMax !== 1160) errs.push(`ramas: curva de pago de los tres collares: ${[A, B, C].map(x => x.perdidaMax + '/' + x.gananciaMax)}`);
      if (!(A.perdidaMax <= 800 && C.perdidaMax > 800 && B.gananciaMax < 650 && A.gananciaMax > 650)) errs.push('ramas: el collar equilibrado respeta el límite del 8 % y el techo supera el movimiento descontado; el lejano rompe el límite y el sin coste deja el techo dentro');
      for (const x of [`coste neto: ${c2((1.35 - 0.75) * 100)} $`, `coste neto: ${c2((0.85 - 0.45) * 100)} $`, f2(A.perdidaMax / 100) + ' $ (7,6 %)', f2(B.perdidaMax / 100) + ' $', f2(C.perdidaMax / 100) + ' $ (10,4 %)', '195 $ en total', '1,95 $ por acción', 'pérdida a 6,95 $', 'Limita la pérdida a 6,95 $', '0,6 % de las acciones', '1,95 % del valor']) if (!T.includes(x)) errs.push(`ramas: el texto del collar debe contener «${x}»`);
      if (c2(1.95 + 5) !== 6.95 || 1.95 / 100 * 100 !== 1.95 || (195 <= 100) || (60 > 100)) errs.push('ramas: el presupuesto del 1 % (100 $) debe superar el collar equilibrado (60 $) y no la put sola (195 $)');
      // Primas coherentes con el sesgo de volatilidad: a la misma distancia (o menor) la put cuesta más que la call, y el collar de después cuesta 40 $ netos.
      if (c2(1.1 - 0.7) !== 0.4 || !(1.1 > 0.7) || !(1.9 > 0.9) || (88.4 - 85) / 88.4 > (95 - 88.4) / 88.4 || (89.6 - 88) / 89.6 > (94 - 89.6) / 89.6) errs.push('ramas: collar: la put debe ser más cara que la call a menor o igual distancia y el collar de después costar 40 $ netos');
      { const rl = c.nodos.gestion_collar.opciones.find(o => o.id === 'rolar').label; if (!rl.includes('put 88 $ a 1,90') || !rl.includes('call 94 $ a 0,90') || !rl.includes(`coste neto ${c2((1.9 - 0.9) * 100)} $`)) errs.push('ramas: la etiqueta de rolar debe llevar ejercicios, primas y coste neto de 100 $: ' + rl); }
      for (const x of ['liquidan en efectivo por su valor intrínseco al vencer, sin entregar acciones', 'conservar la subida si los resultados son buenos', 'se ejerce: vende tus acciones y adelanta el impuesto', 'Que no cueste nada no lo hace bueno', 'superaría lo que aceptabas perder', 'coste neto: 40 $)']) if (!T.includes(x)) errs.push(`ramas: el texto del collar debe contener «${x}»`);
      if (Math.abs(R.valorOpciones({ops: [{tipo: 'put', lado: 'compra', k: 93, n: 1}], last: 89.6}) - 340) > 1e-9) errs.push('ramas: valorOpciones');
      const mO = R.caminoMetodo(c), rO = R.resultado(c, mO.estado);
      if (mO.decisiones.map(x => x.opcion).join() !== 'collar,equilibrado,cerrar,mantener' || rO.neto !== -344 || Math.abs(rO.pct + 3.44) > 1e-9) errs.push('ramas: el camino del método del collar debe dar −344,00 $ (−3,44 %): ' + JSON.stringify(rO));
      if (!P.some(a => a.decisiones.length === 1 && R.resultado(c, a.estado).neto > rO.neto)) errs.push('ramas: debe haber un camino de mal proceso que supere al método');
      if (R.resultado(c, P.find(x => x.decisiones.map(d => d.opcion).join() === 'put,vencer,mantener').estado).neto !== -206) errs.push('ramas: put y dejar vencer deben dar −206,00 $');
    }
    // Caso de la hipoteca (€): calculadora independiente con la fórmula del saldo del sistema francés (sin bucles mensuales ni el motor).
    if (id === 'finanzas-hipoteca-01') {
      const cl = V.map(v => v[3]), c2 = x => Math.round(x * 100) / 100, T = JSON.stringify(c), eu = x => c2(x).toLocaleString('es-ES', {minimumFractionDigits: 2, maximumFractionDigits: 2});
      const PRODS = {fija: {tin: 3.3, fijo: Infinity, dif: 0}, variable: {tin: 0, fijo: 0, dif: 0.7}, mixta: {tin: 2.9, fijo: 5, dif: 0.9}};
      const sim = d => {
        let cap = 150000, n = 300, ah = 12000, int = 0, com = 0, prod = PRODS[d.producto], cuotaD3 = null;
        const tasa = k => k <= prod.fijo ? prod.tin : cl[3 + k] + prod.dif;
        const cuota = k => { const i = tasa(k) / 1200; return cap * i / (1 - (1 + i) ** -n); };
        const anios = (a, b) => { for (let k = a; k <= b; k++) { if (n > 0) { const i = tasa(k) / 1200, q = cuota(k), m = Math.min(12, n), sal = cap * (1 + i) ** m - q * ((1 + i) ** m - 1) / i; int += q * m - (cap - sal); cap = m === n ? 0 : sal; n -= m; } ah += 6000; } };
        const amort = (k, imp, modo) => { const i = tasa(k) / 1200, q = cuota(k), pc = k <= prod.fijo ? 0.0025 : 0; com += imp * pc; ah -= imp * (1 + pc); cap -= imp; if (modo === 'plazo') n = Math.ceil(Math.log(q / (q - cap * i)) / Math.log(1 + i) - 1e-9); };
        const todo = k => amort(k, Math.floor(ah / (k <= prod.fijo ? 1.0025 : 1) * 100) / 100, 'plazo');
        anios(1, 5);
        const y6 = {cap, cuota: cuota(6), ah};
        const a2 = d.alza_fija || d.alza_variable || d.alza_mixta;
        if (a2 === 'a20') amort(6, 20000, 'plazo'); else if (a2 === 'todo') todo(6); else if (a2 === 'amortizar') amort(6, 20000, 'cuota');
        else if (a2 === 'fijar') { prod = {tin: 4.2, fijo: Infinity, dif: 0}; }
        anios(6, 11);
        cuotaD3 = cuota(12);
        if (d.bajada === 'cuota') amort(12, 20000, 'cuota'); else if (d.bajada === 'plazo') amort(12, 20000, 'plazo'); else if (d.bajada === 'todo') todo(12);
        anios(12, 25);
        return {coste: int + com, y6, cuotaD3, ah, cap, n};
      };
      for (const p of P) {
        const d = Object.fromEntries(p.decisiones.map(x => [x.nodo, x.opcion])), nom = p.decisiones.map(x => x.opcion).join(' > '), r = R.resultado(c, p.estado), ref = sim(d);
        if (Math.abs(r.coste - c2(ref.coste)) > 0.02) errs.push(`ramas: ${nom}: coste ${r.coste} ≠ referencia ${c2(ref.coste)}`);
        if (Math.abs(r.neto + r.coste) > 1e-9 || Math.abs(r.pct + r.coste / 1500) > 1e-9) errs.push(`ramas: ${nom}: neto y % deben ser −coste y −coste ÷ capital`);
        if (Math.abs(p.estado.cash - ref.ah) > 0.02) errs.push(`ramas: ${nom}: ahorros finales ${p.estado.cash} ≠ referencia ${c2(ref.ah)}`);
        if (ref.cuotaD3 > 0.34 * 2400) errs.push(`ramas: ${nom}: la cuota del año 12 (${ref.cuotaD3.toFixed(2)}) no cabe en el 35 %`);
      }
      if (P.length !== 36) errs.push('ramas: la hipoteca debe tener 36 caminos, tiene ' + P.length);
      // Cifras de los enunciados: cuotas del sistema francés, regla del 35 %, Euríbor de las velas y colchón.
      const pm = (P_, t, n) => P_ * (t / 1200) / (1 - (1 + t / 1200) ** -n);
      if (cl[4] !== 2.4 || cl[9] !== 4.3 || cl[15] !== 1.2 || cl[28] !== 1.4 || Math.max(...cl) !== 4.6 || cl.indexOf(4.6) !== 8 || cl.slice(0, 5).some((x, i, a) => i && x <= a[i - 1])) errs.push('ramas: Euríbor de las velas: sube hasta 2,40 % en la firma, 4,30 % en el año 5, máximo de 4,60 % en el año 4, 1,20 % en el año 11 y 1,40 % al final');
      const q = {fija: pm(150000, 3.3, 300), variable: pm(150000, 2.4 + 0.7, 300), mixta: pm(150000, 2.9, 300), estres: pm(150000, 2.4 + 2 + 0.7, 300)};
      for (const x of [eu(q.fija) + ' €', eu(q.variable) + ' €', eu(q.mixta) + ' €', eu(q.estres) + ' €', '(30,6 % de tus ingresos)', '(30,0 %)', '(36,9 %)', '29,3 %']) if (!T.includes(x)) errs.push(`ramas: el texto de la hipoteca debe contener «${x}»`);
      if (c2(q.fija / 24) !== 30.62 || c2(q.variable / 24) !== 29.96 || c2(q.mixta / 24) !== 29.31 || c2(q.estres / 24) !== 36.9 || !(q.fija < 840 && q.estres > 840)) errs.push('ramas: porcentajes de cuota sobre ingresos de la firma');
      const s5 = {}; for (const k of ['fija', 'variable', 'mixta']) s5[k] = sim({producto: k, [`alza_${k}`]: k === 'fija' ? 'seguir' : 'nada', bajada: 'nada'}).y6;
      const mixEst = pm((() => { let cap = 150000; const i = 2.9 / 1200, q0 = pm(150000, 2.9, 300); for (let m = 0; m < 60; m++) cap = cap * (1 + i) - q0; return cap; })(), 2.4 + 2 + 0.9, 240);
      if (!T.includes(`rondaría ${eu(mixEst)} € (${(Math.round(mixEst / 24 * 10) / 10).toString().replace('.', ',')} %)`) || mixEst < 840) errs.push('ramas: la mixta con el Euríbor +2 debe superar los 840 € y el texto citar ' + eu(mixEst));
      const cuotas6 = {variable: pm(s5.variable.cap, 4.3 + 0.7, 240), mixta: pm(s5.mixta.cap, 4.3 + 0.9, 240)};
      if (c2(cuotas6.variable) !== 866.91 || c2(cuotas6.mixta) !== 859 || c2(s5.fija.cuota) !== 734.94 || cuotas6.variable <= 840 || cuotas6.mixta <= 840 || s5.fija.cuota > 840) errs.push('ramas: cuotas del año 6 (734,94 €, 866,91 € y 859,00 €) y regla del 35 %');
      for (const [k, cuotaTxt, am, fj] of [['variable', 866.91, 734.92, 809.92], ['mixta', 859.0, 724.79, 789.26]]) {
        const cap = s5[k].cap, cuo = pm(cap - 20000, k === 'variable' ? 5.0 : 5.2, 240), cf = pm(cap, 4.2, 240);
        if (c2(cuo) !== am || c2(cf) !== fj || cf > 840 || cuo > 840) errs.push(`ramas: ${k}: cuota tras amortizar 20.000 € (${c2(cuo)}), cuota fija del 4,20 % (${c2(cf)}) no coinciden`);
        for (const x of [eu(am) + ' € (', eu(fj) + ' € (', eu(cuotaTxt) + ' €']) if (!T.includes(x)) errs.push(`ramas: ${k}: falta «${x}»`);
      }
      if (Math.round(s5.fija.cap / 1000) !== 129 || Math.round(s5.variable.cap / 1000) !== 131 || Math.round(s5.mixta.cap / 1000) !== 128 || s5.fija.ah !== 42000 || 42000 - 10800 !== 31200 || 6 * 1800 !== 10800) errs.push('ramas: deuda de «unos 129.000 / 131.000 / 128.000 €», ahorros de 42.000 € y colchón de 10.800 € (6 × 1.800): ' + JSON.stringify(s5));
      const mH = R.caminoMetodo(c), rH = R.resultado(c, mH.estado);
      if (mH.decisiones.map(x => x.opcion).join() !== 'fija,seguir,plazo' || Math.abs(rH.coste - 60615.17) > 0.02) errs.push('ramas: el camino del método de la hipoteca debe costar 60.615,17 €: ' + JSON.stringify(rH));
      if (!P.some(a => a.buenas < a.decisiones.length * 0.5 && R.resultado(c, a.estado).coste < rH.coste)) errs.push('ramas: debe haber un camino de mal proceso más barato que el método');
      // Regla en dos tiempos, comisiones sin cifras legales y motivos ajustados.
      for (const x of ['al firmar, que la cuota no pase del 35 %', 'después, que la cuota de cada año quepa en el 35 %', 'Amortizar en tipo fijo cuesta un 0,25 %', 'orientativas: compruébalo con la norma vigente', 'máximo reciente del Euríbor (4,60 %)', 'Tu cuota cabe en el 35 % de tus ingresos', 'Menos grave que la variable', 'Mantienes el colchón y ahorras intereses', 'sin comisión']) if (!T.includes(x)) errs.push(`ramas: el texto de la hipoteca debe contener «${x}»`);
      if (T.includes('con holgura') || T.includes('de comisión')) errs.push('ramas: la hipoteca no debe hablar de «holgura» ni de comisión por cambiar a fijo');
      for (const k of ['fijar']) for (const nd of ['alza_variable', 'alza_mixta']) if (c.nodos[nd].opciones.find(o => o.id === k).efectos[0].comision !== 0) errs.push('ramas: cambiar a fijo no lleva comisión');
      const fA = R.aplicar(c, R.aplicar(c, R.estadoInicial(c), [{op: 'prestamo', tipo: 'fija'}, {op: 'avanzarAnios', desde: 1, hasta: 5}]).estado, [{op: 'amortizar', importe: 20000, modo: 'plazo'}]), vA = R.aplicar(c, R.aplicar(c, R.estadoInicial(c), [{op: 'prestamo', tipo: 'variable'}, {op: 'avanzarAnios', desde: 1, hasta: 5}]).estado, [{op: 'amortizar', importe: 20000, modo: 'plazo'}]);
      if (fA.estado.comisiones !== 50 || vA.estado.comisiones !== 0) errs.push(`ramas: amortizar cuesta 0,25 % solo en tipo fijo (fija ${fA.estado.comisiones}, variable ${vA.estado.comisiones})`);
      if (R.pmt(150000, 3 / 1200, 300).toFixed(0) !== '711') errs.push('ramas: pmt debe dar 711 € (150.000 € al 3 % a 25 años, como la unidad hipoteca)');
    }
  }
  if (!casosR.length) errs.push('ramas: no hay ningún caso');

  // Motor: valores de referencia con un caso mínimo y casos límite.
  {
    const C = {capital: 1000, comision: 1, entrada: 10, velas: [[10, 11, 9.5, 10.5], [10.5, 12, 10.2, 11.8], [9, 9.2, 8, 8.5], [8.5, 14, 8.4, 13.9]], nodos: {}};
    const A = (e, f) => R.aplicar(C, e, f), e0 = R.estadoInicial(C);
    const b = A(e0, [{op: 'buy', shares: 20, price: 10}, {op: 'setStop', price: 9}]);
    if (b.estado.cash !== 799 || b.estado.pos !== 20 || R.riesgoAbierto(b.estado) !== 20 || b.estado.riesgo0 !== 20 || R.precioMedio(b.estado) !== 10) errs.push('motor: compra y stop: ' + JSON.stringify(b.estado));
    if (e0.pos !== 0 || e0.cash !== 1000) errs.push('motor: modificó el estado de origen');
    const b2 = A(b.estado, [{op: 'setStop', price: 8}]);
    if (b2.estado.riesgo0 !== 20 || b2.estado.stop !== 8) errs.push('motor: el riesgo inicial se fija con el primer stop y no cambia si el stop se mueve después');
    if (A(b.estado, [{op: 'buy', shares: 10, price: 10}]).estado.riesgo0 !== 20 || R.riesgoAbierto(A(b.estado, [{op: 'buy', shares: 10, price: 10}]).estado) !== 30) errs.push('motor: añadir acciones no cambia el riesgo inicial (R) pero sí el riesgo abierto (30)');
    const v = A(b.estado, [{op: 'sell', fraction: 0.5, price: 12}]);
    if (v.estado.pos !== 10 || v.estado.cash !== 799 + 120 - 1 || R.precioMedio(v.estado) !== 10) errs.push('motor: venta parcial: ' + JSON.stringify(v.estado));
    if (A(b.estado, [{op: 'sell', all: true, price: 12}]).estado.pos !== 0) errs.push('motor: venta total');
    if (A({...b.estado, pos: 99, costo: 990}, [{op: 'sell', fraction: 0.5, price: 12}]).estado.pos !== 50) errs.push('motor: la mitad se redondea hacia abajo (quedan 50 de 99)');
    const hueco = A(b.estado, [{op: 'run', desde: 2, hasta: 3}]);
    if (hueco.estado.pos !== 0 || hueco.eventos[hueco.eventos.length - 1].p !== 9 || hueco.eventos[hueco.eventos.length - 1].i !== 2) errs.push('motor: hueco bajo el stop: se vende al stop si abre por encima y a la apertura si abre por debajo (aquí abre en 9, stop 9): ' + JSON.stringify(hueco.eventos));
    const h2 = A({...b.estado, stop: 9.5}, [{op: 'run', desde: 2, hasta: 3}]);
    if (h2.eventos[0].p !== 9) errs.push('motor: abrir por debajo del stop vende a la apertura');
    const gap = A({...b.estado, stop: 9.5}, [{op: 'run', desde: 1, hasta: 2}]);  // la vela 2 es un hueco (abre en 9, bajo el stop de 9,5)
    if (gap.estado.pos !== 0 || gap.eventos[0].p !== 9 || gap.eventos[0].i !== 2) errs.push('motor: un hueco bajo el stop en la última vela del tramo debe ejecutarse a la apertura');
    const libre = A(b.estado, [{op: 'run', desde: 0, hasta: 1}]);
    if (libre.estado.pos !== 20 || libre.estado.last !== 11.8) errs.push('motor: sin tocar el stop se valora al último cierre');
    const tr = A(b.estado, [{op: 'trail', desde: 1, hasta: 3, dist: 1}]);
    // máximo 12 → stop 11 (sube desde 9); la vela 2 abre en 9 por debajo: se vende a la apertura (9).
    if (tr.estado.pos !== 0 || tr.eventos[0].p !== 9 || tr.eventos[0].i !== 2) errs.push('motor: stop de seguimiento con hueco: ' + JSON.stringify(tr.eventos));
    const tr2 = A(b.estado, [{op: 'trail', desde: 0, hasta: 1, dist: 3}]);
    if (tr2.estado.pos !== 20 || tr2.estado.stop !== 9 || tr2.estado.last !== 11.8) errs.push('motor: el stop de seguimiento nunca baja ni vende sin tocarse: ' + JSON.stringify(tr2.estado));
    for (const [f, msg] of [[[{op: 'buy', shares: 1000, price: 10}], 'compra sin efectivo'], [[{op: 'sell', shares: 1, price: 10}], 'venta sin posición'], [[{op: 'buy', shares: 20, price: 10}, {op: 'sell', shares: 21, price: 10}], 'vender más de lo que se tiene'], [[{op: 'sell', all: true, price: 10}], 'vender todo sin posición'], [[{op: 'x'}], 'efecto desconocido']]) {
      let fallo = false; try { A(e0, f); } catch (e) { fallo = true; }
      if (!fallo) errs.push('motor: debe rechazar ' + msg);
    }
    const rs = R.resultado(C, A(b.estado, [{op: 'sell', all: true, price: 12}]).estado);
    if (rs.neto !== 38 || rs.r !== 38 / 20 || rs.capital !== 1038) errs.push('motor: resultado: ' + JSON.stringify(rs));
  }

  // Motor sin stop (medida «pct»): aportaciones, rebalanceo con banda, inversión y venta del fondo, comisión y errores.
  {
    const C = {medida: 'pct', capital: 1000, liquidez: 200, comision: 0, pesoObjetivo: 0.8, entrada: 10, velas: [[10, 10, 10, 10], [10, 10, 8, 8], [8, 10, 8, 10], [10, 12, 10, 12.5]], nodos: {}};
    const A = (e, f, cc = C) => R.aplicar(cc, e, f), e0 = R.estadoInicial(C);
    if (e0.pos !== 80 || e0.cash !== 200 || e0.aportado !== 1000 || R.pesoFondo(e0) !== 0.8 || R.resultado(C, e0).neto !== 0 || R.resultado(C, e0).pct !== 0) errs.push('motor pct: estado inicial: ' + JSON.stringify(e0));
    const a = A(e0, [{op: 'aporte', importe: 100}, {op: 'avanzar', desde: 1, hasta: 2}]);   // 80 al fondo y 20 a liquidez cada mes: a 8 € y a 10 €
    if (Math.abs(a.estado.pos - (80 + 80 / 8 + 80 / 10)) > 1e-9 || a.estado.cash !== 240 || a.estado.aportado !== 1200 || a.estado.last !== 10 || a.eventos[0].t !== 'aportes' || a.eventos[0].total !== 200) errs.push('motor pct: aportaciones: ' + JSON.stringify(a));
    const pa = A(e0, [{op: 'avanzar', desde: 1, hasta: 3}]);
    if (pa.estado.aportado !== 1000 || pa.estado.last !== 12.5 || pa.eventos[0].t !== 'pausa' || pa.eventos[0].n !== 3) errs.push('motor pct: sin aporte hay pausa y se valora al último cierre: ' + JSON.stringify(pa));
    const r1 = R.resultado(C, pa.estado);
    if (r1.neto !== 200 || Math.abs(r1.pct - 20) > 1e-9 || r1.r !== 0 || r1.capital !== 1200) errs.push('motor pct: resultado = valor − aportado, en % de lo aportado: ' + JSON.stringify(r1));
    // Con el fondo a 8 € el peso es 640 ÷ 840 = 76,2 %: dentro de una banda de 5 puntos no se toca, sin banda sí se rebalancea.
    const b0 = A(e0, [{op: 'avanzar', desde: 1, hasta: 1}]).estado;
    const dentro = A(b0, [{op: 'rebalancear', peso: 0.8, banda: 0.05, vela: 1}]);
    if (dentro.estado.cash !== b0.cash || dentro.eventos[0].t !== 'enbanda') errs.push('motor pct: dentro de la banda no se rebalancea');
    const fuera = A(b0, [{op: 'rebalancear', peso: 0.8, banda: 0.02, vela: 1}]);
    if (Math.abs(R.pesoFondo(fuera.estado) - 0.8) > 1e-9 || fuera.eventos[0].t !== 'rebal' || Math.abs(fuera.estado.cash - 168) > 1e-9 || Math.abs(fuera.eventos[0].importe - 32) > 1e-9) errs.push('motor pct: rebalancear fuera de banda a 80 %: ' + JSON.stringify(fuera));
    const vt = A(b0, [{op: 'desinvertir', todo: true, vela: 1}]);
    if (vt.estado.pos !== 0 || vt.estado.cash !== 840 || A(vt.estado, [{op: 'rebalancear', peso: 0.8, banda: 0.05, vela: 2}]).estado.pos !== 67.2) errs.push('motor pct: vender todo y volver al 80 % con el rebalanceo: ' + JSON.stringify(vt.estado));
    const vm = A(b0, [{op: 'desinvertir', fraction: 0.5, vela: 1}]);
    if (vm.estado.pos !== 40 || vm.estado.cash !== 520) errs.push('motor pct: vender la mitad del fondo: ' + JSON.stringify(vm.estado));
    const lp = A(b0, [{op: 'perder', fraction: 0.25}]), lt = A(b0, [{op: 'perder', todo: true}]);
    if (lp.estado.pos !== 60 || lp.estado.cash !== b0.cash || lp.estado.aportado !== b0.aportado || lp.eventos[0].t !== 'pierde' || lp.eventos[0].n !== 20 || lt.estado.pos !== 0 || lt.estado.costo !== 0 || R.resultado(C, lt.estado).neto >= R.resultado(C, b0).neto || A(lt.estado, [{op: 'perder', todo: true}]).eventos.length) errs.push('motor pct: perder monedas sin cobrar nada (lo aportado no baja, sin pos no hay evento): ' + JSON.stringify(lp));
    const iv = A(b0, [{op: 'invertir', importe: 80, vela: 2}, {op: 'invertir', todo: true, vela: 2}]);
    if (Math.abs(iv.estado.pos - (80 + 200 / 10)) > 1e-9 || iv.estado.cash !== 0) errs.push('motor pct: invertir todo la liquidez: ' + JSON.stringify(iv.estado));
    const cc = {...C, comision: 2}, cm = A(e0, [{op: 'invertir', importe: 100, vela: 0}, {op: 'rebalancear', peso: 0.8, banda: 0.5, vela: 0}], cc);
    if (cm.estado.cash !== 98) errs.push('motor pct: la comisión se cobra en cada orden que mueve dinero y no en la que no hace nada: ' + cm.estado.cash);
    { let fallo = false; try { A(e0, [{op: 'invertir', importe: 500, vela: 1}]); } catch (e) { fallo = true; }
      if (!fallo) errs.push('motor pct: debe rechazar invertir más de la liquidez'); }
    if (e0.pos !== 80 || e0.cash !== 200) errs.push('motor pct: modificó el estado de origen');
  }

  // Estado: saneado, copia y fusión.
  {
    const ok = {intentos: 2, mejorProceso: 3, mejorEur: 10.5, mejorR: 1.2, fecha: '2026-01-01'};
    const c = sm.limpiarEscalares({...sm.DEF(), ramas: {a: ok, b: {...ok, intentos: 0}, c: 'x', d: {...ok, mejorEur: 'mucho'}, e: {...ok, fecha: 'ayer'}, f: {...ok, mejorProceso: 1.5}, g: {...ok, extra: 1}, h: {intentos: 1, mejorProceso: 1, mejorEur: 5, mejorPct: 3.2, fecha: '2026-01-01'}, i: {intentos: 1, mejorProceso: 1, mejorEur: 5, fecha: '2026-01-01'}}});
    if (JSON.stringify(Object.keys(c.ramas)) !== '["a","g","h"]' || 'extra' in c.ramas.g || JSON.stringify(c.ramas.h) !== JSON.stringify({intentos: 1, mejorProceso: 1, mejorEur: 5, mejorPct: 3.2, fecha: '2026-01-01'})) errs.push('ramas: el saneado debe conservar solo entradas válidas y sus cinco campos: ' + JSON.stringify(c.ramas));
    if (JSON.stringify(sm.limpiarEscalares({...sm.DEF(), ramas: [1]}).ramas) !== '{}' || JSON.stringify(sm.DEF().ramas) !== '{}') errs.push('ramas: valor por defecto o saneado de un valor que no es colección');
    const st = T.getState();
    if (T.leerCopia(JSON.stringify({app: 'rango', v: st.v, fecha: '2026-01-01', estado: {...st, ramas: null}})) !== null) errs.push('ramas: una copia con «ramas» inválido se acepta');
    const fu = T.fusionar({xp: 1, mod: 1, ramas: {a: {intentos: 2, mejorProceso: 2, mejorEur: 5, mejorR: 1, fecha: '2026-01-02'}}}, {xp: 1, mod: 2, ramas: {a: {intentos: 1, mejorProceso: 4, mejorEur: 9, mejorR: 0.5, fecha: '2026-01-01'}, b: ok}});
    if (JSON.stringify(fu.ramas.a) !== JSON.stringify({intentos: 2, mejorProceso: 4, mejorEur: 9, mejorR: 1, fecha: '2026-01-02'}) || !fu.ramas.b) errs.push('ramas: la fusión debe tomar el mayor de cada campo: ' + JSON.stringify(fu.ramas));
    const fp = T.fusionar({xp: 1, mod: 1, ramas: {p: {intentos: 1, mejorProceso: 1, mejorEur: 5, mejorPct: 3, fecha: '2026-01-02'}}}, {xp: 1, mod: 2, ramas: {p: {intentos: 2, mejorProceso: 3, mejorEur: 4, mejorPct: 7.5, fecha: '2026-01-01'}}});
    if (JSON.stringify(fp.ramas.p) !== JSON.stringify({intentos: 2, mejorProceso: 3, mejorEur: 5, mejorPct: 7.5, fecha: '2026-01-02'})) errs.push('ramas: la fusión de un caso sin stop debe tomar el mayor mejorPct y no inventar mejorR: ' + JSON.stringify(fp.ramas.p));
  }

  // Partida completa en la vista: entrada en «Hoy» y Herramientas, 30 XP solo la primera vez, proceso y resultado por separado.
  const c = casosR.find(x => x.id === 'tecnico-brisal-01');
  if (c) {
    const st = T.getState(), guarda = {track: st.track, skip: st.skipBasics, xp: st.xp, day: st.day, dayXp: st.dayXp, last: st.last, streak: st.streak, ramas: st.ramas, done: st.done, min: st.stats.min};
    st.skipBasics = true; T.setTrack('tecnico'); st.xp = 10; st.ramas = {}; T.goHome();
    let h = T.homeHTML();
    if (!/class="hoy-row rama-fila"[\s\S]*?<button class="btn line" data-act="rama" data-id="tecnico-brisal-01"/.test(h)) errs.push('ramas: «Hoy» no ofrece el caso como fila secundaria');
    if ((h.match(/class="btn primary"/g) || []).length > 1) errs.push('ramas: el inicio tiene más de un botón principal');
    if (h.includes('data-id="pasiva-caida-01"')) errs.push('ramas: «Hoy» de Técnico ofrece el caso de Pasiva');
    T.setTrack('pasiva'); h = T.homeHTML();
    if (!/class="hoy-row rama-fila"[\s\S]*?<button class="btn line" data-act="rama" data-id="pasiva-caida-01"/.test(h) || h.includes('data-id="tecnico-brisal-01"')) errs.push('ramas: «Hoy» de Pasiva debe ofrecer solo su caso');
    for (const [ruta, idc] of [['fundamental', 'fundamental-tesis-01'], ['cripto', 'cripto-caida-01'], ['derivados', 'opciones-collar-01'], ['personal', 'finanzas-hipoteca-01'], ['basico', 'basico-primera-01'], ['materias', 'materias-roll-01']]) {
      T.setTrack(ruta); h = T.homeHTML();
      if (!new RegExp(`class="hoy-row rama-fila"[\\s\\S]*?<button class="btn line" data-act="rama" data-id="${idc}"`).test(h) || (h.match(/data-act="rama"/g) || []).length !== 1) errs.push(`ramas: «Hoy» de ${ruta} debe ofrecer solo su caso`);
    }
    // Con las rutas avanzadas cerradas (sin progreso ni «saltar básicos»), Finanzas (siempre abierta) sigue ofreciendo su caso y Opciones no.
    { const dn = st.done; st.done = {}; st.skipBasics = false;
      try {
        T.setTrack('personal'); if (!T.homeHTML().includes('data-id="finanzas-hipoteca-01"')) errs.push('ramas: «Hoy» de Finanzas debe ofrecer su caso aunque las rutas avanzadas estén cerradas');
        T.setTrack('derivados'); if (T.homeHTML().includes('data-act="rama"')) errs.push('ramas: con las rutas avanzadas cerradas, Opciones no debe ofrecer su caso');
        T.setTrack('materias'); if (T.homeHTML().includes('data-act="rama"')) errs.push('ramas: con las rutas avanzadas cerradas, Materias primas no debe ofrecer su caso');
      } finally { st.done = dn; st.skipBasics = true; } }
    // Herramientas: con las rutas avanzadas cerradas, solo los casos de Básico y Finanzas (y la línea de que los demás se abren con ellas).
    { const dn = st.done, all0 = st.all; st.done = {}; st.skipBasics = false; st.all = false; T.abiertoParaTest(false);
      try {
        T.openHerramientas(); const hh = app.innerHTML, libres = casosR.filter(x => x.track === 'basico' || x.track === 'personal');
        if (!libres.length || libres.some(x => !hh.includes(`data-act="rama" data-id="${x.id}"`))) errs.push('ramas: Herramientas debe mostrar los casos de Básico y Finanzas con las rutas avanzadas cerradas');
        if (casosR.filter(x => !libres.includes(x)).some(x => hh.includes(`data-id="${x.id}"`))) errs.push('ramas: Herramientas muestra casos de rutas avanzadas cerradas');
        if (!hh.includes('Los casos de las demás rutas se abren con las rutas avanzadas')) errs.push('ramas: Herramientas no avisa de los casos de las rutas avanzadas');
        st.skipBasics = true; T.openHerramientas();
        if (!casosR.every(x => app.innerHTML.includes(`data-act="rama" data-id="${x.id}"`)) || app.innerHTML.includes('Los casos de las demás rutas')) errs.push('ramas: con las rutas avanzadas abiertas, Herramientas debe mostrar todos los casos sin aviso');
      } finally { st.done = dn; st.all = all0; st.skipBasics = true; } }
    T.setTrack('tecnico');
    T.openHerramientas(); if (!casosR.every(x => app.innerHTML.includes(`data-act="rama" data-id="${x.id}"`))) errs.push('ramas: Herramientas debe listar todos los casos'); T.goHome();
    const jugar = (ops) => {
      T.act('rama', {id: c.id});
      if (T.getView() !== 'rama') errs.push('ramas: no se abre la vista');
      let nodo = c.inicio, guard = 0;
      for (const op of ops) {
        const n = c.nodos[nodo], i = n.opciones.findIndex(o => o.id === op);
        if (!app.innerHTML.includes('data-act="ramaok" disabled') || !app.innerHTML.includes('<svg')) errs.push('ramas: la decisión debe empezar con «Confirmar» desactivado y con gráfico');
        T.act('ramapick', {i: String(i)}); T.act('ramaok');
        if (!app.innerHTML.includes(TX.ramaCalidad[n.opciones[i].calidad]) || !app.innerHTML.includes(TX.ramaConsecuencia) || /disabled/.test(app.innerHTML.match(/data-act="ramasig"[^>]*>/)[0])) errs.push(`ramas: ${op}: la consecuencia no muestra el veredicto del método`);
        T.act('ramasig'); nodo = n.opciones[i].next; if (++guard > 10) break;
      }
      return app.innerHTML;
    };
    const xp0 = st.xp, dxp0 = st.dayXp;
    h = jugar(['a48', 's47', 'mantener', 'mitad']);
    if (!h.includes('Caso completado') || !h.includes('Decisiones del método') || !h.includes('4 de 4') || !h.includes('+318,60 €') || !h.includes('+2,2 R')) errs.push('ramas: el resultado no muestra proceso (4 de 4) y resultado (+318,60 € y +2,2 R) por separado');
    if (!h.includes('+30 XP por completar') || st.xp - xp0 !== 30 || st.dayXp - dxp0 !== 30) errs.push('ramas: la primera vez da 30 XP (meta diaria incluida): ' + (st.xp - xp0));
    if (!h.includes(TX.ramaDefR.slice(0, 40))) errs.push('ramas: el resultado debe definir la R');
    if (!h.includes('no el de más euros')) errs.push('ramas: falta la aclaración de que el camino del método no es el de más euros');
    if (!h.includes('una buena decisión puede salir mal') && !h.includes('no prueba que la decisión fuera buena')) errs.push('ramas: falta la línea sobre decisión y resultado');
    if (!h.includes('data-act="home"') || !/class="btn primary" data-act="home"/.test(h) || (h.match(/class="btn primary"/g) || []).length !== 1) errs.push('ramas: el resultado debe tener un solo botón principal');
    const r1 = JSON.stringify(st.ramas[c.id]);
    if (st.ramas[c.id].intentos !== 1 || st.ramas[c.id].mejorProceso !== 4 || st.ramas[c.id].mejorEur !== 318.6 || st.ramas[c.id].mejorR !== 2.21) errs.push('ramas: resumen guardado: ' + r1);
    // Repetir con el peor camino: sin XP, el mejor proceso se conserva y se explica la diferencia con el método.
    T.act('ramarepetir');
    h = jugar(['a66', 's49']);
    if (!h.includes('Ya habías completado') || st.xp - xp0 !== 30) errs.push('ramas: repetir no debe dar XP');
    if (!h.includes('0 de 2') || !/−\d/.test(h) || !h.includes('Método:')) errs.push('ramas: el camino malo debe mostrar 0 de 2 decisiones del método, pérdida y lo que decía el método');
    if (st.ramas[c.id].intentos !== 2 || st.ramas[c.id].mejorProceso !== 4 || st.ramas[c.id].mejorEur !== 318.6) errs.push('ramas: repetir no debe empeorar el récord: ' + JSON.stringify(st.ramas[c.id]));
    // Mal proceso con más euros que el método: se avisa de que el resultado dependió de lo que vino después.
    T.act('ramarepetir');
    h = jugar(['a66', 's47', 'promediar', 'mitad']);
    if (!h.includes(TX.ramaMasQue.slice(0, 30))) errs.push('ramas: falta el aviso cuando un mal proceso gana más que el método');
    // Buen proceso con menos euros que otro camino.
    T.act('ramarepetir');
    h = jugar(['a30', 's47', 'mantener', 'mitad']);
    if (h.includes(TX.ramaMasQue.slice(0, 30))) errs.push('ramas: aviso de «ganaste más» sin que sea cierto');
    T.act('home');
    h = T.homeHTML();
    if (!/1\s*intento|2\s*intentos|4 intentos/.test(h) || !h.includes('mejor proceso: 4 de 4')) errs.push('ramas: «Hoy» no resume el caso hecho');
    if (!/data-act="rama"[^>]*>Repetir caso/.test(h)) errs.push('ramas: «Hoy» debe ofrecer repetir');
    // Salir a mitad no guarda nada.
    const antes = JSON.stringify(st.ramas);
    T.act('rama', {id: c.id}); T.act('ramapick', {i: '1'}); T.act('ramaok'); T.act('ramasalir');
    if (JSON.stringify(st.ramas) !== antes || T.getView() !== 'home') errs.push('ramas: salir a mitad no debe guardar nada y debe volver al inicio');
    T.openHerramientas(); T.act('rama', {id: c.id}); T.act('ramasalir');
    if (T.getView() !== 'herramientas') errs.push('ramas: abierto desde Herramientas, «Salir» debe volver allí');
    // Caso sin stop (pasiva-caida-01): panel con liquidez, participaciones, valor y peso; resultado en € y % sobre lo aportado, sin R.
    const cp = casosR.find(x => x.id === 'pasiva-caida-01');
    if (cp) {
      st.ramas = {}; st.xp = 10; T.setTrack('pasiva'); T.goHome();
      const jugarP = ops => {
        T.act('rama', {id: cp.id});
        let nodo = cp.inicio;
        for (const op of ops) {
          const n = cp.nodos[nodo], i = n.opciones.findIndex(o => o.id === op);
          if (!/Liquidez[\s\S]*Participaciones[\s\S]*Valor del fondo[\s\S]*Peso del fondo/.test(app.innerHTML) || /Stop|Riesgo abierto/.test(app.innerHTML.replace(/<p class="src">[\s\S]*?<\/p>/g, ''))) errs.push(`ramas: ${op}: la decisión debe mostrar liquidez y peso del fondo, sin stop ni riesgo`);
          T.act('ramapick', {i: String(i)}); T.act('ramaok');
          if (!/Liquidez[\s\S]*Participaciones[\s\S]*Peso del fondo[\s\S]*Total aportado/.test(app.innerHTML) || /Stop|Riesgo abierto/.test(app.innerHTML.replace(/<p class="src">[\s\S]*?<\/p>/g, ''))) errs.push(`ramas: ${op}: la consecuencia debe mostrar el estado de la cartera, sin stop ni riesgo`);
          T.act('ramasig'); nodo = n.opciones[i].next;
        }
        return app.innerHTML;
      };
      let hp = jugarP(['seguir', 'reb', 'plan', 'plan']);
      for (const x of ['Caso completado', '4 de 4', '+5.032,65 €', '+18,8 %', '26.750,00 €', '31.782,65 €', '+30 XP por completar']) if (!hp.includes(x)) errs.push('ramas: el resultado sin stop no muestra «' + x + '»');
      if (!hp.includes(TX.ramaDefPct.slice(0, 40)) || hp.includes(TX.ramaDefR.slice(0, 40)) || / R<|\d R\b/.test(hp.replace(/<[^>]*>/g, ' ').replace(/\bR\b(?= ÷)/g, ''))) errs.push('ramas: el resultado sin stop debe definir el % sobre lo aportado y no hablar de R');
      const rp = st.ramas[cp.id];
      if (!rp || rp.mejorPct !== 18.81 || 'mejorR' in rp || rp.mejorEur !== 5032.65 || rp.mejorProceso !== 4) errs.push('ramas: resumen guardado sin stop (mejorPct, sin mejorR): ' + JSON.stringify(rp));
      T.act('ramarepetir');
      hp = jugarP(['pausar', 'todo', 'esperar', 'vender']);
      if (!hp.includes('0 de 4') || !hp.includes('Método:') || !/−\d/.test(hp) || !hp.includes('Ya habías completado')) errs.push('ramas: el peor camino sin stop debe mostrar 0 de 4, pérdida y el método');
      if (st.ramas[cp.id].intentos !== 2 || st.ramas[cp.id].mejorPct !== 18.81 || 'mejorR' in st.ramas[cp.id]) errs.push('ramas: repetir no debe empeorar el récord ni escribir R: ' + JSON.stringify(st.ramas[cp.id]));
      T.act('ramarepetir');
      hp = jugarP(['mitad', 'reb', 'colchon', 'cien']);
      if (!hp.includes(TX.ramaMasQue.slice(0, 30))) errs.push('ramas: falta el aviso cuando un mal proceso supera al método sin stop');
      if (hp.includes(TX.ramaMasQuePctSolo.slice(0, 30))) errs.push('ramas: si el mal proceso gana más euros no debe salir la línea de «% mayor por aportar menos»');
      T.act('ramarepetir');
      hp = jugarP(['pausar', 'nada', 'colchon', 'cien']);   // 20,06 % frente a 18,81 %, pero 4.865,49 € frente a 5.032,65 €
      if (!hp.includes(TX.ramaMasQuePctSolo.slice(0, 30)) || hp.includes(TX.ramaMasQuePct.slice(0, 30))) errs.push('ramas: un % mayor con menos euros debe explicar que se aportó menos, no «superaste al método»');
      T.act('home'); hp = T.homeHTML();
      if (!hp.includes('data-id="pasiva-caida-01"') || !/Repetir caso/.test(hp)) errs.push('ramas: «Hoy» de Pasiva debe resumir y ofrecer repetir');
    }
    // Casos nuevos: Corvalis (con stop, velas semanales) y Moneda Norte (sin stop, con palabras propias y pérdida por una plataforma).
    const jugarCaso = (cc, ops, ruta) => {
      st.xp = 10; T.setTrack(ruta); T.goHome(); T.act('rama', {id: cc.id});
      let nodo = cc.inicio, pasos = [];
      for (const op of ops) {
        const n = cc.nodos[nodo], i = n.opciones.findIndex(o => o.id === op);
        if (i < 0) { errs.push(`ramas: ${cc.id}: no hay «${op}» en ${nodo}`); break; }
        T.act('ramapick', {i: String(i)}); T.act('ramaok'); pasos.push(app.innerHTML);
        T.act('ramasig'); nodo = n.opciones[i].next;
      }
      return {fin: app.innerHTML, pasos};
    };
    const cf = casosR.find(x => x.id === 'fundamental-tesis-01'), cc2 = casosR.find(x => x.id === 'cripto-caida-01');
    if (cf) {
      st.ramas = {};
      let r = jugarCaso(cf, ['a40', 'mantener', 'salir', 'esperar'], 'fundamental');
      for (const x of ['Caso completado', '4 de 4', '+166,00 €', '+1,0 R', '25.166,00 €', '+30 XP por completar']) if (!r.fin.includes(x)) errs.push('ramas: Corvalis: el resultado no muestra «' + x + '»');
      if (st.ramas[cf.id].mejorProceso !== 4 || st.ramas[cf.id].mejorEur !== 166 || st.ramas[cf.id].mejorR !== 1.04) errs.push('ramas: Corvalis: resumen guardado ' + JSON.stringify(st.ramas[cf.id]));
      if (!r.pasos[2].includes('Tu stop') && /stop salta/.test(r.pasos[2])) errs.push('ramas: Corvalis: la salida por tesis no debería activar el stop');
      T.act('ramarepetir');
      r = jugarCaso(cf, ['a40', 'mantener', 'mantener', 'esperar'], 'fundamental');
      if (!/stop salta en la semana 60/.test(r.pasos[3].replace(/<[^>]*>/g, '')) || /sesión/.test(r.pasos[3].replace(/<[^>]*>/g, '')) || !r.fin.includes('0 de 4') && !r.fin.includes('2 de 4')) errs.push('ramas: Corvalis: el stop debe saltar «en la semana 60» (velas semanales) y el resumen debe contar decisiones');
      T.act('ramarepetir');
      r = jugarCaso(cf, ['a62', 'mantener', 'mantener', 'vender'], 'fundamental');
      if (!r.fin.includes(TX.ramaMasQue.slice(0, 50)) || r.fin.includes(TX.ramaMasQuePct.slice(0, 50))) errs.push('ramas: Corvalis: falta el aviso en R cuando un mal proceso supera al método (o sale el de %)');
      T.act('ramasalir');
    }
    if (cc2) {
      st.ramas = {};
      let r = jugarCaso(cc2, ['reb', 'guardar', 'plan', 'plan'], 'cripto');
      for (const x of ['Caso completado', '4 de 4', '+2.380,55 €', '+6,6 %', '36.000,00 €', '38.380,55 €', '+30 XP por completar']) if (!r.fin.includes(x)) errs.push('ramas: Moneda Norte: el resultado no muestra «' + x + '»');
      if (!r.pasos[0].includes('Peso de Moneda Norte') || !r.pasos[0].includes('Resto de tus ahorros') || /Participaciones|Valor del fondo|Peso del fondo|Stop|Riesgo abierto/.test(r.pasos[0].replace(/<p class="src">[\s\S]*?<\/p>/g, '')) || !/Compras [\d.,]+\s€ de Moneda Norte/.test(r.pasos[0].replace(/<[^>]*>/g, ''))) errs.push('ramas: Moneda Norte: el panel y los eventos deben usar las palabras del caso (Moneda Norte, no «fondo»)');
      if (/ R<|\d R\b/.test(r.fin.replace(/<[^>]*>/g, ' ').replace(/\bR\b(?= ÷)/g, ''))) errs.push('ramas: Moneda Norte: el resultado no debe hablar de R');
      T.act('ramarepetir');
      r = jugarCaso(cc2, ['reb', 'todo', 'plan', 'plan'], 'cripto');
      if (!/Pierdes [\d.,]+ monedas/.test(r.pasos[1].replace(/<[^>]*>/g, ''))) errs.push('ramas: Moneda Norte: prestar todo debe mostrar la pérdida de las monedas');
      if (!r.fin.includes('3 de 4') || !r.fin.includes('Método:')) errs.push('ramas: Moneda Norte: prestar todo debe contar 3 de 4 y mostrar el método');
      T.act('ramarepetir');
      r = jugarCaso(cc2, ['nada', 'todo', 'colchon', 'cien'], 'cripto');
      if (!r.fin.includes(TX.ramaMasQuePct.slice(0, 50)) || r.fin.includes(TX.ramaMasQue.slice(0, 50))) errs.push('ramas: Moneda Norte: falta el aviso en % cuando un mal proceso supera al método (o sale el de R)');
      T.act('ramasalir');
    }
    const cb = casosR.find(x => x.id === 'basico-primera-01');
    if (cb) {
      st.ramas = {};
      let r = jugarCaso(cb, ['seguir', 'seguir', 'plan', 'subir'], 'basico');
      for (const x of ['Caso completado', '4 de 4', '+3.277,34 €', '+16,9 %', '19.400,00 €', '22.677,34 €', '+30 XP por completar']) if (!r.fin.includes(x)) errs.push('ramas: primera inversión: el resultado no muestra «' + x + '»');
      if (!r.pasos[0].includes('Dinero sin invertir') || /Liquidez|Stop|Riesgo abierto/.test(r.pasos[0].replace(/<p class="src">[\s\S]*?<\/p>/g, '')) || !/Aportas [\d.,]+\s€ en 6 meses: [\d.,]+\s€ al fondo y [\d.,]+\s€ a tu dinero sin invertir/.test(r.pasos[0].replace(/<[^>]*>/g, ''))) errs.push('ramas: primera inversión: el panel y los eventos deben usar «dinero sin invertir»');
      if (/ R<|\d R\b/.test(r.fin.replace(/<[^>]*>/g, ' ').replace(/\bR\b(?= ÷)/g, ''))) errs.push('ramas: primera inversión: el resultado no debe hablar de R');
      if (st.ramas[cb.id].mejorProceso !== 4 || st.ramas[cb.id].mejorEur !== 3277.34 || st.ramas[cb.id].mejorR !== undefined) errs.push('ramas: primera inversión: resumen guardado ' + JSON.stringify(st.ramas[cb.id]));
      T.act('ramarepetir');
      r = jugarCaso(cb, ['vender', 'volver', 'plan', 'subir'], 'basico');
      if (!r.fin.includes('3 de 4') || !r.fin.includes('Método:')) errs.push('ramas: primera inversión: vender y volver debe contar 3 de 4 y mostrar el método');
      if (!r.fin.includes(TX.ramaMasQuePct.slice(0, 50)) || r.fin.includes(TX.ramaMasQue.slice(0, 50))) errs.push('ramas: primera inversión: falta el aviso en % cuando un camino de peor proceso supera al método (o sale el de R)');
      T.act('ramarepetir');
      r = jugarCaso(cb, ['vender', 'fuera', 'esperar', 'vender'], 'basico');
      if (!r.fin.includes('0 de 4') || !/−\d/.test(r.fin.replace(/<[^>]*>/g, ''))) errs.push('ramas: primera inversión: el peor camino debe mostrar 0 de 4 y pérdida');
      T.act('ramasalir');
    }
    const cm = casosR.find(x => x.id === 'materias-roll-01'), tx2 = h => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    if (cm) {
      st.ramas = {};
      let r = jugarCaso(cm, ['mantener', 'reb', 'reb', 'plan'], 'materias');
      for (const x of ['Caso completado', '4 de 4', '+1.396,98 €', '+4,0 %', '35.300,00 €', '36.696,98 €', '+30 XP por completar']) if (!r.fin.includes(x)) errs.push('ramas: materias primas: el resultado no muestra «' + x + '»');
      const p0 = tx2(r.pasos[0]);
      if (!r.pasos[0].includes('Resto de la cartera') || !r.pasos[0].includes('Peso de materias primas') || /Liquidez|Peso del fondo|Stop|Riesgo abierto/.test(r.pasos[0].replace(/<p class="src">[\s\S]*?<\/p>/g, '')) || !/Aportas [\d.,]+\s€ en 8 meses: [\d.,]+\s€ al fondo de materias primas y [\d.,]+\s€ al resto de tu cartera/.test(p0)) errs.push('ramas: materias primas: el panel y los eventos deben usar «resto de la cartera» y «materias primas»: ' + p0.slice(0, 300));
      if (!tx2(r.pasos[1]).includes('Vendes') || !tx2(r.pasos[1]).includes('el peso de las materias primas pasa del')) errs.push('ramas: materias primas: aplicar la regla en el mes 20 debe vender lo que sobra y mostrar el peso: ' + tx2(r.pasos[1]).slice(0, 300));
      if (!tx2(r.pasos[3]).includes('El peso de las materias primas es el 13,5 %, dentro de la banda: no rebalanceas.')) errs.push('ramas: materias primas: en el mes 46 el método no rebalancea (13,5 %, dentro de la banda): ' + tx2(r.pasos[3]).slice(0, 300));
      if (/ R<|\d R\b/.test(r.fin.replace(/<[^>]*>/g, ' ').replace(/\bR\b(?= ÷)/g, ''))) errs.push('ramas: materias primas: el resultado no debe hablar de R');
      if (st.ramas[cm.id].mejorProceso !== 4 || st.ramas[cm.id].mejorEur !== 1396.98 || st.ramas[cm.id].mejorR !== undefined || st.ramas[cm.id].mejorPct !== 3.96) errs.push('ramas: materias primas: resumen guardado ' + JSON.stringify(st.ramas[cm.id]));
      T.act('ramarepetir');
      r = jugarCaso(cm, ['subir', 'subir', 'doblar', 'vender'], 'materias');
      if (!r.fin.includes('0 de 4') || !r.fin.includes('Método:') || !r.fin.includes(TX.ramaMasQuePct.slice(0, 50)) || r.fin.includes(TX.ramaMasQue.slice(0, 50))) errs.push('ramas: materias primas: perseguir el contado debe contar 0 de 4, mostrar el método y avisar de que un mal proceso superó al método');
      T.act('ramarepetir');
      r = jugarCaso(cm, ['recoger', 'subir', 'reb', 'plan'], 'materias');
      if (!r.fin.includes('2 de 4') || !/−\d/.test(r.fin.replace(/<[^>]*>/g, ''))) errs.push('ramas: materias primas: subir el peso por inflación y seguir el plan debe dar 2 de 4 y pérdida');
      T.act('ramasalir');
    }
    // Casos con opciones (en $) y con hipoteca (coste): la pantalla habla de dólares o de intereses y comisiones, nunca de R ni de ganancia.
    const co = casosR.find(x => x.id === 'opciones-collar-01'), ch = casosR.find(x => x.id === 'finanzas-hipoteca-01');
    const txt = h => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    if (co) {
      st.ramas = {};
      let r = jugarCaso(co, ['collar', 'equilibrado', 'cerrar', 'mantener'], 'derivados');
      const f = txt(r.fin);
      for (const x of ['Caso completado', '4 de 4', '−344,00 $', '−3,4 %', '+30 XP por completar', 'valor inicial de las acciones']) if (!f.includes(x)) errs.push(`ramas: collar: el resultado debe contener «${x}»`);
      if (/ R\b/.test(f.replace(/\bR\b(?= ÷)/g, '')) || / €/.test(f)) errs.push('ramas: collar: el resultado no debe hablar de R ni de euros: ' + f.slice(0, 200));
      if (!txt(r.pasos[1]).includes('Compras 1 contrato de put de 93,00 $ a 1,35 $ por acción') || !txt(r.pasos[1]).includes('Vendes 1 contrato de call de 109,00 $ a 0,75 $')) errs.push('ramas: collar: la consecuencia debe describir las dos opciones: ' + txt(r.pasos[1]).slice(0, 300));
      if (!txt(r.pasos[2]).includes('Resultado de esa opción: +265,00 $') || !txt(r.pasos[2]).includes('Resultado de esa opción: +65,00 $')) errs.push('ramas: collar: al cerrar debe mostrar +265,00 $ de la put y +65,00 $ de la call: ' + txt(r.pasos[2]).slice(0, 400));
      if (!r.pasos[1].includes('Put 93,00 $') && !r.pasos[1].includes('Put 93 (comprada)')) errs.push('ramas: collar: el gráfico debe marcar el ejercicio de la put');
      T.act('ramarepetir');
      r = jugarCaso(co, ['vender'], 'derivados');
      if (!txt(r.fin).includes('−2,00 $') || !txt(r.fin).includes('Superaste al camino del método en dólares')) errs.push('ramas: collar: vender debe dar −2,00 $ y avisar de que superó al método con una decisión que se aparta de él');
      T.act('ramarepetir');
      r = jugarCaso(co, ['put', 'vencer', 'mantener'], 'derivados');
      if (!txt(r.fin).includes('−206,00 $') || !txt(r.fin).includes('Superaste al camino del método en dólares')) errs.push('ramas: collar: put y dejar vencer debe dar −206,00 $ y el aviso de mal proceso que supera al método');
      T.act('ramasalir');
    }
    if (ch) {
      st.ramas = {};
      let r = jugarCaso(ch, ['fija', 'seguir', 'plazo'], 'personal');
      const f = txt(r.fin);
      for (const x of ['Caso completado', '3 de 3', '60.615,17 €', 'Intereses y comisiones', 'del préstamo', '+30 XP por completar', 'no el más barato']) if (!f.includes(x)) errs.push(`ramas: hipoteca: el resultado debe contener «${x}»`);
      if (/ R\b/.test(f.replace(/\bR\b(?= ÷)/g, '')) || /ganancia|Resultado hasta|\+\d[\d.,]* €|−\d[\d.,]* €/.test(f.replace(/Coste = intereses[^.]*\./, ''))) errs.push('ramas: hipoteca: la pantalla final no debe hablar de R ni de ganancia ni mostrar importes con signo: ' + f.slice(0, 300));
      if (!txt(r.pasos[0]).includes('Cuota mensual') || !txt(r.pasos[0]).includes('734,94 €') || !txt(r.pasos[0]).includes('30,6 % de tus ingresos (dentro del 35 %)') || /Stop|Riesgo abierto/.test(r.pasos[0])) errs.push('ramas: hipoteca: el panel debe mostrar la cuota y su peso sobre los ingresos: ' + txt(r.pasos[0]).slice(0, 400));
      if (st.ramas[ch.id].mejorEur !== -60615.17 || st.ramas[ch.id].mejorPct == null || st.ramas[ch.id].mejorR !== undefined) errs.push('ramas: hipoteca: resumen guardado ' + JSON.stringify(st.ramas[ch.id]));
      T.act('ramarepetir');
      r = jugarCaso(ch, ['variable', 'nada', 'nada'], 'personal');
      const g = txt(r.fin);
      if (!txt(r.pasos[0]).includes('por encima del 35 %') || !g.includes('0 de 3') || !g.includes('Método:')) errs.push('ramas: hipoteca: la variable sin hacer nada debe mostrar la cuota por encima del 35 % y 0 de 3');
      T.act('ramarepetir');
      r = jugarCaso(ch, ['fija', 'todo', 'todo'], 'personal');
      if (!txt(r.fin).includes('Pagaste menos que el método') || !txt(r.pasos[1]).includes('Te quedan 0,00 € de ahorros: por debajo del colchón')) errs.push('ramas: hipoteca: vaciar los ahorros debe salir por debajo del colchón y avisar de que pagaste menos que el método');
      T.act('ramasalir');
    }
    Object.assign(st, {skipBasics: guarda.skip, xp: guarda.xp, day: guarda.day, dayXp: guarda.dayXp, last: guarda.last, streak: guarda.streak, ramas: guarda.ramas, done: guarda.done}); st.stats.min = guarda.min; T.setTrack(guarda.track); T.goHome();
  }
}

// Rango Plus: división gratis/de pago (preparada, desactivada por defecto).
{
  const P = await import(pathToFileURL(path.join(root, 'src/plus.js')).href), cfg = await import(pathToFileURL(path.join(root, 'src/config.js')).href);
  const sm = await import(pathToFileURL(path.join(root, 'src/state.js')).href), st = T.getState();
  if (cfg.PLUS !== false) errs.push('plus: PLUS debe ser false por defecto');
  const fin = ['nomina', 'banco', 'facturas', 'irregulares', 'pagardeudas', 'objetivofecha', 'sueldoreal', 'iabase'];
  if (JSON.stringify(P.FINANZAS_GRATIS) !== JSON.stringify(fin)) errs.push('plus: FINANZAS_GRATIS no coincide con las 8 unidades acordadas');
  const U = id => T.FLAT.find(l => l.unit.id === id && l.kind === 'lesson'), tr = r => T.FLAT.filter(l => (l.unit.track || 'tecnico') === r && l.kind === 'lesson');
  const exp = (c, v, w) => { if (P.esGratis(c) !== v) errs.push(`plus: esGratis(${w}) debería ser ${v}`); };
  for (const l of tr('basico')) exp(l.id, true, l.id);
  for (const l of T.FLAT.filter(l => l.unit.track === 'basico' && l.kind === 'review')) exp(l.id, true, l.id);
  for (const id of fin) { exp(U(id).id, true, id); exp(id + '-rev', true, id + '-rev'); }
  exp(U('hipoteca').id, false, 'hipoteca'); exp('hipoteca-rev', false, 'hipoteca-rev');
  for (const id of ['rentabilidad', 'vacios', 'inmohipoteca', 'preciorenta', 'fiscalalquiler', 'flip', 'pisosocimi', 'inmoriesgos', 'turistico', 'inmocaso']) { exp(U(id).id, false, id); exp(id + '-rev', false, id + '-rev'); }
  for (const r of ['pasiva', 'materias', 'fundamental', 'tecnico', 'derivados', 'cripto']) {
    const L = tr(r); if (!L.length) continue; // ruta sin unidades: nada que comprobar
    const u0 = L[0].unit;
    exp(L[0].id, true, r + ' 1.ª lección'); exp(u0.lessons[1].id, false, r + ' 2.ª lección de la 1.ª unidad');
    exp(u0.id + '-rev', false, u0.id + '-rev');
    const otra = L.find(l => l.unit !== u0); exp(otra.id, false, r + ' 2.ª unidad');
    if (!P.guiaGratis(u0) || P.guiaGratis(otra.unit)) errs.push('plus: la guía gratis es solo la de la primera unidad de ' + r);
  }
  for (const k of ['casos', 'sim', 'tamano', 'dcf', 'pago', 'calc']) exp(k, false, k);
  for (const k of ['reto', 'srs', 'mercado', 'glosario', 'rapida']) exp(k, true, k);
  // Con PLUS apagado, todo está abierto.
  const lp = tr('cripto').slice(-1)[0];
  if (!P.puede(lp.id, st) || !P.puede('casos', st) || !P.accesoPlus(st)) errs.push('plus: con PLUS=false puede() debe ser siempre true');
  // Prueba por unidades: gratis solo sobre unidades gratuitas; el resto, de pago.
  for (const [id, v] of [[U('nomina').unit.id, true], [tr('basico')[0].unit.id, true], [U('hipoteca').unit.id, false], [tr('tecnico')[0].unit.id, false], [tr('pasiva')[0].unit.id, false]]) if (P.pruebaGratis(T.FLAT.find(l => l.unit.id === id).unit) !== v) errs.push(`plus: pruebaGratis(${id}) debería ser ${v}`);
  if (P.pruebaGratis(null) !== false) errs.push('plus: pruebaGratis(null) debe ser false');
  // Saneado de escalares y colecciones (copias y estado remoto).
  {
    const Z = o => sm.limpiarEscalares({...sm.DEF(), ...o});
    if (Z({all: 'false'}).all !== false || Z({skipBasics: 1}).skipBasics !== false || Z({medir: 'true'}).medir !== sm.DEF().medir) errs.push('estado: all/skipBasics/medir deben ser booleanos estrictos');
    if (Z({all: true}).all !== true) errs.push('estado: all:true debe conservarse');
    if (Z({mercado: {semana: '2026-W48', ok: '<b>x</b>', total: 6}}).mercado !== null) errs.push('estado: mercado con ok no numérico debe descartarse');
    if (Z({mercado: {semana: '2026-W48', ok: 7, total: 6}}).mercado !== null) errs.push('estado: mercado con ok > total debe descartarse');
    if (Z({mercado: {semana: '2026-W48', ok: 4, total: 6}}).mercado?.ok !== 4) errs.push('estado: mercado válido debe conservarse');
    if (Z({reto: {fecha: '2026-99-99', ok: true}}).reto !== null || Z({reto: {fecha: '2026-02-31', ok: true}}).reto !== null) errs.push('estado: reto con fecha imposible debe descartarse');
    if (Z({reto: {fecha: '2026-11-30', ok: true, x: 1}}).reto?.x !== undefined) errs.push('estado: reto con propiedades extra');
    if (Z({itin: '<img>'}).itin !== null) errs.push('estado: itin con caracteres raros debe descartarse');
    if (sm.fechaValida('2026-99-99') || sm.fechaValida('2026-02-29') || !sm.fechaValida('2028-02-29')) errs.push('estado: fechaValida debe comprobar el calendario real');
    const e = Z({srs: {'a-1': {step: 1, due: '2026-12-01', extra: '<b>', seguro: 'x'}}, done: {'a': {acc: 1, test: true, mala: 1}}, stats: {ex: {'a-1': {n: 1, f: 0, u: 1, zz: 2}}, min: 0}});
    if (JSON.stringify(e.srs['a-1']) !== '{"step":1,"due":"2026-12-01"}') errs.push('estado: srs debe reconstruirse sin propiedades extra');
    if (JSON.stringify(e.done.a) !== '{"acc":1,"test":true}') errs.push('estado: done debe reconstruirse sin propiedades extra');
    if (JSON.stringify(e.stats.ex['a-1']) !== '{"n":1,"f":0,"u":1}') errs.push('estado: stats.ex debe reconstruirse sin propiedades extra');
  }
  // S.plus nunca se acepta (localStorage, copias y estado remoto): siempre null.
  const L = x => sm.limpiarEscalares({...sm.DEF(), plus: x}).plus;
  if (sm.DEF().plus !== null) errs.push('plus: DEF().plus debe ser null');
  for (const m of [{hasta: '2999-01-01', x: 1}, {hasta: 'mañana'}, 'si', 5, [], {hasta: 20300101}, {}]) if (L(m) !== null) errs.push('plus: S.plus de usuario debe quedar en null: ' + JSON.stringify(m));
  if (P.plusLimpio({hasta: '2999-01-01'}) !== null) errs.push('plus: plusLimpio debe devolver siempre null');
  // Con PLUS simulado: una lección de pago abre «plus»; la gratis, no; con suscripción vigente, sí; vencida, no.
  const guarda = st.plus, pago = U('hipoteca'), gratis = tr('basico')[0], conCaso = T.FLAT.find(l => l.kind === 'lesson' && l.casos.length && P.esGratis(l) === false);
  T.plusParaTest(true);
  try {
    st.plus = null; T.goHome();
    if (!T.homeHTML().includes('Rango Plus')) errs.push('plus: el camino debe marcar con candado las lecciones de pago');
    T.act('open', {id: pago.id}); if (T.getView() !== 'plus') errs.push('plus: abrir una lección de pago debe abrir la vista plus (' + T.getView() + ')');
    let h = app.innerHTML;
    if (/NaN|undefined|null/.test(h) || !h.includes('<h1') || !h.includes('Rango Plus') || !h.includes('49,99 €') || !h.includes('6,99 €') || !h.includes('7 días de prueba')) errs.push('plus: la vista plus está incompleta o tiene NaN/undefined');
    if ((h.match(/btn primary/g) || []).length !== 1) errs.push('plus: la vista plus debe llevar un solo botón principal');
    T.act('plusvolver'); if (T.getView() !== 'home') errs.push('plus: «Volver» debe llevar al inicio');
    for (const a of ['sim', 'tamano', 'dcf', 'pago', 'calc']) { T.goHome(); T.act(a); if (T.getView() !== 'plus') errs.push(`plus: ${a} sin acceso debe abrir plus`); }
    T.goHome(); T.act('open', {id: gratis.id}); if (T.getView() === 'plus') errs.push('plus: una lección gratis no debe abrir plus');
    // Con Plus y sin acceso, la lección actual de cada ruta es la primera NO hecha que se puede abrir: las de pago se saltan y no bloquean las gratuitas.
    { const sd = st.done, sk = st.skipBasics; st.done = {}; st.skipBasics = true;
      const stt = T.statuses();
      for (const r of ['personal', 'pasiva', 'tecnico']) {
        const ls = T.FLAT.filter(l => l.unit && (l.unit.track || 'tecnico') === r), prim = ls.find(l => P.esGratis(l));
        if (!prim) continue;
        const cur = ls.filter(l => stt[l.id] === 'current');
        if (cur.length !== 1 || cur[0] !== prim) errs.push(`plus: la lección actual de ${r} debe ser la primera abrible (${prim.id}), no ${cur.map(l => l.id)}`);
      }
      st.done = sd; st.skipBasics = sk; }
    // Casos ramificados: el de Básico y el de Finanzas gratis; el resto, de pago (la acción abre plus).
    if (!P.puede('rama:basico-primera-01', st) || !P.puede('rama:finanzas-hipoteca-01', st) || P.puede('rama:opciones-collar-01', st) || P.puede('rama:fundamental-tesis-01', st)) errs.push('plus: casos ramificados gratis solo Básico y Finanzas');
    T.goHome(); T.act('rama', {id: 'opciones-collar-01'}); if (T.getView() !== 'plus') errs.push('plus: un caso ramificado de pago sin acceso debe abrir plus (' + T.getView() + ')');
    T.goHome();
    T.startRun(conCaso); if (T.getRun().queue.length !== conCaso.ex.length) errs.push('plus: sin acceso no se añade el caso real');
    { const C = await import(pathToFileURL(path.join(root, 'src/content.js')).href);
      if (C.exCount(conCaso) !== conCaso.ex.length) errs.push('plus: sin acceso la cifra de ejercicios no debe contar el caso real'); }
    // Prueba por unidades con Plus y sin acceso: solo unidades gratuitas (Básico); una ruta avanzada no tiene ninguna.
    T.goHome(); T.startNivel('tecnico'); if (T.getView() === 'lesson') errs.push('plus: la prueba por unidades de una ruta avanzada no debe usar unidades de pago');
    T.setTrack('tecnico'); if (T.homeHTML().includes('data-act="nivel"')) errs.push('plus: sin unidades gratuitas no debe ofrecerse la prueba por unidades');
    T.goHome(); T.startNivel('basico'); if (T.getView() !== 'lesson' || T.getRun().queue.length < 2) errs.push('plus: la prueba por unidades de Básico (gratis) debe funcionar');
    T.goHome();
    // Lo que escribe el usuario en su estado no da acceso.
    st.plus = {hasta: '2999-12-31'}; T.goHome();
    T.act('open', {id: pago.id}); if (T.getView() !== 'plus') errs.push('plus: S.plus editado a mano no debe dar acceso');
    if (P.accesoPlus(st)) errs.push('plus: accesoPlus(S) no debe mirar S.plus');
    // Copia importada con plus: se sanea y no da acceso.
    { const cp = T.leerCopia(JSON.stringify({app: 'rango', v: sm.STATE_V, estado: {...JSON.parse(JSON.stringify(st)), plus: {hasta: '2099-01-01'}}}));
      if (!cp || cp.estado.plus !== null) errs.push('plus: una copia importada con plus no se sanea');
      const f = T.fusionar({...JSON.parse(JSON.stringify(st)), plus: {hasta: '2099-01-01'}}, {...JSON.parse(JSON.stringify(st)), plus: {hasta: '2099-01-01'}});
      if (f.plus !== null) errs.push('plus: fusionar no debe propagar plus'); }
    // El acceso llega solo del servidor (fijarAcceso).
    st.plus = null; P.fijarAcceso({hasta: '2999-12-31'}); T.goHome();
    T.act('open', {id: pago.id}); if (T.getView() === 'plus') errs.push('plus: con acceso del servidor la lección de pago debe abrirse');
    T.startRun(conCaso); if (T.getRun().queue.length !== conCaso.ex.length + 1) errs.push('plus: con acceso se añade el caso real');
    { const C = await import(pathToFileURL(path.join(root, 'src/content.js')).href);
      if (C.exCount(conCaso) !== conCaso.ex.length + 1) errs.push('plus: con acceso la cifra de ejercicios cuenta el caso real'); }
    P.fijarAcceso({hasta: '2000-01-01'}); T.goHome();
    T.act('open', {id: pago.id}); if (T.getView() !== 'plus') errs.push('plus: una suscripción vencida no da acceso');
    P.fijarAcceso('basura'); if (P.accesoPlus(st)) errs.push('plus: un acceso del servidor inválido da acceso');
  } finally { T.plusParaTest(false); P.fijarAcceso(null); st.plus = guarda; T.goHome(); }
  T.act('open', {id: pago.id}); if (T.getView() === 'plus') errs.push('plus: con PLUS=false nada abre plus');
  T.goHome();
}

// Suscripción de Rango Plus (Stripe): el acceso con plan solo sale de la última respuesta del servidor, en memoria.
{
  const imp = f => import(pathToFileURL(path.join(root, f)).href);
  const P = await imp('src/plus.js'), A = await imp('src/acceso.js'), SU = await imp('src/suscripcion.js'), cfg = await imp('src/config.js');
  const V = await imp('src/views/plus.js'), LG = await imp('src/views/legal.js'), tx = (await imp('src/textos.js')).t, st = T.getState();
  if (cfg.PAGOS !== false || cfg.FUNDADORES !== false) errs.push('pagos: PAGOS y FUNDADORES deben ser false por defecto');
  if (!cfg.pagosVisibles('localhost') || !cfg.pagosVisibles('127.0.0.1') || cfg.pagosVisibles('getrango.app') || cfg.pagosVisibles('thedoneduardo.github.io')) errs.push('pagos: pagosVisibles solo en localhost mientras PAGOS=false');
  if (SU.pagosActivos()) errs.push('pagos: sin location no debe haber pagos');
  const ahora = Date.parse('2026-12-14T12:00:00Z'), fut = '2027-01-10T00:00:00.000Z', pas = '2026-12-01T00:00:00.000Z';
  const F = (estado, fin = fut, extra = {}) => ({precio: 'anual', estado, fin_periodo: fin, cancela_al_final: false, ...extra});
  if (A.tienePlus() !== false) errs.push('pagos: sin respuesta del servidor tienePlus debe ser false');
  for (const [f, v, w] of [[F('active'), true, 'active'], [F('trialing'), true, 'trialing'], [F('past_due', fut, {fallo_desde: '2026-12-10T00:00:00.000Z'}), true, 'past_due con fallo reciente'], [F('past_due', fut, {fallo_desde: '2026-12-05T00:00:00.000Z'}), false, 'past_due con fallo de hace más de 7 días'], [F('past_due'), false, 'past_due sin fallo_desde'], [F('past_due', fut, {fallo_desde: '2026-12-20T00:00:00.000Z'}), false, 'past_due con fallo_desde en el futuro'], [F('past_due', pas, {fallo_desde: '2026-12-10T00:00:00.000Z'}), false, 'past_due vencida'],
    [F('active', pas), false, 'active vencida'], [F('canceled'), false, 'canceled'], [F('incomplete'), false, 'incomplete'], [F('incomplete_expired'), false, 'incomplete_expired'], [F('unpaid'), false, 'unpaid'], [F('paused'), false, 'paused'],
    [F('active', null), false, 'sin fin_periodo'], [F('active', 'mañana'), false, 'fin no válido'], [F('<b>x</b>'), false, 'estado raro'], [null, false, 'null'], ['active', false, 'cadena'], [[], false, 'array']])
    if (A.tienePlus(f, ahora) !== v) errs.push(`pagos: tienePlus(${w}) debería ser ${v}`);
  const fl = SU.filaLimpia({...F('active'), precio: '<img>', extra: 1, cancela_al_final: 'true'});
  if (fl.precio !== null || fl.cancela_al_final !== false || 'extra' in fl) errs.push('pagos: filaLimpia debe sanear precio, booleano y propiedades extra');
  // S.plus (lo que escribe el usuario) no da acceso aunque haya respuesta vacía; solo la fila en memoria lo da.
  const guarda = st.plus; st.plus = {hasta: '2999-12-31'};
  if (A.tienePlus()) errs.push('pagos: S.plus no debe dar acceso');
  const pago = T.FLAT.find(l => l.unit.id === 'hipoteca' && l.kind === 'lesson');
  P.plusParaTest(true);
  try {
    st.plus = null; SU.fijarSuscripcion(null); T.goHome(); T.act('open', {id: pago.id});
    if (T.getView() !== 'plus') errs.push('pagos: sin suscripción una lección de pago debe abrir plus');
    SU.fijarSuscripcion(F('canceled')); T.goHome(); T.act('open', {id: pago.id});
    if (T.getView() !== 'plus') errs.push('pagos: suscripción cancelada no da acceso');
    SU.fijarSuscripcion(F('active', new Date(Date.now() + 864e5 * 20).toISOString())); T.goHome(); T.act('open', {id: pago.id});
    if (T.getView() === 'plus') errs.push('pagos: con suscripción activa de la respuesta del servidor la lección de pago debe abrirse');
    if (!A.tienePlus() || !P.accesoPlus(st)) errs.push('pagos: tienePlus/accesoPlus con suscripción activa');
    SU.fijarSuscripcion(F('active', pas)); if (P.accesoPlus(st)) errs.push('pagos: suscripción vencida da acceso');
  } finally { P.plusParaTest(false); SU.fijarSuscripcion(null); st.plus = guarda; T.goHome(); }
  // Con PLUS=false (producción) nadie ve nada de pago ni se pide nada.
  { const h = V.plusHTML(false); if (/data-act="(pagar|portal)"/.test(h) || !h.includes('7 días de prueba')) errs.push('pagos: sin pagos activos la vista plus no debe tener botones de pago'); }
  // Vista de planes con pagos activos
  {
    SU.fijarSuscripcion(null);
    const h = V.plusHTML(true);
    if (/NaN|undefined|null/.test(h) || !h.includes('data-plan="anual"') || !h.includes('data-plan="mensual"') || !h.includes('49,99 €') || !h.includes('6,99 €') || !h.includes('7 días') || !h.includes('IVA incluido')) errs.push('pagos: vista de planes incompleta');
    if (h.includes('data-plan="fundadores"')) errs.push('pagos: fundadores solo con FUNDADORES=true');
    if ((h.match(/btn primary/g) || []).length !== 1 || !/btn primary" data-act="pagar" data-plan="anual"/.test(h)) errs.push('pagos: el plan anual debe ser el único botón principal');
    SU.fijarSuscripcion(F('active', new Date(Date.now() + 864e5 * 20).toISOString(), {cancela_al_final: true}));
    const g = V.plusHTML(true);
    if (!g.includes('data-act="portal"') || g.includes('data-act="pagar"') || !g.includes('no se renovará') || /NaN|undefined|null/.test(g)) errs.push('pagos: con plan activo la vista debe ofrecer gestionar la suscripción');
    SU.fijarSuscripcion(null);
  }
  // Textos
  for (const [e, c] of [['trialing', false], ['trialing', true], ['active', false], ['active', true], ['past_due', false], ['canceled', false]]) {
    const x = tx.suscEstado('anual', e, '10 de enero de 2027', c);
    if (!x || /undefined|NaN/.test(x)) errs.push('pagos: texto de estado ' + e);
  }
  if (V.suscResumen(null, true) !== tx.suscSin || !V.suscResumen(F('active'), true).includes('anual')) errs.push('pagos: suscResumen');
  if (V.suscResumen(null, false) !== tx.suscOffline) errs.push('pagos: sin haber leído el servidor debe decir que no se pudo comprobar el plan');
  if (V.suscResumen(F('past_due', pas), true) !== tx.suscProblemaPago || /undefined|NaN/.test(tx.suscEstado('anual', 'past_due', '', false)) || /\d{4}/.test(tx.suscEstado('anual', 'past_due', '10 de enero de 2027', false))) errs.push('pagos: past_due debe hablar del problema de pago sin fecha de fin');
  // Estados de la interfaz con pagos activos: botones según el estado, espera, sin conexión y texto de la prueba gratis.
  {
    const CU = await imp('src/views/cuenta.js'), ses = (await imp('src/ui.js')).ses;
    const btn = h => (h.match(/data-act="(pagar|portal|plus)"/g) || []).join();
    const vivaFut = new Date(Date.now() + 864e5 * 20).toISOString();
    const casos = [
      ['sin fila (leída)', null, true, 'plus'], ['incomplete', F('incomplete', null, {tuvo: false}), true, 'plus'], ['canceled', F('canceled'), true, 'plus'], ['incomplete_expired', F('incomplete_expired'), true, 'plus'],
      ['active', F('active', vivaFut), true, 'portal'], ['trialing', F('trialing', vivaFut), true, 'portal'], ['past_due', F('past_due', pas), true, 'portal'], ['unpaid', F('unpaid'), true, 'portal'],
    ];
    for (const [w, f, leyo, esperado] of casos) {
      f ? SU.fijarSuscripcion({...f, stripe_subscription: f.tuvo === false ? '' : 'sub_1'}) : (leyo ? SU.fijarSuscripcion(null) : SU.olvidarSuscripcion());
      const c = CU.planHTML(true);
      if (btn(c) !== `data-act="${esperado}"`) errs.push(`pagos: botón de la cuenta con ${w}: ${btn(c)} (esperado ${esperado})`);
    }
    // Sin leer el servidor (sin conexión): no se ofrece pagar y se dice por qué
    SU.olvidarSuscripcion();
    { const c = CU.planHTML(true), p = V.plusHTML(true);
      if (btn(c) !== '' || !c.includes(tx.suscOffline) || c.includes(tx.suscSin)) errs.push('pagos: sin conexión la cuenta no debe ofrecer pagar ni decir «sin suscripción»');
      if (/data-act="pagar"/.test(p) || !p.includes(tx.suscOffline)) errs.push('pagos: sin conexión la vista de planes no debe ofrecer pagar'); }
    // Prueba gratis: solo sin fila o con fila incomplete sin suscripción
    SU.fijarSuscripcion(null);
    if (!V.plusHTML(true).includes(tx.suscElegirAnual) || V.plusHTML(true).includes(tx.suscElegirAnualSin)) errs.push('pagos: sin fila debe ofrecer los 7 días gratis');
    SU.fijarSuscripcion({...F('incomplete', null), stripe_subscription: ''});
    if (!V.plusHTML(true).includes(tx.suscElegirAnual)) errs.push('pagos: incomplete sin suscripción debe seguir ofreciendo la prueba');
    for (const e of ['incomplete', 'canceled', 'incomplete_expired']) {
      SU.fijarSuscripcion({...F(e, null), stripe_subscription: 'sub_1'});
      const h = V.plusHTML(true);
      if (h.includes(tx.suscElegirAnual) || !h.includes(tx.suscElegirAnualSin) || h.includes('7 días')) errs.push('pagos: con una suscripción previa (' + e + ') no hay prueba gratis');
    }
    if (!SU.puedePrueba(null) || SU.puedePrueba(SU.filaLimpia({...F('canceled'), stripe_subscription: 'sub_1'}))) errs.push('pagos: puedePrueba');
    // Mientras se confirma: botones desactivados y mensaje; al agotarse, sin planes
    SU.fijarSuscripcion(null);
    ses.pagoConfirmando = true;
    { const h = V.plusHTML(true), c = CU.planHTML(true);
      if (!/data-act="pagar" data-plan="(anual|mensual)" disabled/.test(h) || /data-act="pagar"(?![^>]*disabled)/.test(h) || !h.includes(tx.suscConfirmando)) errs.push('pagos: confirmando: los planes deben estar desactivados con el aviso');
      if (/data-act="plus"(?![^>]*disabled)/.test(c) || !c.includes(tx.suscConfirmando)) errs.push('pagos: confirmando: «Ver planes» debe estar desactivado'); }
    ses.pagoConfirmando = false; ses.pagoSinConfirmar = true;
    { const h = V.plusHTML(true); if (/data-act="pagar"/.test(h) || !h.includes(tx.suscSinConfirmar)) errs.push('pagos: sin confirmar: no se ofrecen planes y se explica'); }
    ses.pagoSinConfirmar = false;
    // Espera con la fila que llega tarde (leerSuscripcion inyectada)
    {
      const e = {}, vistos = []; let n = 0;
      const leer = async () => { n++; if (n === 4) SU.fijarSuscripcion(F('active', vivaFut)); else SU.fijarSuscripcion(null); };
      const dormir = async () => { vistos.push(e.pagoConfirmando); };
      const ok = await SU.confirmarSuscripcion({leer, tienePlus: () => A.tienePlus(), estado: e, dormir});
      if (!ok || n !== 4 || vistos.length !== 3 || vistos.some(v => v !== true) || e.pagoConfirmando !== false || e.pagoSinConfirmar !== false) errs.push(`pagos: espera con fila tardía: ok=${ok} n=${n} vistos=${vistos}`);
      const e2 = {}, esp = []; let m = 0;
      const ok2 = await SU.confirmarSuscripcion({leer: async () => { m++; throw new Error('sin red'); }, tienePlus: () => false, estado: e2, dormir: async ms => { esp.push(ms); }});
      const suma = esp.reduce((a, b) => a + b, 0);
      if (ok2 || e2.pagoConfirmando !== false || e2.pagoSinConfirmar !== true || m !== esp.length + 1 || suma < 50000 || suma > 70000 || esp.some((x, i) => i && x < esp[i - 1])) errs.push(`pagos: espera agotada: ok=${ok2} lecturas=${m} suma=${suma}`);
      const e3 = {}; await SU.confirmarSuscripcion({leer: async () => {}, tienePlus: () => false, estado: e3, dormir: async () => {}, sigue: () => false});
      if (e3.pagoConfirmando !== false) errs.push('pagos: sin sesión la espera debe terminar');
    }
    SU.olvidarSuscripcion();
  }
  // Política de privacidad: Stripe solo cuando los pagos están activos
  if (/Stripe/.test(LG.privacidadHTML(true, true, false))) errs.push('pagos: la política no debe mencionar Stripe con los pagos apagados');
  { const p = LG.privacidadHTML(true, true, true); if (!p.includes('Stripe Payments Europe') || !p.includes('Managed Payments') || !p.includes('RGPD')) errs.push('pagos: la política debe describir Stripe con los pagos activos'); }
}

// Diario de operaciones: cálculo, saneado, estadísticas, fusión, copia y vista.
{
  const D = await import(pathToFileURL(path.join(root, 'src/diario.js')).href), sm = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
  const {t: TX} = await import(pathToFileURL(path.join(root, 'src/textos.js')).href);
  const mk = (o = {}) => ({id: 'a1', fecha: '2026-11-02', activo: 'Brisal', lado: 'largo', entrada: 50, stop: 48, salida: 55, acciones: 100, comision: 2, plan: {siguio: true}, nota: '', mod: 1, ...o});
  const cerca = (a, b) => Math.abs(a - b) < 1e-9;
  // Cálculo: riesgo, resultado y R, largo y corto.
  const L = mk(), C = mk({lado: 'corto', stop: 52, salida: 47, comision: 1});
  if (D.riesgoInicial(L) !== 200 || D.resultado(L) !== 498 || !cerca(D.resultadoR(L), 2.49)) errs.push('diario: largo: riesgo 200, resultado 498 y 2,49 R: ' + [D.riesgoInicial(L), D.resultado(L), D.resultadoR(L)]);
  if (D.riesgoInicial(C) !== 200 || D.resultado(C) !== 299 || !cerca(D.resultadoR(C), 1.495)) errs.push('diario: corto: resultado 299 y 1,495 R: ' + [D.resultado(C), D.resultadoR(C)]);
  if (D.resultado(mk({salida: null})) !== null || D.resultadoR(mk({salida: null})) !== null) errs.push('diario: una operación abierta no tiene resultado');
  if (D.resultado(mk({salida: 47})) !== -302 || !cerca(D.resultadoR(mk({salida: 47})), -1.51)) errs.push('diario: pérdida de un largo: -302 € y -1,51 R');
  // Validación: riesgo 0, lado del stop, números y fechas.
  const err = (o) => D.operacionErrores(mk(o)).join();
  if (err({stop: 50}) !== 'riesgo') errs.push('diario: riesgo 0 debe rechazarse: ' + err({stop: 50}));
  if (err({stop: 52}) !== 'ladoStop' || err({lado: 'corto', stop: 48}) !== 'ladoStop') errs.push('diario: el stop debe estar del lado correcto');
  if (err({entrada: 0}) !== 'entrada,riesgo' && !err({entrada: 0}).startsWith('entrada')) errs.push('diario: entrada 0 debe rechazarse');
  for (const [o, k] of [[{acciones: -1}, 'acciones'], [{acciones: NaN}, 'acciones'], [{salida: 0}, 'salida'], [{salida: Infinity}, 'salida'], [{comision: -1}, 'comision'], [{fecha: '2026-02-30'}, 'fecha'], [{fecha: 'ayer'}, 'fecha'], [{activo: '   '}, 'activo'], [{lado: 'x'}, 'lado'], [{entrada: '50'}, 'entrada']]) if (!err(o).split(',').includes(k)) errs.push('diario: debe rechazar ' + JSON.stringify(o) + ' (' + k + '): ' + err(o));
  if (err({}) !== '' || err({salida: null, comision: null}) !== '') errs.push('diario: la operación de referencia (y abierta, sin comisión) debe ser válida');
  // Saneado: recorta, descarta lo inválido, quita el plan de lo abierto y el motivo si se siguió el plan.
  const lim = D.diarioLimpio([mk({activo: '  ' + 'x'.repeat(50) + '  ', nota: 'n'.repeat(300)}), mk({id: 'a1', activo: 'repetida'}), mk({id: 'b', stop: 50}), mk({id: 'c', salida: null, plan: {siguio: false, motivo: 'fomo'}}), mk({id: 'd', plan: {siguio: true, motivo: 'fomo'}}), mk({id: 'e', plan: {siguio: false, motivo: 'raro'}}), mk({id: 'f', comision: null}), mk({id: 'mal id!'}), 'x', null, mk({id: 'g', __proto__: {x: 1}, extra: 1})]);
  if (lim.map(x => x.id).join() !== 'a1,c,d,e,f,g') errs.push('diario: saneado: ids ' + lim.map(x => x.id));
  if (lim[0].activo.length !== 30 || lim[0].nota.length !== 200 || lim[0].activo !== 'x'.repeat(30)) errs.push('diario: saneado: activo ≤ 30 y nota ≤ 200');
  if (lim[1].plan.siguio !== null || 'motivo' in lim[1].plan || 'motivo' in lim[2].plan || 'motivo' in lim[3].plan || lim[4].comision !== 0 || 'extra' in lim[5]) errs.push('diario: saneado del plan o de campos sobrantes: ' + JSON.stringify(lim));
  if (D.diarioLimpio('x').length || D.diarioLimpio({}).length || D.diarioLimpio(null).length) errs.push('diario: lo que no es lista queda vacío');
  const muchas = D.diarioLimpio(Array.from({length: 600}, (_, i) => mk({id: 'm' + i, fecha: '2026-01-' + String(1 + i % 28).padStart(2, '0'), mod: i})));
  if (muchas.length !== 500) errs.push('diario: máximo 500 operaciones, hay ' + muchas.length);
  // Estadísticas: sin operaciones, todo ganado, abiertas ignoradas y una mezcla con valores de referencia.
  const s0 = D.diarioStats([]);
  if (s0.n !== 0 || s0.esperanza !== null || s0.acierto !== null || s0.rTotal !== 0 || s0.rachaPerdidas !== 0 || s0.planPct !== null || s0.motivoTop !== null || s0.mejorR !== null) errs.push('diario: sin operaciones: ' + JSON.stringify(s0));
  if (D.diarioStats(null).n !== 0 || D.diarioStats([mk({salida: null})]).n !== 0) errs.push('diario: las abiertas no cuentan');
  const sg = D.diarioStats([mk({id: '1'}), mk({id: '2', salida: 54})]);
  if (sg.n !== 2 || sg.acierto !== 100 || sg.perdidaMedia !== null || sg.rachaPerdidas !== 0 || !cerca(sg.esperanza, (2.49 + 1.99) / 2) || !cerca(sg.rTotal, 4.48)) errs.push('diario: todo ganado: ' + JSON.stringify(sg));
  // 1: +2,49 (plan) · 2: −1,01 (sin plan, fomo) · 3: −1,01 (sin plan, fomo) · 4: +0,99 (sin plan, movió) · 5: −1,01 (plan) · 6: +1,99 (plan); las fechas fijan el orden.
  const mezcla = [
    mk({id: '1', fecha: '2026-11-01'}), mk({id: '2', fecha: '2026-11-02', salida: 48, plan: {siguio: false, motivo: 'fomo'}}),
    mk({id: '3', fecha: '2026-11-03', salida: 48, plan: {siguio: false, motivo: 'fomo'}}), mk({id: '4', fecha: '2026-11-04', salida: 52, plan: {siguio: false, motivo: 'movio_stop'}}),
    mk({id: '5', fecha: '2026-11-05', salida: 48, plan: {siguio: true}}), mk({id: '6', fecha: '2026-11-06', salida: 54}), mk({id: '7', fecha: '2026-11-07', salida: null})];
  const sm1 = D.diarioStats(mezcla.slice().reverse()), R = [2.49, -1.01, -1.01, 0.99, -1.01, 1.99];
  const suma = R.reduce((a, b) => a + b, 0), gan = [2.49, 0.99, 1.99], per = [-1.01, -1.01, -1.01];
  if (sm1.n !== 6 || sm1.ganadas !== 3 || sm1.perdidas !== 3 || sm1.acierto !== 50 || !cerca(sm1.rTotal, suma) || !cerca(sm1.esperanza, suma / 6) || !cerca(sm1.rMedio, suma / 6)) errs.push('diario: mezcla: totales ' + JSON.stringify(sm1));
  if (!cerca(sm1.gananciaMedia, gan.reduce((a, b) => a + b) / 3) || !cerca(sm1.perdidaMedia, -1.01) || !cerca(sm1.mejorR, 2.49) || !cerca(sm1.peorR, -1.01)) errs.push('diario: mezcla: medias y extremos');
  if (sm1.rachaPerdidas !== 2) errs.push('diario: mayor racha de pérdidas 2 (en orden de fecha), sale ' + sm1.rachaPerdidas);
  if (sm1.planN !== 6 || sm1.nConPlan !== 3 || sm1.nSinPlan !== 3 || sm1.planPct !== 50 || sm1.motivoTop !== 'fomo') errs.push('diario: plan y motivo: ' + JSON.stringify([sm1.planN, sm1.nConPlan, sm1.nSinPlan, sm1.planPct, sm1.motivoTop]));
  if (!cerca(sm1.rConPlan, (2.49 - 1.01 + 1.99) / 3) || !cerca(sm1.rSinPlan, (-1.01 - 1.01 + 0.99) / 3)) errs.push('diario: R medio con y sin plan');
  if (D.diarioStats([mk({plan: {siguio: null}})]).planPct !== null) errs.push('diario: sin respuesta al plan no hay porcentaje');
  if (D.diarioStats([mk({salida: 50, comision: 0})]).rachaPerdidas !== 0 || D.diarioStats([mk({salida: 50, comision: 0})]).acierto !== 0) errs.push('diario: 0 R no es ganada ni perdida (sin comisión)');
  // Fusión por id con la última edición, y estado, copia y vista.
  const fu = D.fusionarDiario([mk({id: 'x', mod: 5, salida: 54}), mk({id: 'y', mod: 1})], [mk({id: 'x', mod: 9, salida: 56}), mk({id: 'z', mod: 2, fecha: '2026-12-01'}), {id: 'roto'}]);
  if (fu.map(o => o.id).join() !== 'z,x,y' || fu.find(o => o.id === 'x').salida !== 56) errs.push('diario: fusión: ' + JSON.stringify(fu.map(o => [o.id, o.salida])));
  if (D.fusionarDiario(undefined, undefined).length) errs.push('diario: fusión de nada');
  const rx = T.fusionar({xp: 1, mod: 1, diario: [mk({id: 'p', mod: 3})]}, {xp: 1, mod: 2, diario: [mk({id: 'p', mod: 7, salida: 60}), mk({id: 'q'})]});
  if (rx.diario.length !== 2 || rx.diario.find(o => o.id === 'p').salida !== 60) errs.push('diario: la fusión del estado no une por id');
  const st = T.getState();
  if (!Array.isArray(sm.DEF().diario) || sm.DEF().diario.length) errs.push('diario: valor por defecto');
  if (sm.limpiarEscalares({...sm.DEF(), diario: [mk(), {id: 'k', fecha: 'x'}]}).diario.length !== 1 || sm.limpiarEscalares({...sm.DEF(), diario: 'x'}).diario.length) errs.push('diario: limpiarEscalares debe sanear');
  if (sm.leerCopia(JSON.stringify({app: 'rango', v: st.v, fecha: '2026-01-01', estado: {...st, diario: {a: 1}}})) !== null) errs.push('diario: una copia con «diario» que no es lista se acepta');
  const guardado = st.diario;
  try {
    st.diario = [mk({id: 'cp'}), mk({id: 'abierta', salida: null})];
    const cp = sm.leerCopia(sm.exportar());
    if (!cp || !cp.estado.diario || cp.estado.diario.map(o => o.id).join() !== 'cp,abierta' || cp.estado.diario[0].resultado !== undefined) errs.push('diario: la copia de seguridad debe llevar el diario');
    const vieja = JSON.parse(sm.exportar()); delete vieja.estado.diario; const cv = sm.leerCopia(JSON.stringify(vieja));
    if (!cv || cv.estado.diario.length) errs.push('diario: una copia sin diario debe cargar con la lista vacía');
    // Vista: Herramientas la ofrece; la lista, el formulario (con errores), guardar, editar, cerrar y borrar con confirmación.
    st.diario = []; T.goHome(); T.openHerramientas();
    if (!app.innerHTML.includes('data-act="diario"')) errs.push('diario: Herramientas no ofrece el diario');
    T.act('diario'); if (T.getView() !== 'diario' || !app.innerHTML.includes(TX.diarioVacio) || (app.innerHTML.match(/class="btn primary"/g) || []).length !== 1) errs.push('diario: lista vacía');
    T.act('dianueva'); if (T.getView() !== 'diarioform' || (app.innerHTML.match(/class="btn primary"/g) || []).length !== 1) errs.push('diario: formulario nuevo');
    T.act('diaguardar'); if (T.getView() !== 'diarioform' || !app.innerHTML.includes('id="dErr"') || !app.innerHTML.includes(TX.diarioErr.entrada) || st.diario.length) errs.push('diario: guardar un formulario vacío debe mostrar errores y no guardar');
    const campo = (k, v) => T.diarioCampo(k, v);
    campo('activo', 'Brisal'); campo('entrada', '50,5'); campo('stop', '48'); campo('acciones', '100'); campo('comision', '2');
    T.act('diaguardar');
    const g1 = st.diario[0];
    if (T.getView() !== 'diario' || st.diario.length !== 1 || g1.entrada !== 50.5 || g1.salida !== null || g1.lado !== 'largo' || !app.innerHTML.includes(TX.diarioAbierta) || !app.innerHTML.includes('data-cerrar="1"')) errs.push('diario: guardar una operación abierta con coma decimal: ' + JSON.stringify(st.diario) + T.getView());
    T.act('diaeditar', {id: g1.id}); campo('salida', '55,5'); T.act('diaplan', {v: 'no'}); campo('motivo', 'movio_stop'); T.act('dialado', {v: 'corto'});
    T.act('diaguardar');
    if (T.getView() !== 'diarioform' || !app.innerHTML.includes(TX.diarioErr.ladoStopCorto)) errs.push('diario: un corto con el stop por debajo debe rechazarse');
    T.act('dialado', {v: 'largo'}); T.act('diaguardar');
    const g2 = st.diario[0];
    if (T.getView() !== 'diario' || st.diario.length !== 1 || g2.id !== g1.id || g2.salida !== 55.5 || g2.plan.siguio !== false || g2.plan.motivo !== 'movio_stop' || D.resultado(g2) !== 498 || !(g2.mod >= g1.mod)) errs.push('diario: cerrar la operación abierta: ' + JSON.stringify(g2));
    if (!app.innerHTML.includes('+1,99 R') || !app.innerHTML.includes('+498,00 €') || !app.innerHTML.includes('aria-label="R total"') && !app.innerHTML.includes(TX.diarioPocas(1))) errs.push('diario: la lista debe mostrar el resultado y la lectura previa a 3 operaciones');
    T.act('diaeditar', {id: g1.id}); T.act('diaborrar');
    if (st.diario.length !== 1 || !app.innerHTML.includes(TX.diarioBorrarConfirma)) errs.push('diario: borrar pide confirmación');
    T.act('diaborrar'); if (st.diario.length || T.getView() !== 'diario') errs.push('diario: la segunda pulsación borra');
    // Lecturas: con menos de 3 cerradas no hay interpretación; con pérdidas, la de revisar; con plan bajo y 3 de cada, el coste del plan.
    st.diario = [mk({id: 'l1', salida: 48}), mk({id: 'l2', fecha: '2026-11-03', salida: 49}), mk({id: 'l3', fecha: '2026-11-04', salida: 51})];
    T.act('diario'); if (!app.innerHTML.includes(TX.diarioLecPierde)) errs.push('diario: con esperanza ≤ 0 debe salir «revisa salidas y tamaño»');
    st.diario = [mk({id: 'm1'}), mk({id: 'm2', salida: 54}), mk({id: 'm3', salida: 53}), mk({id: 'n1', salida: 51, plan: {siguio: false, motivo: 'fomo'}}), mk({id: 'n2', salida: 49, plan: {siguio: false, motivo: 'fomo'}}), mk({id: 'n3', salida: 52, plan: {siguio: false, motivo: 'sin_plan'}}), mk({id: 'n4', salida: 51, plan: {siguio: false, motivo: 'otro'}})];
    const q = D.diarioStats(st.diario); T.act('diario');
    if (!app.innerHTML.includes(TX.diarioLecPlan(String(((q.rConPlan - q.rSinPlan).toFixed(2)).replace('.', ',')))) || !app.innerHTML.includes('<svg') || !app.innerHTML.includes(TX.diarioMotivos.fomo.toLowerCase())) errs.push('diario: lectura del coste de saltarse el plan, gráfico y motivo más habitual');
  } finally { st.diario = guardado; T.goHome(); }
  // Textos: cada error y cada motivo tienen su texto.
  for (const k of ['fecha', 'activo', 'lado', 'entrada', 'stop', 'acciones', 'salida', 'comision', 'riesgo', 'ladoStopLargo', 'ladoStopCorto']) if (!TX.diarioErr[k]) errs.push('textos: falta diarioErr.' + k);
  for (const m of D.MOTIVOS) if (!TX.diarioMotivos[m]) errs.push('textos: falta diarioMotivos.' + m);
}

// Logros: umbrales exactos, saneado, fusión y registro una sola vez al terminar una lección.
{
  const LG = await import(pathToFileURL(path.join(root, 'src/logros.js')).href), sm = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
  const {t: TX} = await import(pathToFileURL(path.join(root, 'src/textos.js')).href);
  const ids = n => Array.from({length: n}, (_, i) => 'l' + i);
  const ctx = {lecciones: ids(200), rutas: [ids(2), ['x1', 'x2']], metodo: [{id: 'r1', total: 4}]};
  const base = (o = {}) => ({...sm.DEF(), ...o});
  const doneN = n => Object.fromEntries(ids(n).map(i => [i, {acc: 1}]));
  const nv = (s, id) => LG.logrosDe(s, ctx)[id];
  // Frontera de cada umbral: justo debajo no cuenta, justo en él sí.
  const casos = [
    ['lecciones', n => base({done: doneN(n)}), [[0, 0], [1, 1], [9, 1], [10, 2], [49, 2], [50, 3], [149, 3], [150, 4], [200, 4]]],
    ['racha', n => base({streak: n}), [[2, 0], [3, 1], [6, 1], [7, 2], [29, 2], [30, 3], [99, 3], [100, 4]]],
    ['perfectas', n => base({stats: {ex: {}, min: 0, perfectas: n}}), [[4, 0], [5, 1], [24, 1], [25, 2], [99, 2], [100, 3]]],
    ['dominadas', n => base({dominadas: Object.fromEntries(ids(n).map(i => [i, '2026-12-01']))}), [[0, 0], [1, 1], [4, 1], [5, 2], [19, 2], [20, 3]]],
    ['guias', n => base({leidas: Object.fromEntries(ids(n).map(i => [i, '2026-12-01']))}), [[4, 0], [5, 1], [24, 1], [25, 2], [99, 2], [100, 3]]],
    ['repasos', n => base({stats: {ex: {}, min: 0, repasos: n}}), [[9, 0], [10, 1], [49, 1], [50, 2], [199, 2], [200, 3]]],
    ['xp', n => base({xp: n}), [[999, 0], [1000, 1], [4999, 1], [5000, 2], [19999, 2], [20000, 3]]],
    ['semanas', n => base({sim: Object.fromEntries(Array.from({length: n}, (_, i) => ['2026-W' + String(i + 1).padStart(2, '0'), {}]))}), [[0, 0], [1, 1], [3, 1], [4, 2], [11, 2], [12, 3]]],
  ];
  for (const [id, mk, filas] of casos) for (const [n, esperado] of filas) if (nv(mk(n), id) !== esperado) errs.push(`logros: ${id} con ${n} debería dar nivel ${esperado} y da ${nv(mk(n), id)}`);
  if (nv(base({done: {l0: {acc: 1}, x1: {acc: 1}}}), 'rutas') !== 0 || nv(base({done: {x1: {acc: 1}, x2: {acc: 1}}}), 'rutas') !== 1) errs.push('logros: una ruta cuenta solo con todas sus lecciones hechas');
  if (LG.medidas(base({done: {...doneN(2), x1: {acc: 1}, x2: {acc: 1}}}), ctx).rutas !== 2) errs.push('logros: dos rutas completas suman 2');
  if (nv(base({ramas: {r1: {mejorProceso: 3}}}), 'metodo') !== 0 || nv(base({ramas: {r1: {mejorProceso: 4}}}), 'metodo') !== 1) errs.push('logros: el caso ramificado pide todas las decisiones del método');
  // Racha máxima: se conserva aunque la racha actual vuelva a 1; los niveles guardados no bajan.
  if (nv(base({streak: 1, stats: {ex: {}, min: 0, rachaMax: 30}}), 'racha') !== 3) errs.push('logros: la racha máxima guardada cuenta');
  if (nv(base({logros: {lecciones: {nivel: 3, fecha: '2026-12-01'}}}), 'lecciones') !== 3) errs.push('logros: un nivel guardado no baja');
  // registrarLogros devuelve solo lo que sube y no repite.
  { const e = base({xp: 1200, streak: 4}), a = LG.registrarLogros(e, ctx, '2026-12-01'), b = LG.registrarLogros(e, ctx, '2026-12-02');
    if (a.map(x => x.id).sort().join() !== 'racha,xp' || b.length || e.logros.xp.fecha !== '2026-12-01' || e.stats.rachaMax !== 4) errs.push('logros: registrarLogros devuelve lo nuevo una sola vez: ' + JSON.stringify([a, b])); }
  // Saneado: ids ajenos, niveles fuera de rango, fechas imposibles, tipos raros y claves peligrosas.
  { const basura = JSON.parse('{"racha":{"nivel":2,"fecha":"2026-12-01"},"lecciones":{"nivel":99,"fecha":"2026-12-01"},"xp":{"nivel":1,"fecha":"2026-02-31"},"guias":{"nivel":1.5,"fecha":"2026-12-01"},"falso":{"nivel":1,"fecha":"2026-12-01"},"perfectas":"x","__proto__":{"nivel":1,"fecha":"2026-12-01"},"metodo":{"nivel":3,"fecha":"2026-12-01"}}');
    const c = sm.limpiarEscalares({...sm.DEF(), logros: basura, stats: {ex: {}, min: 0, perfectas: -3, repasos: 2.5, rachaMax: 'a'}});
    if (JSON.stringify(c.logros) !== JSON.stringify({racha: {nivel: 2, fecha: '2026-12-01'}})) errs.push('logros: saneado de S.logros: ' + JSON.stringify(c.logros));
    if (c.stats.perfectas !== 0 || c.stats.repasos !== 0 || c.stats.rachaMax !== 0) errs.push('logros: los contadores basura vuelven a 0');
    for (const v of ['texto', [1], null, 5]) if (JSON.stringify(sm.limpiarEscalares({...sm.DEF(), logros: v}).logros) !== '{}') errs.push('logros: S.logros no objeto → {}');
    const copia = JSON.stringify({app: 'rango', v: sm.STATE_V, fecha: '2026-12-01', estado: {...sm.DEF(), logros: [1]}});
    if (T.leerCopia(copia) !== null) errs.push('logros: una copia con logros que no es un objeto se rechaza'); }
  // Fusión: el mayor nivel de cada logro, en cualquier orden.
  { const A = {xp: 1, mod: 1, logros: {racha: {nivel: 2, fecha: '2026-11-01'}, xp: {nivel: 1, fecha: '2026-11-05'}}, stats: {ex: {}, min: 0, perfectas: 7, repasos: 0, rachaMax: 9}},
      B = {xp: 1, mod: 2, logros: {racha: {nivel: 3, fecha: '2026-12-01'}, lecciones: {nivel: 1, fecha: '2026-12-01'}}, stats: {ex: {}, min: 0, perfectas: 3, repasos: 4, rachaMax: 2}};
    const f = T.fusionar(A, B), g = T.fusionar(B, A);
    if (f.logros.racha.nivel !== 3 || f.logros.xp.nivel !== 1 || f.logros.lecciones.nivel !== 1 || Object.keys(f.logros).length !== 3) errs.push('logros: fusión con el mayor nivel: ' + JSON.stringify(f.logros));
    if (JSON.stringify(Object.entries(f.logros).sort()) !== JSON.stringify(Object.entries(g.logros).sort())) errs.push('logros: la fusión depende del orden');
    if (f.stats.perfectas !== 7 || f.stats.repasos !== 4 || f.stats.rachaMax !== 9) errs.push('logros: la fusión conserva el mayor contador'); }
  // Textos: cada logro tiene título, descripción por nivel y progreso; hay nombre para cada nivel.
  for (const l of LG.LOGROS) { const x = TX.logros[l.id]; if (!x || !x.titulo || !l.umbrales.every(u => x.d(u) && x.prog(0, u))) errs.push('textos: faltan los de logros.' + l.id); if (l.umbrales.length > TX.logroNiveles.length) errs.push('logros: más niveles que nombres en ' + l.id); }
  // Al terminar una lección que cruza un umbral: se registra, se celebra una vez y no se repite al repetirla.
  const st = T.getState(), copia = JSON.parse(JSON.stringify(st));
  try {
    const lecs = T.FLAT.filter(l => l.kind === 'lesson');
    st.done = Object.fromEntries(lecs.slice(0, 9).map(l => [l.id, {acc: 1}])); st.logros = {}; st.xp = 0; st.streak = 0; st.last = null; st.stats.perfectas = 0; st.stats.rachaMax = 0; st.stats.repasos = 0;
    const jugar = L => { T.startRun(L); let g = 0; while (g++ < 40 && !app.innerHTML.includes('Lección completada')) { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); } };
    jugar(lecs[9]);
    if (!st.logros.lecciones || st.logros.lecciones.nivel !== 2 || st.stats.perfectas !== 1) errs.push('logros: la lección 10 debe dar el nivel 2 de Lecciones y contar una perfecta: ' + JSON.stringify([st.logros, st.stats.perfectas]));
    if (!app.innerHTML.includes('class="logro-hito"') || !app.innerHTML.includes(TX.hitoLogro(TX.logros.lecciones.titulo, 'Plata'))) errs.push('logros: el resultado no celebra el logro nuevo');
    st.logros.lecciones.fecha = '2026-01-01';
    jugar(lecs[9]);
    if (app.innerHTML.includes('class="logro-hito"') && app.innerHTML.includes(TX.logros.lecciones.titulo)) errs.push('logros: el mismo nivel se celebra dos veces');
    if (st.logros.lecciones.fecha !== '2026-01-01' || st.logros.lecciones.nivel !== 2 || st.stats.perfectas !== 2) errs.push('logros: repetir una lección no debe reescribir el logro ni dejar de contar la perfecta');
    T.openStats();
    if (!app.innerHTML.includes('class="logros"') || !app.innerHTML.includes('aria-label="10 de 50 lecciones"') || !app.innerHTML.includes(TX.logrosVerTodos(LG.LOGROS.length))) errs.push('logros: la sección de estadísticas no muestra el progreso hacia el siguiente nivel');
    if (app.innerHTML.includes('undefined') || app.innerHTML.includes('NaN')) errs.push('logros: HTML roto en estadísticas');
    const nFilas = () => (app.innerHTML.match(/<li class="logro/g) || []).length;
    if (nFilas() >= LG.LOGROS.length) errs.push('logros: la sección debe salir plegada');
    T.act('logrosver'); if (nFilas() !== LG.LOGROS.length) errs.push('logros: «Ver todos» muestra todos'); T.act('logrosver');
  } finally { for (const k of Object.keys(st)) delete st[k]; Object.assign(st, copia); T.goHome(); }
}

// Misiones diarias, práctica rápida y pantalla de unidad completada.
{
  const MS = await import(pathToFileURL(path.join(root, 'src/misiones.js')).href), sm = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
  const {t: TX} = await import(pathToFileURL(path.join(root, 'src/textos.js')).href), LG = await import(pathToFileURL(path.join(root, 'src/logros.js')).href);
  const {today: hoyF} = await import(pathToFileURL(path.join(root, 'src/util.js')).href);
  const esc0 = x => String(x).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const todo = {guia: true, repaso: true, reto: true, rapida: true}, nada = {guia: false, repaso: false, reto: false, rapida: false};
  // Elección: determinista con la fecha, tres de grupos distintos y solo las posibles.
  const vistas = new Set();
  for (let d = 1; d <= 28; d++) {
    const f = '2027-01-' + String(d).padStart(2, '0'), a = MS.elegir(f, todo), b = MS.elegir(f, todo);
    if (a.join() !== b.join()) errs.push('misiones: la elección no es determinista para ' + f);
    a.forEach(i => vistas.add(i));
    if (a.length !== 3 || new Set(a.map(i => MS.misionDe(i).grupo)).size !== 3) errs.push('misiones: deben ser tres de grupos distintos: ' + a);
    const c = MS.elegir(f, nada);
    if (c.length !== 3 || c.some(i => ['guia', 'repaso', 'reto', 'rapida'].includes(i))) errs.push('misiones: elige una imposible: ' + c);
  }
  if (vistas.size < 6) errs.push('misiones: poca variedad en 28 días (' + [...vistas] + ')');
  for (const m of MS.MISIONES) if (!TX.misionTxt[m.id] || !(m.n > 0)) errs.push('textos: falta misionTxt.' + m.id);
  // Progreso, cobro y día completo (+10 por misión, +20 con las tres, una sola vez).
  {
    const h = '2026-12-05', s = {...sm.DEF(), day: h, dayXp: 25, leidas: {}, reto: null};
    MS.asegurar(s, h, nada); s.misiones.ids = ['lec2', 'xp30', 'guia'];
    if (s.misiones.prog.xp0 !== 25) errs.push('misiones: la de XP parte del XP que ya había');
    MS.anotar(s, h, 'lecciones'); const e = MS.estado(s, h);
    if (e[0].v !== 1 || e[0].hecha || MS.cobrar(s, h).nuevas.length) errs.push('misiones: una lección de dos no cumple');
    MS.anotar(s, h, 'lecciones'); s.dayXp = 55;
    let r = MS.cobrar(s, h);
    if (r.nuevas.join() !== 'lec2,xp30' || r.xp !== 20 || r.todas) errs.push('misiones: cobro de dos misiones ' + JSON.stringify(r));
    s.dayXp += 20;  // el bono propio no cuenta como XP de misión
    if (MS.progreso(MS.misionDe('xp30'), s, h) !== 30) errs.push('misiones: el XP de las propias misiones cuenta para la de XP');
    if (MS.cobrar(s, h).nuevas.length) errs.push('misiones: se cobra dos veces');
    s.leidas = {u1: h}; r = MS.cobrar(s, h);
    if (r.nuevas.join() !== 'guia' || r.xp !== 30 || !r.todas || s.stats.misionesDias !== 1) errs.push('misiones: las tres dan +10 y +20 y cuentan el día ' + JSON.stringify(r));
    if (MS.cobrar(s, h).xp !== 0 || s.stats.misionesDias !== 1) errs.push('misiones: el día completo se cuenta una vez');
    if (MS.estado(s, '2026-12-06').length) errs.push('misiones: otro día no hereda');
    const q = {...sm.DEF()}; MS.asegurar(q, h, nada); MS.anotar(q, h, 'racha', 3, 'max'); MS.anotar(q, h, 'racha', 2, 'max');
    if (q.misiones.prog.racha !== 3) errs.push('misiones: la racha guarda el máximo');
    const bas = sm.limpiarEscalares({...sm.DEF(), misiones: JSON.parse('{"fecha":"2026-12-05","ids":["lec1","falsa","lec1","xp30","reto","guia"],"prog":{"lecciones":-1,"racha":2.5,"repaso":4,"__proto__":{"x":1},"otro":3},"cobradas":["xp30","reto","zzz"]}')});
    if (bas.misiones.ids.join() !== 'lec1,xp30,reto' || bas.misiones.cobradas.join() !== 'xp30,reto' || bas.misiones.prog.lecciones !== 0 || bas.misiones.prog.racha !== 0 || bas.misiones.prog.repaso !== 4 || 'otro' in bas.misiones.prog) errs.push('misiones: saneado ' + JSON.stringify(bas.misiones));
    for (const v of ['x', [1], null, 7, {fecha: '2026-02-31'}]) if (sm.limpiarEscalares({...sm.DEF(), misiones: v}).misiones.fecha !== null) errs.push('misiones: valor raro no se descarta');
    // Fusión: mismo día = mayor contador y unión; otro día = el más reciente; sin depender del orden.
    const A = {fecha: h, ids: ['lec1', 'reto', 'perfecta'], prog: {lecciones: 1, racha: 4}, cobradas: ['lec1']}, B = {fecha: h, ids: ['lec1', 'reto', 'perfecta'], prog: {lecciones: 3}, cobradas: ['reto']}, C = {fecha: '2026-12-04', ids: ['xp30'], prog: {}, cobradas: []};
    const f1 = MS.fusionarMisiones(A, B), f2 = MS.fusionarMisiones(B, A);
    if (f1.prog.lecciones !== 3 || f1.prog.racha !== 4 || [...f1.cobradas].sort().join() !== 'lec1,reto' || JSON.stringify(f1.prog) !== JSON.stringify(f2.prog)) errs.push('misiones: fusión del mismo día ' + JSON.stringify(f1));
    if (MS.fusionarMisiones(C, A).fecha !== h || MS.fusionarMisiones(A, C).fecha !== h || MS.fusionarMisiones(null, undefined).fecha !== null) errs.push('misiones: gana el día más reciente');
    const fz = T.fusionar({xp: 1, mod: 1, misiones: A, stats: {ex: {}, min: 0, misionesDias: 2}}, {xp: 1, mod: 2, misiones: B, stats: {ex: {}, min: 0, misionesDias: 5}});
    if (fz.stats.misionesDias !== 5 || fz.misiones.prog.lecciones !== 3) errs.push('misiones: fusionar() no conserva misiones ni misionesDias');
  }
  // Logro «Misiones»: días con las tres completas.
  {
    const L = LG.logroDe('misiones'); if (!L || L.umbrales.join() !== '3,10,30') errs.push('logros: falta «Misiones» (3, 10, 30)');
    const ctx = {lecciones: [], rutas: [], metodo: []}, nv = n => LG.logrosDe({...sm.DEF(), stats: {ex: {}, min: 0, misionesDias: n}}, ctx).misiones;
    if (nv(2) !== 0 || nv(3) !== 1 || nv(10) !== 2 || nv(30) !== 3) errs.push('logros: umbrales de «Misiones»');
  }

  const st = T.getState(), copia = JSON.parse(JSON.stringify(st)), hoy = hoyF();
  try {
    const lecs = T.FLAT.filter(l => l.kind === 'lesson');
    const reset = done => { for (const k of Object.keys(st)) delete st[k]; Object.assign(st, JSON.parse(JSON.stringify(sm.DEF())), {legal: 99, objetivo: 'basico', done, diasXp: diasViejos()}); };
    const wrongOf = ex => ex.t === 'num' ? String(ex.a + 777).replace('.', ',') : ex.t === 'choice' ? (ex.a + 1) % ex.opts.length : right(ex);
    const jugar = L => { T.startRun(L); let g = 0; while (g++ < 60 && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); } };
    const fijas = (ids, extra = {}) => ({fecha: hoy, ids, prog: {lecciones: 0, racha: 0, repaso: 0, perfecta: 0, rapida: 0, xp0: 0, ...extra}, cobradas: []});
    // «Hoy»: bloque de misiones compacto, sin botones propios, y fila de práctica rápida con 5 ejercicios hechos.
    reset(Object.fromEntries(lecs.slice(0, 6).map(l => [l.id, {acc: 1}]))); st.xp = 100; st.streak = 2; st.last = hoy;
    const hi = T.homeHTML();
    if (!hi.includes('class="misiones"') || (hi.match(/<li class="mision/g) || []).length !== 3) errs.push('misiones: «Hoy» debe mostrar tres misiones');
    const i0 = hi.indexOf('class="misiones"'), bloque = hi.slice(i0, hi.indexOf('</ul>', i0));
    if (/<button/.test(bloque) || /undefined|NaN/.test(bloque)) errs.push('misiones: el bloque de «Hoy» no debe llevar botones ni datos rotos');
    if (!hi.includes('data-act="practica"') || !hi.includes(TX.rapidaFila(5))) errs.push('práctica rápida: falta la fila en «Hoy»');
    reset({}); st.xp = 100;
    if (T.homeHTML().includes('data-act="practica"')) errs.push('práctica rápida: no debe ofrecerse sin ejercicios hechos');
    // Práctica rápida: 5 preguntas mixtas, XP como una lección, no cuenta como lección ni entra en S.done; los fallos van al repaso.
    reset(Object.fromEntries(lecs.slice(0, 30).map(l => [l.id, {acc: 1}]))); const nDone = Object.keys(st.done).length;
    T.act('practica');
    let run = T.getRun();
    if (!run || run.L.kind !== 'rapida' || run.total !== 5 || new Set(run.queue.map(e => e.id)).size !== 5 || !run.queue.every(e => ['choice', 'num'].includes(e.t) && st.done[e.lesson])) errs.push('práctica rápida: debe lanzar 5 preguntas distintas de lecciones hechas');
    const ids5 = run.queue.map(e => e.id), xp0 = st.xp;
    for (let g = 0; g < 20 && T.getView() === 'lesson'; g++) { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
    if (T.getView() !== 'result' || !app.innerHTML.includes(TX.rapidaCompletada) || !app.innerHTML.includes('data-act="home">' + TX.continuar)) errs.push('práctica rápida: el resultado debe decir «Práctica completada» y llevar «Continuar»');
    { const hr = app.innerHTML, nHome = (hr.match(/data-act="home"/g) || []).length;
      if (hr.includes('Volver al inicio') || nHome !== 1) errs.push('práctica rápida: el resultado no debe llevar «Volver al inicio» junto a «Continuar»');
      if (!hr.includes('data-act="practica">' + TX.rapidaOtra)) errs.push('práctica rápida: con ejercicios suficientes debe ofrecer «Otra ronda»');
      // Sin lecciones hechas no hay preguntas para otra ronda: solo «Continuar».
      const doneG = st.done; st.done = {}; const h2 = T.resultHTML(); st.done = doneG;
      if (h2.includes('data-act="practica"') || h2.includes('Volver al inicio')) errs.push('práctica rápida: sin preguntas suficientes no debe ofrecerse «Otra ronda»'); }
    if (st.xp - xp0 < 60 || Object.keys(st.done).length !== nDone || st.stats.perfectas !== 0) errs.push('práctica rápida: 60 XP, sin tocar S.done ni las lecciones perfectas: ' + JSON.stringify([st.xp - xp0]));
    if (st.misiones.prog.rapida !== 1) errs.push('misiones: la práctica rápida debe contar para su misión');
    if (!ids5.every(i => !st.srs[i])) errs.push('práctica rápida: los aciertos no deben entrar en el repaso');
    // Resultado: la cifra grande suma lo de la lección y las misiones cobradas, con el desglose debajo (solo si hubo misiones).
    { const {ses: sesUi} = await import(pathToFileURL(path.join(root, 'src/ui.js')).href);
      const base = Object.assign({}, sesUi.lastRes, {kind: 'lesson', srs: false});
      sesUi.lastRes = Object.assign({}, base, {xp: 70, xpMis: 60}); const hm = T.resultHTML();
      if (!hm.includes('data-cuenta="130">+130') || !hm.includes(TX.xpDesglose(70, 0, 60)) || !hm.includes('70 de la lección · 60 de misiones')) errs.push('resultado: la cifra de XP debe sumar lección y misiones con su desglose');
      sesUi.lastRes = Object.assign({}, base, {xp: 70, xpMis: 0});
      if (T.resultHTML().includes('xp-desglose')) errs.push('resultado: sin misiones no debe haber desglose de XP'); }
    // Lección normal: el primer ejercicio fijo sale siempre primero y el resto se baraja (no en repasos ni exámenes).
    { let probadas = 0;
      for (const L of lecs.filter(l => l.ex.length >= 4).slice(0, 12)) {
        const firmas = new Set(); let primero = true;
        for (let k = 0; k < 12; k++) { T.startRun(Object.assign({}, L, {casos: []})); const q = T.getRun().queue; if (q[0] !== L.ex[0]) primero = false; firmas.add(q.map(e => e.id).join()); T.goHome(); }
        if (!primero) errs.push('orden: la lección ' + L.id + ' no empieza siempre por su primer ejercicio');
        if (firmas.size < 2) errs.push('orden: la lección ' + L.id + ' no baraja el resto de ejercicios');
        probadas++;
      }
      if (probadas < 5) errs.push('orden: pocas lecciones probadas (' + probadas + ')'); }
    T.goHome();
    // Repaso del día: «Continuar» y, solo si quedan vencidos, «Seguir repasando (N)».
    { const ids = Object.keys(st.done).length ? lecs.slice(0, 30).flatMap(l => l.ex).filter(e => e.id).slice(0, 14).map(e => e.id) : [];
      st.srs = Object.fromEntries(ids.map(i => [i, {step: 0, due: hoy}])); T.startSrs();
      const nQ = T.getRun().total; for (let g = 0; g < 40 && T.getView() === 'lesson'; g++) { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
      const hs = T.resultHTML(), quedan = Math.min(Object.values(st.srs).filter(x => x.due <= hoy).length, 10);
      if (hs.includes('Volver al inicio') || !hs.includes('data-act="home">' + TX.continuar)) errs.push('repaso del día: el resultado debe llevar «Continuar» y no «Volver al inicio»');
      if (quedan > 0 ? !hs.includes('data-act="srs">' + TX.repasoSeguir(quedan)) : hs.includes('data-act="srs"')) errs.push('repaso del día: «Seguir repasando» debe salir solo si quedan vencidos (' + quedan + ', sesión de ' + nQ + ')');
      st.srs = {}; T.goHome(); }
    T.act('practica'); run = T.getRun(); const primero = run.queue[0];
    give(primero, wrongOf(primero)); T.check();
    if (!st.srs[primero.id]) errs.push('práctica rápida: un fallo debe ir al repaso espaciado');
    T.goHome();
    // Prioriza puntos débiles y lo no aprendido.
    reset(Object.fromEntries(lecs.slice(0, 40).map(l => [l.id, {acc: 1}])));
    const pool = sm.rapidaPool(), debiles = pool.slice(0, 5);
    for (const e of pool.slice(5, 400)) st.aprendidos[e.id] = '2026-11-01';
    for (const e of debiles) st.stats.ex[e.id] = {n: 3, f: 2, u: 0};
    let hits = 0; for (let i = 0; i < 20; i++) hits += sm.rapidaElegir().filter(e => debiles.includes(e)).length;
    if (hits < 60) errs.push('práctica rápida: debe elegir primero los puntos débiles (' + hits + ' de 100)');
    if (sm.rapidaElegir().length !== 5) errs.push('práctica rápida: deben salir 5');
    reset({a1: {acc: 1}}); if (sm.rapidaElegir().length) errs.push('práctica rápida: sin ejercicios hechos no hay sesión');
    // La misión `rapida` solo es posible cuando la fila de «Hoy» sale (3 lecciones hechas o más y pool suficiente).
    {
      const VM = await import(pathToFileURL(path.join(root, 'src/views/misiones.js')).href);
      reset(Object.fromEntries(lecs.slice(0, 1).map(l => [l.id, {acc: 1}])));
      if (sm.rapidaPool().length >= sm.RAPIDA_N && (sm.rapidaVisible() || VM.misionesCtx(hoy).rapida)) errs.push('práctica rápida: con 1 lección hecha no debe ser visible ni posible como misión');
      for (let d = 1; d <= 28; d++) { const f = '2027-02-' + String(d).padStart(2, '0'); if (MS.elegir(f, VM.misionesCtx(f)).includes('rapida')) errs.push('misiones: «rapida» elegida con 1 lección hecha'); }
      reset(Object.fromEntries(lecs.slice(0, 3).map(l => [l.id, {acc: 1}])));
      if (sm.rapidaPool().length >= sm.RAPIDA_N && (!sm.rapidaVisible() || !VM.misionesCtx(hoy).rapida)) errs.push('práctica rápida: con 3 lecciones hechas debe ser visible y posible');
      let sale = false; for (let d = 1; d <= 60; d++) if (MS.elegir('2027-02-' + String(d % 28 + 1).padStart(2, '0') + (d > 28 ? '' : ''), VM.misionesCtx(hoy)).includes('rapida')) sale = true;
      if (!sale) errs.push('misiones: «rapida» nunca sale con 3 lecciones hechas');
    }

    // Una lección perfecta cumple misiones: aviso en el resultado, XP y contador de días con las tres.
    reset({}); st.xp = 50; st.streak = 1; st.last = hoy;
    const L1 = lecs[0]; st.misiones = fijas(['lec1', 'perfecta', 'xp30']);
    jugar(L1);
    if ([...st.misiones.cobradas].sort().join() !== 'lec1,perfecta,xp30') errs.push('misiones: una lección perfecta debe cumplir las tres: ' + JSON.stringify(st.misiones));
    const html = app.innerHTML;
    // Con 2 o más en la misma lección, una sola línea agrupada (las tres: 3 × 10 + 20 de bono = 50 XP).
    if (!html.includes(TX.hitoMisionesGrupoTodas(50)) || html.includes('Misión cumplida')) errs.push('misiones: el resultado debe agrupar las misiones en una línea');
    if (st.stats.misionesDias !== 1) errs.push('misiones: no cuenta el día con las tres');
    if (st.xp !== 50 + T.getRun().total * 10 + 10 + 30 + 20) errs.push('misiones: XP total inesperado ' + st.xp);
    // Racha de aciertos a la primera dentro de una lección.
    reset({}); st.misiones = fijas(['racha5', 'lec2', 'xp60']);
    T.startRun(lecs.find(l => l.ex.length >= 4)); for (let g = 0; g < 3; g++) { const ex = T.getRun().queue[0]; give(ex, right(ex)); T.check(); T.next(); }
    if (st.misiones.prog.racha !== 3) errs.push('misiones: la racha de aciertos debe contarse durante la lección (' + st.misiones.prog.racha + ')');
    T.goHome();
    // Guía leída = misión cumplida con +10 XP.
    reset({}); const ug = T.FLAT.find(l => l.unit.guia && l.unit.guia.length).unit; st.xp = 10;
    st.misiones = fijas(['guia', 'lec2', 'xp60']);
    T.act('guiahoy', {id: ug.id});
    for (let g = 0; g < 8 && T.getView() === 'guia' && !st.leidas[ug.id]; g++) T.act('guianext');
    if (!st.leidas[ug.id] || !st.misiones.cobradas.includes('guia') || st.xp !== 10 + 10 + 10) errs.push('misiones: leer la guía entera debe dar 10 + 10 XP: ' + JSON.stringify([st.xp, st.misiones.cobradas]));
    T.goHome();

    // Unidad completada: la última pieza lleva a la pantalla con vela, lo aprendido, barra y siguiente unidad.
    reset({});
    const u1 = lecs[0].unit, piezas = T.FLAT.filter(l => l.unit === u1), ultima = piezas[piezas.length - 1];
    for (const l of piezas.slice(0, -1)) st.done[l.id] = {acc: 0.8};
    st.xp = 20; st.streak = 1; st.last = hoy;
    jugar(ultima);
    const res = app.innerHTML;
    if (T.getView() !== 'result' || !res.includes('data-act="unidadfin"') || (res.match(/class="btn primary"/g) || []).length !== 1) errs.push('unidad completada: el resultado debe llevar un solo botón principal hacia la pantalla de celebración');
    T.act('unidadfin');
    const fin = app.innerHTML;
    if (T.getView() !== 'unidadfin' || !fin.includes(TX.unidadFinTitulo) || (fin.match(/<h1/g) || []).length !== 1) errs.push('unidad completada: pantalla ausente o sin un único h1');
    if ((fin.match(/class="btn primary"/g) || []).length !== 1 || !fin.includes('data-act="compartir"')) errs.push('unidad completada: un solo botón principal y «Compartir»');
    if (!fin.includes(esc0(u1.title)) || !fin.includes('role="progressbar"') || !/aria-valuenow="1"/.test(fin)) errs.push('unidad completada: título o barra de la ruta ausentes');
    const lineas = (fin.match(/<li>/g) || []).length;
    if (lineas !== 3) errs.push('unidad completada: deben ser 3 líneas de lo aprendido y hay ' + lineas);
    const sig = lecs.find(l => l.unit !== u1 && (l.unit.track || 'tecnico') === (u1.track || 'tecnico'));
    if (!fin.includes(esc0(TX.unidadSig(sig.unit.title))) || !fin.includes('data-id="' + sig.id + '"')) errs.push('unidad completada: falta «Siguiente unidad»');
    if (/undefined|NaN/.test(fin)) errs.push('unidad completada: HTML roto');
    T.act('unidadsig', {id: sig.id});
    if (!['lesson', 'guia'].includes(T.getView())) errs.push('unidad completada: «Siguiente unidad» debe abrir su primera lección (vista ' + T.getView() + ')');
    reset({}); st.xp = 20; jugar(lecs[0]);
    if (app.innerHTML.includes('data-act="unidadfin"')) errs.push('unidad completada: no debe salir si la unidad no está completa');

    // Modo novato: esNovato (bordes), sin misiones ni reto en «Hoy», novedad de un solo día y reto contra la semana pasada.
    {
      const E = await import(pathToFileURL(path.join(root, 'src/state.js')).href), UT = await import(pathToFileURL(path.join(root, 'src/util.js')).href);
      const {fusionar: fus} = await import(pathToFileURL(path.join(root, 'src/sync.js')).href);
      const dk = n => { const d = new Date(); d.setDate(d.getDate() + n); return UT.dkey(d); };
      const hechas = n => Object.fromEntries(lecs.slice(0, n).map(l => [l.id, {acc: 1}]));
      const nv = (dias, n) => E.esNovato({diasXp: dias, done: hechas(n)});
      if (!nv({}, 0) || !nv({a: 1}, 0) || !nv({[dk(-5)]: 10, [dk(-4)]: 10}, 5)) errs.push('novato: pocos días y pocas lecciones deben ser novato');
      if (nv({[dk(-5)]: 10, [dk(-4)]: 10, [dk(-3)]: 10}, 0)) errs.push('novato: tres días con XP ya no es novato');
      if (!nv({[dk(-5)]: 10, [dk(-4)]: 10, [dk(-3)]: 0}, 0)) errs.push('novato: un día con 0 XP no cuenta como día con XP');
      if (nv({}, 6) || !nv({}, 5)) errs.push('novato: seis lecciones hechas dejan de ser novato y cinco no');
      if (nv({}, 5) !== true || E.esNovato({diasXp: {}, done: {...hechas(5), 'rev-1': {acc: 1}}}) !== true) errs.push('novato: solo cuentan las lecciones (no los repasos ni ids ajenos)');
      // «Hoy» de novato: meta y Continuar; sin misiones, reto, caso ni «Más para hoy»; con misiones guardadas de antes tampoco salen
      reset(hechas(2)); st.diasXp = {}; st.xp = 40; st.streak = 1; st.last = hoy; st.day = hoy; st.dayXp = 40; st.diasXp[hoy] = 40;
      let h = T.homeHTML();
      if (!h.includes('class="goal"') || !h.includes('hoy-row cont') || h.includes('class="misiones"') || h.includes('data-act="reto"') || h.includes('hoy-row rama') || h.includes('hoy-row teo') || h.includes('hoy-toggle') || h.includes('class="novedad"') || h.includes('sem-reto')) errs.push('novato: «Hoy» debe ser solo meta y Continuar');
      // Una lección de un novato no genera ni cobra misiones
      st.misiones = {fecha: null, ids: [], prog: {lecciones: 0, racha: 0, repaso: 0, perfecta: 0, rapida: 0, xp0: 0}, cobradas: []};
      jugar(lecs[2]);
      if (st.misiones.ids.length || UIses.lastRes.misiones || UIses.lastRes.xpMis || app.innerHTML.includes('Misión')) errs.push('novato: no debe haber misiones en su lección: ' + JSON.stringify(st.misiones));
      // La lección que lo saca de novato (sexta) tampoco las cobra; «Hoy» enseña la novedad una sola vez y las misiones nacen al volver
      reset(hechas(5)); st.diasXp = {}; st.xp = 40; st.day = hoy; st.dayXp = 40; st.diasXp[hoy] = 40; st.last = hoy; st.streak = 1;
      jugar(lecs[5]);
      if (E.esNovato() || UIses.lastRes.misiones || st.misiones.ids.length) errs.push('novato: la lección que lo saca de novato no debe cobrar misiones');
      if (!st.novedades || st.novedades.hoy !== hoy) errs.push('novato: no se anota la novedad el día que se sale: ' + JSON.stringify(st.novedades));
      T.goHome(); h = T.homeHTML();
      if (!h.includes(TX.novedadMisiones) || !h.includes('class="novedad"') || !h.includes('class="misiones"') || (h.match(/<li class="mision/g) || []).length !== 3) errs.push('novato: al salir, «Hoy» debe enseñar la novedad y las tres misiones');
      st.novedades = {hoy: dk(-1)}; if (T.homeHTML().includes('class="novedad"')) errs.push('novato: la novedad solo sale el día en que se sale de novato');
      st.novedades = {}; jugar(lecs[6]); if (st.novedades.hoy === hoy) errs.push('novato: la novedad de hoy no debe anotarse si ya no era novato');
      // Dejar de ser novato es definitivo: la poda de días (más de 60) no lo devuelve, ni un estado antiguo sin `diasXp`
      reset(hechas(2)); st.xp = 100; st.novedades = {}; st.day = null; st.dayXp = 0; st.diasXp = {[dk(-70)]: 10, [dk(-69)]: 10, [dk(-68)]: 10};
      if (E.esNovato()) errs.push('novato: tres días con XP no es novato');
      E.sumarXp(10, hoy);
      if (Object.keys(st.diasXp).length !== 1 || E.esNovato() || st.novedades.hoy === hoy || !st.novedades.hoy) errs.push('novato: la poda de días devuelve al modo novato o anuncia la novedad: ' + JSON.stringify(st.novedades));
      reset({}); st.xp = 450; st.diasXp = {}; if (E.esNovato()) errs.push('novato: un estado antiguo con 400 XP o más (sin diasXp) no es novato');
      reset({}); st.xp = 399; st.diasXp = {}; if (!E.esNovato()) errs.push('novato: 399 XP sin días ni lecciones sigue siendo novato');
      reset(hechas(8)); st.diasXp = {}; st.novedades = {}; if (E.esNovato()) errs.push('novato: 6 lecciones o más ya no es novato'); E.asegurarNoNovato(); if (!st.novedades.hoy || st.novedades.hoy === hoy) errs.push('novato: asegurarNoNovato debe marcar con una fecha pasada');
      reset(hechas(1)); st.diasXp = {}; st.novedades = {}; E.asegurarNoNovato(); if (st.novedades.hoy || !E.esNovato()) errs.push('novato: asegurarNoNovato no marca a un novato');
      st.novedades = {hoy: dk(-1)}; if (E.esNovato()) errs.push('novato: con la marca de novedad ya no se es novato');
      // La lección que saca de novato con una guía premiada dentro de ella no anota ni cobra misiones (novato0 viene de premiarGuia)
      // (el XP de la guía añade el tercer día con XP: es premiarGuia() quien saca de novato, antes de finish())
      { const ug = lecs.map(l => l.unit).filter((u, i, a) => a.indexOf(u) === i && u.guia && u.guia.length && u.lessons.length === 2 && u.lessons[1].ex.some(e => e.guia)).pop();
        const jugarG = L => { T.startRun0(L); let g = 0; while (g++ < 80 && T.getView() === 'lesson') { const ex = T.getRun().queue[0]; if (ex.t === 'tarjeta') { T.act('entendido'); continue; } give(ex, right(ex)); T.check(); T.next(); } };
        const [F1, F2] = ug.lessons.map(l => T.FLAT.find(f => f.id === l.id)), enl2 = new Set(ug.lessons[1].ex.map(e => e.guia).filter(Boolean));
        reset(hechas(2)); st.diasXp = {[dk(-3)]: 10, [dk(-2)]: 10}; st.xp = 40; st.leidas = {}; st.done[F1.id] = {acc: 1};
        st.tarjetas = {[ug.id]: ug.guia.map(c => c.id).filter(id => !enl2.has(id))};
        if (!E.esNovato()) errs.push('novato: la prueba de guía debe partir de novato');
        jugarG(F2);
        if (!UIses.lastRes || !UIses.lastRes.xpGuia) errs.push('novato: la prueba no premió la guía dentro de la lección');
        if (E.esNovato() || st.misiones.ids.length || UIses.lastRes.misiones || UIses.lastRes.xpMis) errs.push('novato: la lección que lo saca de novato con guía no debe tener misiones: ' + JSON.stringify(st.misiones)); }
      // Misión «guia»: una guía leída antes de crear las misiones no cuenta
      { const M = await import(pathToFileURL(path.join(root, 'src/misiones.js')).href), s2 = {day: hoy, dayXp: 0, leidas: {a: hoy, b: '2020-01-01'}};
        M.asegurar(s2, hoy, {guia: true, repaso: false, reto: false, rapida: false});
        const mg = M.misionDe('guia'); if (M.progreso(mg, s2, hoy) !== 0) errs.push('misiones: una guía leída antes de crearlas cuenta para la misión');
        s2.leidas.c = hoy; if (M.progreso(mg, s2, hoy) !== 1) errs.push('misiones: una guía leída después de crearlas debe contar');
        const mm = M.misionesLimpias({fecha: hoy, ids: ['guia'], prog: {guias0: 2, xp0: 5}, cobradas: []}, E.fechaValida), mf = M.fusionarMisiones(mm, {fecha: hoy, ids: ['guia'], prog: {guias0: 1}, cobradas: []});
        if (mm.prog.guias0 !== 2 || mf.prog.guias0 !== 2 || M.misionesLimpias({fecha: hoy, ids: ['guia'], prog: {guias0: -3}}, E.fechaValida).prog.guias0 !== 0) errs.push('misiones: guias0 no se sanea o no se fusiona'); }
      // El reto de la semana pasada solo sale junto a la minisemana
      { reset(hechas(8)); const pas = new Date(); pas.setDate(pas.getDate() - ((pas.getDay() + 6) % 7) - 3); st.xp = 100; st.streak = 1; st.last = hoy; st.day = hoy; st.dayXp = 20; st.diasXp = {[UT.dkey(pas)]: 100, [hoy]: 20};
        if (!T.homeHTML().includes('sem-reto')) { errs.push('semana pasada: sin 3 días con XP la línea no sale junto a la minisemana (esperado con 2 días)'); }
        st.diasXp = {[UT.dkey(pas)]: 100}; if (T.homeHTML().includes('semana mini') || T.homeHTML().includes('sem-reto')) errs.push('semana pasada: la línea no debe salir sin la minisemana'); }
      // Saneado, fusión y copia de los dos campos nuevos
      const c0 = E.completar({novedades: {hoy: 'x'}, semanaSuperada: 'foo', xp: 1}), c1 = E.completar({novedades: {hoy: '2026-11-02', otro: 1}, semanaSuperada: '2026-W46', xp: 1});
      if (JSON.stringify(c0.novedades) !== '{}' || c0.semanaSuperada !== '' || JSON.stringify(c1.novedades) !== '{"hoy":"2026-11-02"}' || c1.semanaSuperada !== '2026-W46') errs.push('novato: saneado de novedades y semanaSuperada');
      if (JSON.stringify(E.completar({novedades: [1], xp: 1}).novedades) !== '{}' || E.completar({semanaSuperada: 5, xp: 1}).semanaSuperada !== '') errs.push('novato: saneado de tipos inválidos');
      const fu = fus({xp: 1, mod: 5, novedades: {hoy: '2026-11-05'}, semanaSuperada: '2026-W44'}, {xp: 1, mod: 3, novedades: {hoy: '2026-11-02'}, semanaSuperada: '2026-W46'}), fu2 = fus({xp: 1, mod: 5}, {xp: 1, mod: 3, novedades: {hoy: '2026-11-02'}});
      if (fu.novedades.hoy !== '2026-11-02' || fu.semanaSuperada !== '2026-W46' || fu2.novedades.hoy !== '2026-11-02') errs.push('novato: fusión (la novedad más antigua, la semana mayor)');
      const cp = E.leerCopia(JSON.stringify({app: 'rango', fecha: hoy, estado: {xp: 5, done: {}, novedades: {hoy}, semanaSuperada: '2026-W46'}}));
      if (!cp || cp.estado.novedades.hoy !== hoy || cp.estado.semanaSuperada !== '2026-W46') errs.push('novato: la copia pierde los campos nuevos');
      // semanaAnteriorXp en la frontera de semana (lunes 14 y domingo 13 de diciembre de 2026)
      const dd = {'2026-12-06': 99, '2026-12-07': 10, '2026-12-13': 20, '2026-12-14': 5};
      if (E.semanaAnteriorXp(new Date(2026, 11, 14), dd) !== 30 || E.semanaAnteriorXp(new Date(2026, 11, 13), dd) !== 99 || E.semanaAnteriorXp(new Date(2026, 11, 21), dd) !== 5 || E.semanaAnteriorXp(new Date(2026, 11, 14), {}) !== 0) errs.push('semanaAnteriorXp: fronteras de semana');
      if (UT.semanaIso(new Date(2026, 11, 14)) !== '2026-W51' || UT.semanaIso(new Date(2026, 11, 13)) !== '2026-W50' || UT.semanaIso(new Date(2027, 0, 3)) !== '2026-W53' || UT.semanaIso(new Date(2027, 0, 4)) !== '2027-W01') errs.push('semanaIso: ' + ['2026-12-14', '2026-12-13', '2027-01-03', '2027-01-04'].join());
      // Reto contra tu semana pasada: línea en «Hoy», semana pasada en Estadísticas y hito único por semana ISO (con el reloj real)
      const lun = new Date(); lun.setDate(lun.getDate() - ((lun.getDay() + 6) % 7)); const viPas = new Date(lun); viPas.setDate(lun.getDate() - 3);
      const base = () => { reset(hechas(8)); st.xp = 500; st.streak = 1; st.last = hoy; st.day = hoy; st.dayXp = 0; st.diasXp = {...diasViejos(), [UT.dkey(viPas)]: 15}; };
      base(); st.diasXp[UT.dkey(viPas)] = 9000;
      h = T.homeHTML();
      if (!h.includes('class="sem-reto"') || !h.includes('de los 9.000 XP de la pasada') || !h.includes('style="width:0%"') && !/<p class="sem-reto">.*width:/.test(h)) errs.push('semana pasada: «Hoy» debe mostrar el avance contra la semana pasada');
      T.act('stats'); if (!app.innerHTML.includes('Semana pasada: 9.000 XP')) errs.push('semana pasada: Estadísticas debe mostrarla'); T.goHome();
      base(); st.diasXp = diasViejos(); if (T.homeHTML().includes('sem-reto')) errs.push('semana pasada: sin XP la semana pasada no hay línea');
      base(); jugar(lecs[0]);
      const sup = UIses.lastRes.semanaSup, w = UT.semanaIso();
      if (!sup || sup.antes !== 15 || sup.ahora < 16 || st.semanaSuperada !== w || !app.innerHTML.includes('Has superado tu semana pasada') || /undefined|NaN/.test(app.innerHTML)) errs.push('semana pasada: el hito debe salir al superarla: ' + JSON.stringify(sup));
      T.goHome(); if (!T.homeHTML().includes('sem-reto hecha') || !T.homeHTML().includes('Ya has superado tu semana pasada (15 XP)')) errs.push('semana pasada: «Hoy» debe mostrar que la has superado');
      jugar(lecs[1]); if (UIses.lastRes.semanaSup || app.innerHTML.includes('Has superado tu semana pasada')) errs.push('semana pasada: el hito solo sale una vez por semana');
      st.semanaSuperada = '2020-W01'; jugar(lecs[2]); if (!UIses.lastRes.semanaSup) errs.push('semana pasada: en otra semana ISO el hito debe poder salir');
      // Un novato no tiene hito ni línea aunque la semana pasada tenga XP
      reset(hechas(1)); st.diasXp = {[UT.dkey(viPas)]: 5}; st.xp = 5; jugar(lecs[1]);
      if (UIses.lastRes.semanaSup || st.semanaSuperada || T.homeHTML().includes('sem-reto')) errs.push('semana pasada: un novato no tiene reto semanal');

      // Rangos por XP total: bordes, ascenso una sola vez, estado antiguo sin celebrar, saneado y fusión
      {
        const RG = await import(pathToFileURL(path.join(root, 'src/rangos.js')).href), RT = await import(pathToFileURL(path.join(root, 'src/reto.js')).href), TX = await import(pathToFileURL(path.join(root, 'src/textos.js')).href);
        const r0 = RG.rangoDe(0), r199 = RG.rangoDe(199), r200 = RG.rangoDe(200), r24 = RG.rangoDe(24999), r25 = RG.rangoDe(25000);
        if (r0.i !== 0 || r0.falta !== 200 || r0.pct !== 0 || r199.i !== 0 || r199.falta !== 1 || r199.pct !== 99 || r200.i !== 1 || r200.id !== 'junior' || r200.xp !== 200 || r200.sig.id !== 'analista' || r200.falta !== 400 || r200.pct !== 0) errs.push('rangos: bordes 0, 199 y 200: ' + JSON.stringify([r0, r199, r200]));
        if (r24.i !== 7 || r24.falta !== 1 || r25.i !== 8 || r25.sig !== null || r25.falta !== 0 || r25.pct !== 100 || RG.rangoDe(1e9).i !== 8) errs.push('rangos: bordes del último rango: ' + JSON.stringify([r24, r25]));
        for (const x of [-5, NaN, 'x', null, undefined, Infinity * 0]) if (RG.rangoDe(x).i !== 0) errs.push('rangos: un XP no válido (' + x + ') es el primer rango');
        if (RG.RANGOS.some((r, i) => i && r.xp <= RG.RANGOS[i - 1].xp) || RG.RANGOS.some(r => typeof TX.t.rangos[r.id] !== 'string') || Object.keys(TX.t.rangos).length !== RG.RANGOS.length || RG.RANGOS[0].xp !== 0) errs.push('rangos: umbrales crecientes y un nombre por rango en t.rangos');
        // Ascenso: sale una sola vez, con su línea de hito, su pantalla y su continuación
        reset(hechas(8)); st.xp = 190; st.rango = 0; st.diasXp = {...diasViejos()};
        jugar(lecs[9]);
        const as = UIses.lastRes.ascenso;
        if (!as || as.de !== 0 || as.a !== 1 || st.rango !== 1 || !app.innerHTML.includes('Nuevo rango: Analista junior') || !app.innerHTML.includes('data-act="ascenso"')) errs.push('rangos: al cruzar 200 XP el resultado debe llevar el ascenso: ' + JSON.stringify(as));
        T.act('ascenso');
        if (T.getView() !== 'ascenso' || !app.innerHTML.includes('Ahora eres Analista junior') || !app.innerHTML.includes('Siguiente: Analista a 600 XP') || !app.innerHTML.includes('data-act="ascensoseguir"') || /undefined|NaN/.test(app.innerHTML)) errs.push('rangos: pantalla de ascenso: ' + T.getView());
        T.act('ascensoseguir');
        if (T.getView() === 'ascenso' || !UIses.lastRes.ascensoVisto) errs.push('rangos: «Continuar» debe salir de la pantalla de ascenso');
        T.goHome();
        jugar(lecs[10]); if (UIses.lastRes.ascenso || app.innerHTML.includes('Nuevo rango')) errs.push('rangos: el ascenso solo sale una vez');
        // Dos umbrales en una sesión: un solo ascenso del rango de antes al de ahora; fuera de lección queda pendiente para el siguiente resultado
        reset(hechas(8)); st.xp = 190; st.rango = 0; E.sumarXp(450, hoy);
        if (st.rango !== 2) errs.push('rangos: sumarXp fuera de lección debe actualizar S.rango');
        jugar(lecs[9]); if (!UIses.lastRes.ascenso || UIses.lastRes.ascenso.de !== 0 || UIses.lastRes.ascenso.a !== 2) errs.push('rangos: el ascenso ganado fuera de lección sale en el siguiente resultado: ' + JSON.stringify(UIses.lastRes.ascenso));
        // Un ascenso pendiente no sobrevive a un cambio de estado (importar/reemplazar) ni a un rango que ya no cuadra
        reset(hechas(8)); st.xp = 190; st.rango = 0; E.sumarXp(450, hoy); E.importar(st);
        reset(hechas(8)); st.xp = 190; st.rango = 0; jugar(lecs[9]);
        if (!UIses.lastRes.ascenso || UIses.lastRes.ascenso.de !== 0) errs.push('rangos: tras importar, el ascenso de la sesión anterior no debe colarse ni ocultar el nuevo: ' + JSON.stringify(UIses.lastRes.ascenso));
        reset(hechas(8)); st.xp = 190; st.rango = 0; E.sumarXp(450, hoy); E.importar(st); if (E.tomarAscenso() !== null) errs.push('rangos: importar() debe descartar el ascenso pendiente');
        reset(hechas(8)); st.xp = 190; st.rango = 0; E.sumarXp(450, hoy); st.rango = 5; if (E.tomarAscenso() !== null) errs.push('rangos: un pendiente que no cuadra con S.rango se descarta');
        // Encadenado: la última lección de una unidad que cruza un umbral → ascenso → «Unidad completada» con la siguiente unidad
        { const U3 = lecs[0].unit, fl = T.FLAT.filter(f => f.unit === U3), L3 = fl.filter(f => f.kind === 'lesson').pop();
          reset(Object.fromEntries(fl.filter(f => f !== L3).map(f => [f.id, {acc: 1}]))); st.xp = 195; st.rango = 0; st.leidas = {[U3.id]: hoy};
          jugar(L3);
          const r3 = UIses.lastRes;
          if (!r3.unidadHecha || !r3.ascenso || !app.innerHTML.includes('data-act="ascenso"') || app.innerHTML.includes('data-act="unidadfin"') || app.innerHTML.includes('class="btn ghost" data-act="home"')) errs.push('rangos: con unidad completada y ascenso, el resultado lleva primero al ascenso: ' + JSON.stringify([r3.unidadHecha, r3.ascenso]));
          T.act('ascenso'); if (T.getView() !== 'ascenso') errs.push('rangos: «Continuar» del resultado debe abrir el ascenso');
          T.act('ascensoseguir');
          if (T.getView() !== 'unidadfin' || !app.innerHTML.includes('data-act="unidadsig"') || !app.innerHTML.includes('Unidad completada')) errs.push('rangos: tras el ascenso debe venir «Unidad completada» con la siguiente unidad: ' + T.getView()); }
        // Estado antiguo sin `rango`: se fija al de su XP sin celebrar (y no baja nunca)
        const v0 = E.completar({xp: 1600, done: {}}), v1 = E.completar({xp: 1600, rango: 2, done: {}}), v2 = E.completar({xp: 50, rango: 99, done: {}}), v3 = E.completar({xp: 700, rango: '4', done: {}}), v4 = E.completar({xp: 50, rango: -1, done: {}}), v5 = E.completar({xp: 50, rango: 3, done: {}});
        if (v0.rango !== 3 || v1.rango !== 2 || v2.rango !== 0 || v3.rango !== 2 || v4.rango !== 0 || v5.rango !== 3) errs.push('rangos: saneado de S.rango: ' + [v0, v1, v2, v3, v4, v5].map(x => x.rango).join());
        const v6 = E.completar({xp: 1600, rango: 1, done: {}}); if (v6.rango !== 1) errs.push('rangos: un rango guardado menor que el de su XP no se toca si el campo existe (el ascenso lo celebra)');
        reset({}); st.xp = 1600; st.rango = 3; st.diasXp = diasViejos(); jugar(lecs[0]);
        if (UIses.lastRes.ascenso) errs.push('rangos: un veterano con el rango ya fijado no debe ver ascensos');
        const cpR = E.leerCopia(JSON.stringify({app: 'rango', fecha: hoy, estado: {xp: 7000, done: {}}})), cpR2 = E.leerCopia(JSON.stringify({app: 'rango', fecha: hoy, estado: {xp: 7000, rango: 6, done: {}, retoAmigo: {semana: '2026-W50', xp: 100, racha: 2}}}));
        if (!cpR || cpR.estado.rango !== 5 || !cpR2 || cpR2.estado.rango !== 6 || !cpR2.estado.retoAmigo || cpR2.estado.retoAmigo.xp !== 100) errs.push('rangos: la copia debe llevar rango y reto de amigo (y fijar el rango de una copia antigua)');
        // Fusión: gana el mayor rango y la semana de reto mayor
        const f1 = fus({xp: 1, mod: 5, rango: 4}, {xp: 1, mod: 3, rango: 2}), f2 = fus({xp: 7000, mod: 5, rango: 0}, {xp: 1, mod: 3, rango: 1}), f3 = fus({xp: 1, mod: 5, retoAmigo: {semana: '2026-W49', xp: 9, racha: 1}}, {xp: 1, mod: 3, retoAmigo: {semana: '2026-W50', xp: 50, racha: 2}}), f4 = fus({xp: 1, mod: 5}, {xp: 1, mod: 3}), f5 = fus({xp: 1, mod: 5, retoAmigo: {semana: '2026-W50', xp: 9, racha: 1}}, {xp: 1, mod: 3});
        if (f1.rango !== 4 || f2.rango !== 5 || f3.retoAmigo.semana !== '2026-W50' || f3.retoAmigo.xp !== 50 || f4.retoAmigo !== null || f5.retoAmigo.xp !== 9) errs.push('rangos/reto: fusión: ' + JSON.stringify([f1.rango, f2.rango, f3.retoAmigo, f4.retoAmigo, f5.retoAmigo]));
        // Código de reto: válidos, inválidos, semana vieja, números fuera de rango e inyección
        const b0 = new Date(2026, 11, 14), ok = x => RT.leerReto(x, b0);
        const V = ['2026-W51.180.5', '2026-W50.0.0', '2026-W50.20000.3650', '2026-W51.0.0'], I = ['2026-W49.10.1', '2026-W52.10.1', '2025-W51.10.1', '2026-W51.20001.1', '2026-W51.10.3651', '2026-W51.-1.1', '2026-W51.1.-1', '2026-W51.1.2.3', '2026-W51.01.2', '2026-W51.1.02', '2026-W51.1.2 ', ' 2026-W51.1.2', '2026-W51.1e3.2', '2026-W51.1.2<script>', '<script>alert(1)</script>', '__proto__', 'constructor', '2026-W51.__proto__.1', '2026-W51.1.1\n', '2026-W00.1.1', '2026-W54.1.1', '2026-W51.1.1.', '2026-W51..1', '2026-W51.1.', '2026-w51.1.1', '2026-W51,1,1', '', 'x'.repeat(5000), null, undefined, 12, ['2026-W51.1.1'], {semana: '2026-W51'}, '2026-W51.99999999999999999999.1'];
        for (const c of V) if (!ok(c) || ok(c).semana !== c.split('.')[0] || ok(c).xp !== +c.split('.')[1] || ok(c).racha !== +c.split('.')[2] || Object.keys(ok(c)).join() !== 'semana,xp,racha') errs.push('reto: debe valer ' + c);
        for (const c of I) if (ok(c) !== null) errs.push('reto: no debe valer ' + JSON.stringify(c).slice(0, 60));
        if (RT.leerReto('2026-W53.5.1', new Date(2027, 0, 4)) === null || RT.leerReto('2026-W52.5.1', new Date(2027, 0, 4)) !== null || RT.leerReto('2027-W01.5.1', new Date(2027, 0, 4)) === null) errs.push('reto: cambio de año (semana 53 de 2026 y 01 de 2027)');
        const un = RT.enlaceReto('https://x.test/rango/', '2026-W51', 180, 5), pq = new URLSearchParams(un.split('?')[1]).get('reto');
        if (un !== 'https://x.test/rango/?reto=2026-W51.180.5&utm_source=compartir&utm_medium=social&utm_campaign=reto' || new URLSearchParams(un.split('?')[1]).get('utm_campaign') !== 'reto' || !ok(pq) || RT.codigoReto('2026-W51', 99999, 99999) !== '2026-W51.20000.3650' || RT.codigoReto('2026-W51', -4, NaN) !== '2026-W51.0.0' || /[<>"' ]/.test(un.split('?')[1])) errs.push('reto: enlace: ' + un);
        if (RT.retoLimpio({semana: '2026-W51', xp: 1.5, racha: 1}) || RT.retoLimpio({semana: '2026-W51', xp: 1, racha: '2'}) || RT.retoLimpio([]) || RT.retoLimpio('x') || Object.keys(RT.retoLimpio({semana: '2026-W51', xp: 1, racha: 2, x: 'y', __proto__: {z: 1}})).join() !== 'semana,xp,racha') errs.push('reto: retoLimpio');
        if (E.completar({retoAmigo: {semana: '<b>', xp: 5, racha: 1}, xp: 1}).retoAmigo !== null || E.completar({retoAmigo: 7, xp: 1}).retoAmigo !== null || E.completar({xp: 1}).retoAmigo !== null || E.completar({retoAmigo: {semana: '2026-W50', xp: 5, racha: 1}, xp: 1}).retoAmigo.xp !== 5) errs.push('reto: saneado de S.retoAmigo');
        // «Hoy»: línea del reto de un amigo (semana actual o anterior), superado, sin XP del amigo, semana vieja y novato; cabecera con el rango
        const w0 = UT.semanaIso(), pasada = new Date(), vieja = new Date(); pasada.setDate(pasada.getDate() - 7); vieja.setDate(vieja.getDate() - 21); const w1 = UT.semanaIso(pasada);
        const baseA = () => { reset(hechas(8)); st.xp = 1240; st.streak = 1; st.last = hoy; st.day = hoy; st.dayXp = 0; st.diasXp = {...diasViejos(), [hoy]: 60}; };
        baseA(); st.retoAmigo = {semana: w0, xp: 180, racha: 5};
        let hA = T.homeHTML();
        if (!hA.includes('class="sem-reto amigo"') || !hA.includes('Reto de un amigo: llevas 60 de sus 180 XP esta semana') || !hA.includes('1.240 XP · Analista"')) errs.push('reto: «Hoy» debe mostrar la línea del amigo y el rango en la cabecera');
        st.retoAmigo = {semana: w1, xp: 180, racha: 5}; if (!T.homeHTML().includes('Reto de un amigo: llevas 60 de sus 180 XP')) errs.push('reto: un reto de la semana anterior debe compararse durante la actual');
        st.diasXp[hoy] = 200; if (!T.homeHTML().includes('sem-reto amigo hecha') || !T.homeHTML().includes('Has superado a tu amigo (180 XP)')) errs.push('reto: «Hoy» debe mostrar que has superado a tu amigo');
        st.retoAmigo = {semana: UT.semanaIso(vieja), xp: 180, racha: 5}; if (T.homeHTML().includes('sem-reto amigo')) errs.push('reto: un reto de hace tres semanas no sale');
        st.retoAmigo = {semana: w0, xp: 0, racha: 0}; if (T.homeHTML().includes('sem-reto amigo')) errs.push('reto: un amigo sin XP no sale');
        reset(hechas(1)); st.xp = 5; st.diasXp = {[hoy]: 5}; st.retoAmigo = {semana: w0, xp: 180, racha: 5}; if (T.homeHTML().includes('sem-reto amigo')) errs.push('reto: un novato no ve la línea del amigo');
        // Estadísticas: «Tu rango» (faltan N XP, último rango) y «Retar a un amigo»
        baseA(); st.xp = 1140; T.act('stats');
        if (!app.innerHTML.includes('Tu rango') || !app.innerHTML.includes('Faltan 360 XP para Analista sénior') || !app.innerHTML.includes('data-act="retar"') || !app.innerHTML.includes('class="rg-velas"') || /undefined|NaN/.test(app.innerHTML)) errs.push('rangos: Estadísticas debe mostrar «Tu rango» y «Retar a un amigo»');
        st.xp = 30000; st.rango = 8; T.goHome(); T.act('stats'); if (!app.innerHTML.includes('Has llegado al rango más alto.') || !app.innerHTML.includes('Socio')) errs.push('rangos: el último rango no tiene «faltan»'); T.goHome();
        if (!T.privacidadHTML().includes('Retar a un amigo') || !T.privacidadHTML().includes('no se envía a ningún servidor de Rango')) errs.push('privacidad: debe explicar el enlace del reto');
      }
    }
  } finally { for (const k of Object.keys(st)) delete st[k]; Object.assign(st, copia); T.goHome(); }
}

// Modo demo (sin cuenta; src/acceso.js): solo las tres primeras unidades de Básico; el resto pide cuenta.
{
  const A = await import(pathToFileURL(path.join(root, 'src/acceso.js')).href);
  const {t} = await import(pathToFileURL(path.join(root, 'src/textos.js')).href);
  const sm = await import(pathToFileURL(path.join(root, 'src/state.js')).href);
  const st = T.getState(), copia = JSON.parse(JSON.stringify(st)), vista0 = T.getView();
  const dem = {cuentas: true, sesion: false}, enDemoU = l => (l.unit.track || 'tecnico') === 'basico' && l.unit.n <= 3;
  // Además de las unidades 1 a 3 de Básico: la primera lección de cada ruta (y la guía de su primera unidad).
  const primerasRuta = [...new Set(T.FLAT.map(l => l.unit.track || 'tecnico'))].map(tr => T.FLAT.find(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === tr));
  const enDemoList = T.FLAT.filter(enDemoU), fuera = T.FLAT.filter(l => !enDemoU(l) && !primerasRuta.includes(l));
  // Función pura: las unidades 1 a 3 de Básico (lecciones y repaso) sí; todo lo demás no.
  if (A.DEMO_UNIDADES !== 3 || !enDemoList.length || enDemoList.some(l => !A.acceso(l, dem) || !A.acceso(l.id, dem))) errs.push('demo: las lecciones y el repaso de las unidades 1 a 3 de Básico deben estar permitidos');
  if (fuera.some(l => A.acceso(l, dem) || A.acceso(l.id, dem))) errs.push('demo: alguna lección fuera de las unidades 1 a 3 de Básico y de las primeras lecciones de cada ruta está permitida');
  if (primerasRuta.length !== 8 || primerasRuta.some(l => !A.acceso(l, dem) || !A.acceso(l.id, dem) || !A.acceso(l.unit, dem))) errs.push('demo: la primera lección de cada ruta (y su unidad, por la guía) debe estar permitida');
  if (primerasRuta.filter(l => (l.unit.track || 'tecnico') !== 'basico').some(l => A.acceso(l.unit.id + '-rev', dem) || (l.unit.lessons[1] && A.acceso(l.unit.lessons[1].id, dem)))) errs.push('demo: el repaso y la segunda lección de la primera unidad de una ruta avanzada deben pedir cuenta');
  const ub = T.FLAT.filter(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'basico').map(l => l.unit).filter((u, i, a) => a.indexOf(u) === i);
  if (!A.acceso(ub[0], dem) || !A.acceso(ub[1], dem) || !A.acceso(ub[1].id, dem) || !A.acceso(ub[2], dem) || A.acceso(ub[3], dem) || A.acceso(ub[3].id, dem)) errs.push('demo: la unidad 4 de Básico no debe estar permitida y las 1 a 3, sí');
  if (T.FLAT.some(l => A.acceso(l, {cuentas: false, sesion: false}) !== true || A.acceso(l, {cuentas: true, sesion: true}) !== true) || A.acceso('reto', {cuentas: false}) !== true || A.acceso('glosario', {cuentas: true, sesion: true}) !== true) errs.push('demo: sin cuentas activas o con sesión todo debe estar permitido');
  for (const k of ['srs', 'glosario', 'herramientas', 'calc', 'sim', 'mercado', 'rama', 'diario', 'itinerarios', 'weak', 'ruta:inexistente', 'nada']) if (A.acceso(k, dem)) errs.push('demo: «' + k + '» debe pedir cuenta');
  for (const k of ['home', 'cuenta', 'stats', 'privacidad', 'legal', 'ruta:basico', 'ruta:tecnico', 'ruta:personal', 'reto', 'intro']) if (!A.acceso(k, dem)) errs.push('demo: «' + k + '» debe estar permitido');
  if (!A.acceso({kind: 'reto'}, dem)) errs.push('demo: el reto del día debe estar permitido');
  for (const o of [{kind: 'srs'}, {kind: 'rapida'}, {kind: 'mercado'}, {kind: 'weak'}, {kind: 'test'}, {kind: 'nivel', track: 'basico'}, null, undefined]) if (A.acceso(o, dem)) errs.push('demo: un ' + JSON.stringify(o) + ' no debe estar permitido');
  // Cada clave de bloqueo tiene su texto, y claveBloqueo devuelve claves conocidas.
  for (const k of A.CLAVES_BLOQUEO) if (typeof t.demoAcciones[k] !== 'string') errs.push('demo: falta t.demoAcciones.' + k);
  for (const c of [fuera[0], fuera[0].id, fuera[0].unit, {kind: 'reto'}, 'ruta:tecnico', 'glosario', 'calc', null]) if (!A.CLAVES_BLOQUEO.includes(A.claveBloqueo(c))) errs.push('demo: claveBloqueo devuelve una clave sin texto: ' + A.claveBloqueo(c));
  if (!/necesitas una cuenta gratis/i.test(t.demoMotivo(t.demoAcciones.reto)) || !t.demoTitulo(3).includes('modo demo') || !t.demoTitulo(3).includes('3 unidades') || !t.cuentaSpamAviso.includes('spam')) errs.push('demo: textos del modo demo');
  // El modo real: cuentas activas (configuración) y sin sesión = demo; con sesión o sin cuentas, no (también sin conexión: cuenta la sesión guardada).
  T.demoParaTest(null); T.configurar({url: 'https://x.supabase.co/', anon: 'ANON'});
  if (!A.enDemo()) errs.push('demo: con las cuentas activas y sin sesión debe haber demo');
  store['rango.sesion'] = JSON.stringify({access_token: 'T', refresh_token: 'R', expires_at: Date.now() - 1000, user: {id: 'u1', email: 'a@b.es'}});
  if (A.enDemo() || !A.acceso('reto')) errs.push('demo: con una sesión guardada (aunque el token haya caducado) no hay demo');
  delete store['rango.sesion'];
  T.configurar({url: '', anon: ''});
  if (A.enDemo() || !A.acceso('reto')) errs.push('demo: sin cuentas activas (otros hosts) no hay demo');
  // Integración: con el modo demo forzado y las cuentas configuradas (la pantalla de la cuenta solo se dibuja con ellas).
  T.demoParaTest(true); T.configurar({url: 'https://x.supabase.co/', anon: 'ANON'});
  const reset = done => { for (const k of Object.keys(st)) delete st[k]; Object.assign(st, JSON.parse(JSON.stringify(sm.DEF())), {legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', done}); };
  const hechas = ls => Object.fromEntries(ls.map(l => [l.id, {acc: 1}]));
  const primarios = h => (h.match(/class="btn primary/g) || []).length;
  const L1 = enDemoList.find(l => l.kind === 'lesson'), L3 = fuera.find(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'basico');
  try {
    // Inicio de quien empieza: aviso de demo (secundario), tarjeta de objetivo con el botón principal y rutas con candado; un solo principal.
    reset({}); st.objetivo = ''; st.track = 'basico';
    const antes = JSON.stringify(st);
    let h = T.homeHTML();
    if (JSON.stringify(st) !== antes) errs.push('demo: pintar el inicio no debe modificar el estado guardado');
    if (!h.includes('data-act="open"') || h.includes('<section class="objetivo"') || !/class="node current"[^>]*data-act="open"/.test(h)) errs.push('demo: el inicio nuevo debe pintar el camino de Básico con su primera lección como actual y sin la tarjeta de objetivo');
    { // Ruta guardada distinta: se ve esa ruta; solo su primera lección es jugable y el resto lleva candado.
      st.track = 'tecnico'; const ht = T.homeHTML(), Lt = T.FLAT.filter(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'tecnico');
      if (!new RegExp('class="node current[^"]*"[^>]*data-id="' + Lt[0].id + '"').test(ht) || !new RegExp('class="node locked[^"]*"[^>]*data-id="' + Lt[1].id + '"[^>]*requiere cuenta"').test(ht)) errs.push('demo: en la ruta Técnico solo la primera lección debe estar abierta y la segunda, con candado');
      st.track = 'basico'; }
    if (/data-act="crearcuenta"|data-act="cuenta">Crear cuenta</.test(h)) errs.push('demo: sobra un botón muerto de crear cuenta');
    {const pr = T.privacidadHTML(true, false), pc = T.privacidadHTML(true, true);
     if (pr.includes('modo demo') || pr.includes('tres primeras unidades')) errs.push('privacidad: sin cuentas (github.io) no debe hablar del modo demo');
     if (!pc.includes('modo demo') || !pc.includes('tres primeras unidades')) errs.push('privacidad: con cuentas debe explicar el modo demo');}
    if (!h.includes('class="demo"') || !h.includes('Estás en el modo demo: 3 unidades y la primera lección de cada ruta') || !h.includes('Crear cuenta gratis') || primarios(h) !== 0 || !h.includes('¿Venías de la beta?') || !/data-act="stats">Recupera tu copia</.test(h)) errs.push('demo: el inicio nuevo debe llevar el aviso de demo (con el enlace a recuperar la copia) y ningún botón principal salvo la lección actual (' + primarios(h) + ')');
    if (/class="btn primary"[^>]*data-act="cuenta"/.test(h) || /data-act="cuenta"[^>]*class="btn primary/.test(h)) errs.push('demo: con algo que jugar, «Crear cuenta gratis» no es el principal');
    if (!h.includes('data-track="tecnico"') || /data-track="tecnico"[^>]*>[^<]*<svg class="ico"/.test(h)) errs.push('demo: las rutas ya no llevan candado (cada una abre su primera lección)');
    // Con progreso: «Continuar» es el principal y el aviso de cuenta, secundario; las unidades 3+ se ven bloqueadas, sin guía ni «Continuar» hacia ellas.
    reset(hechas([])); st.xp = 40; st.diasXp = {[new Date().toLocaleDateString('sv')]: 40}; st.dayXp = 40; st.day = new Date().toLocaleDateString('sv'); st.last = st.day; st.streak = 1;
    h = T.homeHTML();
    if (primarios(h) !== 1 || !h.includes('data-act="open"') || /class="btn (primary|line)"[^>]*data-act="reto"|data-act="srs"|data-act="practica"|data-act="mercado"/.test(h)) errs.push('demo: «Hoy» solo debe llevar «Continuar» (un principal, sin reto, repaso, práctica ni Mercado)');
    const bloq = (h.match(/class="node locked[^"]*"[^>]*data-id="[^"]+"[^>]*aria-label="[^"]*requiere cuenta"[^>]*aria-disabled="true"/g) || []).length;
    if (!bloq) errs.push('demo: los nodos fuera de la demo deben verse bloqueados («requiere cuenta», aria-disabled)');
    if (/data-act="guia" data-id="[^"]+"/.test(h.split('class="unit')[3] || '')) errs.push('demo: una unidad bloqueada ofrece su guía');
    // Las unidades 1 y 2 hechas: ya no hay nada que jugar y «Crear cuenta gratis» pasa a ser el principal (sin «Continuar» a la unidad 3).
    reset(hechas(enDemoList)); st.xp = 600; st.diasXp = {[new Date().toLocaleDateString('sv')]: 60}; st.dayXp = 60; st.day = new Date().toLocaleDateString('sv'); st.last = st.day; st.streak = 3;
    h = T.homeHTML();
    // Con el reto del día pendiente (permitido en la demo), «Responder» es la acción principal y crear cuenta, secundaria; con el reto hecho, pasa a ser el principal.
    if (!h.includes('Has completado la demo de esta ruta') || primarios(h) !== 1 || !/class="btn primary" data-act="reto"/.test(h) || !/<button class="btn line" data-act="cuenta">Crear cuenta gratis/.test(h) || />Continuar</.test(h)) errs.push('demo: tras las unidades 1 y 2, con el reto pendiente, «Responder» debe ser el principal y el aviso de cuenta secundario (principales: ' + primarios(h) + ')');
    st.reto = {fecha: new Date().toLocaleDateString('sv'), ok: true}; h = T.homeHTML();
    if (primarios(h) !== 1 || !/<button class="btn primary" data-act="cuenta">Crear cuenta gratis/.test(h) || />Continuar</.test(h)) errs.push('demo: tras las unidades 1 y 2 y el reto hecho, el aviso debe ser el principal y no debe haber «Continuar» (principales: ' + primarios(h) + ')');
    if (/class="node (current|abierta|open)/.test(h.replace(/class="node done[^"]*"/g, ''))) errs.push('demo: tras la demo no debe quedar ninguna lección actual ni abierta');
    // El menú lleva candado en lo que pide cuenta.
    const m = T.menuHTML();
    if (!/data-act="glosario">[^<]*<svg/.test(m) || !/data-act="herramientas">[^<]*<svg/.test(m) || /data-act="stats">[^<]*<svg/.test(m)) errs.push('demo: el menú debe marcar con candado glosario y herramientas, y no el progreso');
    // Puntos de entrada: lo bloqueado abre la cuenta con su motivo (y recuerda de dónde se vino); lo permitido, no.
    const va = (a, ds) => { reset(hechas([])); st.xp = 40; T.goHome(); T.act(a, ds); return T.getView(); };
    const ses1 = () => UIses.cuentaMotivo;
    if (va('open', {id: L3.id}) !== 'cuenta' || !ses1().includes('abrir esta unidad') || UIses.cuentaDesde !== 'home') errs.push('demo: abrir una lección de la unidad 3 debe llevar a la cuenta con su motivo');
    if (!app.innerHTML.includes('Crea tu cuenta gratis') || !app.innerHTML.includes('Necesitas una cuenta gratis para abrir esta unidad') || !app.innerHTML.includes('id="cuenta-email"')) errs.push('demo: la cuenta debe mostrar el título nuevo y el motivo');
    T.act('cuentavolver'); if (T.getView() !== 'home' || UIses.cuentaMotivo) errs.push('demo: «volver» de la cuenta debe regresar al inicio y limpiar el motivo');
    for (const [a, ds, k] of [['srs', {}, 'srs'], ['practica', {}, 'practica'], ['mercado', {}, 'mercado'], ['weak', {}, 'weak'], ['test', {}, 'test'], ['nivel', {track: 'basico'}, 'nivel'], ['glosario', {}, 'glosario'], ['herramientas', {}, 'herramientas'], ['calc', {}, 'calc'], ['sim', {}, 'sim'], ['tamano', {}, 'tamano'], ['pago', {}, 'pago'], ['dcf', {}, 'dcf'], ['itinerarios', {}, 'itinerarios'], ['diario', {}, 'diario'], ['rama', {id: 'basico-primera-01'}, 'rama'], ['rapida', {id: 'caida'}, 'calcrapida'], ['skipbasics', {}, 'skipbasics'], ['guia', {id: ub[3].id}, 'unidad'], ['unidadsig', {id: L3.id}, 'unidad']]) {
      const v = va(a, ds);
      if (v !== 'cuenta' || !ses1()) errs.push('demo: «' + a + '» debe llevar a la cuenta (vista: ' + v + ')');
      if (a === 'track' && st.track !== 'basico') errs.push('demo: cambiar de ruta no debe cambiar la ruta guardada');
      if (a === 'skipbasics' && st.skipBasics) errs.push('demo: «Ya opero» no debe abrir las rutas');
    }
    if (va('guia', {id: ub[0].id}) !== 'guia' || !app.innerHTML) errs.push('demo: la guía de la unidad 1 debe abrirse');
    { // Rutas sin candado: cada una abre su primera lección (y la guía de su primera unidad); la segunda pide cuenta; el reto del día está permitido.
      const Lt = T.FLAT.filter(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'tecnico');
      const g0 = st.guias; if (va('track', {track: 'tecnico'}) !== 'home' || st.track !== 'tecnico') errs.push('demo: elegir la ruta Técnico debe cambiar de ruta sin pedir cuenta');
      if (va('open', {id: Lt[0].id}) !== 'lesson') errs.push('demo: la primera lección de Técnico debe poder jugarse');
      if (va('open', {id: Lt[1].id}) !== 'cuenta' || !ses1().includes('abrir esta unidad')) errs.push('demo: la segunda lección de Técnico debe pedir cuenta');
      if (va('guia', {id: Lt[0].unit.id}) !== 'guia') errs.push('demo: la guía de la primera unidad de Técnico debe abrirse');
      if (va('objetivo', {track: 'pasiva'}) !== 'home' || st.objetivo !== 'pasiva') errs.push('demo: elegir objetivo una ruta avanzada no debe pedir cuenta');
      reset(hechas(enDemoList)); st.xp = 600; T.goHome(); T.act('reto'); if (T.getView() !== 'lesson' || T.getRun().L.kind !== 'reto') errs.push('demo: el reto del día debe poder jugarse sin cuenta (vista: ' + T.getView() + ')');
      st.guias = g0; reset(hechas([])); T.goHome(); }
    { // Resultado de la primera lección de una ruta avanzada en demo: crear cuenta es la acción principal y se puede volver al inicio.
      const Lt = T.FLAT.filter(l => l.kind === 'lesson' && (l.unit.track || 'tecnico') === 'tecnico');
      reset(hechas([Lt[0]])); st.track = 'tecnico'; st.xp = 40;
      UIses.lastRes = {xp: 40, xpGuia: 0, xpMis: 0, acc: 1, title: Lt[0].title, kind: 'lesson', fallos: 0, total: 5, ruta: 'tecnico', sig: T.siguientePaso(Lt[0]), prueba: true, primera: true}; UIses.view = 'result'; T.render();
      const hr = app.innerHTML;
      if (!/<button class="btn primary" data-act="cuenta">Crear cuenta gratis y seguir</.test(hr) || primarios(hr) !== 1 || !hr.includes('data-act="home">Volver al inicio') || !hr.includes('seguir con Técnico') || hr.includes('data-act="siguiente"')) errs.push('demo: tras la primera lección de Técnico, el resultado debe invitar a crear cuenta como acción principal');
      reset(hechas([])); T.goHome(); }
    if (va('open', {id: L1.id}) !== 'lesson') errs.push('demo: la primera lección de Básico debe poder jugarse');
    // Desde una lección o desde Estadísticas, «volver» regresa a esa vista.
    T.act('glosario'); if (T.getView() !== 'cuenta' || UIses.cuentaDesde !== 'lesson') errs.push('demo: el glosario desde una lección debe llevar a la cuenta recordando la lección');
    T.act('cuentavolver'); if (T.getView() !== 'lesson' || !T.getRun()) errs.push('demo: «volver» de la cuenta debe regresar a la lección en curso');
    reset(hechas([])); st.xp = 40; T.act('stats'); T.act('weak'); if (T.getView() !== 'cuenta' || UIses.cuentaDesde !== 'stats') errs.push('demo: practicar puntos débiles desde Estadísticas debe llevar a la cuenta');
    T.act('cuentavolver'); if (T.getView() !== 'stats') errs.push('demo: «volver» de la cuenta debe regresar a Estadísticas');
    // Una vista que pide cuenta, abierta por otro camino, no se dibuja: lleva a la cuenta.
    for (const f of ['openCalc', 'openGlosario', 'openHerramientas', 'openSim']) { T.goHome(); T[f](); if (T.getView() !== 'cuenta') errs.push('demo: ' + f + ' debe terminar en la cuenta'); }
    // Edad mínima: casilla «Tengo 14 años o más» (label clicable) en el paso del correo, antes del botón de envío; no aparece en el paso del código.
    UIses.cuenta = null; UIses.cuentaEdad = false; T.goHome(); T.act('cuenta');
    if (!/<label class="cuenta-edad"><input type="checkbox" id="cuenta-edad"[^>]*><span>Tengo 14 años o más<\/span><\/label>/.test(app.innerHTML) || /id="cuenta-edad"[^>]*checked/.test(app.innerHTML)) errs.push('edad: el paso del correo debe llevar la casilla «Tengo 14 años o más» sin marcar');
    UIses.cuentaEdad = true; T.render(); if (!/id="cuenta-edad"[^>]*checked/.test(app.innerHTML)) errs.push('edad: la casilla marcada debe conservarse al redibujar');
    UIses.cuentaEdad = false;
    // Cuenta: beneficios, motivo y, tras pedir el código, el aviso de spam junto al campo.
    UIses.cuenta = null; UIses.cuentaMotivo = ''; T.goHome(); T.act('cuenta');
    if (!app.innerHTML.includes('Todas las rutas') || !app.innerHTML.includes('Sin contraseña') || app.innerHTML.includes('cuenta-motivo')) errs.push('demo: la cuenta debe listar los beneficios y no llevar motivo si se abre a propósito');
    UIses.cuenta = {email: 'a@b.es', hasta: 0, error: '', codigo: ''}; T.render();
    if (!/id="cuenta-spam-aviso"[^>]*>\s*<b>Revisa tu bandeja de entrada y también la carpeta de spam: el código puede llegar ahí\./.test(app.innerHTML) || app.innerHTML.indexOf('cuenta-spam-aviso') > app.innerHTML.indexOf('id="cuenta-codigo"')) errs.push('demo: el paso del código debe llevar el aviso de spam antes del campo');
    UIses.cuenta = null;
    // Fin de la unidad 2 en demo: crear cuenta es la acción principal, y no hay «siguiente unidad».
    reset(hechas(enDemoList)); st.xp = 600; UIses.lastRes = {unidadHecha: true, unidad: ub[2].id, title: 'x'}; UIses.view = 'unidadfin'; T.render();
    if (!app.innerHTML.includes('<button class="btn primary" data-act="cuenta">Crear cuenta gratis') || app.innerHTML.includes('data-act="unidadsig"') || primarios(app.innerHTML) !== 1 || !app.innerHTML.includes('Has completado el modo demo')) errs.push('demo: el fin de la unidad 2 debe invitar a crear la cuenta como acción principal');
    reset(hechas(enDemoList.filter(l => l.unit === ub[0]))); UIses.lastRes = {unidadHecha: true, unidad: ub[0].id, title: 'x'}; UIses.view = 'unidadfin'; T.render();
    if (!app.innerHTML.includes('data-act="unidadsig"') || app.innerHTML.includes('Crear cuenta gratis')) errs.push('demo: el fin de la unidad 1 debe seguir con la unidad 2');
    // Con sesión (o sin cuentas), todo vuelve a ser como antes.
    T.demoParaTest(false); reset(hechas([])); st.xp = 40; T.goHome();
    if (va0()) errs.push('demo: sin demo, abrir una lección de la unidad 3 debe seguir funcionando');
    function va0() { reset(hechas([])); st.xp = 40; T.goHome(); T.act('open', {id: L3.id}); return T.getView() === 'cuenta'; }
    h = T.homeHTML(); if (h.includes('class="demo"') || h.includes('requiere cuenta')) errs.push('demo: sin demo no debe verse ningún aviso ni candado');
  } finally { for (const k of Object.keys(st)) delete st[k]; Object.assign(st, copia); UIses.cuentaMotivo = ''; UIses.cuentaDesde = null; UIses.cuenta = null; UIses.lastRes = null; UIses.run = null; T.demoParaTest(false); T.configurar({url: '', anon: ''}); T.goHome(); }
}

if (errs.length) { console.error('FALLOS:\n- ' + errs.join('\n- ')); process.exit(1); }
const nc = casos ? Object.values(casos.ex).reduce((n, l) => n + l.length, 0) : 0;
console.log(`OK: ${T.FLAT.length} lecciones, ${nc} casos reales, XP total ${T.getState().xp}`);
