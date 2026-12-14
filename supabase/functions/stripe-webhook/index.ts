// Webhook de Stripe (sin JWT: se autentica con la firma). Mantiene la tabla suscripciones; es lo único que la escribe.
import { clienteStripe, tabla } from '../_shared/comun.ts';
import { verificarFirma, procesarEvento } from './firma.ts';

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('método no permitido', { status: 405 });
  const secreto = Deno.env.get('STRIPE_WEBHOOK_SECRET') || '', clave = Deno.env.get('STRIPE_SECRET_KEY') || '';
  if (!secreto || !clave) { console.error('webhook: faltan secretos'); return new Response('sin configurar', { status: 500 }); }
  const cuerpo = await req.text();
  if (!(await verificarFirma(cuerpo, req.headers.get('Stripe-Signature'), secreto))) return new Response('firma no válida', { status: 400 });
  let ev: any;
  try { ev = JSON.parse(cuerpo); } catch { return new Response('json no válido', { status: 400 }); }
  try {
    const r = await procesarEvento(ev, {
      stripe: clienteStripe(clave),
      db: tabla({ url: Deno.env.get('SUPABASE_URL')!, servicio: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')! }),
    });
    console.log('webhook', ev.type, r);
    return new Response('ok', { status: 200 });
  } catch (e) {
    // Solo el mensaje técnico (sin datos del usuario); 500 para que Stripe reintente.
    console.error('webhook error', ev && ev.type, e instanceof Error ? e.message : 'desconocido');
    return new Response('error', { status: 500 });
  }
});
