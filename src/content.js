import {t} from './textos.js';
// Carga el contenido (src/content/units.json, generado a partir de src/content/units/, más casos.json)
// y construye la lista plana de lecciones. Una sola petición para todas las unidades.
const get=async f=>(await fetch(new URL('./content/'+f,import.meta.url))).json();
// En paralelo: casos.json (generado por tools/casos.py) es opcional; si falta, las lecciones funcionan igual.
// semana.json (tools/semana.py) es la «Operación de la semana» (retrospectiva: gráfico + `despues`); opcional. Con el formato antiguo (sin `despues`) se ignora.
// historico.json (tools/historico.py): rentabilidades anuales reales para el simulador de cartera; opcional.
// mercado.json (tools/mercado.py): «Mercado de la semana», preguntas con lo que pasó de verdad; opcional.
// ramas/: casos ramificados (src/content/ramas/index.json lista los ids; cada caso es <id>.json); opcionales.
export const [UNITS,CASOS,SEMANA,GLOSARIO,HISTORICO,MERCADO,RAMAS]=await Promise.all([get('units.json'),get('casos.json').catch(()=>null),get('semana.json').then(w=>w&&Array.isArray(w.despues)&&w.despues.length?w:null).catch(()=>null),get('glosario.json').catch(()=>[]),get('historico.json').catch(()=>null),get('mercado.json').catch(()=>null),get('ramas/index.json').then(ids=>Promise.all(ids.map(i=>get('ramas/'+i+'.json')))).catch(()=>[])]);
// La ruta «basico» es el primer nivel: desbloquea las demás (o se salta desde el inicio).
// Orden del selector. Una ruta sin unidades (p. ej. «inmobiliaria» mientras no tenga contenido) no se muestra.
export const TRACKS=['basico','personal','pasiva','inmobiliaria','fundamental','tecnico','derivados','cripto'].filter(id=>UNITS.some(u=>(u.track||'tecnico')===id)).map(id=>({id,title:t.rutas[id]}));
// Rutas siempre abiertas: Básico y Finanzas (personal) no exigen haber completado nada antes.
export const libre=r=>r==='basico'||r==='personal';
export const trackOf=u=>u.track||'tecnico';
// Cada ejercicio fijo tiene un id estable («idLección-n», asignado al crearlo y que no cambia aunque se reordene):
// lo usan el repaso espaciado, las estadísticas y el test de nivel. Los casos reales no tienen.
export const EXBYID=new Map();
UNITS.forEach(u=>(u.lessons||[]).forEach(l=>l.ex.forEach(e=>{e.lesson=l.id;EXBYID.set(e.id,e)})));
// Test de nivel: dos ejercicios (id) de cada unidad obligatoria de Básico. Si se añade una unidad obligatoria,
// añade aquí dos de sus ejercicios (el test comprueba que cada unidad tiene los suyos).
export const PLACEMENT=['ba1-1','ba2-4','bb1-1','bb2-3','bc1-1','bc2-3','bd1-1','bd2-2','be1-1','be2-3','bf1-2','bf2-3'];
export const FLAT=[];
UNITS.forEach(u=>{
  if(!u.lessons) return;
  u.lessons.forEach(l=>{
    const casos=(CASOS&&CASOS.ex&&CASOS.ex[l.id])||[];
    FLAT.push(Object.assign({},l,{unit:u,kind:'lesson',casos}));
  });
  FLAT.push({id:u.id+'-rev',title:t.repasoUnidad,unit:u,kind:'review'});
});
// Examen de la unidad: EXAMEN_N ejercicios al azar de sus lecciones (o todos, si hay menos).
export const EXAMEN_N=8;
export const exCount=l=>l.kind==='review'?Math.min(EXAMEN_N,l.unit.lessons.reduce((a,x)=>a+x.ex.length,0)):l.ex.length+(l.casos.length?1:0);
