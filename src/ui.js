// Piezas compartidas de la interfaz: contenedor, aviso breve y estado de la sesión (lo que no se guarda).
export const $app=document.getElementById('app'), $toast=document.getElementById('toast');
// ¿Se puede animar? No con «reducir movimiento» ni donde no hay matchMedia (los tests de Node): ahí todo es como antes, sin movimiento.
export const movimiento=()=>typeof matchMedia==='function'&&!matchMedia('(prefers-reduced-motion:reduce)').matches;
let toastT=0,toastO=0;
export function toast(msg){
  clearTimeout(toastT);clearTimeout(toastO);
  $toast.textContent=msg;$toast.className='toast';$toast.hidden=false;
  // Más tiempo para los avisos largos (unos 60 ms por carácter, mínimo 2,4 s). Con movimiento, sale con un fundido de 200 ms.
  toastT=setTimeout(()=>{
    if(!movimiento()){$toast.hidden=true;return}
    $toast.className='toast sale';toastO=setTimeout(()=>{$toast.hidden=true;$toast.className='toast'},200);
  },Math.max(2400,msg.length*60));
}
// Quita el aviso al momento (p. ej. «Cargando el contenido…» al abrir la lección que ya está lista).
export function ocultarToast(){clearTimeout(toastT);clearTimeout(toastO);$toast.hidden=true;$toast.className='toast'}
// view: pantalla actual · run: lección en curso · lastRes: resultado que se muestra · homeY: scroll del inicio
// goCur: al volver, centrar la lección actual · abiertas: unidades completadas desplegadas · simDraft: plan en edición · rama: caso ramificado en curso (nodo, camino, estado)
export const ses={view:'home',cuenta:null,captcha:'',captchaQuiere:false,captchaPend:'',run:null,lastRes:null,homeY:0,goCur:false,resetArm:false,installEvt:null,abiertas:new Set(),simDraft:null,guia:null,copia:null,glosDesde:null,herrDesde:false,rapida:null,rama:null,diario:null,
  // Movimiento: vista ya dibujada (para animar solo los cambios de pantalla), ya pintado el inicio en esta sesión, lo que el inicio
  // debe animar al volver de una lección ({xpDe, hecho}) y la unidad que se acaba de desplegar.
  hoyMas:false,objMas:false,reqId:0,pintada:null,inicioVisto:false,anim:null,rachaPulso:false,unidadNueva:null,guiaDir:null};
// Región aria-live persistente (fuera de #app, que se redibuja entera): los lectores de pantalla anuncian su texto al cambiar.
const $anuncio=document.createElement?document.createElement('div'):null;
if($anuncio&&document.body){$anuncio.className='sr-only';$anuncio.setAttribute('role','status');$anuncio.setAttribute('aria-live','polite');document.body.appendChild($anuncio)}
export function anunciar(msg){if($anuncio){$anuncio.textContent='';setTimeout(()=>{$anuncio.textContent=msg},50)}}
// Activa o desactiva «Comprobar» sin redibujar (no se pierde el foco).
export function setCheck(on){const c=$app.querySelector('[data-act=check]');if(c)c.disabled=!on;const g=$app.querySelector('.conf');if(g){g.classList.toggle('off',!on);if(on)g.removeAttribute('inert');else g.setAttribute('inert','')}}
