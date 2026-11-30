// Pantallas de una lección en curso y de su resultado (lección, repaso, test de nivel, sin vidas).
import {esc,tx} from '../util.js';
import {P,icoX,icoOk} from '../icons.js';
import {candlesSVG,lineSVG,glyph} from '../charts.js';
import {S,streakNow} from '../state.js';
import {CASOS,MERCADO} from '../content.js';
import {ses} from '../ui.js';
import {TIPOS} from '../exercises/index.js';
import {glos} from '../glosario.js';
import {t} from '../textos.js';

// Línea discreta bajo «Caso real: …»: fuente y fecha de los datos y que es formación.
function fuenteHTML(ex,run){
  if(!ex.caso)return'';
  const m=run.L.kind==='mercado'&&MERCADO,c=!m&&CASOS;
  const f=m?t.fuenteMercado(esc(MERCADO.fuente),esc(MERCADO.hasta)):c?t.fuenteCaso(esc(CASOS.fuente),esc(CASOS.fecha)):'';
  return f?`<p class="src caso">${f}</p>`:'';
}
function chartHTML(ex,run){
  const sp=ex.chart;if(!sp)return'';
  const T=TIPOS[ex.t],st=T.chart?T.chart(ex,run):null;
  return `<figure class="chart">${sp.type==='line'?lineSVG(sp):candlesSVG(sp,st)}</figure>${T.after?T.after(ex,run):''}`;
}
// Tabla de datos (resultados trimestrales, márgenes…): {cols:[...], rows:[[...]], note?}
function tableHTML(ex){
  const tb=ex.table;if(!tb)return'';
  let h='<figure class="chart tbl"><table><thead><tr>'+tb.cols.map(c=>`<th scope="col">${esc(c)}</th>`).join('')+'</tr></thead><tbody>';
  tb.rows.forEach(r=>{h+='<tr>'+r.map((c,i)=>i===0?`<th scope="row">${tx(c)}</th>`:`<td>${tx(c)}</td>`).join('')+'</tr>'});
  h+='</tbody></table>';
  if(tb.note)h+=`<figcaption>${esc(tb.note)}</figcaption>`;
  return h+'</figure>';
}
// Texto del veredicto: siempre dice «Correcto» o «Incorrecto» (no solo color e icono); el ánimo va detrás.
export const veredictoTxt=run=>{const v=run.ok?t.correcto:t.incorrecto;return !run.msg||run.msg===v?v:`${v}. ${run.msg}`};
const veredicto=run=>{const v=run.ok?t.correcto:t.incorrecto;return !run.msg||run.msg===v?esc(v):`<span class="sr-only">${esc(v)}. </span>${esc(run.msg)}`};
// Confianza antes de comprobar: solo en lecciones, exámenes, repaso del día, reto y puntos débiles (no en pruebas,
// mercado ni casos reales), con el ajuste activado y en el primer intento. Sin respuesta lista queda oculto (`off`) pero ocupa su sitio.
export const KINDS_CONF=['lesson','review','srs','reto','weak'];
export const confActiva=(run,ex)=>S.confianza!==false&&KINDS_CONF.includes(run.L.kind)&&!ex.caso&&!run.seen.has(ex);
const confHTML=(run,listo)=>`<div class="conf${listo?'':' off'}" role="group" aria-label="${t.confGrupo}"${listo?'':' inert'}>${[['s',t.confSeguro],['d',t.confDudas]].map(([k,x])=>`<button type="button" class="btn line" data-act="conf" data-c="${k}" aria-pressed="${run.conf===k}">${x}</button>`).join('')}</div>`;
export function lessonHTML(){
  const run=ses.run,ex=run.queue[0],T=TIPOS[ex.t],pct=Math.round(run.done/run.total*100);
  let hearts='';for(let i=0;i<3;i++)hearts+=`<svg class="heart ${i<run.lives?'on':'off'}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P.heart}" fill="currentColor"/></svg>`;
  let h=`<div class="lesson"><div class="lbar"><button class="x" data-act="quit" aria-label="${t.salirLeccion}">${icoX}</button><div class="prog${run.checked&&run.ok?' pulso':''}" role="progressbar" aria-label="${t.progresoLeccion}" aria-valuemin="0" aria-valuemax="${run.total}" aria-valuenow="${run.done}"><i style="width:${pct}%;--de:${run.pctVisto==null?pct:run.pctVisto}%"></i></div>${run.L.kind==='test'||run.L.kind==='nivel'?'':`<div class="lives" role="img" aria-label="${t.vidas(run.lives)}">${hearts}</div>`}</div>`;
  run.pctVisto=pct;
  h+=`<div class="qwrap${run.checked?'':' entra'}"><p class="kind">${ex.caso?t.casoReal(esc(ex.caso)):''}${t.tipos[ex.t]}</p>${fuenteHTML(ex,run)}<h1 class="q">${glos(tx(ex.q))}</h1>${chartHTML(ex,run)}${tableHTML(ex)}${T.html?T.html(ex,run):''}</div>`;
  if(!run.checked){
    h+=`<div>${confActiva(run,ex)?confHTML(run,T.ready(ex,run)):''}<button class="btn primary" data-act="check"${T.ready(ex,run)?'':' disabled'}>${t.comprobar}</button>${ex.guia?`<button class="link teoria previa" data-act="guiarepaso" data-g="${ex.guia}">${t.verTeoria}</button>`:''}</div>`;
  }else{
    const ans=run.ok?'':(T.answerHTML?T.answerHTML(ex):ex.t==='choice'?'':`<p class="ans">${t.respuesta}: ${tx(T.answer(ex))}</p>`)
      +(ex.guia?`<button class="link teoria" data-act="guiarepaso" data-g="${ex.guia}">${t.repasarTeoria}</button>`:'');
    h+=`<div class="fb ${run.ok?'good':'bad'}"><div class="fb-h">${run.ok?icoOk:icoX}<span>${veredicto(run)}</span></div>${run.ok||!T.fallo?'':T.fallo(ex,run)}${run.confNota?`<p class="confnota">${run.confNota}</p>`:''}<p>${glos(tx(ex.why))}</p>${ans}<button class="btn primary" data-act="next">${t.continuar}</button><button class="link reporte" data-act="reportar">${t.verError}</button></div>`;
  }
  return h+'</div>';
}
function testResultHTML(r){
  const nota=r.abre?t.testAbre:r.dominadas.length?t.testDomina:t.testNada;
  return `<div class="res"><div class="res-main"><div class="res-top">${glyph('done',r.score/r.total,84,108)}<div><h1>${t.testCompletado}</h1><p>${t.aciertos(r.score,r.total)}</p></div></div>
  ${r.dominadas.length?`<div class="note"><b>${t.yaDominas}</b><ul class="dom">${r.dominadas.map(d=>`<li>${esc(d)}</li>`).join('')}</ul></div>`:''}
  <p class="note">${nota}</p></div>
  <div class="stack"><button class="btn primary" data-act="home">${t.volverInicio}</button><button class="btn line" data-act="compartir">${t.compartir}</button></div></div>`;
}
function nivelResultHTML(r){
  const n=r.superadas.length,nota=n===r.total?t.nivelTodo:n?t.nivelParcial(n):t.nivelNada;
  return `<div class="res"><div class="res-main"><div class="res-top">${glyph('done',n/r.total,84,108)}<div><h1>${t.pruebaHecha}</h1><p>${t.nivelSuperadas(n,r.total)}</p></div></div>
  ${n?`<div class="note"><b>${t.yaDominas}</b><ul class="dom">${r.superadas.map(d=>`<li>${esc(d)}</li>`).join('')}</ul></div>`:''}
  <p class="note">${nota}</p></div>
  <div class="stack"><button class="btn primary" data-act="home">${t.volverInicio}</button><button class="btn line" data-act="compartir">${t.compartir}</button></div></div>`;
}
export function resultHTML(){
  const r=ses.lastRes,sk=streakNow();
  if(r.test)return testResultHTML(r);
  if(r.nivel)return nivelResultHTML(r);
  return `<div class="res"><div class="res-main"><div class="res-top">${glyph('done',r.acc,84,108)}<div><h1>${r.kind==='mercado'?t.mercadoCompletado:r.kind==='reto'?t.retoCompletado:r.srs?t.repasoCompletado:t.leccionCompletada}</h1><p>${esc(r.title)}</p></div></div>
  <div class="metrics"><div><b data-cuenta="${r.xp}">+${r.xp}</b><span>${t.xpGanados}</span></div><div><b>${Math.round(r.acc*100)} %</b><span>${t.precisionM}</span></div><div><b>${sk}</b><span>${t.diasRacha(sk)}</span></div></div>
  <p class="note">${r.dominada?`<b>${t.dominadaNota}</b> `:r.kind==='review'?`${t.examenNota} `:''}${r.kind==='mercado'?t.notaMercado(esc(MERCADO.fuente),esc(MERCADO.fecha)):r.kind==='reto'?t.notaReto(r.acc===1):r.kind==='weak'?t.notaDebiles:r.srs?t.notaRepaso:t.notaVela(r.acc)}</p></div>
  <div class="stack">${sigHTML(r)}<button class="btn line" data-act="compartir">${t.compartir}</button>${r.sig?`<button class="btn ghost" data-act="home">${t.volverInicio}</button>`:''}</div></div>`;
}
// Botón principal del resultado: la siguiente lección (o el examen) si la hay y está abierta; si no, «Volver al inicio»
// (con siguiente, el inicio pasa a «Volver al inicio», secundario).
function sigHTML(r){
  if(!r.sig)return `<button class="btn primary" data-act="home">${t.volverInicio}</button>`;
  return `<button class="btn primary" data-act="siguiente" data-id="${esc(r.sig.id)}">${r.sig.examen?t.sigExamen:t.sigLeccion}</button>`;
}
export function failHTML(){
  return `<div class="res"><div class="res-main"><div class="res-top">${glyph('locked',null,84,108)}<div><h1>${t.sinVidas}</h1><p>${t.sinVidasExplica}</p></div></div><p class="note">${t.sinVidasNota}</p></div><div class="stack"><button class="btn primary" data-act="retry">${t.reintentar}</button><button class="btn line" data-act="home">${t.volverInicio}</button></div></div>`;
}
