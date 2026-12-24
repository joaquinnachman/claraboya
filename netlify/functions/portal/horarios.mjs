/* Turnos, días de trabajo y cierres del estudio: se cargan en la app interna (pestaña «Horarios» de la planilla de la Oficina)
   y de acá los toman la app, el portal y scripts/dispo.mjs. Sale solo eso: el motivo de cada cierre no.
     A Desde | B Hasta | C Se ofrece || E Cerrado desde | F Cerrado hasta | G Motivo || I Día | J Se trabaja */
import { leerHoja } from './google.mjs';

const HORA = /^([01]?\d|2[0-3]):([0-5]\d)$/, SI = /^(s[ií]|x|ok|true)$/i;
const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const sinTilde = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const hora = (s) => { const m = HORA.exec(String(s || '').trim()); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
// AAAA-MM-DD o d/m/aaaa
export function fechaDe(s) {
  let m = /^(20\d\d)-(\d\d)-(\d\d)$/.exec(String(s || '').trim());
  if (!m) { const n = /^(\d{1,2})\/(\d{1,2})\/(20\d\d)$/.exec(String(s || '').trim()); m = n && [0, n[3], n[2].padStart(2, '0'), n[1].padStart(2, '0')]; }
  if (!m) return '';
  const f = `${m[1]}-${m[2]}-${m[3]}`, d = new Date(f + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === f ? f : '';
}
export function armarHorarios(filas) {
  const turnos = [], cierres = [], dias = [];
  for (const f of filas) {
    const a = hora(f[0]), b = hora(f[1]);
    if (a && b && a < b && SI.test(String(f[2] || '').trim())) turnos.push([a, b]);
    const c = fechaDe(f[4]), d = fechaDe(f[5]) || c;
    if (c && c <= d) cierres.push([c, d]);
    const n = DIAS.indexOf(sinTilde(f[8]));
    if (n >= 0 && SI.test(String(f[9] || '').trim())) dias.push(n);
  }
  return { turnos: turnos.sort((x, y) => (x[0] < y[0] ? -1 : 1)).slice(0, 12), cierres: cierres.sort((x, y) => (x[0] < y[0] ? -1 : 1)).slice(0, 40), dias };
}
let cache = { hasta: 0, d: null };
export async function horarios(E) {
  if (!cache.d || cache.hasta < Date.now()) cache = { hasta: Date.now() + 60000, d: armarHorarios(await leerHoja(E.sa, E.hoja, 'Horarios!A2:J60')) };
  return cache.d;
}
