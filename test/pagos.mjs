// Pruebas del webhook de Stripe y de las piezas comunes de las Edge Functions (supabase/functions), sin red ni Deno:
// firma válida e inválida, mapeo de la suscripción y escritura idempotente en la tabla (con dobles de Stripe y de la base).
// Node ≥ 22.18 ejecuta los .ts directamente.
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = f => import(pathToFileURL(path.join(root, 'supabase/functions', f)).href);
const W = await imp('stripe-webhook/firma.ts'), C = await imp('_shared/comun.ts');
const errs = [];
const ok = (c, m) => { if (!c) errs.push(m); };

const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222';
const SEC = 'whsec_prueba', AHORA = 1800000000;
const cuerpo = JSON.stringify({id: 'evt_1', type: 'customer.subscription.updated', data: {object: {id: 'sub_1'}}});

// Firma
{
  const t = String(AHORA), v = await W.firmar(cuerpo, t, SEC), cab = `t=${t},v1=${v}`;
  ok(await W.verificarFirma(cuerpo, cab, SEC, AHORA), 'firma válida rechazada');
  ok(await W.verificarFirma(cuerpo, `t=${t},v1=${'0'.repeat(64)},v1=${v}`, SEC, AHORA), 'varias v1: debe valer si una coincide');
  ok(!(await W.verificarFirma(cuerpo, `t=${t},v1=${'0'.repeat(64)}`, SEC, AHORA)), 'firma falsa aceptada');
  ok(!(await W.verificarFirma(cuerpo + ' ', cab, SEC, AHORA)), 'cuerpo alterado aceptado');
  ok(!(await W.verificarFirma(cuerpo, cab, 'otro_secreto', AHORA)), 'secreto distinto aceptado');
  ok(!(await W.verificarFirma(cuerpo, null, SEC, AHORA)), 'sin cabecera aceptado');
  ok(!(await W.verificarFirma(cuerpo, 'basura', SEC, AHORA)), 'cabecera basura aceptada');
  ok(!(await W.verificarFirma(cuerpo, cab, '', AHORA)), 'sin secreto aceptado');
  ok(await W.verificarFirma(cuerpo, cab, SEC, AHORA + 299), 'dentro de la tolerancia debe valer');
  ok(!(await W.verificarFirma(cuerpo, cab, SEC, AHORA + 301)), 'fuera de la tolerancia (pasado) aceptado');
  ok(!(await W.verificarFirma(cuerpo, cab, SEC, AHORA - 301)), 'fuera de la tolerancia (futuro) aceptado');
  ok(W.iguales('abc', 'abc') && !W.iguales('abc', 'abd') && !W.iguales('abc', 'ab'), 'iguales');
}

// Formulario anidado para Stripe
{
  const f = C.formulario({mode: 'subscription', line_items: [{price: 'p', quantity: 1}], subscription_data: {metadata: {user_id: 'u'}, trial_period_days: 7}, nada: undefined, lookup_keys: ['a']});
  const d = decodeURIComponent(f);
  ok(d.includes('line_items[0][price]=p') && d.includes('subscription_data[metadata][user_id]=u') && d.includes('subscription_data[trial_period_days]=7') && d.includes('lookup_keys[0]=a') && !d.includes('nada'), 'formulario mal codificado: ' + d);
}
// CORS: solo la web y localhost:5173
{
  ok(C.cabecerasCors('https://getrango.app')['Access-Control-Allow-Origin'] === 'https://getrango.app', 'cors getrango.app');
  ok(C.cabecerasCors('http://localhost:5173') !== null, 'cors localhost');
  for (const o of ['https://evil.example', 'http://localhost:5174', 'https://getrango.app.evil.com', null, '*']) ok(C.cabecerasCors(o) === null, 'cors debe rechazar ' + o);
}

// crear-pago: solo valen los planes propios de LOOKUP (no «toString» ni «constructor») y la clave de idempotencia agrupa por usuario, plan y ventana de 2 minutos
{
  ok(C.esPlan('mensual') && C.esPlan('anual') && C.esPlan('fundadores'), 'esPlan: los planes de LOOKUP deben valer');
  for (const x of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'undefined', '']) ok(!C.esPlan(x), 'esPlan no debe aceptar ' + x);
  const T0 = 1800000000000, k = (u, p, pr, t) => C.claveCheckout(u, p, pr, t);
  ok(k(U1, 'anual', true, T0) === k(U1, 'anual', true, T0 + 1000), 'misma ventana: misma clave');
  ok(k(U1, 'anual', true, T0) !== k(U1, 'anual', true, T0 + 3 * 60 * 1000), 'otra ventana: otra clave');
  ok(k(U1, 'anual', true, T0) !== k(U2, 'anual', true, T0) && k(U1, 'anual', true, T0) !== k(U1, 'mensual', true, T0) && k(U1, 'anual', true, T0) !== k(U1, 'anual', false, T0), 'usuario, plan y prueba cambian la clave');
}
// Decisión de crear-pago: portal o Checkout, y prueba de 7 días
{
  const AH = 1800000000, st = (status, created = AH - 10) => ({status, created});
  const d = (plan, fila, subs) => C.decidirPago(plan, fila, subs, AH);
  for (const e of ['trialing', 'active', 'past_due', 'unpaid', 'paused']) ok(d('anual', null, [st(e)]).accion === 'portal', 'suscripción ' + e + ' en Stripe debe ir al portal');
  ok(d('anual', null, [st('incomplete', AH - 600)]).accion === 'portal', 'incomplete reciente debe ir al portal');
  ok(d('anual', null, [st('incomplete', AH - 4000)]).accion === 'checkout', 'incomplete de hace más de 1 h no bloquea');
  for (const e of ['canceled', 'incomplete_expired']) ok(d('anual', null, [st(e)]).accion === 'checkout', e + ' no bloquea');
  ok(d('anual', null, []).accion === 'checkout' && d('anual', null, undefined).accion === 'checkout', 'sin suscripciones va a Checkout');
  // La fila de la base viva también lleva al portal (aunque Stripe no devuelva nada)
  ok(d('mensual', {stripe_customer: 'cus_1', estado: 'active'}, []).accion === 'portal', 'fila viva sin suscripciones en Stripe: portal');
  ok(d('mensual', {stripe_customer: 'cus_1', estado: 'canceled'}, [st('canceled')]).accion === 'checkout', 'fila cancelada: Checkout');
  // Prueba: solo anual y solo si nunca hubo suscripción (ni en Stripe ni en la fila)
  ok(d('anual', null, []).prueba === true && d('anual', {stripe_customer: 'cus_1', estado: 'incomplete'}, []).prueba === true, 'prueba para quien nunca ha tenido suscripción');
  ok(d('mensual', null, []).prueba === false && d('fundadores', null, []).prueba === false, 'la prueba es solo del anual');
  ok(d('anual', null, [st('canceled')]).prueba === false, 'quien ya tuvo una suscripción no tiene prueba');
  ok(d('anual', {stripe_customer: 'cus_1', estado: 'canceled', stripe_subscription: 'sub_0'}, []).prueba === false, 'la fila con suscripción previa no tiene prueba');
}

// Eventos
const sub = (o = {}) => ({id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, cancel_at: null, metadata: {user_id: U1, plan: 'anual'},
  items: {data: [{current_period_end: 1810000000, price: {lookup_key: 'rango_anual'}}]}, ...o});
function doble(subs) {
  const filas = new Map(), llamadas = {stripe: 0, guardar: 0};
  return {filas, llamadas,
    stripe: async (m, r) => { llamadas.stripe++; const id = r.split('/').pop(); if (!subs[id]) throw new Error('404'); return structuredClone(subs[id]); },
    db: {
      porUsuario: async id => filas.get(id) || null,
      porCliente: async c => [...filas.values()].find(f => f.stripe_customer === c) || null,
      guardar: async f => { llamadas.guardar++; filas.set(f.user_id, {...(filas.get(f.user_id) || {}), ...f}); },
    }};
}
const ev = (type, o) => ({id: 'evt_x', type, data: {object: o}});
{
  const d = doble({sub_1: sub()});
  const r1 = await W.procesarEvento(ev('customer.subscription.updated', {id: 'sub_1'}), d);
  const f = d.filas.get(U1);
  ok(r1 === 'ok active' && f && f.estado === 'active' && f.precio === 'anual' && f.stripe_customer === 'cus_1' && f.stripe_subscription === 'sub_1' && f.cancela_al_final === false && f.fin_periodo === new Date(1810000000 * 1000).toISOString(), 'upsert de suscripción: ' + JSON.stringify(f));
  // Idempotente: el mismo evento dos veces deja el mismo estado y una sola fila
  const antes = JSON.stringify({...f, actualizado: 0});
  await W.procesarEvento(ev('customer.subscription.updated', {id: 'sub_1'}), d);
  const g = d.filas.get(U1);
  ok(d.filas.size === 1 && JSON.stringify({...g, actualizado: 0}) === antes, 'el evento repetido debe ser idempotente');
  // checkout.session.completed, invoice.payment_failed (forma antigua y nueva) y deleted
  ok((await W.procesarEvento(ev('checkout.session.completed', {mode: 'subscription', subscription: 'sub_1', client_reference_id: U1}), d)) === 'ok active', 'checkout.session.completed');
  ok((await W.procesarEvento(ev('checkout.session.completed', {mode: 'payment'}), d)) === 'no es suscripción', 'checkout de pago único debe ignorarse');
  d.stripe = (await doble({sub_1: sub({status: 'past_due'})})).stripe;
  await W.procesarEvento(ev('invoice.payment_failed', {parent: {subscription_details: {subscription: 'sub_1'}}}), d);
  ok(d.filas.get(U1).estado === 'past_due', 'invoice.payment_failed (forma nueva)');
  await W.procesarEvento(ev('invoice.payment_failed', {subscription: 'sub_1'}), d);
  ok(d.filas.get(U1).estado === 'past_due', 'invoice.payment_failed (forma antigua)');
  d.stripe = (await doble({sub_1: sub({status: 'canceled'})})).stripe;
  await W.procesarEvento(ev('customer.subscription.deleted', {id: 'sub_1'}), d);
  ok(d.filas.get(U1).estado === 'canceled', 'customer.subscription.deleted');
}
{
  // Prueba de 7 días y cancelación al final del periodo; precio mensual; plan por metadatos si falta lookup_key
  const d = doble({sub_1: sub({status: 'trialing', cancel_at_period_end: true, items: {data: [{current_period_end: 1810000000, price: {lookup_key: 'rango_mensual'}}]}})});
  await W.procesarEvento(ev('customer.subscription.created', {id: 'sub_1'}), d);
  const f = d.filas.get(U1);
  ok(f.estado === 'trialing' && f.cancela_al_final === true && f.precio === 'mensual', 'trialing/cancela_al_final/mensual: ' + JSON.stringify(f));
  const raro = W.filaDeSuscripcion(sub({items: {data: [{price: {lookup_key: 'otro'}}]}, metadata: {user_id: U1}, current_period_end: 1810000001}), U1);
  ok(raro.precio === null && raro.fin_periodo === new Date(1810000001 * 1000).toISOString(), 'precio desconocido → null; fin en el nivel de la suscripción');
}
{
  // past_due: fallo_desde se fija en el primer fallo, se conserva en los siguientes y se limpia al volver a active
  const d = doble({sub_1: sub({status: 'past_due'})});
  await W.procesarEvento(ev('invoice.payment_failed', {subscription: 'sub_1'}), d);
  const f1 = d.filas.get(U1).fallo_desde;
  ok(typeof f1 === 'string' && !isNaN(Date.parse(f1)), 'past_due debe fijar fallo_desde');
  d.filas.set(U1, {...d.filas.get(U1), fallo_desde: '2026-12-01T00:00:00.000Z'});
  await W.procesarEvento(ev('invoice.payment_failed', {subscription: 'sub_1'}), d);
  ok(d.filas.get(U1).fallo_desde === '2026-12-01T00:00:00.000Z', 'un segundo fallo no mueve fallo_desde');
  d.stripe = doble({sub_1: sub({status: 'active'})}).stripe;
  await W.procesarEvento(ev('customer.subscription.updated', {id: 'sub_1'}), d);
  ok(d.filas.get(U1).estado === 'active' && d.filas.get(U1).fallo_desde === null, 'al volver a active se limpia fallo_desde');
  d.stripe = doble({sub_1: sub({status: 'canceled'})}).stripe;
  await W.procesarEvento(ev('customer.subscription.deleted', {id: 'sub_1'}), d);
  ok(d.filas.get(U1).fallo_desde === null, 'cancelada sin fallo_desde');
}
{
  // Usuario borrado: clave ajena (23503) → 2xx sin lanzar; otros fallos de la base siguen lanzando
  const d = doble({sub_1: sub()});
  d.db.guardar = async () => { const e = new Error('db upsert 409 23503'); e.codigo = '23503'; throw e; };
  let r = null, lanzo = false; try { r = await W.procesarEvento(ev('customer.subscription.updated', {id: 'sub_1'}), d); } catch { lanzo = true; }
  ok(!lanzo && r === 'usuario borrado', 'clave ajena 23503: debe responder «usuario borrado» sin lanzar: ' + r + lanzo);
  const e2 = doble({sub_1: sub()}); e2.db.guardar = async () => { const e = new Error('db upsert 500'); e.codigo = ''; throw e; };
  lanzo = false; try { await W.procesarEvento(ev('customer.subscription.updated', {id: 'sub_1'}), e2); } catch { lanzo = true; }
  ok(lanzo, 'un fallo de la base distinto debe lanzar para que Stripe reintente');
  // Conflicto de stripe_customer único (23505): se registra y se responde 2xx (no 500, que Stripe reintentaría sin fin)
  const c5 = doble({sub_1: sub()}); c5.db.guardar = async () => { const e = new Error('db upsert 409 23505'); e.codigo = '23505'; throw e; };
  lanzo = false; r = null; try { r = await W.procesarEvento(ev('customer.subscription.updated', {id: 'sub_1'}), c5); } catch { lanzo = true; }
  ok(!lanzo && r === 'conflicto stripe_customer', 'conflicto 23505: debe responder sin lanzar: ' + r + lanzo);
  // tabla(): un 409 con code 23503 de PostgREST llega con .codigo
  const f = async () => new Response(JSON.stringify({code: '23503', message: 'x'}), {status: 409});
  let cod = ''; try { await C.tabla({url: 'https://x.supabase.co', servicio: 'svc'}, f).guardar({user_id: U1}); } catch (e) { cod = e.codigo + ' ' + e.message; }
  ok(cod === '23503 db upsert 409 23503', 'tabla debe exponer el código de error: ' + cod);
}
{
  // Usuario por el cliente de Stripe cuando faltan los metadatos; desconocido → se ignora sin error
  const d = doble({sub_1: sub({metadata: {}})});
  d.filas.set(U2, {user_id: U2, stripe_customer: 'cus_1', estado: 'incomplete'});
  await W.procesarEvento(ev('customer.subscription.updated', {id: 'sub_1'}), d);
  ok(d.filas.get(U2).estado === 'active' && d.filas.size === 1, 'usuario por stripe_customer');
  const e = doble({sub_1: sub({metadata: {}, customer: 'cus_zzz'})});
  ok((await W.procesarEvento(ev('customer.subscription.updated', {id: 'sub_1'}), e)) === 'usuario desconocido' && e.llamadas.guardar === 0, 'usuario desconocido no escribe');
  const m = doble({sub_1: sub({metadata: {user_id: "x'; drop table"}})});
  ok((await W.procesarEvento(ev('customer.subscription.updated', {id: 'sub_1'}), m)) === 'usuario desconocido', 'user_id no UUID rechazado');
}
{
  // Una suscripción antigua cancelada no pisa la vigente
  const d = doble({sub_viejo: sub({id: 'sub_viejo', status: 'canceled'})});
  d.filas.set(U1, {user_id: U1, stripe_customer: 'cus_1', stripe_subscription: 'sub_nueva', estado: 'active'});
  const r = await W.procesarEvento(ev('customer.subscription.deleted', {id: 'sub_viejo'}), d);
  ok(r === 'suscripción antigua' && d.filas.get(U1).estado === 'active' && d.llamadas.guardar === 0, 'la suscripción antigua pisó la vigente');
}
{
  // Eventos ajenos, sin suscripción y errores de Stripe/base (deben lanzar para que Stripe reintente)
  const d = doble({});
  ok((await W.procesarEvento(ev('customer.created', {id: 'cus_1'}), d)) === 'ignorado' && d.llamadas.stripe === 0, 'evento no gestionado');
  ok((await W.procesarEvento(ev('invoice.payment_failed', {}), d)) === 'sin suscripción', 'factura sin suscripción');
  ok((await W.procesarEvento(ev('customer.subscription.updated', {id: '../../etc'}), d)) === 'sin suscripción', 'id de suscripción raro');
  let lanzo = false; try { await W.procesarEvento(ev('customer.subscription.updated', {id: 'sub_9'}), d); } catch { lanzo = true; }
  ok(lanzo, 'un fallo de Stripe debe lanzar');
}

// tabla(): usa la clave de servicio y no filtra por nada que no sea el id (comprobación del cuerpo de las peticiones)
{
  const vistas = [];
  const f = async (url, init = {}) => { vistas.push({url, init}); return new Response(init.method === 'GET' || !init.method ? '[]' : '', {status: 200}); };
  const db = C.tabla({url: 'https://x.supabase.co', servicio: 'svc'}, f);
  await db.porUsuario(U1); await db.guardar({user_id: U1, estado: 'active'});
  ok(vistas[0].init.headers.Authorization === 'Bearer svc' && vistas[0].url.endsWith('user_id=eq.' + U1), 'tabla.porUsuario');
  ok(vistas[1].url.includes('on_conflict=user_id') && vistas[1].init.headers.Prefer.includes('merge-duplicates'), 'tabla.guardar debe ser upsert');
}

if (errs.length) { console.error('FALLOS (pagos):\n' + errs.map(e => '- ' + e).join('\n')); process.exit(1); }
console.log('OK: pagos (firma, webhook idempotente, CORS)');
