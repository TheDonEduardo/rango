// Medición de uso propia y anónima: recuentos diarios agregados en nuestro servidor (Supabase, UE), sin cookies ni identificadores.
// Solo se envían cinco eventos: visita (con el canal de origen), leccion1 (primera lección de Básico terminada; puede contar repeticiones),
// cuenta_creada, leccion y video (con su ruta; al abrir el vídeo de una unidad). No se lee ni se guarda nada en el dispositivo para medir (ni ids ni marcas de «ya contado»; leccion1
// no mira el progreso). Solo en producción (CUENTAS_HOST, getrango.app), nunca en localhost ni en github.io, y solo si el usuario no la ha
// desactivado (S.medir; por defecto activa salvo con Global Privacy Control o No Rastrear). El origen es un canal de una lista cerrada
// (nunca texto libre). Se envía con sendBeacon (o fetch con keepalive), sin credenciales ni cabeceras propias.
import {MEDICION_URL,CUENTAS_HOST} from './config.js';
import {S} from './state.js';

export const EVENTOS=['visita','leccion1','cuenta_creada','leccion','video'];
const hostMedible=()=>typeof location!=='undefined'&&location.hostname===CUENTAS_HOST;
export const medicionDisponible=()=>!!MEDICION_URL&&hostMedible();
// Canales de origen: lista cerrada (igual en supabase/functions/medir/logica.ts y en sumar_metrica). Cada alias se busca entero y, si no, por
// cada etiqueta del dominio («l.instagram.com» → instagram). Lo que no encaja es «otro»; sin origen, ''.
export const CANALES=['tiktok','instagram','youtube','x','facebook','threads','whatsapp','telegram','reddit','linkedin','google','bing','duckduckgo','email','otro'];
const ALIAS={tiktok:'tiktok',tt:'tiktok',instagram:'instagram',ig:'instagram',youtube:'youtube',youtu:'youtube','youtu.be':'youtube',yt:'youtube',x:'x',twitter:'x','t.co':'x',facebook:'facebook',fb:'facebook',threads:'threads',whatsapp:'whatsapp',wa:'whatsapp',telegram:'telegram','t.me':'telegram',reddit:'reddit',linkedin:'linkedin','lnkd.in':'linkedin',google:'google',bing:'bing',duckduckgo:'duckduckgo',email:'email',mail:'email',newsletter:'email',otro:'otro'};
export function canal(v){
  v=String(v==null?'':v).trim().toLowerCase().replace(/^www\./,'').slice(0,64);
  if(!v)return '';
  if(Object.hasOwn(ALIAS,v))return ALIAS[v];
  for(const e of v.split('.'))if(Object.hasOwn(ALIAS,e))return ALIAS[e];
  return 'otro';
}
// Origen de una visita: utm_source (antes de que app.js limpie la dirección) o, si no hay, el dominio del referrer externo; siempre un canal de la lista.
export function origenVisita(search,referrer,host){
  try{const u=canal(new URLSearchParams(search||'').get('utm_source'));if(u)return u}catch(e){}
  try{
    if(!referrer)return '';
    const h=new URL(referrer).hostname.replace(/^www\./,'');
    if(!h||h===host||h.endsWith('.'+host))return '';
    return canal(h);
  }catch(e){return ''}
}
// medir(evento, {r: ruta, o: origen}): devuelve true si lo ha enviado.
export function medir(evento,datos={}){
  if(!medicionDisponible()||S.medir!==true||!EVENTOS.includes(evento)||typeof navigator==='undefined')return false;
  const c={e:evento};
  if(evento==='visita'&&datos.o)c.o=canal(datos.o);
  if((evento==='leccion'||evento==='video')&&datos.r)c.r=datos.r;
  const cuerpo=JSON.stringify(c);
  try{
    if(!(navigator.sendBeacon&&navigator.sendBeacon(MEDICION_URL,cuerpo)))fetch(MEDICION_URL,{method:'POST',body:cuerpo,keepalive:true,credentials:'omit',referrerPolicy:'no-referrer'}).catch(()=>{});
  }catch(e){}
  return true;
}
