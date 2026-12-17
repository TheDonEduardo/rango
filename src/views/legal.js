// Aviso legal y política de privacidad (en dos capas). Los datos del titular salen de config.js (TITULAR).
import {t} from '../textos.js';
import {CONTACTO,TITULAR,LISTA_PROVEEDOR,LISTA_ESPERA,PLUS} from '../config.js';
import {pagosActivos} from '../suscripcion.js';
import {esc} from '../util.js';
import {cuentaActiva,sesion} from '../sync.js';
import {ses} from '../ui.js';
// Sube LEGAL_V si cambia el texto del aviso: se vuelve a pedir la aceptación.
export const LEGAL_V=2;
// Correo del responsable: el del titular o, si falta, el de contacto.
export const correoTitular=()=>TITULAR.correo||CONTACTO;
// Datos del titular que faltan por rellenar (el test avisa de ellos).
export const titularFalta=()=>[['nombre',TITULAR.nombre],['nif',TITULAR.nif],['domicilio',TITULAR.domicilio],['correo',correoTitular()]].filter(x=>!x[1]).map(x=>x[0]);
const dato=v=>v?esc(v):t.privPendiente;
// NIF y domicilio: si no se publican, se ofrecen a quien los pida por correo (y si no hay correo, pendiente).
const datoSolicitud=v=>v?esc(v):correoTitular()?t.privFacilita(esc(correoTitular())):t.privPendiente;
const proveedor=()=>LISTA_PROVEEDOR?esc(LISTA_PROVEEDOR):t.privProveedorVacio;
const titular=()=>t.titularLinea(dato(TITULAR.nombre),datoSolicitud(TITULAR.nif),datoSolicitud(TITULAR.domicilio),dato(correoTitular()));
export function legalHTML(first){
  const completo=t.legalTexto.map(p=>`<p>${p}</p>`).join('\n  ')+`\n  <p>${t.legalTitular(dato(TITULAR.nombre),datoSolicitud(TITULAR.nif),datoSolicitud(TITULAR.domicilio),dato(correoTitular()))}</p>`;
  // Primer uso: bienvenida breve con un solo botón («Empezar» abre la primera lección y cuenta como aceptar el aviso) y, debajo, la línea de
  // aceptación con el aviso legal y la política (en la app, sin recargar: «Volver» regresa aquí). `ses.rutaEnlace` (de ?ruta=) nombra la ruta.
  if(first==='reacepta')return `<div class="res legal"><div class="res-main"><h1>${t.legalReacepta}</h1>
  ${completo}</div>
  <div><button class="btn primary" data-act="legalok">${t.legalSeguir}</button></div></div>`;
  if(first){
    const r=ses.rutaEnlace&&t.rutas[ses.rutaEnlace];
    return `<div class="res legal bienvenida"><div class="res-main"><h1>${t.bienvenidaTitulo}</h1><p>${t.bienvenidaTexto}</p>${r?`<p class="note">${t.bienvenidaRuta(esc(r))}</p>`:''}</div>
  <div class="stack"><button class="btn primary" data-act="empezar">${t.bienvenidaEmpezar}</button>
  <p class="note acepta">${t.bienvenidaAcepta(`<button class="link" data-act="legal">${t.avisoLegal.toLowerCase()}</button>`,`<button class="link" data-act="privacidad">${t.privTitulo.toLowerCase()}</button>`)}</p>${cuentaActiva()&&!sesion()?`<p class="note acepta">${t.bienvenidaCuenta} <button class="link" data-act="cuenta">${t.bienvenidaEntrar}</button></p>`:''}</div></div>`;
  }
  return `<div class="res legal"><div class="res-main"><h1>${t.avisoLegal}</h1>
  ${completo}</div>
  <div><button class="btn primary" data-act="home">${t.volver}</button></div></div>`;
}
// Política de privacidad: primera capa (lo esencial) y segunda (por tratamiento). «Volver» regresa a la pantalla desde la que se abrió.
// `formulario`: modo de la lista de espera (por defecto, el de config.js: con LISTA_ESPERA, formulario; si no, correo).
export function privacidadHTML(formulario=!!LISTA_ESPERA,cuentas=cuentaActiva(),pagos=PLUS||pagosActivos()){
  // Sin cuentas (github.io) no hay demo ni cuenta obligatoria: valen los textos de antes.
  const sinC=([h,ps])=>{const a=cuentas?null:t.privSinCuentas[h];return a?[a[0]||h,ps.map((p,i)=>i===a[1]?a[2]:p)]:[h,ps]};
  const secs=t.privSecciones.map(s=>s[0]==='Lista de espera'&&!formulario?t.privEsperaCorreo:sinC(s));
  // La parte de pagos (Stripe) solo aparece cuando los pagos están activos (PLUS o PAGOS, o localhost para pruebas).
  if(pagos&&cuentas){const i=secs.findIndex(s=>s[0]==='Proveedores y transferencias');secs.splice(i<0?secs.length:i,0,t.privPagos)}
  return `<div class="res legal"><div class="res-main"><h1>${t.privTitulo}</h1>
  <h2>${t.privCapa1}</h2>
  ${t.privResumen(titular(),dato(correoTitular()),formulario?proveedor():'',cuentas).map(p=>`<p>${p}</p>`).join('\n  ')}
  <h2>${t.privCapa2}</h2>
  ${secs.map(([h,ps])=>`<h3>${h}</h3>\n  ${ps.map(p=>`<p>${p.replace('{proveedor}',proveedor())}</p>`).join('\n  ')}`).join('\n  ')}</div>
  <div><button class="btn primary" data-act="privvolver">${t.volver}</button></div></div>`;
}
