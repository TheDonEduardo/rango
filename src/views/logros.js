// Logros: insignia (glifo de velas), sección de Estadísticas y avisos al subir de nivel.
import {S,save} from '../state.js';
import {today} from '../util.js';
import {ses,toast} from '../ui.js';
import {LOGROS,logroDe,medidas,logrosDe,registrarLogros,contextoLogros} from '../logros.js';
import {t} from '../textos.js';

// Centros verticales (de 4 a 24; mayor = más abajo en el glifo) de las velas según la forma: sube, zigzag, rotura tras lateral y «V». Solo adorno.
const FORMAS=[[24,19,12,5],[20,10,16,5],[16,17,14,5],[8,18,13,5]];
// Insignia: una vela por nivel posible; las alcanzadas llevan el color del nivel (bronce, plata, oro, diamante) y las demás son dojis grises.
export function insignia(id,nivel,cls=''){
  const l=logroDe(id),n=l.umbrales.length,w=9,gap=6,ancho=n*w+(n-1)*gap,x0=(64-ancho)/2,F=FORMAS[l.forma],idx={2:[0,3],3:[0,2,3],4:[0,1,2,3]}[n];
  let v='';
  for(let i=0;i<n;i++){
    const on=i<nivel,x=x0+i*(w+gap),c=F[idx[i]],h=on?14+i*2:10+i,top=14+c-h/2;
    v+=`<g class="${on?'on':'off'}"><line x1="${x+w/2}" x2="${x+w/2}" y1="${(top-5).toFixed(1)}" y2="${(top+h+5).toFixed(1)}"/><rect x="${x}" y="${top.toFixed(1)}" width="${w}" height="${h}" rx="2.5"/></g>`;
  }
  return `<svg class="insignia n${nivel}${cls?' '+cls:''}" viewBox="0 0 64 56" aria-hidden="true"><rect class="placa" x="1" y="1" width="62" height="54" rx="14"/>${v}</svg>`;
}
const nombreNivel=n=>t.logroNiveles[n-1];
// Fila de una insignia en Estadísticas: título, nivel actual y progreso hacia el siguiente umbral.
function filaHTML(l,nivel,valor){
  const T=t.logros[l.id],n=l.umbrales.length,sig=l.umbrales[nivel];
  const estado=nivel?`${t.logroNivelDe(nivel,n,nombreNivel(nivel))} · ${T.v(valor)}`:t.logroSin;
  let prog='';
  if(sig!==undefined){
    const txt=T.prog(Math.min(valor,sig),sig);
    prog=`<div class="bar" role="progressbar" aria-label="${txt}" aria-valuemin="0" aria-valuemax="${sig}" aria-valuenow="${Math.min(valor,sig)}"><i style="width:${Math.min(100,valor/sig*100)}%"></i></div><small>${t.logroSiguiente}: ${txt}</small>`;
  }else prog=`<small class="max">${t.logroMax}</small>`;
  return `<li class="logro${nivel?' lograda':''}">${insignia(l.id,nivel)}<div><b>${T.titulo}</b><span>${estado}</span>${prog}</div></li>`;
}
export function logrosHTML(){
  const ctx=contextoLogros(),m=medidas(S,ctx),g=logrosDe(S,ctx);
  // Plegado: los conseguidos y el pendiente más cercano a su primer nivel; «Ver todos» muestra el resto.
  const pend=LOGROS.filter(l=>!g[l.id]).sort((a,b)=>m[b.medida]/b.umbrales[0]-m[a.medida]/a.umbrales[0]);
  const cerca=pend[0]&&pend[0].id,ver=ses.logrosTodos?LOGROS:LOGROS.filter(l=>g[l.id]||l.id===cerca);
  const boton=ver.length<LOGROS.length||ses.logrosTodos?`<button type="button" class="btn ghost" data-act="logrosver" aria-expanded="${!!ses.logrosTodos}">${ses.logrosTodos?t.logrosVerMenos:t.logrosVerTodos(LOGROS.length)}</button>`:'';
  return `<h2 class="sub">${t.logrosTitulo}</h2><p class="note">${t.logrosNota}</p><ul class="logros">${ver.map(l=>filaHTML(l,g[l.id],m[l.medida])).join('')}</ul>${boton}`;
}
// Hito del resultado: una línea por logro nuevo (como mucho 3; el resto, resumido).
export function hitosLogrosHTML(nuevos){
  if(!nuevos||!nuevos.length)return '';
  const ver=nuevos.slice(0,3).map(x=>`<li class="logro-hito">${insignia(x.id,x.nivel,'peq')}<span>${t.hitoLogro(t.logros[x.id].titulo,nombreNivel(x.nivel))}</span></li>`).join('');
  return ver+(nuevos.length>3?`<li class="logro-mas">${t.hitoLogrosMas(nuevos.length-3)}</li>`:'');
}
export const textoLogros=nuevos=>t.logroAviso(nuevos.map(x=>`${t.logros[x.id].titulo} (${nombreNivel(x.nivel).toLowerCase()})`));
// Fuera de una lección: registra lo nuevo, guarda y avisa con un toast (`antes` = otro aviso que va delante). Devuelve los logros nuevos.
export function avisarLogros(antes=''){
  const nuevos=registrarLogros(S,contextoLogros(),today());
  if(nuevos.length){save();toast((antes?antes+' ':'')+textoLogros(nuevos))}
  return nuevos;
}
// Pantallas finales con botones abajo (caso ramificado, Operación de la semana): registra y guarda sin toast, que taparía el contenido;
// el logro se muestra como línea de hito en la propia pantalla (`hitosLogrosListaHTML`).
export function registrarLogrosSinAviso(){
  const nuevos=registrarLogros(S,contextoLogros(),today());
  if(nuevos.length)save();
  return nuevos;
}
export const hitosLogrosListaHTML=nuevos=>nuevos&&nuevos.length?`<ul class="hitos" aria-label="${t.hitosLista}">${hitosLogrosHTML(nuevos)}</ul>`:'';
