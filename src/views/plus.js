// Rango Plus: qué incluye, qué sigue gratis y el precio. De momento no cobra: lleva a la lista de espera o dice «Muy pronto».
import {esc} from '../util.js';
import {icoX} from '../icons.js';
import {LISTA_ESPERA} from '../config.js';
import {t} from '../textos.js';

export function plusHTML(){
  const lista=a=>`<ul class="plus-l">${a.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`;
  const boton=LISTA_ESPERA?`<a class="btn primary plus-btn" href="${esc(LISTA_ESPERA)}" target="_blank" rel="noopener">${t.plusBoton}</a>`:`<button class="btn primary" disabled>${t.plusPronto}</button>`;
  return `<div class="lesson sim-view"><div class="lbar"><button class="x" data-act="plusvolver" aria-label="${t.volver}">${icoX}</button><p class="kind">${t.plusSub}</p></div>
  <div class="qwrap"><h1 class="q">${t.plusTitulo}</h1><p class="note">${t.plusIntro}</p>
  <section class="plus-s" aria-label="${t.plusIncluyeTit}"><h2>${t.plusIncluyeTit}</h2>${lista(t.plusIncluye)}</section>
  <section class="plus-s" aria-label="${t.plusGratisTit}"><h2>${t.plusGratisTit}</h2>${lista(t.plusGratis)}</section>
  <section class="plus-s" aria-label="${t.plusPrecioTit}"><h2>${t.plusPrecioTit}</h2>
  <div class="plus-plan dest"><b>${t.plusAnual}</b><span class="plus-p">${t.plusAnualPrecio}</span><span class="plus-n">${t.plusAnualNota}</span></div>
  <div class="plus-plan"><b>${t.plusMensual}</b><span class="plus-p">${t.plusMensualPrecio}</span><span class="plus-n">${t.plusMensualNota}</span></div></section>
  <p class="note">${t.plusNota}</p></div>
  <div>${boton}<button class="btn line" data-act="plusvolver">${t.volver}</button></div></div>`;
}
