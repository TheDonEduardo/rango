// Escribir un número (coma o punto decimal; se ignoran €, $, % y R).
import {fmt,esc,parseNum} from '../util.js';
import {$app,setCheck,anunciar} from '../ui.js';
import {t} from '../textos.js';
// Pista tras fallar un cálculo: la primera heurística que aplique (o ninguna). No da la respuesta.
// Las tolerancias se escalan con el factor: al multiplicar por 100 o 1000 el margen crece igual.
export function pista(ex,val){
  const v=parseNum(val),a=ex.a,tol=ex.tol==null?0.005:ex.tol;
  const cerca=(x,y,m)=>Math.abs(x-y)<=m+1e-12;
  // Signo menos con el valor absoluto correcto: la pregunta pide la cantidad sin signo.
  if(v!==null&&v<0&&a>0&&cerca(-v,a,tol))return t.pistaSigno;
  if(v===null||!(v>0)||!(a>0))return '';
  // Porcentaje frente a decimal: solo tiene sentido en preguntas de % o sin unidad (no en euros ni dólares).
  if((!ex.unit||ex.unit==='%')&&(cerca(v,a/100,tol/100)||cerca(v,a*100,tol*100)))return t.pistaDecimal;
  const d=Math.abs(v-a);
  if(d>tol&&d<=10*tol)return t.pistaRedondeo;
  if(cerca(v,a/1000,tol/1000)||cerca(v,a*1000,tol*1000))return t.pistaMiles;
  // Un cero de más o de menos (factor 10): con «%» en el enunciado habla del porcentaje.
  if(cerca(v,a/10,tol/10)||cerca(v,a*10,tol*10))return t.pistaDiez(/%/.test(ex.q||''));
  return '';
}
// Calculadora del ejercicio «num»: parser propio de expresiones (sin eval ni Function: la CSP lo impide). Va aquí para no añadir otro archivo a precargar.
// Gramática: expr = term (('+'|'−'|'-') term)* · term = unario (('×'|'*'|'÷'|'/') unario)* · unario = ('-'|'−'|'+') unario | primario
// primario = número | '(' expr ')'. Decimales con coma o punto. Sin dependencias del DOM.
const OP='+-−×*÷/()';
export function evaluar(txt){
  const s=String(txt==null?'':txt).replace(/\s+/g,'');
  if(s==='')return {ok:false,error:'vacio'};
  const tk=[];
  for(let i=0;i<s.length;){
    const c=s[i];
    if(/[0-9.,]/.test(c)){
      let j=i;while(j<s.length&&/[0-9.,]/.test(s[j]))j++;
      const n=s.slice(i,j);
      if(!/^(\d+([.,]\d*)?|[.,]\d+)$/.test(n))return {ok:false,error:'sintaxis'};
      tk.push(parseFloat(n.replace(',','.')));i=j;
    }else if(OP.includes(c)){tk.push(c);i++}
    else return {ok:false,error:'sintaxis'};
  }
  let p=0,err=null;
  const fail=e=>{if(!err)err=e;return NaN};
  const expr=()=>{
    let v=term();
    while(tk[p]==='+'||tk[p]==='-'||tk[p]==='−'){const o=tk[p++],w=term();v=o==='+'?v+w:v-w}
    return v;
  };
  const term=()=>{
    let v=unario();
    while(tk[p]==='×'||tk[p]==='*'||tk[p]==='÷'||tk[p]==='/'){
      const o=tk[p++],w=unario();
      if(o==='÷'||o==='/'){if(w===0)return fail('div0');v=v/w}else v=v*w;
    }
    return v;
  };
  const unario=()=>{
    if(tk[p]==='-'||tk[p]==='−'){p++;return -unario()}
    if(tk[p]==='+'){p++;return unario()}
    return primario();
  };
  const primario=()=>{
    const x=tk[p];
    if(typeof x==='number'){p++;return x}
    if(x==='('){p++;const v=expr();if(tk[p]!==')')return fail('sintaxis');p++;return v}
    return fail('sintaxis');
  };
  const v=expr();
  if(err)return {ok:false,error:err};
  if(p!==tk.length)return {ok:false,error:'sintaxis'};
  if(!Number.isFinite(v)||Math.abs(v)>=1e15)return {ok:false,error:'grande'};
  return {ok:true,valor:v===0?0:v};
}
// Resultado para el campo de respuesta: coma decimal, hasta 4 decimales sin ceros sobrantes, sin separador de miles
// (parseNum lo leería mal) y con «-» ASCII.
export function formatear(v){
  if(!Number.isFinite(v)||Math.abs(v)>=1e15)return '';
  let s=(Math.round(v*1e4)/1e4).toFixed(4).replace(/0+$/,'').replace(/\.$/,'');
  if(s==='-0')s='0';
  return s.replace('.',',');
}

// Calculadora: el estado vive en run.calc (por ejercicio) y se cambia sin redibujar la lección, para no perder lo escrito.
const TECLAS=[['(',')','⌫','C'],['7','8','9','÷'],['4','5','6','×'],['1','2','3','−'],['0',',','=','+']];
const estadoCalc=(run,ex)=>{if(!run.calc||run.calc.ex!==ex)run.calc={ex,open:false,expr:'',res:null,err:'',fresco:false};return run.calc};
const nombreTecla=k=>k==='⌫'?t.calcBorrar:k==='C'?t.calcLimpiar:k==='='?t.calcIgual:t.calcOps[k]||k;
function calcHTML(ex,run){
  const c=estadoCalc(run,ex);
  return `<button type="button" class="btn ghost calc-b" data-act="calcabrir" aria-expanded="${c.open}" aria-controls="calcPanel">${t.calcAbrir}</button>
  <div class="calc-p" id="calcPanel" role="group" aria-label="${t.calcPanel}"${c.open?'':' hidden'}>
    <div class="calc-pant"><span class="calc-l">${t.calcExpr}</span><output id="calcExpr" class="calc-expr">${esc(c.expr)||'0'}</output><span class="calc-l">${t.calcRes}</span><output id="calcRes" class="calc-res" aria-live="polite">${esc(calcSalida(c))}</output></div>
    <div class="calc-k">${TECLAS.map(f=>f.map(k=>`<button type="button" class="calc-t${'÷×−+='.includes(k)?' op':''}" data-act="calctecla" data-k="${k}" aria-label="${nombreTecla(k)}">${k}</button>`).join('')).join('')}</div>
    <button type="button" class="btn line" data-act="calcusar">${t.calcUsar}</button>
  </div>`;
}
const calcSalida=c=>c.err?t.calcErr[c.err]||t.calcErr.sintaxis:c.res===null?'':formatear(c.res);
function calcPintar(c){
  const e=$app.querySelector('#calcExpr'),r=$app.querySelector('#calcRes');
  if(e)e.textContent=c.expr||'0';
  if(r){r.textContent=calcSalida(c);r.classList.toggle('err',!!c.err)}
}
function calcIgual(c){
  if(c.expr===''){c.err='vacio';c.res=null;return false}
  // El prefijo que es el resultado anterior se evalúa con su valor exacto, no con el texto redondeado a 4 decimales.
  let x=c.expr;
  if(c.base!=null&&c.baseTxt&&x.startsWith(c.baseTxt))x='('+c.base.toFixed(15).replace(/0+$/,'').replace(/\.$/,'')+')'+x.slice(c.baseTxt.length);
  const r=evaluar(x);
  if(r.ok){c.res=r.valor;c.err='';return true}
  c.res=null;c.err=r.error;c.fresco=false;return false;
}
function calcAbrir(run,abrir,foco){
  const c=run.calc;if(!c)return;
  c.open=abrir;
  const p=$app.querySelector('#calcPanel'),b=$app.querySelector('.calc-b');
  if(p)p.hidden=!abrir;
  if(b){b.setAttribute('aria-expanded',String(abrir));if(foco&&!abrir)b.focus({preventScroll:true})}
  if(abrir&&foco){const k=$app.querySelector('.calc-t');if(k)k.focus({preventScroll:true})}
}
function calcTecla(run,k){
  const c=run.calc;if(!c)return;
  c.err='';
  if(k==='⌫'){c.expr=c.expr.slice(0,-1);c.base=null}
  else if(k==='C'){c.expr='';c.res=null;c.base=null}
  else if(k==='='){
    // Como una calculadora normal: la operación pasa a ser su resultado y se puede seguir operando (c.fresco = recién evaluado).
    if(calcIgual(c)){c.expr=formatear(c.res);c.fresco=true;c.base=c.res;c.baseTxt=c.expr}
  }else{
    if(c.fresco&&!'+−×÷'.includes(k)){c.expr='';c.base=null}
    c.expr+=k;
  }
  if(k!=='=')c.res=null;
  if(k!=='=')c.fresco=false;
  calcPintar(c);
}
function calcUsar(run){
  const c=run.calc;if(!c)return;
  if(!calcIgual(c)){calcPintar(c);return}
  calcPintar(c);
  const v=formatear(c.res),i=$app.querySelector('#numIn');
  run.val=v;if(i)i.value=v;
  setCheck(true);
  calcAbrir(run,false,false);
  anunciar(t.calcUsado(v));
  if(i)i.focus({preventScroll:true});
}
// Teclado físico dentro del panel (se llama desde el keydown global): devuelve true si la tecla se ha gestionado.
const MAPA={'*':'×','/':'÷','-':'−','x':'×','X':'×','.':',','Backspace':'⌫','Delete':'C'};
export function calcKey(e,run){
  const c=run.calc;if(!c||!c.open)return false;
  if(e.ctrlKey||e.metaKey||e.altKey)return false;
  if(e.key==='Escape'){calcAbrir(run,false,true);return true}
  const k=MAPA[e.key]||e.key;
  if(/^[0-9+×÷−(),]$/.test(k)||k==='⌫'||k==='C'){calcTecla(run,k);return true}
  if(e.key==='Enter'&&e.target.closest&&!e.target.closest('button')){calcTecla(run,'=');return true}
  return false;
}
export default {
  html(ex,run){
    const c=run.checked?(run.ok?'good':'bad'):'';
    return `<div class="numrow"><input id="numIn" class="num ${c}" type="text" inputmode="decimal" autocomplete="off" aria-label="${t.tuRespuesta}" value="${esc(run.val)}"${run.checked?' disabled':''}>${ex.unit?`<span class="suffix">${ex.unit}</span>`:''}</div>${run.checked?'':calcHTML(ex,run)}`;
  },
  act:{
    calcabrir(b,run){const c=run.calc;if(c)calcAbrir(run,!c.open,true)},
    calctecla(b,run){calcTecla(run,b.dataset.k)},
    calcusar(b,run){calcUsar(run)},
  },
  calcKey,
  fallo:(ex,run)=>{const p=pista(ex,run.val);return p?`<p class="porque">${p}</p>`:''},
  ready:(ex,run)=>run.val.trim()!=='',
  correct(ex,run){const v=parseNum(run.val);return v!==null&&Math.abs(v-ex.a)<=(ex.tol==null?0.005:ex.tol)},
  answer:ex=>fmt(ex.a,Number.isInteger(ex.a)?0:2)+(ex.unit?' '+ex.unit:''),
  input(e,run){if(e.target.id!=='numIn')return false;run.val=e.target.value;setCheck(run.val.trim()!=='');return true},
  enter:(el,run)=>el.id==='numIn'&&run.val.trim()!=='',
  focus(){const i=$app.querySelector('#numIn');if(i)i.focus({preventScroll:true})},
};
