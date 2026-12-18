// Arranque, navegación entre pantallas, flujo de una lección y eventos.
// Las pantallas están en views/, los tipos de ejercicio en exercises/ y el progreso guardado en state.js.
import {today,yest,shuffle,esc,fmt,opinionEnlace,semanaIso} from './util.js';
import {UNITS,FLAT,CASOS,SEMANA,MERCADO,EXBYID,PLACEMENT,EXAMEN_N,trackOf,libre,TRACKS,primeraLeccion,esPrimeraDeRuta,cuerpos,esencial,alCargar,cargarEnSegundoPlano,cargarExtras,fijarCasosIncluidos} from './content.js';
import {S,save,resetState,migrar,advancedOpen,abiertoParaTest,statuses,srsDue,srsPrioritario,srsRecord,SRS_MAX,exportar,leerCopia,importar,sumarRacha,retoHoy,sumarXp,dayXpNow,rapidaElegir,esNovato,asegurarNoNovato,notaNovedad,semanaSuperadaHito,tomarAscenso,semanaActualXp,streakNow} from './state.js';
import {$app,toast,ocultarToast,ses,anunciar,movimiento} from './ui.js';
import {setPlanCtx} from './drag.js';
import {TIPOS} from './exercises/index.js';
import {ordenFijo} from './exercises/choice.js';
import {CONTACTO,OPINION} from './config.js';
import {captchaActivo,captchaEspera,montarCaptcha,quitarCaptcha,reiniciarCaptcha,hayWidget} from './captcha.js';
import {cuentaActiva,pedirCodigo,verificarCodigo,sincronizar,cerrarSesion,borrarCuenta,sesion,fusionar,configurar,subirAlSalir,leerSuscripcion,crearPago,abrirPortal} from './sync.js';
import {compartirLogro} from './compartir.js';
import {medir,origenVisita} from './medicion.js';
import {abrirVideo,tieneVideo} from './videounidad.js';
import {sonAcierto,sonFallo,sonFin,suspenderSonido} from './sonido.js';
import {homeHTML,menuHTML,DEV} from './views/home.js';
import {lessonHTML,resultHTML,failHTML,veredictoTxt,confActiva,sinSig} from './views/lesson.js';
import {simHTML,simInfo,simValid,simSave,simHist,simulate,SIM_PLACE} from './views/sim.js';
import {tamanoHTML,tamanoOutHTML,tamanoCtrl,tamanoResumen} from './views/tamano.js';
import {pagoHTML,pagoOutHTML,pagoCtrl,pagoResumen} from './views/pago.js';
import {dcfHTML,dcfOutHTML,dcfCtrl,dcfResumen} from './views/dcf.js';
import {tamanoPosicion,pagoEstrategia,pagoCambiar,dcfValor,dcfInverso} from './herramientas.js';
import {calcHTML,calcOutHTML,calcResumen,histOutHTML,historia,CALC_CTRL,aportaciones} from './views/calc.js';
import {legalHTML,privacidadHTML,LEGAL_V} from './views/legal.js';
import {cuentaVistaHTML} from './views/cuenta.js';
import {statsHTML,statRecord,confRecord,STATS_L,flojos,icsRecordatorio} from './views/stats.js';
import {guiaHTML,abrirGuia,guiaVista,conTarjetas,marcarTarjeta,premiarGuia} from './views/guia.js';
import {glosarioHTML,listaGlosario} from './views/glosario.js';
import {ramaHTML,ramaIniciar,ramaElegir,ramaConfirmar,ramaSiguiente} from './views/rama.js';
import {diarioHTML,diarioFormHTML,diarioNuevo,diarioAbrir,diarioCampo,diarioGuardar,diarioBorrar} from './views/diario.js';
import {herramientasHTML,rapidaHTML,rapidaCtrl,rapidaOutHTML,rapidaResumen} from './views/calculadoras.js';
import {RAPIDAS_IDS} from './herramientas.js';
import {plusHTML} from './views/plus.js';
import {plusActivo,plusParaTest,puede,puedeGuia} from './plus.js';
import {itinerariosHTML} from './views/itinerarios.js';
import {ITINERARIOS,itinActual,siguientePaso} from './itinerarios.js';
import {termino,glos} from './glosario.js';
import {registrarLogros,contextoLogros} from './logros.js';
import {textoLogros} from './views/logros.js';
import {asegurarMisiones,anotarMision,cobrarMisiones} from './views/misiones.js';
import {unidadFinHTML} from './views/unidadfin.js';
import {ascensoHTML} from './views/ascenso.js';
import {introHTML,INTRO_N} from './views/intro.js';
import {textoIA} from './ia.js';
import {leerReto,enlaceReto} from './reto.js';
import {acceso,enDemo,claveBloqueo,demoParaTest,tienePlus} from './acceso.js';
import {pagosActivos,situacionPlan,confirmarSuscripcion} from './suscripcion.js';
import {t} from './textos.js';

const SRS_L={id:'srs',title:t.repasoDia,kind:'srs'};
const RETO_L={id:'reto',title:t.retoDia,kind:'reto'};
// Práctica rápida: 5 preguntas mixtas de lo ya hecho; da XP como una lección pero no cuenta como lección completada.
const RAPIDA_L={id:'rapida',title:t.rapidaTitulo,kind:'rapida'};
// Mercado de la semana: preguntas generadas cada sábado con datos reales (mercado.json). No entran en el repaso.
const MERCADO_L={id:'mercado',title:t.mercadoTitulo,kind:'mercado'};
// Test de nivel: con TEST_PASS aciertos o más se abren las demás rutas; cada unidad con sus dos preguntas
// acertadas queda marcada como completada.
const TEST_L={id:'test',title:t.testNivel,kind:'test'};
const TEST_PASS=10;

// Paso «tarjeta» de una lección: teoría intercalada antes de la primera pregunta que la usa. No es un tipo de ejercicio (no está en TIPOS):
// sin vidas, sin XP, sin confianza y sin estadísticas; solo «Entendido». `tipoDe` da a la cola un objeto con la misma interfaz.
const TARJETA={ready:()=>true,focus(){const b=$app.querySelector('[data-act=entendido]');if(b&&b.focus)b.focus({preventScroll:true})}};
const tipoDe=ex=>ex.t==='tarjeta'?TARJETA:TIPOS[ex.t];
const LADOS_D=['largo','corto'];
const VISTAS={home:homeHTML,legal:()=>legalHTML(false),sim:simHTML,calc:calcHTML,tamano:tamanoHTML,pago:pagoHTML,dcf:dcfHTML,lesson:lessonHTML,result:resultHTML,fail:failHTML,stats:statsHTML,cuenta:cuentaVistaHTML,guia:guiaHTML,glosario:glosarioHTML,herramientas:herramientasHTML,rapida:rapidaHTML,itinerarios:itinerariosHTML,privacidad:privacidadHTML,plus:plusHTML,unidadfin:unidadFinHTML,ascenso:ascensoHTML,intro:introHTML,rama:ramaHTML,diario:diarioHTML,diarioform:diarioFormHTML};
function cerrarMenu(foco){
  const p=$app.querySelector('#menu-p'),b=$app.querySelector('#menu-b');
  if(!p)return false;
  p.remove();b.setAttribute('aria-expanded','false');b.removeAttribute('aria-controls');if(foco)b.focus({preventScroll:true});
  return true;
}
// Si una pantalla falla al dibujarse (p. ej. un estado guardado con datos raros), en vez de dejar la app en blanco se
// muestra una pantalla de recuperación con el error en la consola.
function render(){
  try{pintar()}
  catch(e){
    console.error('Rango: error al dibujar la pantalla «'+ses.view+'»',e);
    $app.innerHTML=`<div class="lesson"><div class="qwrap"><h1 class="q">${t.errPantallaTitulo}</h1><p class="intro">${t.errPantallaTexto}</p></div><div class="row"><button class="btn primary" data-act="home">${t.volverInicio}</button><button class="btn line" data-act="exportar">${t.errPantallaCopia}</button></div></div>`;
    window.scrollTo(0,0);
  }
}
// Transición entre pantallas: solo cuando cambia la vista (no en redibujos de la misma), con entrada CSS en #app (data-va) en
// vez de startViewTransition: este la ejecuta de forma asíncrona y muchas acciones leen el DOM justo después de render().
// Profundidad: inicio 0, pantallas de primer nivel 1, el resto 2. Más hondo: entra desde la derecha; más arriba: desde la izquierda.
const NIVEL_VISTA={home:0,intro:1,herramientas:1,stats:1,cuenta:2,itinerarios:1,glosario:1,legal:1,privacidad:1,plus:1};
function dirVista(de,a){
  if(a==='result'||a==='unidadfin'||a==='ascenso')return 'escala';
  const x=NIVEL_VISTA[de]??2,y=NIVEL_VISTA[a]??2;
  return y<x||(y===x&&de==='guia'&&a==='lesson')?'vuelve':'avanza';
}
let vaT=0;
function pintar(){
  termOrigen=null;
  // Demo (sin cuenta): una vista que pide cuenta (por un enlace, un estado antiguo o un caso que se escape a los controles) lleva a la cuenta.
  {const k=VISTA_CLAVE[ses.view];if(k&&!acceso(k))bloquear(k)}
  // Primera pantalla de quien llega nuevo: bienvenida con «Empezar» (acepta el aviso legal y abre la primera lección). La guía de cuatro
  // tarjetas ya no es obligatoria: se ofrece en la tarjeta «¿Qué quieres aprender?» y está en Herramientas.
  if(ses.view==='home'&&S.legal<LEGAL_V){$app.innerHTML=legalHTML(S.legal>0||Object.keys(S.done).length?'reacepta':true);window.scrollTo(0,0);return}
  const mov=movimiento(),dir=mov&&ses.pintada&&ses.pintada!==ses.view?dirVista(ses.pintada,ses.view):null;
  if(ses.pintada!==ses.view)ses.reqId++;
  ses.pintada=ses.view;
  if(mov){clearTimeout(vaT);if(dir){$app.dataset.va=dir;vaT=setTimeout(()=>{delete $app.dataset.va},320)}else delete $app.dataset.va}
  $app.innerHTML=VISTAS[ses.view]();
  // CAPTCHA: solo en la pantalla de la cuenta y solo con intención del usuario (ses.captchaQuiere); al salir se quita el widget y el token.
  if(captchaActivo()){
    if(ses.view!=='cuenta'){quitarCaptcha();ses.captchaQuiere=false;ses.captchaPend=''}
    else if(ses.captchaQuiere)montarCaptcha($app.querySelector('#cuenta-captcha'),alCambiarCaptcha);
  }
  // Cuenta: el foco va al correo (o al código) solo si se llegó pulsando una entrada; eso monta el CAPTCHA (focusin). Sin sesión.
  if(ses.view==='cuenta'&&ses.cuentaFoco){const f=ses.cuentaFoco;ses.cuentaFoco=false;const i=f==='titulo'?$app.querySelector('h1'):!sesion()&&$app.querySelector('#cuenta-email,#cuenta-codigo');if(i)i.focus({preventScroll:true})}  // entrada explícita: al campo (monta el CAPTCHA); tras un candado: al título, sin cargar nada de terceros
  if(ses.view==='home')contarChip($app.querySelector('[data-hasta]'));
  if(ses.view==='home'){
    if(ses.goCur){const n=$app.querySelector('.node.current');if(n)n.scrollIntoView({block:'center'});ses.goCur=false}
    else window.scrollTo(0,ses.homeY);
  }else window.scrollTo(0,0);
  const run=ses.run;
  if(ses.view==='result')contar($app.querySelector('[data-cuenta]'));
  if(ses.view==='lesson'&&!run.checked){const T=tipoDe(run.queue[0]);if(T.focus)T.focus()}
  // Tras «Comprobar», el foco va a «Continuar»: el teclado y los lectores de pantalla siguen la explicación (Enter sigue funcionando: el global lo trata como un botón).
  else if(ses.view==='lesson'&&run.checked){const b=$app.querySelector('.fb [data-act=next]');if(b&&b.focus)b.focus({preventScroll:true})}
  // Guía: el foco va al botón principal, así el teclado y los lectores de pantalla siguen la tarjeta nueva.
  if(ses.view==='guia'||ses.view==='intro'){const b=$app.querySelector('.gnav .btn.primary');if(b&&b.focus)b.focus({preventScroll:true})}
  // Caso ramificado: el foco va al título de cada paso (lector de pantalla) o, tras decidir, al botón de continuar.
  if(ses.view==='rama'&&ses.rama){const b=ses.rama.fase==='decidir'?$app.querySelector('h1'):$app.querySelector('.btn.primary');if(b){if(b.tagName==='H1')b.setAttribute('tabindex','-1');b.focus({preventScroll:true})}}
}
// Redibuja la misma vista conservando el scroll y devolviendo el foco al botón pulsado (data-act), para ajustes en estadísticas.
function renderAqui(act){
  const y=window.scrollY;render();window.scrollTo(0,y);
  const b=$app.querySelector(`[data-act=${act}]${act==='meta'?`[data-m="${S.meta}"]`:''}`);if(b&&b.focus)b.focus({preventScroll:true});
}
// Pide a una función de pago la dirección de Stripe y navega a ella (ya validada en sync.js). En error, avisa sin salir.
function irAStripe(pedir){
  ses.pagoEnCurso=true;ses.pagoErr='';render();
  pedir().then(u=>{location.assign(u)},()=>{ses.pagoEnCurso=false;ses.pagoErr=t.suscError;render()});
}
// Vuelta de Stripe (?pago=ok): el webhook puede tardar, así que se consulta con espera creciente (~60 s). Mientras tanto
// ses.pagoConfirmando desactiva los pagos (evita una segunda suscripción); si se agota, ses.pagoSinConfirmar y sin ofrecer planes.
function esperarSuscripcion(){
  toast(t.suscConfirmando);
  return confirmarSuscripcion({leer:leerSuscripcion,tienePlus,estado:ses,sigue:()=>!!sesion(),alCambiar:ok=>{if(ok)toast(t.suscOk);redibujar(true)}});
}
// Cuenta con código: mensaje de error en su región aria-live (sin redibujar, para no perder lo escrito) y envío del código.
// El error se guarda (en ses.cuenta o, antes de enviar el código, en ses.cuentaErr) para que sobreviva a un redibujo.
const msgCuenta=txt=>{
  if((ses.cuenta?ses.cuenta.error:ses.cuentaErr)!==txt){if(ses.cuenta)ses.cuenta.error=txt;else ses.cuentaErr=txt}
  const m=$app.querySelector('#cuenta-msg');if(m&&m.textContent!==txt)m.textContent=txt;
};
const msgActual=()=>ses.cuenta?ses.cuenta.error:ses.cuentaErr;
let relojCodigo=null;
// CAPTCHA: el token es de un solo uso y el widget solo se monta con intención (escribir el correo o pedir el código).
// Los botones de envío están bloqueados solo mientras hay intención y falta el token.
const botonCodigo=b=>b.id==='cuenta-reenviar'||b.dataset&&b.dataset.act==='cuentareenviar';
// Bloqueo real (disabled): envío en curso o cuenta atrás del reenvío. Esperar al token solo lo marca con aria-disabled
// (el botón sigue enfocable y el clic deja el envío pendiente) y lo enlaza con la nota viva.
const bloqueoReal=b=>!!ses.cuentaEnviando||(botonCodigo(b)&&!!ses.cuenta&&Date.now()<ses.cuenta.hasta);
const bloqueaBoton=b=>bloqueoReal(b)||captchaEspera();
function aplicarBloqueo(b){
  if(!b)return;
  const real=bloqueoReal(b),espera=!real&&captchaEspera();
  b.disabled=real;
  if(espera){b.setAttribute('aria-disabled','true');b.setAttribute('aria-describedby','cuenta-captcha-nota')}
  else{b.removeAttribute('aria-disabled');b.removeAttribute('aria-describedby')}
}
function activarCaptcha(){
  if(!captchaActivo()||ses.view!=='cuenta')return;
  ses.captchaQuiere=true;
  montarCaptcha($app.querySelector('#cuenta-captcha'),alCambiarCaptcha);
  if(!ses.captcha)alCambiarCaptcha('espera');  // botones bloqueados y aviso hasta que llegue el token
}
function alCambiarCaptcha(estado){
  const ok=estado==='listo',enviar=$app.querySelector('[data-act=cuentaenviar]'),re=$app.querySelector('#cuenta-reenviar');
  if(estado==='fallo'){ses.captchaQuiere=false;ses.captchaPend=''}  // sin reintentos: al volver a pulsar se empieza de nuevo
  aplicarBloqueo(enviar);aplicarBloqueo(re);
  const n=$app.querySelector('#cuenta-captcha-nota');
  if(ok){
    if(n)n.remove();
    if([t.cuentaCaptchaError,t.cuentaCaptchaFalta].includes(msgActual()))msgCuenta('');
    const p=ses.captchaPend;
    if(p){ses.captchaPend='';enviarCodigo(p)}  // el usuario ya había pulsado: se envía en cuanto llega el token
  }else if(estado==='fallo'){
    if(n)n.remove();
    msgCuenta(t.cuentaCaptchaError);
  }else{
    if(!n&&captchaEspera()){const c=$app.querySelector('#cuenta-captcha');if(c){const p=document.createElement('p');p.className='note';p.id='cuenta-captcha-nota';p.setAttribute('role','status');p.textContent=t.cuentaCaptchaEspera;c.after(p)}}
    if(estado==='error')msgCuenta(t.cuentaCaptchaError);  // captcha.js reintenta solo, con espera creciente y tope
  }
}
// Supabase rechaza el token del CAPTCHA con 400 y un código/mensaje que lo menciona (p. ej. error_code «captcha_failed»).
const errorCaptcha=e=>!!e&&e.status===400&&/captcha/i.test((e.codigo||'')+' '+(e.mensaje||''));
function enviarCodigo(email){
  if(ses.cuentaEnviando)return;  // un envío en curso: ni Enter ni un segundo clic piden otro código
  if(captchaActivo()&&!ses.captcha){
    // Sin token todavía: se monta el widget (si no lo estaba) y se envía solo en cuanto llegue.
    ses.captchaPend=email;msgCuenta(t.cuentaCaptchaFalta);activarCaptcha();
    alCambiarCaptcha('espera');
    return;
  }
  ses.cuentaEnviando=true;
  const b=$app.querySelector('[data-act=cuentaenviar],[data-act=cuentareenviar]');aplicarBloqueo(b);
  const tk=ses.captcha;if(captchaActivo())reiniciarCaptcha();  // el token se usa una sola vez
  pedirCodigo(email,tk).then(()=>{
    ses.cuentaEnviando=false;ses.cuentaErr='';
    ses.cuenta={email,hasta:Date.now()+60000,error:'',codigo:''};
    if(ses.view==='cuenta'){render();const i=$app.querySelector('#cuenta-codigo');if(i)i.focus({preventScroll:true})}
    clearTimeout(relojCodigo);
    relojCodigo=setTimeout(()=>{aplicarBloqueo($app.querySelector('#cuenta-reenviar'));const n=$app.querySelector('#cuenta-espera');if(n)n.remove()},60000);
  },e=>{
    ses.cuentaEnviando=false;if(b&&b.isConnected)aplicarBloqueo(b);  // con CAPTCHA espera al token nuevo (y al reenviar, a la cuenta atrás)
    // El token ya se descartó y el widget se reinició al enviar; si falló el CAPTCHA, se avisa de eso y no de un fallo de envío.
    msgCuenta(errorCaptcha(e)?t.cuentaCaptchaError:e&&e.status===429?t.cuentaMuchos:t.cuentaEnviarError);
  });
}
// Resultado: los XP ganados suben de 0 a su valor en medio segundo (no con «reducir movimiento»).
function contar(el){
  if(!el||typeof requestAnimationFrame!=='function'||typeof matchMedia!=='function'||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  const fin=+el.dataset.cuenta,t0=performance.now(),paso=ahora=>{
    if(!el.isConnected)return;
    const k=Math.min(1,(ahora-t0)/500);el.textContent='+'+fmt(Math.round(fin*(1-(1-k)*(1-k))),0);
    if(k<1)requestAnimationFrame(paso);
  };
  if(fin>0)requestAnimationFrame(paso);
}
// Inicio tras una lección: la píldora de XP cuenta desde el valor anterior (data-de) hasta el nuevo (data-hasta).
function contarChip(el){
  if(!el||typeof requestAnimationFrame!=='function'||!movimiento())return;
  const de=+el.dataset.de,fin=+el.dataset.hasta,t0=performance.now(),paso=ahora=>{
    if(!el.isConnected)return;
    const k=Math.min(1,(ahora-t0)/600);el.textContent=fmt(Math.round(de+(fin-de)*(1-(1-k)*(1-k))),0);
    if(k<1)requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}
// herrDesde: la calculadora se abrió desde Herramientas (su «Volver» regresa allí); desde el inicio, vuelve al inicio.
// Rango Plus (solo con PLUS activado): lo de pago, sin acceso, abre la pantalla «Rango Plus» en vez de su contenido.
const abrirPlus=()=>{ses.plusDesde=ses.view==='herramientas'?'herramientas':'home';ir('plus')};
const irHerr=v=>{if(bloqueado(v))return;if(plusActivo()&&!puede(v,S)){abrirPlus();return}ir(v)};
// Demo (sin cuenta, src/acceso.js): `bloqueado(cosa)` es la puerta de todos los puntos de entrada. Si `cosa` no está en la demo, abre la cuenta con el
// motivo y con foco en el correo, recuerda de dónde se vino (el «volver» de la cuenta regresa ahí, sin perder la lección, la guía o el resultado) y
// devuelve true (quien llama no hace nada más). Con sesión, o fuera de getrango.app y localhost, siempre devuelve false.
const VUELVE_A=['home','stats','lesson','guia','result','unidadfin','plus'];
const VISTA_CLAVE={sim:'sim',calc:'calc',tamano:'tamano',pago:'pago',dcf:'dcf',glosario:'glosario',herramientas:'herramientas',rapida:'calcrapida',itinerarios:'itinerarios',diario:'diario',diarioform:'diario',rama:'rama'};
function bloquear(cosa){
  ses.cuentaMotivo=t.demoMotivo(t.demoAcciones[claveBloqueo(cosa)]||t.demoAcciones.otro);
  ses.cuentaDesde=VUELVE_A.includes(ses.view)?ses.view:'home';
  ses.cuentaFoco='titulo';ses.view='cuenta';
}
function bloqueado(cosa){
  if(acceso(cosa))return false;
  if(ses.view==='home')ses.homeY=window.scrollY;
  bloquear(cosa);render();return true;
}
const ir=v=>{if(ses.view==='home'){ses.homeY=window.scrollY;ses.herrDesde=false}else if(ses.view==='herramientas')ses.herrDesde=true;ses.view=v;render()};

// Lección: el primer ejercicio fijo sale siempre primero, el resto se baraja y, al final, un caso real al azar (si hay datos).
// Repaso de unidad: 5 al azar de sus lecciones. Repaso del día: los fallos que tocan hoy.
// Puntos débiles: los ejercicios que más fallas (estadísticas locales).
// Prueba de nivel de una ruta avanzada: dos preguntas por unidad, en orden; se para en la primera unidad con un fallo.
// Se prefieren preguntas de elegir o calcular (las de gráfico dependen más del dibujo que del concepto).
const preguntaNivel=l=>l.ex.find(e=>e.t==='choice'||e.t==='num')||l.ex[0];
const idsNivel=u=>u.lessons.slice(0,2).map(l=>preguntaNivel(l).id);
// Con Plus activo y sin acceso, la prueba solo usa unidades gratuitas (con PLUS=false, todas).
const unidadesNivel=track=>UNITS.filter(u=>trackOf(u)===track&&u.lessons&&(!plusActivo()||puede(u,S)));
function preguntasNivel(track){
  return unidadesNivel(track).flatMap(u=>u.lessons.slice(0,2).map(preguntaNivel));
}
// Unidad superada en una prueba: todas sus lecciones y su examen quedan completados (si no lo estaban).
const marcarUnidad=u=>FLAT.filter(l=>l.unit===u).forEach(l=>{if(!S.done[l.id])S.done[l.id]={acc:1,test:true}});
const esPrueba=L=>L.kind==='test'||L.kind==='nivel';
// Variantes: fuera de la lección (examen, repaso, puntos débiles), un ejercicio de cálculo con `variantes` sale al azar
// con sus cifras originales o con las de una variante, para que no se responda de memoria. Conserva su id.
const conVariante=e=>{
  if(!e.variantes||!e.variantes.length)return e;
  const k=Math.floor(Math.random()*(e.variantes.length+1));
  return k?Object.assign({},e,e.variantes[k-1]):e;
};
// Los ejercicios y las guías completos llegan en segundo plano (content.js); antes de jugar o abrir una guía se espera a
// las rutas que hagan falta y, además, a los casos reales y al glosario (`esencial()`). Devuelve true si ha tenido que esperar (y repetirá `f` al llegar); sin espera, false y sigue.
// Cada petición lleva un token (ses.reqId): una nueva sustituye a la anterior y cambiar de pantalla (pintar) invalida las pendientes,
// así una descarga que llega tarde no abre nada.
function esperar(rutas,f){
  const a=cuerpos(rutas),b=esencial(),p=a&&b?Promise.all([a,b]):a||b;if(!p)return false;
  const id=++ses.reqId;toast(t.cargandoContenido);
  p.then(()=>{if(id===ses.reqId){ocultarToast();f()}},()=>{if(id===ses.reqId)toast(t.contenidoError)});
  return true;
}
// Rutas de un grupo de ejercicios (el esqueleto ya dice a qué lección y unidad pertenece cada uno).
const rutasDe=ex=>[...new Set(ex.map(e=>{const l=FLAT.find(x=>x.id===e.lesson);return l?trackOf(l.unit):null}).filter(Boolean))];
function startRun(L,pre){
  if(bloqueado(L))return;
  let sel=pre;
  if(!sel)sel=L.kind==='srs'?(d=>shuffle(d.filter(srsPrioritario)).concat(shuffle(d.filter(e=>!srsPrioritario(e)))))(srsDue()).slice(0,SRS_MAX)
    :L.kind==='weak'?shuffle(flojos(SRS_MAX,L.destreza))
    :L.kind==='reto'?[retoHoy()].filter(Boolean)
    :L.kind==='rapida'?rapidaElegir():null;
  if(esperar(sel?rutasDe(sel):L.unit?[trackOf(L.unit)]:L.kind==='nivel'?[L.track]:L.kind==='test'?['basico']:L.kind==='mercado'?[]:null,()=>startRun(L,sel)))return;
  const ex=L.kind==='test'?shuffle(PLACEMENT.map(u=>EXBYID.get(u)))
    :L.kind==='nivel'?preguntasNivel(L.track)
    :L.kind==='srs'?sel.map(conVariante)
    :L.kind==='reto'?sel
    :L.kind==='rapida'?sel.map(conVariante)
    :L.kind==='mercado'?(MERCADO?MERCADO.ex.slice():[])
    :L.kind==='weak'?sel.map(conVariante)
    :L.kind==='review'?shuffle(L.unit.lessons.flatMap(l=>l.ex)).slice(0,EXAMEN_N).map(conVariante)
    :L.ex.slice(0,1).concat(shuffle(L.ex.slice(1))).concat(puede('casos',S)?shuffle(L.casos).slice(0,1):[]);
  if(!ex.length){ses.view='home';render();return}
  // Lección normal: la teoría que aún no se ha visto se intercala justo antes de la primera pregunta que la usa.
  const cola=conTarjetas(L,ex);
  ses.run={L,res:{},queue:cola,total:ex.length,tarj:cola.length-ex.length,tDone:0,guia:null,novato:esNovato(),done:0,lives:3,firstWrong:0,seen:new Set(),perm:new Map(),sel:null,val:'',checked:false,ok:null,t0:Date.now()};
  ses.view='lesson';render();
}
function check(){
  const run=ses.run,ex=run.queue[0];if(ex.t==='tarjeta'||run.checked)return;  // un segundo «Comprobar» (doble toque) no vuelve a corregir ni salta la explicación
  const ok=TIPOS[ex.t].correct(ex,run);
  const conf=confActiva(run,ex)?run.conf:null;  // solo si el usuario eligió y la pantalla lo ofrecía (primer intento)
  run.ok=ok;run.checked=true;run.confNota=null;
  // Solo cuenta el primer intento de cada ejercicio. En el test de nivel no hay vidas ni repaso.
  run.primero=!run.seen.has(ex);
  if(!run.seen.has(ex)){
    run.seen.add(ex);if(!ok)run.firstWrong++;
    // El test de nivel solo anota su resultado: no entra en el repaso ni en las estadísticas.
    if(esPrueba(run.L))run.res[ex.id]=ok;else{
      const nuevo=srsRecord(ex,ok,run.L.kind==='srs',conf);statRecord(ex,ok);
      if(conf){confRecord(conf,ok);run.confNota=!ok&&conf==='s'?t.confSeguroFallo:nuevo?t.confDudaOk:null}
    }
  }
  if(!ok&&!esPrueba(run.L))run.lives--;
  // Refuerzo: sonido y mensaje de ánimo (en una racha de 3 o más aciertos a la primera, la cuenta).
  const unaVez=run.primero;
  if(unaVez){run.racha=ok?(run.racha||0)+1:0;if(!esPrueba(run.L)&&!run.novato)anotarMision('racha',run.racha,'max');save()}  // un solo save() por primer intento
  const al=l=>l[Math.floor(Math.random()*l.length)];
  run.msg=ok?(unaVez&&run.racha>=3?t.animoRacha(run.racha):al(t.animoOk)):al(t.animoFallo);
  (ok?sonAcierto:sonFallo)();
  anunciar(veredictoTxt(run));
  try{if(typeof navigator!=='undefined'&&navigator.vibrate)navigator.vibrate(ok?12:[30,50,30])}catch(e){}
  render();
}
function next(){
  const run=ses.run,ex=run.queue.shift();
  if(run.ok||esPrueba(run.L))run.done++;
  else{
    // En examen, repaso, práctica y puntos débiles el ejercicio fallado puede volver con otra variante numérica (sigue contando como ya visto).
    const v=['review','srs','weak','rapida'].includes(run.L.kind)?conVariante(ex):ex;
    if(v!==ex&&run.seen.has(ex))run.seen.add(v);
    run.queue.push(v);
  }
  if(run.L.kind==='nivel'&&!run.ok){finishNivel();return}
  if(!run.ok&&run.lives<=0){ses.view='fail';render();return}
  if(run.queue.length===0){finish();return}
  run.sel=null;run.conf=null;run.val='';run.checked=false;run.ok=null;render();
}
function finishNivel(){
  const run=ses.run,track=run.L.track,res=run.res,superadas=[];
  const unidades=unidadesNivel(track);
  for(const u of unidades){
    if(!idsNivel(u).every(x=>res[x]))break;
    superadas.push(u.title);marcarUnidad(u);
  }
  S.pruebas[track]={unidades:superadas.length,date:today()};
  save();
  ses.lastRes={nivel:true,track,superadas,total:unidades.length,title:run.L.title};
  ses.view='result';render();
}
function finishTest(){
  const res=ses.run.res,score=Object.values(res).filter(Boolean).length,total=PLACEMENT.length,dominadas=[];
  UNITS.filter(u=>trackOf(u)==='basico'&&u.gate!==false&&u.lessons).forEach(u=>{
    const ids=PLACEMENT.filter(x=>u.lessons.some(l=>l.id===EXBYID.get(x).lesson));
    if(ids.length&&ids.every(x=>res[x])){
      dominadas.push(u.title);marcarUnidad(u);
    }
  });
  const abre=score>=TEST_PASS;
  if(abre)S.skipBasics=true;
  S.placement={score,total,date:today()};
  save();
  ses.lastRes={test:true,score,total,dominadas,abre,title:TEST_L.title};
  ses.view='result';render();
}
function finish(){
  const run=ses.run;
  sonFin();
  if(run.L.kind==='test'){finishTest();return}
  if(run.L.kind==='nivel'){finishNivel();return}
  const right=run.total-run.firstWrong,acc=right/run.total,xp=right*10+(run.firstWrong===0?10:0),hoy=today();
  // Medición anónima (solo recuentos, sin leer el progreso guardado): cada lección terminada, con su ruta, y `leccion1` al terminar la primera lección
  // de Básico (puede contar repeticiones: quien la repite vuelve a sumar).
  if(run.L.kind==='lesson'&&run.L.unit){const ruta=trackOf(run.L.unit);if(ruta==='basico'&&esPrimeraDeRuta(run.L))medir('leccion1');medir('leccion',{r:ruta})}
  const racha=run.guia?run.guia.racha:sumarRacha();  // con el premio de la guía dentro de la lección, el día ya se contó allí
  if(racha.usado)toast(t.protectorUsado);else if(racha.ganado)toast(t.protectorGanado);
  const gu=run.guia,xpAntes=gu?gu.xpAntes:S.xp,dayAntes=gu?gu.dayAntes:dayXpNow();  // gu: guía completada con las tarjetas de esta lección (ya sumada)
  // Un novato no tiene misiones ni hito de semana en esta sesión (las misiones empiezan en la siguiente). Vale lo que era al empezar la
  // lección (`run.novato`): el XP de una guía premiada dentro de ella o de otro día puede sacarlo de novato a mitad.
  const novato0=run.novato;
  if(!novato0)asegurarMisiones(hoy);  // antes de sumar nada: los contadores de las misiones de hoy parten de cero
  sumarXp(xp,hoy);
  const lec=run.L.kind==='lesson'||run.L.kind==='review';
  const prev=lec?S.done[run.L.id]:null;
  if(lec)S.done[run.L.id]={acc:Math.max(acc,prev?prev.acc:0)};
  notaNovedad(novato0,hoy);
  // Hitos para celebrar en el resultado: lección perfecta, meta diaria cruzada, racha que sube hoy y unidad completada con esta lección.
  const perfecta=run.total>1&&run.firstWrong===0,meta=dayAntes<S.meta&&S.dayXp>=S.meta,rachaNueva=racha.usado!==undefined;
  const unidadHecha=lec&&!prev&&!!run.L.unit&&FLAT.filter(l=>l.unit===run.L.unit).every(l=>S.done[l.id]);
  // Examen de la unidad sin un solo fallo a la primera: unidad dominada.
  const dominada=run.L.kind==='review'&&run.firstWrong===0;
  if(dominada)S.dominadas[run.L.unit.id]=today();
  if(run.L.kind==='reto')S.reto={fecha:hoy,ok:run.firstWrong===0};
  if(run.L.kind==='mercado')S.mercado={semana:MERCADO.semana,ok:right,total:run.total};
  // Logros: contadores (lecciones perfectas y repasos del día) y niveles que suben con esta sesión.
  if(perfecta&&lec)S.stats.perfectas=(S.stats.perfectas||0)+1;
  if(run.L.kind==='srs')S.stats.repasos=(S.stats.repasos||0)+1;
  // Misiones diarias: contadores de esta sesión y cobro de las cumplidas (+10 XP cada una, +20 con las tres).
  if(!novato0){
    if(lec)anotarMision('lecciones');
    if(perfecta&&lec)anotarMision('perfecta');
    if(run.L.kind==='srs')anotarMision('repaso');
    if(run.L.kind==='rapida')anotarMision('rapida');
  }
  let misiones=novato0?null:cobrarMisiones(hoy);
  const semanaSup=novato0?null:semanaSuperadaHito();
  if(gu&&gu.mis)misiones=misiones?{nuevas:[...gu.mis.nuevas,...misiones.nuevas],xp:gu.mis.xp+misiones.xp,todas:gu.mis.todas||misiones.todas}:gu.mis;
  const logros=registrarLogros(S,contextoLogros(),hoy);
  const ascenso=tomarAscenso();  // rango nuevo por el XP de esta sesión (lección, guía premiada dentro de ella y misiones) o de algo anterior fuera de lección
  // Tiempo dedicado (minutos, para las estadísticas): se cuenta como mucho media hora por sesión.
  S.stats.min=(S.stats.min||0)+Math.min(30,(Date.now()-run.t0)/60000);
  save();
  // El inicio anima al volver: XP desde el valor de antes de la primera lección pendiente de mostrar y la vela recién hecha.
  ses.anim={xpDe:ses.anim?ses.anim.xpDe:xpAntes,hecho:lec&&!prev?run.L.id:null};
  ses.lastRes={xp,xpGuia:gu?gu.xp:0,xpMis:misiones?misiones.xp:0,acc,title:run.L.title,srs:!lec,kind:run.L.kind,fallos:run.firstWrong,total:run.total,dominada,sig:siguientePaso(run.L),perfecta,meta,rachaNueva,unidadHecha,unidad:unidadHecha?run.L.unit.id:null,ruta:lec&&run.L.unit?trackOf(run.L.unit):null,prueba:lec&&esPrimeraDeRuta(run.L)&&trackOf(run.L.unit)!=='basico',primera:lec&&!prev&&Object.keys(S.done).length===1,misiones,semanaSup,logros,ascenso};
  ses.view='result';render();
  if(logros.length)anunciar(textoLogros(logros));
}

let termOrigen=null;
function cerrarTermino(volver){
  const d=$app.querySelector('.glos'),f=$app.querySelector('.glos-fondo');if(d)d.remove();if(f)f.remove();
  $app.querySelectorAll('[data-glos-inert]').forEach(x=>{x.inert=false;x.removeAttribute('inert');x.removeAttribute('data-glos-inert')});
  if(volver&&termOrigen&&termOrigen.isConnected)termOrigen.focus({preventScroll:true});
  termOrigen=null;
}

// Líneas arrastrables: el ejercicio «plan» en una lección o el plan de la Operación de la semana.
fijarCasosIncluidos(()=>puede('casos',S));
setPlanCtx(()=>{
  if(ses.view==='sim'&&ses.simDraft)return {place:SIM_PLACE,step:SEMANA.step,vals:ses.simDraft,after:simInfo};
  const run=ses.run;
  if(ses.view==='lesson'&&run&&!run.checked){const ex=run.queue[0],T=tipoDe(ex);if(T.plan)return T.plan(ex,run)}
  return null;
});
// Acción propia del tipo de ejercicio en curso (elegir opción, colocar un elemento, mover el deslizador…).
function accionEjercicio(a,b){
  const run=ses.run;if(ses.view!=='lesson'||!run||run.checked)return false;
  const ex=run.queue[0],T=tipoDe(ex),f=T.act&&T.act[a];
  if(!f)return false;f(b,run,ex);return true;
}
// Abre una lección sin mirar los bloqueos de su ruta (itinerarios: el orden lo da el itinerario).
function abrirSinBloqueo(L){
  if(bloqueado(L))return;
  if(plusActivo()&&!puede(L,S)){abrirPlus();return}
  if(esperar([trackOf(L.unit)],()=>abrirSinBloqueo(L)))return;
  ses.homeY=window.scrollY;
  startRun(L);
}
// Abre la primera lección de una ruta (botón «Empezar» y enlaces ?ruta=): sin los bloqueos de la ruta, porque es su lección de prueba. `elegida`:
// la persona ha escogido la ruta (enlace), así que no se le vuelve a preguntar «¿Qué quieres aprender?». Si ya la hizo, solo cambia de ruta.
function irARuta(r,elegida){
  if(!TRACKS.some(x=>x.id===r))r='basico';
  S.track=r;if(elegida&&!S.objetivo)S.objetivo=r;save();
  const L=primeraLeccion(r);
  ses.view='home';ses.homeY=0;ses.goCur=true;render();
  if(L&&!S.done[L.id])abrirSinBloqueo(L);
}
// Copia texto al portapapeles: la API moderna y, si falla o no existe, un textarea temporal (sin quitar el foco al botón pulsado).
async function copiarTexto(texto){
  try{if(navigator.clipboard&&navigator.clipboard.writeText){await navigator.clipboard.writeText(texto);return true}}catch(e){}
  try{
    const antes=document.activeElement,a=document.createElement('textarea');
    a.value=texto;a.setAttribute('readonly','');a.setAttribute('aria-hidden','true');a.style.cssText='position:fixed;top:0;left:-9999px;opacity:0';
    document.body.appendChild(a);a.select();
    const ok=document.execCommand&&document.execCommand('copy');
    a.remove();if(antes&&antes.focus)antes.focus({preventScroll:true});
    return !!ok;
  }catch(e){return false}
}
const ACCIONES={
  open(b){
    const L=FLAT.find(l=>l.id===b.dataset.id);
    if(!L){toast(t.contenidoError);return}  // lección que ya no existe (botón viejo, id retirado)
    const s=statuses()[L.id];
    if(bloqueado(L))return;
    if(plusActivo()&&!puede(L,S)){abrirPlus();return}
    if(s==='locked'){toast(!libre(trackOf(L.unit))&&!advancedOpen()?t.bloqueadaBasico:t.bloqueadaAnterior);return}
    if(esperar([trackOf(L.unit)],()=>ACCIONES.open(b)))return;
    ses.homeY=window.scrollY;
    startRun(L);
  },
  // Itinerarios: elegir uno, dejarlo y abrir su siguiente lección (sin los bloqueos de las rutas: el orden lo da el itinerario).
  itinerarios(){if(bloqueado('itinerarios'))return;ir('itinerarios')},
  itinsel(b){if(ITINERARIOS.some(x=>x.id===b.dataset.id)){S.itin=b.dataset.id;if(!S.objetivo)S.objetivo='ninguno';save();ses.view='home';ses.goCur=false;ses.homeY=0;render()}},
  itindejar(){S.itin=null;save();render()},
  itinsig(){const a=itinActual();if(a&&a.sig)abrirSinBloqueo(a.sig)},
  // «Siguiente lección» del resultado: abre el destino calculado al terminar (con su guía pendiente, como desde el inicio).
  siguiente(b){
    const r=ses.lastRes;if(!r||!r.sig||b.dataset.id!==r.sig.id)return ACCIONES.home();
    if(r.sig.itin){const L=FLAT.find(l=>l.id===r.sig.id);if(L)return abrirSinBloqueo(L)}
    ACCIONES.open({dataset:{id:r.sig.id}})},
  check(b){if(!b.disabled)check()},
  // Paso «tarjeta»: la marca como vista (y da el premio de la guía cuando ya están todas, sin aviso: lo recoge el resultado).
  entendido(){
    const run=ses.run;if(ses.view!=='lesson'||!run||!run.queue.length||run.queue[0].t!=='tarjeta')return;
    const p=run.queue.shift();run.tDone++;
    const nueva=marcarTarjeta(p.unit,p.tarjeta.id),prem=premiarGuia(p.unit,true);
    if(prem)run.guia=prem;
    if(nueva||prem)save();
    if(!run.queue.length){finish();return}
    run.sel=null;run.conf=null;run.val='';run.checked=false;run.ok=null;render();
  },
  next,
  // «Sin vidas»: sigue la misma lección con lo que falta (fallados y no alcanzados), con las vidas otra vez a 3. Se conservan los
  // aciertos, el XP y la precisión (solo cuenta el primer intento de cada ejercicio, y esos ya están anotados en `seen`).
  retry(){
    const run=ses.run;if(!run)return;
    if(!run.queue.some(e=>e.t!=='tarjeta')){finish();return}
    run.lives=3;run.sel=null;run.conf=null;run.val='';run.checked=false;run.ok=null;
    ses.view='lesson';render();
  },
  quit(){ses.simDraft=null;ses.view='home';ses.goCur=false;render()},
  home(){const deSim=['sim','rama','calc','tamano','pago','dcf','stats','cuenta','guia','glosario','itinerarios','herramientas','rapida','diario','diarioform'].includes(ses.view);ses.simDraft=null;ses.simLogros=null;ses.herrDesde=false;asegurarMisiones();ses.view='home';ses.goCur=!deSim;render()},
  sim(){ses.simDraft=null;irHerr('sim')},
  calc(){irHerr('calc')},
  tamano(){irHerr('tamano')},
  pago(){irHerr('pago')},
  dcf(){irHerr('dcf')},
  plusvolver(){ses.view=ses.plusDesde||'home';ses.plusDesde=null;render()},
  herramientas(){if(bloqueado('herramientas'))return;ir('herramientas')},
  // Casos ramificados: jugar, elegir, confirmar, seguir, repetir y salir (vuelve a Herramientas si se abrió desde allí).
  rama(b){if(bloqueado('rama'))return;if(plusActivo()&&!puede('rama:'+b.dataset.id,S)){abrirPlus();return}if(ramaIniciar(b.dataset.id))ir('rama')},
  ramapick(b){
    const R=ses.rama;if(!R||R.fase!=='decidir')return;
    ramaElegir(+b.dataset.i);
    $app.querySelectorAll('.rama .opt').forEach(x=>{const on=+x.dataset.i===R.sel;x.classList.toggle('sel',on);x.setAttribute('aria-pressed',String(on))});
    const c=$app.querySelector('[data-act=ramaok]');if(c)c.disabled=false;
  },
  ramaok(){if(ramaConfirmar())render()},
  ramasig(){if(ramaSiguiente())render()},
  ramarepetir(){if(ses.rama&&ramaIniciar(ses.rama.caso.id))render()},
  ramasalir(){ses.rama=null;ACCIONES.herrvolver()},
  rapida(b){if(!RAPIDAS_IDS.includes(b.dataset.id)||bloqueado('calcrapida'))return;ses.rapida=b.dataset.id;ir('rapida')},
  // Diario de operaciones: lista, formulario (nueva, editar o cerrar) y borrado con confirmación.
  diario(){if(bloqueado('diario'))return;ses.diarioTodas=false;ir('diario')},
  diamas(){ses.diarioTodas=true;render()},
  dianueva(){if(bloqueado('diario'))return;diarioNuevo();ses.view='diarioform';render();const i=$app.querySelector('#d-activo');if(i)i.focus({preventScroll:true})},
  diaeditar(b){if(!diarioAbrir(b.dataset.id))return;ses.view='diarioform';render();const i=$app.querySelector(b.dataset.cerrar?'#d-salida':'#d-activo');if(i)i.focus({preventScroll:true})},
  dialado(b){const D=ses.diario;if(!D||!LADOS_D.includes(b.dataset.v))return;D.d.lado=b.dataset.v;D.err=[];render();const f=$app.querySelector(`[data-act=dialado][data-v=${b.dataset.v}]`);if(f)f.focus({preventScroll:true})},
  diaplan(b){const D=ses.diario;if(!D||!['si','no'].includes(b.dataset.v))return;D.d.siguio=D.d.siguio===b.dataset.v?'':b.dataset.v;if(D.d.siguio!=='no')D.d.motivo='';render();const f=$app.querySelector(`[data-act=diaplan][data-v=${b.dataset.v}]`);if(f)f.focus({preventScroll:true})},
  diaguardar(){
    if(diarioGuardar()){ses.diario=null;ses.view='diario';render();toast(t.diarioGuardada);return}
    render();const e=$app.querySelector('#dErr');if(e){e.focus({preventScroll:true});e.scrollIntoView({block:'center'})}
  },
  diaborrar(){
    if(diarioBorrar()){ses.diario=null;ses.view='diario';render();toast(t.diarioBorrada);return}
    render();const b=$app.querySelector('[data-act=diaborrar]');if(b)b.focus({preventScroll:true});
  },
  diacancelar(){ses.diario=null;ses.view='diario';render()},
  herrvolver(){if(ses.herrDesde){ses.herrDesde=false;ses.view='herramientas';render()}else ACCIONES.home()},
  dcfmodo(b){if(ses.view!=='dcf'||!['directo','inverso'].includes(b.dataset.modo))return;S.dcf.modo=b.dataset.modo;save();render();const c=$app.querySelector(`[data-modo=${b.dataset.modo}]`);if(c)c.focus({preventScroll:true})},
  // − / + de un control de las herramientas (tamaño, curva de pago y DCF).
  ctlstep(b){const H=HERR[b.dataset.ns];if(!H||b.dataset.ns!==ses.view)return;const c=H.ctrl().find(x=>x[0]===b.dataset.k);if(c){herrSet(b.dataset.ns,c[0],estHerr(b.dataset.ns)[c[0]]+(+b.dataset.d)*c[4]);save();if(b.focus)b.focus({preventScroll:true})}},
  stats(){ir('stats')},
  // Pantalla de la cuenta, desde una entrada explícita (menú, aviso de copia, inicio de quien empieza o Estadísticas): `pintar` enfoca el correo.
  // Venga de donde venga (inicio, estadísticas, el aviso del resultado o del fin de unidad…), «volver» regresa a esa vista; sin motivo de bloqueo.
  cuenta(){ses.cuentaDesde=VUELVE_A.includes(ses.view)?ses.view:'home';ses.cuentaMotivo='';ses.cuentaFoco=true;ir('cuenta')},
  cuentavolver(){const d=ses.cuentaDesde;ses.cuentaMotivo='';if(d&&d!=='home'&&VUELVE_A.includes(d)){ses.view=d;render()}else ACCIONES.home()},
  logrosver(){ses.logrosTodos=!ses.logrosTodos;const y=window.scrollY;render();window.scrollTo(0,y)},
  // Guía de la unidad: desde el inicio (consulta) o desde una pregunta fallada (repaso, vuelve a la lección).
  guia(b){const u=UNITS.find(x=>x.id===b.dataset.id);if(bloqueado(u))return;if(plusActivo()&&!puedeGuia(u,S)){abrirPlus();return}if(esperar([trackOf(u)],()=>ACCIONES.guia(b)))return;abrirGuia(u,'consulta');ir('guia')},
  // «Teoría de la unidad» en «Hoy»: abre la guía de la lección actual (consulta: al cerrar vuelve al inicio).
  // Vídeo explicativo de la unidad: mismo acceso que su guía (demo y Plus); se abre en un modal propio, sin redibujar la vista.
  video(b){const u=UNITS.find(x=>x.id===b.dataset.id);if(!u||!tieneVideo(u)||bloqueado(u))return;if(plusActivo()&&!puedeGuia(u,S)){abrirPlus();return}if(abrirVideo(u,b))medir('video',{r:trackOf(u)})},
  guiahoy(b){const u=UNITS.find(x=>x.id===b.dataset.id);if(!u||!u.guia||bloqueado(u))return;if(plusActivo()&&!puedeGuia(u,S)){abrirPlus();return}if(esperar([trackOf(u)],()=>ACCIONES.guiahoy(b)))return;ses.homeY=window.scrollY;abrirGuia(u,'consulta');ses.view='guia';render()},
  guiarepaso(b){const ex=ses.run.queue[0],u=FLAT.find(l=>l.id===ex.lesson).unit;abrirGuia(u,'repaso',{tarjeta:b.dataset.g});ses.view='guia';render()},
  // Glosario: definición en una hoja inferior sin redibujar la pantalla (no se pierde la respuesta en curso).
  term(b){
    const g=termino(b.dataset.k);if(!g)return;
    cerrarTermino();
    const d=document.createElement('div');d.className='glos';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-labelledby','glos-t');
    d.innerHTML=`<b id="glos-t">${esc(g.termino)}</b><p>${esc(g.d)}</p><div class="row">${acceso('glosario')?`<button class="btn line" data-act="glosario">${t.verGlosario}</button>`:''}<button class="btn primary" data-act="termcerrar">${t.cerrar}</button></div>`;
    // Modal: el resto de la pantalla queda inerte (sin foco ni lectores) y un fondo semitransparente cierra al tocar.
    Array.from($app.children).forEach(x=>{x.setAttribute('inert','');x.setAttribute('data-glos-inert','')});
    const fondo=document.createElement('div');fondo.className='glos-fondo';fondo.setAttribute('data-act','termcerrar');fondo.setAttribute('aria-hidden','true');
    $app.appendChild(fondo);$app.appendChild(d);termOrigen=b;d.querySelector('[data-act=termcerrar]').focus({preventScroll:true});
  },
  termcerrar(){cerrarTermino(true)},
  // Menú de la cabecera: se abre y cierra sin redibujar; al abrir, el foco va a la primera opción.
  menu(){const abierto=!!$app.querySelector('#menu-b[aria-expanded=true]');if(abierto)cerrarMenu(true);else{const b=$app.querySelector('#menu-b');if(!b)return;b.insertAdjacentHTML('afterend',menuHTML());b.setAttribute('aria-expanded','true');b.setAttribute('aria-controls','menu-p');const f=$app.querySelector('#menu-p button');if(f)f.focus({preventScroll:true})}},
  glosvolver(){const v=ses.glosDesde;ses.glosDesde=null;if(v){ses.view=v;render()}else ACCIONES.home()},
  // Desde una lección o una guía, «Volver» regresa allí (la lección sigue en curso).
  glosario(){cerrarTermino();if(bloqueado('glosario'))return;ses.glosDesde=['lesson','guia'].includes(ses.view)?ses.view:null;ir('glosario');const i=$app.querySelector('#glos-q');if(i)i.focus({preventScroll:true})},
  // «¿Ves un error?»: un correo ya rellenado (si hay CONTACTO) o el aviso copiado al portapapeles.
  reportar(){
    let id,q,r='';
    if(ses.view==='guia'&&ses.guia){const c=ses.guia.unit.guia[ses.guia.i];id=`${ses.guia.unit.id}/${c.id}`;q=c.titulo}
    else if(ses.view==='lesson'&&ses.run.queue[0].t==='tarjeta'){const p=ses.run.queue[0];id=`${p.unit.id}/${p.tarjeta.id}`;q=p.tarjeta.titulo}
    else{const ex=ses.run.queue[0];id=ex.id||`caso ${ex.caso} (${ses.run.L.id})`;q=ex.q;r=TIPOS[ex.t].answer(ex)}
    const cuerpo=t.reporteCuerpo(id,q,r);
    if(CONTACTO){location.href=`mailto:${CONTACTO}?subject=${encodeURIComponent(t.reporteAsunto(id))}&body=${encodeURIComponent(cuerpo)}`;return}
    const cb=navigator.clipboard;
    if(cb&&cb.writeText)cb.writeText(cuerpo).then(()=>toast(t.reporteCopiado),()=>toast(t.reporteId(id)));else toast(t.reporteId(id));
  },
  // «Pregúntaselo a una IA»: copia al portapapeles la pregunta (con o sin la respuesta) o la tarjeta; no abre nada ni envía nada. No redibuja
  // la pantalla, no quita vidas ni cambia lo elegido: el foco vuelve al botón pulsado.
  preguntaia(b){
    let texto;
    if(ses.view==='guia'&&ses.guia)texto=textoIA('tarjeta',{tarjeta:ses.guia.unit.guia[ses.guia.i]});
    else if(ses.view==='lesson'&&ses.run){
      const ex=ses.run.queue[0];
      if(ex.t==='tarjeta')texto=textoIA('tarjeta',{tarjeta:ex.tarjeta});
      else texto=textoIA(ses.run.checked?'despues':'antes',{ex,respuesta:TIPOS[ex.t].answer(ex),orden:ses.run.perm&&ses.run.perm.get(ex)});
    }
    if(!texto)return;
    copiarTexto(texto).then(ok=>{toast(ok?t.iaCopiado:t.iaError);if(b&&b.focus&&b.isConnected)b.focus({preventScroll:true})});
  },
  // «Danos tu opinión»: el formulario en una pestaña nueva, o un correo a CONTACTO.
  opinion(){
    const u=opinionEnlace(OPINION,CONTACTO,t.opinionAsunto);
    if(!u)return;
    if(OPINION)window.open(u,'_blank','noopener');else location.href=u;
  },
  // Compartir logros: imagen generada en el dispositivo (menú del sistema o descarga).
  compartir(){
    const r=ses.lastRes,titulo=ses.view==='ascenso'?t.logroRango:ses.view==='unidadfin'?t.logroUnidad:ses.view==='result'&&r?(r.dominada?t.logroDominada:r.test||r.nivel?r.title:t.logroLeccion):t.logroRacha;
    compartirLogro(titulo).then(res=>{if(res==='descargado')toast(t.compartirDescargado)});
  },
  // Copia de seguridad del progreso (pantalla de estadísticas).
  exportar(){
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([exportar()],{type:'application/json'}));
    a.download=`rango-progreso-${today()}.json`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);toast(t.copiaDescargada);
    S.respaldo={fecha:today(),n:Object.keys(S.done).length,oculto:null};save();
    if(ses.view==='home'){ses.homeY=window.scrollY;render()}
  },
  // «Ahora no» del aviso de copia: se oculta 30 días.
  hoymas(b){const m=$app.querySelector('#hoy-mas');if(!m)return;ses.hoyMas=m.hidden;m.hidden=!ses.hoyMas;b.setAttribute('aria-expanded',String(ses.hoyMas));b.textContent=ses.hoyMas?t.hoyMenos:t.hoyMas(+b.dataset.n)},
  norespaldo(){S.respaldo=Object.assign({},S.respaldo,{oculto:today()});save();ses.homeY=window.scrollY;render()},
  importar(){const i=$app.querySelector('#imp-file');if(i)i.click()},
  impok(){if(!ses.copia)return;if(!importar(ses.copia.estado)){toast(t.copiaNoGuardada);return}ses.copia=null;render();toast(t.copiaHecha)},
  impno(){ses.copia=null;render()},
  // Bienvenida: tarjetas con los mismos gestos que la guía. «Saltar» y «Empezar» guardan la fecha; «Volver» de la consulta regresa a Herramientas.
  intro(){ses.intro={i:0,modo:'consulta'};ir('intro')},
  intronext(){if(ses.intro&&ses.intro.i<INTRO_N-1){ses.intro.i++;ses.guiaDir='sig';render()}},
  introprev(){if(ses.intro&&ses.intro.i>0){ses.intro.i--;ses.guiaDir='ant';render()}},
  introfin(){
    const consulta=ses.intro&&ses.intro.modo==='consulta';
    if(!S.intro){S.intro=today();save()}
    ses.intro=null;ses.homeY=0;
    if(consulta&&ses.herrDesde)return ACCIONES.herrvolver();
    ACCIONES.home();
  },
  guianext(){ses.guia.i++;ses.guiaDir='sig';guiaVista();render()},
  guiaprev(){ses.guia.i--;ses.guiaDir='ant';guiaVista();render()},
  guiainicio(){ses.guia.i=0;ses.guiaDir='ant';guiaVista();render();const b=$app.querySelector('.gnav .btn.primary');if(b)b.focus({preventScroll:true})},
  guiafin(){const g=ses.guia;ses.guia=null;if(g.modo==='repaso'){ses.view='lesson';render();const b=$app.querySelector('[data-act=next],[data-act=guiarepaso]');if(b&&b.focus)b.focus({preventScroll:true})}else{ses.view='home';render()}},
  weak(){ses.homeY=0;startRun(STATS_L)},
  weakd(b){ses.homeY=0;startRun(Object.assign({},STATS_L,{destreza:b.dataset.d}))},
  // Recordatorio: archivo .ics con un evento recurrente; se descarga en el dispositivo y no se envía nada.
  recordatorio(){
    const ics=icsRecordatorio({hora:S.recordatorio.hora,laborables:S.recordatorio.laborables,url:location.origin+location.pathname,hoy:new Date()});
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([ics],{type:'text/calendar;charset=utf-8'}));
    a.download='rango-recordatorio.ics';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);toast(t.recDescargado);
  },
  simsave(){if(ses.simDraft&&simValid(ses.simDraft)){simSave();ses.simDraft=null;ses.view='sim';render()}},
  unfold(b){const id=b.dataset.id,ab=ses.abiertas;if(ab.has(id))ab.delete(id);else{ab.add(id);ses.unidadNueva=id}ses.homeY=window.scrollY;render();const nb=$app.querySelector(`[data-act=unfold][data-id="${id}"]`);if(nb)nb.focus({preventScroll:true})},
  legal(){ir('legal')},
  privacidad(){ses.privDesde=['stats','cuenta'].includes(ses.view)?ses.view:'home';ir('privacidad')},
  privvolver(){ses.view=ses.privDesde||'home';ses.privDesde=null;render()},
  // «Empezar» de la primera pantalla: cuenta como aceptar el aviso legal y abre la primera lección (la de la ruta de ?ruta=, o la de Básico).
  // Reaceptación (el aviso cambió): vuelve al inicio sin tocar la ruta ni abrir lecciones.
  legalok(){S.legal=LEGAL_V;save();ses.homeY=0;render()},
  empezar(){
    if(S.legal<LEGAL_V)S.legal=LEGAL_V;
    const r=ses.rutaEnlace;ses.rutaEnlace=null;
    irARuta(r||'basico',!!r);
  },
  // Primera lección hecha: del resultado a la tarjeta «¿Qué quieres aprender?» del inicio (arriba, sin saltar a la lección actual).
  rutaelegir(){ses.view='home';ses.goCur=false;ses.homeY=0;render()},
  srs(){ses.homeY=window.scrollY;startRun(SRS_L)},
  reto(){ses.homeY=window.scrollY;startRun(RETO_L)},
  practica(){ses.homeY=window.scrollY;startRun(RAPIDA_L)},
  // Tras el resultado de la última pieza de una unidad: pantalla «Unidad completada», y desde ella la primera lección de la siguiente.
  // Ascenso de rango: pantalla propia tras el resultado; su «Continuar» sigue a la unidad completada si la hay o al destino del resultado.
  ascenso(){const r=ses.lastRes;if(!r||!r.ascenso)return ACCIONES.home();ses.view='ascenso';render()},
  ascensoseguir(){
    const r=ses.lastRes;if(!r||!r.ascenso)return ACCIONES.home();
    r.ascensoVisto=true;
    if(r.unidadHecha&&r.unidad)return ACCIONES.unidadfin();
    if(r.sig&&!sinSig(r))return ACCIONES.siguiente({dataset:{id:r.sig.id}});
    ACCIONES.home();
  },
  // Retar a un amigo: enlace a la propia app con la semana ISO, el XP de la semana y la racha (nada más). Menú de compartir o portapapeles.
  retar(){
    const xp=semanaActualXp(),racha=streakNow(),url=enlaceReto(location.href.split(/[?#]/)[0],semanaIso(),xp,racha);
    const copiar=()=>{
      const w=navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(url):Promise.reject();
      w.then(()=>toast(t.retoCopiado),()=>toast(t.retoCopiadoError));
    };
    if(navigator.share){navigator.share({title:t.nombreApp,text:t.retoTexto(xp,racha),url}).catch(e=>{if(!(e&&e.name==='AbortError'))copiar()})}
    else copiar();
  },
  unidadfin(){const r=ses.lastRes;if(!r||!r.unidad)return ACCIONES.home();ses.view='unidadfin';render()},
  unidadsig(b){if(!FLAT.some(l=>l.id===b.dataset.id))return ACCIONES.home();ACCIONES.open(b)},
  mercado(){ses.homeY=window.scrollY;startRun(MERCADO_L)},
  test(){ses.homeY=0;startRun(TEST_L)},
  nivel(b){ses.homeY=0;startRun({id:'nivel-'+b.dataset.track,title:t.pruebaNivel,kind:'nivel',track:b.dataset.track})},
  medir(){S.medir=!S.medir;save();renderAqui('medir')},
  cuentaenviar(){
    const i=$app.querySelector('#cuenta-email'),email=i?i.value.trim():'';
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){msgCuenta(t.cuentaMalCorreo);if(i)i.focus();return}
    if(!ses.cuentaEdad){msgCuenta(t.cuentaEdadFalta);const c=$app.querySelector('#cuenta-edad');if(c)c.focus();return}  // edad mínima: sin la casilla no se envía nada
    enviarCodigo(email);
  },
  cuentareenviar(){const c=ses.cuenta;if(c&&c.email&&Date.now()>=c.hasta)enviarCodigo(c.email)},
  cuentacambiar(){ses.cuenta=null;ses.cuentaEmail='';ses.captchaPend='';render();const i=$app.querySelector('#cuenta-email');if(i)i.focus({preventScroll:true})},
  cuentacodigo(){
    const c=ses.cuenta,i=$app.querySelector('#cuenta-codigo'),cod=i?i.value.replace(/\s/g,''):'';
    if(!c||!c.email||c.verificando)return;
    if(!/^\d{6,8}$/.test(cod)){msgCuenta(t.cuentaCodigoFormato);if(i)i.focus();return}
    c.verificando=true;
    verificarCodigo(c.email,cod,m=>confirm(m)).then(r=>{
      ses.cuenta=null;ses.cuentaEmail='';
      if(r==='rechazado'){toast(t.cuentaAjena);render();return}
      toast(t.cuentaHecha);
      return (sesion()?sincronizar():Promise.resolve(false)).then(ch=>redibujar(ch||ses.view==='cuenta'),()=>{if(ses.view==='cuenta')render()});
    },e=>{
      c.verificando=false;
      msgCuenta(e&&e.status===429?t.cuentaMuchos:e&&[400,401,403,422].includes(e.status)?t.cuentaCodigoMal:t.cuentaError);
      const j=$app.querySelector('#cuenta-codigo');if(j){j.focus();j.select&&j.select()}
    });
  },
  cuentacerrar(){cerrarSesion().then(()=>{ses.cuentaEmail='';toast(t.cuentaCerrada);render()})},
  cuentaborrar(){
    if(!ses.borrarArm){ses.borrarArm=true;render();setTimeout(()=>{if(ses.borrarArm){ses.borrarArm=false;if(ses.view==='cuenta')render()}},4000);return}
    ses.borrarArm=false;borrarCuenta().then(()=>{toast(t.cuentaBorrada);render()},e=>{toast(e&&e.suscripcion?t.cuentaBorrarSusc:e&&e.sinSesion?t.cuentaBorrarSinSesion:t.cuentaBorrarError);render()});
  },
  // Pagos (solo con pagosActivos): los planes y el portal abren una página de Stripe; el acceso lo da después el servidor (sync.js).
  pagar(b){
    if(!pagosActivos()||ses.pagoEnCurso)return;
    if(ses.pagoConfirmando||ses.pagoSinConfirmar)return;
    if(!sesion()){ses.cuentaDesde=VUELVE_A.includes(ses.view)?ses.view:'home';ses.cuentaMotivo=t.suscNecesitaCuenta;ses.cuentaFoco=true;ir('cuenta');return}
    if(situacionPlan()!=='sin')return;  // con plan vivo o sin haber podido leer el servidor, nada de pagar
    const plan=b.dataset.plan;if(!['mensual','anual','fundadores'].includes(plan))return;
    irAStripe(()=>crearPago(plan));
  },
  plus(){ses.plusDesde=ses.view==='cuenta'?'cuenta':'home';ir('plus')},
  portal(){if(!pagosActivos()||!sesion()||ses.pagoEnCurso||ses.pagoConfirmando)return;irAStripe(abrirPortal)},
  conf(b){
    const run=ses.run;if(!run||run.checked)return;
    run.conf=run.conf===b.dataset.c?null:b.dataset.c;
    $app.querySelectorAll('.conf [data-act=conf]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.c===run.conf)));
  },
  confianza(){S.confianza=S.confianza===false;save();renderAqui('confianza')},
  meta(b){S.meta=+b.dataset.m;save();renderAqui('meta')},
  sonido(){S.sonido=S.sonido===false;save();renderAqui('sonido');if(S.sonido===false)suspenderSonido();else sonAcierto()},
  // «Empezar desde cero» abre ya la primera lección de Básico (sin pasar por la tarjeta del test de nivel, que sigue ofreciéndose a quien elige «Ya sé algo»).
  objetivo(b){
    if(bloqueado('ruta:'+b.dataset.track))return;
    S.objetivo=b.dataset.track;S.track=b.dataset.track;save();ses.homeY=0;
    const L=S.objetivo==='basico'&&FLAT.find(l=>l.kind==='lesson'&&trackOf(l.unit)==='basico'&&!S.done[l.id]);
    if(L){render();ACCIONES.open({dataset:{id:L.id}});return}
    render();
  },
  objmas(b){const m=$app.querySelector('#obj-mas');if(!m)return;ses.objMas=m.hidden;m.hidden=!ses.objMas;b.setAttribute('aria-expanded',String(ses.objMas));if(ses.objMas){const p=m.querySelector('button');if(p)p.focus()}},
  noobjetivo(){S.objetivo='ninguno';save();render()},
  baseunidad(b){const L=FLAT.find(l=>l.id===b.dataset.id);if(L)abrirSinBloqueo(L)},
  nobase(){S.avisoBase=true;save();render()},
  nonivel(b){S.pruebas[b.dataset.track]={saltada:true};save();render()},
  notest(){S.placement={skipped:true};save();render()},
  install(){const ev=ses.installEvt;if(!ev)return;ev.prompt();ev.userChoice.finally(()=>{ses.installEvt=null;ses.homeY=window.scrollY;render()})},
  track(b){if(bloqueado('ruta:'+b.dataset.track))return;S.track=b.dataset.track;save();ses.homeY=0;render()},
  skipbasics(){if(bloqueado('skipbasics'))return;S.skipBasics=true;save();ses.homeY=0;render();toast(t.rutasAbiertas)},
  // Herramientas de desarrollo: solo aparecen con ?dev en la dirección.
  unlock(){if(!DEV)return;S.all=!S.all;save();ses.homeY=window.scrollY;render()},
  reset(){
    if(!DEV)return;
    if(!ses.resetArm){ses.resetArm=true;ses.homeY=window.scrollY;render();setTimeout(()=>{if(ses.resetArm){ses.resetArm=false;if(ses.view==='home'){ses.homeY=window.scrollY;render()}}},4000)}
    else{resetState();ses.resetArm=false;ses.homeY=0;render()}
  },
};
$app.addEventListener('click',e=>{
  const run=ses.run,svgEl=e.target.closest('.cd[tabindex],.lv');
  if(svgEl&&ses.view==='lesson'&&!run.checked){const T=tipoDe(run.queue[0]);if(T.svg)T.svg(svgEl,run);return}
  const b=e.target.closest('[data-act]');if(!b)return;
  const a=b.dataset.act;
  if(accionEjercicio(a,b))return;
  if(ACCIONES[a])ACCIONES[a](b);
});
// Calculadora de tamaño, curva de pago y DCF: cada control actualiza su cifra y los resultados sin redibujar (no se pierde el foco).
const HERR={tamano:{ctrl:tamanoCtrl,out:tamanoOutHTML,res:tamanoResumen,id:'tamOut'},pago:{ctrl:pagoCtrl,out:pagoOutHTML,res:pagoResumen,id:'pagoOut'},dcf:{ctrl:dcfCtrl,out:dcfOutHTML,res:dcfResumen,id:'dcfOut'},rapida:{ctrl:rapidaCtrl,out:rapidaOutHTML,res:rapidaResumen,id:'rapOut'}};
const estHerr=ns=>ns==='rapida'?S.rapidas[ses.rapida]:S[ns];
function herrSet(ns,k,v){
  const c=HERR[ns].ctrl().find(x=>x[0]===k);if(!c)return;
  v=Math.round((Math.min(c[3],Math.max(c[2],v))-c[2])/c[4])*c[4]+c[2];v=Math.round(Math.min(c[3],v)*1e6)/1e6;
  estHerr(ns)[k]=v;
  const inp=$app.querySelector(`#ctl-${ns}-${k}`),out=$app.querySelector(`#out-${ns}-${k}`);
  if(inp){inp.value=v;inp.setAttribute('aria-valuetext',c[5](v))}
  if(out)out.textContent=c[5](v);
  $app.querySelector('#'+HERR[ns].id).innerHTML=HERR[ns].out();
  $app.querySelector('#'+HERR[ns].id.replace('Out','Res')).textContent=HERR[ns].res();
}
const COPIA_MAX=5*1024*1024;  // una copia de seguridad real pesa unos KB: más de 5 MB no es de Rango
$app.addEventListener('change',e=>{
  if(e.target.id==='cuenta-edad'){ses.cuentaEdad=e.target.checked;if(e.target.checked&&msgActual()===t.cuentaEdadFalta)msgCuenta('');return}
  if(e.target.id==='rec-hora'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(e.target.value)){S.recordatorio.hora=e.target.value;save();return}
  if(e.target.id==='rec-dias'){S.recordatorio.laborables=e.target.value==='1';save();return}
  if(e.target.dataset&&e.target.dataset.ctl){save();return}  // herramientas: se guarda al soltar
  if(e.target.dataset&&e.target.dataset.calc&&e.target.type!=='checkbox'&&ses.view==='calc'){save();return}  // las casillas ya guardan en `input`
  if(e.target.id!=='imp-file'||!e.target.files||!e.target.files[0])return;
  if(e.target.files[0].size>COPIA_MAX){toast(t.copiaGrande);e.target.value='';return}
  const r=new FileReader();
  const campo=e.target;
  r.onerror=()=>{campo.value='';toast(t.copiaMala)};
  r.onload=()=>{const c=leerCopia(String(r.result));if(c==='nueva'||!c){campo.value='';toast(c==='nueva'?t.copiaNueva:t.copiaMala);return}ses.copia=c;render();const b=$app.querySelector('[data-act=impok]');if(b)b.focus({preventScroll:true})};
  r.readAsText(e.target.files[0]);
});
// Intención del usuario: al enfocar el correo se carga el CAPTCHA (no antes).
$app.addEventListener('focusin',e=>{if(e.target&&e.target.id==='cuenta-email')activarCaptcha()});
$app.addEventListener('input',e=>{
  if(e.target.id==='cuenta-email'){ses.cuentaEmail=e.target.value;return}
  if(e.target.id==='cuenta-codigo'&&ses.cuenta){ses.cuenta.codigo=e.target.value;return}
  if(e.target.id==='glos-q'){$app.querySelector('#glosLista').innerHTML=listaGlosario(e.target.value);return}
  // Deslizadores del simulador de aportaciones: actualizan solo el resultado, sin redibujar (no se pierde el foco).
  const k=e.target.dataset&&e.target.dataset.calc;
  if((k==='cmp'||k==='crash'||k==='hist'||k==='eur')&&ses.view==='calc'){S.calc[k]=e.target.checked;save();render();const c=$app.querySelector('#calc-'+k);if(c)c.focus({preventScroll:true});return}
  if(k&&ses.view==='calc'){
    S.calc[k]=+e.target.value;  // se guarda al soltar (evento change)
    const c=CALC_CTRL.find(x=>x[0]===k);$app.querySelector('#out-'+k).textContent=c[5](S.calc[k]);
    if(k==='peso'){$app.querySelector('#histOut').innerHTML=histOutHTML();return}
    $app.querySelector('#calcRes').textContent=calcResumen();
    $app.querySelector('#calcOut').innerHTML=calcOutHTML();return;
  }
  const d=e.target.dataset||{};
  if(d.dia&&ses.view==='diarioform'){diarioCampo(d.dia,e.target.value);return}
  if(d.ctl){const [ns,kk]=d.ctl.split(':');if(ns===ses.view&&HERR[ns])herrSet(ns,kk,+e.target.value);return}
  if(d.chk==='tamano:usarAtr'&&ses.view==='tamano'){S.tamano.usarAtr=e.target.checked;save();render();const c=$app.querySelector('#chk-tamano-usarAtr');if(c)c.focus({preventScroll:true});return}
  if(d.pagoest&&ses.view==='pago'){S.pago=pagoCambiar(S.pago,e.target.value);save();render();const c=$app.querySelector('#pago-est');if(c)c.focus({preventScroll:true});return}
  const run=ses.run;
  if(ses.view==='lesson'&&run&&!run.checked){const ex=run.queue[0],T=tipoDe(ex);if(T.input)T.input(e,run,ex)}
});
document.addEventListener('click',e=>{if(e.target.closest&&!e.target.closest('#menu-p,#menu-b'))cerrarMenu(false)});
document.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&e.target&&e.target.id==='cuenta-codigo'){e.preventDefault();ACCIONES.cuentacodigo();return}
  if(e.key==='Enter'&&e.target&&e.target.id==='cuenta-email'){e.preventDefault();ACCIONES.cuentaenviar();return}
  if(e.key==='Escape'&&cerrarMenu(true)){e.preventDefault();return}
  if(e.key==='Escape'&&$app.querySelector('.glos')){e.preventDefault();cerrarTermino(true);return}
  // Foco atrapado en la hoja del glosario: Tab da la vuelta entre sus botones.
  if(e.key==='Tab'){const g=$app.querySelector('.glos');if(g){const bs=g.querySelectorAll('button'),a=bs[0],z=bs[bs.length-1];
    if(!g.contains(document.activeElement)){e.preventDefault();z.focus()}
    else if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}
    else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}}}
  // Calculadora del ejercicio «num»: teclado físico y Escape dentro del panel.
  if(ses.view==='lesson'&&ses.run&&!ses.run.checked&&e.target.closest&&e.target.closest('.calc-p')&&TIPOS.num.calcKey(e,ses.run)){e.preventDefault();return}
  // Guía: flechas izquierda y derecha para pasar tarjetas.
  if(ses.view==='guia'&&ses.guia&&!$app.querySelector('.glos')){
    const g=ses.guia,n=g.unit.guia.length;
    if(e.key==='ArrowRight'&&g.i<n-1){e.preventDefault();ACCIONES.guianext()}
    else if(e.key==='ArrowLeft'&&g.i>0){e.preventDefault();ACCIONES.guiaprev()}
    return;
  }
  // Bienvenida: flechas izquierda y derecha, como en la guía.
  if(ses.view==='intro'&&ses.intro&&!$app.querySelector('.glos')){
    if(e.key==='ArrowRight')ACCIONES.intronext();else if(e.key==='ArrowLeft')ACCIONES.introprev();
    return;
  }
  if(ses.view!=='lesson'||$app.querySelector('.glos'))return;
  const el=e.target,run=ses.run,T=tipoDe(run.queue[0]);
  // Teclas 1-9: eligen la opción en esa posición (preguntas de elegir), sin estar escribiendo en un campo.
  if(/^[1-9]$/.test(e.key)&&!run.checked&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!(el.closest&&el.closest('input,textarea'))){
    const b=$app.querySelectorAll('.opts>.opt[data-act=pick]')[+e.key-1];
    if(b){e.preventDefault();b.click()}
    return;
  }
  if((e.key==='Enter'||e.key===' ')&&el.closest&&el.closest('.cd[tabindex],.lv')&&!run.checked){e.preventDefault();if(T.svg)T.svg(el.closest('.cd,.lv'),run);return}
  // Enter mantenido (auto-repetición) no debe comprobar y saltar la explicación de un golpe.
  if(e.key==='Enter'&&e.repeat&&el.closest&&el.closest('[data-act=next]')){e.preventDefault();return}  // el foco ya está en «Continuar»: mantener Enter no debe saltar la explicación
  if(e.key!=='Enter'||e.repeat)return;
  // Paso «tarjeta»: Enter equivale a «Entendido» (si el foco está en otro botón, ese botón hace lo suyo).
  if(run.queue[0].t==='tarjeta'){if(!(el.closest&&el.closest('button'))){e.preventDefault();ACCIONES.entendido()}return}
  // Enter sobre la opción ya elegida la comprueba; sobre cualquier otro botón, hace lo que haga ese botón.
  const opcion=el.closest&&el.closest('.opts>.opt[data-act=pick]'),elegida=opcion&&!run.checked&&+opcion.dataset.i===run.sel;
  if(el.closest&&el.closest('button')&&!elegida)return;
  if(elegida){e.preventDefault();check();return}
  if(run.checked){e.preventDefault();next()}
  else if(T.enter&&T.enter(el,run)){e.preventDefault();check()}
});

// Guía: deslizar el dedo en horizontal pasa de tarjeta (más de 50 px y más horizontal que vertical).
let toque=null;
$app.addEventListener('pointerdown',e=>{if((ses.view==='guia'||ses.view==='intro')&&e.pointerType!=='mouse')toque={x:e.clientX,y:e.clientY}});
$app.addEventListener('pointerup',e=>{
  if(!toque||!['guia','intro'].includes(ses.view)||$app.querySelector('.glos')){toque=null;return}
  const dx=e.clientX-toque.x,dy=e.clientY-toque.y,g=ses.guia;toque=null;
  if(Math.abs(dx)<50||Math.abs(dx)<Math.abs(dy)*1.5)return;
  if(ses.view==='intro'){if(dx<0)ACCIONES.intronext();else ACCIONES.introprev();return}
  if(dx<0&&g.i<g.unit.guia.length-1)ACCIONES.guianext();else if(dx>0&&g.i>0)ACCIONES.guiaprev();
});

// Enlace directo a la política de privacidad (desde bienvenida.html): «./?privacidad» la abre sin pedir antes el aviso legal.
// «Volver» lleva al inicio, que sí pide aceptar el aviso. Va en la query (la cuenta entra con un código, no con la dirección).
// Medición anónima: una visita por carga de la app, con su origen (utm_source o dominio del referrer externo), leído antes de limpiar la dirección.
if(typeof location!=='undefined')medir('visita',{o:origenVisita(location.search,typeof document!=='undefined'?document.referrer:'',location.hostname)});
if(typeof location!=='undefined'&&/[?&]privacidad\b/.test(location.search||'')){
  ses.view='privacidad';ses.privDesde='home';
  const q=new URLSearchParams(location.search);q.delete('privacidad');const r=q.toString();
  history.replaceState(null,'',location.pathname+(r?'?'+r:'')+(location.hash||''));
}
// Igual con «./?legal»: abre el aviso legal en modo lectura (sin botón de aceptar) y limpia el parámetro de la dirección.
if(typeof location!=='undefined'&&/[?&]legal\b/.test(location.search||'')){
  ses.view='legal';
  const q=new URLSearchParams(location.search);q.delete('legal');const r=q.toString();
  history.replaceState(null,'',location.pathname+(r?'?'+r:'')+(location.hash||''));
}
// Vuelta del pago de Stripe («./?pago=ok» o «?pago=cancelado»): se quita de la dirección y, con los pagos activos, se avisa
// (con ok se consulta la suscripción en el servidor al sincronizar, más abajo). Sin pagos activos se ignora.
if(typeof location!=='undefined'&&/[?&]pago=/.test(location.search||'')){
  const q=new URLSearchParams(location.search),v=q.get('pago');q.delete('pago');const r=q.toString();
  history.replaceState(null,'',location.pathname+(r?'?'+r:'')+(location.hash||''));
  if(pagosActivos()&&(v==='ok'||v==='cancelado'))ses.pagoVuelta=v;
  // La vuelta se trata ANTES del primer render() (sin parpadeo del inicio): con cuenta y sesión, la pantalla del plan con la
  // confirmación en curso. Sin aceptar aún el aviso legal no se salta esa pantalla (la confirmación sigue en segundo plano).
  if(ses.pagoVuelta==='ok'&&cuentaActiva()&&sesion()){ses.pagoConfirmando=true;if(S.legal>=LEGAL_V){ses.view='plus';ses.plusDesde='home'}}
}
// Enlace de un amigo («./?reto=2026-W50.180.5»): se valida con rigor (forma, semana actual o anterior, XP y racha en rango), se guarda
// como S.retoAmigo y se quita de la dirección. Un código no válido se ignora sin avisar. Un reto de una semana anterior al guardado no lo pisa.
if(typeof location!=='undefined'&&/[?&]reto=/.test(location.search||'')){
  const q=new URLSearchParams(location.search),r=leerReto(q.get('reto'));
  if(r&&!(S.retoAmigo&&S.retoAmigo.semana>r.semana)){S.retoAmigo=r;save()}
  q.delete('reto');const rest=q.toString();
  history.replaceState(null,'',location.pathname+(rest?'?'+rest:'')+(location.hash||''));
}
// Enlace directo desde un vídeo («./?ruta=tecnico»): lleva a la primera lección de esa ruta (el valor se valida contra las rutas con contenido;
// uno desconocido se ignora). Se quita de la dirección y combina con utm_*. Un usuario nuevo pasa antes por la bienvenida («Empezar»).
if(typeof location!=='undefined'&&/[?&]ruta=/.test(location.search||'')){
  const q=new URLSearchParams(location.search),v=q.get('ruta');q.delete('ruta');const r=q.toString();
  history.replaceState(null,'',location.pathname+(r?'?'+r:'')+(location.hash||''));
  if(TRACKS.some(x=>x.id===v))ses.rutaEnlace=v;
}
// Parámetros de campaña (utm_*, de los enlaces compartidos): la app los ignora y los quita de la dirección.
if(typeof location!=='undefined'&&/[?&]utm_/.test(location.search||'')){
  const q=new URLSearchParams(location.search);[...q.keys()].filter(k=>k.startsWith('utm_')).forEach(k=>q.delete(k));const r=q.toString();
  history.replaceState(null,'',location.pathname+(r?'?'+r:'')+(location.hash||''));
}
render();
// Quien ya aceptó el aviso legal y llega con ?ruta= entra directo a la primera lección de esa ruta (solo desde el inicio: no pisa el aviso legal, la
// privacidad ni la vuelta de un pago). Un usuario nuevo la ve tras pulsar «Empezar».
if(ses.rutaEnlace&&S.legal>=LEGAL_V){const r=ses.rutaEnlace;ses.rutaEnlace=null;if(ses.view==='home')irARuta(r,true)}
// Tras el primer pintado, el resto del contenido en segundo plano (primero la ruta guardada). Al llegar una ruta, las
// estadísticas (que listan preguntas) se redibujan para que aparezca su texto.
// Lo diferido que usa el inicio (semana, mercado, casos ramificados y casos reales: 'hoy'), Herramientas, el simulador con datos reales
// ('historico') y el glosario se dibuja al llegar. El inicio solo se redibuja si nadie lo está tocando (menú abierto o foco en un control),
// con el mismo desplazamiento y sin animación de entrada (ses.inicioVisto ya está activo).
alCargar(k=>{
  if(k==='hoy'||k==='glosario'||k==='historico'){
    const v=ses.view,quieto=!$app.querySelector('#menu-p')&&(!document.activeElement||document.activeElement===document.body||!$app.contains(document.activeElement));
    if(v==='home'&&k==='hoy'&&quieto){ses.homeY=window.scrollY;render()}
    else if(v==='herramientas'&&k==='hoy'&&quieto)render();
    else if(v==='glosario'&&k==='glosario'&&quieto)render();
    else if(v==='calc'&&k==='historico'&&quieto)render();
    return;
  }
  // Estadísticas: al llegar una ruta se redibujan los puntos débiles, pero no si el usuario está en un campo (hora del recordatorio,
  // correo, selector…): redibujar borraría lo que escribe y le quitaría el foco.
  // Con el foco en un campo no se redibuja (se perdería lo escrito); con el foco en un botón o enlace se redibuja y se devuelve el foco
  // al mismo elemento (por id o data-act), para que «Puntos débiles» no se quede en «Cargando el contenido…».
  if(ses.view==='stats'){
    const a=document.activeElement,dentro=a&&a!==document.body&&$app.contains(a);
    if(!dentro)render();
    else if(!/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)){
      const sel=a.id?'#'+CSS.escape(a.id):a.dataset&&a.dataset.act?`[data-act="${CSS.escape(a.dataset.act)}"]`+(a.dataset.m?`[data-m="${CSS.escape(a.dataset.m)}"]`:''):'';
      const y=window.scrollY;render();window.scrollTo(0,y);
      const b=sel&&$app.querySelector(sel);if(b&&b.focus)b.focus({preventScroll:true});
    }
  }
});
// <html data-extras> avisa de que ya llegó todo lo diferido (los tests de navegador esperan a esa marca antes de mirar el inicio).
asegurarNoNovato();  // quien ya dejó de ser novato no vuelve a serlo (la poda de días no lo devuelve)
asegurarMisiones();  // las misiones de hoy se fijan al arrancar (pintar no toca S)
const marcaExtras=()=>{try{document.documentElement.dataset.extras='1'}catch(e){}};
setTimeout(()=>{cargarEnSegundoPlano(ses.rutaEnlace||S.track);cargarExtras().then(ok=>{if(ok)marcaExtras()},()=>{})},0);
// Lo diferido que falló (sin red) se reintenta al volver a la app; lo ya cargado no se vuelve a pedir.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')cargarExtras().then(ok=>{if(ok)marcaExtras()})});

// Cuenta: el acceso es con un código de un solo uso (ver «Tu cuenta»); con sesión, se fusiona con lo guardado en el servidor.
// Solo se vuelve a dibujar si cambió algo y no hay una lección en curso.
const redibujar=c=>{if(c&&['home','stats','cuenta','plus'].includes(ses.view)){if(ses.view==='home')ses.homeY=window.scrollY;render()}};
if(cuentaActiva()&&typeof location!=='undefined'){
  // Restos del enlace mágico anterior: si la dirección trae una sesión, se quita sin usarla (no se aceptan tokens por la URL).
  if(/access_token|refresh_token/.test(location.hash))history.replaceState(null,'',location.pathname+location.search);
  (sesion()?sincronizar():Promise.resolve(false))
    .then(c=>redibujar(c||ses.view==='cuenta'),()=>{if(ses.view==='cuenta')render()});
  if(ses.pagoVuelta==='ok'&&sesion())esperarSuscripcion();
  else if(ses.pagoVuelta==='cancelado')toast(t.suscCancelado);
  // Al volver con «Atrás» desde Stripe (página en caché) no debe quedar el botón de pago bloqueado.
  if(typeof window.addEventListener==='function')window.addEventListener('pageshow',e=>{if(e.persisted&&ses.pagoEnCurso){ses.pagoEnCurso=false;if(['plus','cuenta'].includes(ses.view))render()}});
  // Al volver a la app se baja, fusiona y sube (otro dispositivo pudo cambiar el progreso); al ocultarla o cerrarla, se intenta subir lo pendiente.
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible'){if(sesion())sincronizar().then(redibujar,()=>{})}
    else subirAlSalir();
  });
  if(typeof window.addEventListener==='function')window.addEventListener('pagehide',subirAlSalir);
}

// El audio se suspende al ocultar la app (no depende de la cuenta).
if(typeof document.addEventListener==='function'){
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')suspenderSonido()});
  if(typeof window.addEventListener==='function')window.addEventListener('pagehide',suspenderSonido);
}

// PWA: el service worker solo se registra servido por http(s) (no en file:// ni en los tests).
if(typeof window.addEventListener==='function'){
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();ses.installEvt=e;if(ses.view==='home'){ses.homeY=window.scrollY;render()}});
  window.addEventListener('appinstalled',()=>{ses.installEvt=null;toast(t.instalada)});
}
if(typeof navigator!=='undefined'&&'serviceWorker' in navigator&&typeof location!=='undefined'&&/^https?:$/.test(location.protocol)){
  navigator.serviceWorker.register('sw.js').catch(()=>{});
}

// API mínima para tests (test/smoke.mjs)
export const api={plusParaTest,abiertoParaTest,statuses,openPlus:()=>{ses.view='plus';render()},icsRecordatorio,sumarRacha,glos,openGlosario:()=>{ses.view='glosario';render()},migrar,exportar,leerCopia,importar,siguientePaso,FLAT,get CASOS(){return CASOS},get SEMANA(){return SEMANA},get MERCADO(){return MERCADO},PLACEMENT,simulate,simHist,aportaciones,historia,ITINERARIOS,itinActual,
  openCalc:()=>{ses.view='calc';render()},openTamano:()=>{ses.view='tamano';render()},openPago:()=>{ses.view='pago';render()},openDcf:()=>{ses.view='dcf';render()},openHerramientas:()=>{ses.view='herramientas';render()},openRapida:id=>{ses.rapida=id;ses.view='rapida';render()},dcfValor,dcfInverso,tamanoPosicion,pagoEstrategia,herrSet,openSim:()=>{ses.simDraft=null;ses.view='sim';render()},
  openStats:()=>{ses.view='stats';render()},openCuenta:()=>{ses.view='cuenta';render()},demoParaTest,enDemo,acceso,openRama:id=>{if(ramaIniciar(id)){ses.view='rama';render()}},act:(a,ds={})=>ACCIONES[a]({dataset:ds}),getView:()=>ses.view,startWeak:()=>startRun(STATS_L),
  simDraftSet:p=>{ses.simDraft=p},simSave,goHome:()=>{ses.view='home';render()},startTest:()=>startRun(TEST_L),startNivel:tr=>startRun({id:'nivel-'+tr,title:t.pruebaNivel,kind:'nivel',track:tr}),srsDue,
  acceptLegal:(conIntro=false)=>{S.legal=LEGAL_V;if(!conIntro&&!S.intro)S.intro=today()},startSrs:()=>startRun(SRS_L),startReto:()=>startRun(RETO_L),startRapida:()=>startRun(RAPIDA_L),retoHoy,ordenFijo,fusionar,configurar,pedirCodigo,verificarCodigo,activarCaptcha,hayWidget,sincronizar,cerrarSesion,borrarCuenta,sesion,setTrack:id=>{S.track=id},skipBasics:()=>{S.skipBasics=true},
  diarioCampo,homeHTML,menuHTML,privacidadHTML,legalHTML,startRun,lessonHTML,check,next,resultHTML,failHTML,render,getRun:()=>ses.run,setSel:v=>{ses.run.sel=v},setVal:v=>{ses.run.val=v},getState:()=>S};
