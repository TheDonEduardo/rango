// CAPTCHA de Cloudflare Turnstile para pedir el código de acceso (ver docs/persistencia.md). Solo actúa si config.js trae
// TURNSTILE_SITEKEY; sin ella, nada se carga y el flujo es el de siempre. El script de Cloudflare se inserta desde aquí
// (no en línea) y solo cuando el usuario muestra intención (escribe su correo o pide un código; app.js llama a montarCaptcha),
// nunca al abrir la pantalla: hasta entonces no se pide nada a challenges.cloudflare.com (privacidad). El token vive en `ses`, nunca en `S`.
import {TURNSTILE_SITEKEY} from './config.js';
import {ses} from './ui.js';

let clave=TURNSTILE_SITEKEY;
export const captchaActivo=()=>!!clave;
export const ponerClaveCaptcha=k=>{clave=k};  // solo para los tests: no dependen de la clave de config.js
const SCRIPT='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const INTENTOS=5,BASE=3000;  // reintentos de carga y de reinicio: espera creciente 3 s, 6 s, 12 s…
let promesa=null,widget=null,contActual=null,tCarga=0,tReinicio=0,errores=0;
// Hay intención y aún no hay token: los botones de envío esperan.
export const captchaEspera=()=>captchaActivo()&&!!ses.captchaQuiere&&!ses.captcha;
export const hayWidget=()=>widget!=null;
function cargar(){
  if(window.turnstile)return Promise.resolve(window.turnstile);
  if(!promesa)promesa=new Promise((ok,mal)=>{
    const s=document.createElement('script');s.src=SCRIPT;s.async=true;s.defer=true;
    s.onload=()=>window.turnstile?ok(window.turnstile):(promesa=null,s.remove(),mal(new Error('turnstile')));
    s.onerror=()=>{promesa=null;s.remove();mal(new Error('turnstile'))};
    document.head.appendChild(s);
  });
  return promesa;
}
function quitarWidget(){
  clearTimeout(tReinicio);
  if(widget!=null&&window.turnstile){try{window.turnstile.remove(widget)}catch(e){}}
  widget=null;
}
// Dibuja el widget en `cont`. `alCambiar(estado)`: 'listo' (hay token en ses.captcha), 'caducado', 'error' (se reintenta solo)
// o 'fallo' (se agotaron los reintentos: el usuario puede volver a pulsar para empezar de nuevo).
export function montarCaptcha(cont,alCambiar,n=0){
  if(!captchaActivo()||!cont||cont.dataset.montado)return;
  cont.dataset.montado='1';contActual=cont;
  if(n===0){errores=0;clearTimeout(tCarga)}
  const habia=widget!=null||!!ses.captcha;
  quitarWidget();ses.captcha='';
  if(habia)alCambiar('caducado');
  cargar().then(ts=>{
    if(!cont.isConnected||contActual!==cont)return;
    quitarWidget();
    widget=ts.render(cont,{
      sitekey:clave,language:'es',appearance:'interaction-only',
      theme:typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light',
      callback:tk=>{errores=0;ses.captcha=tk;alCambiar('listo')},
      'expired-callback':()=>{ses.captcha='';alCambiar('caducado')},
      'error-callback':()=>{
        ses.captcha='';
        if(errores>=INTENTOS){quitarWidget();delete cont.dataset.montado;alCambiar('fallo');return}
        alCambiar('error');
        clearTimeout(tReinicio);tReinicio=setTimeout(()=>{if(widget!=null&&cont.isConnected&&window.turnstile){try{window.turnstile.reset(widget)}catch(e){}}},BASE*2**errores);
        errores++;
      },
    });
  },()=>{
    if(!cont.isConnected||contActual!==cont)return;  // pantalla ya cambiada: ni avisos ni reintentos
    delete cont.dataset.montado;
    if(n+1>=INTENTOS){alCambiar('fallo');return}
    alCambiar('error');
    clearTimeout(tCarga);
    tCarga=setTimeout(()=>{if(cont.isConnected&&contActual===cont&&widget==null)montarCaptcha(cont,alCambiar,n+1)},BASE*2**n);
  });
}
// Al salir de la pantalla: sin widget, sin reintentos pendientes y sin token.
export function quitarCaptcha(){
  clearTimeout(tCarga);quitarWidget();
  if(contActual)delete contActual.dataset.montado;
  contActual=null;errores=0;ses.captcha='';
}
// Tras usar el token (de un solo uso) o ante un fallo: se descarta y se pide otro.
export function reiniciarCaptcha(){
  ses.captcha='';
  if(widget!=null&&window.turnstile){try{window.turnstile.reset(widget)}catch(e){}}
}
