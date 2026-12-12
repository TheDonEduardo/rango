// Rangos por XP total: puro, sin DOM ni estado. Los nombres viven en t.rangos[id] (textos.js).
// El contenido da unos 51.000 XP en total: el último rango está pensado para costar.
export const RANGOS=[
  {id:'becario',xp:0},{id:'junior',xp:200},{id:'analista',xp:600},{id:'senior',xp:1500},{id:'gestor',xp:3000},
  {id:'gestorsr',xp:6000},{id:'estratega',xp:10000},{id:'director',xp:16000},{id:'socio',xp:25000},
];
// Rango de un XP total: {i, id, xp (umbral del rango), sig ({id,xp,i} o null), falta (XP hasta el siguiente), pct (avance hacia él, 0-100)}.
export function rangoDe(xp){
  const x=typeof xp==='number'&&Number.isFinite(xp)&&xp>0?xp:0;
  let i=0;while(i+1<RANGOS.length&&x>=RANGOS[i+1].xp)i++;
  const R=RANGOS[i],N=RANGOS[i+1]||null;
  return {i,id:R.id,xp:R.xp,sig:N?{id:N.id,xp:N.xp,i:i+1}:null,falta:N?N.xp-x:0,pct:N?Math.floor((x-R.xp)/(N.xp-R.xp)*100):100};
}
// Índice guardado válido (entero entre 0 y el último rango) o null.
export const rangoIndiceValido=v=>Number.isInteger(v)&&v>=0&&v<RANGOS.length?v:null;
