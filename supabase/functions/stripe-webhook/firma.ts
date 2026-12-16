// Verificación de la firma de Stripe y proceso de eventos (sin globales de Deno: se prueba también en Node).
import { PLAN_DE_LOOKUP, UUID, ACTIVOS } from '../_shared/comun.ts';

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
// Comparación en tiempo constante de dos cadenas hexadecimales.
export function iguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function firmar(cuerpo: string, t: string, secreto: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${t}.${cuerpo}`)));
}
// Cabecera Stripe-Signature: «t=<segundos>,v1=<hmac>[,v1=<hmac>…]». Tolerancia de 5 minutos.
export async function verificarFirma(cuerpo: string, cabecera: string | null, secreto: string, ahora = Math.floor(Date.now() / 1000), tolerancia = 300): Promise<boolean> {
  if (!cabecera || !secreto) return false;
  let t = '';
  const v1: string[] = [];
  for (const p of cabecera.split(',')) {
    const i = p.indexOf('=');
    if (i < 0) continue;
    const k = p.slice(0, i).trim(), v = p.slice(i + 1).trim();
    if (k === 't') t = v;
    else if (k === 'v1') v1.push(v);
  }
  if (!/^\d{1,12}$/.test(t) || !v1.length) return false;
  if (Math.abs(ahora - Number(t)) > tolerancia) return false;
  const esperada = await firmar(cuerpo, t, secreto);
  let ok = false;
  for (const f of v1) if (iguales(f, esperada)) ok = true;  // sin salir antes: tiempo constante respecto a cada firma
  return ok;
}

export const EVENTOS = ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.payment_failed'];
const idDe = (x: any): string | null => (typeof x === 'string' ? x : x && typeof x.id === 'string' ? x.id : null);

// Fila de la tabla suscripciones a partir de una suscripción de Stripe.
// `previa`: la fila actual del usuario. `fallo_desde` marca el primer cobro fallido (past_due) y se limpia al salir de ese estado:
// el cliente da acceso en past_due solo unos días desde esa fecha.
export function filaDeSuscripcion(sub: any, userId: string, previa: any = null) {
  const item = sub.items && sub.items.data && sub.items.data[0];
  const fin = sub.current_period_end ?? (item && item.current_period_end) ?? null;
  const lookup = item && item.price && item.price.lookup_key;
  return {
    user_id: userId,
    stripe_customer: idDe(sub.customer),
    stripe_subscription: sub.id,
    precio: (lookup && PLAN_DE_LOOKUP[lookup]) || (sub.metadata && ['mensual', 'anual', 'fundadores'].includes(sub.metadata.plan) ? sub.metadata.plan : null),
    estado: String(sub.status),
    fin_periodo: fin ? new Date(fin * 1000).toISOString() : null,
    cancela_al_final: !!(sub.cancel_at_period_end || sub.cancel_at),
    fallo_desde: sub.status === 'past_due' ? (previa && previa.estado === 'past_due' && previa.fallo_desde) || new Date().toISOString() : null,
    actualizado: new Date().toISOString(),
  };
}

// Procesa un evento ya verificado. Vuelve a pedir la suscripción a Stripe (estado actual), de modo que es idempotente y no
// depende del orden de llegada. Lanza si falla Stripe o la base (así Stripe reintenta); devuelve un texto sin datos personales.
export async function procesarEvento(ev: any, deps: { stripe: (m: string, r: string) => Promise<any>; db: any }): Promise<string> {
  if (!ev || !EVENTOS.includes(ev.type)) return 'ignorado';
  const o = ev.data && ev.data.object;
  if (!o) return 'sin objeto';
  let subId: string | null = null, usuario: string | null = null;
  if (ev.type === 'checkout.session.completed') {
    if (o.mode !== 'subscription') return 'no es suscripción';
    subId = idDe(o.subscription);
    usuario = o.client_reference_id;
  } else if (ev.type === 'invoice.payment_failed') {
    subId = idDe(o.subscription) || idDe(o.parent && o.parent.subscription_details && o.parent.subscription_details.subscription);
  } else subId = o.id;
  if (!subId || !/^sub_\w+$/.test(subId)) return 'sin suscripción';
  const sub = await deps.stripe('GET', '/v1/subscriptions/' + subId);
  usuario = (sub.metadata && sub.metadata.user_id) || usuario;
  if (!usuario || !UUID.test(usuario)) {
    const fila = await deps.db.porCliente(idDe(sub.customer) || '');
    usuario = fila ? fila.user_id : null;
  }
  if (!usuario || !UUID.test(usuario)) return 'usuario desconocido';
  const previa = await deps.db.porUsuario(usuario);
  // Un evento de una suscripción antigua (cancelada) no puede pisar otra que sigue viva.
  if (previa && previa.stripe_subscription && previa.stripe_subscription !== sub.id && ACTIVOS.includes(previa.estado) && !ACTIVOS.includes(sub.status) && sub.status !== 'incomplete') return 'suscripción antigua';
  try {
    await deps.db.guardar(filaDeSuscripcion(sub, usuario, previa));
  } catch (e: any) {
    // Usuario borrado entre tanto (clave ajena): no hay nada que guardar y reintentar no sirve; se responde 2xx.
    if (e && e.codigo === '23503') return 'usuario borrado';
    // stripe_customer es único: otra fila ya lo tiene (cliente de Stripe compartido por dos usuarios). Reintentar no lo arregla: se registra
    // (sin datos personales) para revisarlo a mano y se responde 2xx en vez de 500.
    if (e && e.codigo === '23505') { console.error('webhook: conflicto de stripe_customer único (revisar a mano)', sub.id); return 'conflicto stripe_customer'; }
    throw e;
  }
  return 'ok ' + sub.status;
}
