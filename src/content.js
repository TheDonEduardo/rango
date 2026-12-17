import {t} from './textos.js';
// Carga el contenido y construye la lista plana de lecciones. Dos capas (las genera `npm run empaquetar` desde src/content/units/):
//  - units.json, el ESQUELETO de todas las unidades (ejercicios reducidos a {id, t}, guía a [{id}]): es lo único que
//    bloquea el primer pintado y basta para el inicio, el camino, las estadísticas y los itinerarios;
//  - cuerpos-<ruta>.json, los ejercicios y las guías completos de cada ruta: se descargan en segundo plano (primero la
//    ruta guardada) y se funden EN SU SITIO en los mismos objetos (así FLAT, EXBYID y UNITS no cambian de identidad).
// Quien necesite el texto de un ejercicio o de una guía (jugar, abrir una guía) pide antes `cuerpos(rutas)`.
// Límite de 15 s por archivo: sin él, una red colgada deja «Cargando el contenido…» para siempre; al vencer, el fallo es el de cualquier error de red.
const LIMITE_GET=15000;
const get=async f=>{
  const ctl=typeof AbortController!=='undefined'?new AbortController():null,reloj=ctl?setTimeout(()=>ctl.abort(),LIMITE_GET):0;
  try{const r=await fetch(new URL('./content/'+f,import.meta.url),ctl?{signal:ctl.signal}:undefined);if(!r.ok)throw Object.assign(new Error(f+': '+r.status),{http:r.status});return await r.json()}
  finally{clearTimeout(reloj)}
};
// Archivo opcional: si no existe (404) se usa `def` y la app sigue; un fallo de red o de servidor se propaga para poder reintentar.
const opc=(f,def)=>get(f).catch(e=>{if(e&&e.http===404)return def;throw e});
// Lo único que espera el primer pintado es units.json. El resto llega después, en segundo plano (`cargarEnSegundoPlano`), y todo es opcional:
//  - casos.json (tools/casos.py): casos reales; se funden en `FLAT[i].casos`. Quien juega una lección lo espera antes (`esencial()`),
//    así una lección nunca empieza sin su caso por llegar tarde.
//  - glosario.json: se llena EN SITIO (mismo array); `glos()` no marca nada hasta que llega. Se espera con `esencial()` antes de pintar enunciados y guías.
//  - semana.json (tools/semana.py, «Operación de la semana» retrospectiva: gráfico + `despues`; con el formato antiguo, sin `despues`, se ignora),
//    mercado.json (tools/mercado.py), ramas/ (casos ramificados: index.json lista los ids): los usa la tarjeta «Hoy» y Herramientas;
//    al llegar los cuatro grupos (con casos) se avisa una vez con 'hoy' (`alCargar`) y el inicio se redibuja.
//  - historico.json (tools/historico.py): solo el simulador con datos reales; al llegar se avisa con 'historico'.
// Los `export let` son enlaces vivos: los módulos que los importan ven el valor nuevo sin cambiar nada (null / vacío mientras no llegan).
export const UNITS=await get('units.json');
export let CASOS=null,SEMANA=null,HISTORICO=null,MERCADO=null;
export const GLOSARIO=[],RAMAS=[];
// La ruta «basico» es el primer nivel: desbloquea las demás (o se salta desde el inicio).
// Orden del selector. Una ruta sin unidades (p. ej. «materias» mientras no tenga contenido) no se muestra.
export const TRACKS=['basico','personal','pasiva','materias','fundamental','tecnico','derivados','cripto'].filter(id=>UNITS.some(u=>(u.track||'tecnico')===id)).map(id=>({id,title:t.rutas[id]}));
// Rutas siempre abiertas: Básico y Finanzas (personal) no exigen haber completado nada antes.
export const libre=r=>r==='basico'||r==='personal';
export const trackOf=u=>u.track||'tecnico';
// Cada ejercicio fijo tiene un id estable («idLección-n», asignado al crearlo y que no cambia aunque se reordene):
// lo usan el repaso espaciado, las estadísticas y el test de nivel. Los casos reales no tienen.
export const EXBYID=new Map();
UNITS.forEach(u=>(u.lessons||[]).forEach(l=>l.ex.forEach(e=>{e.lesson=l.id;EXBYID.set(e.id,e)})));
// Test de nivel: dos ejercicios (id) de cada unidad obligatoria de Básico. Si se añade una unidad obligatoria,
// añade aquí dos de sus ejercicios (el test comprueba que cada unidad tiene los suyos).
export const PLACEMENT=['ba1-1','ba2-4','bb1-1','bb2-3','bc1-1','bc2-3','bd1-1','bd2-2','be1-1','be2-3','bf1-2','bf2-3'];
export const FLAT=[];
UNITS.forEach(u=>{
  if(!u.lessons) return;
  u.lessons.forEach(l=>{
    const casos=(CASOS&&CASOS.ex&&CASOS.ex[l.id])||[];
    FLAT.push(Object.assign({},l,{unit:u,kind:'lesson',casos}));
  });
  FLAT.push({id:u.id+'-rev',title:t.repasoUnidad,unit:u,kind:'review'});
});
// Primera lección de cada ruta (la de prueba: abierta aunque la ruta esté cerrada y permitida en la demo sin cuenta) y primera unidad con lecciones.
const PRIMERAS=new Map();
FLAT.forEach(l=>{if(l.kind==='lesson'&&!PRIMERAS.has(trackOf(l.unit)))PRIMERAS.set(trackOf(l.unit),l)});
export const primeraLeccion=r=>PRIMERAS.get(r)||null;
export const esPrimeraDeRuta=l=>!!l&&l.kind==='lesson'&&!!l.unit&&(PRIMERAS.get(trackOf(l.unit))||{}).id===l.id;
export const esPrimeraUnidadDeRuta=u=>!!u&&!!u.lessons&&(PRIMERAS.get(trackOf(u))||{}).unit===u;
// Examen de la unidad: EXAMEN_N ejercicios al azar de sus lecciones (o todos, si hay menos).
export const EXAMEN_N=8;
// ¿Se añade un caso real al final de la lección? Lo fija app.js con Plus (los casos son de pago); content.js no importa plus.js (ciclo).
let casosIncluidos=()=>true;
export const fijarCasosIncluidos=f=>{casosIncluidos=f};
export const exCount=l=>l.kind==='review'?Math.min(EXAMEN_N,l.unit.lessons.reduce((a,x)=>a+x.ex.length,0)):l.ex.length+(l.casos.length&&casosIncluidos()?1:0);

// Carga diferida del resto del contenido (cada pieza una sola vez; nunca rechaza: sin el archivo, la app sigue igual que sin él).
const extras=new Map(),listos=new Set();
// Si la descarga falla, la entrada se borra (no queda como lista) y se puede reintentar.
const lanza=(k,f)=>{if(!extras.has(k))extras.set(k,f().then(()=>{listos.add(k)},e=>{extras.delete(k);throw e}));return extras.get(k)};
const cargarCasos=()=>lanza('casos',()=>opc('casos.json',null).then(c=>{
  CASOS=c;FLAT.forEach(l=>{if(l.kind==='lesson')l.casos=(c&&c.ex&&c.ex[l.id])||[]});
}));
const cargarGlosario=()=>lanza('glosario',()=>opc('glosario.json',[]).then(g=>{GLOSARIO.splice(0,GLOSARIO.length,...g);avisos.forEach(f=>f('glosario'))}));
const cargarHistorico=()=>lanza('historico',()=>opc('historico.json',null).then(h=>{HISTORICO=h;if(h)avisos.forEach(f=>f('historico'))}));
// Avisa siempre (con lo que haya llegado) y, si algo falló, rechaza para que 'hoy' no quede como listo y se reintente.
const cargarHoy=()=>lanza('hoy',()=>Promise.allSettled([
  cargarCasos(),
  opc('semana.json',null).then(w=>w&&Array.isArray(w.despues)&&w.despues.length?w:null).then(w=>{SEMANA=w}),
  opc('mercado.json',null).then(m=>{MERCADO=m}),
  opc('ramas/index.json',[]).then(ids=>Promise.all(ids.map(i=>opc('ramas/'+i+'.json',null)))).then(l=>l.filter(Boolean)).then(l=>{RAMAS.splice(0,RAMAS.length,...l)})
]).then(r=>{avisos.forEach(f=>f('hoy'));const m=r.find(x=>x.status==='rejected');if(m)throw m.reason}));
// Lo que hace falta para jugar una lección o abrir una guía además de los cuerpos: casos reales y glosario. null si ya están.
// Opcionales ante CUALQUIER fallo: resuelve igualmente (se juega sin términos marcados ni caso), pero lo que falló no queda como listo y la
// siguiente llamada lo reintenta.
export const esencial=()=>{const p=[cargarGlosario(),cargarCasos()].filter((_,i)=>!listos.has(['glosario','casos'][i]));return p.length?Promise.allSettled(p).then(()=>{}):null};
// Todo lo diferido (para tests y para el arranque en segundo plano).
// Nunca rechaza; lo que falla se reintenta en la siguiente llamada (al volver al inicio o a la app).
export const cargarExtras=()=>Promise.allSettled([cargarGlosario(),cargarHoy(),cargarHistorico()]).then(r=>r.every(x=>x.status==='fulfilled'));

// Cuerpos por ruta. `cargarRuta` descarga y funde una ruta (una sola vez; si falla, se puede reintentar).
// `cuerpos(rutas)` devuelve una promesa con esas rutas (sin argumento, todas) o null si ya están, para no esperar en el camino normal.
const hechas=new Set(),vuelos=new Map(),avisos=[];
export const alCargar=f=>avisos.push(f);
function fundir(lista){
  for(const b of lista){
    const u=UNITS.find(x=>x.id===b.id);if(!u)continue;
    if(b.guia&&u.guia)u.guia.splice(0,u.guia.length,...b.guia);
    (b.lessons||[]).forEach(bl=>{const l=(u.lessons||[]).find(x=>x.id===bl.id);if(l)bl.ex.forEach((full,i)=>{if(l.ex[i]&&l.ex[i].id===full.id)Object.assign(l.ex[i],full)})});
  }
}
const cargarRuta=r=>{
  if(hechas.has(r))return Promise.resolve();
  if(!vuelos.has(r))vuelos.set(r,get('cuerpos-'+r+'.json').then(l=>{fundir(l);hechas.add(r);avisos.forEach(f=>f('ruta:'+r))},e=>{vuelos.delete(r);throw e}));
  return vuelos.get(r);
};
export const cuerpos=rs=>{const falta=(rs||TRACKS.map(r=>r.id)).filter(r=>!hechas.has(r));return falta.length?Promise.all(falta.map(cargarRuta)):null};
// Segundo plano: tras el primer pintado, una ruta tras otra (la guardada primero) para no competir con el arranque.
export function cargarEnSegundoPlano(primera){
  cargarExtras();
  const orden=[primera,...TRACKS.map(r=>r.id).filter(r=>r!==primera)].filter(r=>TRACKS.some(x=>x.id===r));
  // Una ruta que falla no aborta las siguientes; sin red, se reintenta al pedirla.
  return orden.reduce((p,r)=>p.then(()=>cargarRuta(r).catch(()=>{})),Promise.resolve());
}
