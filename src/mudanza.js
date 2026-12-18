// Pantalla de mudanza de la web antigua (BETA_HOST): sustituye a la app. Sin dependencias de contenido ni de state.js (que carga
// units.json): lee el progreso crudo de localStorage y descarga la misma copia que «Descargar copia» (formato de exportar() en state.js).
import {t} from './textos.js';
import {DESTINO_URL} from './config.js';
import {KEY,today} from './util.js';

// Estado guardado con algo hecho (lecciones o XP), o null.
export function progresoGuardado(){
  try{
    const crudo=localStorage.getItem(KEY);if(!crudo)return null;
    const e=JSON.parse(crudo);
    if(!e||typeof e!=='object'||Array.isArray(e))return null;
    const hecho=(e.done&&typeof e.done==='object'&&Object.keys(e.done).length>0)||(typeof e.xp==='number'&&e.xp>0);
    return hecho?{crudo,estado:e}:null;
  }catch(e){return null}
}
// Misma forma que exportar() de state.js; `v` es la versión con la que se guardó (leerCopia migra desde ella).
export const copiaDe=e=>JSON.stringify({app:'rango',v:e.v||1,fecha:today(),estado:e});
// Destino con la misma ruta de consulta y fragmento (?ruta=, utm_*, #…).
export const destino=(loc=location)=>DESTINO_URL+(loc.search||'')+(loc.hash||'');

function descargar(e){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([copiaDe(e)],{type:'application/json'}));
  a.download=`rango-progreso-${today()}.json`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
export function mudanza($app){
  const p=progresoGuardado(),url=destino();
  if(!p)location.replace(url);
  $app.innerHTML=`<div class="mudanza-p" role="region" aria-label="${t.mudanzaAria}"><div class="mudanza-in"><h1>${t.mudanzaTitulo}</h1>${p?`<p>${t.mudanzaProgreso}</p>`:`<p>${t.mudanzaNota}</p>`}<div class="mudanza-acc">${p?`<button class="btn primary" id="descargar">${t.mudanzaDescargar}</button>`:''}<a class="btn ${p?'line':'primary'}" href="${url}" rel="noopener">${t.mudanzaIr}</a></div>${p?`<p class="mudanza-nota">${t.mudanzaRecuperar}</p>`:''}</div></div>`;
  const b=$app.querySelector('#descargar');
  if(b)b.addEventListener('click',()=>descargar(p.estado));
}
