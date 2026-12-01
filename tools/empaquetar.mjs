// Junta src/content/units/ (index.json + un archivo por unidad) en los archivos que descarga la app:
//  - src/content/units.json: el esqueleto de todas las unidades (lo único que bloquea el primer pintado);
//  - src/content/cuerpos-<ruta>.json: ejercicios completos y guías de cada ruta (segundo plano o al jugar).
// Los archivos por unidad son la fuente; estos se generan (no se editan a mano) y npm test comprueba que están al día.
// Uso: npm run empaquetar   (tools/contenido.py lo hace solo al guardar)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = createRequire(import.meta.url)('../test/contenido.cjs');
const archivos = C.archivos(root);
for (const f of C.cuerposExistentes(root)) if (!(f in archivos)) fs.unlinkSync(f);  // ruta que ya no existe
for (const [f, txt] of Object.entries(archivos)) fs.writeFileSync(f, txt);
console.log('units.json: ' + C.indice(root).length + ' unidades, ' + (Object.keys(archivos).length - 1) + ' archivos de cuerpos');
