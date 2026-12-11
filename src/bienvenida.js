// Página de presentación (bienvenida.html): activa la lista de espera según config.js.
// Lista de espera: con LISTA_ESPERA (dirección de un formulario que acepte POST) se usa el formulario;
// sin ella pero con CONTACTO, un enlace de correo; sin ninguna, la sección no se muestra.
import {t} from './textos.js';
import {LISTA_ESPERA, LISTA_PROVEEDOR, CONTACTO, TITULAR} from './config.js';
const sec = document.getElementById('espera');
if (LISTA_ESPERA) {
  document.getElementById('espera-form').action = LISTA_ESPERA; sec.hidden = false;
} else if (CONTACTO) {
  document.getElementById('espera-form').hidden = true;
  const a = document.getElementById('espera-mailto');
  a.href = `mailto:${CONTACTO}?subject=${encodeURIComponent('Lista de espera de Rango')}`;
  document.getElementById('espera-correo').hidden = false; sec.hidden = false;
}
// Información básica de privacidad bajo el formulario: quién es el responsable (TITULAR; si falta, queda pendiente) y, según el modo, el proveedor o el correo.
const resp = TITULAR.nombre || t.privPendiente;
document.getElementById('espera-txt').textContent = LISTA_ESPERA
  ? t.bienvenidaPrivForm(resp, LISTA_PROVEEDOR || t.privProveedorVacio)
  : t.bienvenidaPrivCorreo(resp, TITULAR.correo || CONTACTO || t.privPendiente);
