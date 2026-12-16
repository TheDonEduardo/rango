// Suscripción de Rango Plus tal y como la cuenta el servidor (tabla `suscripciones`, escrita solo por el webhook de Stripe).
// Lógica pura (sin DOM). Vive solo en MEMORIA de la sesión: no se guarda en localStorage ni en `S`, no se exporta ni se sube,
// así que editar el almacenamiento no da acceso (ver docs/pagos.md). Sin conexión al abrir la app no hay Plus hasta sincronizar.
import {pagosVisibles} from './config.js';

export const PLANES=['mensual','anual','fundadores'];
// Estados de Stripe que dan acceso mientras el periodo pagado no ha terminado. `past_due` (un cobro ha fallado y Stripe reintenta)
// conserva el acceso solo con un margen corto (GRACIA_PAGO_DIAS desde `fallo_desde`) y sin pasar del fin del periodo pagado;
// `unpaid`, `canceled`, `incomplete*` y `paused` no lo dan.
export const ESTADOS_CON_ACCESO=['trialing','active','past_due'];
export const GRACIA_PAGO_DIAS=7;
// Estados con una suscripción viva en Stripe (la misma lista que ACTIVOS en el servidor): ahí se gestiona, no se vuelve a pagar.
export const ESTADOS_VIVOS=['trialing','active','past_due','unpaid','paused'];

// Pantallas de pago visibles: PAGOS=true, o localhost para pruebas. Sin `location` (Node) no hay pagos.
export const pagosActivos=()=>typeof location!=='undefined'&&pagosVisibles(location.hostname);

// Fila del servidor saneada (solo los campos que se muestran), o null.
export function filaLimpia(f){
  if(!f||typeof f!=='object'||Array.isArray(f)||typeof f.estado!=='string'||!/^[a-z_]{1,30}$/.test(f.estado))return null;
  const fin=typeof f.fin_periodo==='string'&&!isNaN(Date.parse(f.fin_periodo))?f.fin_periodo:null;
  const fallo=typeof f.fallo_desde==='string'&&!isNaN(Date.parse(f.fallo_desde))?f.fallo_desde:null;
  return {precio:PLANES.includes(f.precio)?f.precio:null,estado:f.estado,fin_periodo:fin,cancela_al_final:f.cancela_al_final===true,
    fallo_desde:fallo,tuvo:typeof f.stripe_subscription==='string'&&f.stripe_subscription.length>0};
}
// `leida`: ya se ha leído el servidor en esta sesión (aunque no hubiera fila). Sin eso, «sin suscripción» no es lo mismo que «no se sabe».
let ultima=null,leida=false;
export const fijarSuscripcion=f=>{ultima=filaLimpia(f);leida=true};
export const olvidarSuscripcion=()=>{ultima=null;leida=false};
export const suscripcion=()=>ultima;
export const suscripcionLeida=()=>leida;

// Situación del plan para la interfaz: 'desconocido' (aún no se ha podido leer el servidor), 'viva' (hay suscripción que gestionar)
// o 'sin' (ofrecer planes).
export const situacionPlan=(f=ultima,leyo=leida)=>!leyo&&!f?'desconocido':f&&ESTADOS_VIVOS.includes(f.estado)?'viva':'sin';
// La prueba gratuita de 7 días solo es para quien nunca ha tenido una suscripción: sin fila, o fila `incomplete` sin suscripción en Stripe.
export const puedePrueba=f=>!f||(f.estado==='incomplete'&&!f.tuvo);

// Espera la confirmación tras volver de Stripe (el webhook puede tardar): lee con espera creciente (~60 s en total) y, mientras
// tanto, `estado.pagoConfirmando` es true (la interfaz desactiva los pagos). Al agotarse, `estado.pagoSinConfirmar` es true.
// `leer` y `tienePlus` se inyectan (pruebas). Devuelve true si el plan llegó.
export const ESPERAS_CONFIRMACION=[1000,2000,3000,4000,6000,8000,10000,12000,14000];
export async function confirmarSuscripcion({leer,tienePlus,estado,dormir=ms=>new Promise(r=>setTimeout(r,ms)),esperas=ESPERAS_CONFIRMACION,sigue=()=>true,alCambiar=()=>{}}){
  estado.pagoConfirmando=true;estado.pagoSinConfirmar=false;
  let ok=false;
  for(let i=0;i<=esperas.length&&sigue();i++){
    try{await leer()}catch(e){}
    if(tienePlus()){ok=true;break}
    if(i<esperas.length)await dormir(esperas[i]);
  }
  estado.pagoConfirmando=false;estado.pagoSinConfirmar=!ok;
  alCambiar(ok);
  return ok;
}

// Acceso que da una fila: {hasta:'AAAA-MM-DD'} o null. Falla cerrado: sin fecha de fin válida y futura, no hay acceso.
export function accesoDe(f,ahora=Date.now()){
  f=filaLimpia(f);
  if(!f||!ESTADOS_CON_ACCESO.includes(f.estado)||!f.fin_periodo||Date.parse(f.fin_periodo)<=ahora)return null;
  // Cobro fallido: margen corto desde el primer fallo; sin fecha del fallo, no hay acceso.
  if(f.estado==='past_due'){
    const desde=f.fallo_desde?ahora-Date.parse(f.fallo_desde):NaN;  // fallo_desde en el futuro (reloj o dato raro): cota inferior, sin acceso
    if(!(desde>=0&&desde<=GRACIA_PAGO_DIAS*864e5))return null;
  }
  return {hasta:f.fin_periodo.slice(0,10)};
}
