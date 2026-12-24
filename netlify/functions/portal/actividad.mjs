/* Lo que hacen los clientes, anotado en una planilla propia («Portal, actividad») que lee la app interna del estudio.
   Es la única planilla donde la cuenta de servicio puede escribir; cuál es sale de los ajustes de la pestaña «Portal».
     Pendientes  A ID | B Fecha | C Cliente | D Quién | E Qué | F Tema | G Minuto | H Texto | I Hecho | J Tu respuesta | K Enviada | L Archivo | M Carpeta | N Nombre del archivo | O Ronda
     Consultas   A ID | B Fecha | C Nombre | D Contacto | E Qué | F Instrumentos | G Temas | H Referencias | I Cuándo | J Detalle | K Origen | L Pasada
     Uso         A Fecha | B Cliente | C Quién | D Qué hizo | E Detalle
   Todo se escribe como texto (RAW): nada de lo que mande un cliente puede leerse como fórmula.
   Si la planilla no responde, la fila queda en cola (Netlify Blobs) y la sube después portal-oficina.mjs. */
import crypto from 'node:crypto';
import { leerHoja, escribirHoja } from './google.mjs';

const AR = { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
export const fechaHora = (d = new Date()) => { const p = Object.fromEntries(new Intl.DateTimeFormat('es-AR', AR).formatToParts(d).map((x) => [x.type, x.value])); return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`; };
const RANGO = { Pendientes: 'Pendientes!A1:O1', Consultas: 'Consultas!A1:L1', Uso: 'Uso!A1:E1' };

export const anotar = (store, E, hoja, tab, fila) => anotarVarias(store, E, hoja, tab, [fila]);
export async function anotarVarias(store, E, hoja, tab, filas) {
  if (!hoja) return;
  const f = filas.map((l) => l.map((x) => String(x == null ? '' : x).slice(0, 700)));
  try { await escribirHoja(E.sa, hoja, RANGO[tab], f, 'append'); }
  catch { await store.setJSON(`cola/${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`, { tab, filas: f }); }
}
export async function subirCola(store, E, hoja) {
  const { blobs } = await store.list({ prefix: 'cola/' });
  for (const b of blobs.slice(0, 50)) {
    const d = await store.get(b.key, { type: 'json' });
    if (d && RANGO[d.tab]) await escribirHoja(E.sa, hoja, RANGO[d.tab], d.filas || [d.f], 'append');
    await store.delete(b.key);
  }
}
export const pendiente = (id, c, quien, que, tema, minuto, texto, archivo, nombre, ronda = '') => [id, fechaHora(), c.nombre, quien, que, tema, minuto, texto, '', '', '', archivo, c.carpeta, nombre, ronda];

// Marca una fila de Pendientes desde el portal («Sí», «» o «Borrada»). Si no está, no pasa nada.
export async function marcar(E, hoja, id, valor) {
  if (!hoja) return;
  try {
    const ids = await leerHoja(E.sa, hoja, 'Pendientes!A1:A5000'), i = ids.findIndex((f) => f[0] === id);
    if (i > 0) await escribirHoja(E.sa, hoja, `Pendientes!I${i + 1}`, [[valor]], 'update');
  } catch { /* se puede marcar de nuevo */ }
}
// Las notas que el estudio tildó en su app: { idNota: true }. Sin planilla, vale lo que diga el portal.
export async function hechas(E, hoja, carpeta) {
  if (!hoja) return null;
  try {
    const f = await leerHoja(E.sa, hoja, 'Pendientes!A2:M5000');
    return Object.fromEntries(f.filter((x) => x[12] === carpeta).map((x) => [x[0], /^s[ií]$/i.test(String(x[8] || '').trim())]));
  } catch { return null; }
}
