// Inicio: cabecera, selector de ruta, un aviso como mucho, «Hoy» (meta, siguiente lección y repaso), la herramienta de la ruta y el camino.
import {RH,OFFS,esc,fmt,opinionEnlace,reloj} from '../util.js';
import {CONTACTO,OPINION,esLocal,esBeta,DESTINO_URL} from '../config.js';
import {ico,LOGO,icoOk,icoLock,icoMenu} from '../icons.js';
import {glyph} from '../charts.js';
import {UNITS,FLAT,CASOS,SEMANA,MERCADO,TRACKS,PLACEMENT,trackOf,exCount,libre} from '../content.js';
import {S,streakNow,dayXpNow,advancedOpen,statuses,srsDue,srsResumen,retoHoy,retoHecho,respaldoPendiente,rapidaVisible,esVeterano,RAPIDA_N,rachaEnPeligro,esNovato,eligeObjetivo,novedadHoy,avisoBaseLecciones} from '../state.js';
import {cuentaActiva,sesion} from '../sync.js';
import {ses,movimiento} from '../ui.js';
import {simCardHTML} from './sim.js';
import {t} from '../textos.js';
import {itinActual} from '../itinerarios.js';
import {ramaFilaHoy} from './rama.js';
import {plusActivo,puede} from '../plus.js';
import {guiaSinLeer,guiaLeida,LEER_XP} from './guia.js';
import {tieneVideo} from '../videounidad.js';
import {semanaHTML,semanaRetoHTML,retoAmigoHTML} from './semana.js';
import {rangoDe,RANGOS} from '../rangos.js';
import {misionesHTML} from './misiones.js';
import {enDemo,permitidoEnDemo,DEMO_UNIDADES} from '../acceso.js';

// Herramientas de desarrollo (desbloquear todo, reiniciar): solo con ?dev en la dirección.
// Solo en localhost/127.0.0.1: en producción `?dev` no hace nada (las acciones `unlock` y `reset` de app.js también lo comprueban con `DEV`).
export const DEV=typeof location!=='undefined'&&esLocal(location.hostname)&&/[?&]dev\b/.test(location.search||'');

// Ruta que se ve: la guardada (en demo también: todas las rutas abren su primera lección).
const rutaVista=()=>S.track;

// Botones de la cabecera de la unidad: «Guía» (sin cambios) y, a su derecha, «Vídeo explicativo» (el vídeo sigue el mismo acceso que la guía: en la demo se ve y al pulsarlo pasa por bloqueado()).
const botonesUnidad=(u,bloqU)=>{
  const g=u.guia&&!bloqU?`<button class="btn ghost unfold" data-act="guia" data-id="${u.id}" aria-label="${esc(t.verGuia(u.title))}">${t.guia}</button>`:'',v=tieneVideo(u)?`<button class="btn ghost unfold vid-btn" data-act="video" data-id="${u.id}" aria-label="${esc(t.verVideo(u.title))}">${ico('play')}<span>${t.videoBtn}</span></button>`:'',l=u.guia&&!bloqU&&guiaLeida(u)?`<span class="leida">${icoOk}${t.teoriaMarca}</span>`:'';
  return g||v?`<div class="ban-btns">${g}${l}${v}</div>`:'';
};
export function homeHTML(){
  const st=statuses(),sk=streakNow(),dx=dayXpNow(),demo=enDemo();  // demo: sin cuenta (src/acceso.js): solo las tres primeras unidades de Básico
  // Movimiento al volver de una lección: la píldora de XP cuenta desde el valor anterior y late; la vela recién hecha crece y la actual rebota.
  // Las velas entran escalonadas solo la primera vez que se pinta el inicio en la sesión. Sin movimiento (o con «reducir»), nada de esto.
  const A=ses.anim,mov=movimiento(),anima=mov&&A&&A.xpDe<S.xp,entra=mov&&!ses.inicioVisto,nueva=mov?ses.unidadNueva:null;
  ses.anim=null;ses.unidadNueva=null;ses.inicioVisto=true;
  let h=`<header class="top"><h1 class="brand">${LOGO}<span>Rango</span></h1><div class="stats">${sk||S.xp?`<span class="chip fire" role="img" aria-label="${t.racha(sk)}">${ico('flame')}<b>${esc(sk)}</b></span><span class="chip xp${anima?' sube':''}" role="img" aria-label="${t.xpRango(S.xp,t.rangos[RANGOS[Math.max(S.rango||0,rangoDe(S.xp).i)].id])}" title="${t.xpRango(S.xp,t.rangos[RANGOS[Math.max(S.rango||0,rangoDe(S.xp).i)].id])}">${ico('bolt')}<b${anima?` data-de="${A.xpDe}" data-hasta="${S.xp}"`:''}>${fmt(anima?A.xpDe:S.xp,0)}</b></span>`:''}<button class="chip vstat" data-act="stats" aria-label="${t.verProgreso}">${ico('bars')}</button><button class="chip vstat" id="menu-b" data-act="menu" aria-expanded="false" aria-label="${t.menu}">${icoMenu}</button></div></header><div class="home"><div class="lado">`;
  const TF=FLAT.filter(l=>trackOf(l.unit)===rutaVista()),beta=typeof location!=='undefined'&&esBeta(location.hostname),eligiendo=eligeObjetivo()&&!beta;  // en github.io el aviso de mudanza ocupa el hueco: entonces se ve el selector, no la tarjeta
  // Quien acaba su primera lección y aún no ha elegido objetivo ve solo la tarjeta de objetivo: el selector de ruta aparece después.
  if(!eligiendo)h+=`<nav class="tracks" aria-label="${t.ruta}">${TRACKS.map(r=>`<button data-act="track" data-track="${r.id}" aria-pressed="${rutaVista()===r.id}">${r.title}</button>`).join('')}</nav>`;
  // Orden fijo: como mucho un aviso (objetivo, ruta cerrada, test o prueba de nivel), después «Hoy» y la herramienta de la ruta.
  // En escritorio, «lado» queda fijo a la izquierda y «camino» (las unidades) a la derecha; en móvil van seguidos.
  const {html:hoy}=hoyHTML(st,TF,dx,anima);  // se dibuja antes que el aviso: este sabe si «Hoy» ya lleva el botón principal
  const hoyPrim=/class="btn primary"/.test(hoy);
  // Demo: el aviso de cuenta no compite con la acción de jugar: es secundario mientras quede algo de la demo por jugar en la ruta que se ve (la
  // tarjeta de objetivo, «Continuar» o la lección actual llevan la acción) y pasa a principal cuando ya no queda nada. Sin avisos de empezar
  // (test, ruta cerrada…): no se pueden usar sin cuenta. Quien acaba de hacer su primera lección y no ha elegido objetivo ve la tarjeta y, debajo, el aviso.
  // `quedaRuta`: queda algo que jugar sin cuenta en la ruta que se ve (si no, la demo de esa ruta está completa y crear cuenta pasa a ser lo principal).
  const quedaRuta=!demo||TF.some(l=>st[l.id]!=='done'&&permitidoEnDemo(l));
  const aviso=demo?(eligiendo?avisoHTML(TF,hoyPrim,demo):demoAvisoHTML(!hoyPrim&&!quedaRuta,!quedaRuta)):avisoHTML(TF,hoyPrim,demo);
  // El aviso de copia va debajo de «Hoy» (una fila compacta) y solo sale si no hay otro aviso de los de empezar; no depende de cuántas filas tenga «Hoy».
  h+=aviso+hoy+(aviso?'':respaldoHTML())+herramientaHTML()+'</div><div class="camino">';
  // Unidades de más allá de la siguiente a la actual, sin progreso: plegadas (solo cabecera y «Ver lecciones»).
  const UTR=UNITS.filter(u=>trackOf(u)===rutaVista()&&u.lessons),curL=TF.find(l=>st[l.id]==='current'),curI=curL?UTR.indexOf(curL.unit):-1,itiSig=(itinActual()||{}).sig;
  const primeraBloq=demo?UTR.find(u=>!permitidoEnDemo(u)):null;
  UNITS.filter(u=>trackOf(u)===rutaVista()).forEach(u=>{
    if(!u.lessons){
      h+=`<section class="unit soon"><div class="ban"><div><div class="u">${t.unidadN(u.n)}</div><h2>${esc(u.title)}</h2><p>${esc(u.blurb)}</p></div><span class="cnt">${t.proximamente}</span></div></section>`;
      return;
    }
    const items=FLAT.filter(l=>l.unit===u),doneN=items.filter(l=>S.done[l.id]).length,completa=doneN===items.length,abierta=ses.abiertas.has(u.id);
    const bloqU=demo&&!permitidoEnDemo(u),lejana=bloqU?!completa&&u!==primeraBloq:!completa&&curI>=0&&!S.all&&UTR.indexOf(u)>curI+1&&!doneN&&!(itiSig&&items.includes(itiSig));  // demo: la primera unidad con candado se ve abierta; las demás, plegadas
    const pliegue=completa||lejana?`<button class="btn ghost unfold" data-act="unfold" data-id="${u.id}" aria-expanded="${abierta}"${abierta?` aria-controls="camino-${u.id}"`:''}>${abierta?t.plegar:t.verLecciones}</button>`:'';
    const lig=lejana&&!abierta;  // lejana y plegada: fila ligera (sin descripción ni «Guía»), no otra cabecera navy
    h+=`<section class="unit${completa?' hecha':''}${u.caso?' final':''}${lig?' lejos':''}" aria-label="${esc(t.unidadN(u.n)+': '+u.title)}"><div class="ban"><div><div class="u">${u.caso?`<span class="fin">${t.casoFinal}</span> · `:''}${t.unidadN(u.n)}</div><h2>${esc(u.title)}</h2>${lig?'':`<p>${esc(u.blurb)}</p>`}${lig?'':botonesUnidad(u,bloqU)}${pliegue}</div><span class="cnt">${S.dominadas[u.id]?`<span class="dom">${ico('star')} ${t.dominada}</span>`:completa?t.completada:bloqU?`${icoLock}${t.demoSub}`:`${doneN} / ${items.length}`}</span>${completa||bloqU?'':`<i class="uprog" aria-hidden="true" style="--p:${Math.round(doneN/items.length*100)}%"></i>`}</div>`;
    if((completa||lejana)&&!abierta){h+='</section>';return}
    h+=`<div id="camino-${u.id}" class="path${nueva===u.id?' abre':''}" style="--n:${items.length}"><svg class="route" viewBox="0 0 100 ${items.length*RH}" preserveAspectRatio="none" aria-hidden="true">`;
    for(let k=0;k<items.length-1;k++){
      const gi=TF.indexOf(items[k]),x1=50+OFFS[gi%OFFS.length],x2=50+OFFS[(gi+1)%OFFS.length];
      const y1=k*RH+51,y2=(k+1)*RH+51,ym=(y1+y2)/2;
      h+=`<path class="${st[items[k].id]==='done'?'done':''}" d="M${x1} ${y1} C${x1} ${ym} ${x2} ${ym} ${x2} ${y2}"/>`;
    }
    h+='</svg>';
    items.forEach((l,k)=>{
      const gi=TF.indexOf(l),s=st[l.id],rec=S.done[l.id],off=OFFS[gi%OFFS.length];
      const sub=s==='done'?(rec.test?t.superadaTest:t.precision(Math.round((rec.acc||0)*100))):s==='locked'?t.bloqueada:t.nEjercicios(exCount(l));
      const pago=plusActivo()&&!puede(l,S),sinCuenta=demo&&!permitidoEnDemo(l)&&s!=='done',sub2=sinCuenta?`${icoLock}${t.demoSub}`:pago?`${icoLock}${t.plusSub}`:sub;
      const sx=sinCuenta?'locked':s;  // demo: lo que no está en la demo se ve bloqueado (al pulsarlo, lleva a la cuenta)
      const stx=t.estadoNodo[sx]+(sinCuenta?', '+t.demoCandado:pago?', '+t.plusCandado:''),vis=sx==='current'&&eligiendo?'calma':sx==='open'?'abierta':sx;  // abierta (modo pruebas) = neutra, el ámbar es solo de la lección actual; sin objetivo ni progreso, la tarjeta de objetivo es la única acción ámbar
      const fx=(entra?' ent':'')+(mov&&A&&A.hecho===l.id&&s==='done'?' crece':'')+(mov&&A&&sx==='current'?' rebote':'');
      h+=`<button class="node ${vis}${fx}" style="--i:${k};--off:${off}" data-act="open" data-id="${l.id}" aria-label="${esc(l.title)}, ${stx}"${sx==='locked'?' aria-disabled="true"':''}><span class="g">${glyph(vis,rec?rec.acc:null)}</span><span class="nt">${esc(l.title)}</span><span class="ns">${sub2}</span></button>`;
    });
    h+='</div></section>';
  });
  if(rutaVista()==='fundamental'&&CASOS)h+=`<p class="src">${t.fuenteCasos(esc(CASOS.fuente),esc(CASOS.fecha))}</p>`;
  const bq=demo?`${icoLock}<span class="sr-only">, ${t.demoCandado}</span>`:'';
  h+=`</div></div><footer class="foot-home"><p>${cuentaActiva()?sesion()?t.pieCuenta:t.pieDemo:t.pie} <button class="link" data-act="legal">${t.avisoLegal}</button> · <button class="link" data-act="privacidad">${t.privacidad}</button> · <button class="link" data-act="glosario">${t.glosario}${bq}</button> · <button class="link" data-act="itinerarios">${t.itinerarios}${bq}</button> · <button class="link" data-act="herramientas">${t.herramientas}${bq}</button>${opinionBtn('link',' · ')} · <a class="link" href="bienvenida.html">${t.queEsRango}</a></p>${installHTML()}${DEV?`<div class="row"><button class="btn ghost" data-act="unlock">${S.all?t.rebloquear:t.desbloquear}</button><button class="btn ghost" data-act="reset">${ses.resetArm?t.reiniciarConfirma:t.reiniciar}</button></div>`:''}</footer>`;
  return h;
}

// «Danos tu opinión»: solo si hay formulario o correo de contacto configurado.
const opinionBtn=(cls='',pre='')=>opinionEnlace(OPINION,CONTACTO,t.opinionAsunto)?`${pre}<button class="${cls}" data-act="opinion">${t.opinion}</button>`:'';

// Menú de la cabecera: reutiliza las acciones del pie. Solo está en el DOM mientras está abierto (acción `menu` en app.js), para no duplicar las acciones del pie.
export function menuHTML(){
  const demo=enDemo(),it=(a,x,cls='',bq=false)=>`<li><button class="${cls}" data-act="${a}">${x}${bq?`${icoLock}<span class="sr-only">, ${t.demoCandado}</span>`:''}</button></li>`;  // demo: lo que pide cuenta lleva candado y, al pulsarlo, a la cuenta
  return `<nav class="menu-p" id="menu-p" aria-label="${t.menu}"><ul>${cuentaActiva()?it('cuenta',sesion()?t.menuCuentaActiva:t.menuCuenta):''}${it('herramientas',t.herramientas,'',demo)}${it('itinerarios',t.itinerarios,'',demo)}${it('glosario',t.glosario,'',demo)}${it('stats',t.menuProgreso)}</ul><ul class="menu-sec">${it('legal',t.avisoLegal)}${it('privacidad',t.privacidad)}${opinionBtn()?it('opinion',t.opinion):''}</ul></nav>`;
}

// Decisiones de quien empieza: solo la primera que aplique, para no apilar tarjetas.
function avisoHTML(TF,hoyPrimary,demo){
  // Mudanza desde GitHub Pages: sustituye a los demás avisos (como mucho uno). Descargar el progreso es la acción principal si «Hoy» no lleva la suya.
  if(typeof location!=='undefined'&&esBeta(location.hostname))return `<section class="demo mudanza" aria-label="${t.mudanzaAria}"><b>${t.mudanzaTitulo}</b><p>${t.mudanzaTexto}</p><div class="row"><button class="btn ${hoyPrimary?'line':'primary'}" data-act="exportar">${t.mudanzaDescargar}</button><a class="btn line" href="${DESTINO_URL}" rel="noopener">${t.mudanzaIr}</a></div></section>`;
  if(eligeObjetivo()){
    // Las demás rutas van plegadas tras «Ya sé algo» (en el DOM, ocultas, como «Más para hoy»): la tarjeta mide poco y deja ver el camino.
    const O=TRACKS.map(r=>r.id),opc=r=>`<button class="btn line" data-act="objetivo" data-track="${r}" title="${esc(t.objetivos[r][1])}">${t.objetivos[r][0]}</button>`,ab=!!ses.objMas;
    return `<section class="objetivo" aria-label="${t.objetivoTitulo}"><b>${t.objetivoTitulo}</b><div class="obj-opc"><button class="btn ${hoyPrimary?'line':'primary'} rec" data-act="objetivo" data-track="basico"><span class="rec-tag">${t.objetivoRecomendado}</span><b>${t.objetivos.basico[0]}</b><span>${t.objetivos.basico[1]}</span></button></div><button class="btn line obj-mas" data-act="objmas" aria-expanded="${ab}" aria-controls="obj-mas">${t.objetivoYaSe}</button><div class="obj-opc compacto" id="obj-mas"${ab?'':' hidden'}>${O.slice(1).map(opc).join('')}</div><div class="obj-enl">${demo?'':`<button class="btn ghost" data-act="itinerarios">${t.itinVer}</button>`}${S.intro?'':`<button class="btn ghost" data-act="intro">${t.introOpcion}</button>`}<button class="btn ghost" data-act="noobjetivo">${t.ahoraNo}</button></div></section>`;  // en demo, «¿Ya tienes cuenta?» va en el aviso de demo (demoAvisoHTML)
  }
  if(!libre(rutaVista())&&!advancedOpen())return `<section class="gate"><p>${t.bloqueoRuta}</p><div class="row"><button class="btn ${hoyPrimary?'line':'primary'}" data-act="track" data-track="basico">${t.irBasicos}</button>${S.placement?'':`<button class="btn line" data-act="test">${t.hacerTest}</button>`}<button class="btn ghost" data-act="skipbasics">${t.saltarBasicos}</button></div></section>`;
  if(S.objetivo&&rutaVista()==='basico'&&!S.placement&&!Object.keys(S.done).length)return `<section class="test" aria-label="${t.testNivel}"><div><b>${t.testPregunta}</b><span>${t.testExplica(PLACEMENT.length)}</span></div><div class="row"><button class="btn line" data-act="test">${t.hacerTest}</button><button class="btn ghost" data-act="notest">${t.ahoraNo}</button></div></section>`;
  // Aviso de base: antes de la prueba de nivel, para quien entra en una ruta avanzada sin haber hecho nada de Básico (cuentas, rentabilidad y la unidad que más le sirve).
  const base=avisoBaseLecciones();
  if(base)return `<section class="test base" aria-label="${t.baseAria}"><div><b>${t.baseTitulo}</b><span>${t.baseExplica}</span></div><div class="row">${base.map(l=>`<button class="btn line" data-act="baseunidad" data-id="${esc(l.id)}">${esc(l.unit.title)}</button>`).join('')}</div><div class="base-no"><button class="btn ghost" data-act="nobase">${t.ahoraNo}</button></div></section>`;
  // Prueba de nivel de las rutas avanzadas: para quien aún no ha hecho ninguna lección de la ruta.
  // Con Plus activo y sin acceso, la prueba solo cubre unidades gratuitas: si la ruta no tiene ninguna, no se ofrece.
  const hayPrueba=!plusActivo()||UNITS.some(u=>trackOf(u)===rutaVista()&&u.lessons&&puede(u,S));
  if(rutaVista()!=='basico'&&hayPrueba&&!S.pruebas[rutaVista()]&&!TF.some(l=>S.done[l.id]))return `<section class="test" aria-label="${t.pruebaNivel}"><div><b>${t.nivelPregunta}</b><span>${t.nivelExplica}</span></div><div class="row"><button class="btn line" data-act="nivel" data-track="${esc(rutaVista())}">${t.hacerPrueba}</button><button class="btn ghost" data-act="nonivel" data-track="${esc(rutaVista())}">${t.ahoraNo}</button></div></section>`;
  return '';
}

// Aviso de modo demo (sin cuenta): lo que incluye y cómo seguir. `primario`: sin nada más que jugar, «Crear cuenta gratis» pasa a ser el botón principal.
function demoAvisoHTML(primario,fin){
  return `<section class="demo" aria-label="${t.demoAria}"><b>${fin?t.demoFinTitulo:t.demoTitulo(DEMO_UNIDADES)}</b><p>${fin?t.demoFinTexto:t.demoTexto}</p><button class="btn ${primario?'primary':'line'}" data-act="cuenta">${t.demoCrear}</button><p class="obj-cuenta">${t.cuentaYa} <button class="link" data-act="cuenta">${t.cuentaEntrarEnl}</button></p><p class="obj-cuenta">${t.demoBeta} <button class="link" data-act="stats">${t.demoBetaEnlace}</button></p></section>`;
}

// Guardar el progreso (solo si no hay cuenta ni copia reciente): una fila compacta y secundaria bajo «Hoy».
function respaldoHTML(){
  if(!respaldoPendiente(!!sesion()))return '';
  return `<section class="respaldo-fila" aria-label="${t.respaldoTitulo}"><span>${t.respaldoBreve}</span><div class="acc"><button class="btn ghost" data-act="exportar">${t.copiaGuardar}</button><button class="btn ghost" data-act="norespaldo">${t.ahoraNo}</button></div></section>`;
}

// Línea discreta dentro de la tarjeta de la meta: racha viva sin práctica hoy y ya de tarde. Un único pulso suave por sesión.
function rachaPeligroHTML(){
  const p=rachaEnPeligro(reloj());
  if(!p)return '';
  const pulsa=movimiento()&&!ses.rachaPulso;ses.rachaPulso=true;
  return `<p class="racha-p${pulsa?' pulsa':''}"><svg viewBox="0 0 12 20" width="10" height="16" aria-hidden="true"><line x1="6" x2="6" y1="1" y2="19"/><rect x="2" y="5" width="8" height="10" rx="2"/></svg><span>${t.rachaPeligro(p.n,p.protector)}</span></p>`;
}
// «Hoy»: meta diaria, siguiente lección y repaso en una sola tarjeta. Sin nada que hacer ni XP, no sale.
function hoyHTML(st,TF,dx,crece){
  const due=enDemo()?0:srsDue().length;
  // La lección (o el examen) que toca en la ruta, siempre que haya progreso: es la acción principal del inicio.
  // Demo (sin cuenta): «Hoy» solo lleva la meta y «Continuar» dentro de las unidades de la demo; el resto (reto, repaso, Mercado, práctica,
  // casos, itinerario) pide cuenta y no se ofrece.
  const demo=enDemo(),cur0=TF.find(l=>st[l.id]==='current'),cur=!demo||(cur0&&permitidoEnDemo(cur0))?cur0:null;
  const sigue=cur&&advancedOpenFor(rutaVista())&&(S.xp>0||Object.keys(S.done).length>0);
  // Novato (pocos días y lecciones): «Hoy» es solo la meta y «Continuar» (más el repaso y el itinerario, si los hay).
  const novato=esNovato();
  const reto=novato?null:retoHoy(),hecho=retoHecho();
  const iti=demo?null:itinActual();
  if(!S.xp&&!due&&!sigue&&!iti)return {html:'',filas:0};
  // Un solo botón ámbar en «Hoy», por prioridad: Continuar, itinerario con siguiente paso, reto pendiente, repaso.
  const prim=sigue?'cont':iti&&iti.sig?'iti':reto&&!hecho?'reto':due?'srs':'';
  const cls=k=>prim===k?'primary':'line';
  const goal=`<div class="goal"><div class="goal-h"><span>${t.metaHoy}</span><span>${Math.min(dx,S.meta)} / ${esc(S.meta)} XP</span></div><div class="bar" role="progressbar" aria-label="${t.metaHoy}" aria-valuemin="0" aria-valuemax="${esc(S.meta)}" aria-valuenow="${Math.min(dx,S.meta)}"><i style="width:${Math.min(100,dx/S.meta*100)}%"></i></div>${rachaPeligroHTML()}${S.xp&&Object.values(S.diasXp||{}).filter(x=>x>0).length>=2?semanaHTML({mini:true,crece})+semanaRetoHTML()+retoAmigoHTML():''}${misionesHTML()}${novedadHoy()?`<p class="novedad">${t.novedadMisiones}</p>`:''}</div>`;
  // Filas en orden de prioridad; «Continuar» y como mucho dos más van a la vista y el resto en un plegable (en escritorio se ve todo).
  const F=[];
  if(sigue)F.push(`<div class="hoy-row cont"><div><span>${t.unidadN(cur.unit.n)} · ${esc(cur.unit.title)}</span><b>${esc(cur.title)}</b></div><button class="btn primary" data-act="open" data-id="${cur.id}">${t.continuar}</button></div>`);
  if(iti)F.push(iti.sig?`<div class="hoy-row itin-r"><div><span>${t.itinPaso(esc(t.itin[iti.it.id][0]),iti.hechas+1,iti.total)}</span><b>${esc(iti.sig.title)}</b></div><button class="btn ${cls('iti')}" data-act="itinsig">${t.itinSeguir}</button></div>`
    :`<div class="hoy-row itin-r"><div><b>${t.itinHecho}</b><span>${esc(t.itin[iti.it.id][0])}</span></div><button class="btn ${cls('iti')}" data-act="itinerarios">${t.itinResumen}</button></div>`);
  if(reto)F.push(hecho?`<div class="hoy-row reto"><div><b>${t.retoDia}</b><span>${t.retoHecho(S.reto.ok)}</span></div></div>`
    :`<div class="hoy-row reto"><div><b>${t.retoDia}</b><span>${t.retoExplica}</span></div><button class="btn ${cls('reto')}" data-act="reto">${t.responder}</button></div>`);
  if(due)F.push(`<div class="hoy-row srs"><div><b>${t.repasoDia}</b><span>${t.repasoPendiente(due)}${(n=>n?` · ${t.aprendidos(n)}`:'')(srsResumen().aprendidos)}</span></div><button class="btn ${cls('srs')}" data-act="srs">${t.repasar}</button></div>`);
  // Mercado y práctica rápida son para quien ya ha empezado: con menos de 3 lecciones hechas, «Hoy» queda más corto.
  const veterano=esVeterano();
  if(MERCADO&&veterano&&!demo){
    const m=S.mercado&&S.mercado.semana===MERCADO.semana?S.mercado:null;
    F.push(m?`<div class="hoy-row merc"><div><b>${t.mercadoTitulo}</b><span>${t.mercadoHecho(Number(m.ok)||0,Number(m.total)||0)}</span></div></div>`
      :`<div class="hoy-row merc"><div><b>${t.mercadoTitulo}</b><span>${t.mercadoExplica(MERCADO.ex.length,esc(MERCADO.hasta))}</span></div><button class="btn line" data-act="mercado">${t.responderMercado}</button></div>`);
  }
  // Práctica rápida: cinco preguntas mixtas de lo ya hecho (botón secundario).
  if(rapidaVisible()&&!demo)F.push(`<div class="hoy-row rapida"><div><b>${t.rapidaFila(RAPIDA_N)}</b><span>${t.rapidaExplica}</span></div><button class="btn line" data-act="practica">${t.rapidaBtn}</button></div>`);
  const rama=novato||demo?null:ramaFilaHoy();if(rama)F.push(rama);
  const teoria=!novato&&cur&&advancedOpenFor(rutaVista())&&guiaSinLeer(cur.unit)&&S.xp>0?cur.unit:null;
  if(teoria)F.push(`<div class="hoy-row teo"><div><b>${t.teoriaFila(esc(teoria.title),LEER_XP)}</b><span>${t.teoriaFilaNota}</span></div><button class="btn line" data-act="guiahoy" data-id="${esc(teoria.id)}" aria-label="${t.verGuia(esc(teoria.title))}">${t.leerTeoria}</button></div>`);
  // «Más para hoy» solo si quedarían ocultas 2 filas o más: con una sola de sobra, se muestra sin plegar.
  const VISTAS=novato||F.length<=3+1?F.length:3,extra=F.slice(VISTAS),ab=!!ses.hoyMas;
  const mas=extra.length?`<div class="hoy-mas" id="hoy-mas"${ab?'':' hidden'}>${extra.join('')}</div><button class="btn ghost hoy-toggle" data-act="hoymas" aria-expanded="${ab}" aria-controls="hoy-mas" data-n="${extra.length}">${ab?t.hoyMenos:t.hoyMas(extra.length)}</button>`:'';
  return {html:`<section class="hoy" aria-label="${t.hoy}">${goal}${F.slice(0,VISTAS).join('')}${mas}</section>`,filas:F.length};
}
const advancedOpenFor=r=>libre(r)||advancedOpen();

// Herramienta propia de la ruta: Operación de la semana y calculadora de tamaño (Técnico), simulador de aportaciones (Pasiva) o curva de pago (Opciones) o calculadora de DCF (Fundamental).
function herramientaHTML(){
  if(!advancedOpen())return '';
  if(rutaVista()==='tecnico'){
    // La calculadora va como segunda acción discreta dentro de la tarjeta de la Operación de la semana (o sola, sin ella).
    const fila=tit=>`<div class="simrow"><span>${tit?`<b class="simsub">${t.tamTitulo}</b>`:''}${t.tamExplica}</span><button class="btn ghost" data-act="tamano" aria-label="${t.tamTitulo}">${t.abrir}</button></div>`;
    return SEMANA?simCardHTML(fila(true)):`<section class="sim" aria-label="${t.tamTitulo}"><b>${t.tamTitulo}</b>${fila(false)}</section>`;
  }
  if(rutaVista()==='fundamental')return `<section class="sim" aria-label="${t.dcfTitulo}"><b>${t.dcfTitulo}</b><div class="simrow"><span>${t.dcfExplica}</span><button class="btn line" data-act="dcf">${t.abrir}</button></div></section>`;
  if(rutaVista()==='derivados')return `<section class="sim" aria-label="${t.pagoTitulo}"><b>${t.pagoTitulo}</b><div class="simrow"><span>${t.pagoExplica}</span><button class="btn line" data-act="pago">${t.abrir}</button></div></section>`;
  if(rutaVista()==='pasiva')return `<section class="sim" aria-label="${t.calcTitulo}"><b>${t.calcTitulo}</b><div class="simrow"><span>${t.calcExplica}</span><button class="btn line" data-act="calc">${t.abrir}</button></div></section>`;
  return '';
}

// Instalar como app: botón cuando el navegador lo ofrece (Android, Chrome); en iPhone/iPad, indicación manual.
function installHTML(){
  if(ses.installEvt)return `<button class="btn line install" data-act="install">${t.instalar}</button>`;
  const nav=typeof navigator!=='undefined'?navigator:null;
  if(nav&&/iP(hone|ad|od)/.test(nav.userAgent||'')&&!nav.standalone)return `<p>${t.instalarIos}</p>`;
  return '';
}
