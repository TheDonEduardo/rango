// Pantalla del glosario: todos los términos por orden alfabético, con buscador.
import {esc} from '../util.js';
import {icoX} from '../icons.js';
import {GLOSARIO} from '../content.js';
import {t} from '../textos.js';

const orden=()=>(GLOSARIO||[]).map((g,k)=>({g,k})).sort((a,b)=>a.g.termino.localeCompare(b.g.termino,'es',{sensitivity:'base'}));
const sinTildes=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
// Rango de una coincidencia (menor = antes): 0 el término (o una de sus palabras) empieza por el texto, 1 un alias (o una de sus palabras),
// 2 el término lo contiene, 3 un alias lo contiene, 4 la definición lo contiene (solo con 3 caracteres o más). null = no coincide.
const empieza=(s,f)=>s.startsWith(f)||s.split(/[^a-z0-9]+/).some(w=>w&&w.startsWith(f));
export function rangoGlosario(g,f){
  const term=sinTildes(g.termino),alias=(g.alias||[]).map(sinTildes);
  if(empieza(term,f))return 0;
  if(alias.some(a=>empieza(a,f)))return 1;
  if(term.includes(f))return 2;
  if(alias.some(a=>a.includes(f)))return 3;
  if(f.length>=3&&sinTildes(g.d).includes(f))return 4;
  return null;
}
export function listaGlosario(filtro=''){
  const f=sinTildes(filtro.trim());
  const items=orden().map(x=>({...x,r:f?rangoGlosario(x.g,f):0})).filter(x=>x.r!==null);
  if(f)items.sort((a,b)=>a.r-b.r);  // estable: dentro de cada rango se conserva el orden alfabético
  return items.length?`<dl class="glist">${items.map(({g})=>`<div><dt>${esc(g.termino)}</dt><dd>${esc(g.d)}</dd></div>`).join('')}</dl>`:`<p class="note">${t.glosarioNada(esc(filtro.trim()))}</p>`;
}
export function glosarioHTML(){
  return `<div class="lesson sim-view"><div class="lbar"><button class="x" data-act="glosvolver" aria-label="${t.volver}">${icoX}</button><p class="kind">${t.glosario}</p></div>
  <div class="qwrap"><h1 class="q">${t.glosarioTitulo}</h1>
  <label class="gbusca" for="glos-q"><span>${t.glosarioBuscar}</span><input id="glos-q" type="search" autocomplete="off"></label>
  <div id="glosLista" aria-live="polite">${listaGlosario()}</div></div>
  <div><button class="btn line" data-act="glosvolver">${t.volver}</button></div></div>`;
}
