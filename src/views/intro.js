// Bienvenida y guía de primer uso: cuatro tarjetas con un dibujo propio (velas y fichas, sin emojis ni degradados) que se pasan con
// botones, deslizando o con las flechas, como las de la guía de una unidad. Sale una vez, tras aceptar el aviso legal (modo «primera»:
// «Saltar» y «Empezar» guardan la fecha en S.intro y llevan al inicio) y se consulta cuando se quiera desde Herramientas (modo
// «consulta»: la X y «Empezar» vuelven a Herramientas). El estado de la pantalla (tarjeta actual y modo) vive en ses.intro, no en S.
import {icoX,P} from '../icons.js';
import {ses} from '../ui.js';
import {t} from '../textos.js';

export const INTRO_N=4;

// Vela japonesa: mecha (y1→y2) y cuerpo (c1→c2) de clase u (sube), d (baja) o a (la actual, ámbar).
const vela=(x,y1,y2,c1,c2,k)=>`<line class="m ${k}" x1="${x}" x2="${x}" y1="${y1}" y2="${y2}"/><rect class="c ${k}" x="${x-7}" y="${c1}" width="14" height="${c2-c1}" rx="3"/>`;
const corazon=x=>`<path class="h" transform="translate(${x} 22) scale(1.05)" d="${P.heart}"/>`;

// Un dibujo por tarjeta, en un lienzo de 300 × 120.
const DIBUJOS=[
  // 1. La ruta: una línea de precio y una vela por lección (la actual, ámbar y con anillo).
  ()=>`<polyline class="l" points="30,76 75,60 120,74 165,50 210,40 255,28"/>${vela(30,62,100,70,92,'u')}${vela(75,44,84,52,74,'u')}${vela(120,58,96,64,88,'d')}${vela(165,34,76,42,66,'u')}${vela(210,24,66,30,58,'u')}<circle class="r" cx="255" cy="30" r="20"/>${vela(255,10,52,16,42,'a')}`,
  // 2. Una lección: tarjeta de teoría, pregunta con tres opciones, tres vidas y la barra de XP.
  ()=>`<rect class="k" x="12" y="22" width="78" height="76" rx="10"/><rect class="c a" x="12" y="22" width="5" height="76" rx="2"/><rect class="t" x="28" y="36" width="50" height="6" rx="3"/><rect class="t" x="28" y="52" width="40" height="6" rx="3"/><rect class="t" x="28" y="68" width="46" height="6" rx="3"/>`
    +`<rect class="k" x="108" y="22" width="92" height="76" rx="10"/><rect class="t" x="120" y="32" width="68" height="6" rx="3"/><rect class="o" x="120" y="48" width="68" height="12" rx="6"/><rect class="c u" x="120" y="65" width="68" height="12" rx="6"/><rect class="o" x="120" y="82" width="68" height="12" rx="6"/>`
    +corazon(214)+corazon(238)+corazon(262)+`<rect class="t" x="214" y="62" width="72" height="8" rx="4"/><rect class="c u" x="214" y="62" width="46" height="8" rx="4"/>${vela(250,80,112,88,104,'u')}`,
  // 3. Ayuda: texto con un término subrayado, una calculadora y un globo de conversación.
  ()=>`<rect class="t" x="14" y="22" width="150" height="7" rx="3.5"/><rect class="t" x="14" y="42" width="58" height="7" rx="3.5"/><rect class="t" x="108" y="42" width="56" height="7" rx="3.5"/><rect class="t s" x="76" y="42" width="28" height="7" rx="3.5"/><line class="p" x1="76" x2="104" y1="56" y2="56"/><rect class="t" x="14" y="62" width="120" height="7" rx="3.5"/>`
    +`<line class="w" x1="14" x2="92" y1="96" y2="96"/><rect class="t s" x="14" y="86" width="78" height="7" rx="3.5"/>`
    +`<rect class="k" x="184" y="16" width="44" height="64" rx="8"/><rect class="o" x="190" y="23" width="32" height="10" rx="3"/><rect class="t" x="190" y="40" width="9" height="9" rx="2"/><rect class="t" x="203" y="40" width="9" height="9" rx="2"/><rect class="t" x="190" y="54" width="9" height="9" rx="2"/><rect class="t" x="203" y="54" width="9" height="9" rx="2"/><rect class="c a" x="213" y="40" width="9" height="23" rx="2"/><rect class="t" x="190" y="68" width="22" height="7" rx="2"/>`
    +`<path class="k" d="M240 62h40a8 8 0 0 1 8 8v16a8 8 0 0 1-8 8h-22l-10 9v-9h-8a8 8 0 0 1-8-8V70a8 8 0 0 1 8-8z"/><circle class="pt" cx="250" cy="78" r="2.6"/><circle class="pt" cx="260" cy="78" r="2.6"/><circle class="pt" cx="270" cy="78" r="2.6"/>`,
  // 4. Constancia: una vela por día de la semana (la de hoy, en ámbar) y la línea de la meta.
  ()=>`<line class="g" x1="14" x2="286" y1="52" y2="52"/>${vela(32,52,100,62,100,'u')}${vela(70,40,100,50,100,'u')}<line class="m z" x1="108" x2="124" y1="98" y2="98"/>${vela(146,44,100,54,100,'u')}${vela(184,28,100,38,100,'u')}${vela(222,60,100,70,100,'d')}${vela(260,16,100,26,100,'a')}`,
];

export function introHTML(){
  const it=ses.intro||(ses.intro={i:0,modo:'primera'});
  const i=Math.max(0,Math.min(INTRO_N-1,it.i)),c=t.introTarjetas[i],ultima=i===INTRO_N-1,consulta=it.modo==='consulta';
  const dirT=ses.guiaDir;ses.guiaDir=null;  // la tarjeta entra desde el lado al que se avanza (solo al pasar de tarjeta)
  const prog=`<div class="prog" role="progressbar" aria-label="${t.introProgreso}" aria-valuemin="1" aria-valuemax="${INTRO_N}" aria-valuenow="${i+1}" aria-valuetext="${t.introPos(i+1,INTRO_N)}"><i style="width:${(i+1)/INTRO_N*100}%"></i></div>`;
  return `<div class="lesson guia intro"><div class="lbar">${consulta?`<button class="x" data-act="introfin" aria-label="${t.introCerrar}">${icoX}</button>`:''}${prog}${consulta?'':`<button class="link intro-saltar" data-act="introfin">${t.introSaltar}</button>`}</div>
  <div class="qwrap${dirT?' tarj-'+dirT:''}"><p class="kind">${t.introPos(i+1,INTRO_N)}</p><h1 class="q">${c.titulo}</h1><figure class="chart gfig dibujo"><svg viewBox="0 0 300 120" role="img" aria-label="${c.alt}">${DIBUJOS[i]()}</svg></figure><p class="gtexto">${c.texto}</p></div>
  <div class="row gnav">${i>0?`<button class="btn line" data-act="introprev">${t.anterior}</button>`:''}<button class="btn primary" data-act="${ultima?'introfin':'intronext'}">${ultima?t.introEmpezar:t.siguiente}</button></div></div>`;
}
