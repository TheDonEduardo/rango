// Diario de operaciones: cálculo puro y saneado de las operaciones que anota el usuario (reales o simuladas).
// Sin DOM, sin textos y sin precios de mercado: Rango solo calcula con las cifras que se escriben a mano.
// Una operación: {id, fecha (AAAA-MM-DD), activo, lado: 'largo'|'corto', entrada, stop, salida|null (abierta), acciones,
// comision (total en €), plan: {siguio: bool|null, motivo?}, nota, mod (ms de la última edición, para fusionar)}.

export const LADOS=['largo','corto'];
export const MOTIVOS=['antes_stop','movio_stop','sin_plan','fomo','otro'];
export const DIARIO_MAX=500, ACTIVO_MAX=30, NOTA_MAX=200;
// Cifras mínimas para mostrar lecturas, y debajo de qué porcentaje el plan seguido se considera bajo.
export const DIARIO_MIN_LECTURA=3, PLAN_BAJO=70;
const LIM=1e9;
const num=v=>typeof v==='number'&&Number.isFinite(v);
const pos=v=>num(v)&&v>0&&v<=LIM;
const c2=v=>Math.round(v*100)/100;

export function fechaOk(v){
  const m=typeof v==='string'&&/^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if(!m)return false;
  const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
  return d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[3];
}
// Texto de una línea: sin caracteres de control, recortado y limitado.
export const diarioTexto=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max).trim():'';

// Claves de los errores de una operación (vacío = válida). `salida` null o ausente = abierta; `comision` null = 0.
export function operacionErrores(x){
  const e=[];
  if(!x||typeof x!=='object')return ['fecha'];
  if(!fechaOk(x.fecha))e.push('fecha');
  if(!diarioTexto(x.activo,ACTIVO_MAX))e.push('activo');
  if(!LADOS.includes(x.lado))e.push('lado');
  if(!pos(x.entrada))e.push('entrada');
  if(!pos(x.stop))e.push('stop');
  if(!pos(x.acciones))e.push('acciones');
  if(x.salida!=null&&!pos(x.salida))e.push('salida');
  if(x.comision!=null&&!(num(x.comision)&&x.comision>=0&&x.comision<=LIM))e.push('comision');
  if(pos(x.entrada)&&pos(x.stop)&&LADOS.includes(x.lado)){
    if(x.entrada===x.stop)e.push('riesgo');
    else if((x.lado==='largo'&&x.stop>x.entrada)||(x.lado==='corto'&&x.stop<x.entrada))e.push('ladoStop');
  }
  return e;
}
// Riesgo inicial en € = acciones × |entrada − stop|.
export const riesgoInicial=x=>x.acciones*Math.abs(x.entrada-x.stop);
// Resultado en € (con el signo del lado y restando las comisiones); null si sigue abierta.
export const resultado=x=>x.salida==null?null:c2((x.salida-x.entrada)*x.acciones*(x.lado==='corto'?-1:1)-(x.comision||0));
// Resultado en R = resultado ÷ riesgo inicial; null si sigue abierta o si el riesgo es 0.
export function resultadoR(x){
  const r=resultado(x),k=riesgoInicial(x);
  return r==null||!(k>0)?null:r/k;
}

// Operación saneada o null si no es válida (se usa al cargar, al leer una copia y con el estado remoto).
export function operacionLimpia(x){
  if(!x||typeof x!=='object'||Array.isArray(x)||operacionErrores(x).length)return null;
  if(typeof x.id!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(x.id))return null;
  const abierta=x.salida==null,p=x.plan&&typeof x.plan==='object'?x.plan:{};
  const siguio=abierta||typeof p.siguio!=='boolean'?null:p.siguio;
  const plan={siguio};
  if(siguio===false&&MOTIVOS.includes(p.motivo))plan.motivo=p.motivo;
  return {id:x.id,fecha:x.fecha,activo:diarioTexto(x.activo,ACTIVO_MAX),lado:x.lado,entrada:x.entrada,stop:x.stop,salida:abierta?null:x.salida,acciones:x.acciones,comision:x.comision==null?0:x.comision,plan,nota:diarioTexto(x.nota,NOTA_MAX),mod:Number.isInteger(x.mod)&&x.mod>=0?x.mod:0};
}
// Más reciente primero (fecha, luego última edición).
const reciente=(a,b)=>a.fecha<b.fecha?1:a.fecha>b.fecha?-1:b.mod-a.mod;
// Lista saneada: sin duplicados (gana la primera), como mucho DIARIO_MAX (se quedan las más recientes).
export function diarioLimpio(l){
  if(!Array.isArray(l))return [];
  const vistos=new Set(),r=[];
  for(const x of l){const o=operacionLimpia(x);if(o&&!vistos.has(o.id)){vistos.add(o.id);r.push(o)}}
  return r.length>DIARIO_MAX?r.sort(reciente).slice(0,DIARIO_MAX):r;
}
// Fusión de dos dispositivos: unión por id y, si una operación está en ambos, la editada más recientemente.
export function fusionarDiario(a,b){
  const m=new Map();
  for(const x of [...diarioLimpio(a),...diarioLimpio(b)]){const w=m.get(x.id);if(!w||x.mod>w.mod)m.set(x.id,x)}
  return diarioLimpio([...m.values()].sort(reciente));
}

const media=l=>l.length?l.reduce((s,v)=>s+v,0)/l.length:null;
// Cifras de las operaciones cerradas. Ganada = R > 0, perdida = R < 0 (a 0 R no cuenta en ninguna). Las rachas
// siguen el orden de fecha. Lo que no se puede calcular con los datos que hay es null.
export function diarioStats(trades){
  const cerradas=(Array.isArray(trades)?trades:[]).filter(x=>x&&x.salida!=null&&resultadoR(x)!==null)
    .sort((a,b)=>a.fecha<b.fecha?-1:a.fecha>b.fecha?1:a.mod-b.mod);
  const Rs=cerradas.map(resultadoR),n=Rs.length;
  const gan=Rs.filter(v=>v>0),per=Rs.filter(v=>v<0);
  let racha=0,act=0;for(const v of Rs){act=v<0?act+1:0;if(act>racha)racha=act}
  const con=cerradas.filter(x=>x.plan&&x.plan.siguio===true),sin=cerradas.filter(x=>x.plan&&x.plan.siguio===false);
  const rDe=l=>media(l.map(resultadoR));
  const cuenta={};for(const x of sin)if(x.plan.motivo)cuenta[x.plan.motivo]=(cuenta[x.plan.motivo]||0)+1;
  let motivoTop=null;for(const k of MOTIVOS)if(cuenta[k]&&(!motivoTop||cuenta[k]>cuenta[motivoTop]))motivoTop=k;
  const planN=con.length+sin.length;
  return {n,ganadas:gan.length,perdidas:per.length,
    acierto:n?gan.length/n*100:null,rMedio:media(Rs),esperanza:media(Rs),gananciaMedia:media(gan),perdidaMedia:media(per),
    rachaPerdidas:racha,mejorR:n?Math.max(...Rs):null,peorR:n?Math.min(...Rs):null,rTotal:Rs.reduce((s,v)=>s+v,0),
    planN,planPct:planN?con.length/planN*100:null,nConPlan:con.length,nSinPlan:sin.length,rConPlan:rDe(con),rSinPlan:rDe(sin),motivoTop,
    serie:Rs};
}
