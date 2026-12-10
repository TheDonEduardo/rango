// Casos ramificados: una partida de decisiones encadenadas sobre un valor ficticio. El estado de la partida vive en `ses.rama`
// (no se guarda); en S.ramas solo queda el resumen. Se valora el método (cada opción trae su calidad) y el resultado (€ y R) por separado.
import {fmt,esc,tx,today} from '../util.js';
import {icoX,icoOk,icoHerr} from '../icons.js';
import {candlesSVG,glyph} from '../charts.js';
import {RAMAS,libre} from '../content.js';
import {S,save,sumarRacha,sumarXp,advancedOpen} from '../state.js';
import {ses,toast} from '../ui.js';
import {registrarLogrosSinAviso,hitosLogrosListaHTML} from './logros.js';
import {t} from '../textos.js';
import {estadoInicial,elegir,resultado,precioMedio,riesgoAbierto,caminos,caminoMetodo,sesionN,esPct,modo,valorFondo,valorTotal,pesoFondo,valorOpciones} from '../ramas.js';

export const RAMA_XP=30;
let MON='€';   // moneda del caso en pantalla (ramaHTML la fija al dibujar)
const eur=v=>fmt(v,2)+' '+MON;
const sg=(v,d)=>Math.round(Math.abs(v)*10**d)===0?'':v>0?'+':'−';
const eurs=v=>sg(v,2)+fmt(Math.abs(v),2)+' '+MON, rs=v=>sg(v,1)+fmt(Math.abs(v),1)+' R', pcs=v=>sg(v,1)+fmt(Math.abs(v),1)+' %';
// Cifras de resultado con signo: verde si gana, rojo si pierde y neutra en 0 (clases compartidas .up/.dn, con --up-ink/--down-ink).
const cv=(v,txt)=>{const c=Math.round(v*100)>0?'up':Math.round(v*100)<0?'dn':'';return c?`<span class="${c}">${txt}</span>`:txt};
const medida=(c,res)=>c.medida?pcs(res.pct):rs(res.r);   // segunda cifra del resultado: % sobre lo aportado (sin stop) o R
const memo=new WeakMap();
// Camino del método y todos los caminos de un caso (se calculan una vez).
function analisis(c){
  if(!memo.has(c)){const todos=caminos(c);memo.set(c,{todos,metodo:caminoMetodo(c)})}
  return memo.get(c);
}
export const ramasDisponibles=()=>RAMAS;
// Casos de una ruta: «Hoy» ofrece el de la ruta actual; Herramientas lista los de las rutas abiertas (ramasVisiblesHerr).
export const ramasDeRuta=ruta=>RAMAS.filter(c=>c.track===ruta);
const total=c=>{const m=analisis(c).metodo;return m?m.decisiones.length:Object.values(c.nodos).filter(n=>n.tipo==='decision').length};
const ndec=total;   // decisiones del camino del método (el grafo puede tener nodos distintos según lo elegido antes)
const MK=c=>t.ramaModo[modo(c)]||null;   // textos propios de los modos con opciones o hipoteca

// Fila de «Hoy» (secundaria) y de Herramientas.
export function ramaFilaHoy(){
  if(!rutaAbierta(S.track))return '';   // Básico y Finanzas están siempre abiertas
  const L=ramasDeRuta(S.track);if(!L.length)return '';
  const c=L.find(x=>!S.ramas[x.id])||L[0],r=S.ramas[c.id];
  const sub=r?t.ramaHecho(r.intentos,r.mejorProceso,total(c)):`${t.ramaExplica(esc(c.empresa),ndec(c))} ${t.ramaPrimera(RAMA_XP)}.`;
  return `<div class="hoy-row rama-fila"><div><b>${t.ramaTitulo}</b><span>${sub}</span></div><button class="btn line" data-act="rama" data-id="${esc(c.id)}" aria-label="${t.ramaTitulo}: ${esc(c.empresa)}">${r?t.ramaRepetir:t.ramaJugar}</button></div>`;
}
// Una ruta está abierta si es libre (Básico, Finanzas) o hay rutas avanzadas abiertas: lo usan «Hoy» y Herramientas.
export const rutaAbierta=ruta=>libre(ruta)||advancedOpen();
export const ramasVisiblesHerr=()=>ramasDisponibles().filter(c=>rutaAbierta(c.track));
export const ramasOcultasHerr=()=>ramasDisponibles().length-ramasVisiblesHerr().length;
export const ramaFilaHerr=()=>ramasVisiblesHerr().map(c=>{
  const r=S.ramas[c.id];
  return `<div class="hoy-row"><div><b class="ft">${icoHerr.rama}${esc(c.titulo)}</b><span>${r?t.ramaHecho(r.intentos,r.mejorProceso,total(c)):t.ramaExplicaHerr(ndec(c))}</span></div><button class="btn line" data-act="rama" data-id="${esc(c.id)}" aria-label="${t.abrir}: ${t.ramaTitulo}, ${esc(c.titulo)}">${t.abrir}</button></div>`;
}).join('');

// --- Control de la partida (app.js llama a estas funciones y vuelve a dibujar) ---
export function ramaIniciar(id){
  const c=RAMAS.find(x=>x.id===id);if(!c)return false;
  ses.rama={caso:c,nodo:c.inicio,estado:estadoInicial(c),camino:[],fase:'decidir',sel:null,ult:null,fin:null,t0:Date.now()};
  return true;
}
export function ramaElegir(i){const R=ses.rama;if(R&&R.fase==='decidir'&&R.caso.nodos[R.nodo].opciones[i])R.sel=i}
export function ramaConfirmar(){
  const R=ses.rama;if(!R||R.fase!=='decidir'||R.sel==null)return false;
  const nodo=R.caso.nodos[R.nodo],op=nodo.opciones[R.sel],antes=R.estado,r=elegir(R.caso,antes,R.nodo,op.id);
  R.camino.push({nodo:R.nodo,opcion:op.id,calidad:op.calidad});
  R.ult={op,antes,estado:r.estado,eventos:r.eventos,nodo:R.nodo};R.estado=r.estado;R.fase='consecuencia';R.sel=null;
  return true;
}
export function ramaSiguiente(){
  const R=ses.rama;if(!R||R.fase!=='consecuencia')return false;
  const next=R.ult.op.next;R.nodo=next;R.sel=null;
  if(R.caso.nodos[next].tipo==='fin'){ramaFinalizar();R.fase='fin'}else R.fase='decidir';
  return true;
}
// Fin del caso: resumen guardado y, solo la primera vez, 30 XP (cuentan para la meta diaria y la racha). Sin repaso espaciado.
function ramaFinalizar(){
  const R=ses.rama,c=R.caso,res=resultado(c,R.estado),buenas=R.camino.filter(d=>d.calidad==='buena').length,A=analisis(c);
  const prev=S.ramas[c.id],primera=!prev,hoy=today();
  let xp=0;
  if(primera){
    xp=RAMA_XP;
    const racha=sumarRacha();
    if(racha.usado)toast(t.protectorUsado);else if(racha.ganado)toast(t.protectorGanado);
    sumarXp(xp,hoy);
  }
  const eurN=Math.round(res.neto*100)/100,pct=!!c.medida,mk=pct?'mejorPct':'mejorR',rN=Math.round((pct?res.pct:res.r)*100)/100;
  // Con stop se guarda la mejor R; sin stop (medida «pct») el mejor % sobre lo aportado, nunca R.
  S.ramas[c.id]={intentos:(prev?prev.intentos:0)+1,mejorProceso:Math.max(prev?prev.mejorProceso:0,buenas),mejorEur:prev?Math.max(prev.mejorEur,eurN):eurN,[mk]:prev&&prev[mk]!=null?Math.max(prev[mk],rN):rN,fecha:hoy};
  S.stats.min=(S.stats.min||0)+Math.min(30,(Date.now()-R.t0)/60000);
  save();const logros=registrarLogrosSinAviso();
  R.fin={logros,res,buenas,xp,primera,metodo:A.metodo?resultado(c,A.metodo.estado):null,maxEur:Math.max(...A.todos.map(x=>resultado(c,x.estado).neto)),maxR:Math.max(...A.todos.map(x=>c.medida?resultado(c,x.estado).pct:resultado(c,x.estado).r))};
}

// --- Vista ---
const lineasEstado=(c,e,ini)=>{
  const L=[];
  if(e.pos>0||ini===false)L.push({y:c.entrada,label:''});
  if(e.pos>0&&e.stop!=null)L.push({y:e.stop,label:t.ramaLineaStop(eur(e.stop))});
  return L;
};
// Líneas de las opciones abiertas (ejercicio de cada una) sobre el gráfico.
const lineasOps=e=>(e.ops||[]).map(o=>({y:o.k,label:t.ramaLineaOp(o.tipo,o.lado,fmt(o.k,0===o.k%1?0:2))}));
function grafico(c,hasta,lineas,alt,split){
  const sp={type:'candles',data:c.velas.slice(0,hasta+1),h:270,lines:lineas,alt};
  if(split!=null)sp.split=split;
  return `<figure class="chart">${candlesSVG(sp)}</figure>`;
}
// Panel con el estado de la cuenta (valorada al precio `marca` o al último): efectivo, acciones, precio medio, stop, riesgo abierto y resultado hasta ahora.
function estadoPctHTML(c,e,marca){
  const k=(l,v)=>`<div><dt>${l}</dt><dd>${v}</dd></div>`,E=Object.assign({},t.ramaEstadoPct,(c.vocab||{}).estado),x=marca==null?e:Object.assign({},e,{last:marca});
  const w=pesoFondo(x)*100,fuera=Math.abs(w/100-c.pesoObjetivo)>c.banda+1e-9;
  return `<dl class="simk rama-estado" aria-label="${t.ramaEstadoTit}">${k(E.liq,eur(x.cash))}${k(E.part,fmt(x.pos,2))}${k(E.fondo,eur(valorFondo(x)))}${k(E.peso,`${fmt(w,1)} % · ${fuera?t.ramaFueraBanda:t.ramaEnBanda}`)}${k(E.total,eur(valorTotal(x)))}${k(E.aportado,eur(x.aportado))}${k(E.res,cv(resultado(c,x).neto,`${eurs(resultado(c,x).neto)} · ${pcs(resultado(c,x).pct)}`))}</dl>`;
}
// Opciones: acciones, opciones abiertas, efectivo y resultado hasta ahora (las opciones abiertas se valoran por su valor intrínseco).
function estadoOpcHTML(c,e,marca){
  const k=(l,v)=>`<div><dt>${l}</dt><dd>${v}</dd></div>`,E=t.ramaEstadoOpc,x=marca==null?e:Object.assign({},e,{last:marca}),r=resultado(c,x);
  const ops=(e.ops||[]).length?(e.ops||[]).map(o=>t.ramaOpDesc(o.n,o.tipo,o.lado,eur(o.k))).join('; '):t.ramaSinOps;
  return `<dl class="simk rama-estado" aria-label="${t.ramaEstadoTit}">${k(E.acc,e.pos>0?`${fmt(e.pos,0)} · ${eur(e.pos*x.last)}`:t.ramaSinPos)}${k(E.ops,ops)}${k(E.cash,eur(e.cash))}${k(E.res,cv(r.neto,`${eurs(r.neto)} · ${pcs(r.pct)}`))}</dl>`;
}
// Hipoteca: cuota (y su peso sobre los ingresos frente al tope), capital pendiente, plazo, intereses, comisiones, ahorros frente al colchón y coste hasta ahora.
function estadoHipHTML(c,e){
  const k=(l,v)=>`<div><dt>${l}</dt><dd>${v}</dd></div>`,E=t.ramaEstadoHip,r=resultado(c,e);
  if(!e.prod)return `<dl class="simk rama-estado" aria-label="${t.ramaEstadoTit}">${k(E.ahorro,`${eur(e.cash)} · ${t.ramaColchon(eur(c.colchon),e.cash>=c.colchon-1e-9)}`)}${k(E.cap,eur(c.capital))}${k(E.plazo,t.ramaPlazo(c.anios*12))}</dl>`;
  const p=e.cuota/c.ingresos;
  return `<dl class="simk rama-estado" aria-label="${t.ramaEstadoTit}">${k(E.cuota,e.n>0?`${eur(e.cuota)} · ${t.ramaSobreIngresos(fmt(p*100,1)+' %',p<=c.tope+1e-9,fmt(c.tope*100,0)+' %')}`:t.ramaPagada)}${k(E.cap,eur(e.cap))}${k(E.plazo,e.n>0?t.ramaPlazo(e.n):'—')}${k(E.int,eur(e.intereses))}${k(E.com,eur(e.comisiones))}${k(E.ahorro,`${eur(e.cash)} · ${t.ramaColchon(eur(c.colchon),e.cash>=c.colchon-1e-9)}`)}${k(E.res,eur(r.coste))}</dl>`;
}
function estadoHTML(c,e,marca){
  if(modo(c)==='opciones')return estadoOpcHTML(c,e,marca);
  if(modo(c)==='hipoteca')return estadoHipHTML(c,e);
  if(esPct(c))return estadoPctHTML(c,e,marca);
  const k=(l,v)=>`<div><dt>${l}</dt><dd>${v}</dd></div>`,E=t.ramaEstado;
  const pos=e.pos>0;
  const riesgo=pos?(e.stop!=null?riesgoAbierto(e):Math.max(0,Math.round((e.costo-e.pos*c.stopPlan)*100)/100)):0;
  const pct=fmt(riesgo/c.capital*100,2)+' %';
  return `<dl class="simk rama-estado" aria-label="${t.ramaEstadoTit}">${k(E.cash,eur(e.cash))}${k(E.pos,pos?fmt(e.pos,0):t.ramaSinPos)}${k(E.avg,pos?eur(precioMedio(e)):'—')}${k(E.stop,e.stop!=null&&pos?eur(e.stop):t.ramaSinStop)}${k(e.stop==null&&pos?t.ramaRiesgoPlan:E.riesgo,pos?`${eur(riesgo)} · ${pct}`:eur(0))}${k(E.res,(n=>cv(n,eurs(n)))(resultado(c,marca==null?e:Object.assign({},e,{last:marca})).neto))}</dl>`;
}
const cabecera=(c,kind)=>`<div class="lbar"><button class="x" data-act="ramasalir" aria-label="${t.ramaSalir}">${icoX}</button><p class="kind">${t.ramaKind(esc(c.empresa))}</p></div>`;
const aviso=c=>`<p class="src">${esc(c.aviso)} ${tx(c.reglas)}</p>`;
function decisionHTML(R){
  const c=R.caso,n=c.nodos[R.nodo],M=total(c);
  return `<div class="lesson sim-view rama">${cabecera(c)}
  <div class="qwrap"><p class="etapa">${t.ramaEtapa(esc(n.titulo),n.paso,M)}</p><h1 class="q">${esc(n.pregunta)}</h1>
  <p class="intro">${tx(n.situacion)}</p>
  ${grafico(c,n.hasta,(n.lineas||[]).concat(modo(c)==='stop'&&R.estado.pos>0&&R.estado.stop!=null?[{y:R.estado.stop,label:t.ramaLineaStop(eur(R.estado.stop))}]:[],modo(c)==='opciones'?lineasOps(R.estado):[]),n.alt)}
  ${R.camino.length||esPct(c)||modo(c)==='opciones'?estadoHTML(c,R.estado,c.velas[n.hasta][3]):''}
  <div class="opts" role="group" aria-label="${esc(n.pregunta)}">${n.opciones.map((o,i)=>`<button class="opt" data-act="ramapick" data-i="${i}" aria-pressed="false">${tx(o.label)}</button>`).join('')}</div>
  ${aviso(c)}</div>
  <div><button class="btn primary" data-act="ramaok" disabled>${t.ramaConfirmar}</button></div></div>`;
}
// Frases de lo que cambia, a partir de los eventos del motor.
function eventosHTML(R){
  const ev=R.ult.eventos,V=Object.assign({},t.ramaVocab0,R.caso.vocab),L=ev.map(e=>{
    if(e.t==='buy')return t.ramaEvCompra(e.n,eur(e.p),eur(e.com));
    if(e.t==='sell')return e.stop?t.ramaEvStopSalta(e.n,eur(e.p),sesionN(e.i),eur(e.com),R.caso.unidad):t.ramaEvVenta(e.n,eur(e.p),eur(e.com));
    if(e.t==='aportes')return t.ramaEvAportes(e.n,eur(e.total),eur(e.fondo),eur(e.liq),V);
    if(e.t==='pausa')return t.ramaEvPausa(e.n);
    if(e.t==='rebal')return t.ramaEvRebal(e.despues>e.antes,eur(e.importe),fmt(e.antes*100,1)+' %',fmt(e.despues*100,1)+' %',eur(e.p),V);
    if(e.t==='invierte')return t.ramaEvInvierte(eur(e.importe),eur(e.p),V);
    if(e.t==='desinvierte')return t.ramaEvDesinvierte(eur(e.importe),eur(e.p),V);
    if(e.t==='enbanda')return t.ramaEvBanda(fmt(e.peso*100,1)+' %',V);
    if(e.t==='pierde')return t.ramaEvPierde(fmt(e.n,2),eur(e.importe));
    if(e.t==='opcion')return t.ramaEvOpcion(e.lado==='compra',e.tipo,eur(e.k),eur(e.prima),e.n,eur(e.total),eur(e.com));
    if(e.t==='cierraop')return t.ramaEvCierraOp(e.tipo,e.lado==='compra',eur(e.k),eur(e.prima),e.n,eurs(e.pl),eur(e.com));
    if(e.t==='vence')return t.ramaEvVence(e.tipo,e.lado==='compra',eur(e.k),eur(e.S),e.valor===0?null:e.valor>0,eur(Math.abs(e.valor)));
    if(e.t==='prestamo')return t.ramaEvPrestamo(t.ramaProductos[e.tipo],fmt(e.tasa,2)+' %',eur(e.cuota),fmt(e.cuota/R.caso.ingresos*100,1)+' %');
    if(e.t==='anios')return t.ramaEvAnios(e.desde,e.hasta,eur(e.intereses),eur(e.cap),e.n>0?eur(e.cuota):null,e.n>0?fmt(e.cuota/R.caso.ingresos*100,1)+' %':'');
    if(e.t==='amortiza')return t.ramaEvAmortiza(eur(e.importe),e.modo==='plazo',eur(e.com),eur(e.cuota),t.ramaPlazo(e.n),e.n<=0,eur(e.ahorro),t.ramaColchon(eur(R.caso.colchon),e.ahorro>=R.caso.colchon-1e-9));
    if(e.t==='cambia')return t.ramaEvCambia(t.ramaProductos[e.tipo],fmt(e.tasa,2)+' %',eur(e.com),eur(e.cuota),fmt(e.cuota/R.caso.ingresos*100,1)+' %');
    if(e.t==='stop')return t.ramaEvStop(eur(e.p),eur(e.riesgo),fmt(e.riesgo/R.caso.capital*100,2)+' %');
    if(e.t==='sinstop')return t.ramaEvSinStop;
    return '';
  }).filter(Boolean);
  return `<ul class="rama-ev">${(L.length?L:[t.ramaEvNada]).map(x=>`<li>${tx(x)}</li>`).join('')}</ul>`;
}
function consecuenciaHTML(R){
  const c=R.caso,n=c.nodos[R.ult.nodo],op=R.ult.op,M=total(c),sig=c.nodos[op.next],fin=sig.tipo==='fin';
  const tag=`<div class="fb-h">${op.calidad==='buena'?icoOk:op.calidad==='mala'?icoX:''}<span>${t.ramaCalidad[op.calidad]}</span></div>`;
  return `<div class="lesson sim-view rama">${cabecera(c)}
  <div class="qwrap"><p class="etapa">${t.ramaEtapa(esc(n.titulo),n.paso,M)}</p><h1 class="q">${tx(op.label)}</h1>
  ${grafico(c,op.revela,modo(c)==='stop'?lineasEstado(c,R.estado):modo(c)==='opciones'?[{y:c.entrada,label:''}].concat(lineasOps(R.estado)):(n.lineas||[]),t.ramaAltMas(c.empresa,esPct(c)?'mes':c.unidad),n.hasta+1)}
  ${op.suceso?`<p class="intro">${tx(op.suceso)}</p>`:''}
  <section class="rama-cons" aria-labelledby="rc-t"><h2 id="rc-t">${t.ramaConsecuencia}</h2>${eventosHTML(R)}${estadoHTML(c,R.estado)}</section>
  <section class="fb ${op.calidad==='buena'?'good':op.calidad==='mala'?'bad':'ok'}" aria-labelledby="rv-t"><h2 id="rv-t" class="sr-only">${t.ramaProceso}</h2>${tag}<p>${tx(op.motivo)}</p><p class="src">${t.ramaProcesoNota}</p></section></div>
  <div><button class="btn primary" data-act="ramasig">${fin?t.ramaVerResultado:t.continuar}</button></div></div>`;
}
function finalHTML(R){
  const c=R.caso,F=R.fin,A=analisis(c),M=R.camino.length,fin=c.nodos[R.nodo];
  const e0=c.entrada;
  // Línea del stop elegido (primer stop colocado en el camino).
  let stopIni=null;if(modo(c)==='stop')for(const d of R.camino){const o=c.nodos[d.nodo].opciones.find(x=>x.id===d.opcion),f=(o.efectos||[]).find(x=>x.op==='setStop');if(f&&f.price!=null){stopIni=f.price;break}}
  const lineas=modo(c)==='hipoteca'||esPct(c)?(fin.lineas||[]):modo(c)==='opciones'?[{y:e0,label:''}]:[{y:e0,label:''}].concat(stopIni!=null?[{y:stopIni,label:t.ramaLineaStop(eur(stopIni))}]:[]);
  const lista=R.camino.map(d=>{
    const n=c.nodos[d.nodo],o=n.opciones.find(x=>x.id===d.opcion),b=n.opciones.find(x=>x.calidad==='buena');
    return `<li><b>${esc(n.titulo)}</b><span>${tx(o.label)} <em class="rv ${d.calidad}">${t.ramaCalidad[d.calidad]}</em></span>${d.calidad!=='buena'&&b?`<small>${t.ramaMetodoEs}: ${tx(b.label)}</small>`:''}</li>`;
  }).join('');
  const all=F.buenas===M;
  const m2=x=>x==null?null:c.medida?x.pct:x.r,K=MK(c);
  // Sin stop se decide por euros: un % mayor con menos euros viene de haber aportado menos.
  const extra=all&&(F.res.neto<F.maxEur-0.005||m2(F.res)<F.maxR-0.005)?(K?K.menosQue:esPct(c)?t.ramaMenosQuePct:t.ramaMenosQue):!all&&F.metodo&&(F.res.neto>F.metodo.neto+0.005||m2(F.res)>m2(F.metodo)+0.005)?(K?K.masQue:esPct(c)?(F.res.neto>F.metodo.neto+0.005?t.ramaMasQuePct:t.ramaMasQuePctSolo):t.ramaMasQue):'';
  const rec=S.ramas[c.id],cls=F.res.neto>0.004?'up':F.res.neto<-0.004?'dn':'';
  return `<div class="res rama-fin"><div class="res-main"><div class="res-top">${glyph('done',F.buenas/M,84,108)}<div><h1 tabindex="-1">${t.ramaFinTitulo}</h1><p>${esc(c.titulo)}</p></div></div>
  <div class="rama-dos"><div><span>${t.ramaProcesoEtq}</span><b>${t.ramaDecisionesMetodo(F.buenas,M)}</b></div>${K&&K.coste?`<div><span>${K.resEtq}</span><b>${eur(F.res.coste)}</b><small>${K.resPct(fmt(F.res.coste/c.capital*100,1)+' %')}</small></div>`:`<div><span>${t.ramaResultadoEtq}</span><b class="${cls}">${eurs(F.res.neto)}</b><small class="${cls}">${medida(c,F.res)}</small></div>`}</div>
  <p class="src def-r">${K?K.def:esPct(c)?t.ramaDefPct:t.ramaDefR}</p>
  <p class="note">${K?K.capital(F.res,c,eur):esPct(c)?t.ramaCapitalPct(eur(F.res.aportado),eur(F.res.capital)):t.ramaCapital(eur(c.capital),eur(F.res.capital))} ${F.xp?t.ramaXp(F.xp):t.ramaSinXp}</p>
  ${grafico(c,fin.hasta,lineas,fin.alt,c.nodos[R.camino[M-1].nodo].hasta+1)}
  ${fin.cierre?`<p class="intro">${tx(fin.cierre)}</p>`:''}
  <section aria-labelledby="rf-t"><h2 id="rf-t" class="rama-h">${t.ramaTuCamino}</h2><ol class="rama-lista">${lista}</ol></section>
  <p class="note">${F.metodo?(K&&K.coste?K.metodoRes(eur(F.metodo.coste)):t.ramaMetodoRes(eurs(F.metodo.neto),medida(c,F.metodo))):''}</p>${extra?`<p class="note">${extra}</p>`:''}
  <p class="note">${t.ramaNota}</p>
  ${hitosLogrosListaHTML(F.logros)}
  ${rec&&rec.intentos>1?`<p class="note">${t.ramaHecho(rec.intentos,rec.mejorProceso,total(c))}. ${K&&K.coste?K.record(eur(-rec.mejorEur)):t.ramaRecord(eurs(rec.mejorEur),c.medida?pcs(rec.mejorPct):rs(rec.mejorR))}</p>`:''}
  ${aviso(c)}</div>
  <div class="stack"><button class="btn primary" data-act="home">${t.volverInicio}</button><button class="btn line" data-act="ramarepetir">${t.ramaRepetir}</button></div></div>`;
}
export function ramaHTML(){
  const R=ses.rama;MON=R&&R.caso.moneda||'€';
  if(!R)return `<div class="lesson"><div class="qwrap"><h1 class="q">${t.ramaTitulo}</h1></div><div><button class="btn primary" data-act="home">${t.volverInicio}</button></div></div>`;
  return R.fase==='decidir'?decisionHTML(R):R.fase==='consecuencia'?consecuenciaHTML(R):finalHTML(R);
}
