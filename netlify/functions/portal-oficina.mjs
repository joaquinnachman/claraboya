/* Cada diez minutos: manda al portal las respuestas que el estudio escribió en su app (columna «Tu respuesta» de Pendientes),
   sube lo que haya quedado en cola y recorta el registro de uso cuando se hace muy largo. */
import { getStore } from '@netlify/blobs';
import { entorno, clientes } from './portal/portal.mjs';
import { leerHoja, escribirHoja, borrarFilas } from './portal/google.mjs';
import { sumarNota, avisar, titulo } from './portal/charla.mjs';
import { subirCola, fechaHora } from './portal/actividad.mjs';

export async function responder(store, E, lista) {
  const hoja = lista.ajustes.actividad, filas = await leerHoja(E.sa, hoja, 'Pendientes!A1:N5000');
  let n = 0;
  for (let i = 1; i < filas.length; i++) {
    const f = filas[i], texto = String(f[9] || '').trim(), archivo = String(f[11] || ''), c = lista.find((x) => x.carpeta && x.carpeta === f[12]);
    if (!texto || String(f[10] || '').trim()) continue;
    let estado = 'No se pudo: falta el tema';
    if (c && /^[\w-]{5,100}$/.test(archivo)) {
      // primero se marca: si algo falla después, no se manda dos veces
      await escribirHoja(E.sa, hoja, `Pendientes!K${i + 1}`, [['Mandando…']], 'update');
      const m = /^(\d{1,3}):(\d{2})$/.exec(String(f[6] || '').trim());
      const r = await sumarNota(store, c.carpeta, archivo, { texto, seg: m ? m[1] * 60 + Number(m[2]) : NaN, de: 'estudio', quien: 'Claraboya', nombre: f[13] });
      estado = r.error ? 'No se pudo: ' + r.error : fechaHora();
      if (!r.error && lista.ajustes.abierto && c.acceso) await avisar(store, E.vapid, c.carpeta, c.mails, { titulo: 'Claraboya te respondió en ' + (titulo(f[13]) || 'un tema'), texto: r.texto, archivo }, 'nota-' + archivo);
    }
    await escribirHoja(E.sa, hoja, `Pendientes!K${i + 1}`, [[estado]], 'update');
    if (++n >= 20) break;
  }
  return n;
}

export default async () => {
  const E = entorno();
  if (!E.listo) return;
  const lista = await clientes(E), hoja = lista.ajustes.actividad;
  if (!hoja) return;
  const store = getStore({ name: 'portal', consistency: 'strong' });
  try { await subirCola(store, E, hoja); await responder(store, E, lista); } catch { console.error('portal-oficina: la planilla de actividad no respondió'); }
  if (new Date().getUTCHours() === 7 && new Date().getUTCMinutes() < 10) {
    try { const uso = await leerHoja(E.sa, hoja, 'Uso!A1:A9000'); if (uso.length > 4000) await borrarFilas(E.sa, hoja, 'Uso', 1, uso.length - 3000); } catch { /* mañana */ }
  }
};
export const config = { schedule: '*/10 * * * *' };
