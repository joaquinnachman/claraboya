/* POST /api/consulta: «Contanos tu proyecto» (web y app). La consulta va a la pestaña «Consultas» de la planilla de actividad,
   de donde la toma la app interna del estudio. Es un formulario abierto a cualquiera, así que:
   solo desde la web o la app, tope por persona y por día, campo trampa y tiempo mínimo para robots, todo validado y guardado como texto. */
import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { entorno, clientes, ORIGENES } from './portal/portal.mjs';
import { anotar, fechaHora } from './portal/actividad.mjs';
import { avisar, textoLimpio } from './portal/charla.mjs';

export const QUE = { voz: 'Grabar una voz o un instrumento sobre una pista', producir: 'Producir una canción desde cero', mezcla: 'Mezclar y masterizar algo ya grabado', banda: 'Grabar con su banda', otra: 'Otra cosa' };
export const TEMAS = { uno: '1 tema', varios: 'De 2 a 5 temas', disco: 'Un disco', nose: 'Todavía no sabe' };
export const CUANDO = { ya: 'Lo antes posible', mes: 'En el próximo mes', luego: 'Más adelante' };
const ORIGEN = { web: 'Web', app: 'App', pauta: 'Anuncio de Meta', ig: 'Instagram' };
const POR_PERSONA = 4, POR_DIA = 60;
const linea = (s, max) => textoLimpio(s).replace(/\s+/g, ' ').slice(0, max);

export function validar(d) {
  if (!d || typeof d !== 'object') return { error: 'No se entendió.' };
  const nombre = linea(d.nombre, 60), contacto = linea(d.contacto, 80);
  const de = (tabla, k) => (Object.hasOwn(tabla, String(k)) ? tabla[k] : '');
  const que = de(QUE, d.que);
  if (!nombre) return { error: 'Decinos tu nombre.' };
  if (!(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contacto) || (/^[+\d][\d\s().-]*$/.test(contacto) && contacto.replace(/\D/g, '').length >= 8))) return { error: 'Dejanos un WhatsApp o un mail para responderte.' };
  if (!que) return { error: 'Elegí qué querés hacer.' };
  return { nombre, contacto, que, instrumentos: linea(d.instrumentos, 200), temas: de(TEMAS, d.temas), referencias: linea(d.referencias, 300), cuando: de(CUANDO, d.cuando), detalle: textoLimpio(d.detalle).slice(0, 500), origen: de(ORIGEN, d.origen) || 'Web' };
}
const cors = (req) => { const o = req.headers.get('origin'); return ORIGENES.has(o) ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' } : {}; };
const json = (req, d, status = 200) => Response.json(d, { status, headers: { 'Cache-Control': 'no-store', ...cors(req) } });

// Aviso por mail: la consulta se copia al formulario «consulta» de Netlify (el que está escondido en web/contanos/), que la manda por mail.
// A qué dirección llega se elige en Netlify, no acá. Si falla o está apagado no pasa nada: la consulta ya quedó en la planilla.
export async function porMail(c, base = process.env.URL) {
  if (!base) return;
  const cuerpo = new URLSearchParams({ 'form-name': 'consulta', subject: 'Consulta nueva: ' + c.nombre, nombre: c.nombre, contacto: c.contacto, que: c.que, instrumentos: c.instrumentos, temas: c.temas, cuando: c.cuando, referencias: c.referencias, detalle: c.detalle, origen: c.origen });
  await fetch(base.replace(/^http:/, 'https:') + '/contanos/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: cuerpo.toString(), redirect: 'manual', signal: AbortSignal.timeout(4000) });
}
export function crear(store, E = entorno()) {
  return async (req, ctx) => {
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
      if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
      if (!ORIGENES.has(req.headers.get('origin') || '')) return new Response(null, { status: 403 });
      const t = await req.text(); let d = null;
      try { d = t.length <= 6000 ? JSON.parse(t) : null; } catch { d = null; }
      if (d && (d.web || !(Number(d.tardo) >= 3000))) return json(req, { ok: true });   // robot: se le dice que sí y no se guarda nada
      const c = validar(d);
      if (c.error) return json(req, { error: c.error }, 400);
      if (!E.listo) return json(req, { error: 'No se pudo mandar. Escribinos por WhatsApp.' }, 503);
      const dia = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), pre = `consulta/${dia}/`;
      const ip = crypto.createHmac('sha256', E.secreto).update(dia + (ctx && ctx.ip || 'sin')).digest('base64url').slice(0, 16);   // cambia cada día: no sirve para seguir a nadie
      const { blobs } = await store.list({ prefix: pre });
      if (blobs.length >= POR_DIA || blobs.filter((b) => b.key.startsWith(pre + ip)).length >= POR_PERSONA) return json(req, { error: 'Ya recibimos varias consultas tuyas hoy. Escribinos por WhatsApp.' }, 429);
      await store.setJSON(`${pre}${ip}.${crypto.randomBytes(4).toString('hex')}`, {});
      const lista = await clientes(E), id = crypto.randomUUID();
      if (!lista.ajustes.actividad) return json(req, { error: 'No se pudo mandar. Escribinos por WhatsApp.' }, 503);
      await anotar(store, E, lista.ajustes.actividad, 'Consultas', [id, fechaHora(), c.nombre, c.contacto, c.que, c.instrumentos, c.temas, c.referencias, c.cuando, c.detalle, c.origen, '']);
      await Promise.allSettled([porMail(c), avisar(store, E.vapid, 'estudio', E.admins, { titulo: 'Consulta nueva: ' + c.nombre, texto: c.que + (c.instrumentos ? ' · ' + c.instrumentos : '') }, 'consulta-' + id)]);   // si falla un aviso, la consulta ya quedó anotada
      return json(req, { ok: true });
    } catch { return json(req, { error: 'No se pudo mandar. Escribinos por WhatsApp.' }, 500); }
  };
}
// borra los topes de días anteriores (lo llama portal-oficina.mjs)
export async function limpiarTopes(store) {
  const hoy = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), { blobs } = await store.list({ prefix: 'consulta/' });
  await Promise.all(blobs.filter((b) => !b.key.startsWith(`consulta/${hoy}/`)).slice(0, 200).map((b) => store.delete(b.key)));
}
export default (req, ctx) => crear(getStore({ name: 'portal', consistency: 'strong' }))(req, ctx);
export const config = { path: '/api/consulta', rateLimit: { windowLimit: 8, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
