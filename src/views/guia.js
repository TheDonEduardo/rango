// Guía de la unidad: unas pocas tarjetas de teoría (unit.guia = [{id, titulo, texto, figura?, ejemplo?, chart?}]).
// figura: diagrama anotado (ver figuras.js), para lo que se entiende mejor dibujado.
// Modos: «consulta» (desde el botón Guía del inicio o «Hoy») y «repaso» (desde una pregunta fallada; vuelve a la lección).
// La primera vez la teoría no sale sola: las tarjetas se intercalan en la lección, justo antes de la primera pregunta que las usa
// (`conTarjetas()`, paso «tarjeta» de la cola de la lección). Las tarjetas vistas (en la lección o aquí) se guardan en S.tarjetas.
import {tx} from '../util.js';
import {icoX} from '../icons.js';
import {candlesSVG,lineSVG} from '../charts.js';
import {figuraSVG} from '../figuras.js';
import {glos} from '../glosario.js';
import {UNITS} from '../content.js';
import {S,save,sumarRacha,sumarXp,esNovato} from '../state.js';
import {ses,toast} from '../ui.js';
import {today} from '../util.js';
import {avisarLogros} from './logros.js';
import {asegurarMisiones,cobrarMisiones,textoMisiones} from './misiones.js';
import {t} from '../textos.js';

// Abre la guía de una unidad en la tarjeta indicada. La tarjeta que se muestra cuenta como vista.
export function abrirGuia(unit,modo,{tarjeta=null}={}){
  const i=tarjeta?Math.max(0,unit.guia.findIndex(c=>c.id===tarjeta)):0;
  ses.guia={unit,i,modo,vistas:new Set([i]),ganado:false};
  if(!S.guias[unit.id]){S.guias[unit.id]=1;save()}
  guiaVista();
}
// Teoría leída: se han visto todas las tarjetas de la unidad (en la lección o en la guía; «Saltar» ya no existe). Da LEER_XP una sola
// vez por unidad (S.leidas[unidad] = fecha) y cuenta para la meta diaria y la racha como una lección.
export const LEER_XP=10;
export const guiaLeida=u=>!!S.leidas[u.id];
export const guiaSinLeer=u=>!!(u&&u.guia&&u.guia.length&&!S.leidas[u.id]);
// Marca una tarjeta como vista (S.tarjetas[unidad], sin guardar). Devuelve true si era nueva.
export function marcarTarjeta(unit,id){
  const v=S.tarjetas[unit.id]||(S.tarjetas[unit.id]=[]);
  if(v.includes(id))return false;
  v.push(id);return true;
}
const guiaCompleta=u=>!!(u.guia&&u.guia.length)&&u.guia.every(c=>(S.tarjetas[u.id]||[]).includes(c.id));
// Da el premio de la guía leída si ya se han visto todas las tarjetas y aún no se había dado. Una sola lógica para la guía y para la
// lección. Con `enLeccion`, no avisa: lo recoge el resultado (devuelve {xp, mis, xpAntes, dayAntes, racha} para sumarlo
// allí; `racha` es lo que devolvió sumarRacha(), que finish() reutiliza para no contar el día dos veces); si no, avisa con un toast. null si no toca nada.
export function premiarGuia(u,enLeccion){
  if(S.leidas[u.id]||!guiaCompleta(u))return null;
  const hoy=today(),xpAntes=S.xp,dayAntes=S.day===hoy?S.dayXp:0;
  const racha=sumarRacha();  // el día cuenta ya (si se cierra la pestaña a mitad de lección el XP no queda sin racha)
  const novato0=esNovato();  // antes de sumar XP y de crear misiones; finish() lo reutiliza (run.guia.novato0)
  asegurarMisiones(hoy);  // antes de sumar XP: las misiones de hoy parten de cero
  sumarXp(LEER_XP,hoy);S.leidas[u.id]=hoy;
  const mis=novato0?null:cobrarMisiones(hoy);  // «leer una guía» se calcula de S.leidas
  if(!enLeccion){
    const aviso=mis?t.avisoUnir(t.teoriaXP(LEER_XP),textoMisiones(mis)):t.teoriaXP(LEER_XP);
    if(!avisarLogros(aviso).length)toast(aviso);
  }
  return {xp:LEER_XP,mis,xpAntes,dayAntes,racha,novato0};
}
// La tarjeta que se está viendo en la guía cuenta como vista; con todas vistas, premio (una sola vez por unidad).
export function guiaVista(){
  const g=ses.guia;if(!g)return;
  g.vistas.add(g.i);
  const nueva=marcarTarjeta(g.unit,g.unit.guia[g.i].id);
  if(premiarGuia(g.unit,false))g.ganado=true;
  if(nueva||g.ganado)save();
}
export const guiasLeidas=()=>{const c=UNITS.filter(u=>u.guia&&u.guia.length);return {leidas:c.filter(u=>S.leidas[u.id]).length,total:c.length}};

// Tarjetas que se intercalan en una lección normal (ya barajada, `ex`): una antes del primer ejercicio que la enlaza (`ex.guia`) si aún no
// se ha visto; en la primera lección de la unidad, además, las que ningún ejercicio de la unidad enlaza, al principio y en su orden.
// Nada si la guía ya está leída. Devuelve la cola completa (tarjetas y ejercicios).
export function conTarjetas(L,ex){
  const u=L.unit;
  if(L.kind!=='lesson'||!u||!u.guia||!u.guia.length||S.leidas[u.id])return ex;
  const vistas=new Set(S.tarjetas[u.id]||[]),ids=new Set(u.guia.map(c=>c.id));
  const enlazadas=new Set(u.lessons.flatMap(l=>l.ex.map(e=>e.guia)).filter(Boolean));
  const paso=c=>({t:'tarjeta',id:`tarjeta:${u.id}/${c.id}`,tarjeta:c,unit:u});
  const puestas=new Set(),q=[];
  if(u.lessons[0].id===L.id)for(const c of u.guia)if(!vistas.has(c.id)&&!enlazadas.has(c.id)){puestas.add(c.id);q.push(paso(c))}
  for(const e of ex){
    if(e.guia&&ids.has(e.guia)&&!vistas.has(e.guia)&&!puestas.has(e.guia)){puestas.add(e.guia);q.push(paso(u.guia.find(c=>c.id===e.guia)))}
    q.push(e);
  }
  return q;
}

// Contenido de una tarjeta (título, texto, figura, ejemplo y gráfico): lo comparten la guía y el paso «tarjeta» de la lección.
export function tarjetaHTML(c){
  const sp=c.chart,graf=sp?`<figure class="chart">${sp.type==='line'?lineSVG(sp):candlesSVG(sp,null)}</figure>`:'';
  return `<h1 class="q">${tx(c.titulo)}</h1><p class="gtexto">${glos(tx(c.texto))}</p>${c.figura?`<figure class="chart gfig">${figuraSVG(c.figura)}</figure>`:''}
  ${c.ejemplo?`<div class="gej"><b>${t.ejemplo}</b><p>${glos(tx(c.ejemplo))}</p></div>`:''}${graf}`;
}

// «Pregúntaselo a una IA» y «¿Ves un error?»: dos enlaces discretos juntos, bajo la tarjeta o la explicación.
export const enlacesAyudaHTML=()=>`<div class="reportes"><button class="link reporte" data-act="preguntaia">${t.preguntaIA}</button><button class="link reporte" data-act="reportar">${t.verError}</button></div>`;

export function guiaHTML(){
  const g=ses.guia,u=g.unit,c=u.guia[g.i],n=u.guia.length,ultima=g.i===n-1;
  const fin=g.modo==='repaso'?t.volverLeccion:t.cerrar;
  const dirT=ses.guiaDir;ses.guiaDir=null;  // la tarjeta entra desde el lado al que se avanza (solo al pasar de tarjeta)
  return `<div class="lesson guia"><div class="lbar"><button class="x" data-act="guiafin" aria-label="${t.cerrarGuia}">${icoX}</button><div class="prog" role="progressbar" aria-label="${t.progresoGuia}" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="${g.i+1}"><i style="width:${(g.i+1)/n*100}%"></i></div></div>
  <div class="qwrap${dirT?' tarj-'+dirT:''}"><p class="kind">${t.guiaDe(u.title)} · ${g.modo==='repaso'?t.tarjetaPos(g.i+1,n):`${g.i+1} / ${n}`}</p>${tarjetaHTML(c)}${enlacesAyudaHTML()}</div>
  ${g.ganado&&ultima?`<p class="note gleida" role="status">${t.teoriaLeida(LEER_XP)}</p>`:''}<div class="row gnav">${g.i>0?`<button class="btn line" data-act="guiaprev">${t.anterior}</button>`:''}<button class="btn primary" data-act="${ultima?'guiafin':'guianext'}">${ultima?fin:t.siguiente}</button></div>${g.modo==='repaso'&&g.i>0?`<button class="btn ghost guiaini" data-act="guiainicio">${t.verDesdePrincipio}</button>`:''}</div>`;
}
