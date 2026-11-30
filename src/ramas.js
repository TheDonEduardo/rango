// Casos ramificados: motor puro y determinista. Un caso (src/content/ramas/<id>.json) es un grafo de decisiones con
// efectos declarativos; el motor calcula efectivo, acciones, stop, riesgo y resultado sobre una COPIA del estado.
// Los precios del caso (`velas`) están fijados de antemano: lo que cambia entre caminos es el estado derivado de las decisiones.
// Efectos: buy {shares,price} · sell {shares|fraction|all,price} · setStop {price|null} · run {desde,hasta}
// (aplica el stop del estado a esas velas) · trail {desde,hasta,dist} (stop que sube `dist` bajo cada nuevo máximo).
const r2=v=>Math.round((v+Number.EPSILON)*100)/100;

export function estadoInicial(caso){
  return {cash:caso.capital,pos:0,costo:0,stop:null,last:caso.entrada,riesgo0:null};
}
export const precioMedio=e=>e.pos>0?r2(e.costo/e.pos):0;
// Riesgo si salta el stop ahora (sin comisiones). 0 sin posición o sin stop.
export const riesgoAbierto=e=>e.pos>0&&e.stop!=null?Math.max(0,r2(e.costo-e.pos*e.stop)):0;
// Resultado neto = efectivo + valor de lo que queda al último precio − capital inicial. R = neto ÷ riesgo inicial previsto
// (acciones × (entrada − stop) de la primera compra, sin comisiones), la definición habitual de R en la app.
export function resultado(caso,e){
  const neto=r2(e.cash+e.pos*e.last-caso.capital);
  return {neto,r:e.riesgo0>0?neto/e.riesgo0:0,capital:r2(caso.capital+neto)};
}
function vender(caso,e,n,p,ev,extra){
  if(!Number.isInteger(n)||n<=0)throw new Error('venta de 0 acciones');
  if(n>e.pos)throw new Error('vender más de lo que se tiene');
  e.costo=r2(e.costo*(e.pos-n)/e.pos);e.pos-=n;e.cash=r2(e.cash+n*p-caso.comision);
  ev.push(Object.assign({t:'sell',n,p,com:caso.comision},extra));
}
// Aplica los efectos a una copia del estado: devuelve {estado, eventos}. Nunca modifica el original.
export function aplicar(caso,estado,efectos){
  const e=Object.assign({},estado),ev=[],V=caso.velas;
  for(const f of efectos||[]){
    if(f.op==='buy'){
      const c=r2(f.shares*f.price+caso.comision);
      if(!Number.isInteger(f.shares)||f.shares<=0||!Number.isFinite(f.price)||f.price<=0)throw new Error('compra no válida');
      if(c>e.cash)throw new Error('efectivo insuficiente');
      e.cash=r2(e.cash-c);e.pos+=f.shares;e.costo=r2(e.costo+f.shares*f.price);e.last=f.price;
      ev.push({t:'buy',n:f.shares,p:f.price,com:caso.comision});
    }else if(f.op==='sell'){
      const n=f.all?e.pos:f.fraction?Math.floor(e.pos*f.fraction):f.shares;
      vender(caso,e,n,f.price,ev);e.last=f.price;
    }else if(f.op==='setStop'){
      e.stop=f.price;
      if(f.price==null)ev.push({t:'sinstop'});
      else{
        if(e.riesgo0==null&&e.pos>0)e.riesgo0=riesgoAbierto(e);
        ev.push({t:'stop',p:f.price,riesgo:riesgoAbierto(e)});
      }
    }else if(f.op==='run'){
      for(let i=f.desde;i<=f.hasta;i++){
        const [o,,l,c]=V[i];e.last=c;
        if(e.pos>0&&e.stop!=null&&l<=e.stop){const p=o<e.stop?o:e.stop;vender(caso,e,e.pos,p,ev,{stop:true,i});e.last=p;break}
      }
    }else if(f.op==='trail'){
      let hh=V[f.desde][1];
      e.stop=Math.max(e.stop==null?-Infinity:e.stop,r2(hh-f.dist));
      for(let i=f.desde+1;i<=f.hasta;i++){
        const [o,h,l,c]=V[i];e.last=c;
        if(e.pos>0&&l<=e.stop){const p=o<e.stop?o:e.stop;vender(caso,e,e.pos,p,ev,{stop:true,i});e.last=p;break}
        hh=Math.max(hh,h);e.stop=Math.max(e.stop,r2(hh-f.dist));
      }
    }else throw new Error('efecto desconocido: '+f.op);
  }
  return {estado:e,eventos:ev};
}
// Elige una opción de un nodo: estado nuevo, eventos y destino.
export function elegir(caso,estado,nodoId,opId){
  const op=caso.nodos[nodoId].opciones.find(o=>o.id===opId);
  const r=aplicar(caso,estado,op.efectos);
  return {estado:r.estado,eventos:r.eventos,next:op.next,opcion:op};
}
// Todos los caminos posibles: [{decisiones:[{nodo,opcion,calidad}], estado, eventos, fin, buenas}]. El grafo es acíclico.
export function caminos(caso){
  const out=[];
  (function rec(nodoId,estado,dec,ev){
    const n=caso.nodos[nodoId];
    if(n.tipo==='fin'){out.push({decisiones:dec,estado,eventos:ev,fin:nodoId,buenas:dec.filter(d=>d.calidad==='buena').length});return}
    for(const o of n.opciones){
      const r=elegir(caso,estado,nodoId,o.id);
      rec(r.next,r.estado,dec.concat({nodo:nodoId,opcion:o.id,calidad:o.calidad}),ev.concat(r.eventos));
    }
  })(caso.inicio,estadoInicial(caso),[],[]);
  return out;
}
// Camino del método: el único cuyas decisiones son todas «buenas» (null si no hay exactamente uno).
export function caminoMetodo(caso){
  const m=caminos(caso).filter(c=>c.buenas===c.decisiones.length);
  return m.length===1?m[0]:null;
}
// Número de sesión (desde 1) de una vela del caso.
export const sesionN=i=>i+1;
