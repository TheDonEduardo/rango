// Retar a un amigo sin cuentas: el enlace lleva solo la semana ISO, el XP semanal y la racha («2026-W50.180.5»). Puro.
import {semanaIso} from './util.js';
export const RETO_XP_MAX=20000, RETO_RACHA_MAX=3650;
const CODIGO=/^(\d{4})-W(\d{2})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,3})$/;
export const retoLimpio=v=>{
  if(!v||typeof v!=='object'||Array.isArray(v))return null;
  const {semana,xp,racha}=v,m=typeof semana==='string'&&/^(\d{4})-W(\d{2})$/.exec(semana);
  if(!m||+m[2]<1||+m[2]>53||!Number.isInteger(xp)||xp<0||xp>RETO_XP_MAX||!Number.isInteger(racha)||racha<0||racha>RETO_RACHA_MAX)return null;
  return {semana,xp,racha};
};
// Código para el enlace (sin codificar): semana.xp.racha, con los números acotados.
export const codigoReto=(semana,xp,racha)=>`${semana}.${Math.min(RETO_XP_MAX,Math.max(0,Math.round(xp)||0))}.${Math.min(RETO_RACHA_MAX,Math.max(0,Math.round(racha)||0))}`;
export const enlaceReto=(base,semana,xp,racha)=>base+'?reto='+encodeURIComponent(codigoReto(semana,xp,racha))+'&utm_source=compartir&utm_medium=social&utm_campaign=reto';  // los utm_* solo sirven para medir de dónde llegan; la app los quita de la dirección
// Valida el código recibido: forma exacta, semana ISO igual a la actual o a la anterior, XP y racha en rango. Devuelve {semana,xp,racha} o null.
export function leerReto(texto,base=new Date()){
  if(typeof texto!=='string'||texto.length>40)return null;
  const m=CODIGO.exec(texto);if(!m)return null;
  const ant=new Date(base.getFullYear(),base.getMonth(),base.getDate()-7);
  const r=retoLimpio({semana:m[1]+'-W'+m[2],xp:+m[3],racha:+m[4]});
  return r&&(r.semana===semanaIso(base)||r.semana===semanaIso(ant))?r:null;
}
