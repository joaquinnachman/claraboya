/* La pestaña DASHBOARD de la planilla PRODU de un cliente, pasada a algo que se entienda de un vistazo.
   Las columnas se buscan por el título (cada cliente tiene las suyas: violines, bandoneón, percusión…).
   Pasos: todo lo que está entre PROGRESO (o AVANCE) y LUFS. Celda vacía = ese paso no va en ese tema.
   OK = hecho, «En progreso» = la mitad, cualquier otra cosa = falta. Es la misma cuenta que hace la columna AVANCE.
   Las notas y los textos sueltos de las celdas no salen de acá. */
const limpio = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();

const NOMBRES = {
  PERCUS: 'Percusión', PERCU: 'Percusión', BATERIA: 'Batería', BAJO: 'Bajo', GTRS: 'Guitarras', GTR: 'Guitarra',
  'GTR ELEC': 'Guitarra eléctrica', 'GTR ACUST': 'Guitarra acústica', SYNTHS: 'Sintes', PIANO: 'Piano', VIOLINES: 'Violines',
  VOCES: 'Voces', COROS: 'Coros', BANDO: 'Bandoneón', FXS: 'Efectos', AMBS: 'Ambientes'
};
const FASES = { PREPROD: 'pre', PREPRODUCCION: 'pre', EDIT: 'edicion', EDICION: 'edicion', MIX: 'mezcla', MEZCLA: 'mezcla', MASTER: 'master' };
const nombrePaso = (t) => NOMBRES[t] || t.charAt(0) + t.slice(1).toLowerCase();

function estado(celda) {
  const v = limpio(celda);
  if (!v) return null;
  if (/^(OK|LISTO|SI|HECHO)$/.test(v)) return 1;
  return /^EN (PROGRESO|PROCESO|CURSO)$/.test(v) ? 0.5 : 0;
}

export function armarProgreso(filas) {
  const titulos = (filas[0] || []).map(limpio);
  const col = (...n) => titulos.findIndex((t) => n.includes(t));
  const cTema = col('CANCION', 'TEMA'), desde = Math.max(col('PROGRESO'), col('AVANCE')) + 1;
  if (cTema < 0 || !desde) return [];
  const fin = col('LUFS', 'FECHA ENVIADO'), hasta = fin > desde ? fin : titulos.length;
  const dato = (f, c, max) => (c < 0 ? '' : String(f[c] || '').trim().slice(0, max));
  const out = [];
  for (const f of filas.slice(1)) {
    const nombre = dato(f, cTema, 120);
    if (!nombre) continue;
    const fases = { pre: null, grabacion: null, edicion: null, mezcla: null, master: null }, pasos = [];
    let suma = 0, cuantos = 0, sumaG = 0, cuantosG = 0;
    for (let i = desde; i < hasta; i++) {
      const e = titulos[i] ? estado(f[i]) : null;
      if (e === null) continue;
      suma += e; cuantos++;
      if (FASES[titulos[i]]) fases[FASES[titulos[i]]] = e;
      else { pasos.push({ paso: nombrePaso(titulos[i]), e }); sumaG += e; cuantosG++; }
    }
    if (cuantosG) fases.grabacion = sumaG / cuantosG;
    const av = cuantos ? suma / cuantos : 0;
    out.push({ nombre, tono: dato(f, col('TONALIDAD'), 12), bpm: dato(f, col('BPM'), 8), avance: Math.round(av * 100), etapa: etapa(fases, av), fases, pasos });
    if (out.length >= 60) break;
  }
  return out;
}

function etapa(f, av) {
  if (f.master === 1) return 'Listo';
  if (!av) return 'A empezar';
  if (f.mezcla === 1) return 'Falta el master';
  if (f.grabacion !== null && f.grabacion < 1) return f.grabacion > 0 ? 'Grabando' : 'Preproducción';
  if (f.mezcla > 0 || f.edicion === 1 || f.edicion === null) return 'En mezcla';
  return 'En edición';
}
