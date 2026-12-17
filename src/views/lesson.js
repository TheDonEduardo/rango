// Pantallas de una lección en curso y de su resultado (lección, repaso, test de nivel, sin vidas).
import {esc,tx,fmt} from '../util.js';
import {P,icoX,icoOk} from '../icons.js';
import {candlesSVG,lineSVG,glyph} from '../charts.js';
import {S,streakNow,srsDue,SRS_MAX,rapidaPool,RAPIDA_N,eligeObjetivo} from '../state.js';
import {enDemo,acceso} from '../acceso.js';
import {CASOS,MERCADO,FLAT} from '../content.js';
import {ses,movimiento} from '../ui.js';
import {TIPOS} from '../exercises/index.js';
import {glos} from '../glosario.js';
import {hitosLogrosHTML} from './logros.js';
import {tarjetaHTML,enlacesAyudaHTML} from './guia.js';
import {BONO,BONO_TRES} from '../misiones.js';
import {RANGOS} from '../rangos.js';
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
  let h=`<figure class="chart tbl" role="region" tabindex="0" aria-label="${esc(t.tablaAria)}"><table><thead><tr>${tb.cols.map(c=>`<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>`;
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
// Antes de responder: «Ver en la guía» (si el ejercicio la tiene) y «Pregúntaselo a una IA» (solo en lecciones, práctica rápida, repaso del
// día y puntos débiles, y no con casos reales: ahí no hay explicación previa que pedir). Sin ninguno, nada.
export const KINDS_IA=['lesson','rapida','srs','weak'];
const ayudaPreviaHTML=(run,ex)=>{
  const a=[];
  if(ex.guia)a.push(`<button class="link teoria previa" data-act="guiarepaso" data-g="${ex.guia}">${t.verTeoria}</button>`);
  if(KINDS_IA.includes(run.L.kind)&&!ex.caso)a.push(`<button class="link teoria previa" data-act="preguntaia">${t.preguntaIA}</button>`);
  return a.length?`<div class="ayuda-previa">${a.join('')}</div>`:'';
};
export function lessonHTML(){
  const run=ses.run,ex=run.queue[0],T=ex.t==='tarjeta'?null:TIPOS[ex.t],prueba=run.L.kind==='test'||run.L.kind==='nivel',pasos=run.total+(run.tarj||0),hecho=run.done+(run.tDone||0)+(run.checked&&(run.ok||prueba)?1:0),pct=Math.round(hecho/pasos*100);  // la barra avanza al comprobar un acierto; en next() done sube y el valor no cambia
  let hearts='';for(let i=0;i<3;i++)hearts+=`<svg class="heart ${i<run.lives?'on':'off'}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P.heart}" fill="currentColor"/></svg>`;
  // Combo: con 3 aciertos a la primera seguidos o más, brillo breve en la barra y «×N» discreto bajo ella (absoluto: no mueve nada).
  const combo=run.racha>=3,nuevo=combo&&run.checked&&run.ok&&run.primero;
  let h=`<div class="lesson"><div class="lbar"><button class="x" data-act="quit" aria-label="${t.salirLeccion}">${icoX}</button><div class="prog${run.checked&&run.ok?' pulso':''}${nuevo?' brilla':''}" role="progressbar" aria-label="${t.progresoLeccion}" aria-valuemin="0" aria-valuemax="${pasos}" aria-valuenow="${hecho}"><i style="width:${pct}%;--de:${run.pctVisto==null?pct:run.pctVisto}%"></i></div>${run.L.kind==='test'||run.L.kind==='nivel'?'':`<div class="lives" role="img" aria-label="${t.vidas(run.lives)}">${hearts}</div>`}${combo?`<span class="combo${nuevo?' pop':''}"><span aria-hidden="true">${t.comboN(run.racha)}</span><span class="sr-only">${t.comboAria(run.racha)}</span></span>`:''}</div>`;
  run.pctVisto=pct;
  // Paso «tarjeta»: teoría intercalada (misma tarjeta que la guía), sin comprobar ni vidas que perder; solo «Entendido».
  if(ex.t==='tarjeta')return h+`<div class="qwrap entra"><p class="kind">${t.tarjetaIdea}</p>${tarjetaHTML(ex.tarjeta)}${enlacesAyudaHTML()}</div><div><button class="btn primary" data-act="entendido">${t.entendido}</button></div></div>`;
  h+=`<div class="qwrap${run.checked?'':' entra'}"><p class="kind">${ex.caso?t.casoReal(esc(ex.caso)):''}${t.tipos[ex.t]}</p>${fuenteHTML(ex,run)}<h1 class="q">${glos(tx(ex.q))}</h1>${chartHTML(ex,run)}${tableHTML(ex)}${T.html?T.html(ex,run):''}</div>`;
  if(!run.checked){
    h+=`<div>${confActiva(run,ex)?confHTML(run,T.ready(ex,run)):''}<button class="btn primary" data-act="check"${T.ready(ex,run)?'':' disabled'}>${t.comprobar}</button>${ayudaPreviaHTML(run,ex)}</div>`;
  }else{
    const ans=run.ok?'':(T.answerHTML?T.answerHTML(ex):ex.t==='choice'?'':`<p class="ans">${t.respuesta}: ${tx(T.answer(ex))}</p>`)
      +(ex.guia?`<button class="link teoria" data-act="guiarepaso" data-g="${ex.guia}">${t.repasarTeoria}</button>`:'');
    h+=`<div class="fb ${run.ok?'good':'bad'}"><div class="fb-h">${run.ok?icoOk:icoX}<span>${veredicto(run)}</span></div>${run.ok||!T.fallo?'':T.fallo(ex,run)}${run.confNota?`<p class="confnota">${run.confNota}</p>`:''}<p>${glos(tx(ex.why))}</p>${ans}<button class="btn primary" data-act="next">${t.continuar}</button>${enlacesAyudaHTML()}</div>`;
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
// Celebración de una lección perfecta o una unidad hecha: seis velas verdes pequeñas suben y se desvanecen (CSS, una sola vez,
// ≤1,2 s). Decoración: aria-hidden. Sin movimiento no se dibuja nada.
export function velasSuben(){
  if(!movimiento())return '';
  const v=[[8,16,10],[22,22,14],[38,14,8],[60,20,12],[76,24,16],[90,16,10]];  // [x %, alto, cuerpo]
  return `<span class="velas-sube" aria-hidden="true">${v.map(([x,h,c],i)=>`<svg viewBox="0 0 12 ${h}" width="12" height="${h}" style="--x:${x}%;--k:${i}"><line x1="6" x2="6" y1="1" y2="${h-1}"/><rect x="2" y="${(h-c)/2}" width="8" height="${c}" rx="2"/></svg>`).join('')}</span>`;
}
// Una línea por hito (lección perfecta, meta diaria con su anillo, racha que sube, unidad completada).
function hitosHTML(r,sk){
  const l=[];
  if(r.perfecta)l.push(`<li>${icoOk}${t.hitoPerfecta}</li>`);
  if(r.meta)l.push(`<li class="meta"><svg class="anillo" viewBox="0 0 24 24" aria-hidden="true"><circle class="pista" cx="12" cy="12" r="9"/><circle class="llena" cx="12" cy="12" r="9" pathLength="100"/><path class="ok" d="M8 12.3l2.8 2.8 5.2-5.6"/></svg>${t.hitoMeta}</li>`);
  if(r.rachaNueva)l.push(`<li>${icoOk}${t.hitoRacha(sk)}</li>`);
  if(r.unidadHecha)l.push(`<li>${icoOk}${t.hitoUnidad}</li>`);
  if(r.xpGuia)l.push(`<li>${icoOk}${t.hitoGuia(r.xpGuia)}</li>`);
  // Misiones diarias cumplidas con esta sesión (una línea por misión) y el bono de las tres.
  // Con 2 o más en la misma lección se agrupan en una línea (con el bono de las tres sumado si se completaron).
  if(r.misiones){
    const m=r.misiones,n=m.nuevas.length;
    if(n>=2)l.push(`<li>${icoOk}${m.todas?t.hitoMisionesGrupoTodas(m.xp):t.hitoMisionesGrupo(n,m.xp)}</li>`);
    else{for(const id of m.nuevas)l.push(`<li>${icoOk}${esc(t.hitoMision(t.misionTxt[id],BONO))}</li>`);if(m.todas)l.push(`<li>${icoOk}${t.hitoMisionesTodas(BONO_TRES)}</li>`)}
  }
  if(r.ascenso)l.push(`<li>${icoOk}${t.hitoRango(t.rangos[RANGOS[r.ascenso.a].id])}</li>`);
  if(r.semanaSup)l.push(`<li>${icoOk}${t.hitoSemana(r.semanaSup.ahora,r.semanaSup.antes)}</li>`);
  const lg=hitosLogrosHTML(r.logros);
  return l.length||lg?`<ul class="hitos" aria-label="${t.hitosLista}">${l.join('')}${lg}</ul>`:'';
}
export function resultHTML(){
  const r=ses.lastRes,sk=streakNow();
  if(r.test)return testResultHTML(r);
  if(r.nivel)return nivelResultHTML(r);
  const xpTotal=r.xp+(r.xpGuia||0)+(r.xpMis||0);
  return `<div class="res"><div class="res-main"><div class="res-top">${r.perfecta||r.unidadHecha?velasSuben():''}${glyph('done',r.acc,84,108)}<div><h1>${r.kind==='mercado'?t.mercadoCompletado:r.kind==='reto'?t.retoCompletado:r.kind==='rapida'?t.rapidaCompletada:r.srs?t.repasoCompletado:t.leccionCompletada}</h1><p>${esc(r.title)}</p></div></div>
  <div class="metrics"><div><b data-cuenta="${xpTotal}">+${fmt(xpTotal,0)}</b><span>${t.xpGanados}</span></div><div><b>${Math.round(r.acc*100)} %</b><span>${t.precisionM}</span></div><div${r.rachaNueva?' class="late"':''}><b>${sk}</b><span>${t.diasRacha(sk)}</span></div></div>${r.xpMis||r.xpGuia?`<p class="xp-desglose">${t.xpDesglose(r.xp,r.xpGuia||0,r.xpMis||0)}</p>`:''}${hitosHTML(r,sk)}
  <p class="note">${r.dominada?`<b>${t.dominadaNota}</b> `:r.kind==='review'?`${t.examenNota} `:''}${r.kind==='mercado'?t.notaMercado(esc(MERCADO.fuente),esc(MERCADO.fecha)):r.kind==='reto'?t.notaReto(r.acc===1):r.kind==='weak'?t.notaDebiles(r.fallos,r.total):r.kind==='rapida'?t.notaRapida(r.fallos,r.total):r.srs?t.notaRepaso(r.fallos,r.total):t.notaVela(r.acc)}</p>${invitaCuenta(r)?`<p class="note demo-ruta">${t.demoRutaNota(esc(t.rutas[r.ruta]))}</p>`:''}</div>
  <div class="stack">${sigHTML(r)}${secundarioHTML(r)}<button class="btn line" data-act="compartir">${t.compartir}</button></div></div>`;
}
// Tipos de sesión sin «siguiente lección»: un solo principal «Continuar» (al inicio) y, solo si ofrecen algo distinto, un secundario.
const SIN_SIG=['rapida','srs','reto','mercado','weak'];
export const sinSig=r=>SIN_SIG.includes(r.kind)||(r.srs&&!r.kind);
// Demo (sin cuenta): la lección siguiente de la ruta pide cuenta (p. ej. tras la primera lección de una ruta avanzada): crear cuenta es la acción principal.
const invitaCuenta=r=>!!r.ruta&&r.kind==='lesson'&&enDemo()&&(r.sig?!acceso(r.sig.id):!!r.prueba);  // `prueba`: la primera lección de una ruta avanzada (la siguiente aún está cerrada y no hay `sig`)
// Primera lección de todas: antes de seguir, a elegir ruta («¿Qué quieres aprender?» en el inicio); la siguiente lección queda como secundaria.
const eligeRuta=r=>!!r.primera&&!!r.sig&&!sinSig(r)&&!invitaCuenta(r)&&eligeObjetivo();
function secundarioHTML(r){
  if(r.ascenso&&!r.ascensoVisto)return '';
  if(eligeRuta(r)&&!r.unidadHecha)return `<button class="btn ghost" data-act="siguiente" data-id="${esc(r.sig.id)}">${r.sig.examen?t.sigExamen:t.sigLeccion(esc((FLAT.find(l=>l.id===r.sig.id)||{}).title||''))}</button>`;
  if(sinSig(r)){
    if(r.kind==='rapida'&&rapidaPool().length>=RAPIDA_N)return `<button class="btn ghost" data-act="practica">${t.rapidaOtra}</button>`;
    if(r.kind==='srs'){const n=Math.min(srsDue().length,SRS_MAX);if(n)return `<button class="btn ghost" data-act="srs">${t.repasoSeguir(n)}</button>`}
    return '';
  }
  return (r.sig||invitaCuenta(r))&&!r.unidadHecha?`<button class="btn ghost" data-act="home">${t.volverInicio}</button>`:'';
}
// Botón principal del resultado: la siguiente lección (o el examen) si la hay y está abierta; si no, «Volver al inicio»
// (con siguiente, el inicio pasa a «Volver al inicio», secundario).
function sigHTML(r){
  // Cruzó un umbral de rango: primero la pantalla de ascenso (que sigue a la unidad completada o al destino de este resultado).
  if(r.ascenso&&!r.ascensoVisto)return `<button class="btn primary" data-act="ascenso">${t.unidadFinCont}</button>`;
  // Última pieza de una unidad: el botón principal lleva a la pantalla «Unidad completada», que ya ofrece la siguiente unidad.
  if(r.unidadHecha&&r.unidad)return `<button class="btn primary" data-act="unidadfin">${t.unidadFinCont}</button>`;
  if(sinSig(r))return `<button class="btn primary" data-act="home">${t.continuar}</button>`;
  if(invitaCuenta(r))return `<button class="btn primary" data-act="cuenta">${t.demoRutaSeguir}</button>`;
  if(eligeRuta(r))return `<button class="btn primary" data-act="rutaelegir">${t.continuar}</button>`;
  if(!r.sig)return `<button class="btn primary" data-act="home">${t.volverInicio}</button>`;
  return `<button class="btn primary" data-act="siguiente" data-id="${esc(r.sig.id)}">${r.sig.examen?t.sigExamen:t.sigLeccion(esc((FLAT.find(l=>l.id===r.sig.id)||{}).title||''))}</button>`;
}
export function failHTML(){
  const n=ses.run.queue.filter(e=>e.t!=='tarjeta').length;
  return `<div class="res"><div class="res-main"><div class="res-top">${glyph('locked',null,84,108)}<div><h1>${t.sinVidas}</h1><p>${t.sinVidasExplica}</p></div></div><p class="note">${t.sinVidasNota(n)}</p></div><div class="stack"><button class="btn primary" data-act="retry">${t.reintentar(n)}</button><button class="btn line" data-act="home">${t.volverInicio}</button></div></div>`;
}
