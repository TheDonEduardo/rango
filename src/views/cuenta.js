// Pantalla de la cuenta (solo si config.js trae el proyecto de Supabase): acceso por código de un solo uso, estado y baja.
// La lógica (envío, código, CAPTCHA, cierre y baja) está en app.js; aquí solo se dibuja. Sin sesión: beneficio, correo, código;
// con sesión: correo, última sincronización, «Cerrar sesión» y «Borrar cuenta». El foco inicial lo pone `pintar` (app.js).
import {captchaActivo,captchaEspera} from '../captcha.js';
import {esc} from '../util.js';
import {icoX} from '../icons.js';
import {ses} from '../ui.js';
import {cuentaActiva,sesion,estadoCuenta} from '../sync.js';
import {situacionPlan,pagosActivos} from '../suscripcion.js';
import {suscResumen} from './plus.js';
import {t} from '../textos.js';

// El botón del plan según el ESTADO (no la existencia de la fila): con suscripción viva, gestionar; si no, ver planes;
// sin haber podido leer el servidor, nada que pulsar (no se ofrece pagar a ciegas).
function botonPlan(){
  const sit=situacionPlan(),off=ses.pagoEnCurso||ses.pagoConfirmando?' disabled':'';
  if(sit==='viva')return `<button class="btn line" data-act="portal"${off}>${t.suscGestionar}</button>`;
  if(sit==='desconocido')return '';
  return `<button class="btn line" data-act="plus"${off}>${t.suscVerPlanes}</button>`;
}
export function planHTML(pagos=pagosActivos()){
  if(!pagos)return '';
  return `<h2 class="sub">${t.suscTitulo}</h2><p class="note">${esc(suscResumen())}</p>
  <div class="row cuenta">${botonPlan()}</div>
  <p class="note" role="status" aria-live="polite">${ses.pagoConfirmando?t.suscConfirmando:ses.pagoEnCurso?t.suscRedirigiendo:esc(ses.pagoErr||'')}</p>`;
}
export function cuentaHTML(){
  if(!cuentaActiva())return '';
  const s=sesion();
  // CAPTCHA (solo con TURNSTILE_SITEKEY): el widget solo se monta si el usuario muestra intención (escribe el correo o pide el código; app.js).
  // Antes de eso no hay nada que esperar; después, los botones de envío esperan al token.
  const sinTk=captchaEspera();
  const cap=captchaActivo()?`<div id="cuenta-captcha" class="cuenta-captcha"></div>${sinTk?`<p class="note" id="cuenta-captcha-nota" role="status">${t.cuentaCaptchaEspera}</p>`:''}`:'';
  const priv=`<p class="note cuenta-priv">${t.cuentaPriv} <button class="link" data-act="privacidad">${t.privTitulo}</button></p>`;
  if(!s&&ses.cuenta&&ses.cuenta.email)return `<h1 class="q">${t.cuentaVistaTitulo}</h1><p class="note">${t.cuentaEnviado(esc(ses.cuenta.email))}</p>
  <p class="cuenta-aviso" id="cuenta-spam-aviso" role="note"><b>${t.cuentaSpamAviso}</b></p>
  <div class="row cuenta"><label class="cuenta-etq" for="cuenta-codigo">${t.cuentaCodigoEtq}</label><input type="text" id="cuenta-codigo" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="8" placeholder="000000" value="${esc(ses.cuenta.codigo||'')}" aria-describedby="cuenta-spam-aviso cuenta-msg"><button class="btn primary" data-act="cuentacodigo">${t.cuentaEntrar}</button></div>
  <p class="note cuenta-msg" id="cuenta-msg" role="status" aria-live="polite">${esc(ses.cuenta.error||'')}</p>
  <div class="row cuenta"><button class="btn ghost" data-act="cuentareenviar" id="cuenta-reenviar"${Date.now()<ses.cuenta.hasta?' disabled':sinTk?' aria-disabled="true" aria-describedby="cuenta-captcha-nota"':''}>${t.cuentaReenviar}</button><button class="btn ghost" data-act="cuentacambiar">${t.cuentaCambiarCorreo}</button></div>
  ${Date.now()<ses.cuenta.hasta?`<p class="note" id="cuenta-espera">${t.cuentaReenvioEn(Math.ceil((ses.cuenta.hasta-Date.now())/1000))}</p>`:''}${cap}${priv}`;
  if(!s)return `<h1 class="q" tabindex="-1">${t.cuentaVistaTitulo}</h1>${ses.cuentaMotivo?`<p class="cuenta-aviso" id="cuenta-motivo" role="status">${esc(ses.cuentaMotivo)}</p>`:''}<ul class="cuenta-ben">${t.cuentaBeneficios.map(x=>`<li>${x}</li>`).join('')}</ul><p class="intro">${t.cuentaBeneficio}</p>
  <div class="row cuenta"><label class="cuenta-etq" for="cuenta-email">${t.cuentaEmail}</label><input type="email" id="cuenta-email" autocomplete="email" inputmode="email" placeholder="${t.cuentaEmail}" value="${esc(ses.cuentaEmail||'')}" aria-describedby="cuenta-msg cuenta-spam"><label class="cuenta-edad"><input type="checkbox" id="cuenta-edad" aria-describedby="cuenta-msg"${ses.cuentaEdad?' checked':''}><span>${t.cuentaEdad}</span></label>
  <button class="btn primary" data-act="cuentaenviar"${sinTk?' aria-disabled="true" aria-describedby="cuenta-captcha-nota"':''}>${t.cuentaEnviar}</button></div>
  <p class="note cuenta-msg" id="cuenta-msg" role="status" aria-live="polite">${esc(ses.cuentaErr||'')}</p><p class="note" id="cuenta-spam">${t.cuentaSpam}</p>${cap}${priv}`;
  const h=estadoCuenta.ultima?estadoCuenta.ultima.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'}):null;
  // Plan de Rango Plus (solo con los pagos activos): estado según el servidor y la entrada a gestionarlo o a elegir plan.
  const plan=planHTML();
  return `<h1 class="q">${t.cuentaTitulo}</h1><p class="note">${t.cuentaConectado(esc(s.user.email))} ${estadoCuenta.error?t.cuentaError:h?t.cuentaSincronizado(h):t.cuentaPendiente}</p>${plan}
  <div class="row cuenta"><button class="btn line" data-act="cuentacerrar">${t.cuentaCerrar}</button><button class="btn ghost" data-act="cuentaborrar">${ses.borrarArm?t.cuentaBorrarConfirma:t.cuentaBorrar}</button></div>${priv}`;
}
export function cuentaVistaHTML(){
  return `<div class="lesson sim-view cuenta-vista"><div class="lbar"><button class="x" data-act="cuentavolver" aria-label="${t.volver}">${icoX}</button><p class="kind">${t.cuentaTitulo}</p></div>
  <div class="qwrap">${cuentaHTML()}</div></div>`;
}
// Resumen de una línea para Estadísticas, con la entrada a la pantalla de la cuenta.
export function cuentaResumenHTML(){
  if(!cuentaActiva())return '';
  const s=sesion();
  return `<h2 class="sub">${t.cuentaTitulo}</h2><p class="note">${s?t.cuentaConectado(esc(s.user.email)):t.cuentaResumenSin}</p><button class="btn line" data-act="cuenta">${s?t.cuentaVer:t.menuCuenta}</button>`;
}
