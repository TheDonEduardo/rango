// Crea una sesión de Stripe Checkout (suscripción) para el usuario autenticado. Devuelve {url} (o el portal si ya está suscrito).
import { cabecerasCors, json, clienteStripe, usuarioDe, tabla, LOOKUP, PRODUCCION, decidirPago, esPlan, claveCheckout } from '../_shared/comun.ts';

Deno.serve(async (req: Request) => {
  const origen = req.headers.get('Origin');
  const cors = cabecerasCors(origen);
  if (req.method === 'OPTIONS') return cors ? new Response(null, { status: 204, headers: cors }) : new Response(null, { status: 403 });
  if (req.method !== 'POST') return json({ error: 'metodo' }, 405, cors);
  if (!cors) return json({ error: 'origen' }, 403);
  const url = Deno.env.get('SUPABASE_URL')!;
  const u = await usuarioDe(req, { url, anon: Deno.env.get('SUPABASE_ANON_KEY')! });
  if (!u) return json({ error: 'sin_sesion' }, 401, cors);
  const clave = Deno.env.get('STRIPE_SECRET_KEY');
  if (!clave) return json({ error: 'sin_configurar' }, 503, cors);
  let cuerpo: any = {};
  try { cuerpo = await req.json(); } catch { /* cuerpo vacío */ }
  const plan = String(cuerpo && cuerpo.plan);
  if (!esPlan(plan)) return json({ error: 'plan' }, 400, cors);
  // El plan de fundadores solo se vende si el propietario lo activa en el servidor (FUNDADORES_ACTIVO=true).
  if (plan === 'fundadores' && Deno.env.get('FUNDADORES_ACTIVO') !== 'true') return json({ error: 'plan' }, 400, cors);
  const base = origen === 'http://localhost:5173' ? origen : PRODUCCION;
  const stripe = clienteStripe(clave);
  const db = tabla({ url, servicio: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')! });
  try {
    const fila = await db.porUsuario(u.id);
    let cliente: string | null = fila && fila.stripe_customer;
    // Ya suscrito (según la base o según Stripe, por si el webhook aún no ha escrito la fila): no se crea otra suscripción;
    // se lleva al portal. Un fallo al consultar Stripe lanza (502): ante la duda no se vende.
    const subs = cliente ? (await stripe('GET', '/v1/subscriptions', { customer: cliente, status: 'all', limit: 100 })).data || [] : [];
    const dec = decidirPago(plan, fila, subs, Math.floor(Date.now() / 1000));
    if (dec.accion === 'portal' && cliente) {
      const p = await stripe('POST', '/v1/billing_portal/sessions', { customer: cliente, return_url: base + '/' });
      return json({ url: p.url, portal: true }, 200, cors);
    }
    if (!cliente) {
      // La clave de idempotencia evita clientes duplicados si se pulsa dos veces seguidas.
      const c = await stripe('POST', '/v1/customers', { email: u.email || undefined, metadata: { user_id: u.id } }, 'rango-cliente-' + u.id);
      cliente = c.id as string;
      if (fila) await db.ponerCliente(u.id, cliente);
      else await db.crearSiFalta({ user_id: u.id, stripe_customer: cliente, estado: 'incomplete' });
    }
    const precios = await stripe('GET', '/v1/prices', { lookup_keys: [LOOKUP[plan]], active: true, limit: 1 });
    const precio = precios.data && precios.data[0];
    if (!precio) return json({ error: 'precio' }, 500, cors);
    const s = await stripe('POST', '/v1/checkout/sessions', {
      mode: 'subscription',
      customer: cliente,
      client_reference_id: u.id,
      line_items: [{ price: precio.id, quantity: 1 }],
      success_url: base + '/?pago=ok',
      cancel_url: base + '/?pago=cancelado',
      locale: 'es',
      allow_promotion_codes: true,
      customer_update: { address: 'auto', name: 'auto' },
      subscription_data: { metadata: { user_id: u.id, plan }, ...(dec.prueba ? { trial_period_days: 7 } : {}) },
    }, claveCheckout(u.id, plan, !!dec.prueba, Date.now()));
    return json({ url: s.url }, 200, cors);
  } catch (e) {
    console.error('crear-pago error', e instanceof Error ? e.message : 'desconocido');
    return json({ error: 'pago' }, 502, cors);
  }
});
