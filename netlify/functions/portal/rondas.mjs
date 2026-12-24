/* Rondas de revisión: las notas del cliente quedan como borrador hasta que manda la ronda, y ahí salen todas juntas.
     ronda/CARPETA/TEMA   { tema, n, t }   n = rondas mandadas */
import crypto from 'node:crypto';
import { todos } from './charla.mjs';

const clave = (carpeta, tema) => `ronda/${carpeta}/${crypto.createHash('sha256').update(tema).digest('base64url').slice(0, 24)}`;
export async function rondasDe(store, carpeta) {
  return Object.fromEntries((await todos(store, `ronda/${carpeta}/`)).map((r) => [r.tema, r.n]));
}
// Pasa a mandadas las notas en borrador de un tema. Devuelve { n, notas } o { error }.
export async function mandarRonda(store, carpeta, tema) {
  const notas = (await todos(store, `nota/${carpeta}/`)).filter((x) => x.borrador && x.de === 'cliente' && x.tema === tema).sort((a, b) => (a.seg ?? -1) - (b.seg ?? -1) || a.t - b.t);
  if (!notas.length) return { error: 'No hay notas nuevas para mandar.' };
  const k = clave(carpeta, tema), r = await store.get(k, { type: 'json' }), n = ((r && r.n) || 0) + 1;
  await store.setJSON(k, { tema, n, t: Date.now() });
  await Promise.all(notas.map(({ clave: c, borrador, ...x }) => store.setJSON(c, { ...x, ronda: n })));
  return { n, notas: notas.map((x) => ({ id: x.clave.split('/')[3], archivo: x.clave.split('/')[2], seg: x.seg, texto: x.texto, nombre: x.nombre })) };
}
