// Pantalla «Unidad completada»: sigue al resultado de la última pieza de una unidad (lección o examen). Vela grande con la precisión
// media de la unidad, lo trabajado (títulos de sus tarjetas de guía o, si faltan, de sus lecciones), cuánto de la ruta llevas
// (la barra crece con movimiento) y la siguiente unidad. Nada se guarda aquí: todo sale del progreso y del contenido.
import {esc,tx} from '../util.js';
import {glyph} from '../charts.js';
import {UNITS,FLAT,trackOf} from '../content.js';
import {S,statuses} from '../state.js';
import {ses,movimiento} from '../ui.js';
import {velasSuben} from './lesson.js';
import {t} from '../textos.js';
import {acceso} from '../acceso.js';

const completa=u=>FLAT.filter(l=>l.unit===u).every(l=>S.done[l.id]);
// Tres líneas de lo aprendido: títulos de la guía (repartidos si hay más de tres), completados con los de las lecciones si hacen falta.
export function aprendidoDe(u){
  const g=(u.guia||[]).map(c=>c.titulo).filter(Boolean);
  const gs=g.length>3?[g[0],g[Math.floor((g.length-1)/2)],g[g.length-1]]:g;
  const out=gs.slice();
  for(const l of u.lessons||[]){if(out.length>=3)break;if(l.title&&!out.includes(l.title))out.push(l.title)}
  return out.slice(0,3);
}
// Datos de la pantalla: unidad, precisión media, unidades completadas de su ruta y la siguiente unidad con su lección por abrir.
export function unidadFinDatos(id){
  const u=UNITS.find(x=>x.id===id);if(!u||!u.lessons||!u.lessons.length)return null;
  const ruta=UNITS.filter(x=>trackOf(x)===trackOf(u)&&x.lessons),hechas=ruta.filter(completa).length;
  const accs=u.lessons.map(l=>S.done[l.id]?S.done[l.id].acc:0),acc=accs.reduce((a,b)=>a+b,0)/accs.length;
  const st=statuses(),sigU=ruta.slice(ruta.indexOf(u)+1).find(x=>!completa(x)),sigL=sigU&&FLAT.find(l=>l.unit===sigU&&!S.done[l.id]);
  return {u,acc,hechas,total:ruta.length,sigU:sigL&&st[sigL.id]!=='locked'?sigU:null,sigL:sigL&&st[sigL.id]!=='locked'?sigL:null};
}
export function unidadFinHTML(){
  const r=ses.lastRes,D=r&&unidadFinDatos(r.unidad);
  if(!D)return `<div class="res"><div class="res-main"><h1>${t.unidadFinTitulo}</h1></div><div class="stack"><button class="btn primary" data-act="home">${t.volverInicio}</button></div></div>`;
  const {u,acc,hechas,total,sigU,sigL}=D,mov=movimiento(),p=Math.round(hechas/total*100),de=Math.round(Math.max(0,hechas-1)/total*100);
  // Demo (sin cuenta): si la unidad siguiente no está en la demo, la acción principal es crear la cuenta.
  const cierraDemo=!!sigU&&!acceso(sigL);
  const lineas=aprendidoDe(u).map(x=>`<li>${tx(x)}</li>`).join('');
  return `<div class="res unidadfin"><div class="res-main"><div class="res-top">${velasSuben()}${glyph('done',acc,96,124)}<div><h1>${t.unidadFinTitulo}</h1><p>${esc(u.title)}</p><p class="ufin-acc">${t.unidadFinVela(Math.round(acc*100))}</p></div></div>
  <div class="ufin-lo"><h2 class="sub">${t.unidadFinAprendido}</h2><ul class="dom">${lineas}</ul></div>
  <div class="ufin-ruta"><div class="ufin-h"><span>${esc(t.rutas[trackOf(u)])}</span><b>${t.unidadProgreso(hechas,total)}</b></div><div class="bar ufin-bar" role="progressbar" aria-label="${t.unidadProgresoAria(hechas,total)}" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${hechas}"><i style="width:${p}%${mov?`;--de:${de}%`:''}"></i></div></div></div>
  ${cierraDemo?`<p class="note ufin-demo">${t.demoFinNota(esc(sigU.title))}</p>`:''}<div class="stack">${cierraDemo?`<button class="btn primary" data-act="cuenta">${t.demoCrear}</button>`:sigU?`<button class="btn primary" data-act="unidadsig" data-id="${esc(sigL.id)}">${t.unidadSig(esc(sigU.title))}</button>`:`<button class="btn primary" data-act="home">${t.volverInicio}</button>`}<button class="btn line" data-act="compartir">${t.compartir}</button>${sigU||cierraDemo?`<button class="btn ghost" data-act="home">${t.volverInicio}</button>`:''}</div></div>`;
}
