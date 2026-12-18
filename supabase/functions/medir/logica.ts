// Medición de uso anónima (Deno, sin dependencias). Solo lee la cabecera Origin y el cuerpo; no mira ni guarda IP, User-Agent ni nada más.
// La lógica va aparte de index.ts para probarla sin red (test/medir.mjs).
export const EVENTOS = ['visita', 'leccion1', 'cuenta_creada', 'leccion', 'video'];
export const RUTAS = ['basico', 'pasiva', 'fundamental', 'tecnico', 'derivados', 'personal', 'materias', 'cripto'];
export const MAX_CUERPO = 512;
export const ORIGEN = 'https://getrango.app';
export const origenPermitido = (o: string | null): boolean => o === ORIGEN;

// Canales de origen: lista cerrada (igual que src/medicion.js y sumar_metrica). Lo que no encaje es «otro»; sin origen, ''.
export const CANALES = ['tiktok', 'instagram', 'youtube', 'x', 'facebook', 'threads', 'whatsapp', 'telegram', 'reddit', 'linkedin', 'google', 'bing', 'duckduckgo', 'email', 'otro'];
const ALIAS: Record<string, string> = { tiktok: 'tiktok', tt: 'tiktok', instagram: 'instagram', ig: 'instagram', youtube: 'youtube', youtu: 'youtube', 'youtu.be': 'youtube', yt: 'youtube', x: 'x', twitter: 'x', 't.co': 'x', facebook: 'facebook', fb: 'facebook', threads: 'threads', whatsapp: 'whatsapp', wa: 'whatsapp', telegram: 'telegram', 't.me': 'telegram', reddit: 'reddit', linkedin: 'linkedin', 'lnkd.in': 'linkedin', google: 'google', bing: 'bing', duckduckgo: 'duckduckgo', email: 'email', mail: 'email', newsletter: 'email', otro: 'otro' };
export function canal(v: unknown): string {
  const t = String(v ?? '').trim().toLowerCase().replace(/^www\./, '').slice(0, 64);
  if (!t) return '';
  if (Object.hasOwn(ALIAS, t)) return ALIAS[t];
  for (const e of t.split('.')) if (Object.hasOwn(ALIAS, e)) return ALIAS[e];
  return 'otro';
}

export function cabecerasCors(o: string | null): Record<string, string> | null {
  if (!o || !origenPermitido(o)) return null;
  return { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '600', Vary: 'Origin' };
}

// Lee como mucho MAX_CUERPO bytes; null si el cuerpo es mayor.
export async function leerCuerpo(req: Request): Promise<string | null> {
  if (!req.body) return '';
  const lector = req.body.getReader(), trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total > MAX_CUERPO) { await lector.cancel().catch(() => {}); return null; }
    trozos.push(value);
  }
  const todo = new Uint8Array(total);
  let p = 0;
  for (const x of trozos) { todo.set(x, p); p += x.length; }
  return new TextDecoder().decode(todo);
}

// {e, r?, o?} → {evento, ruta, origen} saneados, o null si el evento no vale. La ruta solo cuenta en `leccion` y `video` y el origen (un canal de la lista) solo en visitas.
export function sanear(texto: string): { evento: string; ruta: string; origen: string } | null {
  let j: any;
  try { j = JSON.parse(texto); } catch { return null; }
  if (!j || typeof j !== 'object' || Array.isArray(j) || typeof j.e !== 'string' || !EVENTOS.includes(j.e)) return null;
  const ruta = typeof j.r === 'string' && RUTAS.includes(j.r) && (j.e === 'leccion' || j.e === 'video') ? j.r : '';
  const origen = j.e === 'visita' && typeof j.o === 'string' ? canal(j.o) : '';
  return { evento: j.e, ruta, origen };
}

export type Sumar = (fila: { p_evento: string; p_ruta: string; p_origen: string }) => Promise<void>;

export async function manejar(req: Request, sumar: Sumar): Promise<Response> {
  const cors = cabecerasCors(req.headers.get('Origin'));
  if (!cors) return new Response(null, { status: 403 });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: cors });
  const texto = await leerCuerpo(req);
  if (texto === null) return new Response(null, { status: 413, headers: cors });
  const m = sanear(texto);
  if (!m) return new Response(null, { status: 400, headers: cors });
  try {
    await sumar({ p_evento: m.evento, p_ruta: m.ruta, p_origen: m.origen });
  } catch {
    return new Response(null, { status: 502, headers: cors });
  }
  return new Response(null, { status: 204, headers: cors });
}
