// Simulador de aportaciones (ruta Pasiva): crecimiento de una cartera con aportaciones mensuales y efecto de la comisión.
import {fmt} from '../util.js';
import {icoX} from '../icons.js';
import {S} from '../state.js';
import {t} from '../textos.js';
import {HISTORICO} from '../content.js';
import {volverAct} from './ctrl.js';

// Cálculo mensual: rentabilidad neta = rentabilidad − comisión; la aportación se hace a final de cada mes.
// caida (opcional): la cartera cae un caida % al final del año anoCaida (si cae dentro del plazo).
export function aportaciones({inicial,mensual,anos,rent,ter,caida=0,anoCaida=0}){
  const r=Math.pow(1+(rent-ter)/100,1/12)-1,rb=Math.pow(1+rent/100,1/12)-1,mc=caida>0&&anoCaida>=1&&anoCaida<=anos?anoCaida*12:-1;
  let v=inicial,vb=inicial;const serie=[{a:inicial,v:inicial}];
  for(let m=1;m<=anos*12;m++){
    v=v*(1+r)+mensual;vb=vb*(1+rb)+mensual;
    if(m===mc){v*=1-caida/100;vb*=1-caida/100}
    if(m%12===0)serie.push({a:inicial+mensual*m,v});
  }
  return {aportado:inicial+mensual*anos*12,final:v,sinComision:vb,serie};
}
const CALC_DEF={inicial:0,mensual:200,anos:20,rent:6,ter:0.2,cmp:false,ter2:1.8,crash:false,caida:30,anoCaida:10,hist:false,peso:60,eur:false};
// Los valores del simulador se pintan en atributos del HTML: solo se aceptan números y casillas verdadero/falso.
// Una copia de seguridad o un estado sincronizado manipulado no puede así colar marcado en la página.
const CALC_ENTEROS=['anos','anoCaida'];
export const calcLimpio=c=>Object.fromEntries(Object.entries(CALC_DEF).map(([k,d])=>{
  const v=(c||{})[k];
  if(typeof d==='boolean')return [k,v===true];
  if(typeof v!=='number'||!Number.isFinite(v))return [k,d];
  const ctrl=CALC_CTRL.find(x=>x[0]===k);
  if(!ctrl)return [k,v];
  const x=Math.min(ctrl[3],Math.max(ctrl[2],v));
  // Años y año de la caída son enteros (se redondea); el resto, el valor acotado a su control.
  return [k,CALC_ENTEROS.includes(k)?Math.round(x):x];
}));
export const CALC_CTRL=[
  ['inicial',t.calcCtrl.inicial,0,50000,1000,v=>fmt(v,0)+' €'],
  ['mensual',t.calcCtrl.mensual,0,2000,25,v=>fmt(v,0)+' €'],
  ['anos',t.calcCtrl.anos,1,40,1,t.anos],
  ['rent',t.calcCtrl.rent,0,10,0.5,v=>fmt(v,1)+' %'],
  ['ter',t.calcCtrl.ter,0,2,0.05,v=>fmt(v,2)+' %'],
  ['ter2',t.calcCtrl.ter2,0,2.5,0.05,v=>fmt(v,2)+' %'],
  ['caida',t.calcCtrl.caida,10,60,5,v=>fmt(v,0)+' %'],
  ['anoCaida',t.calcCtrl.anoCaida,1,40,1,v=>t.anoN(v)],
  ['peso',t.calcCtrl.peso,0,100,10,v=>fmt(v,0)+' %'],
];
// Parámetros efectivos: la caída solo cuenta con la casilla marcada y dentro del plazo elegido.
const efectivos=p=>Object.assign({},p,p.crash?{anoCaida:Math.min(p.anoCaida,p.anos)}:{caida:0});
function calcChart(r,r2){
  const W=360,H=200,pl=8,pr=52,pt=12,pb=22,n=r.serie.length-1,max=Math.max(...r.serie.map(p=>p.v),...(r2?r2.serie.map(p=>p.v):[]),1);
  const x=i=>pl+(W-pl-pr)*i/Math.max(n,1),y=v=>pt+(H-pt-pb)*(1-v/max);
  const pts=k=>r.serie.map((p,i)=>`${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ');
  const area=`${x(0).toFixed(1)},${y(0).toFixed(1)} ${pts('v')} ${x(n).toFixed(1)},${y(0).toFixed(1)}`;
  let s=`<svg class="svg calcsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t.calcAlt}">`;
  [0,0.5,1].forEach(f=>{const yy=y(max*f).toFixed(1);s+=`<line class="grid" x1="${pl}" x2="${W-pr}" y1="${yy}" y2="${yy}"/><text x="${W-pr+6}" y="${(+yy+3.5).toFixed(1)}">${t.mil(fmt(max*f/1000,0))}</text>`});
  s+=`<polygon class="cv-area" points="${area}"/><polyline class="cv-v" points="${pts('v')}"/><polyline class="cv-a" points="${pts('a')}"/>`;
  if(r2)s+=`<polyline class="cv-b" points="${r2.serie.map((p,i)=>`${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}"/>`;
  s+=`<text x="${pl}" y="${H-6}">${t.anoN(0)}</text><text x="${(W-pr).toFixed(1)}" y="${H-6}" text-anchor="end">${t.anoN(n)}</text>`;
  return s+'</svg>';
}
export function calcResumen(){
  const r=aportaciones(efectivos(S.calc));
  return t.calcResumen(fmt(r.final,0)+' €',fmt(r.aportado,0)+' €');
}
export function calcOutHTML(){
  const p=efectivos(S.calc),r=aportaciones(p),gan=r.final-r.aportado,com=r.sinComision-r.final;
  const r2=p.cmp?aportaciones(Object.assign({},p,{ter:p.ter2})):null;
  const r0=p.crash?aportaciones(Object.assign({},p,{caida:0})):null;
  const crash=r0?`<p class="cmpres">${t.caidaRes(fmt(p.caida,0),p.anoCaida,fmt(r.final,0),fmt(r0.final-r.final,0))}</p>`:'';
  const dif=r2?r.final-r2.final:0;
  const cmp=r2?`<p class="cmpres">${t.comparacion(fmt(p.ter2,2),fmt(r2.final,0),fmt(Math.abs(dif),0),dif<0,fmt(p.ter,2))}</p>`:'';
  return `<dl class="simk calck"><div><dt>${t.valorFinal}</dt><dd>${fmt(r.final,0)} €</dd></div><div><dt>${t.aportado}</dt><dd>${fmt(r.aportado,0)} €</dd></div><div><dt>${t.rendimientos}</dt><dd>${fmt(gan,0)} €</dd></div><div><dt>${t.comisiones}</dt><dd>${fmt(com,0)} €</dd></div></dl>${crash}${cmp}
  <figure class="chart">${calcChart(r,r2)}<figcaption class="leyenda"><span class="lv-v">${t.carteraCon(fmt(p.ter,2))}</span>${r2?`<span class="lv-b">${t.carteraCon(fmt(p.ter2,2))}</span>`:''}<span class="lv-a">${t.dineroAportado}</span></figcaption></figure>`;
}
// Cartera con datos reales: 10.000 repartidos entre acciones y bonos, año a año con las rentabilidades de H.
// Con rebalanceo, cada fin de año vuelve al peso elegido; sin él, cada parte crece por su cuenta.
// Devuelve la serie de valores, el valor final, el peor año (%) y la mayor caída desde un máximo anual (%).
export function historia(peso,rebal,H){
  const w=peso/100;let a=10000*w,b=10000*(1-w),max=10000,peor=0,caida=0;const serie=[10000];
  H.anos.forEach((_,i)=>{
    const antes=a+b;a*=1+H.acciones[i]/100;b*=1+H.bonos[i]/100;
    const v=a+b;if(rebal){a=v*w;b=v*(1-w)}
    serie.push(v);peor=Math.min(peor,(v/antes-1)*100);max=Math.max(max,v);caida=Math.max(caida,(1-v/max)*100);
  });
  return {serie,final:a+b,peor:-peor,caida,pesoFinal:a/(a+b)*100};
}
// Serie elegida: en euros (índice mundial y deuda de la zona euro) si existe y está marcada; si no, en dólares.
const serieHist=()=>S.calc.eur&&HISTORICO.eur?HISTORICO.eur:HISTORICO;
function histChart(r,r0,HS){
  const W=360,H=180,pl=8,pr=52,pt=12,pb=22,n=r.serie.length-1,max=Math.max(...r.serie,...r0.serie);
  const x=i=>pl+(W-pl-pr)*i/n,y=v=>pt+(H-pt-pb)*(1-v/max),pts=s=>s.map((v,i)=>`${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  let s=`<svg class="svg calcsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t.histAlt}">`;
  [0,0.5,1].forEach(f=>{const yy=y(max*f).toFixed(1);s+=`<line class="grid" x1="${pl}" x2="${W-pr}" y1="${yy}" y2="${yy}"/><text x="${W-pr+6}" y="${(+yy+3.5).toFixed(1)}">${t.mil(fmt(max*f/1000,0))}</text>`});
  s+=`<polyline class="cv-b" points="${pts(r0.serie)}"/><polyline class="cv-v" points="${pts(r.serie)}"/>`;
  s+=`<text x="${pl}" y="${H-6}">${HS.anos[0]-1}</text><text x="${(W-pr).toFixed(1)}" y="${H-6}" text-anchor="end">${HS.anos[n-1]}</text>`;
  return s+'</svg>';
}
export function histOutHTML(){
  if(!HISTORICO||!S.calc.hist)return '';
  const HS=serieHist(),eur=HS!==HISTORICO,m=eur?'€':'$',r=historia(S.calc.peso,true,HS),r0=historia(S.calc.peso,false,HS),a0=HS.anos[0],a1=HS.anos[HS.anos.length-1];
  return `<dl class="simk calck"><div><dt>${t.histFinal}</dt><dd>${fmt(r.final,0)} ${m}</dd></div><div><dt>${t.histSin}</dt><dd>${fmt(r0.final,0)} ${m}</dd></div><div><dt>${t.histPeor}</dt><dd>−${fmt(r.peor,1)} %</dd></div><div><dt>${t.histCaida}</dt><dd>−${fmt(r.caida,1)} %</dd></div></dl>
  <p class="cmpres">${t.histRes(m,fmt(S.calc.peso,0),a0,a1,fmt(r0.pesoFinal,0),r0.pesoFinal>S.calc.peso+0.5)}</p>
  <figure class="chart">${histChart(r,r0,HS)}<figcaption class="leyenda"><span class="lv-v">${t.histCon}</span><span class="lv-b">${t.histSin}</span></figcaption></figure>
  <p class="src">${(eur?t.histNotaEur:t.histNota)(HISTORICO.fuente,a0,a1)}</p>`;
}
const ccHTML=([k,l,mi,ma,st,f])=>`<label class="cc" for="calc-${k}"><span>${l}</span><output id="out-${k}">${f(S.calc[k])}</output><input type="range" id="calc-${k}" data-calc="${k}" min="${mi}" max="${ma}" step="${st}" value="${S.calc[k]}"></label>`;
export function calcHTML(){
  S.calc=calcLimpio(S.calc);
  return `<div class="lesson sim-view"><div class="lbar"><button class="x" data-act="${volverAct().act}" aria-label="${volverAct().x}">${icoX}</button><p class="kind">${t.calcTitulo}</p></div>
  <div class="qwrap"><h1 class="q">${t.calcPregunta}</h1>
  <p class="resumen" id="calcRes" aria-live="polite">${calcResumen()}</p>
  <div class="calc">${CALC_CTRL.filter(c=>!['ter2','caida','anoCaida','peso'].includes(c[0])).map(ccHTML).join('')}
  <label class="ccheck" for="calc-cmp"><input type="checkbox" id="calc-cmp" data-calc="cmp"${S.calc.cmp?' checked':''}> ${t.comparar}</label>
  ${S.calc.cmp?ccHTML(CALC_CTRL.find(c=>c[0]==='ter2')):''}
  <label class="ccheck" for="calc-crash"><input type="checkbox" id="calc-crash" data-calc="crash"${S.calc.crash?' checked':''}> ${t.simularCaida}</label>
  ${S.calc.crash?ccHTML(CALC_CTRL.find(c=>c[0]==='caida'))+ccHTML(CALC_CTRL.find(c=>c[0]==='anoCaida')):''}</div>
  <div id="calcOut">${calcOutHTML()}</div>
  <p class="src">${t.calcNota}</p>
  ${HISTORICO?`<h2 class="calch">${t.histTitulo}</h2><div class="calc"><label class="ccheck" for="calc-hist"><input type="checkbox" id="calc-hist" data-calc="hist"${S.calc.hist?' checked':''}> ${t.histActivar(HISTORICO.anos[0],HISTORICO.anos[HISTORICO.anos.length-1])}</label>
  ${S.calc.hist&&HISTORICO.eur?`<label class="ccheck" for="calc-eur"><input type="checkbox" id="calc-eur" data-calc="eur"${S.calc.eur?' checked':''}> ${t.histEur(HISTORICO.eur.anos[0],HISTORICO.eur.anos[HISTORICO.eur.anos.length-1])}</label>`:''}
  ${S.calc.hist?ccHTML(CALC_CTRL.find(c=>c[0]==='peso')):''}</div><div id="histOut">${histOutHTML()}</div>`:''}</div>
  <div><button class="btn primary" data-act="${volverAct().act}">${volverAct().b}</button></div></div>`;
}
