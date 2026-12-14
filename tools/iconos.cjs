// Genera los iconos de la PWA (icons/*.png) y icons/icon.svg desde la marca de Rango:
// tres velas ascendentes sobre la línea de precio (verde hecha, ámbar actual, gris bloqueada).
// Uso: node tools/iconos.cjs   (requiere Playwright con Chromium)
// La marca y sus versiones: docs/marca.md.
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const out = path.join(__dirname, '..', 'icons');

// escala = fracción del lado que ocupa la marca (la versión «maskable» deja margen de seguridad para el recorte de Android).
const svg = (escala, redondeo) => {
  const cx = 50, cy = 52, s = escala;
  const velas = [[-24, 10, '#2BC48A', 24], [0, -5, '#F5B041', 30], [24, -20, '#64748B', 21]];
  const pts = velas.map(([dx, dy]) => `${cx + dx * s},${cy + dy * s}`).join(' ');
  const dibujo = velas.map(([dx, dy, col, alto]) => {
    const x = cx + dx * s, y = cy + dy * s, w = 10 * s, h = alto * s;
    return `<line x1="${x}" x2="${x}" y1="${y - h * 0.72}" y2="${y + h * 0.72}" stroke="${col}" stroke-width="${3.2 * s}" stroke-linecap="round"/>
<rect x="${x - w}" y="${y - h / 2}" width="${2 * w}" height="${h}" rx="${4.2 * s}" fill="${col}"/>`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<rect width="100" height="100" rx="${redondeo}" fill="#12202F"/>
<polyline points="${pts}" fill="none" stroke="#E8EEF5" stroke-width="${2.6 * s}" stroke-linejoin="round"/>
${dibujo}
</svg>`;
};

const iconos = [
  ['icon-192.png', 192, svg(0.95, 0)],
  ['icon-512.png', 512, svg(0.95, 0)],
  ['maskable-512.png', 512, svg(0.78, 0)],
  ['apple-touch-icon.png', 180, svg(0.95, 0)],
];

(async () => {
  fs.mkdirSync(out, {recursive: true});
  fs.writeFileSync(path.join(out, 'icon.svg'), svg(0.95, 22));
  const b = await chromium.launch();
  for (const [nombre, lado, src] of iconos) {
    const p = await b.newPage({viewport: {width: lado, height: lado}, deviceScaleFactor: 1});
    await p.setContent(`<style>html,body{margin:0}svg{display:block;width:${lado}px;height:${lado}px}</style>${src}`);
    await p.screenshot({path: path.join(out, nombre), omitBackground: false});
    await p.close();
  }
  await b.close();
  console.log('Iconos generados en', out);
})();
