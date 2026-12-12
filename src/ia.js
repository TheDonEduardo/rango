// «Pregúntaselo a una IA»: construye el texto que se copia al portapapeles (nunca se envía a ningún sitio). Puro: sin DOM ni red.
// Los enunciados y las explicaciones del contenido son texto plano (el HTML lo añade tx() al dibujar), así que no hay marcado que quitar;
// el glosario solo marca términos al pintar. Solo se normalizan los espacios.
import {t} from './textos.js';

const lim=s=>String(s==null?'':s).replace(/[  ]/g,' ').replace(/\s+/g,' ').trim();
const GRAFICOS=['tap','level','plan','zone'];

function tablaTxt(tb){
  if(!tb||!tb.cols||!tb.rows)return '';
  const f=r=>r.map(lim).join(' | ');
  return [f(tb.cols),...tb.rows.map(f),tb.note?lim(tb.note):''].filter(Boolean).join('\n');
}
// Orden en que se copian los elementos (índices). `perm` es el que ve el usuario en pantalla (run.perm.get(ex)). Opciones de elegir: ese orden
// tal cual (o el del contenido si no hay). Pasos y parejas: nunca puede coincidir en ninguna posición con el orden correcto, así que, si
// `perm` falta o tiene algún elemento en su sitio, se usa un desplazamiento de uno (determinista y sin puntos fijos).
const esPerm=(p,n)=>Array.isArray(p)&&p.length===n&&new Set(p).size===n&&p.every(v=>Number.isInteger(v)&&v>=0&&v<n);
export function ordenCopiado(ex,perm){
  const n=ex.t==='choice'?ex.opts.length:ex.t==='match'?ex.pairs.length:ex.t==='order'?ex.items.length:0;
  if(ex.t==='choice')return esPerm(perm,n)?perm:Array.from({length:n},(_,i)=>i);
  return esPerm(perm,n)&&perm.every((v,i)=>v!==i)?perm:Array.from({length:n},(_,i)=>(i+1)%n);
}
const lista=a=>a.map(x=>'- '+lim(x)).join('\n');

// Enunciado de un ejercicio con lo que hay que saber para contestarlo, según su tipo. Nunca incluye la respuesta.
function enunciado(ex,perm){
  const p=[];
  if(ex.caso)p.push(t.iaCaso(lim(ex.caso)));
  p.push(lim(ex.q));
  const tb=tablaTxt(ex.table);if(tb)p.push(tb);
  if(ex.t==='choice')p.push(t.iaOpciones+': '+ordenCopiado(ex,perm).map((i,k)=>`${k+1}) ${lim(ex.opts[i])}`).join(' '));
  else if(ex.t==='num')p.push(t.iaNum(lim(ex.unit)));
  else if(ex.t==='order')p.push(t.iaOrdenar+'\n'+lista(ordenCopiado(ex,perm).map(i=>ex.items[i])));
  else if(ex.t==='match')p.push(t.iaEmparejar+`\n${t.iaTerminos}: ${ex.pairs.map(x=>lim(x[0])).join('; ')}\n${t.iaDescripciones}:\n${lista(ordenCopiado(ex,perm).map(i=>ex.pairs[i][1]))}`);
  else if(ex.t==='slide')p.push(t.iaSlide(lim(ex.label),ex.min,ex.max,lim(ex.unit)));
  if(GRAFICOS.includes(ex.t)){
    p.push(t.iaGrafico);
    if(ex.t==='plan'||ex.t==='zone')p.push(t.iaColocar(ex.place.map(x=>lim(x.label)).join(', ')));
  }
  return p.join('\n');
}

// modo 'antes' | 'despues' | 'tarjeta'. orden: orden en pantalla (run.perm.get(ex)). ex: ejercicio; respuesta: su respuesta correcta en texto (TIPOS[ex.t].answer(ex)); tarjeta: de la guía.
export function textoIA(modo,{ex,respuesta,tarjeta,orden}={}){
  if(modo==='tarjeta'){
    const p=[t.iaPresenta,`${t.iaTitulo}: ${lim(tarjeta.titulo)}`,`${t.iaTexto}: ${lim(tarjeta.texto)}`];
    if(tarjeta.ejemplo)p.push(`${t.iaEjemplo}: ${lim(tarjeta.ejemplo)}`);
    return p.join('\n')+'\n'+t.iaGuiaCierre;
  }
  if(modo==='antes')return [t.iaPresenta+' '+t.iaAntesIntro,enunciado(ex,orden),t.iaAntesCierre].join('\n');
  const corr=ex.t==='choice'?`${ordenCopiado(ex,orden).indexOf(ex.a)+1}) ${lim(ex.opts[ex.a])}`:lim(respuesta);
  return [t.iaPresenta,enunciado(ex,orden),`${t.iaRespuestaCorrecta}: ${corr}`,`${t.iaExplicacionApp}: ${lim(ex.why)}`,t.iaDespuesCierre].join('\n');
}
