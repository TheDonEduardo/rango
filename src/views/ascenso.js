// Rangos por XP total: tira de velas (una por rango), sección «Tu rango» de Estadísticas y pantalla «Ascenso» que sigue al resultado
// de la lección que cruza un umbral. Todo sale de S.xp, S.rango y rangos.js; nada se guarda aquí.
import {esc} from '../util.js';
import {S} from '../state.js';
import {ses,movimiento} from '../ui.js';
import {RANGOS,rangoDe} from '../rangos.js';
import {t} from '../textos.js';

// Índice mostrado: el más alto alcanzado (S.rango) o el que da el XP si fuese mayor (p. ej. tras sincronizar).
export const rangoIndice=()=>Math.max(S.rango||0,rangoDe(S.xp).i);
// Una vela por rango: alcanzados en verde (cuerpo cada vez más alto), el actual en ámbar y los siguientes en doji gris.
export function rangosVelasHTML(i){
  const n=RANGOS.length,W=22,H=48,cols=RANGOS.map((r,k)=>{
    const x=k*W+W/2,est=k<i?'hecho':k===i?'actual':'falta',alto=est==="falta"?2:12+Math.round(k/(n-1)*24),y=H-8-alto;
    return `<g class="rg-${est}"><line x1="${x}" x2="${x}" y1="${Math.max(4,y-6)}" y2="${H-2}"/><rect x="${x-6}" y="${y}" width="12" height="${alto}" rx="2.5"/></g>`;
  }).join('');
  return `<svg class="rg-velas" viewBox="0 0 ${n*W} ${H}" role="img" aria-label="${esc(t.rangoAria(t.rangos[RANGOS[i].id],i+1,n))}">${cols}</svg>`;
}
// «Tu rango» en Estadísticas: nombre, velas, barra hasta el siguiente y lo que falta.
export function rangoSeccionHTML(){
  const i=rangoIndice(),R=rangoDe(S.xp),nombre=t.rangos[RANGOS[i].id],sig=RANGOS[i+1];
  const pct=sig?Math.max(0,Math.min(100,Math.floor((S.xp-RANGOS[i].xp)/(sig.xp-RANGOS[i].xp)*100))):100;
  return `<h2 class="sub">${t.rangoTitulo}</h2><p class="rg-nom"><b>${esc(nombre)}</b></p>${rangosVelasHTML(i)}
  <div class="bar rg-bar" role="progressbar" aria-label="${esc(t.rangoBarra(nombre))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
  <p class="note">${sig?t.rangoFalta(Math.max(0,sig.xp-S.xp),esc(t.rangos[sig.id])):t.rangoMax}</p>`;
}
// Pantalla de ascenso: vela grande que crece de doji a vela verde (solo con movimiento), el nombre nuevo y el siguiente umbral.
export function ascensoHTML(){
  const r=ses.lastRes,A=r&&r.ascenso;
  if(!A)return `<div class="res"><div class="res-main"><h1>${t.rangoTitulo}</h1></div><div class="stack"><button class="btn primary" data-act="home">${t.volverInicio}</button></div></div>`;
  const nombre=t.rangos[RANGOS[A.a].id],sig=RANGOS[A.a+1],mov=movimiento();
  const vela=`<svg class="glyph asc-vela${mov?' crece':''}" viewBox="0 0 56 72" width="96" height="124" aria-hidden="true"><line x1="28" x2="28" y1="4" y2="68"/><rect x="9" y="10" width="38" height="52" rx="6"/></svg>`;
  return `<div class="res ascenso"><div class="res-main"><div class="res-top">${vela}<div><h1>${esc(t.ascensoTitulo(nombre))}</h1><p>${sig?esc(t.ascensoSig(t.rangos[sig.id],sig.xp)):t.ascensoUltimo}</p></div></div>
  ${rangosVelasHTML(A.a)}</div>
  <div class="stack"><button class="btn primary" data-act="ascensoseguir">${t.ascensoCont}</button><button class="btn line" data-act="compartir">${t.compartir}</button></div></div>`;
}
