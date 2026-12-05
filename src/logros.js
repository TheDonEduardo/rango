// Logros (insignias): catálogo y cálculo puro desde el estado guardado (sin DOM). Cada logro tiene entre 2 y 4 niveles
// (bronce, plata, oro, diamante) y se calcula con datos que la app ya guarda; en S.logros solo se anota el nivel alcanzado y su fecha,
// para que un nivel no se pierda si el contenido o los contadores cambian. Los niveles nunca bajan.
import {FLAT,TRACKS,RAMAS,trackOf} from './content.js';
import {caminoMetodo} from './ramas.js';

// medida: de dónde sale el número (ver `medidas`). forma: variante de las velas del glifo (0-3), solo adorno.
export const LOGROS=[
  {id:'lecciones',medida:'lecciones',umbrales:[1,10,50,150],forma:0},
  {id:'racha',medida:'racha',umbrales:[3,7,30,100],forma:1},
  {id:'perfectas',medida:'perfectas',umbrales:[5,25,100],forma:2},
  {id:'dominadas',medida:'dominadas',umbrales:[1,5,20],forma:3},
  {id:'guias',medida:'guias',umbrales:[5,25,100],forma:0},
  {id:'rutas',medida:'rutas',umbrales:[1,3,8],forma:2},
  {id:'repasos',medida:'repasos',umbrales:[10,50,200],forma:1},
  {id:'metodo',medida:'metodo',umbrales:[1,2],forma:3},
  {id:'semanas',medida:'semanas',umbrales:[1,4,12],forma:2},
  {id:'xp',medida:'xp',umbrales:[1000,5000,20000],forma:0},
  {id:'misiones',medida:'misiones',umbrales:[3,10,30],forma:1},
];
export const LOGRO_IDS=LOGROS.map(l=>l.id);
export const logroDe=id=>LOGROS.find(l=>l.id===id);

const obj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const ent=v=>Number.isInteger(v)&&v>=0?v:0;
const nMax=(...l)=>Math.max(0,...l.map(ent));

// Lo que el estado no sabe por sí solo: qué lecciones existen, qué lecciones tiene cada ruta y cuántas decisiones tiene el
// camino del método de cada caso ramificado. Se calcula del contenido cargado (en los tests se pasa a mano).
const totalMetodo=new Map();
export function contextoLogros(){
  const lec=FLAT.filter(l=>l.kind==='lesson');
  const casos=RAMAS.map(c=>{
    if(!totalMetodo.has(c.id)){const m=caminoMetodo(c);totalMetodo.set(c.id,m?m.decisiones.length:0)}
    return {id:c.id,total:totalMetodo.get(c.id)};
  }).filter(c=>c.total>0);
  return {lecciones:lec.map(l=>l.id),rutas:TRACKS.map(r=>lec.filter(l=>trackOf(l.unit)===r.id).map(l=>l.id)),metodo:casos};
}
// Valor actual de cada medida.
export function medidas(s,ctx=contextoLogros()){
  const st=obj(s.stats)?s.stats:{},done=obj(s.done)?s.done:{},ramas=obj(s.ramas)?s.ramas:{};
  return {
    lecciones:ctx.lecciones.filter(id=>done[id]).length,
    racha:nMax(st.rachaMax,s.streak),
    perfectas:ent(st.perfectas),
    dominadas:Object.keys(obj(s.dominadas)?s.dominadas:{}).length,
    guias:Object.keys(obj(s.leidas)?s.leidas:{}).length,
    rutas:ctx.rutas.filter(r=>r.length&&r.every(id=>done[id])).length,
    repasos:ent(st.repasos),
    metodo:ctx.metodo.filter(c=>ramas[c.id]&&ent(ramas[c.id].mejorProceso)>=c.total).length,
    semanas:Object.keys(obj(s.sim)?s.sim:{}).length,
    xp:ent(s.xp),
    misiones:ent(st.misionesDias),
  };
}
// Nivel (0 = ninguno) que da un valor: cuántos umbrales alcanza.
export const nivelPara=(valor,umbrales)=>umbrales.filter(u=>valor>=u).length;
// Niveles de cada logro: el que dan las cifras de hoy o el ya guardado, el mayor.
export function logrosDe(s,ctx=contextoLogros()){
  const m=medidas(s,ctx),g=obj(s.logros)?s.logros:{},r={};
  for(const l of LOGROS)r[l.id]=Math.max(nivelPara(m[l.medida],l.umbrales),g[l.id]&&g[l.id].nivel||0);
  return r;
}
// Guarda en S los niveles que han subido (y la racha máxima) y los devuelve: [{id, nivel}]. No guarda en disco: lo hace quien llama.
export function registrarLogros(s,ctx=contextoLogros(),hoy){
  if(!obj(s.stats))s.stats={ex:{},min:0};
  s.stats.rachaMax=nMax(s.stats.rachaMax,s.streak);
  if(!obj(s.logros))s.logros={};
  const nuevos=[],ahora=logrosDe(s,ctx);
  for(const l of LOGROS){
    const antes=s.logros[l.id]?s.logros[l.id].nivel:0;
    if(ahora[l.id]>antes){s.logros[l.id]={nivel:ahora[l.id],fecha:hoy};nuevos.push({id:l.id,nivel:ahora[l.id]})}
  }
  return nuevos;
}
// Saneado: solo ids del catálogo, niveles dentro de su rango y fechas reales (fechaValida llega de state.js).
export function logrosLimpios(o,fechaValida){
  const r={};if(!obj(o))return r;
  for(const id of Object.keys(o)){
    const l=logroDe(id),v=o[id];  // en el orden en que están guardados (la copia ha de salir igual que el estado)
    if(l&&obj(v)&&Number.isInteger(v.nivel)&&v.nivel>=1&&v.nivel<=l.umbrales.length&&fechaValida(v.fecha))r[id]={nivel:v.nivel,fecha:v.fecha};
  }
  return r;
}
// Fusión de dos dispositivos: el mayor nivel de cada logro (con su fecha; si empatan, la más antigua).
export function fusionarLogros(a,b){
  const r={};
  for(const l of LOGROS){
    const x=obj(a)?a[l.id]:null,y=obj(b)?b[l.id]:null;
    if(!x&&!y)continue;
    const gana=!y||(x&&(x.nivel>y.nivel||(x.nivel===y.nivel&&(x.fecha||'')<=(y.fecha||''))))?x:y;
    r[l.id]={nivel:gana.nivel,fecha:gana.fecha};
  }
  return r;
}
