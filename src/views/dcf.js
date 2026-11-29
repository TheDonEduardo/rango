// Calculadora de DCF y margen de seguridad (ruta Fundamental): valor por acción con tus supuestos (modo directo)
// o crecimiento que descuenta el precio (modo inverso). Con las cifras del usuario, nunca con valores reales.
import {fmt,esc} from '../util.js';
import {icoX} from '../icons.js';
import {S} from '../state.js';
import {t} from '../textos.js';
import {DCF_LIM,DCF_MODOS,dcfLimpio,dcfValor,dcfInverso} from '../herramientas.js';
import {ctrlHTML,volverAct} from './ctrl.js';

const eur=v=>fmt(v,2)+' €',pct=d=>v=>fmt(v,d)+' %',mill=v=>fmt(v,1)+' M€';
// Controles visibles: en el modo inverso el crecimiento explícito es el resultado, no un control.
export const dcfCtrl=()=>{
  const c=t.dcfCtrl,d=(k,f)=>[k,c[k],...DCF_LIM[k],f];
  return [d('precio',eur),d('acciones',v=>fmt(v,0)+' M'),d('deuda',v=>fmt(v,0)+' M€'),d('fcf',v=>fmt(v,0)+' M€'),d('anos',v=>fmt(v,0)+' '+(v===1?'año':'años')),
    ...(S.dcf.modo==='directo'?[d('ge',pct(1))]:[]),d('r',pct(1)),d('gp',pct(1))];
};

// Barra apilada del valor de empresa (flujos explícitos y valor terminal) y, en el modo directo, la del valor de empresa de mercado a la misma escala.
function dcfChart(r,p,directo){
  const W=420,H=directo?124:76,pl=8,ancho=W-2*pl,esc0=Math.max(r.ev,directo?r.evMkt:0);
  const wTot=ancho*r.ev/esc0,wExp=wTot*r.vpExp/r.ev,x=v=>v.toFixed(1);
  const pe=fmt(r.vpExp/r.ev*100,1),pv=fmt(r.pesoVT,1);
  const alt=directo?t.dcfAltDir(fmt(r.ev,1),fmt(r.vpExp,1),pe,fmt(r.vpVT,1),pv,fmt(r.evMkt,1)):t.dcfAltInv(fmt(r.ev,1),fmt(r.ge,1),fmt(r.vpExp,1),pe,fmt(r.vpVT,1),pv);
  let s=`<svg class="svg calcsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(alt)}">
  <text class="dc-t" x="${pl}" y="14">${directo?t.dcfBarra:t.dcfBarraMkt} ${mill(r.ev)}</text>
  <rect class="dc-exp" x="${pl}" y="22" width="${x(wExp)}" height="26"/><rect class="dc-vt" x="${x(pl+wExp)}" y="22" width="${x(wTot-wExp)}" height="26"/>
  <rect class="dc-exp" x="${pl}" y="58" width="12" height="12"/><text class="dc-t" x="${pl+18}" y="69">${t.dcfLeyExp} ${pe} %</text>
  <rect class="dc-vt" x="${W/2+4}" y="58" width="12" height="12"/><text class="dc-t" x="${W/2+22}" y="69">${t.dcfLeyVT} ${pv} %</text>`;
  if(directo){
    const c=r.ev>r.evMkt&&r.ms!==null?'dc-mu':r.ev<r.evMkt?'dc-md':'dc-mn';
    s+=`<text class="dc-t" x="${pl}" y="94">${t.dcfBarraMkt} ${mill(r.evMkt)}</text><rect class="${c}" x="${pl}" y="102" width="${x(Math.max(1,ancho*r.evMkt/esc0))}" height="14"/>`;
  }
  return s+'</svg>';
}
export function dcfResumen(){
  const p=S.dcf,directo=p.modo==='directo',r=directo?dcfValor(p):dcfInverso(p);
  if(!r.ok)return '';
  if(!directo)return t.dcfResumenInv(fmt(r.ge,1));
  const ms=r.ms===null?t.dcfSinValor:`${r.ms>=0?'+':'−'}${fmt(Math.abs(r.ms),1)} % ${r.ms>=0?t.dcfMargen:t.dcfMargenNeg}`;
  return t.dcfResumen(fmt(r.valor,2)+' €',ms);
}
export function dcfOutHTML(){
  const p=S.dcf,directo=p.modo==='directo',r=directo?dcfValor(p):dcfInverso(p);
  if(!r.ok){
    const m={GP_GE_R:t.dcfErrGp,DATOS:t.dcfErrDatos,EV_MKT_NO_POS:t.dcfErrEvMkt,FUERA_RANGO_BAJO:t.dcfErrBajo,FUERA_RANGO_ALTO:t.dcfErrAlto(p.anos)}[r.motivo];
    return `<p class="aviso-h" role="alert">${m}</p>`;
  }
  const k=(l,v)=>`<div><dt>${l}</dt><dd>${v}</dd></div>`;
  const estr=r.estrecho?`<p class="aviso-h">${t.dcfEstrecho}</p>`:'';
  if(!directo){
    return `<p class="dc-big">${fmt(r.ge,1)} % <small>${t.dcfImplicito}</small></p><p class="dc-sub">${t.dcfImplicitoNota(p.anos)}</p>
    <dl class="simk calck">${k(t.dcfEvMkt,mill(r.evMkt))}${k(t.dcfFcfEv,fmt(r.fcfEv,1)+' %')}${k(t.dcfFcfCap,fmt(r.fcfCap,1)+' %')}${k(t.dcfPesoVTImp,fmt(r.pesoVT,1)+' %')}</dl>
    ${estr}<figure class="chart">${dcfChart(r,p,false)}</figure>`;
  }
  const ms=r.ms===null?`<span class="dc-dn">${t.dcfSinValor}</span>`:`<span class="${r.ms>=0?'dc-up':'dc-dn'}">${r.ms>=0?'+':'−'}${fmt(Math.abs(r.ms),1)} % ${r.ms>=0?t.dcfMargen:t.dcfMargenNeg}</span>`;
  const partes=[[p.r-1,r.sensBaja],[p.r+1,r.sensAlta]].filter(([,v])=>v!==null).map(([tr,v])=>t.dcfSensTasa(fmt(tr,1),fmt(v,2)));
  return `<p class="dc-big">${fmt(r.valor,2)} € <small>${t.dcfValorAccion}</small></p><p class="dc-sub">${ms}</p>
  <dl class="simk calck">${k(t.dcfEv,mill(r.ev))}${k(t.dcfCapital,mill(r.equity))}${k(t.dcfCap,mill(r.cap))}${k(t.dcfPesoVT,fmt(r.pesoVT,1)+' %')}</dl>
  ${r.suelo?`<p class="aviso-h">${t.dcfSuelo}</p>`:''}${estr}<figure class="chart">${dcfChart(r,p,true)}</figure>
  ${partes.length?`<p class="src">${t.dcfSens(partes)}</p>`:''}`;
}
export function dcfHTML(){
  S.dcf=dcfLimpio(S.dcf);
  const modos=DCF_MODOS.map(m=>`<button type="button" data-act="dcfmodo" data-modo="${m}" aria-pressed="${S.dcf.modo===m}">${t.dcfModos[m]}</button>`).join('');
  return `<div class="lesson sim-view"><div class="lbar"><button class="x" data-act="${volverAct().act}" aria-label="${volverAct().x}">${icoX}</button><p class="kind">${t.dcfTitulo}</p></div>
  <div class="qwrap"><h1 class="q">${t.dcfPregunta}</h1>
  <p class="resumen" id="dcfRes" aria-live="polite">${dcfResumen()}</p>
  <div class="calc"><div class="segm" role="group" aria-label="${t.dcfModoGrupo}">${modos}</div>
  ${dcfCtrl().map(c=>ctrlHTML('dcf',S.dcf,c)).join('')}</div>
  <div id="dcfOut">${dcfOutHTML()}</div>
  <p class="src">${t.dcfNota}</p></div>
  <div><button class="btn primary" data-act="${volverAct().act}">${volverAct().b}</button></div></div>`;
}
