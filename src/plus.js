// Rango Plus: qué es gratis y qué es de pago. Funciones puras; no activa nada por sí solo.
// Con PLUS=false (config.js) todo está abierto y la app se comporta como siempre.
// El acceso NO sale nunca de lo que guarda el usuario: S.plus (localStorage, copias importadas, fila remota de
// progreso) se descarta siempre (plusLimpio devuelve null). El acceso solo llega por `fijarAcceso`, que en el futuro
// viene también de `suscripcion.js` (la fila de la tabla `suscripciones` que sync.js lee del servidor y que solo escribe el
// webhook de Stripe; ver docs/pagos.md).
import {PLUS} from './config.js';
import {UNITS,FLAT,trackOf} from './content.js';
import {today} from './util.js';
import {suscripcion,accesoDe} from './suscripcion.js';

// Unidades de Finanzas que se quedan gratis (el resto de Finanzas es de pago).
export const FINANZAS_GRATIS=['nomina','banco','facturas','irregulares','pagardeudas','objetivofecha','sueldoreal','iabase'];
// Siempre gratis: reto, repaso espaciado, mercado, glosario, calculadoras rápidas y el test de nivel. La prueba por unidades NO está aquí: es gratis solo sobre unidades gratuitas (`pruebaGratis`).
const SIEMPRE=new Set(['reto','srs','mercado','glosario','rapida','test','weak']);
// Casos ramificados gratis: el de Básico y el de Finanzas (clave `rama:<id>`); el resto es de pago.
export const RAMAS_GRATIS=['basico-primera-01','finanzas-hipoteca-01'];
// De pago: casos reales, Operación de la semana y herramientas de ruta.
const DE_PAGO=new Set(['casos','sim','tamano','dcf','pago','calc']);

// Interruptor en tiempo de ejecución, solo para las pruebas (en producción vale PLUS).
let activo=PLUS;
export const plusActivo=()=>activo;
export const plusParaTest=v=>{activo=!!v};

const primeraUnidad=r=>UNITS.find(u=>trackOf(u)===r&&u.lessons);
// Unidad entera gratis: Básico y las 8 de Finanzas.
const unidadGratis=u=>trackOf(u)==='basico'||(trackOf(u)==='personal'&&FINANZAS_GRATIS.includes(u.id));
// La primera unidad de una ruta avanzada es gratis solo en su primera lección (y su guía).
const primeraAvanzada=u=>{const r=trackOf(u);return r!=='basico'&&r!=='personal'&&primeraUnidad(r)===u};

// `cosa`: id de lección (o de repaso «<unidad>-rev»), lección/nodo de FLAT, unidad, o una palabra clave
// (casos, sim, tamano, dcf, pago, calc, reto, srs, mercado…).
export function esGratis(cosa){
  if(cosa==null)return false;
  let x=cosa;
  if(typeof x==='string'){
    if(x.startsWith('rama:'))return RAMAS_GRATIS.includes(x.slice(5));
    if(SIEMPRE.has(x))return true;
    if(DE_PAGO.has(x))return false;
    x=FLAT.find(l=>l.id===x);if(!x)return false;
  }
  if(x.kind&&x.kind!=='lesson'&&x.kind!=='review')return true;  // reto, repaso del día, mercado, puntos débiles…
  if(x.unit){
    const u=x.unit;
    if(unidadGratis(u))return true;
    return x.kind==='lesson'&&primeraAvanzada(u)&&u.lessons[0].id===x.id;
  }
  return unidadGratis(x);  // una unidad: gratis solo si lo es entera
}
// Prueba por unidades (kind 'nivel'): gratis solo sobre unidades gratuitas. Una unidad (objeto) entra en la prueba
// gratis si lo es entera (Básico y las 8 de Finanzas); la primera lección suelta de una ruta avanzada no basta.
export const pruebaGratis=u=>!!u&&!!u.id&&unidadGratis(u);
// La guía de una unidad: gratis en las unidades gratis y en la primera de cada ruta avanzada.
export const guiaGratis=u=>!!u&&(unidadGratis(u)||primeraAvanzada(u));

// Acceso concedido por el servidor: {hasta:'AAAA-MM-DD'} o null. Es memoria de la sesión: no se guarda en
// localStorage ni en `S` (y por tanto no se copia, no se exporta y no se sube).
let accesoServidor=null;
export const accesoValido=p=>!!p&&typeof p==='object'&&!Array.isArray(p)&&typeof p.hasta==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.hasta);
export const fijarAcceso=a=>{accesoServidor=accesoValido(a)?{hasta:a.hasta}:null};
// Suscripción activa: el acceso del servidor (parámetro `acceso`, por defecto el fijado con fijarAcceso) no vencido.
// `s` (el estado) se ignora a propósito: se conserva en la firma para no tocar a quien la llama. Con PLUS apagado, todo está abierto.
export function accesoPlus(s,acceso=accesoServidor||accesoDe(suscripcion())){
  if(!activo)return true;
  return accesoValido(acceso)&&acceso.hasta>=today();
}
export const puede=(cosa,s)=>esGratis(cosa)||accesoPlus(s);
export const puedeGuia=(u,s)=>guiaGratis(u)||accesoPlus(s);

// Saneado de S.plus al cargar (localStorage, copias y estados remotos): nunca se acepta; siempre null.
export const plusLimpio=()=>null;
