// Pruebas de la Edge Function «medir» (supabase/functions/medir) sin red ni Deno: lista blanca, saneado, origen y tamaño.
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const M = await import(pathToFileURL(path.join(root, 'supabase/functions/medir/logica.ts')).href);
const errs = [];
const ok = (c, m) => { if (!c) errs.push(m); };

const llamar = async (cuerpo, {origen = 'https://getrango.app', metodo = 'POST', falla = false} = {}) => {
  const filas = [];
  const cab = new Headers({'Content-Type': 'text/plain;charset=UTF-8'});
  if (origen) cab.set('Origin', origen);
  const r = await M.manejar(new Request('https://x.supabase.co/functions/v1/medir', {method: metodo, headers: cab, body: metodo === 'POST' ? cuerpo : undefined}),
    async f => { if (falla) throw new Error('db'); filas.push(f); });
  return {r, filas};
};

{
  let {r, filas} = await llamar('{"e":"visita","o":"TikTok"}');
  ok(r.status === 204 && filas.length === 1 && filas[0].p_evento === 'visita' && filas[0].p_origen === 'tiktok' && filas[0].p_ruta === '', 'visita válida: ' + r.status + JSON.stringify(filas));
  ok(r.headers.get('Access-Control-Allow-Origin') === 'https://getrango.app', 'CORS de getrango.app');
  ({r, filas} = await llamar('{"e":"leccion","r":"tecnico"}'));
  ok(r.status === 204 && filas[0].p_ruta === 'tecnico', 'lección con ruta');
  ({r, filas} = await llamar('{"e":"video","r":"derivados"}'));
  ok(r.status === 204 && filas[0].p_evento === 'video' && filas[0].p_ruta === 'derivados', 'video con ruta');
  ({r, filas} = await llamar('{"e":"video","r":"../x","o":"tiktok"}'));
  ok(r.status === 204 && filas[0].p_ruta === '' && filas[0].p_origen === '', 'video: ruta inválida vacía y sin origen');
  ({r, filas} = await llamar('{"e":"leccion1","r":"tecnico"}'));
  ok(filas[0].p_ruta === '', 'leccion1 no lleva ruta');
  for (const e of ['leccion1', 'cuenta_creada']) ok((await llamar(JSON.stringify({e}))).r.status === 204, e + ' debe valer');
  // evento fuera de la lista blanca, JSON roto, no objeto
  for (const c of ['{"e":"abandono"}', '{"e":"constructor"}', '{"e":1}', '{}', 'basura', '[]', 'null', '"visita"']) {
    const x = await llamar(c);
    ok(x.r.status === 400 && x.filas.length === 0, 'cuerpo no permitido aceptado: ' + c);
  }
  // ruta no válida: se cuenta el evento sin ruta; origen con caracteres raros: vacío; largo: recortado a 32
  ({r, filas} = await llamar('{"e":"leccion","r":"../etc"}'));
  ok(r.status === 204 && filas[0].p_ruta === '', 'ruta inválida debe quedar vacía');
  ok(!(await llamar('{"e":"primera_leccion"}')).filas.length, 'primera_leccion ya no es un evento');
  // origen: lista cerrada de canales con alias; lo demás es «otro» (nunca texto libre); sin origen, ''
  const o = async v => (await llamar(JSON.stringify({e: 'visita', o: v}))).filas[0].p_origen;
  for (const [v, c] of [['TikTok', 'tiktok'], ['ig', 'instagram'], ['l.instagram.com', 'instagram'], ['youtu.be', 'youtube'], ['yt', 'youtube'], ['twitter', 'x'], ['t.co', 'x'], ['x', 'x'], ['www.google.com', 'google'], ['t.me', 'telegram'], ['duckduckgo.com', 'duckduckgo'], ['email', 'email'], ['ana.garcia.42', 'otro'], ['a b<script>', 'otro'], ['a'.repeat(100), 'otro'], ['constructor', 'otro'], ['__proto__', 'otro'], ['', '']]) ok(await o(v) === c, `origen ${v} debe ser «${c}», es «${await o(v)}»`);
  ok((await llamar('{"e":"visita"}')).filas[0].p_origen === '', 'visita sin origen debe quedar vacía');
  ok((await llamar('{"e":"visita","o":5}')).filas[0].p_origen === '', 'origen no textual debe quedar vacío');
  ({r, filas} = await llamar('{"e":"visita","r":"tecnico"}'));
  ok(filas[0].p_ruta === '', 'la visita no lleva ruta');
  ({r, filas} = await llamar('{"e":"leccion","o":"tiktok"}'));
  ok(filas[0].p_origen === '', 'la lección no lleva origen');
  // origen ajeno o ausente
  for (const o of ['https://evil.example', 'https://getrango.app.evil.com', 'http://getrango.app', 'https://thedoneduardo.github.io', 'http://localhost.evil.com', 'http://localhost:5173', 'http://localhost', 'http://127.0.0.1:5173', null, '']) {
    const x = await llamar('{"e":"visita"}', {origen: o});
    ok(x.r.status === 403 && x.filas.length === 0 && !x.r.headers.get('Access-Control-Allow-Origin'), 'origen ajeno aceptado: ' + o);
  }
  // cuerpo grande
  const g = await llamar(JSON.stringify({e: 'visita', o: 'x', relleno: 'y'.repeat(600)}));
  ok(g.r.status === 413 && g.filas.length === 0, 'cuerpo de más de 512 bytes aceptado: ' + g.r.status);
  const justo = JSON.stringify({e: 'visita', o: 'x', z: 'y'.repeat(512 - 30)});
  ok(new TextEncoder().encode(justo).length <= 512 && (await llamar(justo)).r.status === 204, 'cuerpo dentro del límite rechazado');
  // métodos y fallo de la base
  ok((await llamar('', {metodo: 'OPTIONS'})).r.status === 204, 'OPTIONS debe responder 204');
  ok((await llamar('', {metodo: 'OPTIONS', origen: 'https://evil.example'})).r.status === 403, 'OPTIONS ajeno debe ser 403');
  ok((await llamar('', {metodo: 'GET'})).r.status === 405, 'GET debe ser 405');
  ok((await llamar('{"e":"visita"}', {falla: true})).r.status === 502, 'fallo de la base debe dar 502');
  // la respuesta no lleva cookies ni cuerpo
  ok(!r.headers.get('Set-Cookie') && (await r.text()) === '', 'sin cookies ni cuerpo');
}

if (errs.length) { console.error('FALLOS test/medir.mjs:\n- ' + errs.join('\n- ')); process.exit(1); }
console.log('medir.mjs: OK');
