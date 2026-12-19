// Vídeo explicativo de una unidad: modal accesible con el reproductor vertical (9:16). Vive en un contenedor propio colgado de <body>,
// fuera de #app (que se redibuja entera), así abrirlo y cerrarlo no toca la vista. Los MP4 se piden a videos.getrango.app (R2, streaming)
// solo al abrir; al cerrar se corta la descarga. Nunca bloquea nada: si falla, el modal lo dice y deja reintentar.
import {VIDEO_BASE} from './config.js';
import {$app,movimiento} from './ui.js';
import {icoX} from './icons.js';
import {esc} from './util.js';
import {t} from './textos.js';

// Toda unidad con lecciones tiene vídeo (lo garantiza npm test) salvo las de SIN_VIDEO, que aún esperan el suyo: se decide sin leer el
// mapa, que no se evalúa antes del primer pintado. El mapa (videos.js) se importa al abrir el modal. Al subir el vídeo de una de ellas,
// quítala de SIN_VIDEO y añádela al mapa (npm test lo exige en ambos lados).
export const SIN_VIDEO=['porque'];
export const tieneVideo=u=>!!(u&&u.lessons&&!SIN_VIDEO.includes(u.id));
let mapa=null;
const cargarMapa=()=>mapa||(mapa=import('./videos.js').then(m=>m.VIDEOS,e=>{mapa=null;throw e}));

let abierto=null;  // {el, video, opener, alTeclado, unidad}

const FOCO='button:not([disabled]),video[controls],[tabindex]:not([tabindex="-1"])';
const enfocables=m=>[...m.querySelectorAll(FOCO)].filter(e=>!e.hidden&&!e.closest('[hidden]'));

function cargar(v,u,m){
  const err=m.querySelector('.vid-err'),cuerpo=m.querySelector('.vid-cuerpo');
  err.hidden=true;cuerpo.hidden=false;
  if(typeof navigator!=='undefined'&&navigator.onLine===false){fallar(m);return}
  cargarMapa().then(V=>{
    if(!abierto||abierto.el!==m)return;
    if(!V[u.id]){fallar(m);return}
    v.src=VIDEO_BASE+V[u.id];
    const p=v.play();
    if(p&&p.catch)p.catch(()=>{});  // el navegador puede bloquear la reproducción automática: se quedan los controles
  }).catch(()=>fallar(m));  // sin conexión y sin caché el mapa no llega: mismo mensaje con «Reintentar»
}
function fallar(m){
  if(!abierto||abierto.el!==m)return;
  const v=abierto.video;
  v.pause();v.removeAttribute('src');v.load();
  m.querySelector('.vid-cuerpo').hidden=true;
  const e=m.querySelector('.vid-err');e.hidden=false;
  const b=e.querySelector('button');if(b)b.focus({preventScroll:true});
}

export function abrirVideo(unidad,opener){
  if(abierto||!tieneVideo(unidad))return false;
  const m=document.createElement('div');
  m.className='vid-fondo';
  const idT='vid-t-'+unidad.id;
  m.innerHTML=`<div class="vid-modal" role="dialog" aria-modal="true" aria-labelledby="${idT}"><div class="vid-cab"><h2 id="${idT}">${esc(t.videoTitulo(unidad.title))}</h2><button type="button" class="btn ghost vid-x" data-vid="cerrar" aria-label="${t.videoCerrarAria}">${icoX}<span>${t.videoCerrar}</span></button></div><div class="vid-cuerpo"><video controls playsinline preload="none" aria-label="${esc(t.videoAria(unidad.title))}"></video></div><div class="vid-err" role="alert" hidden><p>${t.videoError}</p><button type="button" class="btn line" data-vid="reintentar">${t.videoReintentar}</button></div></div>`;
  const video=m.querySelector('video');
  document.body.appendChild(m);
  if(movimiento())m.classList.add('entra');
  document.documentElement.classList.add('vid-abierto');
  $app.inert=true;
  abierto={el:m,video,opener,unidad,alTeclado:null};
  video.addEventListener('error',()=>fallar(m));
  m.addEventListener('click',e=>{
    if(e.target===m){cerrarVideo();return}
    const b=e.target.closest&&e.target.closest('[data-vid]');if(!b)return;
    if(b.dataset.vid==='cerrar')cerrarVideo();
    else if(b.dataset.vid==='reintentar'){cargar(video,unidad,m);video.focus({preventScroll:true})}
  });
  abierto.alTeclado=e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cerrarVideo();return}
    if(e.key!=='Tab')return;
    const f=enfocables(m);if(!f.length)return;
    const a=f[0],z=f[f.length-1],ya=document.activeElement;
    if(!m.contains(ya)){e.preventDefault();a.focus()}
    else if(e.shiftKey&&ya===a){e.preventDefault();z.focus()}
    else if(!e.shiftKey&&ya===z){e.preventDefault();a.focus()}
  };
  document.addEventListener('keydown',abierto.alTeclado,true);
  cargar(video,unidad,m);
  const x=m.querySelector('.vid-x');if(x&&!m.querySelector('.vid-err:not([hidden])'))x.focus({preventScroll:true});
  return true;
}

export function cerrarVideo(){
  if(!abierto)return false;
  const {el,video,opener,unidad,alTeclado}=abierto;
  abierto=null;
  document.removeEventListener('keydown',alTeclado,true);
  video.pause();video.removeAttribute('src');video.load();  // corta la descarga
  el.remove();
  document.documentElement.classList.remove('vid-abierto');
  $app.inert=false;
  // El botón que lo abrió puede haberse redibujado: se busca por unidad.
  const b=opener&&opener.isConnected?opener:$app.querySelector(`[data-act="video"][data-id="${CSS.escape(unidad.id)}"]`);
  if(b)b.focus({preventScroll:true});
  return true;
}
