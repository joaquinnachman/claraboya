/* «Listo para salir»: con el master aprobado, lo que falta para publicar un tema, y al final el comentario del cliente.
     salida/CARPETA/TEMA   { tema, pasos: { portada, creditos, distribuidora }, fecha: 'AAAA-MM-DD', completo, comento } */
import crypto from 'node:crypto';
import { textoLimpio } from './charla.mjs';

export const PASOS = ['portada', 'creditos', 'distribuidora'];
const clave = (carpeta, tema) => `salida/${carpeta}/${crypto.createHash('sha256').update(tema).digest('base64url').slice(0, 24)}`;
export const temaLimpio = (t) => textoLimpio(t).replace(/\s+/g, ' ').slice(0, 90);
const vacia = (tema) => ({ tema, pasos: {}, fecha: '', completo: 0, comento: 0 });

export async function salidasDe(store, carpeta) {
  const { blobs } = await store.list({ prefix: `salida/${carpeta}/` }), r = {};
  await Promise.all(blobs.map(async (b) => { const d = await store.get(b.key, { type: 'json' }); if (d) r[d.tema] = { pasos: d.pasos, fecha: d.fecha, comento: !!d.comento }; }));
  return r;
}
// Devuelve { recien: true } la primera vez que queda todo completo
export async function cambiarSalida(store, carpeta, tema, d) {
  const k = clave(carpeta, tema), s = await store.get(k, { type: 'json' }) || vacia(tema);
  if (d.fecha !== undefined) {
    if (d.fecha && (!/^20\d\d-\d\d-\d\d$/.test(d.fecha) || isNaN(Date.parse(d.fecha)))) return { error: 'Esa fecha no es válida.' };
    s.fecha = d.fecha || '';
  } else if (PASOS.includes(d.paso)) s.pasos[d.paso] = !!d.si;
  else return { error: 'No se entendió.' };
  const listo = !!s.fecha && PASOS.every((p) => s.pasos[p]), recien = listo && !s.completo;
  if (recien) s.completo = Date.now();
  await store.setJSON(k, s);
  return { recien, fecha: s.fecha };
}
export async function comentar(store, carpeta, tema, d) {
  const k = clave(carpeta, tema), s = await store.get(k, { type: 'json' });
  if (!s || !s.completo) return { error: 'Primero completá la lista.' };
  if (s.comento) return { error: 'Ya nos dejaste tu comentario. ¡Gracias!' };
  const texto = textoLimpio(d.texto);
  if (!texto && !d.maqueta) return { error: 'Escribí tu comentario.' };
  await store.setJSON(k, { ...s, comento: Date.now() });
  return { texto };
}
