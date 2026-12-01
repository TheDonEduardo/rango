// Diario de operaciones: lista con cifras en R y gráfico, y formulario para anotar, cerrar o borrar una operación.
// Las operaciones las escribe el usuario (reales o simuladas); aquí solo se calcula. El cálculo está en diario.js.
import {fmt,esc,today,parseNum} from '../util.js';
import {icoX,icoHerr} from '../icons.js';
import {S,save} from '../state.js';
import {ses} from '../ui.js';
import {t} from '../textos.js';
import {LADOS,MOTIVOS,ACTIVO_MAX,NOTA_MAX,DIARIO_MIN_LECTURA,PLAN_BAJO,operacionErrores,operacionLimpia,diarioLimpio,riesgoInicial,resultado,resultadoR,diarioStats} from '../diario.js';
import {volverAct} from './ctrl.js';

// Con signo (menos tipográfico); nada de «−0,00».
const sg=(v,d=2)=>{const x=Math.round(Math.abs(v)*10**d);return (x>0?(v>0?'+':'−'):'')+fmt(Math.abs(v),d)};
const eur=v=>fmt(v,2)+' €', eurS=v=>sg(v,2)+' €', rS=v=>sg(v,2)+' R';
const clase=v=>v>0?'up':v<0?'dn':'';
const MAX_FILAS=30;
const fechaTxt=f=>new Date(f+'T12:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'short',year:'numeric'});

// ---------- Cifras y gráfico ----------
function statsHTML(trades){
  const st=diarioStats(trades),T=t.diarioStat;
  if(!st.n)return '';
  const k=(l,v,c='')=>`<div><dt>${l}</dt><dd${c?` class="${c}"`:''}>${v}</dd></div>`;
  const lectura=st.n<DIARIO_MIN_LECTURA?t.diarioPocas(st.n):
    st.esperanza<=0?t.diarioLecPierde:
    st.planPct!==null&&st.planPct<PLAN_BAJO&&st.nConPlan>=3&&st.nSinPlan>=3&&st.rConPlan-st.rSinPlan>0?t.diarioLecPlan(fmt(st.rConPlan-st.rSinPlan,2)):
    st.planPct!==null&&st.planPct<PLAN_BAJO?t.diarioLecPlanBajo(fmt(st.planPct,0)):
    t.diarioLecGana(sg(st.esperanza,2),st.n);
  const ning=t.diarioNinguna,o=(v)=>v===null?ning:rS(v);
  const detalle=st.n>=DIARIO_MIN_LECTURA?`<p class="note">${t.diarioDetalle(o(st.gananciaMedia),o(st.perdidaMedia),rS(st.mejorR),rS(st.peorR))}</p>`+(st.motivoTop?`<p class="note">${t.diarioMotivoTop(t.diarioMotivos[st.motivoTop].toLowerCase())}</p>`:''):'';
  return `<section class="dia-stats" aria-labelledby="dia-cifras"><h2 id="dia-cifras">${t.diarioCifras}</h2>
  <dl class="simk">${k(T.rTotal,rS(st.rTotal),clase(st.rTotal))}${k(T.esperanza,rS(st.esperanza),clase(st.esperanza))}${k(T.acierto,fmt(st.acierto,0)+' %')}${k(T.n,String(st.n))}${k(T.racha,String(st.rachaPerdidas))}${k(T.plan,st.planPct===null?t.diarioSinDato:fmt(st.planPct,0)+' %')}</dl>
  <p class="cmpres" id="dia-lectura">${esc(lectura)}</p>${detalle}</section>${graficoHTML(st)}`;
}
// Barras de R por operación (las últimas 30, de más antigua a más reciente): las ganadoras suben desde el cero y las perdedoras bajan.
function graficoHTML(st){
  const Rs=st.serie.slice(-30),n=Rs.length;
  if(!n)return '';
  const W=360,H=170,pl=44,pr=8,pt=14,pb=14,max=Math.max(1,...Rs),min=Math.min(-1,...Rs);
  const y=v=>pt+(H-pt-pb)*(max-v)/(max-min),y0=y(0),paso=(W-pl-pr)/n,bw=Math.min(28,paso*0.7);
  const barras=Rs.map((v,i)=>{const x=pl+paso*i+(paso-bw)/2,ya=y(v);return `<rect class="${v<0?'dia-dn':'dia-up'}" x="${x.toFixed(1)}" y="${Math.min(y0,ya).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5,Math.abs(ya-y0)).toFixed(1)}"/>`}).join('');
  const lab=(v,yy)=>`<text class="dia-t" x="${pl-6}" y="${(yy+4).toFixed(1)}" text-anchor="end">${v}</text>`;
  const g=Rs.filter(v=>v>0).length,p=Rs.filter(v=>v<0).length;
  return `<figure class="chart dia-graf"><figcaption class="dia-cap">${t.diarioGrafTitulo}</figcaption>
  <svg class="svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t.diarioGrafAlt(n))}"><line class="dia-eje" x1="${pl}" x2="${W-pr}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}"/>${barras}${lab(sg(max,1)+' R',y(max))}${lab('0',y0)}${lab(sg(min,1)+' R',y(min))}</svg>
  <p class="note dia-resumen">${t.diarioGrafResumen(n,g,p,rS(Math.max(...Rs)),rS(Math.min(...Rs)))}</p></figure>`;
}

// ---------- Lista ----------
const lado=x=>t.diarioLados[x.lado].toLowerCase();
function filaHTML(x){
  const r=resultadoR(x),e=resultado(x),ab=x.salida==null;
  const sub=`${fechaTxt(x.fecha)} · ${lado(x)} · ${fmt(x.entrada,2)} → ${ab?'…':fmt(x.salida,2)}`;
  const der=ab?`<span class="dia-ab">${t.diarioAbierta}</span>`:`<strong class="${clase(r)}">${rS(r)}</strong><span>${eurS(e)}</span>`;
  const bt=ab?t.diarioCerrar:t.diarioEditar,aria=(ab?t.diarioCerrarAria:t.diarioEditarAria)(esc(x.activo));
  return `<li class="dia-row"><div class="dia-main"><b>${esc(x.activo)}</b><span>${esc(sub)}</span></div><div class="dia-r">${der}</div><button class="btn line" data-act="diaeditar" data-id="${esc(x.id)}"${ab?' data-cerrar="1"':''} aria-label="${aria}">${bt}</button></li>`;
}
const ordenadas=()=>S.diario.slice().sort((a,b)=>a.fecha<b.fecha?1:a.fecha>b.fecha?-1:b.mod-a.mod);
export function diarioHTML(){
  S.diario=diarioLimpio(S.diario);
  const l=ordenadas(),v=volverAct(),ver=ses.diarioTodas?l:l.slice(0,MAX_FILAS);
  return `<div class="lesson sim-view dia"><div class="lbar"><button class="x" data-act="${v.act}" aria-label="${v.x}">${icoX}</button><p class="kind">${t.herramientas}</p></div>
  <div class="qwrap"><h1 class="q">${t.diario}</h1><p class="note">${t.diarioNota}</p>
  ${l.length?statsHTML(l):`<p class="cmpres">${t.diarioVacio}</p>`}
  ${l.length?`<section class="dia-lista" aria-labelledby="dia-ops"><h2 id="dia-ops">${t.diarioLista}</h2><ul>${ver.map(filaHTML).join('')}</ul>${l.length>ver.length?`<button class="btn ghost" data-act="diamas">${t.diarioMas(l.length)}</button>`:''}</section>`:''}</div>
  <div><button class="btn primary" data-act="dianueva">${t.diarioNueva}</button></div></div>`;
}
// Fila de Herramientas.
export const diarioFilaHerr=()=>{
  const n=S.diario.length,ab=S.diario.filter(x=>x.salida==null).length;
  return `<div class="hoy-row"><div><b class="ft">${icoHerr.diario}${t.diario}</b><span>${n?t.diarioFilaN(n,ab):t.diarioExplica}</span></div><button class="btn line" data-act="diario" aria-label="${t.abrir}: ${t.diario}">${t.abrir}</button></div>`;
};

// ---------- Formulario ----------
const num2=v=>v==null?'':String(v).replace('.',',');
const nuevoId=()=>'d'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
export function diarioNuevo(){
  ses.diario={id:null,borrar:false,err:[],mod:0,d:{fecha:today(),activo:'',lado:'largo',entrada:'',stop:'',acciones:'',salida:'',comision:'',siguio:'',motivo:'',nota:''}};
}
// Abre una operación guardada; false si no existe.
export function diarioAbrir(id){
  const x=S.diario.find(o=>o.id===id);if(!x)return false;
  ses.diario={id,borrar:false,err:[],mod:x.mod,d:{fecha:x.fecha,activo:x.activo,lado:x.lado,entrada:num2(x.entrada),stop:num2(x.stop),acciones:num2(x.acciones),salida:num2(x.salida),comision:x.comision?num2(x.comision):'',siguio:x.plan.siguio===true?'si':x.plan.siguio===false?'no':'',motivo:x.plan.motivo||'',nota:x.nota}};
  return true;
}
const pn=s=>{s=String(s).trim();if(s==='')return null;const v=parseNum(s);return v===null?NaN:v};
// Operación (sin sanear) a partir de lo escrito en el formulario.
function leer(d){
  const salida=pn(d.salida),plan=d.siguio==='si'?{siguio:true}:d.siguio==='no'?{siguio:false,motivo:d.motivo||undefined}:{siguio:null};
  return {fecha:d.fecha,activo:d.activo,lado:d.lado,entrada:pn(d.entrada),stop:pn(d.stop),acciones:pn(d.acciones),salida,comision:String(d.comision).trim()===''?0:pn(d.comision),plan:salida===null?{siguio:null}:plan,nota:d.nota};
}
// Línea en directo: riesgo inicial y, con la salida, resultado en € y en R.
export function diarioVivo(){
  const x=leer(ses.diario.d);
  if(operacionErrores({...x,salida:null,comision:0}).length)return '';
  const r=t.diarioVivoRiesgo(eur(riesgoInicial(x)));
  if(x.salida==null||operacionErrores(x).length)return r;
  return `${r} · ${t.diarioVivoRes(eurS(resultado(x)),rS(resultadoR(x)))}`;
}
export function diarioCampo(k,v){
  const D=ses.diario;if(!D||!(k in D.d))return;
  D.d[k]=k==='activo'?v.slice(0,ACTIVO_MAX):k==='nota'?v.slice(0,NOTA_MAX):v;
  const o=document.getElementById('dVivo');if(o)o.textContent=diarioVivo();
  if(k==='salida'){const p=document.getElementById('dPlan');if(p)p.hidden=String(v).trim()===''}
}
const msg=(k,x)=>k==='ladoStop'?(x.lado==='largo'?t.diarioErr.ladoStopLargo:t.diarioErr.ladoStopCorto):t.diarioErr[k];
// Guarda la operación; devuelve true si se guardó. Si hay errores, quedan en ses.diario.err para pintarlos.
export function diarioGuardar(){
  const D=ses.diario;if(!D)return false;
  const x=leer(D.d),e=operacionErrores(x);
  if(e.length){D.err=e.map(k=>msg(k,x));return false}
  const o=operacionLimpia({...x,id:D.id||nuevoId(),mod:Date.now()});
  if(!o){D.err=[t.diarioErr.fecha];return false}
  S.diario=diarioLimpio([o,...S.diario.filter(y=>y.id!==o.id)]);
  save();return true;
}
// Primera pulsación: pide confirmar; segunda: borra y devuelve true.
export function diarioBorrar(){
  const D=ses.diario;if(!D||!D.id)return false;
  if(!D.borrar){D.borrar=true;return false}
  S.diario=S.diario.filter(y=>y.id!==D.id);save();return true;
}
const campo=(k,etq,extra='',ayuda='')=>`<label class="dia-f" for="d-${k}"><span>${etq}</span><input id="d-${k}" data-dia="${k}" value="${esc(ses.diario.d[k])}" ${extra}${ayuda?` aria-describedby="d-${k}-a"`:''}>${ayuda?`<small id="d-${k}-a">${ayuda}</small>`:''}</label>`;
const numC=k=>campo(k,t.diarioF[k],'type="text" inputmode="decimal" autocomplete="off"');
export function diarioFormHTML(){
  const D=ses.diario,d=D.d,F=t.diarioF,seg=(act,vals,act2,lbl)=>vals.map(v=>`<button type="button" class="btn line" data-act="${act}" data-v="${v}" aria-pressed="${act2===v}">${lbl[v]}</button>`).join('');
  const conSalida=String(d.salida).trim()!=='';
  const plan=`<fieldset class="dia-plan" id="dPlan"${conSalida?'':' hidden'}><legend>${F.plan}</legend><div class="conf">${seg('diaplan',['si','no'],d.siguio,t.diarioSiNo)}</div>${d.siguio==='no'?`<label class="dia-f" for="d-motivo"><span>${F.motivo}</span><select id="d-motivo" data-dia="motivo"><option value="">${t.diarioMotivoElige}</option>${MOTIVOS.map(m=>`<option value="${m}"${d.motivo===m?' selected':''}>${t.diarioMotivos[m]}</option>`).join('')}</select></label>`:''}</fieldset>`;
  const err=D.err.length?`<div class="dia-err" id="dErr" role="alert" tabindex="-1"><b>${t.diarioErrTitulo}</b><ul>${D.err.map(m=>`<li>${esc(m)}</li>`).join('')}</ul></div>`:'';
  const borrar=D.id?`<button class="btn ghost dia-borrar" data-act="diaborrar">${D.borrar?t.diarioBorrarConfirma:t.diarioBorrar}</button>`:'';
  return `<div class="lesson sim-view dia"><div class="lbar"><button class="x" data-act="diacancelar" aria-label="${t.diarioCancelar}">${icoX}</button><p class="kind">${t.diario}</p></div>
  <div class="qwrap"><h1 class="q">${D.id?t.diarioFormEditar:t.diarioFormNueva}</h1><p class="note">${t.diarioFormNota}</p>
  ${err}
  <form class="dia-form" id="dForm" novalidate>
  ${campo('fecha',F.fecha,'type="date" required')}
  ${campo('activo',F.activo,`type="text" maxlength="${ACTIVO_MAX}" autocomplete="off" required`,t.diarioActivoAyuda)}
  <div class="dia-g" role="group" aria-label="${t.diarioLado}"><div class="conf">${seg('dialado',LADOS,d.lado,t.diarioLados)}</div></div>
  <div class="dia-2">${numC('entrada')}${numC('stop')}${numC('acciones')}${campo('comision',F.comision,'type="text" inputmode="decimal" autocomplete="off"')}</div>
  ${campo('salida',F.salida,'type="text" inputmode="decimal" autocomplete="off"',t.diarioSalidaAyuda)}
  <p class="resumen" id="dVivo" aria-live="polite">${esc(diarioVivo())}</p>
  ${plan}
  <label class="dia-f" for="d-nota"><span>${F.nota}</span><textarea id="d-nota" data-dia="nota" rows="2" maxlength="${NOTA_MAX}" aria-describedby="d-nota-a">${esc(d.nota)}</textarea><small id="d-nota-a">${t.diarioNotaAyuda}</small></label>
  </form>${borrar}</div>
  <div class="row"><button class="btn line" data-act="diacancelar">${t.diarioCancelar}</button><button class="btn primary" data-act="diaguardar">${t.diarioGuardar}</button></div></div>`;
}
