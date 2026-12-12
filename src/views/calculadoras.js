// Herramientas: lista de calculadoras (las rápidas siempre; las de las rutas, con las rutas avanzadas abiertas)
// y la vista única de las calculadoras rápidas, que se pintan a partir de la tabla RAPIDAS (herramientas.js).
import {fmt,esc} from '../util.js';
import {icoX,icoHerr} from '../icons.js';
import {S,advancedOpen} from '../state.js';
import {ses} from '../ui.js';
import {t} from '../textos.js';
import {RAPIDAS,RAPIDAS_IDS,rapidaLimpia,rapidaCalc} from '../herramientas.js';
import {ctrlHTML,volverAct} from './ctrl.js';
import {ramaFilaHerr,ramasOcultasHerr} from './rama.js';
import {diarioFilaHerr} from './diario.js';

// Con signo (el menos tipográfico, como en el resto de la app); nada de «−0,00».
const con=d=>v=>{const x=Math.round(Math.abs(v)*10**d);return (x>0?(v>0?'+':'−'):'')+fmt(Math.abs(v),d)};
const SIGNO=['Rs','pcts','pcts2'];   // formatos con signo: su cifra se colorea (+ verde, − rojo)
const FORMATOS={
  eur:v=>fmt(v,0)+' €',eur2:v=>fmt(v,2)+' €',
  pct0:v=>fmt(v,0)+' %',pct1:v=>fmt(v,1)+' %',pcts:v=>con(1)(v)+' %',pcts2:v=>con(2)(v)+' %',
  pctp:v=>v<0.01?t.rapMenosCent:v<1?fmt(v,2)+' %':fmt(v,1)+' %',
  R:v=>fmt(v,1)+' R',Rs:v=>con(2)(v)+' R',n:v=>String(v),
  anos:v=>t.anos(v),anos1:v=>t.anosDec(fmt(v,1),Math.round(v*10)===10),
  meses:v=>{const a=Math.floor(v/12),m=v%12;return a&&m?t.anosYMeses(a,m):a?t.anos(a):t.mesesN(m)},
};
const fm=(f,v)=>v===null||v===undefined||!Number.isFinite(v)?t.rapSin:FORMATOS[f](v);
const idActual=()=>RAPIDAS_IDS.includes(ses.rapida)?ses.rapida:RAPIDAS_IDS[0];

// Controles de la calculadora abierta, en el formato de ctrlHTML: [clave, etiqueta, mín, máx, paso, formato].
export const rapidaCtrl=()=>{
  const id=idActual(),T=t.rapidas[id];
  return RAPIDAS[id].ctrl.map(([k,mi,ma,st,,u])=>[k,T.ctrl[k],mi,ma,st,v=>fm(u,v)]);
};
const rapidaEst=()=>S.rapidas[idActual()];
// Cifras ya formateadas por clave: los controles y las filas del resultado (estas pisan a aquellas).
function formateadas(id,r){
  const o={};
  for(const [k,,,,,u] of RAPIDAS[id].ctrl)o[k]=fm(u,S.rapidas[id][k]);
  for(const f of r.filas)o[f.k]=f.k==='tiempo'&&r.aviso==='nunca'?t.rapNunca:fm(f.f,f.v);
  return o;
}
export function rapidaResumen(){
  const id=idActual(),r=rapidaCalc(id,S.rapidas[id]);
  return r.ok?t.rapidas[id].resumen(formateadas(id,r),r.aviso):'';
}
const DEC={Rs:2,pcts:1,pcts2:2};
const signoClase=f=>{if(f.k==='error'||!SIGNO.includes(f.f))return '';const x=Math.round(f.v*10**DEC[f.f]);return x>0?' class="up"':x<0?' class="dn"':''};
export function rapidaOutHTML(){
  const id=idActual(),T=t.rapidas[id],r=rapidaCalc(id,S.rapidas[id]);
  if(!r.ok)return '';
  const o=formateadas(id,r);
  return `<dl class="simk calck">${r.filas.map(f=>`<div><dt>${T.filas[f.k]}</dt><dd${signoClase(f)}>${esc(o[f.k])}</dd></div>`).join('')}</dl>${r.aviso&&T.avisos&&T.avisos[r.aviso]?`<p class="aviso-h">${T.avisos[r.aviso]}</p>`:''}`;
}
export function rapidaHTML(){
  const id=idActual();
  ses.rapida=id;S.rapidas[id]=rapidaLimpia(id,S.rapidas[id]);
  const T=t.rapidas[id],v=volverAct();
  return `<div class="lesson sim-view"><div class="lbar"><button class="x" data-act="${v.act}" aria-label="${v.x}">${icoX}</button><p class="kind">${t.herramientas}</p></div>
  <div class="qwrap"><h1 class="q">${T.titulo}</h1>
  <p class="resumen" id="rapRes" aria-live="polite">${esc(rapidaResumen())}</p>
  <div class="calc">${rapidaCtrl().map(c=>ctrlHTML('rapida',rapidaEst(),c)).join('')}</div>
  <div id="rapOut">${rapidaOutHTML()}</div>
  <p class="src">${T.nota}</p></div>
  <div><button class="btn primary" data-act="${v.act}">${v.b}</button></div></div>`;
}

// Herramientas de las rutas (existentes): solo con las rutas avanzadas abiertas, como en el inicio.
// [acción, título, descripción corta (sin la coletilla «con tus cifras», que ya dice la cabecera), icono]
const RUTAS=[['tamano','tamTitulo','tamDesc','tamano'],['dcf','dcfTitulo','dcfDesc','dcf'],['pago','pagoTitulo','pagoExplica','pago'],['calc','calcTitulo','calcExplica','simulador']];
const fila=(act,titulo,desc,extra='',ic='calc')=>`<div class="hoy-row"><div><b class="ft">${icoHerr[ic]}${titulo}</b><span>${desc}</span></div><button class="btn line" data-act="${act}"${extra} aria-label="${t.abrir}: ${esc(titulo)}">${t.abrir}</button></div>`;
export function herramientasHTML(){
  const rapidas=RAPIDAS_IDS.map(id=>fila('rapida',t.rapidas[id].titulo,t.rapidas[id].desc,` data-id="${id}"`,'calc')).join('');
  const rutas=advancedOpen()?RUTAS.map(([a,ti,de,ic])=>fila(a,t[ti],t[de],'',ic)).join(''):`<p class="note">${t.herrCerradas}</p>`;
  const casos=ramaFilaHerr();  // casos ramificados de las rutas abiertas: arriba, en «Practica»
  const casosNota=casos&&ramasOcultasHerr()?`<p class="note">${t.herrCasosCerrados}</p>`:'';
  return `<div class="lesson sim-view"><div class="lbar"><button class="x" data-act="home" aria-label="${t.volverInicio}">${icoX}</button><p class="kind">${t.herramientas}</p></div>
  <div class="qwrap"><h1 class="q">${t.herrTitulo}</h1><p class="note">${t.herrNota}</p>
  ${casos?`<section class="sim herr" aria-labelledby="herr-c"><h2 id="herr-c">${t.herrPractica}</h2>${casos}${casosNota}</section>`:''}
  <section class="sim herr" aria-labelledby="herr-r"><h2 id="herr-r">${t.herrRapidas}</h2>${rapidas}</section>
  <section class="sim herr" aria-labelledby="herr-p"><h2 id="herr-p">${t.herrRutas}</h2>${rutas}</section>
  <section class="sim herr" aria-labelledby="herr-d"><h2 id="herr-d">${t.herrRegistros}</h2>${diarioFilaHerr()}</section>
  <section class="sim herr" aria-labelledby="herr-a"><h2 id="herr-a">${t.herrAyuda}</h2>${fila('intro',t.introFila,t.introFilaDesc,'','ayuda')}</section></div>
  <div><button class="btn line" data-act="home">${t.volver}</button></div></div>`;
}
