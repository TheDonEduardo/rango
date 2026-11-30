// Rango Plus: qué es gratis y qué es de pago. Funciones puras; no activa nada por sí solo.
// Con PLUS=false (config.js) todo está abierto y la app se comporta como siempre.
// Ojo: S.plus vive en localStorage y se puede editar. Antes de cobrar, el acceso real debe verificarse en el servidor.
import {PLUS} from './config.js';
import {UNITS,FLAT,trackOf} from './content.js';
import {today} from './util.js';

// Unidades de Finanzas que se quedan gratis (el resto de Finanzas es de pago).
export const FINANZAS_GRATIS=['nomina','banco','facturas','irregulares','pagardeudas','objetivofecha','sueldoreal','iabase'];
// Siempre gratis: reto, repaso espaciado, mercado, glosario, calculadoras rápidas y las pruebas de nivel.
const SIEMPRE=new Set(['reto','srs','mercado','glosario','rapida','test','weak','nivel']);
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
// La guía de una unidad: gratis en las unidades gratis y en la primera de cada ruta avanzada.
export const guiaGratis=u=>!!u&&(unidadGratis(u)||primeraAvanzada(u));

// Suscripción activa: {hasta:'AAAA-MM-DD'} y no vencida. Con PLUS apagado, todo está abierto.
export function accesoPlus(s){
  if(!activo)return true;
  const p=s&&s.plus;
  return !!p&&typeof p.hasta==='string'&&p.hasta>=today();
}
export const puede=(cosa,s)=>esGratis(cosa)||accesoPlus(s);
export const puedeGuia=(u,s)=>guiaGratis(u)||accesoPlus(s);

// Saneado de S.plus al cargar (copias y estados remotos): solo {hasta} con fecha válida; si no, null.
export const plusLimpio=p=>p&&typeof p==='object'&&!Array.isArray(p)&&typeof p.hasta==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.hasta)?{hasta:p.hasta}:null;
