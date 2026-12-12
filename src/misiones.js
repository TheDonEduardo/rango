// Misiones diarias: tres al día, elegidas con la fecha entre las que son posibles para el usuario. Módulo puro (sin DOM ni estado propio):
// todas las funciones reciben el estado `s`. S.misiones = {fecha, ids, prog, cobradas}:
//  - ids: las tres misiones del día (se fijan al empezar el día para que no cambien aunque cambie lo que es posible);
//  - prog: contadores del día (lecciones, racha, repaso, perfecta, rapida), `xp0`, el XP del día al empezar (el XP de la misión es lo
//    ganado desde entonces, sin contar el bono de las propias misiones) y `guias0`, las guías ya leídas hoy al empezar (no cuentan);
//  - cobradas: ids ya cobradas (+10 XP cada una, y +20 XP al cobrar las tres: una sola vez).
// La guía leída y el reto se calculan de lo que ya guarda la app (S.leidas, S.reto).
export const BONO=10, BONO_TRES=20, MISIONES_N=3;
// tipo: de dónde sale el progreso; n: lo que pide; grupo: no se eligen dos del mismo grupo (1 y 2 lecciones, 30 y 60 XP).
export const MISIONES=[
  {id:'lec1',tipo:'lecciones',n:1,grupo:'lec'},
  {id:'lec2',tipo:'lecciones',n:2,grupo:'lec'},
  {id:'racha5',tipo:'racha',n:5,grupo:'racha'},
  {id:'guia',tipo:'guia',n:1,grupo:'guia'},
  {id:'repaso',tipo:'repaso',n:1,grupo:'repaso'},
  {id:'xp30',tipo:'xp',n:30,grupo:'xp'},
  {id:'xp60',tipo:'xp',n:60,grupo:'xp'},
  {id:'reto',tipo:'reto',n:1,grupo:'reto'},
  {id:'perfecta',tipo:'perfecta',n:1,grupo:'perfecta'},
  {id:'rapida',tipo:'rapida',n:1,grupo:'rapida'},
];
export const misionDe=id=>MISIONES.find(m=>m.id===id);
const CONTADORES=['lecciones','racha','repaso','perfecta','rapida','xp0','guias0'];
const obj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const progVacio=()=>Object.fromEntries(CONTADORES.map(k=>[k,0]));  // siempre en el mismo orden (la copia sale igual que el estado)
export const misionesVacias=()=>({fecha:null,ids:[],prog:progVacio(),cobradas:[]});

// Solo las que se pueden cumplir hoy: sin guía por leer no hay «leer una guía», sin repaso pendiente no hay «repaso»…
// ctx = {guia, repaso, reto, rapida} (booleanos que calcula quien llama).
export const posible=(m,ctx)=>m.tipo==='guia'?!!ctx.guia:m.tipo==='repaso'?!!ctx.repaso:m.tipo==='reto'?!!ctx.reto:m.tipo==='rapida'?!!ctx.rapida:true;
const hash=str=>{let h=2166136261;for(const c of str){h^=c.charCodeAt(0);h=Math.imul(h,16777619)>>>0}return h};
// Determinista con la fecha: se ordenan las posibles por un hash de «fecha:id» y se toman las tres primeras de grupos distintos.
export function elegir(hoy,ctx){
  const orden=MISIONES.filter(m=>posible(m,ctx)).map(m=>[hash(hoy+':'+m.id),m]).sort((a,b)=>a[0]-b[0]||(a[1].id<b[1].id?-1:1)).map(x=>x[1]);
  const grupos=new Set(),ids=[];
  for(const m of orden){if(ids.length>=MISIONES_N)break;if(grupos.has(m.grupo))continue;grupos.add(m.grupo);ids.push(m.id)}
  return ids;
}
const guiasHoy=(s,hoy)=>Object.values(s.leidas||{}).filter(f=>f===hoy).length;
const xpDelDia=(s,hoy)=>s.day===hoy&&Number.isInteger(s.dayXp)?s.dayXp:0;
// Deja listas las misiones de hoy (las elige si aún no hay o son de otro día). Devuelve true si las acaba de crear.
export function asegurar(s,hoy,ctx){
  const M=s.misiones;
  if(obj(M)&&M.fecha===hoy&&Array.isArray(M.ids)&&M.ids.length)return false;
  s.misiones={fecha:hoy,ids:elegir(hoy,ctx),prog:Object.assign(progVacio(),{xp0:xpDelDia(s,hoy),guias0:guiasHoy(s,hoy)}),cobradas:[]};
  return true;
}
// XP que ya han dado las propias misiones hoy (no cuenta para la misión de XP).
export function bonoHoy(s,hoy){
  const M=s.misiones;if(!obj(M)||M.fecha!==hoy)return 0;
  const n=M.cobradas.length;return BONO*n+(n>=MISIONES_N?BONO_TRES:0);
}
export function progreso(m,s,hoy){
  const M=s.misiones;if(!obj(M)||M.fecha!==hoy)return 0;
  switch(m.tipo){
    case 'guia':return Math.max(0,guiasHoy(s,hoy)-(M.prog.guias0||0));
    case 'reto':return s.reto&&s.reto.fecha===hoy?1:0;
    case 'xp':return Math.max(0,xpDelDia(s,hoy)-bonoHoy(s,hoy)-(M.prog.xp0||0));
    default:return M.prog[m.tipo]||0;
  }
}
// Estado de cada misión de hoy para dibujarlas: {id, n, v (tope en n), hecha, cobrada}.
export function estado(s,hoy){
  const M=s.misiones;if(!obj(M)||M.fecha!==hoy)return [];
  return M.ids.map(id=>{const m=misionDe(id),p=progreso(m,s,hoy);return {id,n:m.n,v:Math.min(p,m.n),hecha:p>=m.n,cobrada:M.cobradas.includes(id)}});
}
// Anota un contador del día: «suma» o «max» (racha). Solo si las misiones de hoy están creadas.
export function anotar(s,hoy,clave,valor=1,modo='suma'){
  const M=s.misiones;if(!obj(M)||M.fecha!==hoy||!CONTADORES.includes(clave))return;
  const v=modo==='max'?Math.max(M.prog[clave]||0,valor):(M.prog[clave]||0)+valor;
  M.prog[clave]=Math.min(9999,v);
}
// Cobra las misiones cumplidas y aún sin cobrar. No suma XP (lo hace quien llama con `xp`) pero sí cuenta el día con las tres
// en stats.misionesDias (logro «Misiones»). Devuelve {nuevas, xp, todas} (todas: acaba de cumplir las tres).
export function cobrar(s,hoy){
  const M=s.misiones;if(!obj(M)||M.fecha!==hoy)return {nuevas:[],xp:0,todas:false};
  const nuevas=M.ids.filter(id=>!M.cobradas.includes(id)&&progreso(misionDe(id),s,hoy)>=misionDe(id).n);
  if(!nuevas.length)return {nuevas,xp:0,todas:false};
  M.cobradas.push(...nuevas);
  const todas=M.ids.length>=MISIONES_N&&M.cobradas.length>=M.ids.length;
  if(todas){if(!obj(s.stats))s.stats={ex:{},min:0};s.stats.misionesDias=(Number.isInteger(s.stats.misionesDias)?s.stats.misionesDias:0)+1}
  return {nuevas,xp:BONO*nuevas.length+(todas?BONO_TRES:0),todas};
}
// Saneado (estado guardado, copia y estado remoto): solo ids del catálogo, contadores enteros y fecha real.
export function misionesLimpias(o,fechaValida){
  const r=misionesVacias();if(!obj(o)||!fechaValida(o.fecha))return r;
  const ids=Array.isArray(o.ids)?o.ids.filter((x,i,a)=>typeof x==='string'&&misionDe(x)&&a.indexOf(x)===i).slice(0,MISIONES_N):[];
  r.fecha=o.fecha;r.ids=ids;
  if(obj(o.prog))for(const k of CONTADORES)if(Number.isInteger(o.prog[k])&&o.prog[k]>=0&&o.prog[k]<=9999)r.prog[k]=o.prog[k];
  r.cobradas=Array.isArray(o.cobradas)?o.cobradas.filter((x,i,a)=>ids.includes(x)&&a.indexOf(x)===i):[];
  return r;
}
// Fusión de dos dispositivos: gana el día más reciente; el mismo día, el mayor de cada contador y la unión de las cobradas
// (con las mismas ids; si difieren, las de texto menor, para que no dependa del orden).
export function fusionarMisiones(a,b){
  const fa=obj(a)&&a.fecha||'',fb=obj(b)&&b.fecha||'';
  if(!fa&&!fb)return misionesVacias();
  if(fa!==fb){const g=fa>fb?a:b;return JSON.parse(JSON.stringify(g))}
  const ia=(a.ids||[]).join(),ib=(b.ids||[]).join(),g=!ia||(ib&&ib<ia)?b:a,r={fecha:fa,ids:(g.ids||[]).slice(),prog:progVacio(),cobradas:[]};
  for(const k of CONTADORES)r.prog[k]=Math.max((a.prog||{})[k]||0,(b.prog||{})[k]||0);
  r.cobradas=[...new Set([...(a.cobradas||[]),...(b.cobradas||[])])].filter(x=>r.ids.includes(x));
  return r;
}
