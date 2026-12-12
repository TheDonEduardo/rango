// Misiones diarias en la app: contexto de lo que es posible, cobro (XP) y el bloque compacto de «Hoy».
import {today,esc} from '../util.js';
import {UNITS,trackOf} from '../content.js';
import {S,sumarXp,srsDue,retoHoy,retoHecho,rapidaVisible,esNovato} from '../state.js';
import {asegurar,anotar,cobrar,estado,MISIONES_N} from '../misiones.js';
import {plusActivo,puedeGuia} from '../plus.js';
import {t} from '../textos.js';

// Qué misiones se pueden cumplir hoy para este usuario: una guía sin leer en su ruta (y ninguna leída hoy), un repaso pendiente,
// el reto de hoy sin hacer y al menos cinco preguntas hechas para la práctica rápida.
export function misionesCtx(hoy=today()){
  const leidaHoy=Object.values(S.leidas||{}).some(f=>f===hoy);
  return {
    guia:!leidaHoy&&UNITS.some(u=>trackOf(u)===S.track&&u.guia&&u.guia.length&&!S.leidas[u.id]&&(!plusActivo()||puedeGuia(u,S))),
    repaso:srsDue().length>0,
    reto:!!retoHoy()&&!retoHecho(),
    rapida:rapidaVisible(),
  };
}
// Crea las misiones de hoy si faltan (antes de que la actividad del día las toque, para que sus contadores partan de cero).
export function asegurarMisiones(hoy=today()){
  const M=S.misiones;
  if(esNovato()||(M&&M.fecha===hoy&&M.ids&&M.ids.length))return;  // un novato no tiene misiones (se crean al salir de ese modo)
  asegurar(S,hoy,misionesCtx(hoy));
}
export function anotarMision(clave,valor=1,modo='suma',hoy=today()){if(esNovato())return;asegurarMisiones(hoy);anotar(S,hoy,clave,valor,modo)}
// Cobra lo cumplido y suma su XP (cuenta para la meta y la racha como el resto). null si no hay nada nuevo. Quien llama guarda.
export function cobrarMisiones(hoy=today()){
  if(esNovato())return null;
  asegurarMisiones(hoy);
  const r=cobrar(S,hoy);
  if(!r.nuevas.length)return null;
  sumarXp(r.xp,hoy);
  return r;
}
export const textoMisiones=r=>t.misionAviso(r.nuevas.length,r.xp,r.todas);

// Bloque de «Hoy»: tres líneas con su barra mini y «2/3». Sin botones: es solo información.
export function misionesHTML(){
  // Pintar no muta S: las misiones de hoy se aseguran al arrancar, al volver al inicio y al terminar una lección; si aun así faltan,
  // se calculan sobre una copia que no se guarda.
  if(esNovato())return '';
  const hoy=today(),M=S.misiones,E=M&&M.fecha===hoy&&M.ids&&M.ids.length?S:Object.assign({},S);
  if(E!==S)asegurar(E,hoy,misionesCtx(hoy));
  const L=estado(E,hoy);if(!L.length)return '';
  const hechas=L.filter(m=>m.hecha).length;
  const filas=L.map(m=>{
    const x=t.misionTxt[m.id],p=Math.round(m.v/m.n*100);
    // Cumplida: vela verde (decorativa; el estado va en el texto «hecha») en vez de la barra. Pendiente: barra de progreso.
    const vela='<svg class="vela" viewBox="0 0 10 14" aria-hidden="true"><line x1="5" x2="5" y1="1" y2="13"/><rect x="2" y="4" width="6" height="6" rx="1.5"/></svg>';
    return `<li class="mision${m.hecha?' hecha':''}"><span class="mt">${m.hecha?vela:''}${esc(x)}</span><span class="mc">${m.hecha?t.misionHecha:t.misionProg(m.v,m.n)}</span>${m.hecha?'':`<span class="mb" aria-hidden="true"><i style="width:${p}%"></i></span>`}</li>`;
  }).join('');
  return `<div class="misiones" role="group" aria-label="${esc(t.misionesAria(hechas,L.length))}"><div class="mis-h"><b>${t.misionesTitulo}</b><span>${hechas===MISIONES_N?t.misionesTodas:t.misionesBono}</span></div><ul>${filas}</ul></div>`;
}
