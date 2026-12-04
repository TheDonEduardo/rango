// Semana de actividad: siete mini velas (de lunes a domingo), una por día. Altura = XP del día; verde si cumplió la meta,
// contorno si practicó sin llegar, doji gris si no practicó. El día de hoy va marcado. Datos de S.diasXp (semanaXp en state.js).
import {S,semanaXp} from '../state.js';
import {t} from '../textos.js';

// Resumen de la semana: XP total y días con práctica.
export const semanaResumen=(dias=semanaXp())=>({xp:dias.reduce((a,d)=>a+d.xp,0),dias:dias.filter(d=>d.xp>0).length});

// mini: versión sin letras ni texto (para «Hoy»). crece: la vela de hoy crece al aparecer (solo con movimiento, lo decide quien llama).
export function semanaHTML({mini=false,crece=false}={}){
  const dias=semanaXp(),r=semanaResumen(dias),ref=Math.max(S.meta,...dias.map(d=>d.xp));
  const aria=t.semanaAria(r.xp,r.dias)+'. '+dias.map((d,i)=>t.semanaDia(t.semanaNombres[i],d.xp,d.futuro&&!d.xp?'futuro':d.estado,d.hoy)).join('; ');
  const cols=dias.map((d,i)=>{
    const est=d.futuro&&!d.xp?'futuro':d.estado,alto=d.xp?Math.max(14,Math.round(Math.min(1,d.xp/ref)*100)):0;
    return `<span class="sd ${est}${d.hoy?' es-hoy':''}"><span class="sd-v"><i${alto?` style="height:${alto}%"`:''}${d.hoy&&crece&&d.xp?' class="crece"':''}></i></span>${mini?'':`<b>${t.semanaIniciales[i]}</b>`}</span>`;
  }).join('');
  return `<div class="semana${mini?' mini':''}" role="img" aria-label="${aria}"><div class="sd-fila" aria-hidden="true">${cols}</div></div>${mini?'':`<p class="note semana-res">${t.semanaResumen(r.xp,r.dias)}</p>`}`;
}
