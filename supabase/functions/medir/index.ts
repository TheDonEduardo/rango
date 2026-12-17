// Medición de uso anónima: suma 1 a un recuento diario (tabla `metricas`, función `sumar_metrica`). Pública (verify_jwt = false).
// No guarda ni lee IP, User-Agent ni identificadores. Ver docs/estado.md y la política de privacidad.
import { manejar } from './logica.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const servicio = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

Deno.serve((req: Request) =>
  manejar(req, async (fila) => {
    const r = await fetch(url + '/rest/v1/rpc/sumar_metrica', {
      method: 'POST',
      headers: { apikey: servicio, Authorization: 'Bearer ' + servicio, 'Content-Type': 'application/json' },
      body: JSON.stringify(fila),
    });
    if (!r.ok) {
      console.error('medir db', r.status);
      throw new Error('db');
    }
  }),
);
