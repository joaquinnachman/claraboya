/* Cada diez minutos: manda al portal las respuestas que el estudio escribió en su app (columna «Tu respuesta» de Pendientes),
   sube lo que haya quedado en cola, una vez por hora revisa que se pueda leer la carpeta de cada cliente (pestaña «Estado») y recorta el registro de uso cuando se hace muy largo. */
import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { entorno, clientes } from './portal/portal.mjs';
import { limpiarTopes } from './consulta.mjs';
import { leerHoja, escribirHoja, borrarFilas, hijos } from './portal/google.mjs';
import { sumarNota, avisar, titulo } from './portal/charla.mjs';
import { subirCola, fechaHora } from './portal/actividad.mjs';

const MANDANDO = 'Mandando…';
// siempre el mismo id para la misma respuesta: si hay que reintentar, no queda dos veces
function idRespuesta(f, texto) {
  const h = crypto.createHash('sha256').update(JSON.stringify([f[0], f[12], f[11], texto])).digest('hex');
  return 'r' + h.slice(0, 9) + '-' + h.slice(9, 17);
}
async function responderFila(store, E, lista, f, fila) {
  const hoja = lista.ajustes.actividad, texto = String(f[9]).trim(), archivo = String(f[11] || ''), c = lista.find((x) => x.carpeta && x.carpeta === f[12]);
  const anotarEstado = (v) => escribirHoja(E.sa, hoja, `Pendientes!K${fila}`, [[v]], 'update');
  if (!c || !/^[\w-]{5,100}$/.test(archivo)) return anotarEstado('No se pudo: falta el tema');
  await anotarEstado(MANDANDO);   // si la planilla no responde, corta acá y no se manda nada
  const m = /^(\d{1,3}):(\d{2})$/.exec(String(f[6] || '').trim());
  const r = await sumarNota(store, c.carpeta, archivo, { id: idRespuesta(f, texto), texto, seg: m ? m[1] * 60 + Number(m[2]) : NaN, de: 'estudio', quien: 'Claraboya', nombre: f[13] });
  if (r.error) return anotarEstado('No se pudo: ' + r.error);
  if (lista.ajustes.abierto && c.acceso) {
    // la nota ya está en el portal: que falle la notificación no la frena
    try { await avisar(store, E.vapid, c.carpeta, c.mails, { titulo: 'Claraboya te respondió en ' + (titulo(f[13]) || 'un tema'), texto: r.texto, archivo }, 'nota-' + archivo); }
    catch { console.error('portal-oficina: la respuesta salió, la notificación no'); }
  }
  return anotarEstado(fechaHora());
}
export async function responder(store, E, lista) {
  const hoja = lista.ajustes.actividad, filas = await leerHoja(E.sa, hoja, 'Pendientes!A1:N5000');
  let n = 0;
  for (let i = 1; i < filas.length; i++) {
    const f = filas[i], texto = String(f[9] || '').trim(), enviada = String(f[10] || '').trim();
    if (!texto || (enviada && enviada !== MANDANDO)) continue;   // «Mandando…» de una vuelta anterior: falló a mitad de camino, se reintenta
    try { await responderFila(store, E, lista, f, i + 1); } catch { console.error('portal-oficina: una respuesta no salió, se reintenta en la próxima vuelta'); }
    if (++n >= 20) break;
  }
  return n;
}

// Qué le falta a cada cliente para que el portal le ande: lo muestra el panel de la app del estudio
export async function revisar(E, lista) {
  const ahora = fechaHora(), con = lista.filter((c) => c.carpeta).slice(0, 60);
  const filas = await Promise.all(con.map(async (c) => {
    try {
      const l = await hijos(E.sa, c.carpeta);
      // Drive contesta una lista vacía cuando la carpeta no está compartida con el portal
      return [c.nombre, l.length ? 'Sí' : 'Vacía o sin compartir', l.some((f) => /spreadsheet/.test(f.mimeType)) ? 'Sí' : 'No', ahora];
    } catch { return [c.nombre, 'Vacía o sin compartir', 'No', ahora]; }
  }));
  while (filas.length < 60) filas.push(['', '', '', '']);
  await escribirHoja(E.sa, lista.ajustes.actividad, 'Estado!A2:D61', filas, 'update');
}

export default async () => {
  const E = entorno();
  if (!E.listo) return;
  const lista = await clientes(E), hoja = lista.ajustes.actividad;
  if (!hoja) return;
  const store = getStore({ name: 'portal', consistency: 'strong' });
  try { await subirCola(store, E, hoja); await responder(store, E, lista); } catch { console.error('portal-oficina: la planilla de actividad no respondió'); }
  if (new Date().getUTCMinutes() < 10) { try { await revisar(E, lista); await limpiarTopes(store); } catch { /* en la próxima hora */ } }
  if (new Date().getUTCHours() === 7 && new Date().getUTCMinutes() < 10) {
    try { const uso = await leerHoja(E.sa, hoja, 'Uso!A1:A9000'); if (uso.length > 4000) await borrarFilas(E.sa, hoja, 'Uso', 1, uso.length - 3000); } catch { /* mañana */ }
  }
};
export const config = { schedule: '*/10 * * * *' };
