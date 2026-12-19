// Quién puede usar qué. Lógica pura (sin DOM). Rango funciona con cuenta; sin cuenta solo hay un MODO DEMO: las
// DEMO_UNIDADES primeras unidades de Básico (n = 1, 2 y 3), con sus lecciones, su guía y su repaso de unidad. Todo lo demás
// (resto de unidades y rutas, reto del día, repaso del día, práctica, puntos débiles, glosario, calculadoras, herramientas
// de ruta, Mercado, Operación de la semana, casos ramificados, diario, itinerarios) pide cuenta.
// El candado solo existe donde las cuentas están activas (`cuentaActiva()`: getrango.app y localhost); en
// thedoneduardo.github.io no hay demo y todo va como siempre. Con sesión (también sin conexión: cuenta la guardada) todo
// funciona como antes. No depende de S.plus ni de ABIERTO. El plan de pago es otra capa: `tienePlus()` (abajo).
// Todos los puntos de entrada de app.js (lecciones, guías, repasos, vistas, rutas) preguntan a `acceso(cosa)`.
import {UNITS,FLAT,TRACKS,trackOf,esPrimeraDeRuta,esPrimeraUnidadDeRuta} from './content.js';
import {cuentaActiva,sesion} from './sync.js';
import {suscripcion,accesoDe} from './suscripcion.js';

export const DEMO_UNIDADES=3;
// Vistas y claves que nunca se bloquean en la demo (la cuenta, el aviso legal, la privacidad, el progreso propio y la bienvenida).
const LIBRES=new Set(['home','legal','privacidad','cuenta','stats','intro','reto']);

// Interruptor solo para las pruebas (como plusParaTest): true/false fuerza el modo cuando `enDemo()` se llama sin argumentos; null (por defecto) lo decide la cuenta.
let forzado=null;
export const demoParaTest=v=>{forzado=v==null?null:!!v};

// ¿Modo demo? Solo con las cuentas activas y sin sesión. Los argumentos permiten probar la función sin tocar el entorno.
export function enDemo(cuentas,conSesion){
  if(forzado!==null&&cuentas===undefined&&conSesion===undefined)return forzado;  // con argumentos explícitos, manda lo que se pregunta
  if(cuentas===undefined)cuentas=cuentaActiva();
  if(conSesion===undefined)conSesion=!!sesion();
  return !!cuentas&&!conSesion;
}

const unidadDeLaDemo=u=>!!u&&typeof u.n==='number'&&trackOf(u)==='basico'&&u.n>=1&&u.n<=DEMO_UNIDADES;
// Resuelve `cosa` a una unidad o lección: id de lección (o «<unidad>-rev»), id de unidad, nodo de FLAT o unidad.
const resolver=x=>typeof x==='string'?(FLAT.find(l=>l.id===x)||UNITS.find(u=>u.id===x)||null):x;

// ¿Está en la demo? `cosa`: id o nodo de lección/repaso, unidad, la lección de un reto/repaso/práctica (`{kind}` sin unidad) o una
// clave de vista o herramienta («glosario», «reto», «calc», «ruta:<id>»…). Permitido: lo de las tres primeras unidades de Básico (lecciones,
// guía y repaso), la primera lección de cada ruta y la guía de su primera unidad, el reto del día, todas las rutas como vista (cada una abre
// su primera lección) y las vistas libres.
export function permitidoEnDemo(cosa){
  if(cosa==null)return false;
  if(typeof cosa==='string'){
    if(LIBRES.has(cosa))return true;
    if(cosa.startsWith('ruta:'))return TRACKS.some(r=>'ruta:'+r.id===cosa);
  }
  const x=resolver(cosa);
  if(!x)return false;
  if(x.unit)return x.kind==='lesson'?unidadDeLaDemo(x.unit)||esPrimeraDeRuta(x):x.kind==='review'&&unidadDeLaDemo(x.unit);
  if(x.kind==='reto')return true;
  return unidadDeLaDemo(x)||esPrimeraUnidadDeRuta(x);
}

// ¿Tiene Rango Plus? Solo si la ÚLTIMA respuesta del servidor en esta sesión (tabla `suscripciones`, ver suscripcion.js) dice
// trialing, active o past_due con el periodo pagado sin vencer. Es memoria de la sesión: nada de lo guardado (S.plus,
// localStorage, copias) cuenta, y es independiente de PLUS y ABIERTO. `fila` y `ahora` son para las pruebas.
export const tienePlus=(fila,ahora)=>!!accesoDe(fila===undefined?suscripcion():fila,ahora);

// Puerta única: true si `cosa` se puede usar ahora. `opc` ({cuentas, sesion}) es para las pruebas.
export function acceso(cosa,opc){
  const o=opc||{};
  return enDemo(o.cuentas,o.sesion)?permitidoEnDemo(cosa):true;
}

// Clave del motivo de un bloqueo (t.demoAcciones): para lo que no es una vista, el tipo de pieza.
export function claveBloqueo(cosa){
  if(typeof cosa==='string'){
    if(cosa.startsWith('ruta:'))return 'ruta';
    return resolver(cosa)?'unidad':cosa;
  }
  if(!cosa)return 'otro';
  return cosa.unit||cosa.lessons!==undefined?'unidad':(cosa.kind||'otro');
}
// Claves que pueden salir de claveBloqueo (las prueba test/smoke.mjs contra t.demoAcciones).
export const CLAVES_BLOQUEO=['unidad','ruta','reto','srs','rapida','weak','mercado','test','nivel','glosario','herramientas','calcrapida','sim','calc','tamano','pago','dcf','itinerarios','diario','rama','skipbasics','otro'];
