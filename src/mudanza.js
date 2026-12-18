// Pantalla de mudanza de la web antigua (BETA_HOST): sustituye a la app. Sin dependencias de contenido ni de state.js (que carga
// units.json): lee el progreso crudo de localStorage y descarga la misma copia que «Descargar copia» (formato de exportar() en state.js).
import {t} from './textos.js';
import {DESTINO_URL} from './config.js';
import {KEY,today,esc} from './util.js';

// Estado guardado con algo hecho (lecciones, XP, diario, simuladores, casos o tarjetas), o null. Si lo guardado es ilegible pero hay un
// respaldo crudo (state.js lo guarda en rango.v1.respaldo[2]), devuelve {crudo} para poder descargarlo tal cual.
const lleno=v=>!!v&&typeof v==='object'&&(Array.isArray(v)?v.length>0:Object.keys(v).length>0);
export function progresoGuardado(){
  let crudo=null;
  try{crudo=localStorage.getItem(KEY)}catch(e){return null}
  if(crudo){
    try{
      const e=JSON.parse(crudo);
      if(e&&typeof e==='object'&&!Array.isArray(e))return (lleno(e.done)||(typeof e.xp==='number'&&e.xp>0)||['diario','sim','ramas','tarjetas'].some(k=>lleno(e[k])))?{crudo,estado:e}:null;
    }catch(x){}
  }
  // Ilegible (o no es un objeto): el primer respaldo conserva el texto original.
  for(const k of [KEY+'.respaldo',KEY+'.respaldo2']){
    let r=null;try{r=localStorage.getItem(k)}catch(e){}
    if(r)return {crudo:r,estado:null};
  }
  return null;
}
// Misma forma que exportar() de state.js; `v` es la versión con la que se guardó (leerCopia migra desde ella).
export const copiaDe=e=>JSON.stringify({app:'rango',v:e.v||1,fecha:today(),estado:e});
// Destino con la misma ruta de consulta y fragmento (?ruta=, utm_*, #…).
export const destino=(loc=location)=>DESTINO_URL+(loc.search||'')+(loc.hash||'');

function descargar(p){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([p.estado?copiaDe(p.estado):p.crudo],{type:'application/json'}));
  a.download=`rango-progreso-${today()}.json`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
export function mudanza($app){
  const p=progresoGuardado(),url=destino();
  if(!p)location.replace(url);
  $app.innerHTML=`<div class="mudanza-p" role="region" aria-label="${t.mudanzaAria}"><div class="mudanza-in"><h1>${t.mudanzaTitulo}</h1>${p?`<p>${t.mudanzaProgreso}</p>`:`<p>${t.mudanzaNota}</p>`}<div class="mudanza-acc">${p?`<button class="btn primary" id="descargar">${t.mudanzaDescargar}</button>`:''}<a class="btn ${p?'line':'primary'}" href="${esc(url)}" rel="noopener">${t.mudanzaIr}</a></div>${p?`<p class="mudanza-nota">${t.mudanzaRecuperar}</p>`:''}</div></div>`;
  const b=$app.querySelector('#descargar');
  if(b)b.addEventListener('click',()=>descargar(p));
}
