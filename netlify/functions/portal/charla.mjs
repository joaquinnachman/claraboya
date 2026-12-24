/* Lo que se escribe en el portal: notas sobre un tema (con el minuto), mezclas aprobadas y avisos. Netlify Blobs «portal».
   Cada nota es una entrada aparte, así dos personas escribiendo a la vez no se pisan:
     nota/CARPETA/ARCHIVO/ID   { t, seg, texto, de: 'cliente'|'estudio', quien, hecho, nombre, tema, borrador, ronda }
     ok/CARPETA/ARCHIVO        { t, quien, nombre }
     aviso/PARA/ID             { t, titulo, texto, archivo, cliente }   PARA = la carpeta del cliente o «estudio»
     push/PERSONA/SUSCRIPCION  { email, sub }
     mirado/CARPETA            { t }   hasta dónde ya se avisó de archivos nuevos
   La carpeta siempre sale de la sesión (o del «ver como» del admin); el archivo, de un permiso firmado. */
import crypto from 'node:crypto';
import { mandar, suscripcionValida } from './push.mjs';

const MAX_NOTAS = 400, MAX_AVISOS = 40, MAX_EQUIPOS = 6;
const WEB = 'https://claraboyaestudio.netlify.app';
const corto = (s) => crypto.createHash('sha256').update(String(s)).digest('base64url').slice(0, 24);
const nuevoId = () => Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex');
export const reloj = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
export const titulo = (nombre) => String(nombre || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/^\d{4}-\d{1,2}-\d{1,2}[ _-]*/, '').trim().slice(0, 90);

export async function todos(store, prefijo) {
  const { blobs } = await store.list({ prefix: prefijo });
  const l = await Promise.all(blobs.map(async (b) => { const d = await store.get(b.key, { type: 'json' }); return d && { ...d, clave: b.key }; }));
  return l.filter(Boolean);
}

// `tildadas`: las notas marcadas como hechas en la app del estudio (mandan sobre lo guardado acá)
// `estudio`: no ve las notas que el cliente todavía no mandó
export async function leerCharla(store, carpeta, tildadas, estudio) {
  const [n, o, h] = await Promise.all([todos(store, `nota/${carpeta}/`), todos(store, `ok/${carpeta}/`), tildadas || null]);
  const notas = {}, aprobadas = {};
  for (const x of n.sort((a, b) => (a.seg ?? -1) - (b.seg ?? -1) || a.t - b.t)) {
    if (estudio && x.borrador) continue;
    const [, , archivo, id] = x.clave.split('/');
    (notas[archivo] = notas[archivo] || []).push({ id, t: x.t, seg: x.seg, texto: x.texto, de: x.de, quien: x.quien, borrador: x.borrador ? x.tema : undefined, hecho: h && id in h ? h[id] : !!x.hecho });
  }
  for (const x of o) aprobadas[x.clave.split('/')[2]] = { t: x.t, quien: x.quien };
  return { notas, aprobadas };
}

export function textoLimpio(t) {
  return String(t == null ? '' : t).normalize('NFC').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 600);
}
export async function sumarNota(store, carpeta, archivo, d) {
  const texto = textoLimpio(d.texto), seg = Number.isFinite(d.seg) && d.seg >= 0 && d.seg < 36000 ? Math.floor(d.seg) : null;
  if (!texto) return { error: 'Escribí la nota.' };
  const id = d.id || nuevoId();   // con `id` fijo (respuestas del estudio), repetir el envío pisa la misma nota
  const { blobs } = await store.list({ prefix: `nota/${carpeta}/` });
  if (blobs.length >= MAX_NOTAS && !blobs.some((b) => b.key.endsWith('/' + id))) return { error: 'Hay demasiadas notas. Borrá las que ya no sirven.' };
  await store.setJSON(`nota/${carpeta}/${archivo}/${id}`, { t: Date.now(), seg, texto, de: d.de, quien: d.quien, nombre: String(d.nombre || '').slice(0, 200), ...(d.borrador ? { borrador: true, tema: d.tema } : {}) });
  return { id, seg, texto };
}
export async function cambiarNota(store, carpeta, archivo, id, { borrar, hecho, de }) {
  if (!/^[a-z0-9]{6,12}-[a-f0-9]{8}$/.test(id || '')) return false;
  const k = `nota/${carpeta}/${archivo}/${id}`, n = await store.get(k, { type: 'json' });
  if (!n || (borrar && de !== 'estudio' && n.de !== 'cliente')) return false;   // el cliente borra solo lo que escribió su lado
  if (borrar) await store.delete(k); else await store.setJSON(k, { ...n, hecho: !!hecho });
  return true;
}
export async function aprobar(store, carpeta, archivo, si, d) {
  const k = `ok/${carpeta}/${archivo}`;
  if (si) await store.setJSON(k, { t: Date.now(), quien: d.quien, nombre: String(d.nombre || '').slice(0, 200) }); else await store.delete(k);
}

/* ---------- avisos ---------- */
export async function leerAvisos(store, para) {
  return (await todos(store, `aviso/${para}/`)).sort((a, b) => b.t - a.t).slice(0, MAX_AVISOS)
    .map((a) => ({ id: a.clave.split('/')[2] + '-' + a.t.toString(36), t: a.t, titulo: a.titulo, texto: a.texto, archivo: a.archivo, cliente: a.cliente }));
}
// `clave` junta varios avisos de lo mismo en uno (cinco notas seguidas en un tema son un solo aviso que se actualiza)
export async function avisar(store, vapid, para, mails, a, clave) {
  const k = `aviso/${para}/${clave}`, antes = await store.get(k, { type: 'json' });
  const n = antes && Date.now() - antes.t < 2 * 36e5 ? (antes.n || 1) + 1 : 1;
  const final = { t: Date.now(), n, titulo: a.titulo.slice(0, 120), texto: (n > 1 && a.varios ? a.varios(n) : a.texto).slice(0, 240), archivo: a.archivo, cliente: a.cliente };
  await store.setJSON(k, final);
  await notificar(store, vapid, mails, { titulo: final.titulo, texto: final.texto, tag: corto(para + clave) });
  const { blobs } = await store.list({ prefix: `aviso/${para}/` });
  if (blobs.length > MAX_AVISOS + 10) {
    const viejos = (await todos(store, `aviso/${para}/`)).sort((x, y) => y.t - x.t).slice(MAX_AVISOS);
    await Promise.all(viejos.map((v) => store.delete(v.clave)));
  }
}
export async function notificar(store, vapid, mails, aviso) {
  if (!vapid) return { ok: 0, error: 0 };
  const r = { ok: 0, error: 0 };
  const listas = await Promise.all([...mails].map((m) => todos(store, `push/${corto(m)}/`)));
  await Promise.all(listas.flat().map(async (s) => {
    const sub = suscripcionValida({ endpoint: s.sub.endpoint, keys: { p256dh: s.sub.p, auth: s.sub.a } });
    const q = sub ? await mandar(vapid, sub, { ...aviso, url: '/cliente/' }, WEB) : 'baja';
    if (q === 'baja') await store.delete(s.clave); else r[q]++;
  }));
  return r;
}
export async function suscribir(store, email, cruda) {
  const sub = suscripcionValida(cruda);
  if (!sub) return false;
  const p = `push/${corto(email)}/`, viejas = await todos(store, p);
  await store.setJSON(p + corto(sub.endpoint), { t: Date.now(), email, sub });
  const sobran = viejas.filter((v) => v.sub.endpoint !== sub.endpoint).sort((a, b) => b.t - a.t).slice(MAX_EQUIPOS - 1);
  await Promise.all(sobran.map((v) => store.delete(v.clave)));
  return true;
}
export const desuscribir = (store, email, endpoint) => store.delete(`push/${corto(email)}/${corto(endpoint)}`);
