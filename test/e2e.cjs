// Pruebas en un navegador real (Playwright + Chromium). Levanta su propio servidor estático.
// Uso:
//   node test/e2e.cjs                      lecciones de muestra (una por ruta y por tipo de ejercicio) en 4 modos + accesibilidad
//   node test/e2e.cjs --todas              todas las lecciones, solo en móvil claro
//   node test/e2e.cjs --lecciones r2,bb2   esas lecciones en 4 modos
//   --capturas DIR                         guarda capturas de cada ejercicio (móvil)
//   --herramientas                         solo las herramientas (tamaño de posición, curva de pago y DCF)
//   --demo                                 modo demo sin cuenta: unidades 1-2, candados, cuenta, aviso de spam y fin de la unidad 2
//   --juego                                misiones, unidad completada, rangos y reto de un amigo, práctica rápida y cabecera estrecha
//   --tarjetas                             teoría intercalada en la lección y «Sin vidas» (repetir lo que falta)
//   --calculadora                          la calculadora de los ejercicios num
//   --base                                 aviso de base al entrar en una ruta avanzada sin Básico (axe, capturas en DIR/ux/base)
//   --entrada                              primera pantalla, ?ruta=, mudanza desde github.io y recuperar copia
//   --intro                                bienvenida (4 tarjetas, axe, capturas) y «Pregúntaselo a una IA»
//   --video                                botón «Vídeo explicativo» en la cabecera de la unidad y su modal (foco, Escape, error, axe; peticiones interceptadas)
//   --medicion                             medición anónima de uso (visita con origen, primera lección, interruptor apagado, GPC)
//   --accesibilidad                        solo la auditoría de accesibilidad (axe-core)
//   --diario                               solo el diario de operaciones
//   --sin-axe                              omite la auditoría de accesibilidad
// Requiere playwright (y axe-core para la auditoría). En CI se instalan sin tocar package.json.
const http = require('http'), fs = require('fs'), path = require('path');
const {chromium} = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const arg = k => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1] || ''; };
const has = k => process.argv.includes(k);

// Contenido: lee el índice de unidades igual que la app.
const {unidades, casos} = require('./contenido.cjs');
const units = unidades(ROOT), CASOS = casos(ROOT);
const exs = units.flatMap(u => (u.lessons || []).flatMap(l => l.ex)).concat(Object.values(CASOS.ex || {}).flat());
// Tarjetas de guía de todas las unidades ya vistas: las lecciones de los escenarios no intercalan teoría (salvo donde se prueba).
const todasTarj = Object.fromEntries(units.filter(u => u.guia).map(u => [u.id, u.guia.map(c => c.id)]));
// Modo demo: las tres primeras unidades de Básico (lecciones y repasos) y la primera lección de la unidad 4 (`rentriesgo`), que ya pide cuenta.
const DEMO = (() => { const ub = units.filter(u => (u.track || 'tecnico') === 'basico'), ids = [ub[0], ub[1], ub[2]].flatMap(u => u.lessons.map(l => l.id).concat(u.id + '-rev')); return {ids, l1: ub[0].lessons[0].id, l3: ub[3].lessons[0].id, rev2: ub[2].id + '-rev', u1: ub[0], u2: ub[1], u3: ub[3]}; })();
const lecciones = units.flatMap(u => (u.lessons || []).map(l => ({id: l.id, track: u.track || 'tecnico', tipos: new Set(l.ex.map(e => e.t))})));

// Estadísticas con datos simulados: ids reales de cada tipo de ejercicio (fijos, con id) y puntos débiles en cálculo.
const ESTAT = (() => {
  const fijos = units.flatMap(u => (u.lessons || []).flatMap(l => l.ex)).filter(e => e.id);
  const de = (...ts) => fijos.filter(e => ts.includes(e.t));
  const ex = {};
  de('num').slice(0, 6).forEach((e, i) => { ex[e.id] = {n: 4, f: i < 3 ? 3 : 1, u: i < 3 ? 0 : 1}; });
  de('tap', 'level', 'plan').slice(0, 4).forEach(e => { ex[e.id] = {n: 4, f: 1, u: 1}; });
  de('choice').slice(0, 8).forEach(e => { ex[e.id] = {n: 4, f: 0, u: 1}; });
  return ex;
})();
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml'};
function servidor() {
  return new Promise(res => {
    const s = http.createServer((req, rsp) => {
      let f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(ROOT)) { rsp.writeHead(403); return rsp.end(); }
      if (f.endsWith('/')) f += 'index.html';
      fs.readFile(f, (e, d) => {
        if (e) { rsp.writeHead(404); return rsp.end(); }
        rsp.writeHead(200, {'content-type': TYPES[path.extname(f)] || 'application/octet-stream'}); rsp.end(d);
      });
    });
    s.listen(0, '127.0.0.1', () => res(s));
  });
}

const norm = s => s.replace(/\u00a0/g, ' ');
// Responde mal a un ejercicio de elegir o calcular (los de la lección que usan las pruebas de «sin vidas»).
async function responderMal(p) {
  const q = norm(await p.locator('.q').innerText()), ex = exs.find(e => e.q === q);
  if (!ex || !['choice', 'num'].includes(ex.t)) throw new Error('responderMal: solo elegir o calcular: ' + q);
  if (ex.t === 'choice') await p.click(`[data-act=pick][data-i="${(ex.a + 1) % ex.opts.length}"]`); else await p.fill('#numIn', '0,123');
  await p.click('[data-act=check]');
  return ex;
}
async function responder(p) {
  const q = norm(await p.locator('.q').innerText()); const ex = exs.find(e => e.q === q) || exs.flatMap(e => (e.variantes || []).map(v => ({...e, ...v}))).find(e => e.q === q);  // la práctica rápida también saca variantes
  if (!ex) throw new Error('sin ejercicio: ' + q);
  if (ex.t === 'choice') await p.click(`[data-act=pick][data-i="${ex.a}"]`);
  else if (ex.t === 'num') await p.fill('#numIn', String(ex.a).replace('.', ','));
  else if (ex.t === 'tap') await p.click(`.cd[data-i="${ex.a}"] .hit`, {force: true});
  else if (ex.t === 'level') await p.click(`.lv[data-id=${ex.a}] .hit`, {force: true});
  else if (ex.t === 'order' || ex.t === 'match') {
    for (const t of (ex.items || ex.pairs.map(x => x[1])))
      await p.locator('.ord-pool .opt').filter({hasText: new RegExp('^' + t.replace(/[()?+.*$^[\]{}|\\]/g, '\\$&').replace(/ /g, '\\s') + '$')}).first().click();
  } else if (ex.t === 'plan' || ex.t === 'zone') {
    for (const pl of ex.place) for (let k = 0; k < 200; k++) {
      const v = await p.evaluate(id => +document.querySelector(`.pl[data-id=${id}]`).getAttribute('aria-valuenow'), pl.id);
      if (Math.abs(v - pl.a) < 0.05) break;
      await p.click(`[data-act=pstep][data-id=${pl.id}][data-d="${v < pl.a ? 1 : -1}"]`);
    }
  } else if (ex.t === 'slide') {
    const n = Math.round((ex.a - ex.start) / ex.step);
    if (Math.abs(n) <= 12) for (let k = 0; k < Math.abs(n); k++) await p.click(`[data-act=sstep][data-d="${n > 0 ? 1 : -1}"]`);
    else await p.evaluate(v => { const i = document.getElementById('slIn'); i.value = v; i.dispatchEvent(new Event('input', {bubbles: true})); }, ex.a);
  }
  // Confianza: grupo con nombre accesible, visible con la respuesta lista, que alterna aria-pressed sin redibujar.
  if (await p.locator('.conf').count()) {
    const c = p.locator('.conf');
    if (!(await c.getAttribute('aria-label')) || await c.getAttribute('role') !== 'group' || await p.locator('.conf [data-act=conf]').count() !== 2 || !(await c.isVisible())) throw new Error('confianza: grupo mal formado o oculto con respuesta lista');
    const sg = p.locator('.conf [data-c=s]'), du = p.locator('.conf [data-c=d]');
    await sg.click(); if (await sg.getAttribute('aria-pressed') !== 'true' || await du.getAttribute('aria-pressed') !== 'false') throw new Error('confianza: «Seguro» no queda pulsado');
    await sg.click(); if (await sg.getAttribute('aria-pressed') !== 'false') throw new Error('confianza: pulsar de nuevo no desmarca');
    await du.click(); if (await du.getAttribute('aria-pressed') !== 'true' || await sg.getAttribute('aria-pressed') !== 'false') throw new Error('confianza: «Con dudas» no cambia la selección');
    await sg.click(); if (await sg.getAttribute('aria-pressed') !== 'true' || await du.getAttribute('aria-pressed') !== 'false') throw new Error('confianza: no se pasa de «Con dudas» a «Seguro»');
  }
  await p.click('[data-act=check]');
  return ex;
}

async function recorrer(b, url, ids, modos, dir) {
  let fallos = 0;
  for (const [tag, vp, scheme] of modos) {
    // En escritorio, sin animaciones: el recorrido va más rápido y el móvil ya las ejercita.
    const p = await b.newPage({viewport: vp, colorScheme: scheme, reducedMotion: vp.width > 600 ? 'reduce' : 'no-preference'}); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
    await p.goto(url);
    for (const id of ids) {
      const L = lecciones.find(l => l.id === id);
      if (!L) { errs.push('lección inexistente ' + id); continue; }
      await p.evaluate(t => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, all: true, skipBasics: true, track: t, done: {}, srs: {}})), L.track);
      await p.reload();
      await p.click(`[data-act=open][data-id="${id}"]`); let g = 0;
      await p.waitForSelector('#app h1.q');  // la lección o su guía esperan a los cuerpos, los casos y el glosario, que llegan tras el primer pintado
      // Primera vez en la unidad: la teoría se intercala en la lección (paso «tarjeta» con «Entendido»); no cuenta como ejercicio.
      let tarj = 0;
      while (g < 14 && !(await p.locator('text=Lección completada').count())) {
        if (await p.locator('[data-act=entendido]').count()) {
          tarj++; if (dir && tag.startsWith('m')) await p.screenshot({path: `${dir}/${tag}-${id}-tarjeta-${tarj}.png`, fullPage: true});
          await p.click('[data-act=entendido]'); continue;
        }
        g++;
        // Líneas arrastrables: captura antes de responder, con las asas a la vista (comprobación visual de que no tapan velas).
        if (dir && await p.locator('.pl .asa').count()) { await p.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => 0)))); await p.waitForTimeout(150); await p.screenshot({path: `${dir}/${tag}-${id}-${g}-asas.png`, fullPage: true}); }
        const ex = await responder(p);
        if (!(await p.locator('.fb.good').count())) errs.push(`${id}: rechazada «${ex.q.slice(0, 50)}»`);
        if (dir && tag.startsWith('m')) await p.screenshot({path: `${dir}/${tag}-${id}-${g}-${ex.t}.png`, fullPage: true});
        await p.click('[data-act=next]');
      }
      if (!(await p.locator('text=Lección completada').count())) errs.push('no se completa ' + id);
      else {
        // El resultado propone el siguiente paso (si lo hay y está abierto) y su botón abre esa lección; Enter activa el principal.
        if (!(await p.locator('.res .logro-hito').count())) errs.push(id + ': el resultado no celebra el primer logro');
        const sig = p.locator('.res [data-act=siguiente]');
        if (dir && tag.startsWith('m')) await p.screenshot({path: `${dir}/${tag}-${id}-resultado.png`, fullPage: true});
        if (await sig.count()) {
          if ((await p.locator('.res .btn.primary').count()) !== 1) errs.push(id + ': el resultado no tiene un único botón principal');
          const sid = await sig.getAttribute('data-id');
          await sig.click();
          if (!(await p.locator('.lesson, .guia').count())) errs.push(`${id}: «Siguiente lección» (${sid}) no abre nada`);
        } else if (!(await p.locator('.res [data-act=home].primary').count())) errs.push(id + ': el resultado no ofrece ni siguiente ni «Volver al inicio»');
      }
    }
    console.log(`  ${tag}: ${errs.length ? errs.join('\n    ') : 'bien'}`);
    fallos += errs.length; await p.close();
  }
  return fallos;
}

// Operaciones de ejemplo del diario (tres cerradas con y sin plan, y una abierta) para la auditoría de accesibilidad.
const DIARIO_E2E = [
  {id: 'e1', fecha: '2026-11-02', activo: 'Brisal', lado: 'largo', entrada: 50, stop: 48, salida: 55, acciones: 100, comision: 2, plan: {siguio: true}, nota: '', mod: 1},
  {id: 'e2', fecha: '2026-11-05', activo: 'Nébula', lado: 'largo', entrada: 20, stop: 19, salida: 19, acciones: 200, comision: 2, plan: {siguio: false, motivo: 'fomo'}, nota: 'Entré tarde', mod: 2},
  {id: 'e3', fecha: '2026-11-10', activo: 'Atlas', lado: 'corto', entrada: 80, stop: 84, salida: 76, acciones: 50, comision: 2, plan: {siguio: false, motivo: 'movio_stop'}, nota: '', mod: 3},
  {id: 'e4', fecha: '2026-11-27', activo: 'Orión', lado: 'largo', entrada: 21, stop: 20, salida: null, acciones: 150, comision: 0, plan: {siguio: null}, nota: '', mod: 4},
];
// Auditoría de accesibilidad (axe-core) en las pantallas principales, claro y oscuro.
// Juego: misiones en «Hoy», pantalla «Unidad completada», práctica rápida y cabecera estrecha, con axe en claro y oscuro.
async function juego(b, url, dir) {
  const errs = [];
  let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { console.log('  axe-core no instalado: se omite la auditoría'); }
  const sd = dir ? path.join(dir, 'juego') : null; if (sd) fs.mkdirSync(sd, {recursive: true});
  const U = units.find(u => (u.track || 'tecnico') === 'basico'), lec = U.lessons.map(l => l.id), rev = U.id + '-rev';
  const hoy = new Date().toLocaleDateString('sv');
  const hechas = n => Object.fromEntries(units.filter(u => (u.track || 'tecnico') === 'basico').flatMap(u => u.lessons).slice(0, n).map(l => [l.id, {acc: 1}]));
  const axeEn = async (p, nom) => {
    if (!AXE) return;
    await p.addScriptTag({content: AXE});
    const r = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']})).violations.map(v => ({id: v.id, help: v.help, ej: v.nodes[0].target.join(' ')})));
    for (const v of r) errs.push(`${nom}: axe ${v.id} (${v.help}) en ${v.ej}`);
  };
  const nuevaPagina = async (scheme, vp, estado) => {
    const p = await b.newPage({viewport: vp, colorScheme: scheme, reducedMotion: 'no-preference', bypassCSP: true});
    p.on('pageerror', e => errs.push(scheme + ': ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(scheme + ': ' + m.text()));
    await p.goto(url); await p.evaluate(s => localStorage.setItem('rango.v1', JSON.stringify(s)), estado); await p.reload();
    await p.waitForSelector('#app h1'); await p.waitForSelector('html[data-extras]', {state: 'attached'});
    return p;
  };
  // El axe mide el contraste en el estado final: sin animaciones para esa parte.
  const quieta = p => p.emulateMedia({reducedMotion: 'reduce'});
  for (const scheme of ['light', 'dark']) {
    const vp = {width: 390, height: 844};
    // 1) «Hoy» con misiones, práctica rápida y cabecera.
    const base = {legal: 99, track: 'basico', objetivo: 'basico', placement: {skipped: true}, xp: 340, streak: 6, last: hoy, day: hoy, dayXp: 20, done: hechas(12), tarjetas: todasTarj, srs: {}};
    let p = await nuevaPagina(scheme, vp, base);
    const mis = p.locator('.hoy .misiones');
    if (await mis.count() !== 1 || await p.locator('.hoy .misiones li').count() !== 3) errs.push(scheme + ': «Hoy» no muestra tres misiones');
    else {
      const h = (await mis.boundingBox()).height; if (h > 100) errs.push(`${scheme}: el bloque de misiones ocupa ${Math.round(h)} px (máx. 100)`);
      if (await mis.locator('button, a').count()) errs.push(scheme + ': las misiones no llevan botones');
    }
    if (sd) await p.locator('.hoy').screenshot({path: `${sd}/hoy-misiones-${scheme}.png`});
    await quieta(p); await axeEn(p, scheme + ' inicio con misiones');
    // 2) Práctica rápida en curso y resultado.
    if (await p.locator('#hoy-mas[hidden]').count()) await p.click('[data-act=hoymas]');
    if (!(await p.locator('.hoy [data-act=practica]').count())) errs.push(scheme + ': no sale «Práctica rápida» en «Hoy»');
    else {
      await p.click('.hoy [data-act=practica]'); await p.waitForSelector('#app h1.q');
      if (sd) await p.screenshot({path: `${sd}/rapida-en-curso-${scheme}.png`, fullPage: true});
      await axeEn(p, scheme + ' práctica rápida');
      let g = 0; while (g++ < 14 && !(await p.locator('.res').count())) { const ex = await responder(p); if (!(await p.locator('.fb.good').count())) errs.push(scheme + ': rápida rechaza «' + ex.q.slice(0, 40) + '»'); await p.click('[data-act=next]'); }
      if (!(await p.locator('.res h1', {hasText: 'Práctica completada'}).count()) || await p.locator('.res [data-act=home].primary').innerText() !== 'Continuar') errs.push(scheme + ': resultado de la práctica rápida sin «Práctica completada» o «Continuar»');
      if (await p.locator('.res [data-act=home]').count() !== 1 || (await p.locator('.res').innerText()).includes('Volver al inicio') || !(await p.locator('.res [data-act=practica]', {hasText: 'Otra ronda'}).count())) errs.push(scheme + ': resultado de la práctica rápida: un solo botón al inicio («Continuar») y «Otra ronda» como secundario');
      { const ord = await p.locator('.res .stack > button').evaluateAll(bs => bs.map(x => x.dataset.act)); if (ord.join() !== 'home,practica,compartir') errs.push(`${scheme}: orden de botones del resultado de la práctica: ${ord.join()} (debe ser home,practica,compartir)`); }
      if (g !== 6) errs.push(`${scheme}: la práctica rápida debía tener 5 preguntas (${g - 1})`);
      if (sd) await p.screenshot({path: `${sd}/rapida-resultado-${scheme}.png`, fullPage: true});
      await quieta(p); await axeEn(p, scheme + ' resultado práctica rápida');
      await p.click('.res [data-act=home]'); await p.waitForSelector('.hoy');
      const st = await p.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')));
      if (Object.keys(st.done).length !== 12 || st.xp < 340 + 60) errs.push(scheme + ': la práctica rápida no suma XP o toca lecciones hechas');
    }
    await p.close();
    // 2b) Racha en peligro: racha de 6, sin XP hoy y a las 19:00 (reloj fijado): una línea dentro de la tarjeta de la meta, sin botón nuevo.
    {
      const ayer = new Date(Date.now() - 864e5).toLocaleDateString('sv'), tarde = new Date(); tarde.setHours(19, 0, 0, 0);
      const q = await b.newPage({viewport: vp, colorScheme: scheme, reducedMotion: 'no-preference', bypassCSP: true});
      q.on('pageerror', e => errs.push(scheme + ': ' + e.message));
      await q.clock.setFixedTime(tarde);
      await q.goto(url); await q.evaluate(s => localStorage.setItem('rango.v1', JSON.stringify(s)), {...base, last: ayer, day: ayer, dayXp: 0});
      await q.reload(); await q.waitForSelector('.hoy'); await q.waitForSelector('html[data-extras]', {state: 'attached'});
      const li = q.locator('.hoy .goal .racha-p');
      if (await li.count() !== 1 || !(await li.innerText()).includes('Tu racha de 6 días acaba hoy')) errs.push(scheme + ': «Hoy» no muestra la racha en peligro a las 19:00');
      else if (await li.locator('button, a').count() || await q.locator('.hoy .btn.primary').count() > 1) errs.push(scheme + ': la racha en peligro añade un botón o un segundo principal');
      if (sd) await q.locator(".hoy").screenshot({path: `${sd}/racha-peligro-${scheme}.png`});
      await quieta(q); await axeEn(q, scheme + ' racha en peligro');
      await q.clock.setFixedTime(new Date(tarde.getTime() - 3 * 36e5)); await q.reload(); await q.waitForSelector('.hoy'); await q.waitForSelector('html[data-extras]', {state: 'attached'});
      if (await q.locator('.racha-p').count()) errs.push(scheme + ': la racha en peligro sale antes de las 18:00');
      await q.close();
    }
    // 2c) «Hoy» de novato (solo meta y «Continuar»), reto contra la semana pasada, novedad de un día y hito del resultado.
    {
      const lun = new Date(); lun.setDate(lun.getDate() - ((lun.getDay() + 6) % 7)); const viPas = new Date(lun); viPas.setDate(lun.getDate() - 3);
      const dv = {}; for (const n of [-45, -44, -43]) { const d = new Date(); d.setDate(d.getDate() + n); dv[d.toLocaleDateString('sv')] = 10; }
      const pas = viPas.toLocaleDateString('sv'), no = {legal: 99, track: 'basico', objetivo: 'basico', placement: {skipped: true}, tarjetas: todasTarj, srs: {}};
      const hoyOk = async (q, nom, act) => { await q.waitForSelector('.hoy'); if (sd) await q.locator('.hoy').screenshot({path: `${sd}/${nom}-${scheme}.png`}); await quieta(q); await axeEn(q, scheme + ' ' + act); };
      // Novato: dos días con XP y dos lecciones.
      let q = await nuevaPagina(scheme, vp, {...no, xp: 40, streak: 2, last: hoy, day: hoy, dayXp: 40, diasXp: {[hoy]: 40}, done: hechas(2)});
      if (await q.locator('.hoy .misiones, .hoy .sem-reto, .hoy .novedad').count() || await q.locator('.hoy-row.reto, .hoy-row.rama, .hoy-row.teo, .hoy-toggle').count()) errs.push(scheme + ': «Hoy» de novato no debe llevar misiones, reto, caso, teoría ni «Más para hoy»');
      if (await q.locator('.hoy .goal').count() !== 1 || await q.locator('.hoy-row.cont .btn.primary').count() !== 1) errs.push(scheme + ': «Hoy» de novato necesita la meta y «Continuar»');
      await hoyOk(q, 'hoy-novato', 'inicio de novato'); await q.close();
      // Semana pasada con 180 XP: avance (20 de 180) y superada.
      for (const [xpHoy, txt, cls] of [[20, 'Esta semana: 20 de los 180 XP de la pasada', 'sem-reto'], [200, 'Ya has superado tu semana pasada (180 XP)', 'sem-reto hecha']]) {
        q = await nuevaPagina(scheme, vp, {...no, xp: 400, streak: 4, last: hoy, day: hoy, dayXp: xpHoy, diasXp: {...dv, [pas]: 180, [hoy]: xpHoy}, done: hechas(12)});
        const l = q.locator('.hoy .sem-reto');
        if (await l.count() !== 1 || !(await l.innerText()).replace(/ /g, ' ').includes(txt)) errs.push(`${scheme}: falta la línea «${txt}»`);
        else {
          if (await l.locator('button, a').count()) errs.push(scheme + ': la línea de la semana pasada no lleva botones');
          if (cls.includes('hecha') !== (await l.getAttribute('class')).includes('hecha') || (cls.includes('hecha') && !(await l.locator('.vela').count())) || (!cls.includes('hecha') && !(await l.locator('.mb').count()))) errs.push(scheme + ': la línea de la semana pasada no cambia de barra a vela al superarla');
          if (await q.locator('.hoy .semana.mini').count() !== 1 || !(await q.locator('.hoy .misiones').count())) errs.push(scheme + ': la línea de la semana debe convivir con la minisemana y las misiones');
        }
        await hoyOk(q, cls.includes('hecha') ? 'hoy-semana-superada' : 'hoy-semana-avance', cls.includes('hecha') ? 'inicio con semana superada' : 'inicio con reto de semana'); await q.close();
      }
      // Novedad del día en que se deja de ser novato.
      q = await nuevaPagina(scheme, vp, {...no, xp: 400, streak: 4, last: hoy, day: hoy, dayXp: 20, diasXp: {...dv, [hoy]: 20}, done: hechas(12), novedades: {hoy}});
      if (!(await q.locator('.hoy .novedad').count()) || !(await q.locator('.hoy .novedad').innerText()).includes('Nuevo: misiones diarias y reto del día') || await q.locator('.hoy .novedad button').count()) errs.push(scheme + ': falta la novedad de misiones y reto');
      await hoyOk(q, 'hoy-novedad', 'inicio con novedad'); await q.close();
      // Resultado: primera vez en la semana que se supera la anterior.
      q = await nuevaPagina(scheme, vp, {...no, xp: 400, streak: 4, last: hoy, day: hoy, dayXp: 0, diasXp: {...dv, [pas]: 30}, done: hechas(12), misiones: {fecha: hoy, ids: ['racha5', 'xp60', 'repaso'], prog: {lecciones: 0, racha: 0, repaso: 0, perfecta: 0, rapida: 0, xp0: 0}, cobradas: []}});
      await q.click(`[data-act=open][data-id="${lec[0]}"]`); await q.waitForSelector('#app h1.q');
      for (let g = 0; g < 14 && !(await q.locator('.res').count()); g++) { await responder(q); await q.click('[data-act=next]'); }
      const hit = q.locator('.res .hitos li', {hasText: 'Has superado tu semana pasada'});
      if (await hit.count() !== 1 || !/Has superado tu semana pasada: \d+ XP frente a 30\./.test((await hit.innerText()).replace(/ /g, ' '))) errs.push(scheme + ': el resultado no muestra el hito de la semana pasada una sola vez');
      await q.waitForTimeout(1600);  // fin de las animaciones del resultado
      if (sd) await q.screenshot({path: `${sd}/resultado-semana-${scheme}.png`, fullPage: true});
      await quieta(q); await axeEn(q, scheme + ' resultado con semana superada'); await q.close();
    }
    // 2d) Rangos: ascenso al cruzar 200 XP, «Tu rango» en estadísticas y reto de un amigo (enlace `?reto=`).
    {
      const dv = {}; for (const n of [-45, -44, -43]) { const d = new Date(); d.setDate(d.getDate() + n); dv[d.toLocaleDateString('sv')] = 10; }
      const rg = {legal: 99, track: 'basico', objetivo: 'basico', placement: {skipped: true}, tarjetas: todasTarj, srs: {}, streak: 3, last: hoy, day: hoy, dayXp: 0, diasXp: dv};
      let q = await nuevaPagina(scheme, vp, {...rg, xp: 190, rango: 0, done: hechas(12)});
      if (!(await q.locator('.chip.xp').getAttribute('aria-label')).includes('190 XP · Becario') || !(await q.locator('.chip.xp').getAttribute('title')).includes('Becario')) errs.push(scheme + ': la píldora de XP debe llevar el rango en aria-label y title');
      await q.click(`[data-act=open][data-id="${lec[0]}"]`); await q.waitForSelector('#app h1.q');
      for (let g = 0; g < 14 && !(await q.locator('.res').count()); g++) { await responder(q); await q.click('[data-act=next]'); }
      if (!(await q.locator('.res .hitos li', {hasText: 'Nuevo rango: Analista junior'}).count()) || await q.locator('.res [data-act=ascenso].primary').count() !== 1 || await q.locator('.res .btn.primary').count() !== 1) errs.push(scheme + ': el resultado no lleva el hito «Nuevo rango» ni un único botón principal hacia el ascenso');
      await q.click('[data-act=ascenso]'); await q.waitForSelector('.ascenso h1');
      await q.waitForTimeout(1100);
      if (await q.locator('h1').count() !== 1 || !(await q.locator('.ascenso h1').innerText()).includes('Ahora eres Analista junior') || !(await q.locator('.ascenso').innerText()).includes('Siguiente: Analista a 600 XP') || await q.locator('.ascenso .btn.primary').count() !== 1 || !(await q.locator('.ascenso [data-act=compartir]').count()) || await q.locator('.ascenso .rg-velas').count() !== 1) errs.push(scheme + ': pantalla de ascenso incompleta');
      if (sd) await q.screenshot({path: `${sd}/ascenso-${scheme}.png`, fullPage: true});
      await quieta(q); await axeEn(q, scheme + ' ascenso');
      await q.click('[data-act=ascensoseguir]'); await q.waitForSelector('.lesson, .hoy');
      if (await q.locator('.ascenso').count()) errs.push(scheme + ': «Continuar» no sale del ascenso');
      await q.close();
      // Estadísticas: «Tu rango» y el botón de retar; el enlace se genera con el menú de compartir (simulado)
      q = await nuevaPagina(scheme, vp, {...rg, xp: 1140, rango: 2, done: hechas(12), diasXp: {...dv, [hoy]: 60}, streak: 5, dayXp: 60});
      await q.evaluate(() => { navigator.share = async d => { window.__sh = d; }; });
      await q.click('.top [data-act=stats]'); await q.waitForSelector('.rg-velas');
      const sec = await q.locator('.estad').innerText();
      if (!sec.includes('Tu rango') || !sec.includes('Analista') || !sec.includes('Faltan 360 XP para Analista sénior') || await q.locator('.estad .rg-bar[role=progressbar]').count() !== 1) errs.push(scheme + ': Estadísticas sin la sección «Tu rango» completa');
      if (sd) await q.screenshot({path: `${sd}/stats-rango-${scheme}.png`});
      await q.click('[data-act=retar]'); await q.waitForFunction(() => window.__sh);
      const sh = await q.evaluate(() => window.__sh), mr = /^(.*)\?reto=(\d{4}-W\d{2}\.60\.5)&utm_source=compartir&utm_medium=social&utm_campaign=reto$/.exec(sh.url);
      if (!mr || /rango\.v1|@/.test(sh.url) || sh.url.includes('#')) errs.push(scheme + ': enlace de reto inesperado: ' + sh.url);
      await quieta(q); await axeEn(q, scheme + ' estadísticas con rango');
      if (mr) {
        // El receptor abre el enlace de un amigo: se guarda, se limpia la dirección y sale la línea en «Hoy»; un código malo se ignora.
        await q.evaluate(s => localStorage.setItem('rango.v1', JSON.stringify(s)), {...rg, xp: 400, rango: 1, done: hechas(12), diasXp: {...dv, [hoy]: 60}, dayXp: 60});
        const abre = async cod => { await q.goto(mr[1] + '?reto=' + encodeURIComponent(cod)); await q.waitForSelector('#app h1'); await q.waitForSelector('html[data-extras]', {state: 'attached'}); await q.waitForSelector('.hoy'); };
        await abre(mr[2].replace('.60.5', '.180.4'));
        const ln = q.locator('.hoy .sem-reto.amigo');
        if (await q.evaluate(() => location.search) !== '' || await ln.count() !== 1 || !(await ln.innerText()).replace(/ /g, ' ').includes('Reto de un amigo: llevas 60 de sus 180 XP esta semana') || await ln.locator('button, a').count()) errs.push(scheme + ': «Hoy» no muestra la línea del reto de un amigo o no limpia la dirección');
        if ((await q.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')).retoAmigo)).xp !== 180) errs.push(scheme + ': el reto del amigo no se guarda');
        if (sd) await q.locator('.hoy').screenshot({path: `${sd}/hoy-reto-amigo-${scheme}.png`});
        await quieta(q); await axeEn(q, scheme + ' inicio con reto de un amigo');
        await abre('<script>alert(1)</script>');
        if (await q.evaluate(() => location.search) !== '' || (await q.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')).retoAmigo)).xp !== 180) errs.push(scheme + ': un código de reto inválido debe ignorarse sin tocar el reto guardado');
      }
      await q.close();
    }
    // 3) Última pieza de una unidad: resultado → «Unidad completada» → siguiente unidad.
    const done = {}; for (const id of lec.slice(0, -1)) done[id] = {acc: .8}; done[rev] = {acc: 1};
    p = await nuevaPagina(scheme, vp, {...base, done, xp: 300, rango: 1});  // lejos de los umbrales de rango (200 y 600): si la lección o las misiones del día cruzaran uno, saldría primero «Ascenso»
    await p.click(`[data-act=open][data-id="${lec[lec.length - 1]}"]`); await p.waitForSelector('#app h1.q');
    for (let g = 0; g < 14 && !(await p.locator('.res').count()); g++) { await responder(p); await p.click('[data-act=next]'); }
    if (!(await p.locator('.res [data-act=unidadfin].primary').count()) || await p.locator('.res .btn.primary').count() !== 1) errs.push(scheme + ': el resultado de la última pieza no lleva a «Unidad completada» con un solo botón principal');
    await p.click('[data-act=unidadfin]'); await p.waitForSelector('.unidadfin h1');
    await p.waitForTimeout(1600);  // fin de la celebración (≤ 1,2 s) y de la barra
    if (await p.locator('.unidadfin h1').count() !== 1 || await p.locator('h1').count() !== 1) errs.push(scheme + ': la pantalla de unidad completada necesita un único h1');
    if (await p.locator('.unidadfin .btn.primary').count() !== 1 || !(await p.locator('.unidadfin [data-act=compartir]').count())) errs.push(scheme + ': unidad completada: un botón principal y «Compartir»');
    if (!(await p.locator('.unidadfin .velas-sube[aria-hidden=true]').count())) errs.push(scheme + ': faltan las velas de celebración (aria-hidden)');
    if (await p.locator('.unidadfin .ufin-lo li').count() !== 3) errs.push(scheme + ': deben ser 3 líneas de lo aprendido');
    const pb = p.locator('.unidadfin [role=progressbar]');
    if (!(await pb.getAttribute('aria-label')) || !(await pb.getAttribute('aria-valuenow'))) errs.push(scheme + ': la barra de la ruta necesita nombre y valor');
    if (sd) await p.screenshot({path: `${sd}/unidad-completada-${scheme}.png`, fullPage: true});
    await quieta(p); await axeEn(p, scheme + ' unidad completada');
    const sig = p.locator('.unidadfin [data-act=unidadsig]');
    if (!(await sig.count())) errs.push(scheme + ': falta «Siguiente unidad»');
    else { await sig.click(); await p.waitForSelector('.lesson, .guia'); }
    await p.close();
  }
  // 4) Cabecera: con 5 cifras de XP y racha de 3 cifras todo cabe a 360 y 390 px, con objetivos táctiles de 44 px.
  for (const w of [360, 390]) for (const [xp, streak] of [[980, 7], [1240, 123], [12400, 123], [99999, 365]]) {
    const p = await nuevaPagina('light', {width: w, height: 800}, {legal: 99, track: 'basico', objetivo: 'basico', placement: {skipped: true}, xp, streak, last: hoy, day: hoy, dayXp: 20, done: hechas(3), tarjetas: todasTarj});
    const m = await p.evaluate(() => { const r = e => document.querySelector(e).getBoundingClientRect(), mb = r('#menu-b'), br = r('.brand'), ch = [...document.querySelectorAll('.top .chip')].map(c => c.getBoundingClientRect()); return {right: mb.right, w: mb.width, h: mb.height, sw: document.documentElement.scrollWidth, vw: window.innerWidth, solapa: br.right > Math.min(...ch.map(c => c.left)) + 0.5, hs: ch.filter(c => c.height < 43).length}; });
    if (m.right > m.vw - 8 || m.sw > m.vw || m.solapa || m.w < 44 || m.h < 44) errs.push(`cabecera a ${w} px con ${xp} XP y racha ${streak}: ${JSON.stringify(m)}`);
    if (sd && xp === 12400) await p.screenshot({path: `${sd}/cabecera-${w}.png`, clip: {x: 0, y: 0, width: w, height: 70}});
    await p.close();
  }
  console.log(`  ${errs.length ? errs.join('\n    ') : 'bien'}`);
  return errs.length;
}

async function auditar(b, url) {
  let AXE;
  try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { console.log('  axe-core no instalado: se omite la auditoría'); return 0; }
  const base = {legal: 99, all: true, skipBasics: true, done: {}, srs: {}, placement: {skipped: true}, sim: {}, tarjetas: todasTarj};  // tarjetas de guía ya vistas: la lección no intercala teoría
  const conTipo = (track, t) => lecciones.find(l => l.track === track && l.tipos.has(t)).id;
  const abrirHasta = async (p, id, sel) => { for (let i = 0; i < 40; i++) { await p.click(`[data-act=open][data-id=${id}]`); await p.waitForSelector('#app h1.q'); if (await p.locator(sel).count()) return; await p.click('[data-act=quit]'); } };
  const pantallas = [
    ['aviso legal', {}, null],
    ['inicio básico', {...base, track: 'basico', placement: undefined}, null],
    ['inicio técnico', {...base, track: 'tecnico'}, null],
    ['inicio pasiva', {...base, track: 'pasiva'}, null],
    ['bloqueo', {legal: 99, track: 'tecnico', done: {}, srs: {}, placement: {skipped: true}}, null],
    ['lección', {...base, track: 'basico'}, async p => { await p.click('[data-act=open][data-id=ba1]'); }],
    ['lección con confianza', {...base, track: 'basico'}, async p => { await abrirHasta(p, 'ba1', '[data-act=pick]'); await p.locator('[data-act=pick]').first().click(); await p.click('.conf [data-c=s]'); }],
    ['lección tap', {...base, track: 'tecnico'}, async p => abrirHasta(p, conTipo('tecnico', 'tap'), '.cd[tabindex]')],
    ['lección level', {...base, track: 'tecnico'}, async p => abrirHasta(p, conTipo('tecnico', 'level'), '.lv')],
    ['lección order', {...base, track: 'fundamental'}, async p => abrirHasta(p, conTipo('fundamental', 'order'), '.ord:not(.match)')],
    ['lección match', {...base, track: 'tecnico'}, async p => abrirHasta(p, conTipo('tecnico', 'match'), '.match')],
    ['lección plan', {...base, track: 'tecnico'}, async p => abrirHasta(p, conTipo('tecnico', 'plan'), 'svg.plan')],
    ['lección zone', {...base, track: 'tecnico'}, async p => abrirHasta(p, conTipo('tecnico', 'zone'), '.zona')],
    ['lección slide', {...base, track: 'tecnico'}, async p => abrirHasta(p, conTipo('tecnico', 'slide'), '#slIn')],
    ['feedback', {...base, track: 'basico'}, async p => { await p.click('[data-act=open][data-id=ba1]'); const n = p.locator('#numIn'); if (await n.count()) await n.fill('1'); else await p.locator('[data-act=pick]').first().click(); await p.click('[data-act=check]'); }],
    ['simulador semana', {...base, track: 'tecnico'}, async p => { await p.click('[data-act=sim]'); }],
    ['simulador semana resultado', {...base, track: 'tecnico'}, async p => { await p.click('[data-act=sim]'); await p.click('[data-act=simsave]'); }],
    ['simulador aportaciones', {...base, track: 'pasiva', calc: {cmp: true}}, async p => { await p.click('[data-act=calc]'); }],
    ['calculadora de tamaño', {...base, track: 'tecnico'}, async p => { await p.click('[data-act=tamano]'); }],
    ['calculadora de tamaño con ATR y aviso', {...base, track: 'tecnico', tamano: {usarAtr: true, tope: 5}}, async p => { await p.click('[data-act=tamano]'); }],
    ['inicio con menú abierto', {...base, track: 'tecnico'}, async p => { await p.click('#menu-b'); await p.waitForSelector('#menu-p'); }],
    ['inicio con unidades plegadas', {...base, all: false, track: 'tecnico', done: {v1: {acc: 1}}}, async p => { if (!(await p.locator('.unit [data-act=unfold]').count())) throw new Error('no hay unidades plegadas'); }],
    ['inicio con unidad plegada abierta', {...base, all: false, track: 'tecnico', done: {v1: {acc: 1}}}, async p => { await p.locator('.unit:not(.hecha) [data-act=unfold]').first().click(); await p.waitForSelector('.unit:not(.hecha) .node');  /* ABIERTO=false: las lecciones desplegadas pueden ser actual o bloqueada */ }],
    ['herramientas', {...base, track: 'tecnico'}, async p => { await p.click('[data-act=herramientas]'); }],
    ['inicio técnico con caso ramificado', {...base, track: 'tecnico', xp: 50}, async p => { if (!(await p.locator('.rama-fila').count())) throw new Error('no sale la fila del caso ramificado'); }],
    ['caso ramificado: decisión', {...base, track: 'tecnico', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); }],
    ['caso ramificado: decisión con opción elegida', {...base, track: 'tecnico', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.click('[data-act=ramapick][data-i="1"]'); }],
    ['caso ramificado: consecuencia', {...base, track: 'tecnico', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.click('[data-act=ramapick][data-i="1"]'); await p.click('[data-act=ramaok]'); }],
    ['caso ramificado: consecuencia con fallo', {...base, track: 'tecnico', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.click('[data-act=ramapick][data-i="0"]'); await p.click('[data-act=ramaok]'); }],
    ['caso ramificado: resultado', {...base, track: 'tecnico', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); for (const i of [1, 2, 0, 1]) { await p.click(`[data-act=ramapick][data-i="${i}"]`); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); } await p.waitForSelector('.rama-fin'); }],
    ['caso ramificado: resultado con mal proceso', {...base, track: 'tecnico', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); for (const i of [0, 0]) { await p.click(`[data-act=ramapick][data-i="${i}"]`); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); } await p.waitForSelector('.rama-fin'); }],
    // Caso sin stop (Pasiva): panel con liquidez y peso del fondo, resultado en % sobre lo aportado.
    ['caso ramificado Pasiva: inicio con la fila', {...base, track: 'pasiva', xp: 50}, async p => { if (!(await p.locator('.rama-fila [data-id=pasiva-caida-01]').count())) throw new Error('no sale la fila del caso de Pasiva'); }],
    ['caso ramificado Pasiva: decisión', {...base, track: 'pasiva', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.waitForSelector('.rama-estado'); }],
    ['caso ramificado Pasiva: decisión con opción elegida', {...base, track: 'pasiva', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.click('[data-act=ramapick][data-i="1"]'); }],
    ['caso ramificado Pasiva: consecuencia', {...base, track: 'pasiva', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.click('[data-act=ramapick][data-i="1"]'); await p.click('[data-act=ramaok]'); await p.waitForSelector('.rama-cons'); }],
    ['caso ramificado Pasiva: consecuencia con pausa', {...base, track: 'pasiva', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.click('[data-act=ramapick][data-i="0"]'); await p.click('[data-act=ramaok]'); await p.waitForSelector('.rama-cons'); }],
    ['caso ramificado Pasiva: resultado', {...base, track: 'pasiva', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); for (const i of [1, 2, 1, 1]) { await p.click(`[data-act=ramapick][data-i="${i}"]`); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); } await p.waitForSelector('.rama-fin'); }],
    ['caso ramificado Pasiva: resultado con mal proceso', {...base, track: 'pasiva', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); for (const i of [0, 1, 2, 2]) { await p.click(`[data-act=ramapick][data-i="${i}"]`); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); } await p.waitForSelector('.rama-fin'); }],
    ['caso ramificado Fundamental: decisión', {...base, track: 'fundamental', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.waitForSelector('[data-act=ramaok]'); }],
    ['caso ramificado Fundamental: resultado con mal proceso', {...base, track: 'fundamental', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); for (const i of [0, 1, 2, 0]) { await p.click(`[data-act=ramapick][data-i="${i}"]`); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); } await p.waitForSelector('.rama-fin'); }],
    ['caso ramificado Cripto: consecuencia con pérdida', {...base, track: 'cripto', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); for (const i of [2, 0]) { await p.click(`[data-act=ramapick][data-i="${i}"]`); await p.click('[data-act=ramaok]'); if (i === 0) break; await p.click('[data-act=ramasig]'); } await p.waitForSelector('.rama-cons'); }],
    ['caso ramificado Cripto: resultado', {...base, track: 'cripto', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); for (const i of [2, 1, 0, 0]) { await p.click(`[data-act=ramapick][data-i="${i}"]`); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); } await p.waitForSelector('.rama-fin'); }],
    ['caso ramificado Opciones: inicio con la fila', {...base, track: 'derivados', xp: 50}, async p => { if (!(await p.locator('.rama-fila [data-id=opciones-collar-01]').count())) throw new Error('no sale la fila del caso de Opciones'); }],
    ['caso ramificado Opciones: decisión', {...base, track: 'derivados', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.waitForSelector('.rama-estado'); }],
    ['caso ramificado Opciones: ejercicios del collar con el panel', {...base, track: 'derivados', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.click('[data-act=ramapick][data-i="1"]'); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); await p.click('[data-act=ramapick][data-i="2"]'); }],
    ['caso ramificado Opciones: consecuencia con opciones abiertas', {...base, track: 'derivados', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.click('[data-act=ramapick][data-i="1"]'); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); await p.click('[data-act=ramapick][data-i="2"]'); await p.click('[data-act=ramaok]'); await p.waitForSelector('.rama-cons'); }],
    ['caso ramificado Opciones: resultado', {...base, track: 'derivados', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); for (const i of [1, 2, 0, 1]) { await p.click(`[data-act=ramapick][data-i="${i}"]`); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); } await p.waitForSelector('.rama-fin'); }],
    ['caso ramificado Opciones: resultado con mal proceso', {...base, track: 'derivados', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.click('[data-act=ramapick][data-i="2"]'); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); await p.waitForSelector('.rama-fin'); }],
    ['caso ramificado Hipoteca: inicio con la fila', {...base, track: 'personal', xp: 50}, async p => { if (!(await p.locator('.rama-fila [data-id=finanzas-hipoteca-01]').count())) throw new Error('no sale la fila del caso de Finanzas'); }],
    ['caso ramificado Hipoteca: decisión', {...base, track: 'personal', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.waitForSelector('[data-act=ramaok]'); }],
    ['caso ramificado Hipoteca: consecuencia con el panel de la cuota', {...base, track: 'personal', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.click('[data-act=ramapick][data-i="0"]'); await p.click('[data-act=ramaok]'); await p.waitForSelector('.rama-estado'); }],
    ['caso ramificado Hipoteca: segunda decisión con el panel', {...base, track: 'personal', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); await p.click('[data-act=ramapick][data-i="1"]'); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); await p.waitForSelector('.rama-estado'); }],
    ['caso ramificado Hipoteca: resultado', {...base, track: 'personal', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); for (const i of [1, 2, 2]) { await p.click(`[data-act=ramapick][data-i="${i}"]`); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); } await p.waitForSelector('.rama-fin'); }],
    ['caso ramificado Hipoteca: resultado con mal proceso', {...base, track: 'personal', xp: 50}, async p => { await p.click('.rama-fila [data-act=rama]'); for (const i of [1, 0, 3]) { await p.click(`[data-act=ramapick][data-i="${i}"]`); await p.click('[data-act=ramaok]'); await p.click('[data-act=ramasig]'); } await p.waitForSelector('.rama-fin'); }],
    ['herramientas con rutas cerradas', {legal: 99, track: 'basico', done: {}, srs: {}, placement: {skipped: true}, objetivo: 'basico'}, async p => { await p.click('[data-act=herramientas]'); }],
    ['calculadora rápida', {...base, track: 'tecnico'}, async p => { await p.click('[data-act=herramientas]'); await p.click('[data-act=rapida][data-id=meta]'); }],
    ['calculadora rápida con aviso', {...base, track: 'tecnico', rapidas: {aportar: {meta: 5000, inicial: 200000}}}, async p => { await p.click('[data-act=herramientas]'); await p.click('[data-act=rapida][data-id=aportar]'); }],
    ['calculadora de DCF', {...base, track: 'fundamental'}, async p => { await p.click('[data-act=dcf]'); }],
    ['calculadora de DCF inverso', {...base, track: 'fundamental', dcf: {modo: 'inverso'}}, async p => { await p.click('[data-act=dcf]'); }],
    ['calculadora de DCF con aviso', {...base, track: 'fundamental', dcf: {modo: 'directo', deuda: 2000, fcf: 5, precio: 4, r: 5, gp: 4}}, async p => { await p.click('[data-act=dcf]'); }],
    ['curva de pago', {...base, track: 'derivados'}, async p => { await p.click('[data-act=pago]'); }],
    ['curva de pago iron condor', {...base, track: 'derivados', pago: {est: 'condor', k1: 85, k2: 90, k3: 110, k4: 115, p1: 2, precio: 100}}, async p => { await p.click('[data-act=pago]'); }],
    ['estadísticas', {...base, track: 'tecnico'}, async p => { if (await p.locator('[data-act=stats]').count()) await p.click('[data-act=stats]'); }],
    ['estadísticas con logros', {...base, track: 'tecnico', xp: 1200, streak: 5, done: Object.fromEntries(lecciones.slice(0, 12).map(l => [l.id, {acc: 1}])), stats: {ex: ESTAT, min: 20, perfectas: 6, rachaMax: 8}}, async p => {
      if (await p.locator('[data-act=stats]').count()) await p.click('[data-act=stats]');
      await p.waitForSelector('.logros .insignia');
    }],
    ['estadísticas con todos los logros', {...base, track: 'tecnico', xp: 1200, streak: 5, done: Object.fromEntries(lecciones.slice(0, 12).map(l => [l.id, {acc: 1}])), stats: {ex: ESTAT, min: 20, perfectas: 6, rachaMax: 8}}, async p => {
      if (await p.locator('[data-act=stats]').count()) await p.click('[data-act=stats]');
      await p.click('[data-act=logrosver]'); await p.waitForSelector('.logros .logro:nth-child(10)');
    }],
    ['estadísticas con destrezas y recordatorio', {...base, track: 'tecnico', stats: {ex: ESTAT, min: 20}}, async p => {
      if (await p.locator('[data-act=stats]').count()) await p.click('[data-act=stats]');
      await p.waitForSelector('.destrezas');
    }],
    ['tarjeta en la lección', {...base, tarjetas: {}, track: 'basico'}, async p => { await p.click('[data-act=open][data-id=ba1]'); await p.waitForSelector('[data-act=entendido]'); }],
    ['sin vidas', {...base, track: 'basico'}, async p => { await p.click('[data-act=open][data-id=ba1]'); await p.waitForSelector('#app h1.q'); for (let i = 0; i < 3; i++) { await responderMal(p); await p.click('[data-act=next]'); } await p.waitForSelector('[data-act=retry]'); }],
    ['guía', {...base, track: 'basico'}, async p => { await p.click('[data-act=guia][data-id=acciones]'); await p.click('[data-act=guianext]'); }],
    ['guía consulta', {...base, track: 'basico'}, async p => { await p.click('[data-act=guia][data-id=acciones]'); }],
    ['definición del glosario', {...base, track: 'tecnico'}, async p => { await p.click('[data-act=guia][data-id=riesgo]'); await p.locator('.term').first().click(); }],
    ['diario vacío', {...base, track: 'tecnico'}, async p => { await p.click('[data-act=herramientas]'); await p.click('[data-act=diario]'); }],
    ['diario con operaciones', {...base, track: 'tecnico', diario: DIARIO_E2E}, async p => { await p.click('[data-act=herramientas]'); await p.click('[data-act=diario]'); await p.waitForSelector('.dia-row'); }],
    ['diario con pocas operaciones', {...base, track: 'tecnico', diario: DIARIO_E2E.slice(0, 2)}, async p => { await p.click('[data-act=herramientas]'); await p.click('[data-act=diario]'); await p.waitForSelector('.dia-row'); }],
    ['diario formulario', {...base, track: 'tecnico', diario: DIARIO_E2E}, async p => { await p.click('[data-act=herramientas]'); await p.click('[data-act=diario]'); await p.click('[data-act=dianueva]'); }],
    ['diario formulario con errores', {...base, track: 'tecnico', diario: DIARIO_E2E}, async p => { await p.click('[data-act=herramientas]'); await p.click('[data-act=diario]'); await p.click('[data-act=dianueva]'); await p.click('[data-act=diaguardar]'); await p.waitForSelector('#dErr'); }],
    ['diario cerrar con plan no', {...base, track: 'tecnico', diario: DIARIO_E2E}, async p => { await p.click('[data-act=herramientas]'); await p.click('[data-act=diario]'); await p.click('[data-act=diaeditar][data-cerrar]'); await p.fill('#d-salida', '22'); await p.click('[data-act=diaplan][data-v=no]'); }],
    ['glosario', {...base, track: 'basico'}, async p => { await p.click('[data-act=glosario]'); }],
    ['cuenta sin sesión', {...base, track: 'tecnico', __sinSesion: true}, async p => { await p.click('#menu-b'); await p.click('#menu-p [data-act=cuenta]'); await p.waitForSelector('#cuenta-email'); }],
    ['cuenta con sesión', {...base, track: 'tecnico'}, async p => { await p.reload(); await p.waitForSelector('#menu-b'); await p.click('#menu-b'); await p.click('#menu-p [data-act=cuenta]'); await p.waitForSelector('[data-act=cuentacerrar]'); }],
    // Modo demo (sin sesión): inicio de quien empieza, inicio con progreso (nodos con candado), fin de la demo, cuenta desde un nodo bloqueado, paso del código y fin de la unidad 2.
    ['demo: inicio nuevo', {legal: 99, intro: '2026-01-01', __sinSesion: true}, async p => { await p.waitForSelector('.demo'); }],
    ['demo: inicio con progreso y candados', {legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', xp: 40, tarjetas: todasTarj, done: {[DEMO.l1]: {acc: 1}}, __sinSesion: true}, async p => { await p.waitForSelector('.node.locked [class*=ico], .node.locked .ico'); }],
    ['demo: inicio con candados en las rutas (plegadas desplegadas)', {legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', xp: 40, tarjetas: todasTarj, done: {[DEMO.l1]: {acc: 1}}, __sinSesion: true}, async p => { await p.locator('.unit.lejos [data-act=unfold]').first().click(); }],
    ['demo: terminada', {legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', xp: 600, tarjetas: todasTarj, done: Object.fromEntries(DEMO.ids.map(i => [i, {acc: 1}])), __sinSesion: true}, async p => { await p.waitForSelector('.demo'); }],
    ['demo: menú abierto', {legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', xp: 40, __sinSesion: true}, async p => { await p.click('#menu-b'); await p.waitForSelector('#menu-p'); }],
    ['demo: cuenta desde un nodo bloqueado', {legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', xp: 40, tarjetas: todasTarj, done: {[DEMO.l1]: {acc: 1}}, __sinSesion: true}, async p => { await p.click(`[data-act=open][data-id=${DEMO.l3}]`, {force: true}); await p.waitForSelector('#cuenta-email'); await p.waitForSelector('.cuenta-aviso'); }],
    ['demo: cuenta, paso del código con aviso de spam', {legal: 99, intro: '2026-01-01', __sinSesion: true}, async p => { await p.click('.demo [data-act=cuenta]'); await p.waitForSelector('#cuenta-email'); await p.fill('#cuenta-email', 'ana@ejemplo.es'); await p.check('#cuenta-edad'); await p.click('[data-act=cuentaenviar]'); await p.waitForSelector('#cuenta-codigo'); }],
    ['demo: fin de la unidad 2', {legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', xp: 500, tarjetas: todasTarj, done: Object.fromEntries(DEMO.ids.filter(i => i !== DEMO.rev2).map(i => [i, {acc: 1}])), __sinSesion: true}, async p => {
      await p.click(`[data-act=open][data-id=${DEMO.rev2}]`);
      for (let k = 0; k < 14 && !(await p.locator('.res').count()); k++) { await responder(p); await p.click('[data-act=next]'); }
      for (let k = 0; k < 3 && !(await p.locator('.unidadfin').count()); k++) await p.click('.res .btn.primary');
      await p.waitForSelector('.unidadfin [data-act=cuenta]');
    }],
    ['privacidad', {...base, track: 'basico'}, async p => { await p.click('[data-act=privacidad]'); }],
    ['aviso legal en lectura', {...base, track: 'basico'}, async p => { await p.click('[data-act=legal]'); }],
    ['guía con figura', {...base, track: 'tecnico'}, async p => { await p.click('[data-act=guia][data-id=velas]'); }],
    ['inicio con teoría pendiente en Hoy', {...base, track: 'basico', xp: 50, guias: {}}, null],
    ['inicio con teoría leída', {...base, track: 'basico', xp: 50, leidas: Object.fromEntries(units.filter(u => u.guia).map(u => [u.id, '2026-01-01']))}, null],
    ['guía última tarjeta con XP', {...base, tarjetas: {}, xp: 50, track: 'basico'}, async p => { await p.click('[data-act=guia][data-id=acciones]'); while (!(await p.locator('.gleida').count())) await p.click('.guia [data-act=guianext]'); }],
    ['inicio con aviso de copia', {__sinCuentas: true, ...base, track: 'basico', objetivo: 'basico', xp: 60, done: {zz0: {acc: 1}, zz1: {acc: 1}, zz2: {acc: 1}}, leidas: Object.fromEntries(units.map(u => [u.id, '2026-01-01']))}, async p => {  // sin reto ni teoría: «Hoy» de menos de 3 filas, que es cuando sale el aviso
      if (!(await p.locator('.respaldo-fila').count())) throw new Error('no sale el aviso de copia');
      if (!(await p.locator('.hoy-row.cont .btn.primary').count())) throw new Error('«Continuar» no es el botón principal del inicio');
      const n = await p.locator('.btn.primary:visible').count();
      if (n !== 1) throw new Error('el inicio con aviso de copia tiene ' + n + ' botones principales visibles, no 1');
    }],
    ['resultado con siguiente lección', {...base, track: 'basico', objetivo: 'basico'}, async p => {
      await p.click('[data-act=open][data-id=ba1]');
      for (let k = 0; k < 14 && !(await p.locator('.res').count()); k++) { await responder(p); await p.click('[data-act=next]'); }
      if (!(await p.locator('.res [data-act=siguiente]').count())) throw new Error('el resultado no ofrece «Siguiente lección»');
    }],
    // Rango Plus está desactivado en producción: la vista se abre con la API del módulo (misma instancia que usa la página).
    ['rango plus', {...base, track: 'basico'}, async p => { await p.evaluate(async () => { (await import('./src/app.js')).api.openPlus(); }); }],
    ['test de nivel', {legal: 99, track: 'basico', done: {}, srs: {}, objetivo: 'basico'}, async p => { await p.click('[data-act=test]'); }],
  ];
  const resumen = {};
  for (const scheme of ['light', 'dark']) for (const [nom, st, ir] of pantallas) {
    // Sin animaciones: axe mediría el contraste a mitad de un fundido, no el estado final.
    // __sinSesion: sin sesión (modo demo o cuenta sin conectar). __sinCuentas: como en github.io, donde las cuentas están desactivadas (sin demo ni candados).
    const {__sinSesion, __sinCuentas, ...estado} = st;
    const p = await b.newPage({viewport: {width: 390, height: 844}, colorScheme: scheme, reducedMotion: 'reduce', bypassCSP: true, sinSesion: !!(__sinSesion || __sinCuentas)});
    if (__sinCuentas) await p.route('**/src/config.js', async r => { const resp = await r.fetch(); await r.fulfill({response: resp, body: (await resp.text()).replace(/export const SUPABASE_URL='[^']*';/, "export const SUPABASE_URL='';")}); });
    await p.goto(url);
    await p.evaluate(s => { localStorage.clear(); if (Object.keys(s).length) localStorage.setItem('rango.v1', JSON.stringify(s)); }, estado);
    // Esperar al h1 de la pantalla y no a cualquier nodo: la pantalla de carga estática ya ocupa #app y axe la auditaría a ella.
    await p.reload(); await p.waitForSelector('#app h1'); await p.waitForSelector('html[data-extras]', {state: 'attached'});  // lo diferido (semana, mercado, ramas, casos) llega tras el primer pintado
    if (ir) { await ir(p); await p.waitForSelector('#app h1'); }
    await p.addScriptTag({content: AXE});
    const r = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']})).violations.map(v => ({id: v.id, help: v.help, ej: v.nodes[0].target.join(' ')})));
    for (const v of r) (resumen[v.id] = resumen[v.id] || {help: v.help, donde: [], ej: v.ej}).donde.push(`${nom} (${scheme})`);
    await p.close();
  }
  // Página de presentación (independiente de la app).
  for (const scheme of ['light', 'dark']) {
    const p = await b.newPage({viewport: {width: 390, height: 844}, colorScheme: scheme, bypassCSP: true});
    await p.goto(url + 'bienvenida.html'); await p.waitForSelector('h1'); await p.addScriptTag({content: AXE});
    const r = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']})).violations.map(v => ({id: v.id, help: v.help, ej: v.nodes[0].target.join(' ')})));
    for (const v of r) (resumen[v.id] = resumen[v.id] || {help: v.help, donde: [], ej: v.ej}).donde.push(`bienvenida (${scheme})`);
    await p.close();
  }
  const ks = Object.keys(resumen);
  for (const k of ks) console.log(`  ${k}: ${resumen[k].help}\n    en: ${resumen[k].donde.join(', ')}\n    ej: ${resumen[k].ej}`);
  console.log(ks.length ? `  ${ks.length} incidencias de accesibilidad` : '  accesibilidad: sin incidencias');
  return ks.length;
}

// Aviso de base: al elegir una ruta avanzada sin Básico, el inicio ofrece repasar unidades de Básico (enlaces secundarios y «Ahora no»), con axe en claro y oscuro.
async function avisoBase(b, url, dir) {
  const errs = [];
  let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { console.log('  axe-core no instalado: se omite la auditoría'); }
  const sd = dir ? path.join(dir, 'ux', 'base') : null; if (sd) fs.mkdirSync(sd, {recursive: true});
  for (const [nom, vp, esq] of [['m-light', {width: 390, height: 844}, 'light'], ['m-dark', {width: 390, height: 844}, 'dark'], ['d-light', {width: 1280, height: 900}, 'light'], ['d-dark', {width: 1280, height: 900}, 'dark']]) {
    const p = await b.newPage({viewport: vp, colorScheme: esq, reducedMotion: 'reduce', bypassCSP: true});
    p.on('pageerror', e => errs.push(nom + ': error de página: ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(nom + ': ' + m.text()));
    // all: true (Desbloquear todo): con ABIERTO=false la ruta cerrada muestra el aviso de ruta cerrada en vez del de base.
    await p.goto(url); await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, intro: '2026-01-01', objetivo: 'tecnico', track: 'tecnico', all: true}))); await p.reload();
    await p.waitForSelector('.test.base'); await p.waitForSelector('html[data-extras]', {state: 'attached'});
    const botones = await p.locator('.test.base [data-act=baseunidad]').evaluateAll(l => l.map(e => ({t: e.textContent.trim(), c: e.className, h: e.getBoundingClientRect().height})));
    if (botones.length !== 3 || !botones.every(x => /btn line/.test(x.c) && !/primary/.test(x.c) && x.h >= 44)) errs.push(nom + ': tres enlaces secundarios de 44 px: ' + JSON.stringify(botones));
    if (!botones.some(x => x.t === 'Las cuentas que vas a usar')) errs.push(nom + ': falta «Las cuentas que vas a usar»');
    if ((await p.locator('.test').count()) !== 1 || await p.locator('.gate, .objetivo').count()) errs.push(nom + ': debe haber un único aviso');
    if (await p.locator('.test.base .btn.primary').count()) errs.push(nom + ': el aviso no debe tener botón principal');
    if (sd) await p.screenshot({path: `${sd}/${nom}.png`});
    if (AXE) { await p.addScriptTag({content: AXE});
      const r = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']})).violations.map(v => ({id: v.id, help: v.help, ej: v.nodes[0].target.join(' ')})));
      for (const v of r) errs.push(`${nom}: axe ${v.id} (${v.help}) en ${v.ej}`); }
    // El enlace abre la primera lección de la unidad de Básico.
    await p.click('.test.base [data-act=baseunidad]:has-text("Las cuentas que vas a usar")'); await p.waitForSelector('.lesson, .guia');
    if (!(await p.locator('.lesson, .guia').count())) errs.push(nom + ': el enlace no abre la unidad');
    await p.goto(url); await p.waitForSelector('.home');
    if (!(await p.locator('.test.base').count())) errs.push(nom + ': el aviso desaparece sin pulsar «Ahora no»');
    // «Ahora no» lo oculta y no vuelve tras recargar.
    await p.click('.test.base [data-act=nobase]');
    if (await p.locator('.test.base').count()) errs.push(nom + ': «Ahora no» no oculta el aviso');
    await p.reload(); await p.waitForSelector('.home'); await p.waitForSelector('html[data-extras]', {state: 'attached'});
    if (await p.locator('.test.base').count()) errs.push(nom + ': el aviso vuelve tras recargar');
    if (!(await p.locator('.test [data-act=nivel]').count())) errs.push(nom + ': tras cerrarlo debe salir la prueba por unidades');
    await p.close();
  }
  return errs.length ? (console.log(errs.map(e => '  - ' + e).join('\n')), errs.length) : 0;
}

// Entrada rápida (visitas de vídeos cortos): primera pantalla con un solo «Empezar» (acepta el aviso legal) que abre ya la primera lección; «¿Qué quieres
// aprender?» tras la primera lección; enlaces ?ruta=; pantalla de mudanza en github.io (host simulado reescribiendo BETA_HOST al servir config.js) y recuperar
// la copia en la demo y al crear la cuenta. Capturas en dir/… (390 claro y oscuro y escritorio), axe en cada pantalla nueva.
async function entrada(b, url, dir) {
  const errs = [];
  let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { console.log('  axe-core no instalado: se omite la auditoría'); }
  if (dir) fs.mkdirSync(dir, {recursive: true});
  const MODOS_E = [['m-light', {width: 390, height: 844}, 'light'], ['m-dark', {width: 390, height: 844}, 'dark'], ['d-light', {width: 1280, height: 900}, 'light']];
  const hoy = new Date().toLocaleDateString('sv');
  const jugar = async p => { for (let g = 0; g < 14 && !(await p.locator('.res').count());) { if (await p.locator('[data-act=entendido]').count()) { await p.click('[data-act=entendido]'); continue; } g++; await responder(p); await p.click('[data-act=next]'); } };
  const estado = p => p.evaluate(() => JSON.parse(localStorage.getItem('rango.v1') || 'null'));
  const nuevo = async (vp, esq, o = {}) => { const p = await b.newPage({viewport: vp, colorScheme: esq, reducedMotion: 'reduce', bypassCSP: true, sinSesion: true, ...o}); return p; };
  const axe = async (p, tag, donde) => { if (!AXE) return; await p.addScriptTag({content: AXE}); const r = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']})).violations.map(v => v.id + ': ' + v.nodes[0].target.join(' '))); if (r.length) errs.push(`${tag}: axe en ${donde}: ${r.join('; ')}`); };
  const sinDesborde = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const alto = (p, sel) => p.locator(sel).first().evaluate(e => e.getBoundingClientRect().height);
  for (const [tag, vp, esq] of MODOS_E) {
    const err = m => errs.push(tag + ': ' + m);
    const p = await nuevo(vp, esq); const pe = [];
    p.on('pageerror', e => pe.push(e.message)); p.on('console', m => m.type() === 'error' && pe.push(m.text()));
    const cap = async n => { if (dir) { await p.waitForTimeout(250); await p.screenshot({path: `${dir}/${n}-${tag}.png`, fullPage: false}); } };
    // 1. Primera pantalla: h1, un solo principal, línea de aceptación con enlaces de 44 px; nada de contenido ni de guía antes.
    await p.goto(url); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForSelector('[data-act=empezar]');
    if (await p.locator('#app h1').count() !== 1 || !(await p.locator('#app h1').innerText()).includes('Aprende a invertir')) err('la primera pantalla debe tener un h1');
    if (await p.locator('.btn.primary:visible').count() !== 1 || (await p.locator('.btn.primary').innerText()) !== 'Empezar') err('la primera pantalla debe tener «Empezar» como único botón principal');
    if (await p.locator('.node, .objetivo, .intro, [data-act=legalok]').count()) err('la primera pantalla no debe mostrar el camino, el objetivo ni la guía');
    if (!(await p.locator('.acepta').first().innerText()).includes('Al empezar aceptas el aviso legal y la política de privacidad')) err('falta la línea de aceptación');
    await p.waitForTimeout(300);
    for (const a of ['legal', 'privacidad']) if (await alto(p, `.acepta [data-act=${a}]`) < 44) err('el enlace «' + a + '» mide menos de 44 px');
    if (await alto(p, '[data-act=empezar]') < 44) err('«Empezar» mide menos de 44 px');
    if (!(await p.locator('.acepta [data-act=cuenta]').count())) err('falta «¿Ya tienes cuenta? Entrar» para quien vuelve desde otro dispositivo');
    if (await sinDesborde(p)) err('scroll horizontal en la primera pantalla');
    if ((await p.evaluate(() => { const r = document.querySelector('[data-act=empezar]').getBoundingClientRect(); return r.bottom <= innerHeight; })) === false) err('«Empezar» no queda a la vista sin desplazarse');
    if ((await estado(p) || {}).legal) err('no debe contar como aceptado antes de pulsar «Empezar»');
    await cap('bienvenida'); await axe(p, tag, 'la primera pantalla');
    // El aviso legal y la privacidad se leen sin aceptar y «Volver» regresa a la primera pantalla.
    await p.click('.acepta [data-act=legal]'); await p.waitForSelector('.legal h1'); if (!(await p.locator('.legal').innerText()).includes('Titular')) err('el aviso legal no se abre completo');
    await p.click('.legal [data-act=home]'); await p.waitForSelector('[data-act=empezar]');
    await p.click('.acepta [data-act=privacidad]'); await p.waitForSelector('[data-act=privvolver]'); await p.click('[data-act=privvolver]'); await p.waitForSelector('[data-act=empezar]');
    // 2. «Empezar»: acepta el aviso, abre la primera lección de Básico (con su teoría) y no marca objetivo ni guía.
    await p.click('[data-act=empezar]'); await p.waitForSelector('#app h1.q');
    { const st = await estado(p); if (!st || st.legal < 2 || st.objetivo || st.intro) err('«Empezar» debe guardar el aviso aceptado, sin objetivo ni guía vista: ' + JSON.stringify({l: st && st.legal, o: st && st.objetivo, i: st && st.intro})); }
    if (!(await p.locator('[data-act=quit]').count())) err('«Empezar» no abre una lección');
    await jugar(p);
    if (!(await p.locator('text=Lección completada').count())) { err('no se completa la primera lección tras «Empezar»'); await p.close(); continue; }
    // 3. Resultado de la primera lección: un principal que lleva a «¿Qué quieres aprender?» y la siguiente lección como secundaria.
    if (await p.locator('.res .btn.primary').count() !== 1 || !(await p.locator('.res [data-act=rutaelegir].primary').count()) || !(await p.locator('.res [data-act=siguiente].ghost').count())) err('el resultado de la primera lección debe llevar «Continuar» como único principal y «Siguiente lección» secundario');
    await cap('resultado-primera'); await axe(p, tag, 'el resultado de la primera lección');
    await p.click('.res [data-act=rutaelegir]'); await p.waitForSelector('.objetivo');
    if (await p.evaluate(() => scrollY) > 120) err('al elegir ruta, el inicio no debe saltar a la lección actual');
    if (!(await p.locator('.objetivo [data-act=intro]').count())) err('la tarjeta de objetivo no ofrece «¿Cómo funciona Rango?»');
    if (await p.locator('.btn.primary:visible').count() > 1) err('el inicio tras la primera lección tiene más de un botón principal');
    await cap('objetivo-tras-primera'); await axe(p, tag, 'la tarjeta «¿Qué quieres aprender?»');
    await p.click('.objetivo [data-track=basico]'); await p.waitForSelector('#app h1.q');
    { const st = await estado(p); if (!st || st.objetivo !== 'basico') err('«Empezar desde cero» debe guardar el objetivo'); const id0 = lecciones.find(l => l.track === 'basico').id; if (Object.keys(st.done || {}).join() !== id0) err('tras la primera lección solo debe estar hecha la primera'); }
    if (pe.length) err('errores: ' + pe.join(' | '));
    await p.close();
  }
  // 4. Enlaces ?ruta=: usuario nuevo (bienvenida con la ruta y «Empezar»), usuario con progreso (directo), con utm_*, valor desconocido y ruta sin candado en la demo.
  { const p = await nuevo({width: 390, height: 844}, 'light'), Lt = lecciones.filter(l => l.track === 'tecnico');
    await p.goto(url + '?ruta=tecnico&utm_source=tiktok&utm_campaign=lanzamiento'); await p.evaluate(() => localStorage.clear()); await p.goto(url + '?ruta=tecnico&utm_source=tiktok'); await p.waitForSelector('[data-act=empezar]');
    if (!(await p.locator('#app').innerText()).includes('Empiezas por la ruta Técnico.')) errs.push('?ruta: la primera pantalla no nombra la ruta');
    if (await p.evaluate(() => location.search) !== '') errs.push('?ruta: la dirección debe quedar limpia de ruta y utm_*: ' + await p.evaluate(() => location.search));
    if (dir) await p.screenshot({path: `${dir}/ruta-tecnico-bienvenida.png`});
    await p.click('[data-act=empezar]'); await p.waitForSelector('#app h1.q');
    { const st = await estado(p); if (!st || st.track !== 'tecnico' || st.objetivo !== 'tecnico' || st.legal < 2) errs.push('?ruta: «Empezar» debe fijar la ruta técnica, el objetivo y el aviso: ' + JSON.stringify(st && {t: st.track, o: st.objetivo, l: st.legal})); }
    await jugar(p);
    if (!(await p.locator('text=Lección completada').count())) errs.push('?ruta: no se completa la primera lección de Técnico');
    else {  // en demo (sin cuenta): la siguiente lección pide cuenta, que pasa a ser el principal
      if (!(await p.locator('.res [data-act=cuenta].primary').count()) || await p.locator('.res .btn.primary').count() !== 1) errs.push('?ruta (demo): tras la primera lección de Técnico, crear cuenta debe ser el único principal');
      if (dir) await p.screenshot({path: `${dir}/ruta-tecnico-resultado-demo.png`}); await axe(p, 'ruta-tecnico', 'el resultado en la demo');
      await p.click('.res [data-act=home]'); await p.waitForSelector('.home'); if (await p.locator('.objetivo').count()) errs.push('?ruta: quien llegó por enlace no debe ver «¿Qué quieres aprender?»'); }
    await p.close(); }
  { // Con progreso y sesión: entra directo a la primera lección de la ruta del enlace (valores desconocidos, ignorados).
    const p = await b.newPage({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'}), L0 = lecciones.filter(l => l.track === 'cripto')[0];
    await p.goto(url); await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', xp: 60, tarjetas: {}, done: {}}))); await p.goto(url + '?ruta=cripto&utm_medium=video');
    await p.waitForSelector('#app h1.q'); if (await p.evaluate(() => location.search) !== '' || !(await p.locator('[data-act=quit]').count())) errs.push('?ruta (con progreso): debe abrir la primera lección sin dejar parámetros');
    { const st = await estado(p); if (st.track !== 'cripto' || st.objetivo !== 'basico') errs.push('?ruta (con progreso): fija la ruta pero no cambia el objetivo ya elegido'); }
    await p.goto(url + '?ruta=inventada&utm_source=x'); await p.waitForSelector('.home'); if (await p.evaluate(() => location.search) !== '' || await p.locator('[data-act=quit]').count()) errs.push('?ruta desconocida: debe ignorarse, limpiar la dirección y mostrar el inicio');
    await p.close(); }
  // 5. Mudanza desde github.io: el host se simula reescribiendo BETA_HOST al servir config.js. La app no arranca: pantalla de mudanza
  // (con progreso: descarga + enlace) o redirección a getrango.app con la query y el fragmento (la navegación se intercepta, sin red).
  for (const [tag, vp, esq] of MODOS_E) {
    const p = await nuevo(vp, esq, {acceptDownloads: true}); const err = m => errs.push(tag + ' (mudanza): ' + m), destinos = [];
    await p.route('**/src/config.js', async r => { const resp = await r.fetch(); await r.fulfill({response: resp, body: (await resp.text()).replace(/export const BETA_HOST='[^']*';/, "export const BETA_HOST='127.0.0.1';").replace(/export const SUPABASE_URL='[^']*';/, "export const SUPABASE_URL='';")}); });
    await p.route('https://getrango.app/**', r => { destinos.push(r.request().url()); return r.fulfill({status: 200, contentType: 'text/html', body: '<!doctype html><title>destino</title>'}); });
    await p.goto(url + 'manifest.webmanifest'); await p.evaluate(l1 => localStorage.setItem('rango.v1', JSON.stringify({v: 1, legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', xp: 60, tarjetas: {}, done: {[l1]: {acc: 1}}})), DEMO.l1); await p.goto(url + '?ruta=cripto&utm_source=x'); await p.waitForSelector('.mudanza-p');
    const mt = await p.locator('.mudanza-p').innerText();
    if (!mt.includes('Rango está ahora en getrango.app') || !mt.includes('Descargar mi progreso') || !mt.includes('Ir a getrango.app') || !mt.includes('Tu progreso → Recuperar copia')) err('texto de la pantalla: ' + mt);
    if (await p.locator('h1').count() !== 1 || await p.locator('.home, .arranque, .brand').count() || destinos.length) err('con progreso no debe arrancar la app ni redirigir');
    const a = p.locator('.mudanza-p a'); if (await a.count() !== 1 || !/noopener/.test(await a.getAttribute('rel') || '') || await a.getAttribute('href') !== 'https://getrango.app/?ruta=cripto&utm_source=x' || await alto(p, '.mudanza-p a') < 44 || await alto(p, '#descargar') < 44) err('el enlace a getrango.app debe conservar la query, llevar rel=noopener y las dos acciones medir 44 px');
    if (await p.locator('.btn.primary:visible').count() !== 1) err('debe haber un solo botón principal');
    if (await sinDesborde(p)) err('scroll horizontal');
    const [dl] = await Promise.all([p.waitForEvent('download', {timeout: 4000}).catch(() => null), p.click('#descargar')]);
    if (!dl || !/^rango-progreso-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename())) err('«Descargar mi progreso» no descarga la copia');
    else { const j = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8')); if (j.app !== 'rango' || j.estado.xp !== 60 || !j.estado.done[DEMO.l1]) err('la copia descargada no es válida'); }
    if (dir) { await p.waitForTimeout(250); await p.screenshot({path: `${dir}/mudanza-${tag}.png`}); } await axe(p, tag, 'la pantalla de mudanza');
    // Sin progreso: redirección inmediata conservando query y fragmento.
    await p.evaluate(() => localStorage.clear()); await p.goto('about:blank'); await p.goto(url + '?ruta=cripto&utm_source=x#f').catch(() => {}); await p.waitForURL(/getrango\.app/, {timeout: 4000}).catch(() => {});
    if (p.url() !== 'https://getrango.app/?ruta=cripto&utm_source=x#f') err('sin progreso debe redirigir a getrango.app con la query y el fragmento (' + p.url() + ')');
    await p.close(); }
  { // En el host normal no hay aviso de mudanza.
    const p = await b.newPage({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'}); await p.goto(url); await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', xp: 60}))); await p.reload(); await p.waitForSelector('.home');
    if (await p.locator(".mudanza-p").count()) errs.push("la pantalla de mudanza sale fuera de github.io"); await p.close(); }
  // 6. Recuperar la copia de la beta en getrango.app: se puede usar sin cuenta (demo, sin candado) y se conserva al crear la cuenta.
  { const p = await b.newPage({viewport: {width: 390, height: 844}, reducedMotion: 'reduce', acceptDownloads: true, bypassCSP: true, sinSesion: true}), otp = [];
    await p.route('https://*.supabase.co/**', r => r.request().method() === 'GET' ? r.fulfill({status: 200, contentType: 'application/json', body: '[]'}) : r.fulfill({status: 204, body: ''}));
    await p.route('https://*.supabase.co/auth/v1/otp', r => { otp.push(1); return r.fulfill({status: 200, contentType: 'application/json', body: '{}'}); });
    await p.route('https://*.supabase.co/auth/v1/verify', r => r.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({access_token: 'a', refresh_token: 'r', expires_in: 3600, user: {id: '11111111-2222-3333-4444-555555555555', email: 'ana@ejemplo.es'}})}));
    await p.route('https://challenges.cloudflare.com/**', r => r.fulfill({status: 200, contentType: 'application/javascript', body: "window.turnstile={n:0,render(c,o){const id='w'+(++this.n);setTimeout(()=>o.callback&&o.callback('token-falso-'+id),20);return id},reset(id){},remove(id){}};"}));
    await p.goto(url);
    // La copia viene de la beta: se genera con la propia app y se vacía el almacenamiento (otro origen).
    await p.evaluate(l1 => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', xp: 123, tarjetas: {}, done: {[l1]: {acc: 1}}})), DEMO.l1); await p.reload(); await p.waitForSelector('.home');
    const copia = await p.evaluate(async () => (await import('./src/app.js')).api.exportar());
    await p.evaluate(() => { localStorage.clear(); }); await p.reload(); await p.waitForSelector('[data-act=empezar]'); await p.click('[data-act=empezar]'); await p.waitForSelector('#app h1.q'); await p.click('[data-act=quit]'); await p.waitForSelector('.demo');
    if (!(await p.locator('.demo [data-act=stats]').count())) errs.push('recuperar copia: el aviso de demo no enlaza a «Recupera tu copia»');
    await p.click('.demo [data-act=stats]'); await p.waitForSelector('[data-act=importar]');
    if (!(await p.locator('[data-act=importar]').isVisible())) errs.push('recuperar copia: no hay botón en Tu progreso sin cuenta');
    await p.setInputFiles('#imp-file', {name: 'rango-progreso.json', mimeType: 'application/json', buffer: Buffer.from(copia)}); await p.waitForSelector('[data-act=impok]'); await p.click('[data-act=impok]');
    await p.waitForTimeout(200);
    { const st = await estado(p); if (!st || st.xp !== 123 || !st.done[DEMO.l1]) errs.push('recuperar copia: sin cuenta no se ha recuperado el progreso'); }
    if (await p.locator('#cuenta-email').count()) errs.push('recuperar copia: no debe pedir cuenta (candado de la demo)');
    // Al crear la cuenta se conserva (se funde con el servidor, vacío aquí).
    await p.click('[data-act=cuenta]'); await p.waitForSelector('#cuenta-email'); await p.fill('#cuenta-email', 'ana@ejemplo.es'); await p.check('#cuenta-edad'); await p.waitForSelector('[data-act=cuentaenviar]:not([aria-disabled])', {timeout: 4000}).catch(() => {});
    await p.click('[data-act=cuentaenviar]'); await p.waitForSelector('#cuenta-codigo'); await p.fill('#cuenta-codigo', '123456'); await p.click('[data-act=cuentacodigo]'); await p.waitForSelector('[data-act=cuentacerrar]');
    { const st = await estado(p); if (!st || st.xp < 123 || !st.done[DEMO.l1]) errs.push('recuperar copia: al crear la cuenta se pierde el progreso recuperado'); }
    await p.close(); }
  // 7. Reaceptación legal, inicio tras la primera lección (demo y con cuenta), mudanza tras la primera lección y casilla de edad en la cuenta.
  for (const [tag, vp, esq] of MODOS_E) {
    const err = m => errs.push(tag + ' (tras la primera): ' + m), L1 = DEMO.l1, post = {legal: 99, intro: '2026-01-01', diasXp: {}, xp: 20, track: 'basico', tarjetas: todasTarj, done: {[L1]: {acc: 1}}};
    const cap = async (p, n) => { if (dir) { await p.waitForTimeout(250); await p.screenshot({path: `${dir}/${n}-${tag}.png`}); } };
    { const p = await nuevo(vp, esq); await p.goto(url); await p.evaluate(l => localStorage.setItem('rango.v1', JSON.stringify({legal: 1, track: 'tecnico', xp: 50, done: {[l]: {acc: 1}}})), L1); await p.reload(); await p.waitForSelector('[data-act=legalok]');
      if (await p.locator('[data-act=empezar]').count()) err('reaceptación: no debe salir la bienvenida de usuario nuevo');
      await cap(p, 'reaceptacion-legal'); await axe(p, tag, 'la reaceptación legal'); await p.click('[data-act=legalok]'); await p.waitForSelector('.home');
      { const st = await estado(p); if (st.track !== 'tecnico' || st.legal < 2) err('reaceptación: no debe cambiar la ruta'); } if (await p.locator('[data-act=quit]').count()) err('reaceptación: no debe abrir lecciones'); await p.close(); }
    for (const [nom, o] of [['demo', {}], ['cuenta', {sinSesion: false}]]) {
      const p = await nuevo(vp, esq, o); await p.goto(url); await p.evaluate(st => localStorage.setItem('rango.v1', JSON.stringify(st)), post); await p.reload(); await p.waitForSelector('.objetivo'); await p.waitForSelector('html[data-extras]', {state: 'attached'});
      if (await p.locator('.demo').count() || await p.locator('.test, .gate, .mudanza').count()) err(nom + ': mientras se elige objetivo no debe haber otro aviso de los de empezar');
      if (!(await p.locator('.hoy-row.cont .btn.primary').count()) && !(await p.locator('.objetivo .btn.primary').count())) err(nom + ': no hay acción principal');
      if (vp.width < 600) { const r = await p.locator('.hoy-row.cont .btn').evaluate(e => e.getBoundingClientRect().bottom).catch(() => null); if (r !== null && r > vp.height) console.log(`  aviso: ${tag} ${nom}: «Continuar» queda a ${Math.round(r)} px (pantalla de ${vp.height})`); }
      await cap(p, 'inicio-tras-primera-' + nom); if (nom === 'demo') await axe(p, tag, 'el inicio tras la primera lección'); await p.close(); }
    { const p = await nuevo(vp, esq); await p.goto(url); await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, intro: '2026-01-01'}))); await p.reload(); await p.waitForSelector('.demo'); await p.click('.demo [data-act=cuenta]'); await p.waitForSelector('#cuenta-email');
      const orden = await p.evaluate(() => { const i = [...document.querySelectorAll('#cuenta-email,#cuenta-edad,[data-act=cuentaenviar]')].map(e => e.id || e.dataset.act); return i.join(); });
      if (orden !== 'cuenta-email,cuenta-edad,cuentaenviar') err('la casilla de edad debe ir tras el correo y antes de «Enviar código»: ' + orden);
      await cap(p, 'cuenta-casilla'); await axe(p, tag, 'la cuenta con la casilla'); await p.close(); }
  }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// Bienvenida (vista «intro») y «Pregúntaselo a una IA».
async function introEIA(b, url, dir) {
  let AXE = null;
  try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { console.log('  axe-core no instalado: se omite la auditoría'); }
  const errs = [], abr = dir ? path.join(dir, 'ux', 'intro') : null; if (abr) fs.mkdirSync(abr, {recursive: true});
  const MODOS_I = [['m-light', {width: 390, height: 844}, 'light'], ['m-dark', {width: 390, height: 844}, 'dark'], ['m-360', {width: 360, height: 740}, 'light'], ['d-light', {width: 1280, height: 900}, 'light'], ['d-dark', {width: 1280, height: 900}, 'dark']];
  const sinDesborde = p => p.evaluate(() => { const r = document.documentElement; const w = r.clientWidth; return [...document.querySelectorAll('#app *')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.right > w + 1 || b.left < -1); }).map(e => e.tagName + '.' + e.className).slice(0, 3).concat(r.scrollWidth > w + 1 ? ['scroll horizontal'] : []); });
  for (const [tag, vp, scheme] of MODOS_I) {
    const p = await b.newPage({viewport: vp, colorScheme: scheme, reducedMotion: 'no-preference', bypassCSP: true, hasTouch: vp.width < 600}); const pe = [];
    p.on('pageerror', e => pe.push(e.message)); p.on('console', m => m.type() === 'error' && pe.push(m.text()));
    // La guía ya no se impone: tras la primera lección, la tarjeta «¿Qué quieres aprender?» la ofrece («¿Cómo funciona Rango?», opcional).
    await p.goto(url); await p.evaluate(l1 => { localStorage.clear(); localStorage.setItem('rango.v1', JSON.stringify({legal: 99, intro: '', diasXp: {}, xp: 20, track: 'basico', done: {[l1]: {acc: 1}}})); }, DEMO.l1); await p.reload();
    await p.waitForSelector('.objetivo');
    if (await p.locator('.intro').count()) errs.push(tag + ': la guía de cuatro tarjetas no debe imponerse');
    await p.click('.objetivo [data-act=intro]'); await p.waitForSelector('.intro h1');
    if (await p.locator('.intro .x').count() !== 1) errs.push(tag + ': la guía opcional debe poder cerrarse con la X');
    for (let i = 1; i <= 4; i++) {
      const h1 = await p.locator('.intro h1').count(), pos = (await p.locator('.intro .kind').innerText()).trim();
      if (h1 !== 1 || pos !== `${i} de 4`) errs.push(`${tag}: tarjeta ${i}: h1=${h1}, posición «${pos}»`);
      if ((await p.locator('.intro [role=progressbar]').getAttribute('aria-valuenow')) !== String(i)) errs.push(tag + ': el progreso no marca la tarjeta ' + i);
      if (i < 4 && (await p.locator('.intro .btn.primary').count()) !== 1) errs.push(tag + ': debe haber un único botón principal');
      if (i === 4 && (await p.locator('.intro .btn.primary').innerText()) !== 'Empezar') errs.push(tag + ': la última tarjeta no tiene «Empezar»');
      await p.waitForTimeout(350);  // fin de la entrada animada (axe y capturas miden el estado final)
      const d = await sinDesborde(p); if (d.length) errs.push(`${tag}: tarjeta ${i} se sale de la pantalla: ${d.join(', ')}`);
      { const bs = await p.locator('.intro .gnav .btn').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); return {w: r.width, l: r.left, r: r.right}; }));
        if (bs.length === 2 && Math.abs(bs[0].w - bs[1].w) > 1.5) errs.push(`${tag}: tarjeta ${i}: «Anterior» y el principal no miden lo mismo (${bs.map(x => Math.round(x.w))})`);
        if (bs.some(x => x.l < 6 || x.r > vp.width - 6)) errs.push(`${tag}: tarjeta ${i}: los botones no dejan margen para el anillo de foco`); }
      const svg = await p.locator('.intro .dibujo svg').boundingBox(); if (!svg || svg.height < 60) errs.push(`${tag}: el dibujo de la tarjeta ${i} es demasiado pequeño`);
      if (abr && !tag.startsWith('d')) await p.screenshot({path: `${abr}/${tag}-${i}.png`, fullPage: true});
      else if (abr) await p.screenshot({path: `${abr}/${tag}-${i}.png`});
      if (AXE) {
        await p.addScriptTag({content: AXE});
        const r = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']})).violations.map(v => v.id + ': ' + v.nodes[0].target.join(' ')));
        if (r.length) errs.push(`${tag}: axe en la tarjeta ${i}: ${r.join('; ')}`);
      }
      if (i < 4) { if (i === 1) { await p.keyboard.press('ArrowLeft'); if ((await p.locator('.intro .kind').innerText()).trim() !== '1 de 4') errs.push(tag + ': la flecha izquierda en la primera tarjeta mueve'); } await p.keyboard.press(i % 2 ? 'ArrowRight' : 'Enter'); if (i % 2 === 0 && (await p.locator('.intro .kind').innerText()).trim() === `${i + 1} de 4`) {} else if (i % 2 === 0) await p.click('[data-act=intronext]'); }
    }
    if (vp.width < 600) {  // deslizar el dedo
      const desliza = dx => p.evaluate(dx => { const el = document.querySelector('.intro .qwrap'), o = {pointerType: 'touch', bubbles: true, clientY: 300}; el.dispatchEvent(new PointerEvent('pointerdown', {...o, clientX: 200})); el.dispatchEvent(new PointerEvent('pointerup', {...o, clientX: 200 + dx})); }, dx);
      await desliza(120); if ((await p.locator('.intro .kind').innerText()).trim() !== '3 de 4') errs.push(tag + ': deslizar a la derecha no vuelve a la tarjeta anterior');
      await desliza(-120); if ((await p.locator('.intro .kind').innerText()).trim() !== '4 de 4') errs.push(tag + ': deslizar a la izquierda no avanza');
    }
    await p.click('.intro .btn.primary'); await p.waitForSelector('.home');
    if (!(await p.locator('[data-act=objetivo]').count()) || await p.locator('.objetivo [data-act=intro]').count()) errs.push(tag + ': tras «Empezar» debe verse el inicio con la elección de objetivo y sin ofrecer la guía otra vez');
    const fecha = await p.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')).intro);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) errs.push(tag + ': «Empezar» no guarda la fecha');
    await p.reload(); await p.waitForSelector('.home'); if (await p.locator('.intro').count()) errs.push(tag + ': la bienvenida vuelve a salir tras verla');
    if (pe.length) errs.push(tag + ': errores: ' + pe.join(' | '));
    await p.close();
  }
  // Cerrar la guía con la X (saltarla) guarda la fecha y lleva al inicio.
  { const p = await b.newPage({viewport: {width: 390, height: 844}}); await p.goto(url); await p.evaluate(l1 => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, intro: '', diasXp: {}, xp: 20, track: 'basico', done: {[l1]: {acc: 1}}})), DEMO.l1); await p.reload();
    await p.waitForSelector('.objetivo [data-act=intro]'); await p.click('.objetivo [data-act=intro]'); await p.waitForSelector('.intro h1'); await p.click('.intro .x'); await p.waitForSelector('.home');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(await p.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')).intro))) errs.push('cerrar la guía no guarda la fecha');
    await p.close(); }
  // Un estado con XP o lecciones y sin la clave `intro` no la ve (usuarios que ya usaban la app).
  for (const st of [{legal: 99, xp: 120, track: 'basico', done: {}}, {legal: 99, track: 'basico', done: {ba1: {acc: 1}}}]) {
    const p = await b.newPage({viewport: {width: 390, height: 844}}); await p.goto(url); await p.evaluate(s => localStorage.setItem('rango.v1', JSON.stringify(s)), st); await p.reload();
    await p.waitForSelector('.home, .intro'); if (await p.locator('.intro').count()) errs.push('un estado con progreso sin «intro» ve la bienvenida: ' + JSON.stringify(st));
    await p.close(); }
  // Herramientas: «Cómo funciona Rango» abre la bienvenida en modo consulta y «Empezar» y la X regresan a Herramientas.
  { const p = await b.newPage({viewport: {width: 390, height: 844}, colorScheme: 'light', bypassCSP: true}); await p.goto(url);
    await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, xp: 50, track: 'basico', objetivo: 'basico', placement: {skipped: true}, intro: '2026-01-01'}))); await p.reload(); await p.waitForSelector('.home');
    await p.click('[data-act=herramientas]'); await p.waitForSelector('[data-act=intro]'); await p.click('[data-act=intro]'); await p.waitForSelector('.intro h1');
    if (await p.locator('.intro-saltar').count() || !(await p.locator('.intro .x').count())) errs.push('consulta: debe llevar la X y no «Saltar»');
    if (AXE) { await p.waitForTimeout(400); await p.addScriptTag({content: AXE}); const r = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']})).violations.map(v => v.id + ': ' + v.nodes[0].target.join(' '))); if (r.length) errs.push('axe en la consulta: ' + r.join('; ')); }
    await p.click('.intro .x'); await p.waitForSelector('[data-act=intro]');
    await p.click('[data-act=intro]'); for (let i = 0; i < 3; i++) await p.click('[data-act=intronext]'); await p.click('.intro .btn.primary'); await p.waitForSelector('[data-act=intro]');
    if (!(await p.locator('h1').innerText()).includes('Herramientas')) errs.push('consulta: «Empezar» no vuelve a Herramientas');
    await p.close(); }

  // «Pregúntaselo a una IA»: en la lección (antes y después de responder), en la tarjeta «Idea nueva» y en la guía.
  const base = {legal: 99, all: true, skipBasics: true, track: 'basico', done: {}, srs: {}, placement: {skipped: true}};
  const Lc = lecciones.find(l => l.track === 'basico'), U1 = units.find(u => u.id === (units.find(u => (u.lessons || []).some(l => l.id === Lc.id)).id));
  const permisos = async p => p.context().grantPermissions(['clipboard-read', 'clipboard-write'], {origin: new URL(url).origin});
  const leer = p => p.evaluate(() => navigator.clipboard.readText());
  for (const scheme of ['light', 'dark']) {
    const p = await b.newPage({viewport: {width: 390, height: 844}, colorScheme: scheme, bypassCSP: true}); await permisos(p); await p.goto(url);
    await p.evaluate(s => localStorage.setItem('rango.v1', JSON.stringify(s)), {...base, tarjetas: todasTarj}); await p.reload(); await p.waitForSelector('.home');
    await p.click(`[data-act=open][data-id="${Lc.id}"]`); await p.waitForSelector('#app h1.q');
    // Antes de responder: el enlace existe, copia sin tocar nada y avisa.
    if (!(await p.locator('.lesson [data-act=preguntaia]').count())) errs.push(scheme + ': falta «Pregúntaselo a una IA» antes de responder');
    const vidas0 = await p.locator('.heart.on').count(), opt = p.locator('.opts .opt').first(), esChoice = await opt.count();
    if (esChoice) await opt.click();
    await p.click('.lesson [data-act=preguntaia]'); await p.waitForSelector('#toast:not([hidden])');
    if (!(await p.locator('#toast').innerText()).startsWith('Copiado: pégalo en tu asistente de IA')) errs.push(scheme + ': el aviso de copiado no sale: ' + await p.locator('#toast').innerText());
    const c1 = await leer(p); if (!c1.includes('solo pistas paso a paso') || !c1.endsWith('Mi duda: ') || /Respuesta correcta|<|data-act/.test(c1)) errs.push(scheme + ': texto copiado antes de responder incorrecto: ' + c1.slice(0, 160));
    if ((await p.locator('.heart.on').count()) !== vidas0 || (esChoice && !(await p.locator('.opts .opt.sel').count()))) errs.push(scheme + ': copiar quita vidas o pierde la selección');
    if (await p.locator('[data-act=next]').count()) errs.push(scheme + ': copiar no debe comprobar la respuesta');
    if (scheme === 'light' && abr) await p.screenshot({path: `${abr}/ia-antes-m-light.png`, fullPage: true});
    // Tras responder: junto a «¿Ves un error?».
    const ex = await responder(p);
    if (!(await p.locator('.fb [data-act=preguntaia]').count()) || !(await p.locator('.fb [data-act=reportar]').count())) errs.push(scheme + ': la explicación no lleva los dos enlaces');
    await p.click('.fb [data-act=preguntaia]'); await p.waitForTimeout(100);
    const c2 = await leer(p); if (!c2.includes('Respuesta correcta: ') || !c2.includes('Explicación de la app: ') || !c2.includes('Explícamelo paso a paso') || /<|data-act/.test(c2)) errs.push(scheme + ': texto copiado tras responder incorrecto: ' + c2.slice(0, 160));
    if (!(await p.locator('.fb').count()) || !(await p.locator('[data-act=next]').count())) errs.push(scheme + ': copiar tras responder cambia la pantalla');
    if (scheme === 'light' && abr) await p.screenshot({path: `${abr}/ia-despues-m-light.png`, fullPage: true});
    if (AXE) { await p.addScriptTag({content: AXE}); const r = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']})).violations.map(v => v.id + ': ' + v.nodes[0].target.join(' '))); if (r.length) errs.push(scheme + ': axe en la explicación: ' + r.join('; ')); }
    await p.close();
  }
  // Tarjeta «Idea nueva» de una lección y tarjeta de la guía (misma pareja de enlaces).
  { const p = await b.newPage({viewport: {width: 390, height: 844}, bypassCSP: true}); await permisos(p); await p.goto(url);
    await p.evaluate(s => localStorage.setItem('rango.v1', JSON.stringify(s)), {...base, tarjetas: {}}); await p.reload(); await p.waitForSelector('.home');
    await p.click(`[data-act=open][data-id="${Lc.id}"]`); await p.waitForSelector('[data-act=entendido], .lesson [data-act=check]');
    if (await p.locator('[data-act=entendido]').count()) {
      if (!(await p.locator('.qwrap [data-act=preguntaia]').count()) || !(await p.locator('.qwrap [data-act=reportar]').count())) errs.push('la tarjeta «Idea nueva» no lleva los dos enlaces');
      await p.click('.qwrap [data-act=preguntaia]'); await p.waitForTimeout(100);
      const c = await leer(p); if (!c.includes('Explícamelo con otras palabras y un ejemplo cotidiano') || !c.includes('Título: ')) errs.push('texto de la tarjeta «Idea nueva» incorrecto: ' + c.slice(0, 120));
      if (!(await p.locator('[data-act=entendido]').count())) errs.push('copiar en la tarjeta «Idea nueva» cambia la pantalla');
      if (abr) await p.screenshot({path: `${abr}/ia-idea-nueva-m-light.png`, fullPage: true});
    } else errs.push('la primera lección de Básico no intercala tarjetas');
    await p.close(); }
  { const p = await b.newPage({viewport: {width: 360, height: 740}, bypassCSP: true}); await permisos(p); await p.goto(url);
    await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, skipBasics: true, track: 'tecnico', xp: 50}))); await p.reload(); await p.click('[data-act=guia][data-id=velas]'); await p.waitForSelector('.guia h1');
    if (!(await p.locator('.guia [data-act=preguntaia]').count()) || !(await p.locator('.guia [data-act=reportar]').count())) errs.push('la tarjeta de la guía no lleva los dos enlaces');
    await p.click('.guia [data-act=preguntaia]'); await p.waitForTimeout(100);
    const c = await leer(p); if (!c.includes('Explícamelo con otras palabras')) errs.push('texto de la guía incorrecto: ' + c.slice(0, 120));
    if (!(await p.locator('.guia h1').count())) errs.push('copiar en la guía cambia la pantalla');
    const d = await sinDesborde(p); if (d.length) errs.push('la guía a 360 px se sale: ' + d.join(', '));
    await p.close(); }
  // Tras comprobar, el foco va a «Continuar»; un Enter mantenido (repetición) no salta la explicación; los utm_* se quitan de la dirección.
  { const p = await b.newPage({viewport: {width: 390, height: 844}, bypassCSP: true}); await p.goto(url);
    await p.evaluate(s => localStorage.setItem('rango.v1', JSON.stringify(s)), {...base, track: 'basico'}); await p.reload(); await p.waitForSelector('.home');
    await p.click('[data-act=open][data-id=ba1]'); await p.waitForSelector('[data-act=entendido], .lesson [data-act=check]');
    for (let g = 0; g < 6 && await p.locator('[data-act=entendido]').count(); g++) { await p.click('[data-act=entendido]'); await p.waitForTimeout(50); }
    await p.waitForSelector('#app h1.q'); await responder(p);
    if (!(await p.evaluate(() => document.activeElement && document.activeElement.matches('.fb [data-act=next]')))) errs.push('tras comprobar, el foco no está en «Continuar» de la explicación');
    await p.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', repeat: true, bubbles: true, cancelable: true})));
    await p.waitForTimeout(100);
    if (!(await p.locator('.fb').count())) errs.push('un Enter mantenido (repeat) salta la explicación');
    await p.goto(url + '?utm_source=x&utm_medium=y'); await p.waitForSelector('#app h1');
    if (await p.evaluate(() => /utm_/.test(location.search))) errs.push('la app deja los utm_* en la dirección');
    await p.close(); }
  // No se ofrece antes de responder en el reto del día ni en el test de nivel (sí tras responder).
  { const p = await b.newPage({viewport: {width: 390, height: 844}, bypassCSP: true}); await p.goto(url);
    await p.evaluate(s => localStorage.setItem('rango.v1', JSON.stringify(s)), {...base, xp: 340, done: Object.fromEntries(lecciones.filter(l => l.track === 'basico').slice(0, 12).map(l => [l.id, {acc: 1}])), tarjetas: todasTarj}); await p.reload(); await p.waitForSelector('.home');
    if (await p.locator('[data-act=reto]').count()) { await p.click('[data-act=reto]'); await p.waitForSelector('#app h1.q'); if (await p.locator('[data-act=preguntaia]').count()) errs.push('el reto del día ofrece «Pregúntaselo a una IA» antes de responder'); await responder(p); if (!(await p.locator('.fb [data-act=preguntaia]').count())) errs.push('el reto del día no lo ofrece tras responder'); }
    await p.close(); }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// Menú de la cabecera: se abre con el foco en la primera opción, Escape lo cierra y devuelve el foco, y navega a Herramientas.
async function menu(b, url, dir) {
  const errs = [];
  for (const [nom, vp, esq] of [['m-light', {width: 390, height: 844}, 'light'], ['m-dark', {width: 390, height: 844}, 'dark'], ['d-light', {width: 1280, height: 900}, 'light'], ['d-dark', {width: 1280, height: 900}, 'dark']]) {
    const p = await b.newPage({viewport: vp, colorScheme: esq});
    await p.goto(url);
    await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, skipBasics: true, track: 'tecnico', objetivo: 'tecnico', xp: 50})));
    await p.reload(); await p.waitForSelector('#menu-b');
    await p.click('#menu-b'); await p.waitForSelector('#menu-p');
    if (await p.getAttribute('#menu-b', 'aria-expanded') !== 'true') errs.push(nom + ': aria-expanded no pasa a true');
    if (!(await p.evaluate(() => document.activeElement === document.querySelector('#menu-p button')))) errs.push(nom + ': el foco no va a la primera opción');
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) errs.push(nom + ': scroll horizontal con el menú abierto');
    if (dir) { await p.waitForTimeout(300); await p.screenshot({path: `${dir}/menu-${nom}.png`}); }
    await p.keyboard.press('Tab');
    if (!(await p.evaluate(() => document.activeElement.closest('#menu-p')))) errs.push(nom + ': Tab no recorre las opciones');
    await p.keyboard.press('Escape');
    if (await p.locator('#menu-p').count() || !(await p.evaluate(() => document.activeElement === document.querySelector('#menu-b')))) errs.push(nom + ': Escape no cierra y devuelve el foco');
    await p.click('#menu-b'); await p.mouse.click(5, 600);
    if (await p.locator('#menu-p').count()) errs.push(nom + ': el clic fuera no cierra el menú');
    await p.click('#menu-b'); await p.click('#menu-p [data-act=herramientas]'); await p.waitForSelector('#app h1');
    if (!(await p.locator('[data-act=rapida]').count())) errs.push(nom + ': el menú no lleva a Herramientas');
    await p.close();
  }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// Cuenta: pantalla propia, con entradas explícitas (menú, inicio de quien empieza, Estadísticas) y el flujo del código contra un Supabase simulado.
async function cuenta(b, url, dir) {
  const errs = [], UID = '11111111-2222-3333-4444-555555555555';
  if (dir) fs.mkdirSync(dir, {recursive: true});
  for (const [nom, vp, esq] of [['m-light', {width: 390, height: 844}, 'light'], ['m-dark', {width: 390, height: 844}, 'dark'], ['d-light', {width: 1280, height: 900}, 'light'], ['d-dark', {width: 1280, height: 900}, 'dark']]) {
    const p = await b.newPage({viewport: vp, colorScheme: esq, sinSesion: true});
    const otp = [];
    await p.route('https://*.supabase.co/**', r => {
      const u = r.request().url(), m = r.request().method();
      if (u.includes('/auth/v1/otp')) { otp.push(r.request().postData()); return r.fulfill({status: 200, contentType: 'application/json', body: '{}'}); }
      if (u.includes('/auth/v1/verify')) return r.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({access_token: 'a', refresh_token: 'r', expires_in: 3600, user: {id: UID, email: 'ana@ejemplo.es'}})});
      if (u.includes('/auth/v1/logout')) return r.fulfill({status: 204, body: ''});
      if (m === 'GET') return r.fulfill({status: 200, contentType: 'application/json', body: '[]'});
      return r.fulfill({status: 204, body: ''});
    });
    await p.goto(url);
    // 1. Quien empieza (modo demo): «¿Ya tienes cuenta? Entrar» en el aviso de demo, sin competir con el botón principal.
    await p.evaluate(() => localStorage.clear());
    await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, intro: '2026-01-01'})));
    await p.reload(); await p.waitForSelector('.demo'); await p.waitForSelector('html[data-extras]', {state: 'attached'});
    if (!(await p.locator('.obj-cuenta [data-act=cuenta]').count())) errs.push(nom + ': el inicio nuevo no ofrece «Entrar»');
    if (await p.locator('.obj-cuenta [data-act=cuenta]').evaluate(e => e.getBoundingClientRect().height) < 44) errs.push(nom + ': «Entrar» mide menos de 44 px');
    if (dir) await p.screenshot({path: `${dir}/inicio-${nom}.png`});
    await p.click('.obj-cuenta [data-act=cuenta]'); await p.waitForSelector('#cuenta-email');
    if (!(await p.evaluate(() => document.activeElement && document.activeElement.id === 'cuenta-email'))) errs.push(nom + ': desde el inicio, el correo no queda enfocado');
    await p.click('[data-act=cuentavolver]'); await p.waitForSelector('.demo');
    // 2. Menú → cuenta: h1, un solo botón principal, correo enfocado y CAPTCHA (stub) montado.
    await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, skipBasics: true, track: 'tecnico', objetivo: 'tecnico', xp: 50, intro: '2026-01-01'})));
    await p.reload(); await p.waitForSelector('#menu-b'); await p.waitForSelector('html[data-extras]', {state: 'attached'});
    await p.click('#menu-b'); await p.waitForSelector('#menu-p [data-act=cuenta]');
    if (!(await p.locator('#menu-p [data-act=cuenta]').innerText()).includes('Entrar o crear cuenta')) errs.push(nom + ': falta «Entrar o crear cuenta» en el menú');
    if (dir) { await p.waitForTimeout(300); await p.screenshot({path: `${dir}/menu-${nom}.png`}); }
    await p.click('#menu-p [data-act=cuenta]'); await p.waitForSelector('#cuenta-email'); await p.waitForTimeout(400);
    if (await p.locator('#app h1').count() !== 1 || !(await p.locator('#app h1').innerText()).includes('Crea tu cuenta gratis')) errs.push(nom + ': la cuenta no tiene su h1');
    if (await p.locator('.btn.primary:visible').count() !== 1) errs.push(nom + ': la cuenta debe tener un solo botón principal');
    if (!(await p.evaluate(() => document.activeElement && document.activeElement.id === 'cuenta-email'))) errs.push(nom + ': el correo no queda enfocado');
    if (!(await p.evaluate(() => { const r = document.querySelector('#cuenta-email').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }))) errs.push(nom + ': el correo no queda a la vista');
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) errs.push(nom + ': scroll horizontal en la cuenta');
    await p.waitForSelector('[data-act=cuentaenviar]:not([aria-disabled])', {timeout: 3000}).catch(() => errs.push(nom + ': el CAPTCHA no llega a montarse al enfocar el correo'));
    if (dir) await p.screenshot({path: `${dir}/cuenta-sin-sesion-${nom}.png`});
    // 3. Flujo: correo → código → sesión.
    await p.fill('#cuenta-email', 'ana@ejemplo.es'); await p.check('#cuenta-edad'); await p.click('[data-act=cuentaenviar]'); await p.waitForSelector('#cuenta-codigo');
    if (otp.length !== 1 || !otp[0].includes('ana@ejemplo.es') || !otp[0].includes('token-falso')) errs.push(nom + ': el envío del código no lleva correo y token: ' + otp.join('|'));
    if (!(await p.evaluate(() => document.activeElement && document.activeElement.id === 'cuenta-codigo'))) errs.push(nom + ': el código no queda enfocado');
    if (dir) await p.screenshot({path: `${dir}/cuenta-codigo-${nom}.png`});
    await p.fill('#cuenta-codigo', '123456'); await p.click('[data-act=cuentacodigo]'); await p.waitForSelector('[data-act=cuentacerrar]');
    if (!(await p.locator('.cuenta-vista').innerText()).includes('ana@ejemplo.es')) errs.push(nom + ': con sesión no se ve el correo');
    if (dir) await p.screenshot({path: `${dir}/cuenta-con-sesion-${nom}.png`});
    // 4. Con sesión: el menú dice «Tu cuenta», Estadísticas resume y lleva a la pantalla.
    await p.click('[data-act=cuentavolver]'); await p.waitForSelector('#menu-b'); await p.click('#menu-b');
    if ((await p.locator('#menu-p [data-act=cuenta]').innerText()).trim() !== 'Tu cuenta') errs.push(nom + ': con sesión el menú debe decir «Tu cuenta»');
    await p.click('#menu-p [data-act=stats]'); await p.waitForSelector('.estad');
    if (!(await p.locator('.estad [data-act=cuenta]').count())) errs.push(nom + ': Estadísticas no enlaza a la cuenta');
    if (dir) { await p.locator('.estad [data-act=cuenta]').scrollIntoViewIfNeeded(); await p.screenshot({path: `${dir}/stats-resumen-${nom}.png`}); }
    await p.click('.estad [data-act=cuenta]'); await p.waitForSelector('[data-act=cuentacerrar]');
    await p.click('[data-act=cuentavolver]'); await p.waitForSelector('.estad');
    await p.click('.estad [data-act=cuenta]'); await p.click('[data-act=cuentacerrar]'); await p.waitForSelector('#cuenta-email');
    await p.close();
  }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// Modo demo (sin cuenta): solo las tres primeras unidades de Básico. Quien empieza puede jugar la unidad 1; abrir la unidad 3, otra ruta, el reto,
// el glosario o las herramientas lleva a la cuenta (con su motivo y «volver»); el paso del código avisa del spam; al entrar, el progreso de la demo
// se conserva y todo se abre; al terminar la unidad 2, la pantalla invita a crear la cuenta. Capturas en `dir` (inicio, nodo bloqueado → cuenta, código, fin).
async function demo(b, url, dir) {
  const errs = [], NOEXTRAS = {state: 'attached'};
  if (dir) fs.mkdirSync(dir, {recursive: true});
  const base = {legal: 99, intro: '2026-01-01', objetivo: 'basico', track: 'basico', tarjetas: todasTarj};
  const poner = async (p, st) => { await p.evaluate(s => { localStorage.clear(); localStorage.setItem('rango.v1', JSON.stringify(s)); }, st); await p.reload(); await p.waitForSelector('#app h1'); await p.waitForSelector('html[data-extras]', NOEXTRAS); };
  for (const [nom, vp, esq] of [['m-light', {width: 390, height: 844}, 'light'], ['m-dark', {width: 390, height: 844}, 'dark'], ['d-light', {width: 1280, height: 900}, 'light'], ['d-dark', {width: 1280, height: 900}, 'dark']]) {
    const p = await b.newPage({viewport: vp, colorScheme: esq, sinSesion: true}), otp = [], err = m => errs.push(nom + ': ' + m);
    p.on('pageerror', e => err('error de página: ' + e.message));
    await p.route('https://*.supabase.co/auth/v1/otp', r => { otp.push(r.request().postData()); return r.fulfill({status: 200, contentType: 'application/json', body: '{}'}); });
    let cf = 0;  // peticiones a Cloudflare (Turnstile): solo con intención del usuario, nunca por abrir la cuenta desde un candado
    await p.route('https://challenges.cloudflare.com/**', r => { cf++; return r.fulfill({status: 200, contentType: 'application/javascript', body: "window.turnstile={n:0,render(c,o){const id='w'+(++this.n);setTimeout(()=>o.callback&&o.callback('token-falso-'+id),20);return id},reset(id){},remove(id){}};"}); });
    await p.goto(url);
    const cap = async n => { if (dir) { await p.waitForTimeout(350); await p.screenshot({path: `${dir}/${n}-${nom}.png`}); } };
    const principales = () => p.locator('.btn.primary:visible').count();
    const sinScrollH = async n => { if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) err('scroll horizontal en ' + n); };
    // 1. Usuario nuevo: aviso de demo claro, un solo botón principal (el de empezar), el aviso de cuenta secundario y de 44 px.
    // (Quien llega nuevo pasa antes por la bienvenida; aquí ya aceptó el aviso y aún no ha hecho nada: sin tarjeta de objetivo, con su primera lección como actual.)
    await poner(p, {legal: 99, intro: '2026-01-01', diasXp: {}});  // diasXp vacío: sigue siendo novato (si no, el e2e lo inyecta con tres días viejos)
    await p.waitForSelector('.demo');
    const dt = await p.locator('.demo').innerText();
    if (!dt.includes('Estás en el modo demo: 3 unidades y la primera lección de cada ruta') || !dt.includes('Crea tu cuenta gratis para seguir')) err('el aviso de demo no dice lo esperado: ' + dt);
    if (await p.locator('.objetivo').count() || await p.locator('.node.current').count() !== 1) err('antes de la primera lección no debe salir «¿Qué quieres aprender?» y debe haber una lección actual');
    if (await principales() !== 0 || await p.locator('.demo .btn.primary').count()) err('el inicio de quien aún no ha jugado no debe tener botón principal ámbar salvo la lección actual (' + await principales() + ')');
    if (await p.locator('.demo [data-act=cuenta]').first().evaluate(e => e.getBoundingClientRect().height) < 44) err('«Crear cuenta gratis» mide menos de 44 px');
    if (await p.locator('.tracks button .ico').count() || await p.locator('.tracks button').count() !== 8) err('en la demo el selector de rutas no lleva candado y ofrece las ocho rutas');
    if (!dt.includes('¿Venías de la beta?') || await p.locator('.demo [data-act=stats]').evaluate(e => e.getBoundingClientRect().height) < 44) err('falta «¿Venías de la beta? Recupera tu copia» (o mide menos de 44 px)');
    await sinScrollH('inicio demo'); await cap('inicio-demo');
    // 1b. El botón «Vídeo explicativo» sigue el acceso de la guía: en una unidad bloqueada se ve y, al pulsarlo, pide cuenta (no abre el modal).
    { const u3 = units.filter(u => (u.track || 'tecnico') === 'basico')[3], bt = p.locator(`[data-act=video][data-id="${u3.id}"]`);
      if (await bt.count() !== 1) err('demo: la unidad bloqueada debe mostrar «Vídeo explicativo»');
      else { await bt.click(); await p.waitForSelector('#cuenta-email', {timeout: 3000}).catch(() => err('demo: «Vídeo explicativo» de una unidad bloqueada debe abrir la cuenta')); if (await p.locator('[role=dialog]').count()) err('demo: una unidad bloqueada no debe abrir el vídeo'); }
      await poner(p, {legal: 99, intro: '2026-01-01', diasXp: {}}); await p.waitForSelector('.demo'); }
    // 2. La primera lección de la unidad 1 se juega entera (con sus tarjetas de teoría) y su resultado lleva a «¿Qué quieres aprender?».
    await p.click('.node.current'); await p.waitForSelector('#app h1.q');
    for (let k = 0, g = 0; g < 14 && !(await p.locator('.res').count()); k++) {
      if (await p.locator('[data-act=entendido]').count()) { await p.click('[data-act=entendido]'); continue; }
      g++; await responder(p); await p.click('[data-act=next]');
    }
    if (!(await p.locator('text=Lección completada').count())) err('no se puede jugar la primera lección de la unidad 1 sin cuenta');
    if (await p.locator('.res .btn.primary').count() !== 1 || !(await p.locator('.res [data-act=rutaelegir].primary').count()) || !(await p.locator('.res [data-act=siguiente].ghost').count())) err('el resultado de la primera lección debe llevar «Continuar» (elegir ruta) como único principal y «Siguiente lección» secundario');
    await cap('resultado-primera-leccion');
    await p.click('.res [data-act=rutaelegir]'); await p.waitForSelector('.objetivo');
    if (await p.locator('.objetivo [data-track=basico]').count() !== 1) err('falta «Empezar desde cero»');
    if (await p.locator('.objetivo [data-act=itinerarios]').count()) err('la tarjeta de objetivo ofrece el itinerario guiado sin cuenta');
    if (await p.locator('.objetivo .ico, #obj-mas .ico').count()) err('en la demo las rutas del objetivo ya no llevan candado');
    await cap('objetivo-tras-primera');
    // 3. Con progreso: «Continuar» es el principal; el aviso de cuenta, secundario; las unidades fuera de la demo, con candado.
    await poner(p, {...base, xp: 40, done: {[DEMO.l1]: {acc: 1}}});
    if (await principales() !== 1 || !(await p.locator('.hoy-row.cont .btn.primary').count())) err('con progreso, «Continuar» debe ser el único botón principal (' + await principales() + ')');
    if (await p.locator('.demo [data-act=cuenta]').count() < 1 || await p.locator('.hoy-row.srs, .hoy-row.merc, .hoy-row.rapida, .rama-fila').count() || await p.locator('.hoy-row.reto').count() !== 1 || await p.locator('.hoy-row.reto .btn.primary').count()) err('«Hoy» debe ocultar repaso, Mercado, práctica y casos en la demo y mostrar el reto del día (secundario)');
    if (!(await p.locator(`.node.locked[data-id=${DEMO.l3}]`).count()) || await p.locator(`.node[data-id=${DEMO.l3}]`).getAttribute('aria-disabled') !== 'true' || !(await p.locator(`.node[data-id=${DEMO.l3}]`).getAttribute('aria-label')).includes('requiere cuenta')) err('el nodo de la unidad 3 debe verse bloqueado y decir que requiere cuenta');
    if (await p.locator(`.node[data-id=${DEMO.l1}]`).count() !== 1 || await p.locator('.node.current, .node.rebote').count() !== 1) err('en la demo debe quedar una sola lección actual');
    if (await p.locator('.tracks button .ico').count()) err('ninguna ruta debe llevar candado en la demo');
    if (await p.locator('.unit.lejos [data-act=guia], .unit [data-act=guia][data-id=' + DEMO.u3.id + ']').count()) err('una unidad bloqueada ofrece su guía');
    await cap('inicio-demo-progreso');
    // 4. Un nodo bloqueado lleva a la cuenta (motivo visible, correo enfocado, h1 único, un principal) y «volver» regresa al inicio.
    const y0 = await p.evaluate(() => scrollY);
    await p.locator(`.node[data-id=${DEMO.l3}]`).scrollIntoViewIfNeeded(); await p.click(`.node[data-id=${DEMO.l3}]`, {force: true}); await p.waitForSelector('#cuenta-email');  // aria-disabled: Playwright lo trata como inactivo, pero se puede pulsar
    if (!(await p.locator('#app h1').innerText()).includes('Crea tu cuenta gratis') || await p.locator('#app h1').count() !== 1) err('la cuenta no tiene su título nuevo');
    if (!(await p.locator('.cuenta-aviso').innerText()).includes('Necesitas una cuenta gratis para abrir esta unidad')) err('la cuenta no explica el motivo del bloqueo');
    if (!(await p.locator('.cuenta-ben li').count()) || await principales() !== 1) err('la cuenta debe listar beneficios y tener un solo botón principal');
    if (!(await p.evaluate(() => document.activeElement && document.activeElement.tagName === 'H1'))) err('al llegar desde un bloqueo, el foco debe ir al título y no al correo');
    await p.waitForTimeout(500); if (cf) err('tras un candado se ha pedido Turnstile a Cloudflare sin tocar el campo (' + cf + ')');
    await sinScrollH('cuenta'); await cap('bloqueado-cuenta');
    await p.click('[data-act=cuentavolver]'); await p.waitForSelector('.home');
    if (await p.locator('.cuenta-aviso').count()) err('el motivo sigue visible tras volver');
    // 5. Otra ruta, reto, glosario y herramientas (menú y pie) también llevan a la cuenta y vuelven.
    const aCuenta = async (n, accion) => { await accion(); await p.waitForSelector('#cuenta-email', {timeout: 4000}).catch(() => err(n + ' no lleva a la cuenta')); if (await p.locator('#cuenta-email').count()) await p.click('[data-act=cuentavolver]'); await p.waitForSelector('.home'); };
    // Otra ruta: se abre (sin pedir cuenta) con su primera lección como única actual y el resto con candado.
    { const Lt = lecciones.filter(l => l.track === 'tecnico');
      await p.click('.tracks [data-track=tecnico]'); await p.waitForSelector(`.node.current[data-id=${Lt[0].id}]`);
      if (await p.locator('.tracks [data-track=tecnico]').getAttribute('aria-pressed') !== 'true' || await p.locator('.node.current').count() !== 1) err('la ruta Técnico debe abrirse en la demo con una sola lección actual');
      if (!(await p.locator(`.node.locked[data-id=${Lt[1].id}]`).count())) err('la segunda lección de Técnico debe verse bloqueada');
      await cap('inicio-demo-tecnico');
      await aCuenta('la segunda lección de Técnico', () => p.click(`.node[data-id=${Lt[1].id}]`, {force: true}));
      await p.click('.tracks [data-track=basico]'); await p.waitForSelector(`.node[data-id=${DEMO.l1}]`); }
    // El reto del día se juega sin cuenta.
    await p.click('.hoy-row.reto [data-act=reto]'); await p.waitForSelector('#app h1.q'); await p.click('[data-act=quit]'); await p.waitForSelector('.home');
    await p.click('#menu-b'); await aCuenta('el glosario del menú', () => p.click('#menu-p [data-act=glosario]'));
    await p.click('#menu-b'); await aCuenta('las herramientas del menú', () => p.click('#menu-p [data-act=herramientas]'));
    await aCuenta('el glosario del pie', () => p.click('.foot-home [data-act=glosario]'));
    await aCuenta('las herramientas del pie', () => p.click('.foot-home [data-act=herramientas]'));
    await aCuenta('los itinerarios del pie', () => p.click('.foot-home [data-act=itinerarios]'));
    // Desde una lección, el glosario lleva a la cuenta y «volver» regresa a la lección en curso.
    await p.click(`[data-act=open][data-id=${DEMO.l1}]`); await p.waitForSelector('#app h1.q');
    await p.evaluate(async () => (await import('./src/app.js')).api.act('glosario')); await p.waitForSelector('#cuenta-email');
    await p.click('[data-act=cuentavolver]'); await p.waitForSelector('#app h1.q'); if (!(await p.locator('[data-act=quit]').count())) err('«volver» de la cuenta no regresa a la lección');
    // 6. Cuenta: correo → código con aviso de spam junto al campo → sesión; el progreso de la demo se conserva y todo se abre.
    await poner(p, {...base, xp: 40, done: {[DEMO.l1]: {acc: 1}}});
    await p.click('.demo [data-act=cuenta]'); await p.waitForSelector('#cuenta-email'); await p.waitForSelector('[data-act=cuentaenviar]:not([aria-disabled])', {timeout: 4000}).catch(() => err('el CAPTCHA no se monta'));
    await p.fill('#cuenta-email', 'ana@ejemplo.es');
    // Edad mínima: sin la casilla «Tengo 14 años o más» no se envía nada y se avisa; la casilla (etiqueta clicable de 44 px) lo permite.
    { const lab = p.locator('label.cuenta-edad'); if (!(await lab.count()) || (await lab.evaluate(e => e.getBoundingClientRect().height)) < 44 || !(await lab.innerText()).includes('Tengo 14 años o más')) err('falta la casilla «Tengo 14 años o más» de 44 px');
      await cap('cuenta-edad');
      await p.click('[data-act=cuentaenviar]'); await p.waitForTimeout(250);
      if (otp.length !== 0 || !(await p.locator('#cuenta-msg').innerText()).includes('14 años') || await p.locator('#cuenta-codigo').count()) err('sin marcar la edad no debe enviarse el código y debe avisar');
      if (!(await p.evaluate(() => document.activeElement && document.activeElement.id === 'cuenta-edad'))) err('sin marcar la edad, el foco debe ir a la casilla');
      await lab.click(); if (!(await p.locator('#cuenta-edad').isChecked())) err('pulsar la etiqueta debe marcar la casilla'); if ((await p.locator('#cuenta-msg').innerText()).includes('14 años')) err('al marcar la casilla debe desaparecer el aviso'); }
    await p.click('[data-act=cuentaenviar]'); await p.waitForSelector('#cuenta-codigo');
    if (otp.length !== 1) err('no se pide el código');
    const aviso = p.locator('#cuenta-spam-aviso');
    if (!(await aviso.isVisible()) || !(await aviso.innerText()).includes('Revisa tu bandeja de entrada y también la carpeta de spam')) err('falta el aviso de spam en el paso del código');
    const [ya, yi] = await p.evaluate(() => [document.querySelector('#cuenta-spam-aviso').getBoundingClientRect().bottom, document.querySelector('#cuenta-codigo').getBoundingClientRect().top]);
    if (ya > yi + 1) err('el aviso de spam no queda sobre el campo del código');
    if (await p.locator('#cuenta-spam-aviso').evaluate(e => getComputedStyle(e).fontSize) === '0px') err('el aviso de spam no se ve');
    await sinScrollH('cuenta (código)'); await cap('cuenta-codigo');
    await p.fill('#cuenta-codigo', '123456'); await p.click('[data-act=cuentacodigo]'); await p.waitForSelector('[data-act=cuentacerrar]');
    if (!(await p.evaluate(() => !!localStorage.getItem('rango.sesion') && !!JSON.parse(localStorage.getItem('rango.v1')).done))) err('tras entrar no queda la sesión o el progreso');
    if (!(await p.evaluate(id => JSON.parse(localStorage.getItem('rango.v1')).done[id], DEMO.l1))) err('el progreso de la demo se pierde al entrar con la cuenta');
    await p.click('[data-act=cuentavolver]'); await p.waitForSelector('.home');
    if (await p.locator('.demo').count() || (await p.locator('#app').innerText()).includes('Con cuenta') || (await p.locator('.sr-only').allInnerTexts()).some(x => x.includes('requiere cuenta'))) err('con sesión no debe verse el aviso de demo ni candados de cuenta');  // ABIERTO=false: puede haber lecciones bloqueadas por orden, no por la demo
    await p.evaluate(async ids => { const st = await import('./src/state.js'); ids.forEach(i => { st.S.done[i] = st.S.done[i] || {acc: 1}; }); }, DEMO.ids);  // ABIERTO=false: la unidad 3 se abre por orden, no por el modo pruebas
    await p.evaluate(async id => (await import('./src/app.js')).api.act('open', {id}), DEMO.l3); await p.waitForSelector('#app h1.q'); if (!(await p.locator('[data-act=quit]').count())) err('con sesión no se abre la unidad 3');
    // Cerrar sesión: vuelve la demo y el progreso sigue.
    await p.click('[data-act=quit]'); await p.waitForSelector('.home'); await p.click('#menu-b'); await p.click('#menu-p [data-act=cuenta]'); await p.click('[data-act=cuentacerrar]'); await p.waitForSelector('#cuenta-email');
    await p.click('[data-act=cuentavolver]'); await p.waitForSelector('.demo');
    if (!(await p.evaluate(id => JSON.parse(localStorage.getItem('rango.v1')).done[id], DEMO.l1))) err('cerrar sesión borra el progreso local');
    // 7. Fin de la unidad 2: la pantalla invita a crear la cuenta como acción principal.
    await poner(p, {...base, xp: 500, reto: {fecha: new Date().toLocaleDateString('sv'), ok: true}, done: Object.fromEntries(DEMO.ids.filter(i => i !== DEMO.rev2).map(i => [i, {acc: 1}]))});
    await p.click(`[data-act=open][data-id=${DEMO.rev2}]`); await p.waitForSelector('#app h1.q');
    for (let k = 0; k < 14 && !(await p.locator('.res').count()); k++) { if (await p.locator('[data-act=entendido]').count()) { await p.click('[data-act=entendido]'); continue; } await responder(p); await p.click('[data-act=next]'); }
    for (let k = 0; k < 3 && !(await p.locator('.unidadfin').count()); k++) await p.click('.res .btn.primary');
    await p.waitForSelector('.unidadfin');
    if (await principales() !== 1 || !(await p.locator('.unidadfin .btn.primary[data-act=cuenta]').count()) || await p.locator('.unidadfin [data-act=unidadsig]').count()) err('el fin de la unidad 2 debe invitar a crear la cuenta como único botón principal');
    if (!(await p.locator('.unidadfin').innerText()).includes('modo demo')) err('el fin de la unidad 2 no menciona la demo');
    await sinScrollH('fin de unidad'); await cap('fin-unidad2');
    await p.click('.unidadfin [data-act=cuenta]'); await p.waitForSelector('#cuenta-email'); await p.click('[data-act=cuentavolver]'); await p.waitForSelector('.unidadfin');
    await p.click('.unidadfin [data-act=home]'); await p.waitForSelector('.home');
    if (!(await p.locator('.demo .btn.primary[data-act=cuenta]').count()) || await principales() !== 1 || await p.locator('.hoy-row.cont').count()) err('con la demo terminada, «Crear cuenta gratis» debe ser el botón principal y no debe haber «Continuar»');
    await cap('inicio-demo-terminada');
    // 8. Primera lección de una ruta avanzada en demo: se juega y el resultado invita a crear cuenta como acción principal.
    { const Lt = lecciones.filter(l => l.track === 'tecnico');
      await poner(p, {...base, track: 'tecnico', objetivo: 'tecnico', xp: 40});
      await p.click(`.node.current[data-id=${Lt[0].id}]`); await p.waitForSelector('#app h1.q');
      for (let k = 0, g = 0; g < 14 && !(await p.locator('.res').count()); k++) {
        if (await p.locator('[data-act=entendido]').count()) { await p.click('[data-act=entendido]'); continue; }
        g++; await responder(p); await p.click('[data-act=next]');
      }
      if (!(await p.locator('text=Lección completada').count())) err('no se puede jugar la primera lección de Técnico sin cuenta');
      else {
        if (await principales() !== 1 || !(await p.locator('.res .btn.primary[data-act=cuenta]').count()) || !(await p.locator('.res [data-act=home].ghost').count()) || await p.locator('.res [data-act=siguiente]').count()) err('tras la primera lección de Técnico, crear cuenta debe ser el único botón principal y «Volver al inicio» secundario');
        if (!(await p.locator('.res .demo-ruta').innerText()).includes('seguir con Técnico')) err('el resultado no nombra la ruta a la que invita a seguir');
        await sinScrollH('resultado demo técnico'); await cap('resultado-demo-tecnico');
        await p.click('.res [data-act=cuenta]'); await p.waitForSelector('#cuenta-email'); await p.click('[data-act=cuentavolver]'); await p.waitForSelector('.res');
        await p.click('.res [data-act=home]'); await p.waitForSelector('.home');
        if (await p.locator(`.node.done[data-id=${Lt[0].id}]`).count() !== 1 || await p.locator('.node.current').count()) err('tras la primera lección de Técnico no debe quedar ninguna lección actual en la demo');
      } }
    await p.close();
  }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// Unidades lejanas plegadas: se despliegan con «Ver lecciones» y muestran sus nodos.
async function plegadas(b, url, dir) {
  const errs = [];
  for (const [nom, vp, esq] of [['m-light', {width: 390, height: 844}, 'light'], ['m-dark', {width: 390, height: 844}, 'dark'], ['d-light', {width: 1280, height: 900}, 'light'], ['d-dark', {width: 1280, height: 900}, 'dark']]) {
    const p = await b.newPage({viewport: vp, colorScheme: esq});
    await p.goto(url);
    await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, skipBasics: true, track: 'tecnico', objetivo: 'tecnico', xp: 50, guias: {}, done: {v1: {acc: 1}}})));
    // Lo diferido (semana, mercado, ramas, casos…) redibuja el inicio al llegar (alCargar): hay que esperarlo antes de localizar y pulsar.
    await p.reload(); await p.waitForSelector('.unit'); await p.waitForSelector('html[data-extras]', {state: 'attached'});
    const bt = p.locator('.unit:not(.hecha) [data-act=unfold][aria-expanded=false]');
    if (!(await bt.count())) { errs.push(nom + ': no hay unidades plegadas'); await p.close(); continue; }
    if (dir) { await bt.first().scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, -250)); await p.screenshot({path: `${dir}/plegadas-${nom}.png`}); }
    const id = await bt.first().getAttribute('data-id');
    const antes = await p.locator('.node').count();
    await bt.first().click();
    if (await p.locator(`[data-act=unfold][data-id="${id}"]`).getAttribute('aria-expanded') !== 'true') errs.push(nom + ': aria-expanded no pasa a true');
    if (await p.locator('.node').count() <= antes) errs.push(nom + ': al desplegar no aparecen sus nodos');
    await p.locator(`[data-act=unfold][data-id="${id}"]`).click();
    const bv = p.locator(`[data-act=unfold][data-id="${id}"]`);
    if (await bv.getAttribute('aria-expanded') !== 'false') errs.push(nom + ': aria-expanded no vuelve a false al plegar');
    if (await p.locator('.node').count() !== antes) errs.push(nom + ': al plegar no desaparecen sus nodos');
    if (!(await bv.evaluate(el => el === document.activeElement))) errs.push(nom + ': tras plegar el foco no queda en «Ver lecciones»');
    await p.close();
  }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// Guía: las flechas y el deslizamiento pasan de tarjeta, y el foco queda en el botón principal.
async function guiaNavegacion(b, url) {
  const p = await b.newPage({viewport: {width: 390, height: 844}, hasTouch: true}), errs = [];
  await p.goto(url);
  await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, skipBasics: true, track: 'tecnico'})));
  await p.reload(); await p.click('[data-act=guia][data-id=velas]');
  const pos = async () => (await p.locator('.guia .kind').innerText()).match(/(\d+) \/ \d+/)[1];
  await p.keyboard.press('ArrowRight'); if (await pos() !== '2') errs.push('la flecha derecha no pasa a la tarjeta 2');
  await p.keyboard.press('ArrowLeft'); if (await pos() !== '1') errs.push('la flecha izquierda no vuelve a la tarjeta 1');
  if (!(await p.evaluate(() => document.activeElement && document.activeElement.matches('.gnav .btn.primary')))) errs.push('el foco no queda en el botón principal de la guía');
  const desliza = dx => p.evaluate(dx => {
    const el = document.querySelector('.guia .qwrap'), o = {pointerType: 'touch', bubbles: true, clientY: 300};
    el.dispatchEvent(new PointerEvent('pointerdown', {...o, clientX: 200})); el.dispatchEvent(new PointerEvent('pointerup', {...o, clientX: 200 + dx}));
  }, dx);
  await desliza(-120); if (await pos() !== '2') errs.push('deslizar a la izquierda no pasa de tarjeta');
  await desliza(120); if (await pos() !== '1') errs.push('deslizar a la derecha no vuelve');
  await desliza(-20); if (await pos() !== '1') errs.push('un toque corto cambia de tarjeta');
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  await p.close(); return errs.length;
}

// Teoría intercalada y «Sin vidas»: el paso tarjeta de la lección («Idea nueva», «Entendido» con botón y con Enter, barra con las tarjetas, sin
// aviso en la lección), el premio de la guía en el resultado de la lección que completa las tarjetas y repetir solo lo que falta.
async function tarjetasYVidas(b, url, dir) {
  const errs = [], U = units.find(u => u.id === 'acciones'), L1 = U.lessons[0].id, L2 = U.lessons[1].id, HOY = '2026-03-10';
  const sd = dir ? path.join(dir, 'tarjetas') : null; if (sd) fs.mkdirSync(sd, {recursive: true});
  const mis = {fecha: HOY, ids: ['guia', 'reto', 'rapida'], prog: {lecciones: 0, racha: 0, repaso: 0, perfecta: 0, rapida: 0, xp0: 0}, cobradas: []};
  const abrir = async (scheme, estado) => {
    const p = await b.newPage({viewport: {width: 390, height: 844}, colorScheme: scheme, reducedMotion: 'no-preference'});
    p.on('pageerror', e => errs.push(scheme + ': ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(scheme + ': ' + m.text()));
    await p.clock.setFixedTime(new Date(HOY + 'T12:00:00'));
    await p.goto(url); await p.evaluate(x => localStorage.setItem('rango.v1', JSON.stringify(x)), estado); await p.reload();
    await p.waitForSelector('.hoy'); await p.waitForSelector('html[data-extras]', {state: 'attached'});
    return p;
  };
  const base = {legal: 99, track: 'basico', xp: 50, done: {zq1: {acc: 1}, zq2: {acc: 1}, 'porque-rev': {acc: 1}}, srs: {}, objetivo: 'basico', placement: {skipped: true}, misiones: mis};  // «porque» (complementaria) va primero: con ABIERTO=false, ba1 solo se abre con sus lecciones y su repaso hechos
  const valor = async (p, a) => +(await p.locator('.lesson .prog').getAttribute(a));
  for (const scheme of ['light', 'dark']) {
    const p = await abrir(scheme, {...base, tarjetas: {}});
    await p.click(`[data-act=open][data-id="${L1}"]`); await p.waitForSelector('#app h1.q');
    const h = await p.locator('.lesson').innerHTML();
    if (!(await p.locator('.lesson .kind').innerText()).includes('Idea nueva') || await p.locator('.lesson .btn.primary').count() !== 1 || !(await p.locator('.btn.primary').innerText()).includes('Entendido') || h.includes('data-act="check"') || h.includes('data-act="conf"') || h.includes('data-act="guiarepaso"')) errs.push(scheme + ': el paso tarjeta debe llevar «Idea nueva» y «Entendido» como único botón, sin «Comprobar», confianza ni «Ver en la guía»');
    if (!(await p.locator('#toast').isHidden())) errs.push(scheme + ': un aviso tapa el enunciado al empezar la lección');
    if (!(await p.evaluate(() => document.activeElement && document.activeElement.matches('[data-act=entendido]')))) errs.push(scheme + ': el foco no está en «Entendido»');
    if (sd && scheme === 'light') { await p.waitForTimeout(500); await p.screenshot({path: `${sd}/tarjeta-lección-${scheme}.png`}); }
    const pasos = await valor(p, 'aria-valuemax'); let tarj = 0, ejs = 0;
    if (await valor(p, 'aria-valuenow') !== 0) errs.push(scheme + ': la barra no empieza en 0');
    await p.keyboard.press('Enter'); tarj++;  // Enter = «Entendido»
    if (await valor(p, 'aria-valuenow') !== 1) errs.push(scheme + ': la barra no avanza con la tarjeta');
    let g = 0;
    while (g++ < 40 && !(await p.locator('text=Lección completada').count())) {
      if (await p.locator('[data-act=entendido]').count()) { tarj++; if (sd && scheme === 'light' && tarj === 2) await p.waitForTimeout(500), await p.screenshot({path: `${sd}/tarjeta-lección-2-${scheme}.png`}); await p.click('[data-act=entendido]'); continue; }
      ejs++; await responder(p); await p.click('[data-act=next]');
    }
    if (tarj + ejs !== pasos) errs.push(`${scheme}: la barra cuenta ${pasos} pasos y la lección tuvo ${tarj + ejs}`);
    const r1 = await p.locator('.res').innerText();
    if (r1.includes('de la guía') || r1.includes('Guía de la unidad completa')) errs.push(scheme + ': la guía no debe premiarse con las tarjetas a medias');
    const xp1 = +(await p.locator('[data-cuenta]').getAttribute('data-cuenta'));
    // Segunda lección: completa las tarjetas; el premio llega en el resultado, sin aviso durante la lección.
    await p.click('.res [data-act=siguiente]'); await p.waitForSelector('#app h1.q');
    if (await p.locator('.lesson .kind').count() === 0) errs.push(scheme + ': la segunda lección no se abre');
    g = 0; while (g++ < 40 && !(await p.locator('text=Lección completada').count())) {
      if (await p.locator('[data-act=entendido]').count()) { await p.click('[data-act=entendido]'); if (!(await p.locator('#toast').isHidden())) errs.push(scheme + ': no debe haber aviso al completar la guía dentro de la lección'); continue; }
      await responder(p); await p.click('[data-act=next]');
    }
    const r2 = await p.locator('.res').innerText(), xp2 = +(await p.locator('[data-cuenta]').getAttribute('data-cuenta'));
    if (!r2.includes('Guía de la unidad completa: +10 XP') || !/de la lección · 10 de la guía · 10 de misiones/.test(r2.replace(/ /g, ' '))) errs.push(scheme + ': el resultado debe sumar la guía y las misiones con su desglose y su línea de hito: ' + r2.replace(/\s+/g, ' ').slice(0, 300));
    if (sd && scheme === 'light') { await p.waitForTimeout(900); await p.screenshot({path: `${sd}/resultado-guia-${scheme}.png`, fullPage: true}); }
    const est = await p.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')));
    if (est.xp !== 50 + xp1 + xp2 || !est.leidas || !est.leidas[U.id]) errs.push(`${scheme}: XP total ${est.xp}, esperado ${50 + xp1 + xp2} (lección 1: ${xp1}, lección 2 con guía y misión: ${xp2})`);
    // Con la guía leída, la lección ya no intercala nada.
    await p.reload(); await p.waitForSelector('.hoy'); await p.click(`[data-act=open][data-id="${L1}"]`); await p.waitForSelector('#app h1.q');
    if (await p.locator('[data-act=entendido]').count()) errs.push(scheme + ': con la guía leída no debe intercalarse teoría');
    await p.close();
  }
  // Sin vidas: repetir solo lo que falta.
  for (const scheme of ['light', 'dark']) {
    const p = await abrir(scheme, {...base, tarjetas: todasTarj});
    await p.click(`[data-act=open][data-id="${L1}"]`); await p.waitForSelector('#app h1.q');
    const total = await valor(p, 'aria-valuemax');
    await responder(p); await p.click('[data-act=next]');
    for (let i = 0; i < 3; i++) { await responderMal(p); await p.click('[data-act=next]'); }
    await p.waitForSelector('[data-act=retry]');
    const txt = (await p.locator('.res').innerText()).replace(/ /g, ' '), n = +(((await p.locator('[data-act=retry]').innerText()).match(/\((\d+)\)/) || [])[1]);
    if (n !== total - 1 || !txt.includes('Conservas tus aciertos') || !txt.includes('Volver al inicio') || await p.locator('.res .btn.primary').count() !== 1) errs.push(`${scheme}: «Sin vidas» debe ofrecer repetir las ${total - 1} que faltan (dice ${n}) y volver al inicio`);
    if (sd && scheme === 'light') { await p.waitForTimeout(500); await p.screenshot({path: `${sd}/sin-vidas-${scheme}.png`, fullPage: true}); }
    await p.click('[data-act=retry]'); await p.waitForSelector('#app h1.q');
    if (await p.locator('.lives .heart.on').count() !== 3 || await valor(p, 'aria-valuenow') !== 1) errs.push(scheme + ': tras repetir deben verse 3 vidas y la barra con lo ya acertado');
    let g = 0, hechas = 0; while (g++ < 40 && !(await p.locator('text=Lección completada').count())) { await responder(p); await p.click('[data-act=next]'); hechas++; }
    if (hechas !== n) errs.push(`${scheme}: tras repetir se responden ${hechas} ejercicios y debían ser ${n}`);
    const r = (await p.locator('.res').innerText()).replace(/ /g, ' ');
    if (!r.includes(`${Math.round((total - 3) / total * 100)} %`) || +(await p.locator('[data-cuenta]').getAttribute('data-cuenta')) !== (total - 3) * 10) errs.push(scheme + ': la precisión y el XP tras repetir deben contar solo el primer intento: ' + r.replace(/\s+/g, ' ').slice(0, 200));
    await p.close();
  }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// Teoría: leer la guía entera da +10 XP una sola vez (toast, aviso en la última tarjeta, marca en la unidad, recuento en
// estadísticas), la fila de «Hoy» desaparece al leerla y «Ver teoría» abre la tarjeta desde un ejercicio sin perder lo elegido.
async function teoria(b, url, dir) {
  const errs = [], U = units.find(u => u.track === 'basico' && u.guia), L1 = U.lessons[0].id, n = U.guia.length;
  // Fecha fija y misiones fijadas (lec1, xp30, perfecta: ninguna se cumple al leer una guía): así la misión «guia», que según el día
  // se elige y cobra +10 XP extra, no altera el recuento de XP de esta prueba.
  const HOY = '2026-03-10';
  const estado = {legal: 99, track: 'basico', xp: 50, done: {}, srs: {}, objetivo: 'basico', placement: {skipped: true},
    misiones: {fecha: HOY, ids: ['lec1', 'xp30', 'perfecta'], prog: {lecciones: 0, racha: 0, repaso: 0, perfecta: 0, rapida: 0, xp0: 0}, cobradas: []}, tarjetas: Object.fromEntries(Object.entries(todasTarj).filter(([k]) => k !== U.id))};
  const sd = dir ? path.join(dir, 'teoria') : null; if (sd) fs.mkdirSync(sd, {recursive: true});
  const xp = p => p.locator('.chip.xp b').innerText();
  for (const scheme of ['light', 'dark']) {
    const p = await b.newPage({viewport: {width: 390, height: 844}, colorScheme: scheme, reducedMotion: 'reduce'});
    p.on('pageerror', e => errs.push(scheme + ': ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(scheme + ': ' + m.text()));
    await p.clock.setFixedTime(new Date(HOY + 'T12:00:00'));
    await p.goto(url); await p.evaluate(s => localStorage.setItem('rango.v1', JSON.stringify(s)), estado); await p.reload(); await p.waitForSelector('.hoy'); await p.waitForSelector('html[data-extras]', {state: 'attached'});  // lo diferido (Mercado, ramas) redibuja «Hoy» al llegar
    if (!(await p.locator('.hoy-row.teo').count())) errs.push(scheme + ': «Hoy» no recuerda la teoría de la unidad');
    else if (sd) await p.locator('.hoy').screenshot({path: `${sd}/hoy-${scheme}.png`});
    await p.click('.hoy-row.teo [data-act=guiahoy]');
    for (let i = 1; i < n; i++) { if ((await p.locator('.gleida').count())) errs.push(scheme + ': el aviso de XP sale antes de la última tarjeta'); await p.click('.guia [data-act=guianext]'); }
    if (!(await p.locator('.gleida').count())) errs.push(scheme + ': la última tarjeta no avisa del XP');
    if (!(await p.locator('#toast').innerText()).includes('+10 XP')) errs.push(scheme + ': falta el aviso «+10 XP por leer la teoría»');
    if (sd) await p.screenshot({path: `${sd}/ultima-tarjeta-${scheme}.png`});
    await p.click('.gnav [data-act=guiafin]'); await p.waitForSelector('.top');
    if (await xp(p) !== '60') errs.push(`${scheme}: XP tras leer la teoría = ${await xp(p)}, debería ser 60`);
    if (!(await p.locator('.unit .leida').first().count())) errs.push(scheme + ': falta la marca «Teoría leída» en la unidad');
    else if (sd) await p.locator('.unit').first().screenshot({path: `${sd}/marca-unidad-${scheme}.png`});
    if (await p.locator('.hoy-row.teo').count()) errs.push(scheme + ': «Hoy» sigue recordando una teoría leída');
    // Leerla otra vez (también tras recargar) no suma
    await p.reload(); await p.waitForSelector('.top');
    await p.click(`[data-act=guia][data-id=${U.id}]`); for (let i = 1; i < n; i++) await p.click('.guia [data-act=guianext]');
    await p.click('.gnav [data-act=guiafin]'); await p.waitForSelector('.top');
    if (await xp(p) !== '60') errs.push(scheme + ': la teoría da XP más de una vez');
    await p.click('[data-act=stats]'); await p.waitForSelector('.estad');
    if (!(await p.locator('.estad').innerText()).includes('Guías leídas: 1 de')) errs.push(scheme + ': estadísticas sin el recuento de guías leídas');
    await p.click('.estad [data-act=home]'); await p.waitForSelector('.top');
    // «Ver teoría» desde un ejercicio, sin responder: se vuelve a la misma pregunta con lo elegido
    await p.click(`[data-act=open][data-id="${L1}"]`);
    for (let k = 0; k < 8 && !(await p.locator('.teoria.previa').count()); k++) { await responder(p); await p.click('[data-act=next]'); }
    if (!(await p.locator('.teoria.previa').count())) errs.push(scheme + ': ningún ejercicio ofrece «Ver teoría»');
    else {
      const q = await p.locator('.q').innerText(), choice = await p.locator('[data-act=pick]').count(), num = await p.locator('#numIn').count();
      if (choice) await p.locator('[data-act=pick]').nth(1).click(); else if (num) await p.fill('#numIn', '7');
      if (sd) await p.screenshot({path: `${sd}/ver-teoria-${scheme}.png`});
      await p.click('.teoria.previa'); await p.waitForSelector('.guia');
      await p.click('.gnav .btn.primary'); while (await p.locator('.guia').count()) await p.click('.gnav .btn.primary');
      await p.waitForSelector('.lesson .q');
      if (await p.locator('.q').innerText() !== q) errs.push(scheme + ': «Ver teoría» no vuelve a la misma pregunta');
      if (choice && !(await p.locator('.opt.sel').count())) errs.push(scheme + ': «Ver teoría» pierde la opción elegida');
      if (num && await p.inputValue('#numIn') !== '7') errs.push(scheme + ': «Ver teoría» pierde la cifra escrita');
      if (await p.locator('.heart.on').count() !== 3) errs.push(scheme + ': «Ver teoría» quita una vida');
    }
    await p.close();
  }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}


// Herramientas formativas: calculadora de tamaño (Técnico) y curva de pago (Opciones), en móvil y escritorio, claro y oscuro.
// Se abre desde el inicio, se mueve un control (deslizador y botón +) y cambia un resultado; el teclado y «Volver» funcionan.
async function herramientas(b, url, dir) {
  const errs = [], base = {legal: 99, all: true, skipBasics: true, done: {}, srs: {}, placement: {skipped: true}, objetivo: 'tecnico'};
  const sd = dir ? path.join(dir, 'herramientas') : null; if (sd) fs.mkdirSync(sd, {recursive: true});
  const modos = [['m-light', {width: 390, height: 844}, 'light'], ['m-dark', {width: 390, height: 844}, 'dark'], ['d-light', {width: 1280, height: 900}, 'light'], ['d-dark', {width: 1280, height: 900}, 'dark']];
  const dd = (p, id) => p.locator('#' + id).innerText();
  for (const [tag, vp, scheme] of modos) {
    const p = await b.newPage({viewport: vp, colorScheme: scheme, reducedMotion: 'reduce'});
    p.on('pageerror', e => errs.push(tag + ': ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(tag + ': ' + m.text()));
    await p.goto(url);
    const abrir = async (track, act, extra) => { await p.evaluate(s => localStorage.setItem('rango.v1', JSON.stringify(s)), {...base, track, ...extra}); await p.reload(); await p.waitForSelector('.home'); await p.click(`[data-act=${act}]`); await p.waitForSelector('#app h1'); };
    // Calculadora de tamaño
    await abrir('tecnico', 'tamano');
    if (await p.locator('.btn.primary:visible').count() !== 1) errs.push(tag + ': tamaño: debería haber un único botón principal');
    const acc = async () => +(await p.locator('#tamOut .simk dd').nth(0).innerText()).replace(/\./g, '');
    const a0 = await acc();   // 20.000 € al 1 % con 4 € por acción: 50 acciones
    if (a0 !== 50) errs.push(`${tag}: tamaño inicial ${a0}, debería ser 50`);
    await p.click('[data-act=ctlstep][data-k=riesgo][data-d="1"]');   // 1,25 %: 250 € / 4 = 62
    if (await acc() !== 62) errs.push(`${tag}: el botón + del riesgo no cambia el tamaño (${await acc()})`);
    await p.focus('#ctl-tamano-stop'); await p.keyboard.press('ArrowRight');   // stop 46,5: 250 / 3,5 = 71
    if (await acc() !== 71) errs.push(`${tag}: la flecha del teclado no mueve el stop (${await acc()})`);
    await p.evaluate(() => { const i = document.getElementById('ctl-tamano-tope'); i.value = 5; i.dispatchEvent(new Event('input', {bubbles: true})); });
    if (!(await p.locator('#tamOut').innerText()).includes('el límite de peso manda') || await acc() !== 20) errs.push(tag + ': el tope de peso del 5 % no limita a 20 acciones');
    await p.evaluate(() => { const i = document.getElementById('ctl-tamano-stop'); i.value = 60; i.dispatchEvent(new Event('input', {bubbles: true})); });
    if (!(await p.locator('#tamOut').innerText()).includes('por debajo de la entrada')) errs.push(tag + ': no avisa de un stop por encima de la entrada');
    await p.check('#chk-tamano-usarAtr');
    if (!(await p.locator('#ctl-tamano-atr').count()) || await p.locator('#ctl-tamano-stop').count()) errs.push(tag + ': el conmutador del ATR no cambia los controles');
    if (sd && tag.startsWith('m')) await p.screenshot({path: `${sd}/tamano-atr-${tag}.png`, fullPage: true});
    await p.reload(); await p.waitForSelector('.home'); await p.click('[data-act=tamano]');
    if (!(await p.locator('#chk-tamano-usarAtr').isChecked())) errs.push(tag + ': la calculadora no recuerda sus valores al recargar');
    await p.evaluate(() => localStorage.clear());
    await abrir('tecnico', 'tamano');
    if (sd && tag.startsWith('m')) await p.screenshot({path: `${sd}/tamano-${tag}.png`, fullPage: true});
    await p.click('.btn.primary'); await p.waitForSelector('.home');
    // Calculadora de DCF
    await abrir('fundamental', 'dcf');
    if (await p.locator('.btn.primary:visible').count() !== 1) errs.push(tag + ': DCF: debería haber un único botón principal');
    const big = () => p.locator('#dcfOut .dc-big').innerText();
    const msd = () => p.locator('#dcfOut .dc-sub').innerText();
    if (!(await big()).includes('19,11 €') || !(await msd()).includes('+16,3 %')) errs.push(`${tag}: DCF directo inicial: ${await big()} / ${await msd()}`);
    if (await p.getAttribute('[data-modo=directo]', 'aria-pressed') !== 'true' || await p.getAttribute('[data-modo=inverso]', 'aria-pressed') !== 'false') errs.push(tag + ': DCF: el modo activo no está marcado');
    if (sd && tag.startsWith('m')) await p.screenshot({path: `${sd}/dcf-directo-${tag}.png`, fullPage: true});
    await p.click('[data-act=ctlstep][data-k=r][data-d="-1"]');   // tasa 8,5 %: el valor sube
    const v1 = await big();
    if (v1 === '19,11 € por acción' || !(await p.locator('#out-dcf-r').innerText()).includes('8,5')) errs.push(`${tag}: DCF: bajar la tasa no cambia el valor (${v1})`);
    await p.focus('#ctl-dcf-ge'); await p.keyboard.press('ArrowLeft');
    if (await big() === v1) errs.push(tag + ': DCF: la flecha del teclado no mueve el crecimiento');
    await p.evaluate(() => { const i = document.getElementById('ctl-dcf-precio'); i.value = 300; i.dispatchEvent(new Event('input', {bubbles: true})); });
    if (!(await msd()).includes('−')) errs.push(`${tag}: DCF: un precio muy alto no da margen negativo (${await msd()})`);
    if (!(await p.locator('#dcfOut .dc-dn').count())) errs.push(tag + ': DCF: el margen negativo no usa --down-ink');
    await p.click('[data-modo=inverso]');
    if (await p.locator('#ctl-dcf-ge').count() || await p.getAttribute('[data-modo=inverso]', 'aria-pressed') !== 'true') errs.push(tag + ': DCF: el modo inverso debería quitar el crecimiento explícito');
    if (await p.locator('.btn.primary:visible').count() !== 1) errs.push(tag + ': DCF inverso: debería haber un único botón principal');
    const i1 = await big();
    if (!i1.includes('anual')) errs.push(`${tag}: DCF inverso no muestra el crecimiento implícito (${i1})`);
    await p.evaluate(() => { const i = document.getElementById('ctl-dcf-precio'); i.value = 20; i.dispatchEvent(new Event('input', {bubbles: true})); });
    if (await big() === i1) errs.push(tag + ': DCF inverso: el precio no cambia el crecimiento implícito');
    await p.reload(); await p.waitForSelector('.home'); await p.click('[data-act=dcf]');
    if (await p.getAttribute('[data-modo=inverso]', 'aria-pressed') !== 'true') errs.push(tag + ': la calculadora de DCF no recuerda el modo al recargar');
    await abrir('fundamental', 'dcf', {dcf: {modo: 'inverso'}});
    if (sd && tag.startsWith('m')) await p.screenshot({path: `${sd}/dcf-inverso-${tag}.png`, fullPage: true});
    await p.evaluate(() => { const i = document.getElementById('ctl-dcf-gp'); i.value = 5; i.dispatchEvent(new Event('input', {bubbles: true})); const r = document.getElementById('ctl-dcf-r'); r.value = 5; r.dispatchEvent(new Event('input', {bubbles: true})); });
    if (!(await p.locator('#dcfOut').innerText()).includes('tiene que ser menor')) errs.push(tag + ': DCF: no avisa de g ≥ r');
    if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) errs.push(tag + ': la calculadora de DCF desborda horizontalmente');
    // Curva de pago
    await abrir('derivados', 'pago');
    if (await p.locator('.btn.primary:visible').count() !== 1) errs.push(tag + ': pago: debería haber un único botón principal');
    const per = () => dd(p, 'pagoOut').then(x => x.split('\n').slice(0, 2).join(' '));
    if (!(await p.locator('#pagoOut .simk').innerText()).includes('Ilimitada')) errs.push(tag + ': la call comprada no muestra ganancia ilimitada');
    await p.click('[data-act=ctlstep][data-k=p1][data-d="1"]');   // prima 4,05: pérdida 405 $
    if (!(await p.locator('#pagoOut .simk').innerText()).includes('−405 $')) errs.push(`${tag}: la prima no cambia la pérdida máxima (${await per()})`);
    await p.selectOption('#pago-est', 'condor'); await p.waitForSelector('#ctl-pago-k4');
    if (!(await p.locator('#pagoOut .simk').innerText()).includes('88 $ y 112 $')) errs.push(tag + ': el iron condor no muestra sus dos equilibrios');
    if (sd && tag.startsWith('m')) await p.screenshot({path: `${sd}/pago-condor-${tag}.png`, fullPage: true});
    await p.selectOption('#pago-est', 'collar'); await p.waitForSelector('#ctl-pago-k2');
    await p.evaluate(() => { const i = document.getElementById('ctl-pago-k1'); i.value = 120; i.dispatchEvent(new Event('input', {bubbles: true})); });
    if (!(await p.locator('#pagoOut').innerText()).includes('tiene que ser menor')) errs.push(tag + ': no avisa de ejercicios desordenados');
    await p.reload(); await p.waitForSelector('.home'); await p.click('[data-act=pago]');
    if (await p.inputValue('#pago-est') !== 'collar') errs.push(tag + ': la curva de pago no recuerda la estrategia al recargar');
    await p.evaluate(() => localStorage.clear());
    await abrir('derivados', 'pago');
    await p.selectOption('#pago-est', 'spread'); await p.waitForSelector('#ctl-pago-k2');
    if (sd && tag.startsWith('m')) await p.screenshot({path: `${sd}/pago-spread-${tag}.png`, fullPage: true});
    await p.selectOption('#pago-est', 'callc'); await p.waitForSelector('#pagoOut .simk');
    if (sd && tag.startsWith('m')) await p.screenshot({path: `${sd}/pago-call-${tag}.png`, fullPage: true});
    await p.click('.btn.primary'); await p.waitForSelector('.home');
    // Herramientas y calculadoras rápidas: se abre desde el pie, se mueve un control y cambia el resumen; «Volver» regresa a Herramientas.
    await abrir('tecnico', 'herramientas');
    if (!(await p.locator('h1').innerText()).includes('Herramientas') || await p.locator('[data-act=rapida]').count() !== 7) errs.push(tag + ': Herramientas no lista las 7 calculadoras rápidas');
    if (await p.locator('.btn.primary:visible').count() !== 0) errs.push(tag + ': Herramientas no debería tener botón principal');
    if (await p.locator('[data-act=tamano]').count() !== 1 || await p.locator('[data-act=calc]').count() !== 1) errs.push(tag + ': Herramientas no ofrece las calculadoras de las rutas con las rutas abiertas');
    if (sd && tag.startsWith('m')) await p.screenshot({path: `${sd}/herramientas-${tag}.png`, fullPage: true});
    if (sd && tag.startsWith('d')) await p.screenshot({path: `${sd}/herramientas-${tag}.png`});
    if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) errs.push(tag + ': Herramientas desborda horizontalmente');
    await p.click('[data-act=rapida][data-id=prestamo]'); await p.waitForSelector('#rapOut');
    if (!(await p.locator('h1').innerText()).includes('Cuota de un préstamo')) errs.push(tag + ': la calculadora rápida no tiene su h1');
    if (await p.getAttribute('#rapRes', 'aria-live') !== 'polite') errs.push(tag + ': el resumen de la calculadora rápida no es aria-live');
    const rs0 = await p.locator('#rapRes').innerText();   // 150.000 € al 3 % a 25 años: 711,32 €
    if (!rs0.includes('711,32 €')) errs.push(`${tag}: préstamo inicial: ${rs0}`);
    await p.click('[data-act=ctlstep][data-k=tin][data-d="1"]');   // TIN 3,1 %
    const rs1 = await p.locator('#rapRes').innerText();
    if (rs1 === rs0 || !(await p.locator('#out-rapida-tin').innerText()).includes('3,1') || !(await p.locator('#rapOut').innerText()).includes('Cuota mensual')) errs.push(`${tag}: el botón + no cambia el resumen (${rs1})`);
    await p.focus('#ctl-rapida-anos'); await p.keyboard.press('ArrowRight');
    if (await p.locator('#rapRes').innerText() === rs1 || !(await p.getAttribute('#ctl-rapida-anos', 'aria-valuetext')).includes('26')) errs.push(tag + ': la flecha del teclado no mueve el plazo');
    await p.evaluate(() => { const i = document.getElementById('ctl-rapida-capital'); i.value = 300000; i.dispatchEvent(new Event('input', {bubbles: true})); i.dispatchEvent(new Event('change', {bubbles: true})); });
    if (!(await p.locator('#out-rapida-capital').innerText()).includes('300.000')) errs.push(tag + ': el deslizador no actualiza el valor del capital');
    if (/NaN|undefined|Infinity/.test(await p.locator('#app').innerText())) errs.push(tag + ': la calculadora rápida muestra NaN');
    if (sd) await p.screenshot({path: `${sd}/rapida-${tag}.png`, fullPage: tag.startsWith('m')});
    await p.reload(); await p.waitForSelector('.home'); await p.click('[data-act=herramientas]'); await p.click('[data-act=rapida][data-id=prestamo]');
    if (!(await p.locator('#out-rapida-capital').innerText()).includes('300.000')) errs.push(tag + ': la calculadora rápida no recuerda sus valores al recargar');
    await p.click('.btn.primary'); await p.waitForSelector('[data-act=rapida][data-id=meta]');
    if (!(await p.locator('h1').innerText()).includes('Herramientas')) errs.push(tag + ': «Volver» de una calculadora rápida no regresa a Herramientas');
    await p.click('[data-act=tamano]'); await p.waitForSelector('#tamOut'); await p.click('.btn.primary'); await p.waitForSelector('[data-act=rapida][data-id=meta]');
    await p.click('.btn.line[data-act=home]'); await p.waitForSelector('.home');
    await p.evaluate(() => localStorage.clear());
    // Desbordamiento horizontal
    await abrir('derivados', 'pago');
    if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) errs.push(tag + ': la curva de pago desborda horizontalmente');
    await p.close();
  }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// Enlace directo a la política (desde bienvenida.html): «./?privacidad» la abre sin aviso legal previo y «Volver» lleva al aviso.
async function privacidadDirecta(b, url) {
  const p = await b.newPage({viewport: {width: 390, height: 844}}), errs = [];
  await p.goto(url + '?privacidad');
  await p.waitForSelector('.legal', {timeout: 5000}).catch(() => errs.push('?privacidad no abre nada'));
  if (!(await p.locator('h1').innerText()).includes('Política de privacidad')) errs.push('?privacidad no abre la política de privacidad');
  await p.click('[data-act=privvolver]');
  if (!(await p.locator('h1').innerText()).includes('Aprende a invertir')) errs.push('tras la política, un usuario nuevo no ve la primera pantalla');
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  await p.close(); return errs.length;
}

// Enlace directo al aviso legal (bienvenida.html): «./?legal» lo abre en lectura sin aceptarlo; «Volver» lleva al inicio, que lo pide.
async function legalDirecto(b, url) {
  const p = await b.newPage({viewport: {width: 390, height: 844}}), errs = [];
  await p.goto(url + '?legal');
  await p.waitForSelector('.legal', {timeout: 5000}).catch(() => errs.push('?legal no abre nada'));
  if (!(await p.locator('h1').innerText()).includes('Aviso legal')) errs.push('?legal no abre el aviso legal');
  if (await p.locator('[data-act=legalok]').count()) errs.push('?legal pide aceptar en modo lectura');
  if (p.url().includes('legal')) errs.push('?legal no limpia la dirección');
  await p.click('[data-act=home]');
  if (!(await p.locator('h1').innerText()).includes('Aprende a invertir')) errs.push('tras el aviso, un usuario nuevo no ve la primera pantalla');
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  await p.close(); return errs.length;
}

// Estadísticas: destrezas con datos simulados, práctica de una destreza y recordatorio (.ics) descargado sin errores.
async function estadisticas(b, url, dir) {
  const errs = [], p = await b.newPage({viewport: {width: 390, height: 844}, acceptDownloads: true});
  p.on('pageerror', e => errs.push('error de página: ' + e.message));
  await p.goto(url);
  await p.evaluate(e => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, track: 'tecnico', all: true, skipBasics: true, xp: 50, done: {}, srs: {}, placement: {skipped: true}, stats: {ex: e, min: 20}})), ESTAT);
  await p.reload(); await p.waitForSelector('#app h1');
  // Estadísticas se redibuja cada vez que llega el contenido de una ruta: se espera a que lleguen todas (condición, no un retardo)
  // para que ningún redibujado caiga entre rellenar el recordatorio y pulsar el botón.
  await p.evaluate(async () => { const c = (await import('./src/content.js')).cuerpos(); if (c) await c; });
  await p.click('[data-act=stats]'); await p.waitForSelector('.destrezas');
  const txt = await p.locator('.destrezas').innerText();
  for (const d of ['Cálculo', 'Gráficos', 'Criterio']) if (!txt.includes(d)) errs.push('falta la destreza ' + d);
  if (!txt.includes('la más floja')) errs.push('no marca la destreza más floja');
  if (await p.locator('[data-act=weakd][data-d=calculo]').count() !== 1 || await p.locator('[data-act=weakd][data-d=criterio]').count() !== 0) errs.push('botones «Practicar» por destreza mal');
  await p.fill('#rec-hora', '07:30'); await p.selectOption('#rec-dias', '1');
  const [dl] = await Promise.all([p.waitForEvent('download', {timeout: 5000}), p.click('[data-act=recordatorio]')]);
  const f = await dl.createReadStream(), chunks = []; for await (const c of f) chunks.push(c);
  const ics = Buffer.concat(chunks).toString('utf8');
  if (dl.suggestedFilename() !== 'rango-recordatorio.ics') errs.push('nombre de descarga: ' + dl.suggestedFilename());
  if (!ics.includes('BEGIN:VCALENDAR\r\n') || !ics.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR') || !/DTSTART:\d{8}T073000\r\n/.test(ics) || !ics.includes('BEGIN:VALARM')) errs.push('el .ics descargado no es el esperado');
  const g = JSON.parse(await p.evaluate(() => localStorage.getItem('rango.v1')));
  if (!g.recordatorio || g.recordatorio.hora !== '07:30' || g.recordatorio.laborables !== true) errs.push('no se guarda la preferencia del recordatorio');
  // Un solo botón principal; interruptor y meta conservan el foco con Espacio.
  const prim = await p.locator('.estad .btn.primary:visible').count();
  if (prim > 1) errs.push('estadísticas: ' + prim + ' botones principales');
  await p.focus('[data-act=sonido]');
  const sn0 = await p.getAttribute('[data-act=sonido]', 'aria-checked');
  await p.keyboard.press('Space');
  const sn1 = await p.getAttribute('[data-act=sonido]', 'aria-checked');
  if (sn0 === sn1 || await p.evaluate(() => document.activeElement.dataset.act) !== 'sonido') errs.push('sonidos: Espacio no alterna o pierde el foco');
  await p.focus('[data-act=meta][data-m="80"]'); await p.keyboard.press('Space');
  if (await p.evaluate(() => document.activeElement.dataset.act + document.activeElement.dataset.m) !== 'meta80' || await p.locator('[data-act=meta][aria-pressed=true]').count() !== 1) errs.push('meta: Espacio pierde el foco o no deja un solo activo');
  if (dir) await p.screenshot({path: `${dir}/estadisticas-movil.png`, fullPage: true});
  await p.click('[data-act=weakd][data-d=calculo]'); await p.waitForSelector('.lesson');
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  await p.close(); return errs.length;
}

// Bienvenida: la línea de privacidad de la lista de espera se ve solo cuando la lista está activa (con y sin LISTA_ESPERA/CONTACTO).
async function bienvenidaPrivacidad(b, url) {
  const errs = [];
  const casos = [
    ['desactivada', null, false],
    ['con formulario', ['LISTA_ESPERA', 'https://example.com/f'], true],
    ['con correo', ['CONTACTO', 'hola@example.com'], true]
  ];
  for (const [nom, extra, visible] of casos) {
    const p = await b.newPage({viewport: {width: 390, height: 844}});
    // Se vacían CONTACTO, OPINION y LISTA_ESPERA para no depender de lo configurado en el despliegue, y se pone solo lo que pide el caso.
    await p.route('**/src/config.js', async r => {
      const resp = await r.fetch();
      let txt = (await resp.text()).replace(/export const (CONTACTO|OPINION|LISTA_ESPERA)='[^']*';/g, "export const $1='';");
      if (extra) txt = txt.replace(`export const ${extra[0]}='';`, `export const ${extra[0]}='${extra[1]}';`);
      await r.fulfill({response: resp, body: txt});
    });
    p.on('pageerror', e => errs.push('error de página: ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push('consola: ' + m.text()));
    await p.goto(url + 'bienvenida.html'); await p.waitForSelector('h1');
    await p.waitForFunction(() => document.getElementById('espera-txt').textContent !== '', null, {timeout: 5000}).catch(() => errs.push('bienvenida.js no llega a rellenar el responsable'));
    const vis = await p.locator('#espera-priv').isVisible();
    if (vis !== visible) errs.push(`lista de espera ${nom}: la línea de privacidad ${vis ? 'se ve' : 'no se ve'} y ${visible ? 'debería verse' : 'debería ocultarse'}`);
    if (visible) {
      const tx = await p.locator('#espera-txt').textContent();
      const hayForm = /formulario lo gestiona/.test(tx), hayCorreo = /programa de correo/.test(tx);
      if (nom === 'con formulario' ? !hayForm || hayCorreo : !hayCorreo || hayForm) errs.push(`lista de espera ${nom}: el texto de privacidad no corresponde al modo (${tx.slice(0, 60)})`);
    }
    if (visible && !(await p.locator('#espera-priv a[href="./?privacidad"]').isVisible())) errs.push(`lista de espera ${nom}: falta el enlace a la política`);
    await p.close();
  }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// «Danos tu opinión»: sin OPINION ni CONTACTO no hay botón; con formulario abre una pestaña nueva; con correo, un mailto.
async function opinion(b, url) {
  const errs = [];
  for (const [nom, extra, esperado] of [['sin destino', null, 0], ['con formulario', ['OPINION', 'https://example.com/f'],  1], ['con correo', ['CONTACTO', 'hola@example.com'],  1]]) {
    const p = await b.newPage({viewport: {width: 390, height: 844}});
    // Se vacían CONTACTO, OPINION y LISTA_ESPERA para no depender de lo configurado en el despliegue, y se pone solo lo que pide el caso.
    await p.route('**/src/config.js', async r => {
      const resp = await r.fetch();
      let txt = (await resp.text()).replace(/export const (CONTACTO|OPINION|LISTA_ESPERA)='[^']*';/g, "export const $1='';");
      if (extra) txt = txt.replace(`export const ${extra[0]}='';`, `export const ${extra[0]}='${extra[1]}';`);
      await r.fulfill({response: resp, body: txt});
    });
    p.on('pageerror', e => errs.push(nom + ': error de página: ' + e.message));
    await p.goto(url);
    await p.evaluate(() => localStorage.setItem('rango.v1', JSON.stringify({legal: 99, skipBasics: true, track: 'tecnico', objetivo: 'tecnico', xp: 50})));
    await p.reload(); await p.waitForSelector('#menu-b');
    await p.click('#menu-b'); await p.waitForSelector('#menu-p');
    const n = await p.locator('#menu-p [data-act=opinion]').count(), pie = await p.locator('.foot-home [data-act=opinion]').count();
    if (pie !== n) errs.push(nom + ': el pie y el menú no coinciden');
    if (n !== (esperado ? 1 : 0)) errs.push(`${nom}: botones «opinión» ${n}, esperados ${esperado}`);
    if (extra && extra[0] === 'OPINION') {
      const [pop] = await Promise.all([p.waitForEvent('popup', {timeout: 3000}).catch(() => null), p.click('#menu-p [data-act=opinion]')]);
      if (!pop) errs.push(nom + ': no abre una pestaña nueva'); else await pop.close();
    }
    await p.close();
  }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// Carga: mientras llega el contenido se ve la pantalla de carga; si no llega, un mensaje con «Reintentar» que funciona.
async function cargaFallida(b, url) {
  const p = await b.newPage({viewport: {width: 390, height: 844}}), errs = [];
  let cortar = true;
  await p.route('**/units.json', r => cortar ? r.abort() : r.continue());
  await p.goto(url); await p.waitForSelector('#reintentar', {timeout: 5000}).catch(() => errs.push('sin contenido no aparece el mensaje con «Reintentar»'));
  cortar = false;
  if (!errs.length) { await p.click('#reintentar'); await p.waitForSelector('.legal, .top', {timeout: 5000}).catch(() => errs.push('«Reintentar» no vuelve a cargar la app')); }
  const q = await b.newPage({viewport: {width: 390, height: 844}});
  await q.route('**/units.json', async r => { await new Promise(s => setTimeout(s, 800)); r.continue(); });
  await q.goto(url, {waitUntil: 'commit'}); await q.waitForSelector('.arranque', {timeout: 3000}).catch(() => errs.push('no se ve la pantalla de carga'));
  await q.waitForSelector('.legal, .top', {timeout: 5000}).catch(() => errs.push('la app no arranca tras la carga lenta'));
  // El inicio se pinta solo con el esqueleto: si los ejercicios (cuerpos) no llegan, abrir una lección avisa y, al volver la red, funciona.
  // Sin service worker: sus peticiones no pasan por p.route y, si llega a controlar la página (según cuánto tarde el primer clic,
  // p. ej. esperando a que acabe la animación de entrada de las velas), el fallo simulado de los cuerpos no se produce.
  const w = await b.newPage({viewport: {width: 390, height: 844}, serviceWorkers: 'block'});
  let sinCuerpos = true;
  await w.route('**/cuerpos-*.json', r => sinCuerpos ? r.abort() : r.continue());
  await w.addInitScript(() => { if (!localStorage.getItem('rango.v1')) localStorage.setItem('rango.v1', JSON.stringify({legal: 99, xp: 50, track: 'basico', done: {}, placement: {skipped: true}, objetivo: 'basico', guias: {}, all: true})); });
  await w.goto(url); await w.waitForSelector('.home', {timeout: 5000}).catch(() => errs.push('sin los cuerpos el inicio no se pinta'));
  await w.click('.node[data-act=open]'); await w.waitForSelector('#toast:not([hidden])', {timeout: 3000}).catch(() => errs.push('sin los cuerpos, abrir una lección no avisa'));
  if (await w.locator('.q').count()) errs.push('sin los cuerpos se abrió una lección sin ejercicios');
  sinCuerpos = false; await w.waitForSelector('#toast', {state: 'hidden', timeout: 10000});  // el aviso del intento fallido (2,4 s o más) ya se ha retirado
  await w.click('.node[data-act=open]'); await w.waitForSelector('.q, .guia', {timeout: 5000}).catch(() => errs.push('con los cuerpos de vuelta, la lección no se abre'));
  await w.close();
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  await p.close(); await q.close(); return errs.length;
}

// Caso ramificado: se juega entero por el camino del método en móvil claro (entrada desde «Hoy», decisión, consecuencia y resultado).
async function casoRamificado(b, url, dir, id, esperado) {
  const caso = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/content/ramas', id + '.json'), 'utf8'));
  const errs = [], pe = [];
  const p = await b.newPage({viewport: {width: 390, height: 844}, colorScheme: 'light'});
  p.on('pageerror', e => pe.push(e.message));
  await p.goto(url);
  await p.evaluate(x => { localStorage.clear(); localStorage.setItem('rango.v1', JSON.stringify(x)); }, {legal: 99, all: true, skipBasics: true, track: caso.track, xp: 50, done: {}, placement: {skipped: true}, guias: Object.fromEntries(units.filter(u => u.guia).map(u => [u.id, 1]))});
  await p.reload(); await p.waitForSelector('.home'); await p.waitForSelector('html[data-extras]', {state: 'attached'});
  const ancho = async q => { if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) errs.push('desbordamiento horizontal en ' + q); };
  if (!(await p.locator(`.hoy-row.rama-fila .btn.line[data-act=rama][data-id=${id}]`).count())) errs.push('«Hoy» no ofrece el caso como botón secundario');
  await p.click('.hoy-row.rama-fila [data-act=rama]');
  let nodo = caso.inicio, k = 0;
  while (caso.nodos[nodo].tipo === 'decision') {
    const n = caso.nodos[nodo], i = n.opciones.findIndex(o => o.calidad === 'buena');
    await p.waitForSelector('[data-act=ramaok]');
    if (caso.medida === 'pct' && (!(await p.locator('.rama-estado').count()) || /Stop|Riesgo abierto/.test(await p.locator('.rama-estado').innerText()))) errs.push(`${nodo}: el panel de la cartera debe mostrar liquidez y peso, sin stop`);
    if ((caso.medida === 'opciones' || (caso.medida === 'hipoteca' && k > 0)) && (!(await p.locator('.rama-estado').count()) || /Stop|Riesgo abierto/.test(await p.locator('.rama-estado').innerText()))) errs.push(`${nodo}: el panel debe mostrar el estado de ${caso.medida}, sin stop`);
    if (caso.medida === 'hipoteca' && k > 0 && !/Cuota mensual/.test(await p.locator('.rama-estado').innerText())) errs.push(`${nodo}: el panel de la hipoteca debe mostrar la cuota`);
    if (!(await p.locator('[data-act=ramaok]').isDisabled())) errs.push(`${nodo}: «Confirmar» debe estar desactivado hasta elegir`);
    if ((await p.locator('.opt').count()) !== n.opciones.length) errs.push(`${nodo}: número de opciones`);
    await ancho(nodo);
    if (dir) await p.screenshot({path: path.join(dir, `${esperado.pref}-${k + 1}-decision.png`), fullPage: true});
    await p.click(`[data-act=ramapick][data-i="${i}"]`);
    if ((await p.locator('.opt.sel').count()) !== 1 || await p.locator('[data-act=ramaok]').isDisabled()) errs.push(`${nodo}: elegir no activa «Confirmar»`);
    await p.click('[data-act=ramaok]'); await p.waitForSelector('[data-act=ramasig]');
    if (!(await p.locator('.fb.good').innerText()).includes('Acorde al método') || !(await p.locator('.rama-cons').count())) errs.push(`${nodo}: la consecuencia no muestra el veredicto del método`);
    await ancho(nodo + ' (consecuencia)');
    if (dir) await p.screenshot({path: path.join(dir, `${esperado.pref}-${k + 1}-consecuencia.png`), fullPage: true});
    await p.click('[data-act=ramasig]'); nodo = n.opciones[i].next; k++;
  }
  await p.waitForSelector('.rama-fin');
  const f = norm(await p.locator('.rama-fin').innerText());
  for (const x of [...esperado.textos, 'Decisiones del método', '+30 XP']) if (!f.includes(x)) errs.push('el resultado no muestra «' + x + '»');
  if ((await p.locator('.rama-fin .btn.primary').count()) !== 1) errs.push('el resultado debe tener un solo botón principal');
  await ancho('resultado');
  if (dir) await p.screenshot({path: path.join(dir, `${esperado.pref}-final.png`), fullPage: true});
  const xp = await p.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')).xp);
  if (xp !== 80) errs.push('XP tras el caso: ' + xp + ' (esperado 80)');
  if (caso.medida && /\bR\b/.test(f.replace(/\bR\b(?= ÷)/g, ''))) errs.push('el resultado de un caso sin stop no debe hablar de R');
  await p.click('[data-act=ramarepetir]'); await p.waitForSelector('[data-act=ramaok]');
  await p.click('[data-act=ramasalir]'); await p.waitForSelector('.home');
  if (pe.length) errs.push('errores de página: ' + pe.join(' | '));
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  await p.close(); return errs.length;
}

// Calculadora del ejercicio «num»: abrir, teclear, dividir entre 0, «Usar resultado», Escape y que no se pierda lo escrito.
async function calculadora(b, url, dir) {
  const errs = [], pe = [];
  const L = lecciones.find(l => l.tipos.has('num') && l.track === 'basico') || lecciones.find(l => l.tipos.has('num'));
  for (const [nom, esq] of [['light', 'light'], ['dark', 'dark']]) {
    const p = await b.newPage({viewport: {width: 390, height: 844}, colorScheme: esq});
    p.on('pageerror', e => pe.push(e.message));
    await p.goto(url);
    await p.evaluate(x => localStorage.setItem('rango.v1', JSON.stringify(x)), {legal: 99, all: true, skipBasics: true, track: L.track, done: {}, srs: {}, placement: {skipped: true}, tarjetas: todasTarj});
    await p.reload(); await p.click(`[data-act=open][data-id="${L.id}"]`); await p.waitForSelector('#app h1.q');
    let g = 0;
    while (g++ < 14 && !(await p.locator('#numIn').count())) { await responder(p); await p.click('[data-act=next]'); }
    if (!(await p.locator('#numIn').count())) { errs.push(nom + ': no sale ningún ejercicio num'); await p.close(); continue; }
    const q = norm(await p.locator('.q').innerText()), ex = exs.find(e => e.q === q) || exs.flatMap(e => (e.variantes || []).map(v => ({...e, ...v}))).find(e => e.q === q);
    const a = String(ex.a).replace('.', ',');
    const tecla = async c => p.click(`[data-act=calctecla][data-k="${c}"]`);
    if (!(await p.locator('.calc-b.btn.ghost').count()) || await p.locator('.calc-b').getAttribute('aria-expanded') !== 'false' || !(await p.locator('#calcPanel').isHidden())) errs.push(nom + ': el botón «Calculadora» debe ser secundario y el panel estar cerrado');
    await p.fill('#numIn', '7');
    await p.click('.calc-b');
    if (await p.locator('.calc-b').getAttribute('aria-expanded') !== 'true' || !(await p.locator('#calcPanel').isVisible())) errs.push(nom + ': no se abre el panel');
    if (await p.inputValue('#numIn') !== '7') errs.push(nom + ': abrir la calculadora pierde lo escrito');
    // División entre 0.
    for (const c of ['1', '÷', '0', '=']) await tecla(c);
    if (!/dividir entre 0/.test(await p.locator('#calcRes').innerText())) errs.push(nom + ': 1÷0 no avisa de la división entre 0');
    await tecla('C');
    // (a × 2) ÷ 2 con los botones; Escape cierra y devuelve el foco.
    for (const c of ['(', ...a.split(''), '×', '2', ')', '÷', '2', '=']) await tecla(c);
    if (norm(await p.locator('#calcRes').innerText()) !== a) errs.push(`${nom}: la calculadora da «${await p.locator('#calcRes').innerText()}» y debería dar ${a}`);
    if (dir && nom === 'light') await p.screenshot({path: `${dir}/calc-light.png`, fullPage: true}); else if (dir) await p.screenshot({path: `${dir}/calc-dark.png`, fullPage: true});
    await p.keyboard.press('Escape');
    if (await p.locator('.calc-b').getAttribute('aria-expanded') !== 'false' || !(await p.evaluate(() => document.activeElement.classList.contains('calc-b')))) errs.push(nom + ': Escape no cierra el panel ni devuelve el foco');
    await p.click('.calc-b');
    if ((await p.locator('#calcExpr').innerText()).replace(/\s/g, '') !== a) errs.push(nom + ': tras «=» la operación debe pasar a ser el resultado ' + a);
    // Teclado físico dentro del panel, «Usar resultado»: copia al campo, foco en él y «Comprobar» listo.
    await p.locator('[data-act=calctecla]').first().focus(); await p.keyboard.type('*2/2');   // tras «=» el operador continúa desde el resultado
    await tecla('=');   // Enter con el foco en una tecla la activa de forma nativa (no evalúa «=»)
    await p.click('[data-act=calcusar]');
    if (await p.inputValue('#numIn') !== a) errs.push(`${nom}: «Usar resultado» pone «${await p.inputValue('#numIn')}» en el campo y debería poner ${a}`);
    if (!(await p.evaluate(() => document.activeElement.id === 'numIn'))) errs.push(nom + ': el foco no queda en el campo');
    if (await p.locator('[data-act=check]').isDisabled() || !(await p.locator('#calcPanel').isHidden())) errs.push(nom + ': «Comprobar» debe quedar listo y el panel cerrado');
    await p.click('[data-act=check]');
    if (!(await p.locator('.fb.good').count())) errs.push(nom + ': la respuesta calculada no se da por buena');
    await p.close();
  }
  if (pe.length) errs.push('errores de página: ' + pe.join(' | '));
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// Diario de operaciones: anotar una operación abierta, cerrarla, ver las cifras con 3 o más, errores, desbordamiento y recarga.
async function diario(b, url, dir) {
  const errs = [], pe = [];
  for (const [tag, vp, scheme] of [['m-light', {width: 390, height: 844}, 'light'], ['m-dark', {width: 390, height: 844}, 'dark'], ['d-light', {width: 1280, height: 900}, 'light']]) {
    const p = await b.newPage({viewport: vp, colorScheme: scheme});
    p.on('pageerror', e => pe.push(e.message));
    await p.goto(url);
    await p.evaluate(x => { localStorage.clear(); localStorage.setItem('rango.v1', JSON.stringify(x)); }, {legal: 99, all: true, skipBasics: true, track: 'tecnico', done: {}, placement: {skipped: true}});
    await p.reload(); await p.waitForSelector('.home');
    const ancho = async q => { if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) errs.push(tag + ': desbordamiento horizontal en ' + q); };
    await p.click('[data-act=herramientas]');
    if (!(await p.locator('[data-act=diario]').count())) { errs.push(tag + ': Herramientas no ofrece el diario'); await p.close(); continue; }
    await p.click('[data-act=diario]'); await p.waitForSelector('.dia');
    if (!(await p.locator('.cmpres').innerText()).includes('Todavía no has anotado')) errs.push(tag + ': el diario vacío no lo dice');
    if (await p.locator('.btn.primary:visible').count() !== 1) errs.push(tag + ': la lista del diario debe tener un solo botón principal');
    const nueva = async (act, ent, st, n, sal, sh) => {
      await p.click('[data-act=dianueva]'); await p.waitForSelector('#dForm');
      await p.fill('#d-activo', act); await p.fill('#d-entrada', ent); await p.fill('#d-stop', st); await p.fill('#d-acciones', n); await p.fill('#d-comision', '2');
      if (sal) await p.fill('#d-salida', sal);
      if (sh) await p.click(`[data-act=diaplan][data-v=${sh}]`);
      return p;
    };
    // Primera operación: abierta, con riesgo en directo y errores si el stop está del lado equivocado.
    await nueva('Brisal', '50,5', '52', '100', '');
    await p.click('[data-act=diaguardar]'); await p.waitForSelector('#dErr');
    if (!(await p.locator('#dErr').innerText()).includes('por debajo de la entrada')) errs.push(tag + ': no avisa de un stop por encima en un largo');
    if (await p.evaluate(() => document.activeElement.id) !== 'dErr') errs.push(tag + ': el foco no va al aviso de errores');
    await ancho('formulario con errores');
    await p.fill('#d-stop', '48,5');
    if (!(await p.locator('#dVivo').innerText()).includes('Riesgo inicial: 200,00 €')) errs.push(tag + ': el riesgo inicial no sale en directo: ' + await p.locator('#dVivo').innerText());
    await p.fill('#d-salida', '55');
    const vivo = (await p.locator('#dVivo').innerText()).replace(/ /g, ' ');
    if (!vivo.includes('+448,00 €') || !vivo.includes('+2,24 R')) errs.push(tag + ': resultado en directo incorrecto: ' + vivo);
    await p.fill('#d-salida', '');
    if (await p.locator('#dPlan').isVisible()) errs.push(tag + ': sin salida no debe preguntar por el plan');
    await ancho('formulario');
    if (dir && tag !== 'd-dark') await p.screenshot({path: path.join(dir, `diario-formulario-${tag}.png`), fullPage: true});
    await p.click('[data-act=diaguardar]'); await p.waitForSelector('.dia-row');
    if (!(await p.locator('.dia-ab').count())) errs.push(tag + ': la operación abierta no se marca como abierta');
    // Cerrarla desde la lista, con plan no y motivo.
    await p.click('[data-act=diaeditar][data-cerrar]'); await p.waitForSelector('#dForm');
    if (await p.evaluate(() => document.activeElement.id) !== 'd-salida') errs.push(tag + ': «Cerrar» debe dejar el foco en el precio de salida');
    await p.fill('#d-salida', '55');
    if (!(await p.locator('#dPlan').isVisible())) errs.push(tag + ': con salida debe preguntar por el plan');
    await p.click('[data-act=diaplan][data-v=no]'); await p.selectOption('#d-motivo', 'fomo');
    if ((await p.locator('[data-act=diaplan][data-v=no]').getAttribute('aria-pressed')) !== 'true') errs.push(tag + ': el «No» no queda pulsado');
    await p.click('[data-act=diaguardar]'); await p.waitForSelector('.dia-row');
    if (await p.locator('.dia-ab').count()) errs.push(tag + ': tras cerrarla sigue abierta');
    let tx = (await p.locator('.dia').innerText()).replace(/ /g, ' ');
    if (!tx.includes('+2,24 R') || !tx.includes('+448,00 €') || !tx.includes('aún no hay lecturas')) errs.push(tag + ': tras una operación cerrada: ' + tx.slice(0, 300));
    // Dos más (una corta y una perdedora): con 3 cerradas salen las lecturas y el gráfico.
    await nueva('Atlas', '80', '84', '50', '76', 'si'); await p.click('[data-act=dialado][data-v=corto]'); await p.click('[data-act=diaguardar]'); await p.waitForSelector('.dia-row');
    await nueva('Nébula', '20', '19', '200', '18', 'si'); await p.click('[data-act=diaguardar]'); await p.waitForSelector('.dia-row');
    tx = (await p.locator('.dia').innerText()).replace(/ /g, ' ');
    for (const x of ['R total', 'Esperanza por operación', 'Acierto', 'Operaciones cerradas', 'Mayor racha de pérdidas', 'Plan seguido', 'Ganancia media']) if (!tx.includes(x)) errs.push(tag + ': faltan las cifras («' + x + '»)');
    if (!tx.includes('Operaciones cerradas\n3') && !/Operaciones cerradas\s+3/.test(tx)) errs.push(tag + ': debe haber 3 operaciones cerradas');
    if (!(await p.locator('svg[role=img] rect.dia-up').count()) || !(await p.locator('svg[role=img] rect.dia-dn').count())) errs.push(tag + ': el gráfico de R no tiene barras de las dos clases');
    if (!((await p.locator('svg[role=img]').first().getAttribute('aria-label')) || '').includes('3 operaciones cerradas')) errs.push(tag + ': el gráfico no tiene nombre accesible');
    if (await p.locator('.btn.primary:visible').count() !== 1) errs.push(tag + ': la lista con operaciones debe tener un solo botón principal');
    await ancho('lista con operaciones');
    if (dir) await p.screenshot({path: path.join(dir, `diario-lista-${tag}.png`), fullPage: true});
    // Recargar: sigue guardado. Borrar con confirmación.
    await p.reload(); await p.waitForSelector('.home'); await p.click('[data-act=herramientas]');
    if (!(await p.locator('.herr[aria-labelledby=herr-d]').innerText()).includes('3 operaciones')) errs.push(tag + ': Herramientas no muestra cuántas operaciones hay');
    await p.click('[data-act=diario]'); await p.waitForSelector('.dia-row');
    if (await p.locator('.dia-row').count() !== 3) errs.push(tag + ': tras recargar no están las 3 operaciones');
    await p.locator('[data-act=diaeditar]').first().click(); await p.waitForSelector('#dForm');
    await p.click('[data-act=diaborrar]');
    if (await p.locator('.dia-row').count() !== 0 && (await p.locator('[data-act=diaborrar]').innerText()) !== 'Pulsa otra vez para borrarla') errs.push(tag + ': borrar debe pedir confirmación');
    await p.click('[data-act=diaborrar]'); await p.waitForSelector('.dia-row');
    if (await p.locator('.dia-row').count() !== 2) errs.push(tag + ': tras borrar deben quedar 2 operaciones');
    // «Volver» regresa a Herramientas.
    await p.click('.lbar .x'); await p.waitForSelector('[data-act=rapida]');
    await p.close();
  }
  if (pe.length) errs.push('errores de página: ' + pe.join(' | '));
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

// Medición anónima propia: solo recuentos (visita con canal de origen, leccion1, leccion con ruta), nada con el interruptor apagado.
// Vídeo explicativo de la unidad (cabecera con «Guía» y «Vídeo explicativo», modal accesible): las peticiones a videos.getrango.app siempre se
// interceptan (en la prueba normal quedan retenidas, así `src` se mantiene; en la de fallo se abortan): nunca dependen de la red.
async function videoUnidad(b, url, dir) {
  const errs = [];
  let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { console.log('  axe-core no instalado: se omite la auditoría'); }
  const sd = dir ? path.join(dir, 'video') : null; if (sd) fs.mkdirSync(sd, {recursive: true});
  const U = units.find(u => u.id === 'acciones');  // la primera con vídeo (porque aún no lo tiene: SIN_VIDEO)
  const VID = 'https://videos.getrango.app/basico/01-basico-acciones-acciones-y-ordenes.mp4';
  const estado = {legal: 99, track: 'basico', objetivo: 'basico', placement: {skipped: true}, xp: 40, done: {zq1: {acc: 1}, zq2: {acc: 1}, 'porque-rev': {acc: 1}}, srs: {}, tarjetas: {}};
  const axeEn = async (p, nom) => {
    if (!AXE) return;
    await p.addScriptTag({content: AXE});
    const r = await p.evaluate(async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']})).violations.map(v => ({id: v.id, help: v.help, ej: v.nodes[0].target.join(' ')})));
    for (const v of r) errs.push(`${nom}: axe ${v.id} (${v.help}) en ${v.ej}`);
  };
  const nueva = async (scheme, vp, modo) => {
    const p = await b.newPage({viewport: vp, colorScheme: scheme, reducedMotion: 'no-preference', serviceWorkers: 'block', bypassCSP: true}), peticiones = [];
    p.on('pageerror', e => errs.push(scheme + ': ' + e.message));
    await p.route('https://videos.getrango.app/**', r => { peticiones.push(r.request().url()); if (modo === 'aborta') return r.abort('failed'); /* retenida: nunca responde */ });
    await p.goto(url); await p.evaluate(s => localStorage.setItem('rango.v1', JSON.stringify(s)), estado); await p.reload();
    await p.waitForSelector('#app h1'); await p.waitForSelector('html[data-extras]', {state: 'attached'});
    return {p, peticiones};
  };
  for (const [esq, vp, nom] of [['light', {width: 390, height: 844}, 'm-light'], ['dark', {width: 390, height: 844}, 'm-dark'], ['light', {width: 1280, height: 900}, 'd-light'], ['dark', {width: 1280, height: 900}, 'd-dark']]) {
    // 1) Cabecera con los dos botones en la misma fila (Guía a la izquierda), 44 px, y modal que abre, reproduce y cierra.
    {
      const {p, peticiones} = await nueva(esq, vp, 'retiene');
      const sec = p.locator(`section.unit:has([data-act=guia][data-id="${U.id}"])`);
      const g = sec.locator(`[data-act=guia][data-id="${U.id}"]`), v = sec.locator(`[data-act=video][data-id="${U.id}"]`);
      if (await v.count() !== 1) { errs.push(nom + ': la cabecera de la unidad 1 no tiene «Vídeo explicativo»'); await p.close(); continue; }
      const bg = await g.boundingBox(), bv = await v.boundingBox();
      if (!/V[ií]deo explicativo/.test(await v.innerText())) errs.push(nom + ': el botón debe decir «Vídeo explicativo»');
      if (bg.height < 44 || bv.height < 44) errs.push(`${nom}: los botones miden menos de 44 px (${bg.height}, ${bv.height})`);
      if (!(bv.x > bg.x + bg.width - 1) || Math.abs(bv.y - bg.y) > 4) errs.push(`${nom}: «Vídeo explicativo» debe ir a la derecha de «Guía» en la misma fila (${JSON.stringify([bg, bv])})`);
      if (bv.x + bv.width > vp.width) errs.push(nom + ': el botón de vídeo se sale de la pantalla');
      if (sd) await sec.screenshot({path: `${sd}/cabecera-${nom}.png`});
      await v.focus(); await v.click();
      const dlg = p.locator('[role=dialog]');
      await dlg.waitFor({timeout: 3000});
      if (await dlg.getAttribute('aria-modal') !== 'true') errs.push(nom + ': el diálogo debe llevar aria-modal');
      const lab = await dlg.getAttribute('aria-labelledby');
      if (!lab || !(await p.locator('#' + lab).innerText()).includes(U.title)) errs.push(nom + ': el diálogo debe llevar el nombre de la unidad como título');
      const vid = dlg.locator('video');
      // El src se asigna tras el import() diferido de videos.js: se espera (hasta 5 s) a que sea el esperado y solo entonces se juzga el valor final.
      await p.waitForFunction(v => document.querySelector('[role=dialog] video')?.getAttribute('src') === v, VID, {timeout: 5000}).catch(() => {});
      if (await vid.getAttribute('src') !== VID) errs.push(nom + ': el vídeo debe apuntar a ' + VID + ' y apunta a ' + await vid.getAttribute('src'));
      for (const a of ['controls', 'playsinline']) if (!(await vid.evaluate((e, a) => e.hasAttribute(a), a))) errs.push(nom + ': el vídeo debe llevar ' + a);
      if (await vid.getAttribute('preload') !== 'none') errs.push(nom + ': preload debe ser none');
      const bx = await dlg.boundingBox(), bvid = await vid.boundingBox();
      if (bvid.height > (await p.evaluate(() => innerHeight)) || bx.width > 520.5 || Math.abs(bvid.width / bvid.height - 9 / 16) > 0.02) errs.push(`${nom}: el vídeo debe ser 9:16 y caber en pantalla (${JSON.stringify(bvid)})`);
      const x = dlg.locator('[data-vid=cerrar]'), bxx = await x.boundingBox();
      if (bxx.height < 44 || bxx.width < 44 || !(await x.isVisible())) errs.push(nom + ': «Cerrar» debe verse y medir 44 px');
      if (await p.evaluate(() => document.activeElement.dataset.vid) !== 'cerrar') errs.push(nom + ': al abrir, el foco debe ir al botón Cerrar');
      if (await p.evaluate(() => getComputedStyle(document.documentElement).overflow) !== 'hidden' || !(await p.evaluate(() => document.getElementById('app').inert))) errs.push(nom + ': el fondo debe quedar bloqueado (scroll e inert)');
      for (let i = 0; i < 50 && !peticiones.some(u => u === VID); i++) await p.waitForTimeout(100);  // la petición llega tras asignar el src
      if (!peticiones.some(u => u === VID)) errs.push(nom + ': no se ha pedido el vídeo de la unidad: ' + JSON.stringify(peticiones));
      // Foco atrapado: Tab y Mayús+Tab dan la vuelta dentro del diálogo.
      for (let i = 0; i < 6; i++) { await p.keyboard.press('Tab'); if (!(await p.evaluate(() => !!document.activeElement.closest('[role=dialog]')))) { errs.push(nom + ': el foco se sale del diálogo con Tab'); break; } }
      await p.keyboard.press('Shift+Tab'); if (!(await p.evaluate(() => !!document.activeElement.closest('[role=dialog]')))) errs.push(nom + ': el foco se sale del diálogo con Mayús+Tab');
      if (sd) { await p.waitForTimeout(350); await p.screenshot({path: `${sd}/modal-${nom}.png`}); }
      if (esq === 'light' || nom === 'm-dark') { await p.emulateMedia({reducedMotion: 'reduce'}); await axeEn(p, nom + ' modal de vídeo'); }
      await p.keyboard.press('Escape');
      if (await p.locator('[role=dialog]').count()) errs.push(nom + ': Escape no cierra el diálogo');
      if (await p.evaluate(() => document.activeElement && document.activeElement.dataset.act + '/' + document.activeElement.dataset.id) !== 'video/' + U.id) errs.push(nom + ': al cerrar, el foco debe volver al botón «Vídeo explicativo»');
      if (await p.evaluate(() => getComputedStyle(document.documentElement).overflow) === 'hidden' || (await p.evaluate(() => document.getElementById('app').inert))) errs.push(nom + ': al cerrar se debe liberar el fondo');
      // Se reabre y se cierra con el botón; el vídeo se corta (sin src) y la unidad sigue jugable.
      await v.click(); await p.locator('[role=dialog]').waitFor(); await p.click('[data-vid=cerrar]');
      if (await p.locator('[role=dialog]').count() || await p.locator('video').count()) errs.push(nom + ': «Cerrar» debe quitar el modal y el vídeo');
      await p.click(`[data-act=open][data-id="${U.lessons[0].id}"]`); await p.waitForSelector('#app h1.q', {timeout: 5000}).catch(() => errs.push(nom + ': la unidad no se puede jugar tras el vídeo'));
      await p.close();
    }
  }
  // 2) Fallo de red: la petición se aborta; mensaje, «Reintentar» y la unidad sigue jugable.
  for (const esq of ['light', 'dark']) {
    const {p, peticiones} = await nueva(esq, {width: 390, height: 844}, 'aborta'), nom = 'fallo-' + esq;
    await p.click(`[data-act=video][data-id="${U.id}"]`);
    await p.locator('.vid-err:not([hidden])').waitFor({timeout: 4000}).catch(() => errs.push(nom + ': no aparece el mensaje de error'));
    const tx = await p.locator('.vid-err').innerText().catch(() => '');
    if (!tx.includes('No se ha podido cargar el vídeo. Comprueba la conexión e inténtalo de nuevo.') || !tx.includes('Reintentar')) errs.push(nom + ': mensaje o «Reintentar» ausentes: ' + tx);
    const r = p.locator('[data-vid=reintentar]'); if ((await r.boundingBox()).height < 44) errs.push(nom + ': «Reintentar» mide menos de 44 px');
    if (await p.evaluate(() => document.activeElement.dataset.vid) !== 'reintentar') errs.push(nom + ': el foco debe ir a «Reintentar»');
    if (sd) { await p.waitForTimeout(350); await p.screenshot({path: `${sd}/modal-error-${nom}.png`}); }
    await p.emulateMedia({reducedMotion: 'reduce'}); await axeEn(p, nom + ' error de vídeo');
    const n0 = peticiones.length; await r.click(); for (let i = 0; i < 50 && peticiones.length <= n0; i++) await p.waitForTimeout(100);
    if (peticiones.length <= n0) errs.push(nom + ': «Reintentar» no vuelve a pedir el vídeo');
    await p.keyboard.press('Escape');
    if (await p.locator('[role=dialog]').count()) errs.push(nom + ': Escape no cierra el diálogo de error');
    await p.click(`[data-act=open][data-id="${U.lessons[0].id}"]`); await p.waitForSelector('#app h1.q', {timeout: 5000}).catch(() => errs.push(nom + ': la unidad no se puede jugar tras fallar el vídeo'));
    await p.close();
  }
  // 3) Sin conexión (navigator.onLine=false): mensaje directo, sin pedir el vídeo.
  {
    const {p, peticiones} = await nueva('light', {width: 390, height: 844}, 'retiene');
    if (await p.locator('[data-act=video][data-id=porque]').count()) errs.push('«porque» no tiene vídeo (SIN_VIDEO): no debe ofrecer «Vídeo explicativo»');
    await p.context().setOffline(true);
    await p.click(`[data-act=video][data-id="${U.id}"]`);
    await p.locator('.vid-err:not([hidden])').waitFor({timeout: 4000}).catch(() => errs.push('sin conexión: no aparece el mensaje de error'));
    if (peticiones.length) errs.push('sin conexión no debe pedirse el vídeo: ' + JSON.stringify(peticiones));
    await p.context().setOffline(false); await p.keyboard.press('Escape'); await p.close();
  }
  if (errs.length) console.log(errs.map(e => '  - ' + e).join('\n'));
  return errs.length;
}
async function medicion(b, url, dir) {
  const errs = [];
  if (dir) fs.mkdirSync(dir, {recursive: true});
  const L0 = lecciones.find(l => l.track === 'basico').id;
  const URL_MED = '**/functions/v1/medir';
  // Solo se mide en producción (CUENTAS_HOST): el servidor de pruebas está en 127.0.0.1, así que se parchea config.js al servirlo (como BETA_HOST).
  // `prod: false` deja la configuración real (la medición no debe enviar nada). La petición se intercepta siempre: nunca sale a la red.
  const nuevo = async (vp, esq, {prod = true, sinSesion = true} = {}) => {
    const p = await b.newPage({viewport: vp, colorScheme: esq, reducedMotion: 'reduce', sinSesion, serviceWorkers: 'block'}), env = [];  // sin service worker: serviría config.js desde su caché y se saltaría el parche
    if (prod) await p.route('**/src/config.js', async r => { const resp = await r.fetch(); await r.fulfill({response: resp, headers: {...resp.headers(), 'cache-control': 'no-store'}, body: (await resp.text()).replace(/export const CUENTAS_HOST='[^']*';/, "export const CUENTAS_HOST='127.0.0.1';")}); });
    await p.route(URL_MED, r => { const q = r.request(); env.push({m: q.method(), cab: q.headers(), cuerpo: q.postData()}); return r.fulfill({status: 204, body: ''}); });
    p.on('pageerror', e => errs.push('error de página: ' + e.message));
    return {p, env};
  };
  const jugar = async p => { for (let g = 0; g < 14 && !(await p.locator('.res').count());) { if (await p.locator('[data-act=entendido]').count()) { await p.click('[data-act=entendido]'); continue; } g++; await responder(p); await p.click('[data-act=next]'); } };
  const evs = env => env.map(x => { try { return JSON.parse(x.cuerpo); } catch (e) { return {malo: x.cuerpo}; } });
  const ESTADO = {legal: 99, track: 'basico', all: true, skipBasics: true, xp: 50, done: {}, srs: {}, placement: {skipped: true}};
  // 1. Usuario nuevo con ?utm_source=TikTok: visita con origen; la primera lección de Básico envía leccion1 y leccion con su ruta.
  {
    const {p, env} = await nuevo({width: 390, height: 844}, 'light');
    await p.goto(url + '?utm_source=TikTok&utm_medium=video'); await p.waitForSelector('[data-act=empezar]');
    await p.waitForTimeout(300);
    let e = evs(env);
    if (e.length !== 1 || e[0].e !== 'visita' || e[0].o !== 'tiktok' || Object.keys(e[0]).sort().join() !== 'e,o') errs.push('la visita con utm_source debe enviar {e:visita,o:tiktok}: ' + JSON.stringify(e));
    if (env[0] && (env[0].m !== 'POST' || !/^text\/plain/.test(env[0].cab['content-type'] || '') || env[0].cab.authorization || env[0].cab.apikey || env[0].cab.cookie)) errs.push('la petición debe ser POST text/plain sin cabeceras de autenticación ni cookies: ' + JSON.stringify(env[0] && env[0].cab));
    if (/utm_/.test(p.url())) errs.push('la dirección debe quedar sin utm_*');
    const antes = await p.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()));
    await p.click('[data-act=empezar]'); await p.waitForSelector('#app h1.q');
    await jugar(p);
    if (!(await p.locator('text=Lección completada').count())) errs.push('no se completa la primera lección');
    await p.waitForTimeout(200);
    e = evs(env);
    const des = e.slice(1).map(x => JSON.stringify(x)).sort().join('|');
    if (e.length !== 3 || des !== JSON.stringify({e: 'leccion', r: 'basico'}) + '|' + JSON.stringify({e: 'leccion1'})) errs.push('la primera lección debe enviar leccion1 y leccion con su ruta: ' + JSON.stringify(e));
    const st = await p.evaluate(() => localStorage.getItem('rango.v1'));
    if (/tiktok|leccion1|visita/.test(st) || /tiktok/.test(await p.evaluate(() => JSON.stringify({...localStorage})))) errs.push('la medición no debe guardar nada en el dispositivo');
    const claves = await p.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()));
    if (JSON.parse(claves).some(k => !JSON.parse(antes).includes(k) && !/^rango\.v1$/.test(k))) errs.push('claves nuevas en localStorage: ' + claves);
    // La segunda lección ya no es la primera: solo leccion.
    const n0 = env.length;
    await p.click('.res [data-act=siguiente]').catch(() => {});
    if (await p.locator('#app h1.q').count() || await p.waitForSelector('#app h1.q', {timeout: 3000}).catch(() => null)) { await jugar(p); await p.waitForTimeout(200); const e2 = evs(env).slice(n0); if (e2.some(x => x.e === 'leccion1') || !e2.some(x => x.e === 'leccion')) errs.push('la segunda lección debe enviar solo leccion: ' + JSON.stringify(e2)); }
    await p.close();
  }
  // 2. Visita sin origen (sin utm ni referrer externo): sin «o». El navegador de pruebas con GPC arranca con la medición apagada.
  {
    const {p, env} = await nuevo({width: 390, height: 844}, 'light');
    await p.goto(url); await p.waitForSelector('[data-act=empezar]'); await p.waitForTimeout(200);
    const e = evs(env); if (e.length !== 1 || JSON.stringify(e[0]) !== '{"e":"visita"}') errs.push('una visita sin origen debe enviar solo {e:visita}: ' + JSON.stringify(e));
    await p.close();
  }
  // 2b. Abrir el vídeo de una unidad envía {e:video, r:ruta} una vez por apertura (la petición del vídeo se intercepta); con el interruptor apagado, nada.
  {
    const {p, env} = await nuevo({width: 390, height: 844}, 'light');
    await p.route('https://videos.getrango.app/**', r => r.abort('failed'));
    await p.goto(url); await p.evaluate(e => localStorage.setItem('rango.v1', JSON.stringify(e)), ESTADO); await p.reload(); await p.waitForSelector('#app h1'); await p.waitForTimeout(200);
    const n0 = env.length, bt = p.locator('[data-act=video]').first();
    await bt.click(); await p.waitForSelector('[role=dialog]'); await p.waitForTimeout(200);
    let e = evs(env).slice(n0); if (e.length !== 1 || JSON.stringify(e[0]) !== '{"e":"video","r":"basico"}') errs.push('abrir el vídeo debe enviar {e:video,r:basico}: ' + JSON.stringify(e));
    await p.click('[data-vid=reintentar]').catch(() => {}); await p.waitForTimeout(200);
    if (evs(env).slice(n0).length !== 1) errs.push('reintentar el vídeo no debe enviar otro evento');
    await p.keyboard.press('Escape'); await bt.click(); await p.waitForTimeout(200);
    if (evs(env).slice(n0).length !== 2) errs.push('cada apertura del vídeo envía un evento');
    await p.keyboard.press('Escape');
    await p.click('[data-act=stats]'); await p.click('[data-act=medir]'); await p.click('[data-act=home]'); await p.waitForSelector('[data-act=video]');
    const n1 = env.length; await p.locator('[data-act=video]').first().click(); await p.waitForTimeout(200);
    if (env.length !== n1) errs.push('con la medición apagada, abrir el vídeo no debe enviar nada');
    await p.close();
  }
  // 3. Interruptor en «Tu progreso» (390 px, claro y oscuro): apagado, no se envía nada (visita ni lecciones); encendido, vuelve a enviar.
  for (const esq of ['light', 'dark']) {
    const {p, env} = await nuevo({width: 390, height: 844}, esq);
    await p.goto(url); await p.evaluate(e => localStorage.setItem('rango.v1', JSON.stringify(e)), ESTADO); await p.reload(); await p.waitForSelector('#app h1');
    await p.waitForTimeout(200);
    if (evs(env).length < 1) errs.push(esq + ': con la medición activa debe enviarse la visita');
    await p.click('[data-act=stats]'); await p.waitForSelector('[data-act=medir]');
    const sw = p.locator('[data-act=medir]');
    if (await sw.getAttribute('role') !== 'switch' || await sw.getAttribute('aria-checked') !== 'true' || !(await sw.innerText()).includes('Enviar estadísticas anónimas de uso')) errs.push(esq + ': el interruptor debe ser un switch activo con su etiqueta');
    if ((await sw.evaluate(e => e.getBoundingClientRect().height)) < 44) errs.push(esq + ': el interruptor mide menos de 44 px');
    await sw.scrollIntoViewIfNeeded();
    if (dir) await p.screenshot({path: `${dir}/medicion-interruptor-${esq}-390-activo.png`});
    await sw.click(); await p.waitForTimeout(100);
    if (await p.locator('[data-act=medir]').getAttribute('aria-checked') !== 'false' || (await p.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')).medir)) !== false) errs.push(esq + ': apagar el interruptor no se guarda');
    if (await p.evaluate(() => document.activeElement && document.activeElement.dataset.act) !== 'medir') errs.push(esq + ': el interruptor pierde el foco al pulsarlo');
    if (dir) await p.screenshot({path: `${dir}/medicion-interruptor-${esq}-390.png`});
    const n0 = env.length;
    await p.goto(url + '?utm_source=tiktok'); await p.waitForSelector('#app h1'); await p.waitForTimeout(200);
    await p.click(`[data-act=open][data-id="${L0}"]`); await p.waitForSelector('#app h1.q'); await jugar(p);
    if (!(await p.locator('text=Lección completada').count())) errs.push(esq + ': no se completa la lección con la medición apagada');
    await p.waitForTimeout(300);
    if (env.length !== n0) errs.push(esq + ': con el interruptor apagado no debe enviarse nada: ' + JSON.stringify(evs(env).slice(n0)));
    if (esq === 'light') {  // volver a encender: se envía de nuevo
      await p.click('[data-act=home]'); await p.waitForSelector('[data-act=stats]'); await p.click('[data-act=stats]'); await p.waitForSelector('[data-act=medir]');
      await p.click('[data-act=medir]'); await p.waitForTimeout(100);
      if (await p.locator('[data-act=medir]').getAttribute('aria-checked') !== 'true') errs.push('volver a encender el interruptor no funciona');
      const n1 = env.length; await p.goto(url); await p.waitForSelector('#app h1'); await p.waitForTimeout(200);
      if (env.length !== n1 + 1) errs.push('encendida otra vez debe enviar la visita');
    }
    await p.close();
  }
  // 4. Global Privacy Control: un estado nuevo nace con la medición apagada y no envía nada.
  {
    const {p, env} = await nuevo({width: 390, height: 844}, 'light');
    await p.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {get: () => true, configurable: true}));
    await p.goto(url + '?utm_source=tiktok'); await p.waitForSelector('[data-act=empezar]'); await p.waitForTimeout(300);
    const st = await p.evaluate(() => localStorage.getItem('rango.v1'));
    if (env.length) errs.push('con Global Privacy Control no debe enviarse nada: ' + JSON.stringify(evs(env)));
    await p.click('[data-act=empezar]'); await p.waitForSelector('#app h1.q');
    if ((await p.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')).medir)) !== false) errs.push('con Global Privacy Control el estado nuevo debe nacer con medir:false');
    await p.close();
  }
  // 4b. Fuera de producción (127.0.0.1 de las pruebas, sin parchear): no se envía nada aunque la medición esté activa.
  {
    const {p, env} = await nuevo({width: 390, height: 844}, 'light', {prod: false});
    await p.goto(url + '?utm_source=tiktok'); await p.waitForSelector('[data-act=empezar]'); await p.waitForTimeout(300);
    await p.click('[data-act=empezar]'); await p.waitForSelector('#app h1.q'); await jugar(p); await p.waitForTimeout(200);
    if (env.length) errs.push('fuera de producción no debe enviarse nada: ' + JSON.stringify(evs(env)));
    await p.close();
  }
  // 4c. Sincronizar la elección (sesión simulada, servidor que guarda lo subido): apagar, sincronizar, encender y que siga encendido.
  {
    const {p} = await nuevo({width: 390, height: 844}, 'light', {sinSesion: false});
    let remoto = null; const subidas = [];
    await p.route('**/rest/v1/progreso**', r => {
      const q = r.request();
      if (q.method() === 'GET') return r.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(remoto ? [{estado: remoto}] : [])});
      remoto = JSON.parse(q.postData()).estado; subidas.push(remoto.medir); return r.fulfill({status: 204, body: ''});
    });
    const hasta = async v => { for (let k = 0; k < 60 && !(remoto && remoto.medir === v); k++) await p.waitForTimeout(250); };
    await p.goto(url); await p.evaluate(e => localStorage.setItem('rango.v1', JSON.stringify(e)), ESTADO); await p.reload(); await p.waitForSelector('#app h1');
    await p.click('[data-act=stats]'); await p.waitForSelector('[data-act=medir]');
    await p.waitForTimeout(1500);
    await p.click('[data-act=medir]'); await hasta(false);
    if (!remoto || remoto.medir !== false) errs.push('sync: apagar debe subirse como medir:false: ' + JSON.stringify(subidas));
    await p.reload(); await p.waitForSelector('#app h1'); await p.waitForTimeout(500);
    if ((await p.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')).medir)) !== false) errs.push('sync: tras sincronizar sigue apagado');
    await p.click('[data-act=stats]'); await p.waitForSelector('[data-act=medir]');
    await p.click('[data-act=medir]'); await hasta(true);
    if (!remoto || remoto.medir !== true) errs.push('sync: encender debe subirse como medir:true: ' + JSON.stringify(subidas));
    await p.reload(); await p.waitForSelector('#app h1'); await p.waitForTimeout(800);
    if ((await p.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')).medir)) !== true) errs.push('sync: tras apagar, sincronizar y encender, debe seguir encendido');
    await p.click('[data-act=stats]'); await p.waitForSelector('[data-act=medir]');
    if (await p.locator('[data-act=medir]').getAttribute('aria-checked') !== 'true') errs.push('sync: el interruptor debe verse encendido');
    // Otro dispositivo con una copia más antigua y la medición apagada: gana lo más reciente (encendida), no la elección más restrictiva.
    await p.evaluate(m => { const e = JSON.parse(localStorage.getItem('rango.v1')); e.medir = false; e.mod = m; localStorage.setItem('rango.v1', JSON.stringify(e)); }, (remoto.mod || 1) - 1);
    await p.reload(); await p.waitForSelector('#app h1'); await p.waitForTimeout(800);
    if ((await p.evaluate(() => JSON.parse(localStorage.getItem('rango.v1')).medir)) !== true) errs.push('sync: una copia más antigua con medir:false no debe apagar la elección más reciente');
    await p.close();
  }
  // 5. La política de privacidad describe la medición.
  {
    const {p} = await nuevo({width: 390, height: 844}, 'light');
    await p.goto(url + '?privacidad'); await p.waitForSelector('.legal');
    const tx = await p.locator('.legal').innerText();
    for (const x of ['Medición anónima', 'recuentos diarios', 'Irlanda', 'interés legítimo', 'lista cerrada', 'registros técnicos']) if (!tx.includes(x)) errs.push('la política de privacidad no menciona «' + x + '»');
    await p.close();
  }
  console.log('  ' + (errs.length ? errs.join('\n  ') : 'bien'));
  return errs.length;
}

(async () => {
  const s = await servidor(), url = `http://127.0.0.1:${s.address().port}/`;
  const b = await chromium.launch();
  // Los escenarios que preparan un estado a mano prueban «Hoy» completo (misiones, reto, teoría…): salvo que fijen `diasXp`, salen de
  // modo novato con tres días con XP de hace más de un mes. Se inyecta antes de que arranque la app, solo si ya hay un estado guardado.
  const nuevaPagina = b.newPage.bind(b);
  // Las cuentas están activas en localhost y, sin sesión, la app está en MODO DEMO (solo las tres primeras unidades de Básico; src/acceso.js).
  // Para que los recorridos sigan probando todo, cada página entra con una sesión simulada (localStorage, solo si no hay) y con Supabase
  // simulado (sin red). Las pruebas del modo demo y de la cuenta piden `sinSesion: true`.
  const UID_E2E = '11111111-2222-3333-4444-555555555555';
  b.newPage = async (o) => {
    const {sinSesion, ...opciones} = o || {};
    const p = await nuevaPagina(opciones);
    await p.route('https://*.supabase.co/**', r => {
      const u = r.request().url(), m = r.request().method();
      if (u.includes('/auth/v1/otp')) return r.fulfill({status: 200, contentType: 'application/json', body: '{}'});
      if (u.includes('/auth/v1/verify')) return r.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({access_token: 'a', refresh_token: 'r', expires_in: 3600, user: {id: UID_E2E, email: 'ana@ejemplo.es'}})});
      if (u.includes('/auth/v1/logout')) return r.fulfill({status: 204, body: ''});
      if (m === 'GET') return r.fulfill({status: 200, contentType: 'application/json', body: '[]'});
      return r.fulfill({status: 204, body: ''});
    });
    if (!sinSesion) await p.addInitScript(id => { try { if (!localStorage.getItem('rango.sesion')) localStorage.setItem('rango.sesion', JSON.stringify({access_token: 'a', refresh_token: 'r', expires_at: Date.now() + 36e8, user: {id, email: 'ana@ejemplo.es'}})); } catch (e) {} }, UID_E2E);
    // Turnstile (CAPTCHA de las cuentas) no se pide a Cloudflare: las auditorías no dependen de internet. El api.js falso define
    // window.turnstile; render llama al callback con un token falso (el widget no dibuja nada, como con appearance «interaction-only»).
    await p.route('https://challenges.cloudflare.com/**', r => r.fulfill({status: 200, contentType: 'application/javascript',
      body: "window.turnstile={n:0,render(c,o){const id='w'+(++this.n);setTimeout(()=>o.callback&&o.callback('token-falso-'+id),20);return id},reset(id){},remove(id){}};"}));
    await p.addInitScript(() => {
      try {
        const raw = localStorage.getItem('rango.v1'); if (!raw) return;
        const j = JSON.parse(raw); if (!j || typeof j !== 'object') return;
        let c = false;
        if (!('diasXp' in j)) { j.diasXp = {}; for (const n of [-45, -44, -43]) { const d = new Date(); d.setDate(d.getDate() + n); j.diasXp[d.toLocaleDateString('sv')] = 10; } c = true; }
        if (c) localStorage.setItem('rango.v1', JSON.stringify(j));
      } catch (e) {}
    });
    return p;
  };
  const MOVIL = ['m-light', {width: 390, height: 844}, 'light'];
  const MODOS = [MOVIL, ['m-dark', {width: 390, height: 844}, 'dark'], ['d-light', {width: 1280, height: 900}, 'light'], ['d-dark', {width: 1280, height: 900}, 'dark']];
  const dir = arg('--capturas'); if (dir) fs.mkdirSync(dir, {recursive: true});
  let ids, modos = MODOS;
  if (has('--todas')) { ids = lecciones.map(l => l.id); modos = [MOVIL]; }
  else if (arg('--lecciones')) ids = arg('--lecciones').split(',');
  else {
    // Muestra: la primera lección de cada ruta y una lección por cada tipo de ejercicio.
    const set = new Set();
    for (const t of ['basico', 'personal', 'pasiva', 'materias', 'fundamental', 'tecnico', 'derivados', 'cripto']) { const l = lecciones.find(l => l.track === t); if (l) set.add(l.id); }
    for (const t of new Set(exs.map(e => e.t))) { const l = lecciones.find(l => l.tipos.has(t)); if (l) set.add(l.id); }
    ids = [...set];
  }
  if (has('--herramientas')) { console.log('Herramientas:'); const f = await herramientas(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--cuenta')) { console.log('Cuenta:'); const f = await cuenta(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--video')) { console.log('Vídeo explicativo de la unidad:'); const f = await videoUnidad(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--medicion')) { console.log('Medición anónima:'); const f = await medicion(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--accesibilidad')) { console.log('Accesibilidad:'); const f = await auditar(b, url); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--demo')) { console.log('Modo demo (sin cuenta):'); const f = await demo(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--plegadas')) { console.log('Unidades plegadas:'); const f = await plegadas(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--tarjetas')) { console.log('Teoría intercalada y «Sin vidas»:'); const f = await tarjetasYVidas(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--juego')) { console.log('Juego:'); const f = await juego(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--base')) { console.log('Aviso de base:'); const f = await avisoBase(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--entrada')) { console.log('Entrada rápida (primera pantalla, ?ruta=, mudanza, copia):'); const f = await entrada(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--intro')) { console.log('Bienvenida y «Pregúntaselo a una IA»:'); const f = await introEIA(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--calculadora')) { console.log('Calculadora:'); const f = await calculadora(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  if (has('--diario')) { console.log('Diario de operaciones:'); const f = await diario(b, url, dir); await b.close(); s.close(); console.log(f ? `FALLOS: ${f}` : 'OK'); process.exit(f ? 1 : 0); }
  console.log(`Recorrido de ${ids.length} lecciones en ${modos.length} modo(s):`);
  let fallos = await recorrer(b, url, ids, modos, dir);
  if (!has('--lecciones') && !has('--todas')) { console.log('Guía (teclado y dedo):'); fallos += await guiaNavegacion(b, url); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Teoría (XP, «Ver teoría», fila de «Hoy»):'); fallos += await teoria(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Teoría intercalada y «Sin vidas» (repetir lo que falta):'); fallos += await tarjetasYVidas(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Vídeo explicativo de la unidad:'); fallos += await videoUnidad(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Juego (misiones, unidad completada, práctica rápida, cabecera estrecha):'); fallos += await juego(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Estadísticas (destrezas y recordatorio):'); fallos += await estadisticas(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Herramientas (tamaño de posición, curva de pago y DCF):'); fallos += await herramientas(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Menú de la cabecera:'); fallos += await menu(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Cuenta (pantalla propia, entradas y flujo del código):'); fallos += await cuenta(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Unidades plegadas:'); fallos += await plegadas(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Modo demo (sin cuenta):'); fallos += await demo(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) {
    console.log('Caso ramificado (camino del método):'); fallos += await casoRamificado(b, url, dir, 'tecnico-brisal-01', {pref: 'rama', textos: ['4 de 4', '+318,60 €', '+2,2 R']});
    console.log('Caso ramificado sin stop (Pasiva, camino del método):'); fallos += await casoRamificado(b, url, dir, 'pasiva-caida-01', {pref: 'rama-pasiva', textos: ['4 de 4', '+5.032,65 €', '+18,8 %', 'total aportado']});
    console.log('Caso ramificado de Fundamental (velas semanales, camino del método):'); fallos += await casoRamificado(b, url, dir, 'fundamental-tesis-01', {pref: 'rama-fundamental', textos: ['4 de 4', '+166,00 €', '+1,0 R']});
    console.log('Caso ramificado sin stop de Cripto (camino del método):'); fallos += await casoRamificado(b, url, dir, 'cripto-caida-01', {pref: 'rama-cripto', textos: ['4 de 4', '+2.380,55 €', '+6,6 %', 'total aportado']});
    console.log('Caso ramificado con opciones (Opciones, camino del método):'); fallos += await casoRamificado(b, url, dir, 'opciones-collar-01', {pref: 'rama-opciones', textos: ['4 de 4', '−344,00 $', '−3,4 %']});
    console.log('Caso ramificado de hipoteca (Finanzas, camino del método):'); fallos += await casoRamificado(b, url, dir, 'finanzas-hipoteca-01', {pref: 'rama-hipoteca', textos: ['3 de 3', '60.615,17 €', 'Intereses y comisiones']});
    console.log('Caso ramificado sin stop de Básico (camino del método):'); fallos += await casoRamificado(b, url, dir, 'basico-primera-01', {pref: 'rama-basico', textos: ['4 de 4', '+3.277,34 €', '+16,9 %', 'total aportado']});
    console.log('Caso ramificado sin stop de Materias primas (camino del método):'); fallos += await casoRamificado(b, url, dir, 'materias-roll-01', {pref: 'rama-materias', textos: ['4 de 4', '+1.396,98 €', '+4,0 %', 'total aportado']});
  }
  if (!has('--lecciones') && !has('--todas')) { console.log('Aviso de base:'); fallos += await avisoBase(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Entrada rápida (primera pantalla, ?ruta=, mudanza, copia):'); fallos += await entrada(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Bienvenida y «Pregúntaselo a una IA»:'); fallos += await introEIA(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Calculadora de los ejercicios num:'); fallos += await calculadora(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Diario de operaciones:'); fallos += await diario(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Política de privacidad directa:'); fallos += await privacidadDirecta(b, url); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Aviso legal directo:'); fallos += await legalDirecto(b, url); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Bienvenida: privacidad de la lista de espera:'); fallos += await bienvenidaPrivacidad(b, url); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Medición anónima:'); fallos += await medicion(b, url, dir); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Danos tu opinión:'); fallos += await opinion(b, url); }
  if (!has('--lecciones') && !has('--todas')) { console.log('Carga y fallo de carga:'); fallos += await cargaFallida(b, url); }
  if (!has('--sin-axe') && !has('--lecciones') && !has('--todas')) { console.log('Accesibilidad:'); fallos += await auditar(b, url); }
  await b.close(); s.close();
  console.log(fallos ? `FALLOS: ${fallos}` : 'OK');
  process.exit(fallos ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
