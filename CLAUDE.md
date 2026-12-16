# Rango

App web gamificada tipo Duolingo para **inversores que ya operan** (bolsa, análisis técnico, gestión de riesgo) y, con la ruta Básico, para quien empieza desde cero. Todo el producto está en español de España. Estado actual: prototipo jugable, sin backend ni framework.

**Detalle de cada función, catálogo de unidades por ruta, traspaso y monetización: `docs/estado.md`. Léelo (mejor con `graphify section "<encabezado>"`) solo cuando la tarea lo necesite; antes de escribir una unidad, consulta el catálogo de su ruta para no repetir temas.**

## Comandos

- `npm run dev`: servidor estático en http://localhost:5173 (hace falta servidor: los módulos ES y el `fetch` del JSON no funcionan desde `file://`).
- `npm test` (smoke.mjs y después `test/pagos.mjs`, el webhook de Stripe sin red): valida el contenido (unidades y `casos.json`), las rutas, los textos y recorre todas las lecciones (y los repasos) simulando respuestas correctas, incorrectas, las tarjetas intercaladas y la pantalla "Sin vidas" con su reintento parcial; comprueba además cada caso real, la migración del estado y las estadísticas. Avisa (sin fallar) del contenido con fecha de revisión vencida. Ejecútalo tras cualquier cambio en `src/` o en el contenido.
- `npm run e2e` (`node test/e2e.cjs`): navegador real (Playwright + Chromium, servidor propio) y accesibilidad con axe-core (animaciones desactivadas). Sin opciones juega una lección de cada ruta y tipo de ejercicio en móvil y escritorio, claro y oscuro, y comprueba la pantalla de carga y el fallo de carga. Opciones: `--lecciones a,b` (esas), `--todas` (todas en móvil claro), `--capturas DIR`, `--plegadas`, `--intro` (bienvenida e IA; para probarla, estado con `intro: ''`), `--base`, `--demo` (modo demo sin cuenta), `--juego`. Espera `html[data-extras]` antes de pulsar en el inicio. Necesita `playwright` y `axe-core` (en CI se instalan sin tocar package.json; sin axe-core se omite la auditoría).
- CI: `.github/workflows/rango_test.yml` ejecuta `npm test`, el test de los generadores y `npm run e2e` en cada push y pull request.
- `npm run empaquetar`: regenera `units.json` y los `cuerpos-<ruta>.json` (obligatorio tras editar a mano `src/content/units/`; un hook de `.claude/settings.json` lo hace al editar).
- `/nueva-unidad [N] [rutas]` (`.claude/skills/nueva-unidad/`): flujo completo para añadir unidades (plantilla, `estado.py`, `artefacto.py`, `corregir.py`, `recuentos.py` que actualiza las cifras de `docs/estado.md`, README y bienvenida con `--comprobar` para verificar, y publicación del artefacto). El subagente `verificador-cifras` recalcula las cifras de las unidades nuevas antes del commit.
- Plugins: `.claude/settings.json` activa `frontend-design@claude-plugins-official`; `.mcp.json` declara el MCP `playwright`. Graphify 0.9.118 analiza el código en local sin enviar nada a terceros (ver «## graphify»). No se instalan OmniRoute, Headroom ni MemPalace (proxys o memorias de terceros que verían el código y las conversaciones).
- `python -I tools/test_casos.py`: prueba el generador de casos con datos simulados (sin red).
- `python -I tools/test_semana.py`: prueba el generador de la Operación de la semana con datos simulados (sin red; escribe en un archivo temporal).
- `python tools/semana.py [--fecha AAAA-MM-DD]`: genera la Operación de la semana retrospectiva (`semana.json`: 30 sesiones que acaban 5 sesiones antes del último cierre y esas 5 siguientes, `despues`); con `--fecha` la prepara como si fuera ese día (el corte se cuenta desde esa fecha).
- `python tools/casos.py` (requiere `pip install yfinance`): regenera los casos reales. GitHub Actions lo hace cada sábado (`.github/workflows/rango_casos.yml`) y hace commit del resultado en `main` (permiso `contents: write`) solo si `npm test` pasa.
- `python tools/historico.py` (cada enero), `python tools/mercado.py`: generan `historico.json` y `mercado.json`.

## Estructura

```
index.html              entrada: pantalla de carga estática (`.arranque`, CSS crítico en línea, sin depender de styles.css ni de fuentes) y src/main.js como módulo
src/main.js             carga app.js; si falla, mensaje con «Reintentar»
src/app.js              arranque, navegación (render y VISTAS), flujo de lección (startRun/check/next/finish) y eventos
src/state.js            progreso guardado: STATE_V + MIGRAR, racha, rutas abiertas, repaso espaciado, fusionar, limpiar*
src/ui.js               $app, toast, setCheck y `ses` (estado de sesión que no se guarda)
src/textos.js           TODOS los textos de la interfaz
src/glosario.js         marca como botones los términos del glosario (glos); datos en src/content/glosario.json [{termino, alias?, no?, d}]
src/config.js           despliegue: PLUS, ABIERTO, CONTACTO, OPINION, LISTA_ESPERA/LISTA_PROVEEDOR, MEDICION_URL, SUPABASE_*, TITULAR (ver «Decisiones del propietario»)
src/content.js          carga el esqueleto y casos.json; construye FLAT, EXBYID y rutas; `cuerpos(rutas)`, `cargarExtras`, `lanza()`
src/content/units/      contenido fijo (fuente): index.json (orden) y un <id>.json por unidad
src/content/units.json, cuerpos-<ruta>.json   GENERADOS con `npm run empaquetar`
src/content/casos.json, semana.json, mercado.json, historico.json   GENERADOS por tools/: no editar a mano
src/content/ramas/      casos ramificados (a mano): index.json y un <id>.json por caso; motor en src/ramas.js, vista en src/views/rama.js
src/exercises/          un archivo por tipo de ejercicio + index.js (registro TIPOS)
src/views/              home, lesson, sim, calc, stats, legal, guia, intro, rama, diario, plus, calculadoras, glosario, semana, misiones, logros, ascenso, unidadfin, itinerarios…
src/util.js             fmt (es-ES), esc, tx, fechas, parseNum, constantes; src/icons.js; src/charts.js; src/figuras.js; src/drag.js; src/styles.css
src/rangos.js, reto.js, plus.js, acceso.js, ia.js, diario.js, herramientas.js, misiones.js, logros.js, itinerarios.js   lógica pura (sin DOM)
src/sonido.js, medicion.js, sync.js, compartir.js   sonidos, eventos anónimos, cuentas con Supabase, imagen de logro
src/acceso.js, suscripcion.js   modo demo y plan de pago: `tienePlus()` solo con la fila del servidor en memoria (docs/pagos.md)
supabase/functions/      Edge Functions (Deno): crear-pago, portal, stripe-webhook y _shared; supabase/config.toml; se prueban con test/pagos.mjs
bienvenida.html         presentación independiente de la app (src/bienvenida.js)
tools/contenido.py      escribir contenido: nueva_unidad, anadir, poner_guia, poner_porque, ch/nm/mt/od/sl
tools/empaquetar.mjs, casos.py, semana.py, mercado.py, historico.py, variantes.py   empaquetado y generadores (tickers en tools/tickers.txt)
test/smoke.mjs          lint de contenido + test de humo sin navegador; test/e2e.cjs navegador real (test/contenido.cjs lee el contenido desde Node)
manifest.webmanifest, sw.js (service worker: PRECACHE), icons/, fonts/, docs/ (estado.md, persistencia.md, publicar.md, pagos.md, supabase.sql)
```

## Arquitectura y reglas técnicas

Cada vista devuelve HTML (`innerHTML`) y los eventos se delegan en `#app`. Las selecciones y los campos mutan clases/valores sin redibujar para no perder el foco.

Tipos de ejercicio (`src/exercises/`): cada tipo es un objeto con `html`, `chart`/`after`, `ready`, `correct`, `answer`/`answerHTML`, `act` (botones `data-act` propios), `input`, `enter`, `svg`, `plan` y `focus` (ver `index.js`). La lección y los eventos no saben nada de cada tipo: para añadir uno, crea su archivo, regístralo en `TIPOS`, añade su instrucción a `t.tipos` en textos.js, su validación en `test/smoke.mjs` y su forma de responder en `test/e2e.cjs`.

Textos: ninguna vista escribe texto fijo; todo sale de `t` (textos.js). Los textos con datos son funciones y los plurales se resuelven allí. El test comprueba que cada `t.clave` usada existe. No uses `t` como nombre de variable local en archivos que importan `t`.

Estado guardado (`S`, localStorage `rango.v1`): lleva `v` (versión). Si cambias su formato, sube `STATE_V` y añade el paso en `MIGRAR` (de n a n+1) con su caso en el test. Los campos nuevos con valor por defecto en `DEF()` no necesitan migración. Todo lo que entra (carga, copia, estado remoto) pasa por `limpiarEscalares`/`limpiarColecciones`, que también validan `sim`, `guias`, `leidas`, `dominadas`, `pruebas`, `objetivo` y `placement`; `render()` envuelve el dibujo en try/catch y, si falla, muestra una pantalla de recuperación (volver al inicio, descargar copia); `importar()` devuelve `false` y no cambia nada si no puede guardar.

Si añades una vista que lee estado nuevo o un campo nuevo, sanéalo en `limpiarEscalares`/`limpiarColecciones` y, si hay fusión con cuenta, en `fusionar`.

### PWA y caché

- `sw.js` precarga la app y las fuentes: descarga cada archivo por separado con un reintento (`guardar()`, no `addAll`) y tiempo límite de 10 s; el núcleo (`esNucleo()`: página, todo `.js` y `.css`, `units.json` y fuentes) debe guardarse entero o la instalación falla y se reintenta; el resto va con `allSettled` y `completar()`. Todo va red primero: con conexión llega siempre la última versión; sin ella, la última copia guardada.
- Fuentes propias en `fonts/` (subconjunto latino de Google Fonts, licencia OFL incluida; `fonts/fuentes.css`): la app y bienvenida.html no piden nada a terceros, para no enviar la IP de los usuarios a Google (RGPD). El test falla si vuelve a aparecer fonts.googleapis.com o si una fuente no está en `PRECACHE`.
- Seguridad: index.html y bienvenida.html llevan una política de seguridad de contenido (meta `Content-Security-Policy`): solo scripts propios, sin scripts en línea ni manejadores en atributos (el test lo comprueba), conexiones solo al propio sitio y al proyecto exacto de Supabase (`https://awzrpdiksgbzfpxszpso.supabase.co`, sin comodín); index.html admite además `challenges.cloudflare.com` en `script-src` y `frame-src` (Turnstile). Si configuras `MEDICION_URL` u otro servicio, añade su dominio a `connect-src`.
- Compartir el enlace: metadatos Open Graph y `icons/og.png` (1200×630). `og:image` es absoluta (`https://getrango.app/icons/og.png`; muchas redes no resuelven rutas relativas), igual que `og:url` y `canonical`.
- Carga: index.html precarga todos los módulos de `src/` (`modulepreload`) y solo `units.json` como dato; el primer pintado espera únicamente a `units.json`. `casos.json`, `glosario.json`, `semana.json`, `mercado.json`, `historico.json`, las ramas y los `cuerpos-<ruta>.json` llegan después en segundo plano (`cargarExtras()`; un dato diferido nuevo se carga con `lanza()` y entra en `esencial()` si hace falta para jugar o abrir una guía; si no, avisa con `alCargar`). `CASOS`, `SEMANA`, `MERCADO` e `HISTORICO` son `export let` (`null` hasta que llegan); `GLOSARIO` y `RAMAS` son arrays que se llenan en su sitio. Las lecciones y guías esperan con `esperar()` («Cargando el contenido…»). Detalle y mediciones: docs/estado.md.
- No hace falta subir `CACHE` para publicar código nuevo; súbelo solo para vaciar la caché antigua o cambiar la lista de precarga.
- Si añades un archivo a `src/` (también en subcarpetas), añádelo a `PRECACHE` (el test lo comprueba). El contenido se precarga como `src/content/units.json` y un `src/content/cuerpos-<ruta>.json` por ruta: si añades una ruta nueva, añade su archivo a `PRECACHE`. Sin conexión, tras la primera visita todo sale de la caché (comprobado con Playwright sin red).

## Esquema del contenido (`src/content/units/`)

`index.json` es la lista ordenada de ids; cada unidad está en `<id>.json`. La app no lee estos archivos: `npm run empaquetar` genera `src/content/units.json` (ESQUELETO: sin guía ni `revisar`, lecciones sin `ultimo`, ejercicios `{id, t}`, guía `[{id}]`; es lo único que espera el primer pintado) y un `cuerpos-<ruta>.json` por ruta (`[{id, guia?, lessons:[{id, ex:[ejercicio completo]}]}]`), que `content.js` descarga después y funde EN SU SITIO, así `UNITS`, `FLAT` y `EXBYID` no cambian de identidad. `npm test` falla si alguna capa no está al día o si sobra un `cuerpos-*.json`. Quien necesite el texto de un ejercicio o de una guía (`ex.q`, `why`, `opts`, `guia[i].titulo`…) fuera de una lección en curso debe esperar antes con `cuerpos(rutas)` (devuelve `null` si ya están; `startRun`, `open`, `itinsig`, `guia` y `guiahoy` lo hacen, con «Cargando el contenido…» y `t.contenidoError` si falla la descarga); los tests de Node también. Escribe contenido con `tools/contenido.py` (`nueva_unidad(unidad(...), despues_de='id')`, `anadir('idLección', [ejercicios])`): asigna los ids, renumera las unidades de la ruta y empaqueta; si editas a mano, ejecuta `npm run empaquetar`. Después, `npm test` y `npm run e2e -- --lecciones ...`. En cada ruta, `n` va 1, 2, 3… en el orden del índice (lo comprueba el test).

Unidad: `{n, id, track?, title, blurb, lessons: [...] | null}` (`null` = "Próximamente"). `track`: `"basico"`, `"pasiva"`, `"fundamental"`, `"tecnico"` (por defecto), `"derivados"` (Opciones), `"personal"` (Finanzas), `"materias"` (Materias primas, tras Pasiva) o `"cripto"` (Cripto); el selector del inicio las muestra en ese orden (una ruta sin unidades no se muestra: `TRACKS` en content.js se filtra por contenido) y cada una tiene su numeración `n` y su propia lección actual. Básico es el primer nivel: las otras tres se abren al completar sus unidades (una unidad básica con `"gate": false` sería complementaria y no bloquearía; úsalo si añades unidades a Básico, para no volver a cerrar las rutas a quien ya lo terminó), al pulsar «Ya opero: saltar los básicos» (`S.skipBasics`) o si ya hay progreso en ellas. Un usuario nuevo empieza en Básico. Cada unidad genera automáticamente un nodo "Repaso de la unidad" con 5 ejercicios al azar de sus lecciones.

Guía de la unidad (opcional, pero las unidades nuevas deben llevarla): `guia: [{id: "g1", titulo, texto, ejemplo?, chart?, figura?}]`, de 2 a 6 tarjetas de 70 palabras como máximo (texto + ejemplo; el test lo comprueba). Una idea por tarjeta, con un ejemplo numérico que coincida con los ejercicios. Cada ejercicio puede llevar `guia: "g2"` (enlace «Ver en la guía» antes de responder y «Repasar la guía» al fallar; todos los ejercicios fijos deben estar enlazados a su tarjeta). La teoría se intercala en las lecciones normales como un paso «tarjeta» de la cola (`{t:'tarjeta', tarjeta, unit}`, fuera de `TIPOS`; `conTarjetas()` en views/guia.js, `tipoDe()` en app.js), no en repasos, exámenes, reto, práctica, puntos débiles, mercado ni pruebas; sin vidas, XP, medición ni estadísticas. Las tarjetas vistas van en `S.tarjetas`; ver todas da 10 XP una sola vez por unidad (`S.leidas`, `premiarGuia()`). `figura`: diagrama anotado en SVG de `src/figuras.js` (velas con marcas, líneas, franjas, curvas o barras), con `alt` obligatorio; comprueba en el móvil que ninguna etiqueta se corta ni pisa velas o líneas. Se escribe con `poner_guia(unidad, [tarjeta(...)], mapa)` en `tools/contenido.py`. Mecánica completa (premio, hitos, modo repaso, deslizamiento): docs/estado.md.

Lección: `{id, title, ex: [...]}`. Los `id` deben ser únicos (se guardan en localStorage).

Cada lección guarda en `ultimo` el mayor número de ejercicio asignado nunca (el test exige que ningún id lo supere). Cada ejercicio lleva `id: "<lección>-<n>"` fijo (lo usan el repaso espaciado, las estadísticas y el test de nivel). Nunca cambies ni reutilices un id: si sobra un ejercicio, bórralo y su id queda sin usar; los nuevos toman el siguiente número (contenido.py lo hace solo). Reordenar ejercicios ya no rompe nada.

`revisar: "AAAA-MM"` (en la unidad o en el ejercicio): contenido que depende de normas o datos que cambian (tramos fiscales, FOGAIN, SOCIMI, informes SPIVA). El test avisa al llegar la fecha: revisa el texto con la norma vigente y mueve la fecha un año.

Ejercicios (`why` es obligatorio y se muestra como explicación tras responder):

- `choice`: `{t, q, opts[], a: índice, why, chart?, porque?}`. `porque`: una explicación por opción (`null` en la correcta, 35 palabras como máximo) de por qué esa opción no es correcta; al fallar se muestra la de la opción elegida antes del `why`. Todos los `choice` fijos la llevan: añádela en los nuevos con `poner_porque({id: [razones de las incorrectas en orden]})` de `tools/contenido.py`.
- `num`: `{t, q, unit: "€"|"$"|"%"|"R"|"", a: número, tol?: 0.005, why, chart?}`. El usuario puede escribir coma o punto decimal. `a` nunca negativo (el teclado decimal del móvil no tiene signo menos: pregunta «¿cuánto cae?») y mejor por debajo de 1.000 («10.000» se leería como 10).
  Calculadora en todo `num` (también en exámenes, repasos y reto): botón secundario «Calculadora» bajo el campo que abre un panel con teclado, paréntesis y «Usar resultado» (copia el resultado con coma y hasta 4 decimales al campo, foco en él); parser propio sin `eval` (`evaluar`/`formatear` en `exercises/num.js`; «=» o Enter deja el resultado formateado como operación y `run.calc.fresco` marca «recién evaluado»: un operador continúa desde él, un dígito, la coma o «(» empiezan otra y ⌫ borra sobre el resultado; con expresión inválida no cambia nada), estado en `run.calc`, sin redibujar, Escape cierra; `calcKey` lo llama el keydown global de app.js.
- Cualquier ejercicio admite `table: {cols:[...], rows:[[...]], note?}` (primera columna = cabecera de fila; celdas como texto ya formateado).
- Casos reales (`casos.json`): `{fuente, fecha, ex: {idLección: [ejercicios con "caso": "Empresa (TICKER)"]}}`. Cada lección añade al final un caso al azar de su lista. En una lección normal el primer ejercicio fijo (`ex[0]`) sale siempre primero y el resto se baraja (`startRun`); en repasos, exámenes, reto, práctica rápida, puntos débiles y pruebas todo se baraja como antes.
- `tap`: `{t, q, chart: {type:"candles", data}, a: índice de vela (0-based), why}`
- `level`: `{t, q, chart: {type:"candles", data, levels:[{id,y}], lines?:[{y,label}]}, a: "B", why}`
- `match`: `{t, q, pairs: [[término, descripción], ...], why}` (3 o más parejas). Cada término tiene un hueco; el usuario toca descripciones y llenan el primer hueco libre; tocar una colocada la devuelve y deja su hueco vacío sin mover las demás. Mismo mecanismo que `order`.
- `plan`: `{t, q, chart: {type:"candles", data, ...}, place: [{id: "entry"|"stop"|"target", label, a, start, tol?: 0.1}], step?: 0.1, why}`. Líneas que se arrastran (ratón, dedo, flechas o botones − / +). `start` debe estar a más de `tol` de `a` (el test lo comprueba). El enunciado da las cifras necesarias: se evalúa calcular y colocar, no adivinar un precio a ojo.
- `zone`: como `plan`, pero `place` son dos líneas `{id:"top", label:"Techo"}` y `{id:"bottom", label:"Suelo"}` (`top.a > bottom.a`) y la franja entre ambas se sombrea. Para marcar un rango lateral, un rango de Wyckoff o la última contracción de una base. El enunciado dice qué máximos y mínimos cuentan (p. ej., «sin contar la sacudida»).
- `slide`: `{t, q, label, min, max, step, start, a, tol?: step/2, unit?, show?: [{label, k, b?, unit?, dec?: 0}], why}`. Deslizador con botones − / +; cada fila de `show` muestra `b + valor × k` y se recalcula al moverlo (riesgo total, peso en cartera…), para que el usuario vea la consecuencia de su elección. `a` y `start` deben caer en un paso y `start` lejos de `a` (el test lo comprueba). Úsalo para elegir una cantidad con una regla (tamaño de posición, venta para rebalancear, precio máximo), no para cálculos sin consecuencia visible.
- `order`: `{t, q, items: [...en el orden correcto], why}`. Se muestran barajados; el usuario los toca en orden y puede devolver uno a la lista tocándolo (su hueco queda libre y lo llena el siguiente que toque). Solo para secuencias con un orden defendible (causa-efecto, proceso o esquema canónico), nunca para listas cuyo orden sea opinable.

Gráficos (`chart`):
- `{type:"candles", data:[[apertura,máximo,mínimo,cierre],...], vol?:[...], h?, annot?, lines?, levels?, alt}`; `annot:true` solo para una vela suelta. `vol` (mismo largo que `data`, unidades relativas) dibuja barras de volumen bajo el precio; súbele `h` a ~270.
- Líneas diagonales y panel de indicador (solo velas, valen en `tap`, `level`, `plan` y `zone`): `trend: [{i1, y1, i2, y2, label?, ext?}]` dibuja un segmento entre dos puntos (índices de vela y precios, `i1 < i2` dentro de `data`; sólido, color `--ink-2`) y, con `ext: true`, lo prolonga en discontinuo hasta el borde derecho; la etiqueta va al final, con halo, por debajo de una línea ascendente y por encima de una descendente. `ind: {label, data:[...], levels?:[{y, label?}], min?, max?}` añade bajo el precio un panel de 52 px con su propio eje (ADX, RSI…): `data` con el mismo largo que `data` de velas y `null` en los huecos, niveles como líneas discontinuas con su etiqueta a la derecha, escala con `min`/`max` o ajustada a los datos. Convive con `vol` (el indicador queda sobre el volumen): sube `h` a ~300 si están los dos y ~260 con solo uno. En `tap` la vela se elige tocando todo el alto, paneles incluidos; los paneles no añaden foco. El `alt` sigue siendo el nombre y no revela la respuesta. `test/smoke.mjs` valida longitudes, índices y `i1 < i2`.
- `{type:"line", data:[...], ma:[...], alt}` (precio + media de 30 semanas).
- El `alt` nunca debe revelar la respuesta.

## Reglas para escribir lecciones

- La dificultad sube dentro de cada ruta: una unidad no usa un concepto que se explica en una unidad posterior (al reordenar, comprueba las menciones «tras X» de CLAUDE.md).
- Datos reales y cálculos verificados: recalcula cada cifra de `a` y de `why` antes de guardar. Una cuenta mal hecha rompe la confianza del producto.
- Nivel de usuario: en Técnico y Fundamental ya conoce los conceptos básicos; se enseña criterio operativo (qué hacer, a qué nivel, con qué riesgo), no definiciones de manual. En Básico se permiten definiciones, pero siempre con un ejemplo numérico o práctico, y cada concepto apunta a dónde se usará después (ATR, R, velas).
- Marco de referencia: Weinstein (fases, MA 30 semanas), Minervini (Trend Template, VCP), Wyckoff/VSA, ATR para stops y tamaño, múltiplos R, salidas escalonadas.
- Cada ejercicio enseña una sola cosa. `why` explica el porqué con las cifras del enunciado, en 1-2 frases.
- Varía la posición de la respuesta correcta en los `choice` y que no sea la más larga (en noviembre de 2026 lo era en el 48 % de las preguntas y se bajó al 9 %; mantén cada ruta por debajo del 25-30 %, sin compensar con distractores de relleno o absolutos como «siempre» o «en ningún caso», que delatan la opción falsa): los distractores deben ser igual de creíbles y de largos (el test falla si la correcta supera 1,25 veces a la más larga del resto). La app baraja las opciones en cada lección salvo que su orden tenga sentido (`ordenFijo` en exercises/choice.js: etiquetas de 8 caracteres o menos, como A, B, C, Ninguna, o todas empiezan por la misma palabra, como Fase 1…4). La justificación va en `why`, no en la opción.
- Formato numérico en texto: coma decimal y símbolo tras espacio (`17,60 €`, `7,36 %`).
- Cada enunciado (`q`) es único en todo el contenido (el test lo comprueba).
- Contenido fiscal o normativo: solo reglas estables y bien establecidas, sin casos límite; las tablas de tramos llevan «Compruébalos cada año».
- Tono directo, sin relleno ni advertencias legales dentro de los ejercicios. Es formación, no recomendación de inversión; el aviso va en su propia pantalla (aviso legal).

## Diseño

Sistema de tokens en `src/styles.css` (`:root`, con variante oscura por `prefers-color-scheme` y `data-theme`).

- Papel azul-gris (`--bg`), tinta navy (`--ink`), verde/rojo de mercado para velas y feedback (`--up`/`--down`), ámbar (`--accent`) para la acción principal y azul (`--sel`) para la selección.
- Tipografía: Bricolage Grotesque (títulos, números grandes) y IBM Plex Sans (texto y cifras con `tabular-nums`).
- Elemento distintivo: la ruta de lecciones es una línea de precio y cada lección es una vela (hecha = verde con cuerpo proporcional a la precisión; actual = ámbar con pulso; bloqueada = doji gris). Las unidades completadas y las bloqueadas lejanas salen plegadas. Inicio, de arriba abajo: selector de ruta, como mucho un aviso de los de empezar, tarjeta «Hoy», aviso de copia, herramienta de la ruta y camino. Un solo botón principal (ámbar) por pantalla siempre que se pueda; no añadas tarjetas sueltas: mete lo nuevo en «Hoy» o en el aviso. El usuario nuevo ve «Empezar desde cero» destacado y el resto de rutas tras un botón secundario.
- No añadir: emojis como iconos, degradados decorativos, tarjetas idénticas con sombra, etiquetas en mayúsculas. El gráfico y la vela son el protagonista; el resto, discreto.
- Móvil primero (columna máx. 520 px), respeta `safe-area-inset-*` y `prefers-reduced-motion`.
- Escritorio (960 px o más, al final de styles.css): inicio en dos columnas (`.lado` + `.camino`), lecciones que no ocupan toda la altura; teclas 1-9 eligen opción y Enter comprueba o continúa. Los nodos del camino son tarjetas (`--surface`, borde `--line`, radio 14, sin sombra).
- Movimiento: solo con `prefers-reduced-motion: no-preference` y, en JS, solo si `movimiento()` (ui.js) es verdadero; interacciones por debajo de 300 ms, celebraciones por debajo de 1,2 s, nada en bucle salvo el anillo de la vela actual; sin confeti genérico ni emojis. Prioridad del propietario: que la app se sienta como un juego, con el gráfico y la vela como protagonistas. Todos los objetivos táctiles miden al menos 44 px. Detalle de cada animación, el plegado del inicio y «Hoy»: docs/estado.md.
- Accesibilidad (auditoría con axe-core sin incidencias en 15 pantallas, claro y oscuro): `#app` es la región principal (`<main>`); cada pantalla tiene un `h1` (el nombre en el inicio, el enunciado en lecciones y simuladores); barras de progreso con nombre; un gráfico con controles dentro es `role="group"`, no `img`. Texto de color sobre el fondo o con etiqueta: usa las variantes `--up-ink`/`--down-ink` (contraste ≥ 4,5), no `--up`/`--down`.

## Publicación en Cloudflare (Worker con assets estáticos)

- La web se publica como un Worker de Cloudflare con assets estáticos (directorio `.`), no como Cloudflare Pages: el build lo hace Workers Builds desde `main`, sin compilación, y `.assetsignore` deja fuera lo que no es la app (docs, tools, test, supabase, .claude…). Se sirve en `https://getrango.app/` (GitHub Pages, en `thedoneduardo.github.io/rango`, sigue en paralelo durante la mudanza). Todas las rutas son relativas: nada que empiece por `/`.
- Cloudflare quita el `.html` (`/index.html` responde 308 a `/`) y `guardar()` rechaza redirecciones: `sw.js` precarga `./` y no `index.html`; `bienvenida.html` no se precarga.
- `_headers` lleva la CSP (con `frame-ancestors 'none'`, solo válido como cabecera) y las demás cabeceras: mantenla igual que las metas de index.html y bienvenida.html (en `/bienvenida` la sustituye con `!`). `.nojekyll` evita Jekyll en GitHub Pages. `_headers` marca además `X-Robots-Tag: noindex` en `/docs/*`, `/tools/*`, `/test/*`, `/.claude/*` y `/supabase/*` (defensa en profundidad junto a `.assetsignore`).
- Cada push a `main` publica. Revisa la URL de retorno de Supabase al activar las cuentas.

## Decisiones del propietario

- Cuenta obligatoria salvo la demo (decisión del propietario, dic 2026): Rango funciona con cuenta (gratis o de pago); sin cuenta solo hay un MODO DEMO con las 2 primeras unidades de Básico (`track` basico, `n` 1 y 2: lecciones, guía y repaso de unidad). Todo lo demás pide cuenta (resto de unidades y rutas, reto del día, repaso, práctica, puntos débiles, glosario, calculadoras, herramientas de ruta, Mercado, Operación de la semana, casos ramificados, diario, itinerarios, test y prueba de nivel). Solo donde las cuentas están activas (`cuentaActiva()`: getrango.app y localhost): en thedoneduardo.github.io no hay demo ni candado. Con sesión guardada (también sin conexión) todo va como antes (con ABIERTO/PLUS igual); cerrar sesión vuelve a la demo sin borrar el progreso. El acceso lo decide `src/acceso.js` (lógica pura, sin DOM): `acceso(cosa)` (= `enDemo()` + `permitidoEnDemo(cosa)`; la capa de pago se añadirá ahí, separada de `S.plus`); todo punto de entrada de app.js llama a `bloqueado(cosa)`, que abre la vista `cuenta` con el motivo y recuerda la vista de origen (`ses.cuentaDesde`); `pintar` también desvía las vistas bloqueadas. Si añades una vista, herramienta o tipo de repaso, decide si va en la demo y llama a `acceso`/`bloqueado`.
- Monetización (30 nov 2026; preparada y DESACTIVADA con `PLUS=false` en `src/config.js`): suscripción freemium, sin publicidad ni afiliación con brókeres. Gratis siempre: Básico entero, 8 unidades de Finanzas (`nomina`, `banco`, `facturas`, `irregulares`, `pagardeudas`, `objetivofecha`, `sueldoreal`, `iabase`), la primera lección (y guía) de cada ruta avanzada, reto del día, repaso espaciado, glosario, calculadoras rápidas y Mercado de la semana. De pago: el resto de Finanzas y de las rutas avanzadas, casos reales, Operación de la semana y herramientas de ruta. No limitar la práctica gratuita con energía ni menos vidas. Precio: 6,99 €/mes o 49,99 €/año (IVA incluido), destacando el anual, con 7 días de prueba solo en el anual; cobro en la web con Stripe, no en las tiendas; plan «fundadores» a 39,99 €/año al lanzar; sin pago vitalicio al lanzar. Antes de cobrar: cuentas, datos con licencia, revisión legal y Stripe. Nunca conceder acceso real solo con `S.plus` de localStorage. Stripe está montado en MODO PRUEBA de extremo a extremo (detalle, ids y paso a real en `docs/pagos.md`): Edge Functions de Supabase `crear-pago`, `portal` y `stripe-webhook` (Managed Payments: Stripe es el comerciante registrado y gestiona el IVA), tabla `suscripciones` (solo la escribe el webhook; el usuario solo la lee) y acceso por `tienePlus()` (`acceso.js`), que sale únicamente de la última fila del servidor en memoria (`suscripcion.js`), nunca de localStorage. `PAGOS=false` en `src/config.js`: los pagos solo se ven en localhost; en getrango.app no hay nada visible hasta activarlos. Las claves de Stripe viven solo en los secretos de Supabase (`STRIPE_SECRET_KEY` la pega el propietario a mano). `borrar_cuenta` se niega con una suscripción viva sin cancelar (o `incomplete` de menos de 1 h). `crear-pago` consulta antes en Stripe y manda al portal si ya hay suscripción viva; `past_due` solo da acceso 7 días desde `fallo_desde`.
- Modo pruebas: `ABIERTO=true` en `src/config.js` es TEMPORAL (todo desbloqueado para todos). Antes de lanzar, ponerlo a `false`.
- Cumplimiento: la Operación de la semana es RETROSPECTIVA (nunca se pide planificar sobre el precio actual de un valor real); los casos reales son solo de cálculo, con enunciados en hipotético («Si se comprara…»), con fuente y fecha y marcados como formación; nunca recomendaciones ni «compra/vende». Es formación, no recomendación de inversión; el aviso va en su propia pantalla.
- Datos personales: `TITULAR` en config.js; solo el nombre es público y solo sale en el aviso legal y la política (nunca en bienvenida, pie ni metadatos); NIF y domicilio vacíos = «se facilita a quien lo solicite en <correo>»; no escribas NIF ni domicilio en el repositorio. Si añades algo que trate datos, actualiza la política de privacidad; si activas `MEDICION_URL`, menciónalo en ella y añade su dominio a `connect-src`.
- Cuentas (Supabase): ACTIVAS solo en getrango.app (`CUENTAS_HOST`; `hostPermitido` las desactiva en github.io aunque haya claves). Proyecto creado en Irlanda (eu-west-1), `docs/supabase.sql` aplicado, CAPTCHA Turnstile programado en `pedirCodigo` y activo en Supabase; `SUPABASE_URL`/`SUPABASE_ANON` (clave anon pública) puestas en config.js. Sin sesión no se hace ninguna petición a Supabase. Pasos en docs/persistencia.md.
- Uso de herramientas de terceros: ver «Comandos» (no OmniRoute, Headroom ni MemPalace).

Pendiente (por orden sugerido):
0. Antes de lanzar: poner `ABIERTO=false` en `src/config.js` (modo pruebas, todo desbloqueado).
1. Decisiones del propietario: cuentas ya activas en getrango.app (proyecto, SQL y Turnstile hechos; quedan los pendientes de «Antes de activar cuentas» en `docs/persistencia.md`: SMTP propio, caducidad del código, etc.) y, después, monetización. Los avisos de racha (push) necesitan una función programada en el servidor.
2. Antes de cobrar: **BLOQUEANTE: el contenido de pago (`cuerpos-<ruta>.json`, `casos.json`, `semana.json`) se descarga sin pagar; hay que servirlo desde una Edge Function que compruebe la suscripción y dejar solo lo gratuito en `PRECACHE`** (detalle en `docs/pagos.md`); además, configurar en Stripe la cancelación tras agotar los reintentos de un pago fallido, datos con licencia en lugar de Yahoo Finance (`docs/publicar.md`) y revisión del aviso legal por un profesional.
3. Publicación: repositorio propio, dominio, Google Play (TWA) y App Store (Capacitor), en `docs/publicar.md`.
4. Mantenimiento anual: el test avisa del contenido con `revisar` vencido (fiscalidad, FOGAIN, SOCIMI, SPIVA).
5. Ideas: avisos por Telegram con el bot del repo; bono español a 10 años si aparece una fuente fiable; más figuras en las guías donde un dibujo aclare.
6. Traducción: textos de interfaz en `src/textos.js`; el contenido es específico de España (ver `docs/publicar.md`).
7. Fuera de Rango (en el repositorio del bot): falta que el propietario anule la clave antigua de Gemini en Google AI Studio. `tools/tickers.txt` es una copia de la lista `PORTFOLIO` del bot: si cambia allí, actualízala aquí.

## Convenciones de trabajo

- **Reparto de trabajo con subagentes (`.claude/agents/`)**: el agente principal planifica y coordina; no lee, no busca y no escribe código él mismo.
  - Cualquier lectura o búsqueda en el repositorio (localizar código, entender un flujo, comprobar si un tema existe, reunir contexto) se delega en `explore` (solo lectura).
  - Cualquier escritura de código (funciones, correcciones, refactorizaciones, tests, scripts, contenido con `tools/contenido.py`) se delega en `implementer`, con instrucciones concretas: archivos, cambio y criterio de aceptación.
  - Revisión con `revisor-codigo` (diff de cada cambio de código antes del commit), `revisor-seguridad` (cambios en sync.js, carga e importación del estado, HTML con CSP, sw.js, config.js, workflows o docs/supabase.sql, y antes de activar cuentas o cobro) y `revisor-e2e` (ejecutar y diagnosticar las pruebas tras cambios de interfaz o fallos de CI). Los tres solo leen y sus correcciones las hace `implementer`. Adaptados de ECC (MIT), sin sus hooks ni servicios externos.
  - El agente principal reparte las tareas, revisa los informes, decide y se encarga de git (commit, push, PR) y de publicar el artefacto. La verificación de cifras sigue en `verificador-cifras`.

- Responde en español, directo, con datos y sin relleno.
- Entrega archivos completos listos para pegar cuando se pida código.
- Antes de dar una tarea por terminada: `npm test` en verde y revisión visual en móvil (390 px) y en escritorio, en claro y oscuro.

## graphify

El proyecto tiene un mapa de conocimiento del código en `graphify-out/` (nodos principales, comunidades y relaciones entre archivos).

Reglas:
- Si existe `graphify-out/graph.json`, ejecuta `graphify query "<pregunta>"` antes de tu primer grep, búsqueda o lectura de código fuente ante una pregunta sobre el código, y copia esta regla en el prompt de cada subagente que explore código (p. ej. `explore`). Lee archivos solo para las líneas que el mapa o una lectura previa ya hayan localizado. Usa `graphify path "<A>" "<B>"` para relaciones entre dos elementos y `graphify explain "<concepto>"` para un concepto concreto. Si la respuesta está bajo un encabezado de Markdown, `graphify section "<encabezado>"` imprime esa sección sin abrir el `.md`. Devuelven un subgrafo acotado, normalmente mucho más pequeño que `GRAPH_REPORT.md` o una búsqueda con grep.
- Si existe `graphify-out/wiki/index.md`, úsalo para orientarte en lugar de recorrer el código.
- Lee `graphify-out/GRAPH_REPORT.md` solo para una visión general de la arquitectura o si query/path/explain no dan contexto suficiente.
- Tras modificar código, ejecuta `graphify update .` para mantener el mapa al día (solo análisis sintáctico, sin coste ni red).
- El mapa no se versiona (`graphify-out/` está en `.gitignore`; se regenera en unos 7 s). En la nube lo instala el script de configuración del entorno; en local hace falta `pip install graphifyy==0.9.118` (o `uv tool install graphifyy==0.9.118`). Sin Graphify instalado, los hooks de `.claude/settings.json` no hacen nada.

