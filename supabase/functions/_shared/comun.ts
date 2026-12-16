// Piezas comunes de las funciones de pago (Deno, sin dependencias). Nada de aquí imprime secretos ni datos personales.
export const ORIGENES = ['https://getrango.app', 'http://localhost:5173'];
export const PRODUCCION = 'https://getrango.app';
export const ACTIVOS = ['trialing', 'active', 'past_due', 'unpaid', 'paused'];
// Estados de una suscripción de Stripe que cuentan como «viva» al decidir si se vende otra (incomplete solo la primera hora).
export const VIVAS = ['trialing', 'active', 'past_due', 'unpaid', 'paused'];
export const INCOMPLETE_SEGUNDOS = 3600;
export const LOOKUP: Record<string, string> = { mensual: 'rango_mensual', anual: 'rango_anual', fundadores: 'rango_fundadores' };
// `plan in LOOKUP` aceptaría «toString» o «constructor» (heredados de Object); solo valen las claves propias.
export const esPlan = (plan: string): boolean => Object.hasOwn(LOOKUP, plan);
// Idempotency-Key de la sesión de Checkout: mismo usuario, plan y modalidad dentro de la misma ventana de 2 minutos = la misma sesión
// (dos pulsaciones o dos pestañas no crean dos Checkout a la vez). Con otra ventana, plan o prueba cambia la clave (Stripe rechaza una clave reutilizada con otros parámetros).
export const VENTANA_CHECKOUT_MS = 2 * 60 * 1000;
export const claveCheckout = (userId: string, plan: string, prueba: boolean, ahoraMs: number): string =>
  `rango-checkout-${userId}-${plan}-${prueba ? 'p' : 'n'}-${Math.floor(ahoraMs / VENTANA_CHECKOUT_MS)}`;
export const PLAN_DE_LOOKUP: Record<string, string> = { rango_mensual: 'mensual', rango_anual: 'anual', rango_fundadores: 'fundadores' };
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Decisión de crear-pago (pura, probada en test/pagos.mjs). `subs`: las suscripciones del customer en Stripe (status=all);
// `ahora` en segundos. Si hay alguna viva (o la fila de la base lo dice), se lleva al portal en vez de crear otro Checkout; la
// prueba de 7 días solo va en el anual y solo a quien nunca ha tenido una suscripción (ni en Stripe ni en la fila).
export function decidirPago(plan: string, fila: any, subs: any[], ahora: number): { accion: 'portal' | 'checkout'; prueba: boolean } {
  const lista = Array.isArray(subs) ? subs : [];
  const viva = lista.some((s) => s && (VIVAS.includes(s.status) || (s.status === 'incomplete' && ahora - Number(s.created || 0) < INCOMPLETE_SEGUNDOS)));
  const porFila = !!(fila && fila.stripe_customer && ACTIVOS.includes(fila.estado));
  if (viva || porFila) return { accion: 'portal', prueba: false };
  const tuvo = lista.length > 0 || !!(fila && fila.stripe_subscription);
  return { accion: 'checkout', prueba: plan === 'anual' && !tuvo };
}

export type Fetch = (url: string, init?: any) => Promise<Response>;

// CORS: solo la web y el servidor local de pruebas. Devuelve null si el origen no está permitido.
export function cabecerasCors(origen: string | null): Record<string, string> | null {
  if (!origen || !ORIGENES.includes(origen)) return null;
  return {
    'Access-Control-Allow-Origin': origen,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}
export function json(cuerpo: unknown, estado = 200, cors: Record<string, string> | null = null): Response {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(cors || {}) } });
}

// Cuerpo application/x-www-form-urlencoded anidado como espera Stripe: a[b][0][c]=v.
export function formulario(obj: any, prefijo = '', salida: string[] = []): string {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === undefined || v === null) continue;
    const clave = prefijo ? `${prefijo}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === 'object' ? formulario(x, `${clave}[${i}]`, salida) : salida.push(`${encodeURIComponent(`${clave}[${i}]`)}=${encodeURIComponent(String(x))}`)));
    else if (typeof v === 'object') formulario(v, clave, salida);
    else salida.push(`${encodeURIComponent(clave)}=${encodeURIComponent(String(v))}`);
  }
  return salida.join('&');
}

export function clienteStripe(clave: string, f: Fetch = fetch) {
  return async function stripe(metodo: string, ruta: string, params?: any, idem?: string): Promise<any> {
    const get = metodo === 'GET';
    const q = params && get ? '?' + formulario(params) : '';
    const r = await f('https://api.stripe.com' + ruta + q, {
      method: metodo,
      headers: { Authorization: 'Bearer ' + clave, ...(get ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }), ...(idem ? { 'Idempotency-Key': idem } : {}) },
      body: !get && params ? formulario(params) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e: any = new Error('stripe ' + metodo + ' ' + ruta.split('?')[0] + ' ' + r.status + ' ' + String((j && j.error && j.error.code) || ''));
      e.status = r.status;
      throw e;
    }
    return j;
  };
}

// Usuario autenticado de la petición (verificado con Supabase Auth); null si el token no vale.
export async function usuarioDe(req: Request, env: { url: string; anon: string }, f: Fetch = fetch): Promise<{ id: string; email: string } | null> {
  const auth = req.headers.get('Authorization') || '';
  const m = /^Bearer (\S+)$/.exec(auth);
  if (!m) return null;
  const r = await f(env.url + '/auth/v1/user', { headers: { apikey: env.anon, Authorization: 'Bearer ' + m[1] } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u && typeof u.id === 'string' && UUID.test(u.id) ? { id: u.id, email: String(u.email || '') } : null;
}

// Acceso a la tabla suscripciones con la clave service_role (solo en el servidor).
export function tabla(env: { url: string; servicio: string }, f: Fetch = fetch) {
  const h = (extra: Record<string, string> = {}) => ({ apikey: env.servicio, Authorization: 'Bearer ' + env.servicio, 'Content-Type': 'application/json', ...extra });
  const base = env.url + '/rest/v1/suscripciones';
  async function ok(r: Response, que: string) {
    const t = await r.text();
    if (!r.ok) {
      // Código de error de PostgREST/Postgres (p. ej. 23503, clave ajena: el usuario ya no existe); sin datos del usuario.
      let codigo = '';
      try { codigo = String(JSON.parse(t).code || ''); } catch { /* sin cuerpo */ }
      const e: any = new Error('db ' + que + ' ' + r.status + (codigo ? ' ' + codigo : ''));
      e.status = r.status;
      e.codigo = codigo;
      throw e;
    }
    return t ? JSON.parse(t) : null;
  }
  return {
    async porUsuario(id: string) {
      const f1 = await ok(await f(`${base}?select=*&user_id=eq.${encodeURIComponent(id)}`, { headers: h() }), 'get');
      return f1 && f1[0] ? f1[0] : null;
    },
    async porCliente(cus: string) {
      const f1 = await ok(await f(`${base}?select=*&stripe_customer=eq.${encodeURIComponent(cus)}`, { headers: h() }), 'get');
      return f1 && f1[0] ? f1[0] : null;
    },
    // Inserta o actualiza la fila del usuario (idempotente).
    async guardar(fila: any) {
      await ok(await f(`${base}?on_conflict=user_id`, { method: 'POST', headers: h({ Prefer: 'resolution=merge-duplicates,return=minimal' }), body: JSON.stringify(fila) }), 'upsert');
    },
    // Crea la fila solo si no existe (para guardar el cliente de Stripe antes de pagar).
    async crearSiFalta(fila: any) {
      await ok(await f(`${base}?on_conflict=user_id`, { method: 'POST', headers: h({ Prefer: 'resolution=ignore-duplicates,return=minimal' }), body: JSON.stringify(fila) }), 'insert');
    },
    async ponerCliente(id: string, cus: string) {
      await ok(await f(`${base}?user_id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', headers: h({ Prefer: 'return=minimal' }), body: JSON.stringify({ stripe_customer: cus, actualizado: new Date().toISOString() }) }), 'patch');
    },
  };
}
