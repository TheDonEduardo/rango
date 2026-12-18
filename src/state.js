// Progreso guardado en el dispositivo (localStorage): formato, migraciones, racha, rutas y repaso espaciado.
import {KEY,today,yest,addDays,dkey,shuffle,semanaIso} from './util.js';
import {FLAT,EXBYID,TRACKS,trackOf,libre,esPrimeraDeRuta} from './content.js';
import {plusLimpio,puede} from './plus.js';
import {ABIERTO} from './config.js';
import {diarioLimpio} from './diario.js';
import {calcLimpio,tamanoLimpio,pagoLimpio,dcfLimpio,rapidasLimpias} from './herramientas.js';
import {logrosLimpios} from './logros.js';
import {misionesVacias,misionesLimpias} from './misiones.js';
import {rangoDe,rangoIndiceValido} from './rangos.js';
import {retoLimpio} from './reto.js';

// Versión del formato guardado. Cada cambio de formato añade un paso a MIGRAR (de la versión n a la n+1),
// así el progreso de quien ya usa la app se convierte en vez de perderse.
export const STATE_V=4;
// Calibración: aciertos y fallos a la primera según lo marcado antes de comprobar (S: seguro, D: con dudas).
export const confVacia=()=>({sOk:0,sFallo:0,dOk:0,dFallo:0});
// Medición anónima (medicion.js): activa por defecto salvo que el navegador pida privacidad (Global Privacy Control o No Rastrear).
export const medirPorDefecto=()=>typeof navigator==='undefined'||!(navigator.globalPrivacyControl===true||navigator.doNotTrack==='1');
export const DEF=()=>({v:STATE_V,xp:0,streak:0,last:null,day:null,dayXp:0,diasXp:{},novedades:{},semanaSuperada:'',intro:'',rango:0,retoAmigo:null,done:{},all:false,track:'basico',skipBasics:false,avisoBase:false,legal:0,srs:{},sim:{},calc:null,recordatorio:{hora:'20:00',laborables:false},tamano:tamanoLimpio(null),pago:pagoLimpio(null),dcf:dcfLimpio(null),rapidas:rapidasLimpias(null),itin:null,mercado:null,stats:{ex:{},min:0,conf:confVacia(),perfectas:0,repasos:0,rachaMax:0,misionesDias:0},logros:{},misiones:misionesVacias(),guias:{},leidas:{},tarjetas:{},aprendidos:{},dominadas:{},pruebas:{},meta:40,protector:0,objetivo:null,medir:medirPorDefecto(),sonido:true,confianza:true,reto:null,ramas:{},diario:[],respaldo:{fecha:null,n:0,oculto:null},mod:0,plus:null});
// Meta diaria elegible y máximo de protectores (antes de load(), que sanea el estado al leerlo).
export const META_OPC=[20,40,80], PROTECTOR_MAX=2;
export const DIAS_XP=60, DIA_XP_MAX=10000;  // XP por día: cuántos días se guardan y tope por día (antes de load())
const MIGRAR={
  // 1 → 2: el repaso espaciado identificaba los ejercicios por posición («lección#índice», desde 0);
  // ahora cada ejercicio tiene un id estable («lección-n», desde 1).
  1:j=>{const srs={};for(const k in j.srs||{}){const m=/^(.+)#(\d+)$/.exec(k);srs[m?m[1]+'-'+(+m[2]+1):k]=j.srs[k]}j.srs=srs;return j},
  // 2 → 3: la Operación de la semana pasa a ser retrospectiva y se resuelve al comprobar (el plan lleva siempre `res`).
  // Los planes pendientes de la versión anterior (sin resultado) se descartan: ya no hay datos para resolverlos.
  2:j=>{const sim={};if(j.sim&&typeof j.sim==='object'&&!Array.isArray(j.sim))for(const k in j.sim){const g=j.sim[k];if(g&&typeof g==='object'&&g.res)sim[k]=g}j.sim=sim;return j},
  // 3 → 4: la medición anónima pasa a estar activa por defecto (con opción de desactivarla). Hasta ahora `medir` valía false sin que nadie
  // lo eligiera (el interruptor no se mostraba): se vuelve al valor por defecto, que respeta Global Privacy Control y No Rastrear.
  3:j=>{j.medir=medirPorDefecto();return j},
};
export function migrar(j){
  let v=Number.isInteger(j.v)&&j.v>=1?j.v:1;  // un v corrupto (1.5, -1, "abc") se trata como la versión 1
  while(v<STATE_V){if(!MIGRAR[v])break;j=MIGRAR[v](j);v++}
  j.v=STATE_V;return j;
}
// Estado completo a partir de lo guardado (cualquier versión): rellena lo que falte con los valores por defecto.
// Un estado sin `rango` (anterior a los rangos) se fija al de su XP sin celebrarlo: `sinRango` se mira antes de rellenar con DEF().
export const completar=j=>{const sinRango=!(j&&typeof j==='object'&&'rango' in j),sinIntro=!(j&&typeof j==='object'&&'intro' in j),s=Object.assign(DEF(),migrar(j));s.stats=Object.assign({ex:{},min:0},s.stats);limpiarEscalares(s);if(sinRango)s.rango=Math.max(s.rango,rangoDe(s.xp).i);
  // Quien ya tenía progreso antes de la bienvenida (estado sin la clave `intro`) no la ve: se marca como vista.
  if(sinIntro&&(s.xp>0||Object.keys(s.done).length||s.legal>0||s.objetivo||s.diario.length))s.intro=today();
  return s};
export const confLimpia=c=>{const r=confVacia();if(obj(c))for(const k in r)if(Number.isInteger(c[k])&&c[k]>=0)r[k]=c[k];return r};
const obj=v=>!!v&&typeof v==='object'&&!Array.isArray(v), num=v=>typeof v==='number'&&Number.isFinite(v);
// Colección de entradas: se descartan las que no cumplen `ok` (en vez de fallar al usarlas) y las claves peligrosas.
const PELIGROSAS=['__proto__','constructor','prototype'];
const filtrar=(o,ok)=>{const r={};if(obj(o))for(const k of Object.keys(o))if(!PELIGROSAS.includes(k)&&ok(o[k]))r[k]=o[k];return r};
// Mapas de id → fecha AAAA-MM-DD (o true/1 en las guías vistas): los ids son de unidad o de ruta, sin caracteres raros.
const ID=/^[\w-]{1,64}$/;
const mapaFechas=(o,permiteBool)=>{const r=filtrar(o,v=>fechaValida(v)||(permiteBool&&(v===true||v===1)));for(const k of Object.keys(r))if(!ID.test(k))delete r[k];return r};
// Tarjetas de guía ya vistas (en lecciones o en la guía): {unidad: ['g1', ...]}, solo ids con forma g<número> y sin repetir.
export function tarjetasLimpias(o){
  const r={};
  for(const k of Object.keys(filtrar(o,Array.isArray))){
    if(!ID.test(k))continue;
    const v=[...new Set(o[k].filter(x=>typeof x==='string'&&/^g\d{1,3}$/.test(x)))].slice(0,12);
    if(v.length)r[k]=v;
  }
  return r;
}
const SIM_ESTADOS=['stop','objetivo','abierta','sin entrada'];
const precio=v=>num(v)&&v>0&&v<1e7;
// Operación de la semana: solo entradas con la forma que escribe simSave (plan de tres precios ordenados y resultado).
function simLimpia(o){
  const r={};
  for(const k of Object.keys(obj(o)?o:{})){
    const g=o[k];
    if(!/^\d{4}-W\d{2}$/.test(k)||!obj(g)||!obj(g.plan)||!obj(g.res))continue;
    const {entry,stop,target}=g.plan,x=g.res;
    if(!precio(entry)||!precio(stop)||!precio(target)||!(stop<entry&&entry<target))continue;
    if(!SIM_ESTADOS.includes(x.estado)||!num(x.r)||Math.abs(x.r)>1e6||typeof x.nombre!=='string'||x.nombre.length>120||!Number.isInteger(x.sesiones)||x.sesiones<0||x.sesiones>1000)continue;
    r[k]={ticker:typeof g.ticker==='string'?g.ticker.slice(0,20):'',plan:{entry,stop,target},fecha:fechaValida(g.fecha)?g.fecha:'1970-01-01',res:{estado:x.estado,r:x.r,nombre:x.nombre,sesiones:x.sesiones}};
  }
  return r;
}
// Pruebas por ruta: {unidades, date} o {saltada:true}. Prueba de nivel: {score, total, date} o {skipped:true}.
function pruebasLimpias(o){
  const r={};
  for(const k of Object.keys(filtrar(o,obj))){
    const v=o[k];if(!ID.test(k))continue;
    if(v.saltada===true)r[k]={saltada:true};
    else if(Number.isInteger(v.unidades)&&v.unidades>=0&&v.unidades<=999&&fechaValida(v.date))r[k]={unidades:v.unidades,date:v.date};
  }
  return r;
}
function placementLimpio(v){
  if(!obj(v))return null;
  if(v.skipped===true)return {skipped:true};
  if(Number.isInteger(v.score)&&v.score>=0&&v.score<=999&&Number.isInteger(v.total)&&v.total>=0&&v.total<=999&&fechaValida(v.date))return {score:v.score,total:v.total,date:v.date};
  return null;
}
const cont=v=>Number.isInteger(v)&&v>=0&&v<=1e6?v:0;  // contadores de logros (lecciones perfectas, repasos, racha máxima)
// Saneado común de las colecciones que la app recorre al arrancar (load, leerCopia y estado remoto pasan por aquí).
function limpiarColecciones(s){
  s.srs=filtrar(s.srs,v=>obj(v)&&Number.isInteger(v.step)&&v.step>=0&&fechaValida(v.due));
  s.done=filtrar(s.done,v=>obj(v)&&num(v.acc)&&v.acc>=0&&v.acc<=1);
  // Cada entrada se reconstruye con solo sus campos conocidos (nada de propiedades ajenas).
  for(const k in s.done){const v=s.done[k],o={acc:v.acc};if(v.test===true)o.test=true;s.done[k]=o}
  for(const k in s.srs){const v=s.srs[k],o={step:v.step,due:v.due};if(v.seguro===true)o.seguro=true;s.srs[k]=o}
  s.aprendidos=filtrar(s.aprendidos,fechaValida);
  s.diasXp=diasLimpios(s.diasXp);
  s.novedades=novedadesLimpias(s.novedades);
  if(!(typeof s.semanaSuperada==='string'&&/^\d{4}-W\d{2}$/.test(s.semanaSuperada)))s.semanaSuperada='';
  s.rango=rangoIndiceValido(s.rango)??rangoDe(s.xp).i;  // índice más alto alcanzado (nunca baja); si no es válido, el de su XP
  s.retoAmigo=retoLimpio(s.retoAmigo);
  s.sim=simLimpia(s.sim);
  s.tarjetas=tarjetasLimpias(s.tarjetas);s.guias=mapaFechas(s.guias,true);s.leidas=mapaFechas(s.leidas);s.dominadas=mapaFechas(s.dominadas);
  s.pruebas=pruebasLimpias(s.pruebas);if(s.placement!==undefined)s.placement=placementLimpio(s.placement);  // sin valor por defecto: si falta, sigue faltando
  // Casos ramificados: por id de caso, solo el resumen (intentos, mejor proceso en decisiones acordes al método, mayor resultado y fecha).
  s.ramas=filtrar(s.ramas,v=>obj(v)&&Number.isInteger(v.intentos)&&v.intentos>=1&&v.intentos<=1e6&&Number.isInteger(v.mejorProceso)&&v.mejorProceso>=0&&v.mejorProceso<=99&&num(v.mejorEur)&&Math.abs(v.mejorEur)<=1e9&&((num(v.mejorR)&&Math.abs(v.mejorR)<=1e6)||(num(v.mejorPct)&&Math.abs(v.mejorPct)<=1e6))&&fechaValida(v.fecha));
  for(const k in s.ramas){const v=s.ramas[k],o={intentos:v.intentos,mejorProceso:v.mejorProceso,mejorEur:v.mejorEur};
    // mejorR (casos con stop) o mejorPct (casos sin stop, % sobre lo aportado): se conserva el que sea un número válido.
    if(num(v.mejorR)&&Math.abs(v.mejorR)<=1e6)o.mejorR=v.mejorR;if(num(v.mejorPct)&&Math.abs(v.mejorPct)<=1e6)o.mejorPct=v.mejorPct;
    o.fecha=v.fecha;s.ramas[k]=o}
  const st=obj(s.stats)?s.stats:{};
  s.stats=Object.assign({},st,{ex:filtrar(st.ex,v=>obj(v)&&num(v.n)&&v.n>=0&&num(v.f)&&v.f>=0&&num(v.u)),min:num(st.min)&&st.min>=0?st.min:0,conf:confLimpia(st.conf),perfectas:cont(st.perfectas),repasos:cont(st.repasos),rachaMax:cont(st.rachaMax),misionesDias:cont(st.misionesDias)});
  s.logros=logrosLimpios(s.logros,fechaValida);
  s.misiones=misionesLimpias(s.misiones,fechaValida);
  for(const k in s.stats.ex){const v=s.stats.ex[k];s.stats.ex[k]={n:v.n,f:v.f,u:v.u}}
}
// Los escalares de una copia o de un estado remoto acaban en el HTML: solo se aceptan valores de su tipo y rango;
// lo demás vuelve al valor por defecto (como calcLimpio en herramientas.js).
const FECHA=/^(\d{4})-(\d{2})-(\d{2})$/;
export const fechaValida=v=>{
  const m=typeof v==='string'&&FECHA.exec(v);if(!m)return false;
  const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));  // calendario real: 2026-02-31 no existe
  return d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[3];
};
export function limpiarEscalares(s){
  const d=DEF(),ent=(v,max)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&(max==null||v<=max);
  for(const k of ['xp','streak','dayXp','legal','mod'])if(!ent(s[k]))s[k]=d[k];
  if(!ent(s.protector,PROTECTOR_MAX))s.protector=d.protector;
  for(const k of ['last','day'])if(s[k]!==null&&!fechaValida(s[k]))s[k]=d[k];
  if(!TRACKS.some(r=>r.id===s.track))s.track=d.track;
  if(!META_OPC.includes(s.meta))s.meta=d.meta;
  for(const k of ['all','skipBasics','avisoBase'])if(s[k]!==true)s[k]=d[k];  // booleanos estrictos: solo `true` cuenta
  if(typeof s.itin!=='string'||!ID.test(s.itin))s.itin=d.itin;  // id de itinerario (la vista ignora los que no existen)
  const mc=s.mercado;
  s.mercado=obj(mc)&&typeof mc.semana==='string'&&/^\d{4}-W\d{2}$/.test(mc.semana)&&ent(mc.ok,999)&&ent(mc.total,999)&&mc.ok<=mc.total?{semana:mc.semana,ok:mc.ok,total:mc.total}:d.mercado;
  s.reto=obj(s.reto)&&fechaValida(s.reto.fecha)&&typeof s.reto.ok==='boolean'?{fecha:s.reto.fecha,ok:s.reto.ok}:d.reto;
  if(s.intro!==''&&!fechaValida(s.intro))s.intro=d.intro;  // fecha en que se vio la bienvenida ('' = aún no)
  if(typeof s.medir!=='boolean')s.medir=d.medir;  // la elección del usuario (true o false); otra cosa, el valor por defecto
  if(typeof s.sonido!=='boolean')s.sonido=d.sonido;
  if(typeof s.confianza!=='boolean')s.confianza=d.confianza;
  s.diario=diarioLimpio(s.diario);  // diario de operaciones: solo operaciones válidas (cifras finitas, stop del lado correcto), como mucho 500
  s.plus=plusLimpio(s.plus);  // suscripción: nunca se acepta lo guardado por el usuario (el acceso llega del servidor: plus.js)
  if(s.objetivo!==null&&s.objetivo!=='ninguno'&&!TRACKS.some(r=>r.id===s.objetivo))s.objetivo=d.objetivo;  // lista cerrada
  s.calc=obj(s.calc)?calcLimpio(s.calc):null;  // simulador de aportaciones: solo números acotados y casillas
  s.tamano=tamanoLimpio(s.tamano);s.pago=pagoLimpio(s.pago);s.dcf=dcfLimpio(s.dcf);s.rapidas=rapidasLimpias(s.rapidas);  // herramientas: solo números dentro de sus límites
  const rp=obj(s.respaldo)?s.respaldo:{};
  s.respaldo={fecha:fechaValida(rp.fecha)?rp.fecha:null,n:ent(rp.n)?rp.n:0,oculto:fechaValida(rp.oculto)?rp.oculto:null};
  const rc=obj(s.recordatorio)?s.recordatorio:{};
  s.recordatorio={hora:typeof rc.hora==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(rc.hora)?rc.hora:d.recordatorio.hora,laborables:rc.laborables===true};
  limpiarColecciones(s);
  return s;
}
// Si lo guardado no se puede leer, se copia el texto crudo antes de que un guardado lo pise. El primer respaldo
// no se sobrescribe (es el más cercano a lo que se perdió); si ya hay uno distinto, el nuevo va a un segundo hueco.
export const RESPALDO=KEY+'.respaldo';
function respaldar(crudo){
  try{
    const a=localStorage.getItem(RESPALDO);
    if(a==null)localStorage.setItem(RESPALDO,crudo);
    else if(a!==crudo)localStorage.setItem(RESPALDO+'2',crudo);
  }catch(e){}
}
// Solo lectura: lo guardado es de una versión más nueva de Rango. Se arranca con un estado vacío en memoria pero
// sin escribir (ni subir a la cuenta) hasta que el usuario importe una copia o reinicie; así no se degrada su progreso.
let soloLect=false;
export const soloLectura=()=>soloLect;
function load(){
  let crudo=null;
  try{crudo=localStorage.getItem(KEY)}catch(e){}
  if(crudo==null)return DEF();
  try{
    const j=JSON.parse(crudo);
    if(obj(j)){
      if((j.v||1)>STATE_V){respaldar(crudo);soloLect=true;return DEF()}
      return completar(j);
    }
  }catch(e){}
  respaldar(crudo);
  return DEF();
}
export let S=load();
// alGuardar: funciones que se avisan tras cada guardado (la sincronización con la cuenta, si está activa).
export const alGuardar=new Set();
export function save(){if(soloLect)return;S.mod=Date.now();try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}alGuardar.forEach(f=>f())}
export function resetState(){soloLect=false;S=DEF();ascensoPend=null;save()}
// Aplica un estado fusionado con la cuenta: se guarda tal cual (conserva su `mod`) y no dispara la subida.
export function reemplazar(estado){if(soloLect)return;S=estado;ascensoPend=null;try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}

// Copia de seguridad: archivo JSON con el estado y su versión. Se puede recuperar en otro dispositivo.
export const exportar=()=>JSON.stringify({app:'rango',v:STATE_V,fecha:today(),estado:S});
// Lee una copia y devuelve {estado, resumen} o null si no es una copia válida de Rango (no toca el progreso).
const COPIA_CHARS=5e6, COPIA_ENTRADAS=20000;
export function leerCopia(texto){
  try{
    if(typeof texto!=='string'||texto.length>COPIA_CHARS)return null;
    const j=JSON.parse(texto),e=j&&j.estado,obj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
    if(!j||j.app!=='rango'||!obj(e)||typeof e.xp!=='number'||!obj(e.done))return null;
    // Los campos que sean colecciones tienen que serlo (una copia retocada con null rompería la app).
    if(['srs','sim','stats','guias','leidas','tarjetas','aprendidos','dominadas','pruebas','ramas','logros','diasXp'].some(k=>k in e&&!obj(e[k]))||('diario' in e&&!Array.isArray(e.diario))||(obj(e.stats)&&'ex' in e.stats&&!obj(e.stats.ex)))return null;
    // Una copia real tiene unos cientos de entradas por colección: miles de miles no es de Rango.
    if(['srs','sim','guias','leidas','tarjetas','aprendidos','dominadas','pruebas','ramas','done'].some(k=>obj(e[k])&&Object.keys(e[k]).length>COPIA_ENTRADAS)||(obj(e.stats)&&obj(e.stats.ex)&&Object.keys(e.stats.ex).length>COPIA_ENTRADAS)||(Array.isArray(e.diario)&&e.diario.length>COPIA_ENTRADAS))return null;
    // Copia hecha con una versión más nueva de Rango: no se puede convertir hacia atrás.
    if((e.v||1)>STATE_V)return 'nueva';
    const estado=completar(JSON.parse(JSON.stringify(j.estado)));
    return {estado,resumen:{fecha:fechaValida(j.fecha)?j.fecha:'',xp:estado.xp,lecciones:Object.keys(estado.done).length}};
  }catch(e){return null}
}
// Devuelve false (sin tocar el progreso en memoria) si no se puede guardar: así no se pierde lo que hay por una copia que no cabe.
export function importar(estado){
  estado.mod=Date.now();
  try{localStorage.setItem(KEY,JSON.stringify(estado))}catch(e){return false}
  soloLect=false;S=estado;ascensoPend=null;alGuardar.forEach(f=>f());return true;
}

// Racha: sigue viva si practicaste hoy o ayer, o anteayer con un protector disponible (se gastará al practicar).
export const streakNow=()=>(S.last===today()||S.last===addDays(1)||S.last===yest()||(S.last===addDays(-2)&&S.protector>0))?S.streak:0;
// «Racha en peligro»: racha viva de 2 días o más, sin XP hoy y a partir de las 18:00 locales. `ahora` es inyectable (tests).
// Devuelve null o {n, protector}: protector = la racha solo sigue porque se gastará uno al practicar (último día = anteayer).
export const HORA_RACHA=18;
export function rachaEnPeligro(ahora=new Date()){
  const n=streakNow();
  if(n<2||ahora.getHours()<HORA_RACHA)return null;
  if(dayXpNow()>0||(S.diasXp&&S.diasXp[today()]>0))return null;
  return {n,protector:S.last===addDays(-2)};
}
// Protectores de racha: uno por cada 7 días seguidos, como mucho PROTECTOR_MAX guardados.
export function sumarRacha(){
  const hoy=today();if(S.last===hoy||S.last===addDays(1))return {};  // addDays(1): el último día es «mañana» (otro huso): ya cuenta
  let usado=false,ganado=false;
  if(S.last===yest())S.streak++;
  else if(S.last===addDays(-2)&&S.protector>0){S.protector--;S.streak++;usado=true}
  else S.streak=1;
  S.last=hoy;
  if(S.streak%7===0&&S.protector<PROTECTOR_MAX){S.protector++;ganado=true}
  return {usado,ganado};
}
// Aviso para guardar el progreso (inicio): con 3 lecciones o más, sin cuenta y sin copia reciente. «Ahora no» lo oculta 30 días;
// una copia hecha se vuelve a pedir pasados 60 días si hay lecciones nuevas desde entonces.
export const RESPALDO_MIN=3, RESPALDO_OCULTO=30, RESPALDO_CADUCA=60;
const diasEntre=(a,b)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/864e5);
export function respaldoPendiente(hayCuenta){
  const n=Object.keys(S.done).length,r=S.respaldo||{};
  if(hayCuenta||n<RESPALDO_MIN)return false;
  const hoy=today();
  if(r.oculto&&diasEntre(r.oculto,hoy)<RESPALDO_OCULTO)return false;
  if(r.fecha)return diasEntre(r.fecha,hoy)>RESPALDO_CADUCA&&n>(r.n||0);
  return true;
}
export const dayXpNow=()=>S.day===today()?S.dayXp:0;
// XP por día (S.diasXp = {'AAAA-MM-DD': xp}, solo los últimos DIAS_XP días): alimenta la fila de la semana.
// Saneado: solo fechas reales y enteros 0..DIA_XP_MAX; si sobran, se quedan las DIAS_XP fechas más recientes.
export function diasLimpios(o){
  const r={};
  if(obj(o))for(const k of Object.keys(o))if(fechaValida(k)&&Number.isInteger(o[k])&&o[k]>=0&&o[k]<=DIA_XP_MAX)r[k]=o[k];
  const ks=Object.keys(r).sort();
  for(const k of ks.slice(0,Math.max(0,ks.length-DIAS_XP)))delete r[k];
  return r;
}
// Único sitio donde se suma XP (lección, guía, caso ramificado): total, XP del día y XP por día, podando lo de hace más de 60 días.
export function sumarXp(n,hoy=today()){
  const novato=esNovato();
  if(!novato)asegurarNoNovato();  // antes de podar: el historial que se va no puede devolverlo al modo novato
  if(S.day!==hoy){S.day=hoy;S.dayXp=0}
  S.xp+=n;S.dayXp+=n;
  const d=obj(S.diasXp)?S.diasXp:(S.diasXp={});
  d[hoy]=Math.min(DIA_XP_MAX,(d[hoy]||0)+n);
  const corte=dkey(new Date(+hoy.slice(0,4),+hoy.slice(5,7)-1,+hoy.slice(8,10)-(DIAS_XP-1)));
  for(const k of Object.keys(d))if(k<corte)delete d[k];
  notaNovedad(novato,hoy);
  subirRango();
}
// Rangos: el más alto alcanzado va en S.rango (nunca baja). Si el XP cruza un umbral, el ascenso queda pendiente ({de, a}, no se guarda)
// hasta que lo recoge el resultado de la siguiente lección (`tomarAscenso`). Fuera de una lección (guía leída, caso ramificado) solo se
// actualiza S.rango y el ascenso sale en el siguiente resultado.
let ascensoPend=null;
function subirRango(){
  const i=rangoDe(S.xp).i;
  if(i>S.rango){ascensoPend={de:ascensoPend?ascensoPend.de:S.rango,a:i};S.rango=i}
}
// Un pendiente que ya no cuadra con el rango guardado (otro estado lo reemplazó) se descarta.
export function tomarAscenso(){const a=ascensoPend;ascensoPend=null;return a&&a.a===S.rango&&a.de<a.a?a:null}
// Novato: menos de NOVATO_DIAS días con XP y menos de NOVATO_LECCIONES lecciones hechas, con menos de NOVATO_XP de XP en total (cubre los
// estados guardados antes de `diasXp`, que traen {}). Dejar de serlo es definitivo: con `novedades.hoy` (la marca de ese día) ya no se es
// novato, aunque la poda de `diasXp` deje menos de tres días. «Hoy» queda reducido a la meta y «Continuar», y no hay misiones ni reto.
export const NOVATO_DIAS=3, NOVATO_LECCIONES=6, NOVATO_XP=400;
// «¿Qué quieres aprender?»: se ofrece tras completar la primera lección (no antes) a quien aún no ha elegido objetivo y sigue siendo novato.
export const eligeObjetivo=(s=S)=>!s.objetivo&&Object.keys(s.done).length>0&&esNovato(s);
export function esNovato(s=S){
  if(obj(s.novedades)&&s.novedades.hoy)return false;
  if(num(s.xp)&&s.xp>=NOVATO_XP)return false;
  const dias=obj(s.diasXp)?Object.keys(s.diasXp).filter(k=>s.diasXp[k]>0).length:0;
  if(dias>=NOVATO_DIAS)return false;
  const lecciones=FLAT.filter(l=>l.kind==='lesson'&&s.done[l.id]).length;
  return lecciones<NOVATO_LECCIONES;
}
// Quien ya no es novato (por días, lecciones o XP) y aún no tiene la marca la recibe con la fecha de ayer: así no sale la línea de
// novedad (que es de hoy) y no se vuelve a serlo. Al arrancar y antes de podar días en sumarXp.
export function asegurarNoNovato(){
  if(S.novedades&&S.novedades.hoy)return;
  if(!esNovato())S.novedades={hoy:yest()};
}
// Novedades: el día en que se deja de ser novato se anuncia, una sola vez, una línea en «Hoy» (S.novedades = {hoy: fecha}).
// `eraNovato` es lo que valía esNovato() antes de la actividad de esta sesión.
export function notaNovedad(eraNovato,hoy=today()){
  if(eraNovato&&!esNovato()&&!(S.novedades&&S.novedades.hoy))S.novedades={hoy};
}
export function novedadesLimpias(o){return obj(o)&&fechaValida(o.hoy)?{hoy:o.hoy}:{}}
export const novedadHoy=()=>!esNovato()&&!!(S.novedades&&S.novedades.hoy===today());
// Semana en curso (de lunes a domingo): una entrada por día con su XP y su estado frente a la meta
// («meta» ≥ meta diaria, «practica» con algo de XP, «vacio» sin XP; los días por venir van con `futuro`).
export function semanaXp(base=new Date(),dias=S.diasXp,meta=S.meta){
  const lun=new Date(base.getFullYear(),base.getMonth(),base.getDate()-((base.getDay()+6)%7)),hoy=dkey(base),out=[];
  for(let i=0;i<7;i++){
    const f=dkey(new Date(lun.getFullYear(),lun.getMonth(),lun.getDate()+i)),xp=(dias&&dias[f])||0;
    out.push({fecha:f,xp,estado:xp>=meta?'meta':xp>0?'practica':'vacio',hoy:f===hoy,futuro:f>hoy});
  }
  return out;
}
// XP de la semana natural anterior (lunes a domingo) y de la actual: mismas fechas que semanaXp().
export function semanaAnteriorXp(base=new Date(),dias=S.diasXp){
  const lun=new Date(base.getFullYear(),base.getMonth(),base.getDate()-((base.getDay()+6)%7)-7);let xp=0;
  for(let i=0;i<7;i++)xp+=(dias&&dias[dkey(new Date(lun.getFullYear(),lun.getMonth(),lun.getDate()+i))])||0;
  return xp;
}
export const semanaActualXp=(base=new Date(),dias=S.diasXp)=>semanaXp(base,dias).reduce((a,d)=>a+d.xp,0);
// Reto contra ti mismo: con XP la semana pasada y sin ser novato. {antes, ahora, supera}.
export function retoSemana(base=new Date()){
  if(esNovato())return null;
  const antes=semanaAnteriorXp(base);if(antes<=0)return null;
  const ahora=semanaActualXp(base);return {antes,ahora,supera:ahora>antes};
}
// Reto de un amigo (S.retoAmigo = {semana, xp, racha}, de un enlace `?reto=`): se compara con tu XP de la semana natural en curso mientras
// su semana sea la actual o la anterior (si llegó de la pasada, sus XP finales siguen siendo la referencia). Sin novatos ni amigo sin XP.
export function retoAmigo(base=new Date()){
  const a=S.retoAmigo;if(!a||esNovato()||a.xp<=0)return null;
  const ant=new Date(base.getFullYear(),base.getMonth(),base.getDate()-7);
  if(a.semana!==semanaIso(base)&&a.semana!==semanaIso(ant))return null;
  const ahora=semanaActualXp(base);return {antes:a.xp,ahora,supera:ahora>a.xp,racha:a.racha};
}
// Hito del resultado: la primera vez en la semana ISO que la semana actual supera a la anterior (S.semanaSuperada). Marca y devuelve
// {antes, ahora}, o null si no toca. Quien llama guarda.
export function semanaSuperadaHito(base=new Date()){
  const r=retoSemana(base),w=semanaIso(base);
  if(!r||!r.supera||S.semanaSuperada===w)return null;
  S.semanaSuperada=w;return {antes:r.antes,ahora:r.ahora};
}

// Las rutas avanzadas se abren al completar los básicos obligatorios, al saltarlos o si ya hay progreso en ellas.
// Modo pruebas (ABIERTO en config.js) o «Desbloquear todo» (S.all): nada se bloquea. No guarda nada en S.
let abierto=ABIERTO;
export const abiertoParaTest=v=>{abierto=!!v};
export const todoAbierto=()=>abierto||!!S.all;
export function advancedOpen(){
  if(todoAbierto()||S.skipBasics)return true;
  // Las unidades básicas con gate:false (complementarias) no cuentan para abrir las otras rutas.
  const basic=FLAT.filter(l=>trackOf(l.unit)==='basico'&&l.unit.gate!==false);
  if(basic.every(l=>S.done[l.id]))return true;
  return FLAT.some(l=>!libre(trackOf(l.unit))&&!esPrimeraDeRuta(l)&&S.done[l.id]);  // la lección de prueba (la primera de cada ruta) no abre la ruta
}
// Aviso de base: quien entra en una ruta avanzada sin haber hecho ninguna lección de Básico (ni de la propia ruta) ve qué unidades básicas conviene repasar.
// Devuelve las primeras lecciones de esas unidades, o null si no aplica (ya lo cerró, saltó los básicos, tiene progreso o la ruta no es avanzada).
export const BASE_REPASO={pasiva:['cuentas','rentriesgo','etf'],materias:['cuentas','rentriesgo','activos'],fundamental:['cuentas','rentriesgo','ficha'],tecnico:['cuentas','rentriesgo','grafico'],derivados:['cuentas','rentriesgo','acciones'],cripto:['cuentas','rentriesgo','cripto']};
export function avisoBaseLecciones(s=S){
  const ids=BASE_REPASO[s.track];
  if(!ids||s.avisoBase||s.skipBasics)return null;
  if(FLAT.some(l=>s.done[l.id]&&(trackOf(l.unit)==='basico'||trackOf(l.unit)===s.track)))return null;
  const r=ids.map(id=>FLAT.find(l=>l.unit.id===id)).filter(Boolean);
  return r.length?r:null;
}
// Estado de cada lección por id. Cada ruta tiene su propia lección actual.
export function statuses(){
  const st={},cur={},adv=advancedOpen(),ult={};
  // Última lección hecha de cada ruta: una unidad complementaria (gate:false) sin hacer que queda ANTES no fija la lección actual ni bloquea (se hace cuando se quiera).
  FLAT.forEach((l,i)=>{if(S.done[l.id])ult[trackOf(l.unit)]=i});
  FLAT.forEach((l,i)=>{
    const t=trackOf(l.unit);
    if(S.done[l.id])st[l.id]='done';
    else if(l.unit.gate===false&&i<(ult[t]??-1)&&(libre(t)||adv)&&(l.kind==='lesson'||!FLAT.filter(x=>x.unit===l.unit&&x.kind==='lesson').every(x=>S.done[x.id])))st[l.id]=l.kind==='lesson'?'open':todoAbierto()?'open':'locked';  // el examen de esa unidad sigue la regla normal: no se abre ni pasa a «actual» por delante de sus lecciones
    // La lección actual es la primera no hecha que se puede abrir: con Plus activo y sin acceso, las de pago se saltan (siguen con candado).
    else if(!cur[t]&&puede(l,S)){cur[t]=1;st[l.id]=(libre(t)||adv||esPrimeraDeRuta(l))?'current':'locked'}  // la primera lección de cada ruta se puede probar sin abrirla
    // Quien avanzó fuera de orden (p. ej. tras el modo pruebas) sigue: la lección cuya anterior, de su misma unidad, está hecha se puede jugar aunque queden otras antes. No abre unidades enteras, repasos ni exámenes, ni la ruta cerrada.
    else st[l.id]=todoAbierto()||(l.kind==='lesson'&&i>0&&FLAT[i-1].unit===l.unit&&FLAT[i-1].kind==='lesson'&&S.done[FLAT[i-1].id]&&(libre(t)||adv)&&puede(l,S))?'open':'locked';
  });
  return st;
}

// Repaso espaciado: días hasta la siguiente aparición tras cada acierto. Tras el último, sale de la lista.
export const SRS_STEPS=[1,3,7,14], SRS_MAX=10;
// Los fallos marcados «Seguro» (`seguro: true` en su entrada) salen primero en el repaso del día.
export const srsPrioritario=ex=>!!(S.srs[ex.id]&&S.srs[ex.id].seguro===true);
export function srsDue(){
  const t=today();
  const l=Object.keys(S.srs).filter(u=>S.srs[u]&&S.srs[u].due<=t&&EXBYID.has(u)).map(u=>EXBYID.get(u));
  return l.filter(srsPrioritario).concat(l.filter(e=>!srsPrioritario(e)));
}
// Reto del día: una pregunta (de elegir o calcular) de las lecciones que ya has completado, la misma todo el día.
// Se elige con la fecha, así no hace falta guardarla; S.reto = {fecha, ok} anota que hoy ya está hecho.
export function retoHoy(){
  const pool=FLAT.filter(l=>l.kind==='lesson'&&S.done[l.id]).flatMap(l=>l.ex).filter(e=>e.id&&(e.t==='choice'||e.t==='num'));
  if(!pool.length)return null;
  let h=0;for(const c of today())h=(h*31+c.charCodeAt(0))>>>0;
  return pool[h%pool.length];
}
// Práctica rápida: RAPIDA_N preguntas (de elegir o calcular) de las lecciones ya hechas, de todas las rutas. Primero los puntos débiles,
// luego lo que no está aprendido y al final lo aprendido; se reparten entre rutas y lecciones (cada repetición de ruta o de lección resta ventaja).
export const RAPIDA_N=5;
export const rapidaPool=()=>FLAT.filter(l=>l.kind==='lesson'&&S.done[l.id]).flatMap(l=>l.ex).filter(e=>e.id&&(e.t==='choice'||e.t==='num'));
// Mercado y práctica rápida son para quien ya ha empezado: con menos de VETERANO_N lecciones hechas no salen.
export const VETERANO_N=3;
export const esVeterano=()=>Object.keys(S.done).length>=VETERANO_N;
// Fila de «Hoy» y misión `rapida`: la misma condición para que nunca salga una misión sin su botón.
export const rapidaVisible=()=>esVeterano()&&rapidaPool().length>=RAPIDA_N;
export function rapidaElegir(n=RAPIDA_N){
  const pool=shuffle(rapidaPool());if(pool.length<n)return [];
  const ruta=new Map(FLAT.filter(l=>l.kind==='lesson').map(l=>[l.id,trackOf(l.unit)]));
  const nivel=e=>{const x=S.stats&&S.stats.ex&&S.stats.ex[e.id];return x&&x.u===0?0:S.aprendidos[e.id]?2:1};
  const rutas={},lecs={},out=[];
  while(out.length<n){
    let mejor=null,mv=Infinity;
    for(const e of pool){
      if(out.includes(e))continue;
      const v=nivel(e)+0.9*(rutas[ruta.get(e.lesson)]||0)+0.5*(lecs[e.lesson]||0);
      if(v<mv){mv=v;mejor=e}
    }
    out.push(mejor);rutas[ruta.get(mejor.lesson)]=(rutas[ruta.get(mejor.lesson)]||0)+1;lecs[mejor.lesson]=(lecs[mejor.lesson]||0)+1;
  }
  return out;
}
export const retoHecho=()=>!!(S.reto&&S.reto.fecha===today());
export const srsResumen=()=>({enRepaso:Object.keys(S.srs).filter(u=>EXBYID.has(u)).length,aprendidos:Object.keys(S.aprendidos).filter(u=>EXBYID.has(u)).length});
// Un fallo lo programa para mañana; un acierto dentro del «Repaso del día» lo aplaza al siguiente intervalo.
export function srsRecord(ex,ok,enRepaso,conf){
  if(!ex.id)return;
  // Aprendido: superó todos los intervalos del repaso. Si vuelve a fallarse, deja de estarlo y vuelve al repaso.
  if(!ok){S.srs[ex.id]={step:0,due:addDays(SRS_STEPS[0])};if(conf==='s')S.srs[ex.id].seguro=true;delete S.aprendidos[ex.id];return}
  const r=S.srs[ex.id];
  // Acierto con dudas que aún no está en el repaso (ni aprendido): vuelve a los 3 días (segundo intervalo).
  if(!r&&conf==='d'&&!S.aprendidos[ex.id]&&!enRepaso){S.srs[ex.id]={step:1,due:addDays(SRS_STEPS[1])};return true}
  if(!r||!enRepaso)return;
  const st=r.step+1;
  if(st>=SRS_STEPS.length){delete S.srs[ex.id];S.aprendidos[ex.id]=today()}
  else S.srs[ex.id]={step:st,due:addDays(SRS_STEPS[st])};
}
