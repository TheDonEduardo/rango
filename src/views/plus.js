// Rango Plus: qué incluye, qué sigue gratis y el precio. Sin pagos activos no cobra: lleva a la lista de espera o dice «Muy pronto».
// Con pagos activos (PAGOS=true o localhost; ver config.js y docs/pagos.md) cada plan lleva su botón, que abre el pago de Stripe.
import {esc} from '../util.js';
import {icoX} from '../icons.js';
import {LISTA_ESPERA,FUNDADORES} from '../config.js';
import {suscripcion,suscripcionLeida,situacionPlan,puedePrueba,pagosActivos} from '../suscripcion.js';
import {tienePlus} from '../acceso.js';
import {ses} from '../ui.js';
import {t} from '../textos.js';

// Fecha larga en español de una marca de tiempo ISO.
export const fechaLarga=iso=>new Date(iso).toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric'});
// Resumen del plan para la cuenta y la vista de planes.
// `leyo`: ya se leyó el servidor en esta sesión; sin eso y sin fila, «no hemos podido comprobar tu plan» (no «no tienes suscripción»).
export function suscResumen(f=suscripcion(),leyo=suscripcionLeida()){
  const sit=situacionPlan(f,leyo);
  if(sit==='desconocido')return t.suscOffline;
  if(!f||!tienePlus(f))return sit==='viva'?t.suscProblemaPago:t.suscSin;
  return t.suscEstado(f.precio?t.suscNombre[f.precio]:'',f.estado,f.fin_periodo?fechaLarga(f.fin_periodo):'',f.cancela_al_final);
}
export function plusHTML(pagos=pagosActivos()){
  const lista=a=>`<ul class="plus-l">${a.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`;
  const cab=`<div class="lesson sim-view"><div class="lbar"><button class="x" data-act="plusvolver" aria-label="${t.volver}">${icoX}</button><p class="kind">${t.plusSub}</p></div>
  <div class="qwrap"><h1 class="q">${t.plusTitulo}</h1><p class="note">${t.plusIntro}</p>
  <section class="plus-s" aria-label="${t.plusIncluyeTit}"><h2>${t.plusIncluyeTit}</h2>${lista(t.plusIncluye)}</section>
  <section class="plus-s" aria-label="${t.plusGratisTit}"><h2>${t.plusGratisTit}</h2>${lista(t.plusGratis)}</section>`;
  if(!pagos){
    const boton=LISTA_ESPERA?`<a class="btn primary plus-btn" href="${esc(LISTA_ESPERA)}" target="_blank" rel="noopener">${t.plusBoton}</a>`:`<button class="btn primary" disabled>${t.plusPronto}</button>`;
    return `${cab}
  <section class="plus-s" aria-label="${t.plusPrecioTit}"><h2>${t.plusPrecioTit}</h2>
  <div class="plus-plan dest"><b>${t.plusAnual}</b><span class="plus-p">${t.plusAnualPrecio}</span><span class="plus-n">${t.plusAnualNota}</span></div>
  <div class="plus-plan"><b>${t.plusMensual}</b><span class="plus-p">${t.plusMensualPrecio}</span><span class="plus-n">${t.plusMensualNota}</span></div></section>
  <p class="note">${t.plusNota}</p></div>
  <div>${boton}<button class="btn line" data-act="plusvolver">${t.volver}</button></div></div>`;
  }
  // Con pagos: ya suscrito, el estado y la gestión; si no, los planes (el anual destacado, único botón principal).
  const f=suscripcion(),sit=situacionPlan(),espera=!!ses.pagoConfirmando;
  const volver=`<div><button class="btn line" data-act="plusvolver">${t.volver}</button></div></div>`;
  if(!espera&&(tienePlus()||sit==='viva'))return `${cab}
  <section class="plus-s" aria-label="${t.suscTitulo}"><h2>${t.suscTitulo}</h2><p class="note" role="status">${esc(suscResumen())}</p></section></div>
  <div><button class="btn primary" data-act="portal"${ses.pagoEnCurso?' disabled':''}>${t.suscGestionar}</button><button class="btn line" data-act="plusvolver">${t.volver}</button></div></div>`;
  // Sin poder leer el servidor, o con el pago aún sin confirmar, no se ofrece pagar (se arriesga una doble suscripción).
  if(!espera&&(sit==='desconocido'||ses.pagoSinConfirmar))return `${cab}
  <section class="plus-s" aria-label="${t.suscTitulo}"><h2>${t.suscTitulo}</h2><p class="note" role="status">${ses.pagoSinConfirmar?t.suscSinConfirmar:t.suscOffline}</p></section></div>
  ${volver}`;
  const nopagar=ses.pagoEnCurso||espera,prueba=puedePrueba(f);
  const plan=(clase,nombre,precio,nota,id,txt,prim)=>`<div class="plus-plan${clase}"><b>${nombre}</b><span class="plus-p">${precio}</span><span class="plus-n">${nota}</span><button class="btn ${prim?'primary':'line'}" data-act="pagar" data-plan="${id}"${nopagar?' disabled':''}>${txt}</button></div>`;
  return `${cab}
  <section class="plus-s" aria-label="${t.suscPlanesTit}"><h2>${t.suscPlanesTit}</h2>
  ${plan(' dest',t.plusAnual,t.plusAnualPrecio,prueba?t.plusAnualNota:t.plusAnualNotaSin,'anual',prueba?t.suscElegirAnual:t.suscElegirAnualSin,true)}
  ${FUNDADORES?plan('',t.suscFundadores,t.suscFundadoresPrecio,t.suscFundadoresNota,'fundadores',t.suscElegirFundadores,false):''}
  ${plan('',t.plusMensual,t.plusMensualPrecio,t.plusMensualNota,'mensual',t.suscElegirMensual,false)}
  <p class="note" id="pago-msg" role="status" aria-live="polite">${espera?t.suscConfirmando:ses.pagoEnCurso?t.suscRedirigiendo:esc(ses.pagoErr||'')}</p></section>
  <p class="note">${t.suscCobro}</p></div>
  ${volver}`;
}
