// Líneas arrastrables sobre un gráfico de velas (ratón, dedo, flechas del teclado o botones − / +).
// Las usan el ejercicio «plan» y la Operación de la semana: cada uno da su contexto con setPlanCtx.
import {fmt,esc} from './util.js';
import {$app} from './ui.js';
import {t} from './textos.js';

let getCtx=()=>null,drag=null;
// getter → {place, step, vals, after?} o null si ahora no hay líneas que mover.
export function setPlanCtx(getter){getCtx=getter}

export function fineHTML(place){
  return `<div class="pfine">${place.map(p=>`<div class="pf pl-${p.id}"><span>${esc(p.label)}</span><button data-act="pstep" data-id="${p.id}" data-d="-1" aria-label="${t.bajar(esc(p.label))}">−</button><button data-act="pstep" data-id="${p.id}" data-d="1" aria-label="${t.subir(esc(p.label))}">+</button></div>`).join('')}</div>`;
}
function planSet(g,v){
  const ctx=getCtx();if(!ctx)return;
  const svg=g.ownerSVGElement,d=svg.dataset,lo=+d.lo,hi=+d.hi;
  const st=ctx.step;v=Math.round(Math.min(hi,Math.max(lo,v))/st)*st;const dec=((String(st).split('.')[1]||'').length),f=Math.pow(10,dec);v=Math.round(v*f)/f;  // redondeo según los decimales del paso
  const id=g.dataset.id,p=ctx.place.find(q=>q.id===id);
  ctx.vals[id]=v;
  g.setAttribute('transform',`translate(0 ${(+d.top+(hi-v)/(hi-lo)*+d.ph).toFixed(1)})`);
  g.querySelector('.pt').textContent=p.label+' '+fmt(v);
  g.setAttribute('aria-valuenow',v);g.setAttribute('aria-valuetext',p.label+' '+fmt(v));
  // Zona entre techo y suelo (ejercicio «zone»).
  const z=svg.querySelector('.zona');
  if(z&&'top' in ctx.vals&&'bottom' in ctx.vals){
    const py=w=>+d.top+(hi-w)/(hi-lo)*+d.ph,a=py(ctx.vals.top),b=py(ctx.vals.bottom);
    z.setAttribute('y',Math.min(a,b).toFixed(1));z.setAttribute('height',Math.abs(b-a).toFixed(1));
  }
  if(ctx.after)ctx.after();
}
function planMove(e){
  const g=drag.g,svg=g.ownerSVGElement,d=svg.dataset,pt=svg.createSVGPoint();
  pt.x=e.clientX;pt.y=e.clientY;
  const m=svg.getScreenCTM();if(!m)return;
  const sy=pt.matrixTransform(m.inverse()).y;
  planSet(g,+d.hi-(sy-+d.top)/+d.ph*(+d.hi-+d.lo));
}
$app.addEventListener('pointerdown',e=>{
  const g=e.target.closest&&e.target.closest('.pl');
  if(!g||!getCtx())return;
  e.preventDefault();drag={g};g.classList.add('drag');
  try{g.setPointerCapture(e.pointerId)}catch(_){}
  planMove(e);
});
$app.addEventListener('pointermove',e=>{if(drag){e.preventDefault();planMove(e)}});
const endDrag=()=>{if(drag){drag.g.classList.remove('drag');drag=null}};
$app.addEventListener('pointerup',endDrag);$app.addEventListener('pointercancel',endDrag);
// Botones − / +: un paso al pulsar y, si se mantiene pulsado, repetición que acelera (400 ms de espera, luego de 140 a 35 ms).
// Con teclado (Enter o espacio) el clic llega con detail 0 y da un solo paso; el clic de un puntero ya lo gestionó pointerdown.
let rep=null;
function pasoBtn(b){
  const c=getCtx();if(!c)return false;
  const g=$app.querySelector(`.pl[data-id="${b.dataset.id}"]`);if(!g)return false;
  planSet(g,c.vals[b.dataset.id]+(+b.dataset.d)*c.step);return true;
}
function paraRep(){if(rep){clearTimeout(rep.t);rep=null}}
$app.addEventListener('pointerdown',e=>{
  const b=e.target.closest&&e.target.closest('[data-act=pstep]');
  if(!b||(e.button!=null&&e.button>0)||!pasoBtn(b))return;
  paraRep();
  const r=rep={t:0};
  const ciclo=d=>{r.t=setTimeout(()=>{if(rep!==r)return;if(!pasoBtn(b)){paraRep();return}ciclo(Math.max(35,d*.85))},d)};
  ciclo(400);
});
['pointerup','pointercancel','pointerleave','blur'].forEach(ev=>$app.addEventListener(ev,paraRep,true));
$app.addEventListener('contextmenu',e=>{if(e.target.closest&&e.target.closest('[data-act=pstep]'))e.preventDefault()});
$app.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('[data-act=pstep]');
  if(b&&e.detail===0)pasoBtn(b);
});
document.addEventListener('keydown',e=>{
  const pg=e.target.closest&&e.target.closest('.pl'),pc=pg&&getCtx();if(!pc)return;
  const k={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:10,PageDown:-10}[e.key];
  if(k){e.preventDefault();planSet(pg,pc.vals[pg.dataset.id]+k*pc.step)}
});
