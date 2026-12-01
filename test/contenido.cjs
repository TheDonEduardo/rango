// Lee el contenido desde Node (tests, e2e y tools/empaquetar.mjs).
// Fuente: src/content/units/index.json (orden) + un archivo por unidad. La app carga src/content/units.json,
// que es esas unidades juntas, generado con npm run empaquetar.
const fs = require('fs'), path = require('path');
const leer = f => JSON.parse(fs.readFileSync(f, 'utf8'));
exports.dirUnidades = root => path.join(root, 'src/content/units');
exports.paquete = root => path.join(root, 'src/content/units.json');
exports.indice = root => leer(path.join(exports.dirUnidades(root), 'index.json'));
exports.unidades = root => exports.indice(root).map(id => leer(path.join(exports.dirUnidades(root), id + '.json')));
exports.casos = root => { try { return leer(path.join(root, 'src/content/casos.json')); } catch (e) { return {ex: {}}; } };

// Paquete de la app (lo genera tools/empaquetar.mjs; npm test comprueba que está al día). Dos capas:
//  - src/content/units.json: el ESQUELETO de todas las unidades (unidad sin guía ni `revisar`, lecciones sin `ultimo`,
//    ejercicios reducidos a {id, t} y guía reducida a [{id}]). Basta para pintar el inicio, el camino, las estadísticas
//    y los itinerarios: es lo único que bloquea el primer pintado.
//  - src/content/cuerpos-<ruta>.json: por ruta, lo que falta ([{id, guia?, lessons: [{id, ex: [ejercicio completo]}]}]).
//    La app lo descarga en segundo plano y lo funde en su sitio (src/content.js) antes de jugar o abrir una guía.
exports.rutaDe = u => u.track || 'tecnico';
exports.partes = root => {
  const us = exports.unidades(root), cuerpos = {};
  const esqueleto = us.map(u => {
    const {guia, lessons, revisar, ...r} = u;
    const e = {...r};
    if (guia) e.guia = guia.map(c => ({id: c.id}));
    e.lessons = lessons ? lessons.map(l => ({id: l.id, title: l.title, ex: l.ex.map(x => ({id: x.id, t: x.t}))})) : lessons;
    const c = {id: u.id};
    if (guia) c.guia = guia;
    if (lessons) c.lessons = lessons.map(l => ({id: l.id, ex: l.ex}));
    (cuerpos[exports.rutaDe(u)] = cuerpos[exports.rutaDe(u)] || []).push(c);
    return e;
  });
  return {esqueleto, cuerpos};
};
// Todos los archivos generados: {ruta absoluta: texto}.
exports.archivos = root => {
  const {esqueleto, cuerpos} = exports.partes(root), out = {[exports.paquete(root)]: JSON.stringify(esqueleto) + '\n'};
  for (const r in cuerpos) out[exports.paqueteCuerpos(root, r)] = JSON.stringify(cuerpos[r]) + '\n';
  return out;
};
exports.paqueteCuerpos = (root, ruta) => path.join(root, 'src/content/cuerpos-' + ruta + '.json');
exports.cuerposExistentes = root => fs.readdirSync(path.join(root, 'src/content')).filter(f => /^cuerpos-.*\.json$/.test(f)).map(f => path.join(root, 'src/content', f));
