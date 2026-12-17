// Cuentas y sincronización del progreso con Supabase (API REST, sin dependencias). Solo actúa si config.js
// trae SUPABASE_URL y SUPABASE_ANON; sin ellas, la app funciona como siempre, solo en este dispositivo.
// Acceso con código de un solo uso por correo. El estado se guarda en la tabla «progreso» (docs/supabase.sql), una fila
// por usuario, protegida para que cada uno lea y escriba solo la suya. Sin conexión primero: localStorage manda
// y se sube unos segundos después de cada cambio; al entrar desde otro dispositivo, los dos estados se fusionan.
import {SUPABASE_URL,SUPABASE_ANON,hostPermitido,PLUS} from './config.js';
import {fijarSuscripcion,olvidarSuscripcion,suscripcion,pagosActivos} from './suscripcion.js';
import {S,STATE_V,DEF,completar,confLimpia,diasLimpios,tarjetasLimpias,reemplazar,soloLectura,alGuardar} from './state.js';
import {KEY} from './util.js';
import {medir} from './medicion.js';
import {t} from './textos.js';
import {fusionarDiario} from './diario.js';
import {fusionarLogros} from './logros.js';
import {fusionarMisiones} from './misiones.js';
import {rangoDe} from './rangos.js';
import {retoLimpio} from './reto.js';

const CLAVE='rango.sesion', SUBIR='rango.subirPendiente';
// Marca del enlace mágico anterior (ya no se usa): se borra para no dejar restos.
try{localStorage.removeItem('rango.pendiente')}catch(e){}
// De quién es el progreso de este dispositivo: id del usuario con el que se sincronizó (o cerró sesión) por última vez.
// Sin dueño = nunca se sincronizó (se fusiona con la primera cuenta, como siempre). Con otro dueño NO se fusiona:
// se aparca (`rango.v1.aparcado.<uid>`) y la cuenta nueva empieza con lo suyo; al volver el dueño, se recupera.
const DUENO='rango.dueno', APARCADO=KEY+'.aparcado.', MAX_SUBIDA=900*1024, UID=/^[\w-]{1,64}$/;
let cfg={url:SUPABASE_URL.replace(/\/$/,''),anon:SUPABASE_ANON}, temporizador=null, espera=5000;
// Sin `location` (Node, tests) solo cuenta la configuración; en el navegador, además, el hostname debe estar permitido.
export const cuentaActiva=()=>!!(cfg.url&&cfg.anon)&&(typeof location==='undefined'||hostPermitido(location.hostname));
export function configurar(c){cfg={url:c.url.replace(/\/$/,''),anon:c.anon};if(c.espera!=null)espera=c.espera}  // para los tests
export const estadoCuenta={ultima:null,error:false};

const leerSesion=()=>{try{return JSON.parse(localStorage.getItem(CLAVE))}catch(e){return null}};
const guardarSesion=s=>{try{s?localStorage.setItem(CLAVE,JSON.stringify(s)):localStorage.removeItem(CLAVE)}catch(e){}};
export const sesion=()=>cuentaActiva()?leerSesion():null;

const LIMITE_PEDIR=15000;
async function pedir(ruta,{method='GET',body,token,headers={}}={}){
  if(!cuentaActiva())throw new Error('cuentas desactivadas en este host');
  // Límite de 15 s: una petición colgada lanza un error (como cualquier fallo de red) y deja libres los botones (ses.cuentaEnviando).
  const ctl=typeof AbortController!=='undefined'?new AbortController():null,reloj=ctl?setTimeout(()=>ctl.abort(),LIMITE_PEDIR):0;
  try{
  const r=await fetch(cfg.url+ruta,{method,headers:Object.assign({apikey:cfg.anon,'Content-Type':'application/json'},token?{Authorization:'Bearer '+token}:{},headers),body:body==null?undefined:JSON.stringify(body),signal:ctl?ctl.signal:undefined})
  if(!r.ok){
    const e=new Error(ruta+': '+r.status);e.status=r.status;
    // Código y mensaje del error de Supabase (p. ej. error_code «captcha_failed»), solo para que la app distinga el fallo del CAPTCHA.
    try{const j=JSON.parse(await r.text());e.codigo=String(j.error_code||j.code||'').slice(0,80);e.mensaje=String(j.msg||j.message||j.error_description||'').slice(0,200)}catch(x){}
    throw e;
  }
  const txt=await r.text();return txt?JSON.parse(txt):null;
  }finally{clearTimeout(reloj)}  // el límite cubre también la lectura del cuerpo
}

// Acceso con código de un solo uso: pedirCodigo() hace que Supabase envíe por correo un código de 6 dígitos y
// verificarCodigo() lo canjea por la sesión. No hay redirección ni tokens en la dirección (funciona en la PWA
// instalada de iOS, donde un enlace abriría Safari con otro almacenamiento) y el código solo vale para ese correo.
// `captcha`: token de Turnstile (si hay CAPTCHA); Supabase lo valida con la clave secreta.
export async function pedirCodigo(email,captcha){
  await pedir('/auth/v1/otp',{method:'POST',body:Object.assign({email,create_user:true},captcha?{gotrue_meta_security:{captcha_token:captcha}}:{})});
}
// Canjea el código por la sesión. Devuelve true (sesión guardada) o 'rechazado' (el usuario no confirmó el cambio de
// cuenta). Si el código es incorrecto o caducó, o no hay red, lanza un error con `status` y no guarda nada.
// confirmar(mensaje) decide si se cambia de cuenta (sesión de otro usuario o progreso de otro dueño); sin ella, no se cambia.
export async function verificarCodigo(email,codigo,confirmar){
  const r=await pedir('/auth/v1/verify',{method:'POST',body:{type:'email',email,token:String(codigo).trim()}});
  const u=r&&r.user;
  if(!r||typeof r.access_token!=='string'||typeof r.refresh_token!=='string'||!u||typeof u.id!=='string'||!UID.test(u.id))throw new Error('respuesta no válida');
  const previa=leerSesion(),dueno=leerDueno();
  // Si no se confirma el cambio, el servidor ya abrió una sesión para este código: se cierra (sin guardar nada y sin importar el resultado).
  const rechazar=async()=>{try{await pedir('/auth/v1/logout',{method:'POST',token:r.access_token})}catch(e){}return 'rechazado'};
  if(previa&&previa.user&&previa.user.id!==u.id){
    if(!(confirmar&&confirmar(t.cuentaCambiar(previa.user.email,u.email))))return rechazar();
    if(!dueno&&UID.test(previa.user.id))fijarDueno(previa.user.id);  // lo de este dispositivo era de la cuenta anterior
    limpiarSync();  // otra cuenta: nada de lo pendiente ni de lo fusionado de la anterior vale para esta
  }else if(!previa&&dueno&&dueno!==u.id&&hayProgreso()){
    // Sin sesión, pero el progreso de este dispositivo es de otra cuenta: se aparcará, no se mezclará.
    if(!(confirmar&&confirmar(t.cuentaOtroDueno(u.email))))return rechazar();
  }
  guardarSesion({access_token:r.access_token,refresh_token:r.refresh_token,expires_at:Date.now()+(+r.expires_in||3600)*1000,user:{id:u.id,email:u.email||email}});
  return true;
}
// Dueño del progreso local y progreso aparcado de otras cuentas (ver DUENO).
const leerDueno=()=>{try{const d=localStorage.getItem(DUENO);return d&&UID.test(d)?d:null}catch(e){return null}};
const fijarDueno=id=>{try{id?localStorage.setItem(DUENO,id):localStorage.removeItem(DUENO)}catch(e){}};
const hayProgreso=()=>S.xp>0||Object.keys(S.done).length>0;
function aparcar(id,estado){
  try{localStorage.setItem(APARCADO+id,JSON.stringify(estado));return localStorage.getItem(APARCADO+id)!==null}catch(e){return false}
}
function leerAparcado(id){
  try{const c=localStorage.getItem(APARCADO+id);return c?completar(JSON.parse(c)):null}catch(e){return null}
}
const borrarAparcado=id=>{try{localStorage.removeItem(APARCADO+id)}catch(e){}};
// Token válido, renovándolo si caduca en menos de un minuto.
// El refresco es único aunque lo pidan varios a la vez (el refresh_token rota: el segundo fallaría). Si el servidor
// lo rechaza (400/401/403: caducado o revocado), se cierra la sesión local, sin tocar el progreso, y devuelve null.
let renovando=null;
async function token(){
  const s=leerSesion();if(!s)return null;
  if(s.expires_at-Date.now()>60000)return s;
  if(!renovando)renovando=renovar(s).finally(()=>{renovando=null});
  return renovando;
}
async function renovar(s){
  let r;
  try{r=await pedir('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:s.refresh_token}})}
  catch(e){if([400,401,403].includes(e.status)){if(!leerDueno()&&UID.test(s.user.id))fijarDueno(s.user.id);guardarSesion(null);estadoCuenta.ultima=null;limpiarSync();return null}throw e}
  const n=Object.assign(s,{access_token:r.access_token,refresh_token:r.refresh_token,expires_at:Date.now()+(r.expires_in||3600)*1000});
  guardarSesion(n);return n;
}

// Fusión campo a campo: no se pierde lo hecho en ninguno de los dos dispositivos.
const masNuevo=(a,b)=>(b.mod||0)>(a.mod||0)?b:a;
export function fusionar(a,b){
  const nuevo=masNuevo(a,b),otro=nuevo===a?b:a,r=JSON.parse(JSON.stringify(nuevo));
  // Limitación conocida: el XP total es el mayor de los dos. No se puede sumar sin duplicar lo que ambos ya compartían (no hay registro de lo ganado por dispositivo), así que el XP ganado en paralelo en dos dispositivos sin sincronizar se pierde en parte.
  r.xp=Math.max(a.xp||0,b.xp||0);
  r.done={};for(const x of [a.done,b.done])for(const k in x||{})if(!r.done[k]||(x[k].acc||0)>(r.done[k].acc||0))r.done[k]=x[k];
  r.aprendidos=Object.assign({},b.aprendidos,a.aprendidos);for(const k in b.aprendidos||{})if((b.aprendidos[k]||'')>(r.aprendidos[k]||''))r.aprendidos[k]=b.aprendidos[k];
  r.srs={};for(const x of [a.srs,b.srs])for(const k in x||{}){const v=x[k],w=r.srs[k];if(!w||v.step>w.step||(v.step===w.step&&v.due>w.due))r.srs[k]=v}
  for(const k in r.srs)if([a.srs,b.srs].some(x=>x&&x[k]&&x[k].seguro))r.srs[k]=Object.assign({},r.srs[k],{seguro:true});
  for(const k in r.aprendidos)delete r.srs[k];
  r.stats={ex:{},min:Math.max(a.stats&&a.stats.min||0,b.stats&&b.stats.min||0)};
  for(const k of ['perfectas','repasos','rachaMax','misionesDias'])r.stats[k]=Math.max(a.stats&&a.stats[k]||0,b.stats&&b.stats[k]||0);
  r.logros=fusionarLogros(a.logros,b.logros);
  r.misiones=fusionarMisiones(a.misiones,b.misiones);
  r.stats.conf=confLimpia(null);for(const k in r.stats.conf)r.stats.conf[k]=Math.max(confLimpia(a.stats&&a.stats.conf)[k],confLimpia(b.stats&&b.stats.conf)[k]);
  for(const x of [a.stats&&a.stats.ex,b.stats&&b.stats.ex])for(const k in x||{})if(!r.stats.ex[k]||x[k].n>r.stats.ex[k].n)r.stats.ex[k]=x[k];
  for(const c of ['guias','leidas','dominadas','pruebas','sim'])r[c]=Object.assign({},otro[c],r[c]);
  // Tarjetas de guía vistas: unión por unidad.
  r.tarjetas={};for(const x of [a.tarjetas,b.tarjetas])for(const k in x||{})r.tarjetas[k]=[...new Set([...(r.tarjetas[k]||[]),...(Array.isArray(x[k])?x[k]:[])])];
  r.tarjetas=tarjetasLimpias(r.tarjetas);
  // Casos ramificados: lo mejor de cada campo por caso.
  r.ramas={};for(const x of [a.ramas,b.ramas])for(const k in x||{}){const v=x[k],w=r.ramas[k];r.ramas[k]=w?{intentos:Math.max(w.intentos,v.intentos),mejorProceso:Math.max(w.mejorProceso,v.mejorProceso),mejorEur:Math.max(w.mejorEur,v.mejorEur),...['mejorR','mejorPct'].reduce((o,k)=>{if(w[k]!=null||v[k]!=null)o[k]=Math.max(w[k]==null?-Infinity:w[k],v[k]==null?-Infinity:v[k]);return o},{}),fecha:w.fecha>v.fecha?w.fecha:v.fecha}:Object.assign({},v)}
  // Diario de operaciones: unión por id; si está en los dos, la editada más recientemente.
  r.diario=fusionarDiario(a.diario,b.diario);
  // XP por día: el mayor de cada día entre los dos estados.
  r.diasXp={};for(const x of [a.diasXp,b.diasXp])for(const k in x||{})if(!(k in r.diasXp)||x[k]>r.diasXp[k])r.diasXp[k]=x[k];
  r.diasXp=diasLimpios(r.diasXp);
  // Novedades: gana la fecha más antigua (así no se repite el aviso); semana superada: la más reciente.
  const na=a.novedades&&a.novedades.hoy,nb=b.novedades&&b.novedades.hoy;
  r.novedades=na&&nb?{hoy:na<nb?na:nb}:na?{hoy:na}:nb?{hoy:nb}:{};
  r.semanaSuperada=(a.semanaSuperada||'')>(b.semanaSuperada||'')?(a.semanaSuperada||''):(b.semanaSuperada||'');
  // Rango: el mayor alcanzado (y nunca menos que el de su XP, sin celebrarlo). Reto de un amigo: gana la semana mayor.
  r.rango=Math.max(a.rango||0,b.rango||0,rangoDe(r.xp).i);
  const ca=retoLimpio(a.retoAmigo),cb=retoLimpio(b.retoAmigo);
  r.retoAmigo=ca&&cb?(cb.semana>ca.semana?cb:ca.semana>cb.semana?ca:retoLimpio(nuevo.retoAmigo)||ca):ca||cb||null;
  // Bienvenida vista: gana la fecha no vacía (la más antigua si hay las dos).
  r.intro=a.intro&&b.intro?(a.intro<b.intro?a.intro:b.intro):a.intro||b.intro||'';
  // Racha: la del dispositivo que practicó más recientemente.
  const ra=(a.last||'')>(b.last||'')||((a.last||'')===(b.last||'')&&(a.streak||0)>=(b.streak||0))?a:b;
  for(const c of ['streak','last','day','dayXp','protector'])r[c]=ra[c];
  if((a.last||'')===(b.last||''))r.protector=Math.max(a.protector||0,b.protector||0);  // mismo último día: no se pierde el protector ganado en el otro dispositivo
  // Contadores del día: si los dos son del mismo día, no se pierde lo ganado en ninguno.
  if(a.day&&a.day===b.day)r.dayXp=Math.max(a.dayXp||0,b.dayXp||0);
  // Reto y mercado: gana la fecha (o semana) más reciente; si coinciden, hecho en cualquiera = hecho (y el mejor resultado).
  const reto=[a.reto,b.reto].filter(x=>x&&x.fecha);
  if(reto.length){const f=reto.map(x=>x.fecha).sort().pop(),m=reto.filter(x=>x.fecha===f);r.reto={fecha:f,ok:m.some(x=>x.ok)}}
  const mer=[a.mercado,b.mercado].filter(x=>x&&x.semana!=null);
  if(mer.length){const w=mer.map(x=>String(x.semana)).sort().pop(),m=mer.filter(x=>String(x.semana)===w);r.mercado=m.reduce((p,x)=>(x.ok||0)>(p.ok||0)?x:p,m[0])}
  r.skipBasics=!!(a.skipBasics||b.skipBasics);r.avisoBase=!!(a.avisoBase||b.avisoBase);r.legal=Math.max(a.legal||0,b.legal||0);
  r.placement=r.placement||otro.placement||null;r.objetivo=r.objetivo||otro.objetivo||null;
  r.mod=Math.max(a.mod||0,b.mod||0);
  r.plus=null;  // el acceso de pago no sale de ningún estado guardado (plus.js)
  return r;
}

// Baja el estado guardado, lo fusiona con el local, lo aplica y sube el resultado. Devuelve true si cambió algo.
// Solo hay una a la vez: si llega otra petición mientras tanto, se repite al terminar (para no perder cambios).
let enCurso=null, repetir=false, fusionado=false, version=0;
// Al cerrar sesión, borrar la cuenta o cambiar de usuario: nada pendiente de la sesión anterior debe subirse a la nueva.
function limpiarSync(){olvidarSuscripcion();clearTimeout(temporizador);temporizador=null;fusionado=false;repetir=false;version++;marcar(false)}
const canon=o=>JSON.stringify(o,(k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v);
export function sincronizar(){
  if(enCurso){repetir=true;return enCurso}
  enCurso=(async()=>{
    let cambio=false;
    try{
      do{repetir=false;cambio=(await sincronizarUna())||cambio}while(repetir);
      // La suscripción es aparte del progreso: si falla, no cuenta como error de sincronización (se conserva la última respuesta).
      if(PLUS||pagosActivos()){const antes=JSON.stringify(suscripcion());try{await leerSuscripcion()}catch(e){}cambio=cambio||JSON.stringify(suscripcion())!==antes}
    }finally{enCurso=null}
    return cambio;
  })();
  return enCurso;
}
async function sincronizarUna(){
  if(soloLectura())return false;
  const s=await token();if(!s)return false;
  try{
    const filas=await pedir('/rest/v1/progreso?select=estado&user_id=eq.'+s.user.id,{token:s.access_token});
    const remoto=filas&&filas[0]&&filas[0].estado;
    if(remoto&&(remoto.v||1)>STATE_V){estadoCuenta.error=true;return false}  // copia de una versión más nueva: no tocar
    // Progreso local de otra cuenta: se aparca y esta cuenta parte de lo suyo (aparcado de antes, si lo hay, o vacío).
    const dueno=leerDueno(),otra=!!dueno&&dueno!==s.user.id;
    let base=S;
    if(otra){
      if(!aparcar(dueno,S))throw new Error('no se pudo aparcar el progreso de la otra cuenta');
      base=leerAparcado(s.user.id)||DEF();
    }
    const antes=JSON.stringify(S),nuevo=remoto?fusionar(base,completar(remoto)):base;
    const cambio=otra||JSON.stringify(nuevo)!==antes;
    const actual=leerSesion();if(!actual||actual.user.id!==s.user.id)return false;  // se cerró la sesión mientras bajaba
    if(cambio)reemplazar(nuevo);  // conserva `mod` (el máximo de ambos) y no programa otra subida
    fijarDueno(s.user.id);if(otra)borrarAparcado(s.user.id);
    fusionado=true;
    // Solo se sube si hace falta: sin remoto, con cambios locales pendientes o si lo fusionado difiere de lo guardado.
    // Alta nueva: la cuenta aún no tenía progreso en el servidor y la primera subida ha ido bien (señal del servidor, sin guardar nada en el dispositivo).
    if(!remoto||pendiente()||canon(S)!==canon(remoto)){const subido=await subir(s);if(subido&&!remoto)medir('cuenta_creada')}
    else{estadoCuenta.ultima=new Date();estadoCuenta.error=false}
    return cambio;
  }catch(e){estadoCuenta.error=true;throw e}
}
// Suscripción de Rango Plus (tabla `suscripciones`, solo lectura para el usuario; la escribe el webhook de Stripe). Se guarda en
// memoria (suscripcion.js), nunca en localStorage. Devuelve la fila saneada o null; sin sesión válida, null; si falla la red, lanza.
export async function leerSuscripcion(){
  const s=await token();if(!s)return null;
  const filas=await pedir('/rest/v1/suscripciones?select=precio,estado,fin_periodo,cancela_al_final,fallo_desde,stripe_subscription&user_id=eq.'+s.user.id,{token:s.access_token});
  const actual=leerSesion();if(!actual||actual.user.id!==s.user.id)return null;  // se cerró o cambió la sesión mientras bajaba
  fijarSuscripcion(Array.isArray(filas)&&filas[0]||null);
  return suscripcion();
}
// Funciones de pago (Edge Functions de Supabase, con la sesión del usuario). Devuelven la dirección de Stripe a la que ir
// (Checkout o portal); cualquier otra dirección se rechaza.
async function llamarPago(funcion,body){
  const s=await token();
  if(!s){const e=new Error('sin sesión válida');e.sinSesion=true;throw e}
  const r=await pedir('/functions/v1/'+funcion,{method:'POST',token:s.access_token,body});
  const u=r&&r.url;
  if(typeof u!=='string'||!/^https:\/\/(checkout|billing)\.stripe\.com\//.test(u))throw new Error('respuesta no válida');
  return u;
}
export const crearPago=plan=>llamarPago('crear-pago',{plan});
export const abrirPortal=()=>llamarPago('portal',{});
const pendiente=()=>{try{return localStorage.getItem(SUBIR)==='1'}catch(e){return false}};
const marcar=b=>{try{b?localStorage.setItem(SUBIR,'1'):localStorage.removeItem(SUBIR)}catch(e){}};
// Cuerpo de la subida, o null si no toca subir: el estado pesa demasiado (la tabla lo limita a 1 MB) o el progreso
// local es de otra cuenta.
function cuerpoSubida(s){
  const d=leerDueno();if(d&&d!==s.user.id)return null;
  const c={user_id:s.user.id,estado:S,actualizado:new Date().toISOString()},texto=JSON.stringify(c);
  if(texto.length>MAX_SUBIDA){console.warn('Rango: el progreso pesa '+Math.round(texto.length/1024)+' KB y no se sube (máximo '+Math.round(MAX_SUBIDA/1024)+' KB).');return null}
  return texto;
}
// Devuelve true solo si ha subido de verdad (lanza si la subida falla).
async function subir(s){
  s=s||await token();if(!s||soloLectura())return false;
  const v=version;
  if(cuerpoSubida(s)===null){estadoCuenta.error=true;return false}
  await pedir('/rest/v1/progreso',{method:'POST',token:s.access_token,headers:{Prefer:'resolution=merge-duplicates'},
    body:{user_id:s.user.id,estado:S,actualizado:new Date().toISOString()}});
  if(v===version)marcar(false);  // si se guardó algo mientras subía, sigue pendiente
  estadoCuenta.ultima=new Date();estadoCuenta.error=false;
  return true;
}
// Al cerrar o ocultar la página: sube lo pendiente con keepalive. Solo si en esta sesión ya se fusionó con el
// servidor (si no, se podría pisar lo de otro dispositivo) y con el token aún válido (no se puede renovar aquí).
export function subirAlSalir(){
  const s=cuentaActiva()?leerSesion():null;
  if(!s||!fusionado||!pendiente()||soloLectura()||!(s.expires_at>Date.now()))return;
  try{
    const cuerpo=cuerpoSubida(s);if(cuerpo===null)return;
    fetch(cfg.url+'/rest/v1/progreso',{method:'POST',keepalive:true,headers:{apikey:cfg.anon,'Content-Type':'application/json',Authorization:'Bearer '+s.access_token,Prefer:'resolution=merge-duplicates'},
      body:cuerpo}).then(r=>{if(r.ok)marcar(false)},()=>{});
  }catch(e){}
}
export const hayPendiente=()=>!!sesion()&&pendiente();
// Tras cada guardado: queda marcado como pendiente y, tras unos segundos (para agrupar cambios), se sincroniza
// (baja, fusiona y sube), de modo que nunca se sube una fila entera sin haber leído antes la del servidor.
function programar(){
  if(!sesion()||soloLectura())return;
  version++;marcar(true);
  clearTimeout(temporizador);
  temporizador=setTimeout(()=>sincronizar().catch(()=>{estadoCuenta.error=true}),espera);
}
alGuardar.add(programar);

export async function cerrarSesion(){
  const s=leerSesion();
  // El progreso local se queda, marcado con su dueño: la cuenta siguiente no lo hereda.
  if(s&&s.user&&!leerDueno()&&UID.test(s.user.id))fijarDueno(s.user.id);
  guardarSesion(null);estadoCuenta.ultima=null;limpiarSync();
  if(s)try{await pedir('/auth/v1/logout',{method:'POST',token:s.access_token})}catch(e){}
}
// Borra la cuenta y su progreso en el servidor (función borrar_cuenta de docs/supabase.sql). El progreso local se queda
// (y deja de tener dueño: es de quien usa este dispositivo). Sin sesión válida o si el servidor falla, lanza un error:
// nunca se da por borrada una cuenta que no se ha borrado.
export async function borrarCuenta(){
  const habia=pendiente();
  limpiarSync();
  try{
    const s=await token();
    if(!s){const e=new Error('sin sesión válida');e.sinSesion=true;throw e}
    try{await pedir('/rest/v1/rpc/borrar_cuenta',{method:'POST',token:s.access_token,body:{}})}
    catch(e){if(e&&e.mensaje==='suscripcion_activa'){e.suscripcion=true;leerSuscripcion().catch(()=>{})}throw e}  // con suscripción viva el servidor se niega (docs/supabase.sql)
    borrarAparcado(s.user.id);if(leerDueno()===s.user.id)fijarDueno(null);
  }catch(e){if(habia&&sesion())marcar(true);throw e}
  guardarSesion(null);estadoCuenta.ultima=null;limpiarSync();
}
