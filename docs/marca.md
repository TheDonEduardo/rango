# Marca de Rango

La marca son tres velas japonesas ascendentes sobre la línea de precio, con el
código de colores del camino de lecciones: verde la lección hecha, ámbar la
actual y gris la siguiente bloqueada. Fondo azul marino `#12202F`, verde
`#2BC48A`, ámbar `#F5B041`, gris `#64748B`, tinta `#E8EEF5`.

## Archivos (en `icons/`)

- `icon.svg`: icono de la app y favicon (fondo redondeado).
- `marca.svg`: solo la marca, sin fondo (para cabeceras y vídeos).
- `logo-horizontal.svg`: marca + «Rango» + lema (texto convertido a trazados con Bricolage Grotesque e IBM Plex Sans de `fonts/`, sin depender de fuentes instaladas), para cabeceras y redes.
- `logo-vertical.svg`: versión apilada, para avatar con texto y carteles.
- `icon-192.png`, `icon-512.png`, `maskable-512.png`, `apple-touch-icon.png`:
  iconos de la PWA, generados desde la misma marca con
  `node tools/iconos.cjs` (requiere Playwright con Chromium; fuera del repo,
  `NODE_PATH=/opt/node-tools/node_modules node tools/iconos.cjs`). Al cambiar
  la marca hay que regenerarlos y subir el resultado.
- `og.png` (1200×630, imagen al compartir el enlace): la genera el mismo
  comando, con las fuentes de `fonts/` incrustadas.

En la app, el logo de la cabecera es SVG en línea (`LOGO` en `src/icons.js`,
estilos `.brand` en `src/styles.css`) y en `bienvenida.html` va incrustado
igual, para no pedir archivos extra ni terceros.

## Uso

- Avatar de redes y de la app: `icon.svg` o el PNG de 512.
- Cabecera, portada y vídeos: `logo-horizontal.svg` sobre fondo oscuro.
- Sobre fondo claro, la marca sin fondo (`marca.svg`) con el texto en tinta.
- No deformar, no recolorear las velas y dejar aire alrededor: al menos el
  ancho de una vela por cada lado.
