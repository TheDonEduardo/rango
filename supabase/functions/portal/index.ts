// Sesión del portal de cliente de Stripe (cambiar tarjeta, cancelar, facturas) para el usuario autenticado. Devuelve {url}.
import { cabecerasCors, json, clienteStripe, usuarioDe, tabla, PRODUCCION } from '../_shared/comun.ts';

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
  const base = origen === 'http://localhost:5173' ? origen : PRODUCCION;
  try {
    const fila = await tabla({ url, servicio: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')! }).porUsuario(u.id);
    if (!fila || !fila.stripe_customer) return json({ error: 'sin_cliente' }, 404, cors);
    const p = await clienteStripe(clave)('POST', '/v1/billing_portal/sessions', { customer: fila.stripe_customer, return_url: base + '/' });
    return json({ url: p.url }, 200, cors);
  } catch (e) {
    console.error('portal error', e instanceof Error ? e.message : 'desconocido');
    return json({ error: 'portal' }, 502, cors);
  }
});
