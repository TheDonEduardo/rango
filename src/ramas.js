// Casos ramificados: motor puro y determinista. Un caso (src/content/ramas/<id>.json) es un grafo de decisiones con
// efectos declarativos; el motor calcula efectivo, acciones, stop, riesgo y resultado sobre una COPIA del estado.
// Los precios del caso (`velas`) están fijados de antemano: lo que cambia entre caminos es el estado derivado de las decisiones.
// Efectos: buy {shares,price} · sell {shares|fraction|all,price} · setStop {price|null} · run {desde,hasta}
// (aplica el stop del estado a esas velas) · trail {desde,hasta,dist} (stop que sube `dist` bajo cada nuevo máximo).
// Casos con `medida:'pct'` (carteras con fondo y liquidez, sin stop): aporte {importe,aFondo} (aportación mensual vigente; 0 = pausada) ·
// avanzar {desde,hasta} (cada vela es un mes: aporta al cierre y valora al cierre) · rebalancear {peso,banda?,vela} (compra o vende fondo al cierre
// de la vela hasta `peso`; con `banda` solo si el peso está fuera de ella) · invertir {todo|importe,vela} · desinvertir {todo|fraction,vela}.
// perder {todo|fraction}: se pierden esas participaciones sin cobrar nada (riesgo de custodia o de contraparte); el resultado lo refleja porque lo aportado no baja.
// El fondo admite fracciones de participación. El resultado se mide frente a lo aportado (capital + aportaciones), no en R.
// Casos con `medida:'opciones'` (acciones con opciones, en $; cada contrato = 100 acciones; liquidación en efectivo, equivalente a la entrega):
// opcion {tipo:'call'|'put',lado:'compra'|'venta',ejercicio,prima,contratos?} · cerrarOpcion {tipo,lado?,prima | vela+tv} (prima = valor intrínseco al cierre de `vela` + `tv`)
// · vencer {vela} (liquida todas las opciones abiertas por su valor intrínseco al cierre de la vela) · valorar {vela} (valora las acciones al cierre de la vela).
// Resultado = efectivo + acciones + opciones − (efectivo inicial + valor inicial de las acciones); % sobre el valor inicial de las acciones.
// Casos con `medida:'hipoteca'` (€; cada vela es un año y su cierre el Euríbor): prestamo {tipo:'fija'|'variable'|'mixta'} (producto de `caso.productos`) ·
// avanzarAnios {desde,hasta} (años del préstamo; el año k usa el Euríbor de la vela velaInicio+k−1; cuota francesa recalculada cada año) ·
// amortizar {importe|todo,modo:'plazo'|'cuota'} (con comisión `comisionAmort`, de los ahorros, solo mientras el tipo es fijo: en la fija y en el tramo fijo de la mixta; en variable no cuesta) · cambiar {tipo,tin?,dif?,comision} (comisión = fracción del capital pendiente).
// Resultado = −(intereses + comisiones pagados): menos coste es mayor neto; % sobre el capital prestado.
const r2=v=>Math.round((v+Number.EPSILON)*100)/100;

export const esPct=caso=>caso.medida==='pct';
export const modo=caso=>caso.medida||'stop';
export const pmt=(P,i,n)=>n<=0?0:i===0?P/n:P*i/(1-Math.pow(1+i,-n));
const intr=(o,S)=>o.tipo==='call'?Math.max(S-o.k,0):Math.max(o.k-S,0);
// Valor de las opciones abiertas al precio S (intrínseco): lo que se cobra (compradas) o se paga (vendidas) si vencieran ya.
export const valorOpciones=(e,S)=>(e.ops||[]).reduce((s,o)=>s+(o.lado==='compra'?1:-1)*intr(o,S==null?e.last:S)*100*o.n,0);
// Tipo de interés (%) del año k del préstamo con el producto `prod`.
export const tasaAnio=(caso,prod,k)=>k<=prod.fijoHasta?prod.tin:Math.max(0,caso.velas[caso.velaInicio+k-1][3]+prod.dif);
function cotizar(caso,e){   // cuota y tipo previstos para el año siguiente
  const k=e.anio+1;
  if(e.prod&&e.n>0&&caso.velas[caso.velaInicio+k-1]){e.tasa=tasaAnio(caso,e.prod,k);e.cuota=pmt(e.cap,e.tasa/1200,e.n)}else if(e.n<=0)e.cuota=0;
}
export function estadoInicial(caso){
  const m=modo(caso);
  if(m==='opciones')return {cash:caso.efectivo,pos:caso.acciones,costo:caso.acciones*caso.entrada,stop:null,last:caso.entrada,riesgo0:null,ops:[]};
  if(m==='hipoteca')return {cash:caso.ahorro,pos:0,costo:0,stop:null,last:0,riesgo0:null,prod:null,cap:caso.capital,n:caso.anios*12,anio:0,cuota:0,tasa:0,intereses:0,comisiones:0};
  const e={cash:caso.capital,pos:0,costo:0,stop:null,last:caso.entrada,riesgo0:null};
  if(!esPct(caso))return e;
  const f=caso.capital-caso.liquidez;
  Object.assign(e,{cash:caso.liquidez,pos:f/caso.entrada,costo:f,aporte:0,aFondo:caso.pesoObjetivo,aportado:caso.capital});
  return caso.preludio?aplicar(caso,e,caso.preludio).estado:e;
}
// Valor del fondo y de toda la cartera (pct) y peso del fondo en ella.
export const valorFondo=e=>e.pos*e.last;
export const valorTotal=e=>e.cash+e.pos*e.last;
export const pesoFondo=e=>{const v=valorTotal(e);return v>0?valorFondo(e)/v:0};
export const precioMedio=e=>e.pos>0?r2(e.costo/e.pos):0;
// Riesgo si salta el stop ahora (sin comisiones). 0 sin posición o sin stop.
export const riesgoAbierto=e=>e.pos>0&&e.stop!=null?Math.max(0,r2(e.costo-e.pos*e.stop)):0;
// Resultado neto = efectivo + valor de lo que queda al último precio − capital inicial. R = neto ÷ riesgo inicial previsto
// (acciones × (entrada − stop) de la primera compra, sin comisiones), la definición habitual de R en la app.
export function resultado(caso,e){
  const m=modo(caso);
  if(m==='opciones'){
    const ini=caso.acciones*caso.entrada,neto=r2(e.cash+e.pos*e.last+valorOpciones(e)-caso.efectivo-ini);
    return {neto,r:0,pct:neto/ini*100,capital:r2(caso.efectivo+ini+neto)};
  }
  if(m==='hipoteca'){
    const coste=r2(e.intereses+e.comisiones);
    return {neto:-coste,r:0,pct:-coste/caso.capital*100,coste,capital:caso.capital};
  }
  if(esPct(caso)){
    const v=valorTotal(e),neto=r2(v-e.aportado);
    return {neto,r:0,pct:e.aportado>0?neto/e.aportado*100:0,capital:r2(v),aportado:r2(e.aportado)};
  }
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
    }else if(f.op==='aporte'){
      e.aporte=f.importe;e.aFondo=f.aFondo==null?caso.pesoObjetivo:f.aFondo;
    }else if(f.op==='avanzar'){
      let n=0,tot=0;
      for(let i=f.desde;i<=f.hasta;i++){
        const p=V[i][3];e.last=p;
        if(e.aporte>0){
          const fo=r2(e.aporte*e.aFondo);
          e.cash=r2(e.cash+e.aporte-fo);e.pos+=fo/p;e.costo+=fo;e.aportado+=e.aporte;n++;tot+=e.aporte;
        }
      }
      ev.push(n>0?{t:'aportes',n,total:tot,fondo:r2(tot*e.aFondo),liq:r2(tot-r2(tot*e.aFondo))}:{t:'pausa',n:f.hasta-f.desde+1});
    }else if(f.op==='perder'){
      const fr=f.todo?1:f.fraction,n=e.pos*fr;   // monedas que se pierden sin cobrar nada (p. ej. una plataforma que quiebra); lo aportado no cambia
      if(n>0){ev.push({t:'pierde',n,importe:r2(n*e.last)});e.pos=fr>=1?0:e.pos-n;e.costo=fr>=1?0:e.costo*(1-fr)}
    }else if(f.op==='opcion'){
      const n=f.contratos||1,imp=r2(f.prima*100*n),com=r2((caso.comisionContrato||0)*n);
      if(!['call','put'].includes(f.tipo)||!['compra','venta'].includes(f.lado)||!(f.ejercicio>0)||!(f.prima>=0)||!Number.isInteger(n)||n<=0)throw new Error('opción no válida');
      e.cash=r2(e.cash+(f.lado==='venta'?imp:-imp)-com);if(e.cash<-1e-9)throw new Error('efectivo insuficiente');
      e.ops=(e.ops||[]).concat({tipo:f.tipo,lado:f.lado,k:f.ejercicio,prima:f.prima,n});
      ev.push({t:'opcion',tipo:f.tipo,lado:f.lado,k:f.ejercicio,prima:f.prima,n,total:imp,com});
    }else if(f.op==='cerrarOpcion'){
      const m=(e.ops||[]).filter(o=>o.tipo===f.tipo&&(!f.lado||o.lado===f.lado));
      if(!m.length)throw new Error('no hay opción que cerrar');
      for(const o of m){
        const p=f.prima!=null?f.prima:r2(intr(o,V[f.vela][3])+f.tv),imp=r2(p*100*o.n),com=r2((caso.comisionContrato||0)*o.n),compra=o.lado==='compra';
        e.cash=r2(e.cash+(compra?imp:-imp)-com);
        ev.push({t:'cierraop',tipo:o.tipo,lado:o.lado,k:o.k,prima:p,n:o.n,com,pl:r2((compra?p-o.prima:o.prima-p)*100*o.n)});
      }
      e.ops=e.ops.filter(o=>!m.includes(o));if(e.cash<-1e-9)throw new Error('efectivo insuficiente');
    }else if(f.op==='vencer'){
      const S=V[f.vela][3];e.last=S;
      for(const o of e.ops||[]){
        const v=r2(intr(o,S)*100*o.n);e.cash=r2(e.cash+(o.lado==='compra'?v:-v));
        ev.push({t:'vence',tipo:o.tipo,lado:o.lado,k:o.k,n:o.n,S,valor:o.lado==='compra'?v:-v});
      }
      e.ops=[];if(e.cash<-1e-9)throw new Error('efectivo insuficiente');
    }else if(f.op==='valorar'){
      e.last=V[f.vela][3];
    }else if(f.op==='prestamo'){
      const P=caso.productos[f.tipo];if(!P)throw new Error('producto desconocido');
      e.prod={tipo:f.tipo,tin:P.tin||0,dif:P.dif||0,fijoHasta:f.tipo==='fija'?Infinity:f.tipo==='mixta'?P.fijoAnios:0};
      e.cap=caso.capital;e.n=caso.anios*12;e.anio=0;cotizar(caso,e);
      ev.push({t:'prestamo',tipo:f.tipo,tasa:e.tasa,cuota:e.cuota});
    }else if(f.op==='avanzarAnios'){
      if(!e.prod||f.desde!==e.anio+1)throw new Error('años no contiguos');
      const int0=e.intereses;
      for(let k=f.desde;k<=f.hasta;k++){
        const tasa=tasaAnio(caso,e.prod,k),i=tasa/1200;e.tasa=tasa;
        if(e.n>0){
          const c=pmt(e.cap,i,e.n);e.cuota=c;
          for(let m=0;m<12&&e.n>0;m++){const it=e.cap*i;e.intereses+=it;e.cap-=c-it;e.n--}
          if(e.n===0||e.cap<0.005){e.cap=0;e.n=0}
        }
        e.cash=r2(e.cash+caso.ahorroAnual);e.anio=k;
      }
      cotizar(caso,e);
      ev.push({t:'anios',desde:f.desde,hasta:f.hasta,intereses:r2(e.intereses-int0),cap:e.cap,cuota:e.cuota,n:e.n});
    }else if(f.op==='amortizar'){
      if(!e.prod||e.n<=0)throw new Error('no hay préstamo que amortizar');
      const pc=e.anio<e.prod.fijoHasta?(caso.comisionAmort||0):0,imp=f.todo?Math.min(e.cap,Math.floor(e.cash/(1+pc)*100)/100):f.importe,com=r2(imp*pc);
      if(!(imp>0)||imp>e.cap+1e-9||imp+com>e.cash+1e-9)throw new Error('amortización no válida');
      if(!['plazo','cuota'].includes(f.modo))throw new Error('modo de amortización');
      const nAntes=e.n,i=e.tasa/1200;
      e.cash=Math.max(0,r2(e.cash-imp-com));e.cap-=imp;e.comisiones+=com;
      if(e.cap<0.005){e.cap=0;e.n=0}
      else if(f.modo==='plazo')e.n=Math.ceil(-Math.log(1-e.cap*i/e.cuota)/Math.log(1+i)-1e-9);
      cotizar(caso,e);if(e.n<=0)e.cuota=0;
      ev.push({t:'amortiza',importe:imp,modo:f.modo,com,cuota:e.cuota,n:e.n,nAntes,ahorro:e.cash});
    }else if(f.op==='cambiar'){
      if(!e.prod||e.n<=0)throw new Error('no hay préstamo que cambiar');
      const com=r2(e.cap*f.comision);if(com>e.cash+1e-9)throw new Error('ahorros insuficientes');
      const P=caso.productos[f.tipo]||{};
      e.prod=f.tipo==='fija'?{tipo:'fija',tin:f.tin,dif:0,fijoHasta:Infinity}:{tipo:f.tipo,tin:f.tin||0,dif:f.dif!=null?f.dif:(P.dif||0),fijoHasta:0};
      e.cash=r2(e.cash-com);e.comisiones+=com;cotizar(caso,e);
      ev.push({t:'cambia',tipo:f.tipo,tasa:e.tasa,cuota:e.cuota,com});
    }else if(f.op==='rebalancear'||f.op==='invertir'||f.op==='desinvertir'){
      const p=V[f.vela][3];e.last=p;
      const total=valorTotal(e),antes=pesoFondo(e);
      let imp;   // + compra de fondo, − venta
      if(f.op==='rebalancear'){
        if(f.banda!=null&&Math.abs(antes-f.peso)<=f.banda+1e-9){ev.push({t:'enbanda',peso:antes,objetivo:f.peso,banda:f.banda});continue}
        imp=r2(f.peso*total-valorFondo(e));
      }else if(f.op==='invertir')imp=f.todo?e.cash:f.importe;
      else imp=-(f.todo?r2(valorFondo(e)):r2(valorFondo(e)*f.fraction));
      if(imp>0){
        if(imp>e.cash+1e-9)throw new Error('liquidez insuficiente');
        imp=Math.min(imp,e.cash);e.cash=r2(e.cash-imp);e.pos+=imp/p;e.costo+=imp;
      }else if(imp<0){
        const v=-imp;if(v>valorFondo(e)+0.005)throw new Error('vender más fondo del que se tiene');
        const frac=Math.min(1,v/valorFondo(e));e.costo=e.costo*(1-frac);e.pos=frac>=1?0:e.pos*(1-frac);e.cash=r2(e.cash+v);
      }
      if(imp!==0&&caso.comision)e.cash=r2(e.cash-caso.comision);
      ev.push(imp===0?{t:'enbanda',peso:antes,objetivo:f.peso==null?antes:f.peso,banda:null}:{t:f.op==='rebalancear'?'rebal':imp>0?'invierte':'desinvierte',importe:Math.abs(imp),p,antes,despues:pesoFondo(e),com:caso.comision||0});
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
