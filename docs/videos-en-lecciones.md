# Vídeos explicativos en las lecciones (propuesta)

**Estado: propuesta pendiente de aprobación del propietario. No está
implementado ni decidido.** Este documento especifica un piloto para que,
si se aprueba, se pueda construir sin improvisar.

Última actualización: 17 de diciembre de 2026.

## Idea

Rango ya tiene 89 vídeos cortos verticales producidos para redes sociales
(ver `docs/redes-sociales.md`), cada uno nacido de una unidad o concepto
concreto de la app. La propuesta es reutilizarlos dentro de la app: la
lección que tenga vídeo mostraría un botón «Ver explicación en vídeo» que
abre el vídeo en un pop-up (modal), antes o después de practicar.

A favor: el contenido ya está producido y verificado, explica con cifras y
ejemplos, y puede subir la comprensión y la finalización de la lección.
En contra: los vídeos están pensados para redes (gancho de captación,
llamada a comentar, cierre «muy pronto») y pesan; reutilizarlos tal cual
dentro de la app sonaría raro y cargaría la PWA.

## Piloto antes de escalar

- 8-10 lecciones, una por ruta, elegidas entre las que ya tienen vídeo.
- Si el piloto funciona (criterios abajo), se extiende al resto de
  lecciones con vídeo; si no, se retira sin haber tocado el contenido.
- El piloto no cambia ejercicios, ids ni progreso guardado: solo añade el
  botón y el modal donde haya vídeo asignado.

## Versión limpia del vídeo

No se incrusta el vídeo de redes tal cual. Cada vídeo del piloto se
reexporta en versión limpia:

- Sin llamada a la acción de redes («vota en comentarios», palabra clave).
- Sin cierre «muy pronto» ni referencias a seguir la cuenta.
- Cierre orientado a la app: «ahora a practicar».
- Se mantiene el resto: gancho, cifras, subtítulos karaoke quemados y
  duración (35-50 s aprox.).

## Mapeo vídeo ↔ lección

- Cada vídeo se asigna a una unidad/lección por su `id` existente; nunca se
  cambian ni se reutilizan ids de lecciones o ejercicios (regla de
  `CLAUDE.md`).
- El mapeo vive en un único sitio declarativo (p. ej. un JSON o un módulo
  `src/videos.js` con `{idLeccion: url}`), no repartido por las vistas.
  Si se añade un archivo a `src/`, entra en `PRECACHE` de `sw.js` y en los
  `modulepreload` de `index.html`, como manda `CLAUDE.md`.
- Una lección sin entrada en el mapeo simplemente no muestra el botón.

## Alojamiento y carga

- Los MP4 se sirven en **streaming bajo demanda**: se descargan solo cuando
  el usuario pulsa el botón, nunca al abrir la app ni la lección.
- **Nunca en el precache de `sw.js`**: la PWA ya precarga unos 3,5 MB; los
  vídeos la dispararían y romperían la instalación sin conexión.
- Formato vertical 9:16 (1080×1920) tal cual se produjo; valorar una
  versión más ligera (p. ej. 720×1280) para datos móviles, porque el
  detalle visual es texto grande y cifras, no imagen fina.
- Sin conexión o con error de red, el modal lo dice y la lección sigue
  jugable sin vídeo: el vídeo nunca bloquea el progreso.
- Si el alojamiento es un dominio distinto del propio, hay que añadirlo a
  `connect-src`/`media-src` de la CSP (metas de `index.html` y cabeceras
  `_headers`, en sincronía) y revisar la política de privacidad si el
  tercero recibe la IP del usuario.

## Interfaz y accesibilidad

- Móvil primero: modal a pantalla casi completa con el vídeo 9:16, en la
  columna de 520 px de la app.
- Un solo botón principal por pantalla: «Ver explicación en vídeo» es
  secundario frente a la acción de la lección.
- Objetivos táctiles de al menos 44 px (abrir, cerrar, reproducir/pausar).
- Foco atrapado en el modal mientras está abierto y devuelto al botón al
  cerrar; cierre con botón visible y con Escape; respeta
  `prefers-reduced-motion`.
- Los subtítulos ya van quemados en el vídeo; el modal lleva título y
  descripción accesibles (qué concepto explica).
- Textos de interfaz en `src/textos.js`, como todo lo demás; sin emojis
  como iconos ni degradados decorativos.

## Medición mínima

Sin datos personales, con el mecanismo de medición que ya tenga la app:

- Aperturas del vídeo por lección.
- Finalización del vídeo (o porcentaje visto).
- Finalización de la lección con vídeo visto frente a sin ver.

## Criterios de éxito para escalar

A fijar con el propietario antes de lanzar el piloto; propuesta inicial:

- Una parte apreciable de quien llega a la lección abre el vídeo.
- Quien lo ve termina la lección al menos igual de a menudo que quien no.
- Sin quejas de peso/carga y sin degradar el arranque de la app.

## Riesgos

- **Peso y datos móviles**: mitigado con streaming bajo demanda y versión
  ligera; nunca precache.
- **Contenido duplicado**: el vídeo no debe dar la respuesta del ejercicio
  siguiente tal cual; explica el concepto, la práctica sigue siendo del
  usuario. Revisar cada emparejamiento vídeo-lección.
- **Desactualización**: si una unidad cambia cifras o normas (campo
  `revisar`), su vídeo puede quedar viejo; el mapeo debe permitir retirar
  un vídeo sin tocar la lección.
- **Acceso y pago**: decidir si los vídeos siguen el mismo acceso que su
  lección (demo, gratis, Plus) y que la URL no sea una vía para saltárselo
  si algún día el contenido de pago se sirve desde el servidor
  (`docs/pagos.md`).

## Preguntas abiertas para el propietario

1. ¿Botón antes de la lección, después, o en ambos sitios?
2. ¿El vídeo da XP o algún premio, o es solo ayuda?
3. ¿Versión ligera 720×1280 o la original 1080×1920?
4. ¿Dónde se alojan los MP4 (mismo dominio/CDN) y con qué acceso?
5. ¿Qué umbrales exactos de medición deciden escalar o retirar?
