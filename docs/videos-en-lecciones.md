# Vídeos introductorios por unidad

**Estado: implementado (18 de diciembre de 2026).** Las 324 unidades de las
8 rutas tienen su vídeo introductorio vertical. Cada cabecera de unidad
lleva un botón «Vídeo explicativo» junto a «Guía». Este documento describe
cómo funciona y cómo se mantiene.

Última actualización: 18 de diciembre de 2026.

## Decisión

Cada unidad de Rango tiene un vídeo corto vertical que la introduce:
presenta la idea central con un ejemplo y cifras, antes de practicar. No va
dentro de una lección concreta ni entre ejercicios.

- Se abre desde la cabecera de la propia unidad, a la derecha del botón
  «Guía», con un botón secundario «Vídeo explicativo». Se puede volver a
  verlo cuando se quiera.
- Es siempre saltable y nunca bloquea el progreso: quien prefiera ir
  directo a practicar, o no tenga conexión, sigue como siempre.
- Complementa a la guía, no la sustituye: el vídeo da el marco y el
  ejemplo; las tarjetas de la guía y los ejercicios hacen el trabajo fino.
- No cambia ejercicios, ids ni el progreso guardado (no se guarda nada
  sobre los vídeos vistos).

## Inventario

**324 vídeos, uno por unidad**: 88 adaptados de los publicados en redes
sociales (ver `docs/redes-sociales.md`) y 236 nuevos, todos en versión
web limpia (1080×1920).

| Ruta | Unidades con vídeo |
| --- | ---: |
| Básico | 42 |
| Finanzas personales | 48 |
| Inversión pasiva | 42 |
| Materias primas | 23 |
| Fundamental | 50 |
| Técnico | 50 |
| Opciones | 34 |
| Cripto | 35 |
| **Total** | **324** |

## Versión limpia del vídeo

Ningún vídeo de redes se incrusta tal cual. La versión de la app:

- Sin llamada a la acción de redes: nada de «vota en comentarios»,
  palabra clave ni referencias a seguir la cuenta.
- Sin cierre «muy pronto» ni anuncios de apertura.
- Cierre orientado a la app: «ahora a practicar».
- Resto del formato: gancho claro en los primeros segundos, una sola idea,
  cifras concretas verificadas, subtítulos karaoke quemados, fondo oscuro,
  sin cara ni avatar, ninguna marca de terceros.
- Es formación, nunca recomendación de inversión, como todo Rango.

Los vídeos nuevos nacen ya en versión limpia; si además se publican en
redes, esa es otra exportación, no la de la app.

## Alojamiento y carga

- Los MP4 están en Cloudflare R2 (mismo proveedor que la web) y se sirven
  en streaming desde `https://videos.getrango.app/<ruta>/<NN>-<ruta>-<id>-<título>.mp4`
  (HTTP Range, `Content-Type: video/mp4`). Los originales se conservan
  además fuera del repositorio como copia.
- **Nunca en el repositorio ni en el precache de `sw.js`.** La app solo
  lleva el mapeo `idUnidad → clave` (`src/videos.js`); la base de la URL es
  `VIDEO_BASE` en `src/config.js`. No se pide nada al abrir la app ni al
  llegar a la unidad: el `<video>` (`preload="none"`) solo recibe su `src`
  al pulsar el botón, y al cerrar se quita el `src` y se llama a `load()`
  para cortar la descarga.
- El service worker no intercepta ni guarda estas peticiones: son de otro
  origen y, además, ignora cualquier petición con cabecera `Range`.
- CSP: `media-src https://videos.getrango.app` en la meta de `index.html`
  y en el bloque de la app de `_headers`, iguales (el test lo comprueba).
  `bienvenida.html` no lo necesita.
- Privacidad: la política explica que el vídeo se pide a
  `videos.getrango.app` (Cloudflare) solo al pulsar «Vídeo explicativo» y
  que el proveedor registra la IP como en cualquier petición web.

## Mapeo vídeo ↔ unidad

- `src/videos.js` exporta `VIDEOS = {idUnidad: "carpeta/NN-ruta-id-titulo.mp4"}`
  en el orden de `src/content/units/index.json`. La carpeta es la ruta
  (`basico`, `finanzas-personales`, `pasiva`, `materias-primas`,
  `fundamental`, `tecnico`, `opciones`, `cripto`) y `NN` el orden con que
  se publicó el vídeo en su ruta (no tiene por qué coincidir con el `n`
  actual: al anteponer `porque` a Básico, los vídeos ya publicados
  conservaron su NN).
- `npm test` valida que cada unidad tiene vídeo, que cada clave es una
  unidad existente, que no hay duplicados, la forma de la clave y su
  coherencia con la ruta y que el NN no se repita, que `media-src` coincide en las dos
  cabeceras, que el service worker ignora otros orígenes y `Range`, y que
  no hay MP4 en el repositorio ni en `PRECACHE`.
- **Pendiente: el vídeo de `porque`** («Por qué aprender a invertir», nueva
  primera unidad de Básico, dic 2026). Mientras no exista está en
  `SIN_VIDEO` (`src/videounidad.js`), lista explícita de unidades sin vídeo:
  `tieneVideo` oculta el botón y `npm test` exige vídeo a todas las demás y
  que las de `SIN_VIDEO` no estén en `src/videos.js`. Al subirlo (carpeta
  `basico/`, con un NN libre, p. ej. `00-`, porque los NN de
  Básico ya publicados no cambian), añade su entrada al principio de `src/videos.js` y quítala
  de `SIN_VIDEO`.
- Una unidad sin entrada en el mapeo no muestra el botón. Retirar un
  vídeo es borrar su entrada, sin tocar la unidad. Una unidad nueva
  necesita su vídeo en el bucket y su entrada en `src/videos.js` (el test
  falla si falta).
- Nunca se cambian ni reutilizan ids de unidades, lecciones o ejercicios.

## Interfaz y accesibilidad

- Cabecera de la unidad: «Guía» a la izquierda y «Vídeo explicativo» a la
  derecha, en la misma fila (si no caben, el segundo baja). Objetivos de
  44 px, sin emojis.
- Modal (`src/videounidad.js`, fuera de `#app`, sin redibujar la vista):
  `role="dialog"`, `aria-modal="true"`, título con el nombre de la unidad,
  reproductor vertical 9:16 que cabe en pantalla (columna de 520 px),
  botón «Cerrar» visible de 44 px, foco al abrir en «Cerrar», foco
  atrapado, Escape cierra, el foco vuelve al botón y el fondo queda
  inerte y sin scroll. Intenta `play()`; si el navegador lo bloquea quedan
  los controles.
- Error de carga o sin conexión (`navigator.onLine === false`): mensaje
  «No se ha podido cargar el vídeo. Comprueba la conexión e inténtalo de
  nuevo.» con «Reintentar». La unidad sigue jugable.
- Movimiento solo con `prefers-reduced-motion: no-preference`. Textos en
  `src/textos.js`.
- Acceso: el mismo que la guía de la unidad (`bloqueado()` y
  `puedeGuia()`). En la demo, una unidad no permitida muestra el botón y,
  al pulsarlo, pide cuenta. Esta función no toca pagos ni `ABIERTO`. Las
  URLs de los vídeos son públicas: el acceso es el de la interfaz.
- Los subtítulos van quemados en el vídeo; el modal lleva título y
  nombre accesible del reproductor.

## Medición

Evento anónimo `video` con la ruta, una vez por apertura del modal y solo
si el usuario no ha desactivado la medición (`S.medir`): recuento diario
por ruta, sin unidad ni identificadores. Está en la lista blanca de
`supabase/functions/medir/logica.ts`, en `src/medicion.js` y en
`sumar_metrica` (`docs/supabase.sql`; hay que aplicar la función
actualizada en Supabase para que el servidor acepte el evento). No se mide
cuánto se ve ni los errores de carga.

## Criterios para revisar la función

- Una parte apreciable de quien llega a una unidad abre su vídeo (aperturas
  por ruta frente a lecciones por ruta).
- Sin quejas de peso o carga y sin degradar el arranque de la app ni el
  funcionamiento sin conexión.
- Si no funciona, se retira el acceso sin tocar el contenido: el mapeo
  vacío apaga la función.

## Riesgos

- **Duplicación con la guía**: si el vídeo repite las tarjetas o da la
  respuesta del primer ejercicio tal cual, sobra.
- **Desactualización**: si una unidad cambia cifras o normas (campo
  `revisar`), su vídeo puede quedar viejo; la revisión de la unidad debe
  incluir su vídeo.
- **Accesibilidad**: los subtítulos quemados no los lee un lector de
  pantalla; título y nombre accesible lo compensan parcialmente. Queda
  pendiente valorar una transcripción.
- **Datos móviles**: los vídeos pesan unos 3 MB de media (1080×1920);
  valorar una versión de 720×1280 si hiciera falta.

## Preguntas abiertas

1. ¿Ver el vídeo debe dar XP o algún premio, o es solo ayuda?
2. ¿Se ofrece una versión ligera de 720×1280?
3. ¿Se añade transcripción accesible?
