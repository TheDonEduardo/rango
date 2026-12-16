// Utilidades y constantes compartidas.
export const KEY='rango.v1';
export const RH=146, OFFS=[0,14,20,14,0,-14,-20,-14];
export const fmt=(v,d=2)=>Number(v).toLocaleString('es-ES',{minimumFractionDigits:d,maximumFractionDigits:d,useGrouping:'always'});  // es-ES no separa los miles de 4 cifras sin 'always'
export const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const dkey=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
// Reloj inyectable (solo para tests): la hora local de «ahora» decide el aviso de racha en peligro.
export let reloj=()=>new Date();
export const ponerReloj=f=>{reloj=f||(()=>new Date())};
// Semana ISO («AAAA-Www») de una fecha local.
export function semanaIso(d=new Date()){
  const x=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())),n=(x.getUTCDay()+6)%7;
  x.setUTCDate(x.getUTCDate()-n+3);
  const a=x.getUTCFullYear(),p=new Date(Date.UTC(a,0,4)),w=1+Math.round(((x-p)/864e5-3+((p.getUTCDay()+6)%7))/7);
  return a+'-W'+String(w).padStart(2,'0');
}
export const today=()=>dkey(new Date());
export const yest=()=>{const d=new Date();d.setDate(d.getDate()-1);return dkey(d)};
export const addDays=n=>{const d=new Date();d.setDate(d.getDate()+n);return dkey(d)};
export const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
export function parseNum(s){
  const t=String(s).trim().replace(/[€$%R\s]/gi,'').replace(',','.').replace(/^\u2212/,'-');  // acepta también el signo menos tipográfico (U+2212)
  return /^-?\d+(\.\d+)?$/.test(t)?parseFloat(t):null;
}
// Ejercicio «plan»: tolerancia de cada línea y paso al arrastrar (por defecto 0,10).
// Destino del botón «Danos tu opinión»: el formulario si lo hay; si no, un correo a CONTACTO; si no, '' (sin botón).
export const opinionEnlace=(opinion,contacto,asunto)=>opinion||(contacto?`mailto:${contacto}?subject=${encodeURIComponent(asunto)}`:'');
export const planTol=p=>p.tol==null?0.1:p.tol;
export const planStep=ex=>ex.step||0.1;
// Texto de ejercicio: escapa y une cada número con su unidad (26,00 €, 12 %, 3R…) para que no se separen al saltar de línea.
export const tx=s=>esc(s).replace(/(\d) (?=(?:M?[€$]|%|R\b|veces\b))/g,'$1 ');
