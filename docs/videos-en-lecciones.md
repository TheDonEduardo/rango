# Vídeos introductorios por unidad

**Estado: plan aprobado por el propietario el 17 de diciembre de 2026;
todavía no implementado.** Sustituye a la propuesta anterior de poner el
vídeo dentro de una lección: la decisión es un vídeo introductorio al
principio de cada **unidad**, con un piloto en la ruta Básico completa.
Este documento es solo la especificación; no cambia código, contenido ni
ids.

Última actualización: 17 de diciembre de 2026.

## Decisión

Cada unidad de Rango tendrá un vídeo corto vertical que la introduce:
presenta la idea central de la unidad con un ejemplo y cifras, antes de
practicar. No va dentro de una lección concreta ni entre ejercicios.

- Se ofrece al llegar a la unidad, antes de su primera lección, y queda
  accesible para volver a verlo desde la propia unidad.
- Es siempre saltable y nunca bloquea el progreso: quien prefiera ir
  directo a practicar, o no tenga conexión, sigue como hasta ahora.
- Complementa a la guía de la unidad, no la sustituye: el vídeo da el
  marco y el ejemplo; las tarjetas de la guía y los ejercicios siguen
  haciendo el trabajo fino.
- No cambia ejercicios, ids ni el progreso guardado de las lecciones.

## Catálogo objetivo e inventario

Objetivo: **324 unidades con vídeo, una por unidad**, en las 8 rutas.

Ya hay **88 vídeos producidos** para redes sociales que nacieron de
unidades concretas de Rango (ver `docs/redes-sociales.md`; el vídeo de
presentación no cuenta). Esos 88 se reutilizan en versión limpia (ver
abajo). **Faltan 236 vídeos por producir.**

| Ruta | Con vídeo | Unidades | Faltan |
| --- | ---: | ---: | ---: |
| Básico | 12 | 42 | 30 |
| Finanzas personales | 13 | 48 | 35 |
| Inversión pasiva | 12 | 42 | 30 |
| Materias primas | 10 | 23 | 13 |
| Fundamental | 10 | 50 | 40 |
| Técnico | 10 | 50 | 40 |
| Opciones | 11 | 34 | 23 |
| Cripto | 10 | 35 | 25 |
| **Total** | **88** | **324** | **236** |

## Piloto: ruta Básico completa

El piloto no es una muestra suelta: es la ruta **Básico entera, sus 42
unidades**, porque es la puerta de entrada y así la experiencia queda
completa y medible de principio a fin.

- 12 vídeos ya producidos, reexportados en versión limpia.
- 30 vídeos nuevos, en producción con el mismo formato y la misma voz.
- La interfaz (acceso desde la unidad y modal) se construye una sola
  vez, pensando ya en las 324 unidades, no como apaño del piloto.
- Al terminar el piloto se decide, con los criterios de abajo, si se
  sigue con el resto: quedarían 282 unidades, de las que 76 ya tienen
  vídeo por limpiar y 206 están por producir.

## Versión limpia del vídeo

Ningún vídeo de redes se incrusta tal cual. La versión de la app:

- Sin llamada a la acción de redes: nada de «vota en comentarios»,
  palabra clave (p. ej. EMPEZAR) ni referencias a seguir la cuenta.
- Sin cierre «muy pronto» ni anuncios de apertura.
- Cierre orientado a la app: «ahora a practicar», enlazando con la
  primera lección de la unidad.
- Se mantiene el resto del formato: gancho claro en los primeros
  segundos, una sola idea, cifras concretas verificadas, subtítulos
  karaoke quemados, fondo oscuro, sin cara ni avatar, ninguna marca de
  terceros y ningún texto fuera del encuadre.
- Los vídeos nuevos nacen ya en versión limpia; si además se publican
  en redes, esa es otra exportación, no la de la app.
- Es formación, nunca recomendación de inversión, como todo Rango.

## Mapeo vídeo ↔ unidad

- Cada vídeo se asigna a una unidad por su `id` existente. Nunca se
  cambian ni se reutilizan ids de unidades, lecciones o ejercicios
  (regla de `CLAUDE.md`).
- El mapeo vive en un único sitio declarativo (p. ej. un JSON o un
  módulo `src/videos.js` con `{idUnidad: url}`), no repartido por las
  vistas. Una unidad sin entrada en el mapeo simplemente no muestra el
  acceso al vídeo, así el catálogo puede crecer por tandas.
- Si se añade un archivo a `src/`, entra en `PRECACHE` de `sw.js` y en
  los `modulepreload` de `index.html`, como manda `CLAUDE.md`. Eso vale
  para el código y el mapeo, nunca para los MP4.
- El test debe validar el mapeo: cada id existe, sin duplicados y sin
  entradas huérfanas. Retirar un vídeo (p. ej. si su unidad cambia) es
  borrar su entrada, sin tocar la unidad.
- Si se guarda qué vídeos se han visto, se siguen las reglas de estado
  de `CLAUDE.md` (valor por defecto o migración, según el caso).

## Alojamiento y carga

- Los MP4 se sirven en **streaming bajo demanda**: se descargan solo
  cuando el usuario abre el vídeo, nunca al abrir la app ni al llegar a
  la unidad, y sin precarga automática.
- **Nunca en el precache de `sw.js`**: la PWA precarga la app entera
  para funcionar sin conexión; los vídeos la dispararían y romperían
  esa instalación.
- Formato vertical 9:16 (1080×1920) tal cual se produjo; valorar una
  versión más ligera (p. ej. 720×1280) para datos móviles, porque el
  detalle visual es texto grande y cifras, no imagen fina.
- Sin conexión o con error de red, el modal lo dice y la unidad sigue
  jugable sin vídeo: el vídeo nunca bloquea el progreso.
- Si el alojamiento es un dominio distinto del propio, hay que añadirlo
  a la CSP (`media-src`/`connect-src` en las metas de `index.html` y en
  `_headers`, en sincronía) y revisar la política de privacidad si el
  tercero recibe la IP del usuario.
- El acceso al vídeo sigue el mismo acceso que su unidad (demo, gratis
  o de pago, según `src/acceso.js`); la URL del vídeo no debe ser una
  vía para saltárselo. Esta especificación no toca pagos ni `ABIERTO`.

## Interfaz y accesibilidad

- Móvil primero: modal a pantalla casi completa con el vídeo 9:16, en
  la columna de 520 px de la app, respetando `safe-area-inset-*`.
- Un solo botón principal por pantalla: abrir el vídeo es secundario
  frente a empezar la lección, y cerrar/saltar es siempre visible.
- Objetivos táctiles de al menos 44 px (abrir, cerrar, reproducir y
  pausar, saltar).
- Foco atrapado en el modal mientras está abierto y devuelto al botón
  que lo abrió al cerrar; cierre con botón visible y con Escape;
  respeta `prefers-reduced-motion`. Sin reproducción automática con
  sonido.
- Los subtítulos ya van quemados en el vídeo; además el modal lleva
  título y descripción accesibles (qué idea introduce) y, si es viable,
  la transcripción del guion.
- Textos de interfaz en `src/textos.js`, como todo lo demás; sin emojis
  como iconos ni degradados decorativos.

## Medición

Sin datos personales, con el mecanismo de medición que ya tenga la app,
y siempre por unidad:

- Aperturas del vídeo y cuántas llegan al final (o porcentaje visto).
- Cuántas veces se salta o se cierra antes de terminar.
- Inicio y finalización de la primera lección y de la unidad, con
  vídeo visto frente a sin ver.
- Errores de carga del vídeo.

## Criterios de éxito del piloto

Los umbrales exactos se fijan con el propietario antes de lanzar el
piloto; la decisión de escalar al resto de rutas se apoya en:

- Una parte apreciable de quien llega a una unidad de Básico abre su
  vídeo, y buena parte de quien lo abre lo termina.
- Quien ve el vídeo empieza y termina la unidad al menos igual de a
  menudo que quien no lo ve; si lo viera menos, el vídeo estorba.
- Sin quejas de peso o carga y sin degradar el arranque de la app ni
  el funcionamiento sin conexión.
- Producción sostenible: los 30 vídeos nuevos del piloto salen con la
  misma calidad y a un ritmo que permita plantearse los 206 restantes.

Si el piloto no cumple, se retira el acceso al vídeo sin haber tocado
el contenido: el mapeo vacío apaga la función.

## Riesgos

- **Peso y datos móviles**: mitigado con streaming bajo demanda,
  versión ligera y nunca precache.
- **Duplicación con la guía**: el vídeo introduce la idea; si repite
  las tarjetas de la guía o da la respuesta del primer ejercicio tal
  cual, sobra. Revisar cada emparejamiento vídeo-unidad.
- **Desactualización**: si una unidad cambia cifras o normas (campo
  `revisar`), su vídeo puede quedar viejo; el mapeo permite retirarlo
  sin tocar la unidad, y la revisión de la unidad debe incluir su
  vídeo.
- **Volumen de producción**: 236 vídeos nuevos es el coste grande del
  plan; el piloto sirve también para medir ritmo y calidad antes de
  comprometerse con el resto.
- **Consistencia**: misma voz, formato y cierre en los 324; un vídeo
  con otro tono rompe la sensación de curso.
- **Acceso y pago**: que la URL no salte el acceso de su unidad (ver
  «Alojamiento y carga»).
- **Terceros y privacidad**: un alojamiento externo recibe la IP del
  usuario; exige CSP y revisión de la política de privacidad.
- **Accesibilidad**: los subtítulos quemados no los lee un lector de
  pantalla; título, descripción y transcripción lo compensan.

## Preguntas abiertas para el propietario

1. La primera vez que se llega a una unidad, ¿el vídeo se abre solo
   (saltable) o solo se ofrece con un botón?
2. ¿Ver el vídeo da XP o algún premio, o es solo ayuda?
3. ¿Versión ligera 720×1280 o la original 1080×1920?
4. ¿Dónde se alojan los MP4 (mismo dominio o CDN) y con qué acceso?
5. ¿Qué umbrales exactos de medición deciden escalar o retirar?
6. Tras el piloto, ¿en qué orden se completan las demás rutas?
