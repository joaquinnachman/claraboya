/* Portal de clientes de Claraboya: /api/portal/…
   - estado    GET   ¿está configurado? (si no, la app no muestra el cartel «¿Sos cliente?»)
   - google    POST  vuelve del botón de Google (web); google-app hace lo mismo pero termina en la APK
   - canje     POST  cambia el código de un solo uso por la sesión
   - yo        GET   quién entró (y, si es admin, la lista de clientes para «ver como»)
   - datos     GET   temas, cuenta y archivos del cliente (admin: ?como=Nombre)
   - charla    GET   notas y mezclas aprobadas de ese cliente
   - nota, nota-cambio, aprobar   POST  escribir, borrar o marcar una nota; aprobar una versión
   - hizo      POST  qué usa el cliente (entrar, escuchar, bajar…): se anota en la planilla de actividad
   - salida, comentario   POST  «Listo para salir»: la lista de cada tema con el master aprobado
   - link, link-cortar    POST  links para mostrar un tema;  mostrar  GET  lo que ve quien abre uno (sin sesión)
   - avisos    GET   los últimos avisos (los lee la app de Android); suscribir, desuscribir, probar  POST  notificaciones

   Datos: pestaña «Portal» de la planilla de la Oficina (Cliente | Mail de Google | Carpeta de Drive | Acceso),
   pestaña «Trabajos» (Trabajo | Cliente | Etapa …) y la carpeta de Drive de cada cliente.
   De la planilla PRODU que está suelta en la carpeta del cliente salen el avance de cada tema (pestaña DASHBOARD)
   y su estado de cuenta (pestaña «$»).
   Mientras el ajuste «Portal abierto a clientes» esté en No, solo entran los admins.
   Al cliente le llega solo lo suyo: nombre del trabajo, etapa, avance, archivos y su cuenta. Nunca notas ni próximos pasos internos.

   Variables de entorno (Netlify → Site configuration → Environment variables), ninguna va al repo:
   PORTAL_GOOGLE_CLIENT_ID, PORTAL_SA (JSON de la cuenta de servicio, en base64), PORTAL_SECRET (32+ caracteres al azar),
   PORTAL_SHEET_ID (planilla de la Oficina), PORTAL_ADMINS (mails separados por coma). */
import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { verificarGoogle, leerHoja, archivosDe } from './google.mjs';
import { armarProgreso } from './progreso.mjs';
import { armarCuenta, leerAjustes } from './cuenta.mjs';
import { horarios } from './horarios.mjs';
import { rondasDe, mandarRonda } from './rondas.mjs';
import { anotar, anotarVarias, pendiente, marcar, hechas, fechaHora } from './actividad.mjs';
import { crearLink, linksDe, cortarLink, abrirLink } from './links.mjs';
import { salidasDe, cambiarSalida, comentar, temaLimpio } from './salida.mjs';
import { darPermiso, leerPermiso, seEscucha } from './permiso.mjs';
import { clavesVapid } from './push.mjs';
import { leerCharla, sumarNota, cambiarNota, aprobar, leerAvisos, avisar, notificar, suscribir, desuscribir, reloj, titulo } from './charla.mjs';

const WEB = 'https://claraboyaestudio.netlify.app';
export const ORIGENES = new Set([WEB, 'https://localhost']);
const DIAS_SESION = 30;

export function entorno() {
  const e = process.env;
  let sa = null;
  try { sa = e.PORTAL_SA ? JSON.parse(Buffer.from(e.PORTAL_SA, 'base64').toString('utf8')) : null; } catch { sa = null; }
  const listo = !!(e.PORTAL_GOOGLE_CLIENT_ID && sa && sa.client_email && sa.private_key && (e.PORTAL_SECRET || '').length >= 32 && e.PORTAL_SHEET_ID);
  const admins = new Set((e.PORTAL_ADMINS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  return { listo, sa, admins, clientId: e.PORTAL_GOOGLE_CLIENT_ID, secreto: e.PORTAL_SECRET, hoja: e.PORTAL_SHEET_ID, vapid: clavesVapid(e.PORTAL_VAPID) };
}

/* ---------- sesión: un texto firmado (no se puede inventar ni cambiar sin la clave del servidor) ---------- */
const b64 = (s) => Buffer.from(s).toString('base64url');
function firmar(E, datos) {
  const cuerpo = b64(JSON.stringify(datos));
  return cuerpo + '.' + crypto.createHmac('sha256', E.secreto).update(cuerpo).digest('base64url');
}
export function leerSesion(E, req) {
  const m = /^Bearer ([\w-]{10,2000})\.([\w-]{43})$/.exec(req.headers.get('authorization') || '');
  if (!m) return null;
  const esperado = crypto.createHmac('sha256', E.secreto).update(m[1]).digest();
  const dado = Buffer.from(m[2], 'base64url');
  if (dado.length !== esperado.length || !crypto.timingSafeEqual(dado, esperado)) return null;
  try {
    const d = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    return d && typeof d.e === 'string' && d.x > Date.now() ? d : null;
  } catch { return null; }
}

/* ---------- datos de la Oficina (se leen como mucho una vez por minuto) ---------- */
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const idCarpeta = (s) => { const m = /(?:folders\/|id=)?([\w-]{20,})/.exec(String(s || '')); return m ? m[1] : ''; };
let cache = { hasta: 0, datos: null };
export function armarClientes(filasPortal, filasTrabajos) {
  const clientes = [];
  for (const f of filasPortal.slice(1)) {
    const nombre = String(f[0] || '').trim();
    if (!nombre) continue;
    clientes.push({
      nombre,
      mails: String(f[1] || '').split(/[,;\s]+/).map((m) => m.trim().toLowerCase()).filter((m) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)),
      carpeta: idCarpeta(f[2]),
      acceso: /^(s[ií]|si|x|ok|true)$/i.test(String(f[3] || '').trim())
    });
  }
  const temas = {};
  for (const f of filasTrabajos.slice(1)) {
    const c = norm(f[1]);
    if (!c || !String(f[0] || '').trim()) continue;
    (temas[c] = temas[c] || []).push({ trabajo: String(f[0]).trim().slice(0, 200), etapa: String(f[2] || '').trim().slice(0, 40) });
  }
  for (const c of clientes) c.temas = temas[norm(c.nombre)] || [];
  return clientes;
}
export async function clientes(E) {
  if (cache.datos && cache.hasta > Date.now()) return cache.datos;
  const [p, t, a] = await Promise.all([leerHoja(E.sa, E.hoja, 'Portal!A1:D300'), leerHoja(E.sa, E.hoja, 'Trabajos!A1:C500'), leerHoja(E.sa, E.hoja, 'Portal!G1:H30')]);
  const datos = armarClientes(p, t);
  datos.ajustes = leerAjustes(a);
  cache = { hasta: Date.now() + 60000, datos };
  return cache.datos;
}
const deMail = (lista, email) => lista.find((c) => c.acceso && c.mails.includes(email));

/* La próxima sesión: la escribe la app del estudio en la pestaña «Sesiones» de la planilla de actividad
   (Cliente | Fecha | Desde | Hasta | Actualizado). Acá sale solo día y hora. El cliente se busca por la primera palabra del nombre,
   como en el calendario: si dos comparten esa palabra, no se le muestra a ninguno. */
const primera = (s) => norm(s).split(/[\s\-–·]+/)[0];
const HORA = /^([01]?\d|2[0-3]):[0-5]\d$/;
export async function proximaSesion(E, lista, c, ahora = Date.now()) {
  const hoja = lista.ajustes.actividad, k = primera(c.nombre);
  if (!hoja || !k || lista.filter((x) => primera(x.nombre) === k).length !== 1) return null;
  try {
    const l = (await leerHoja(E.sa, hoja, 'Sesiones!A2:E80'))
      .filter((f) => primera(f[0]) === k && /^20\d\d-\d\d-\d\d$/.test(f[1] || '') && HORA.test(f[2] || '') && HORA.test(f[3] || ''))
      .filter((f) => Date.parse(`${f[1]}T${f[3].padStart(5, '0')}:00-03:00`) > ahora && ahora - Date.parse(f[4]) < 8 * 864e5)   // si hace mucho que no se actualiza, puede haber cambiado
      .sort((a, b) => (a[1] + a[2].padStart(5, '0')).localeCompare(b[1] + b[2].padStart(5, '0')));
    return l.length ? { fecha: l[0][1], desde: l[0][2], hasta: l[0][3] } : null;
  } catch { return null; }
}

// La planilla del cliente es una de las sueltas en la carpeta: primero las que se llaman PRODU o PROJECT.
export async function leerPlanilla(E, sueltos, ajustes, hoy) {
  const es = (f) => /produ|project|proyecto/i.test(f.name) ? 0 : 1;
  const hojas = sueltos.filter((f) => f.mimeType === 'application/vnd.google-apps.spreadsheet').sort((a, b) => es(a) - es(b)).slice(0, 3);
  for (const h of hojas) {
    try {
      const [tablero, plata] = await Promise.all([leerHoja(E.sa, h.id, 'DASHBOARD!A1:AZ80'), leerHoja(E.sa, h.id, "'$'!A1:K400", true).catch(() => [])]);
      const progreso = armarProgreso(tablero), cuenta = armarCuenta(plata, ajustes, hoy);
      if (progreso.length || cuenta) return { progreso: progreso.length ? progreso : null, cuenta };
    } catch { /* esa planilla no tiene DASHBOARD: se prueba la siguiente */ }
  }
  return { progreso: null, cuenta: null };
}

/* ---------- respuestas ---------- */
function cors(req) {
  const o = req.headers.get('origin');
  return o && ORIGENES.has(o) ? { 'Access-Control-Allow-Origin': o, 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST' } : {};
}
const json = (req, datos, status = 200) => Response.json(datos, { status, headers: { 'Cache-Control': 'no-store', ...cors(req) } });
const pagina = (titulo, html, status = 200) => new Response(
  `<!DOCTYPE html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titulo}</title>` +
  `<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1F2426;color:#F2F2F2;font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px}a{display:inline-block;margin-top:16px;padding:14px 22px;border-radius:10px;background:#F2F2F2;color:#551112;font-weight:700;text-decoration:none}</style></head><body><div>${html}</div></body></html>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" } });

export function crear(store, E = entorno()) {
  return async (req) => {
    const ruta = new URL(req.url).pathname.replace(/^\/api\/portal\/?/, '');
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
      if (ruta === 'estado') {
        // listo = abierto para los clientes: es lo que miran los carteles «Soy cliente»
        const abierto = E.listo && await clientes(E).then((l) => l.ajustes.abierto, () => false);
        return json(req, { listo: abierto, configurado: E.listo, clientId: E.listo ? E.clientId : null, vapid: E.vapid ? E.vapid.pub : null });
      }
      if (!E.listo) return json(req, { error: 'El portal todavía no está listo.' }, 503);

      // vuelta del botón de Google (lo manda Google con un POST de formulario)
      if ((ruta === 'google' || ruta === 'google-app') && req.method === 'POST') {
        const form = await req.formData();
        const cookieCsrf = /(?:^|;\s*)g_csrf_token=([^;]+)/.exec(req.headers.get('cookie') || '');
        if (cookieCsrf && cookieCsrf[1] !== form.get('g_csrf_token')) return pagina('No se pudo entrar', '<p>No se pudo entrar. Probá de nuevo.</p>', 400);
        const quien = await verificarGoogle(String(form.get('credential') || ''), E.clientId);
        if (!quien) return pagina('No se pudo entrar', '<p>No se pudo entrar con Google. Probá de nuevo.</p>', 400);
        const lista = await clientes(E);
        const admin = E.admins.has(quien.email);
        if (!admin && !lista.ajustes.abierto) return pagina('Muy pronto', '<p><b>El portal de clientes todavía no está abierto.</b></p><p>Te avisamos cuando puedas entrar.</p>', 403);
        if (!admin && !deMail(lista, quien.email)) {
          return pagina('Todavía no tenés acceso', `<p><b>Todavía no tenés acceso al portal</b> con ${quien.email.replace(/[<>&"]/g, '')}.</p><p>Si sos cliente de Claraboya, escribinos y te lo habilitamos.</p><a href="https://wa.me/5491168499750?text=${encodeURIComponent('Hola! Quiero entrar al portal de clientes de Claraboya con mi mail ' + quien.email)}">Escribinos por WhatsApp</a>`, 403);
        }
        const sesion = firmar(E, { e: quien.email, n: quien.nombre, x: Date.now() + DIAS_SESION * 864e5 });
        const codigo = crypto.randomBytes(24).toString('base64url');
        await store.setJSON('codigo/' + codigo, { s: sesion, x: Date.now() + 5 * 60000 });
        if (ruta === 'google-app') {
          const intent = `intent://cliente?c=${codigo}#Intent;scheme=claraboya;package=com.claraboya.app;end`;
          return pagina('Listo', `<p><b>¡Listo, ${(quien.nombre || 'entraste').replace(/[<>&"]/g, '')}!</b></p><p>Volvé a la app para ver tus temas.</p><a href="${intent}">Volver a la app</a>`);
        }
        return new Response(null, { status: 303, headers: { Location: '/cliente/#c=' + codigo, 'Cache-Control': 'no-store' } });
      }

      if (ruta === 'canje' && req.method === 'POST') {
        const origen = req.headers.get('origin');
        if (!origen || !ORIGENES.has(origen)) return new Response(null, { status: 403 });
        let c = '';
        try { c = String((await req.json()).c || ''); } catch { c = ''; }
        if (!/^[\w-]{32}$/.test(c)) return json(req, { error: 'Código inválido.' }, 400);
        const d = await store.get('codigo/' + c, { type: 'json' });
        await store.delete('codigo/' + c);   // sirve una sola vez
        if (!d || d.x < Date.now()) return json(req, { error: 'El código venció. Entrá de nuevo.' }, 400);
        return json(req, { sesion: d.s });
      }

      // turnos, días y cierres del estudio (públicos: los usa «Lugares libres» de la app)
      if (ruta === 'turnos' && req.method === 'GET') return json(req, await horarios(E));

      // lo que ve quien abre un link compartido: no tiene sesión
      if (ruta === 'mostrar' && req.method === 'GET') {
        const lista = await clientes(E), d = await abrirLink(store, new URL(req.url).searchParams.get('l'), lista);
        if (!d) return json(req, { error: 'Este link ya no está disponible.' }, 404);
        if (!d.admin) {
          const k = 'uso/' + new URL(req.url).searchParams.get('l'), antes = await store.get(k, { type: 'json' });
          if (!antes || Date.now() - antes.t > 30 * 60000) { await store.setJSON(k, { t: Date.now() }); await anotar(store, E, lista.ajustes.actividad, 'Uso', [fechaHora(), d.cliente, 'Alguien con el link', 'Abrieron su link', d.titulo]); }
        }
        return json(req, { titulo: d.titulo, artista: d.artista, vence: d.x });
      }

      const escribe = req.method === 'POST';
      if (!escribe && req.method !== 'GET') return new Response(null, { status: 405, headers: cors(req) });
      if (escribe && !ORIGENES.has(req.headers.get('origin') || '')) return new Response(null, { status: 403 });
      const s = leerSesion(E, req);
      if (!s) return json(req, { error: 'Tu sesión terminó. Entrá de nuevo.' }, 401);
      const lista = await clientes(E);
      const admin = E.admins.has(s.e);
      const propio = deMail(lista, s.e);
      if (!admin && !lista.ajustes.abierto) return json(req, { error: 'El portal todavía no está abierto. Te avisamos cuando puedas entrar.' }, 403);
      if (!admin && !propio) return json(req, { error: 'Tu acceso al portal está pausado. Escribinos.' }, 403);

      if (escribe) return await escribir(req, ruta, { store, E, s, lista, admin, propio });

      if (ruta === 'avisos') return json(req, { avisos: await leerAvisos(store, admin ? 'estudio' : propio.carpeta || 'nadie') });
      if (ruta === 'charla') {
        const como = new URL(req.url).searchParams.get('como');
        const c = admin && como ? lista.find((x) => x.nombre === como) : propio;
        return json(req, c && c.carpeta ? await charlaDe(store, E, lista, c, admin) : { notas: {}, aprobadas: {}, salidas: {}, links: [] });
      }
      if (ruta === 'yo') {
        return json(req, {
          email: s.e, nombre: s.n, admin, abierto: admin ? lista.ajustes.abierto : undefined, cliente: propio ? propio.nombre : null,
          clientes: admin ? lista.map((c) => ({ nombre: c.nombre, acceso: c.acceso, mails: c.mails.length, carpeta: !!c.carpeta, temas: c.temas.length })) : undefined
        });
      }
      if (ruta === 'datos') {
        const como = new URL(req.url).searchParams.get('como');
        let c = propio;
        if (admin && como) c = lista.find((x) => x.nombre === como);
        if (!c) return json(req, { error: 'Ese cliente no está en la pestaña Portal.' }, 404);
        let archivos = [], carpetas = [], planilla = { progreso: null, cuenta: null };
        if (c.carpeta) {
          const d = await archivosDe(E.sa, c.carpeta);
          carpetas = d.carpetas;
          archivos = d.archivos.map((f) => ({
            nombre: f.name, carpeta: f.carpeta, en: f.ruta[f.ruta.length - 1] || '', tipo: f.mimeType, fecha: f.modifiedTime, tam: f.size ? Number(f.size) : null, link: f.webViewLink,
            id: f.id, oir: seEscucha(f) ? darPermiso(E.secreto, f.id) : undefined
          }));
          planilla = await leerPlanilla(E, d.archivos.filter((f) => !f.ruta.length), lista.ajustes);
        }
        return json(req, { cliente: c.nombre, temas: c.temas, ...planilla, proxima: await proximaSesion(E, lista, c), carpetas, archivos, sinCarpeta: !c.carpeta, comoAdmin: admin && !!como });
      }
      return json(req, { error: 'No existe.' }, 404);
    } catch {
      return json(req, { error: 'No se pudo. Probá en un rato.' }, 500);   // sin detalles internos
    }
  };
}

/* ---------- qué usan los clientes (lo del admin no se cuenta) ---------- */
const USOS = { entro: 'Entró', escucho: 'Escuchó', bajo: 'Bajó', cuenta: 'Copió el alias', pago: 'Avisó que pagó', sesion: 'Pidió una sesión', avisos: 'Activó las notificaciones' };
async function hizo(req, d, { store, E, s, lista, admin, propio }) {
  if (admin || !propio || !Object.hasOwn(USOS, d.que)) return new Response(null, { status: 204, headers: cors(req) });
  const quien = (s.n || s.e).slice(0, 60), hoja = lista.ajustes.actividad;
  let detalle = '', archivo = '', nombre = '';
  if (d.que === 'escucho' || d.que === 'bajo') {
    archivo = leerPermiso(E.secreto, d.oir) || ''; if (!archivo) return new Response(null, { status: 204, headers: cors(req) });
    nombre = String(d.nombre || '').slice(0, 200); detalle = nombre;
  } else if (d.que === 'sesion') detalle = /^[\wáéíóúñ/ :]{0,60}$/i.test(d.detalle || '') ? d.detalle || '' : '';
  // lo mismo repetido en media hora se anota una sola vez
  const k = 'uso/' + crypto.createHash('sha256').update([s.e, d.que, archivo || detalle].join('|')).digest('base64url').slice(0, 24), antes = await store.get(k, { type: 'json' });
  if (antes && Date.now() - antes.t < 30 * 60000) return new Response(null, { status: 204, headers: cors(req) });
  await store.setJSON(k, { t: Date.now() });
  await anotar(store, E, hoja, 'Uso', [fechaHora(), propio.nombre, quien, USOS[d.que], detalle]);
  if (d.que === 'pago' || d.que === 'sesion') {   // esto pide algo del estudio: va también a Pendientes, y avisa
    await anotar(store, E, hoja, 'Pendientes', pendiente(crypto.randomUUID(), propio, quien, USOS[d.que], '', '', detalle, '', ''));
    await avisar(store, E.vapid, 'estudio', E.admins, { titulo: propio.nombre + (d.que === 'pago' ? ' avisa que pagó' : ' quiere una sesión'), texto: detalle || 'Te escribe por WhatsApp.', cliente: propio.nombre }, d.que + '-' + propio.carpeta);
  }
  return new Response(null, { status: 204, headers: cors(req) });
}

// Todo lo escrito sobre los temas de un cliente
async function charlaDe(store, E, lista, c, admin) {
  const [charla, salidas, links, rondas] = await Promise.all([leerCharla(store, c.carpeta, hechas(E, lista.ajustes.actividad, c.carpeta), admin), salidasDe(store, c.carpeta), linksDe(store, c.carpeta), rondasDe(store, c.carpeta)]);
  return { ...charla, salidas, links, rondas, incluidas: lista.ajustes.rondas };
}

/* ---------- escribir (siempre sobre la carpeta de quien entró; el admin, sobre la del cliente que está mirando) ---------- */
async function escribir(req, ruta, { store, E, s, lista, admin, propio }) {
  let d;
  try { const t = await req.text(); d = t.length <= 6000 ? JSON.parse(t) : null; } catch { d = null; }
  if (!d || typeof d !== 'object') return json(req, { error: 'No se entendió.' }, 400);

  if (ruta === 'hizo') return await hizo(req, d, { store, E, s, lista, admin, propio });
  if (ruta === 'suscribir') return await suscribir(store, s.e, d.sub) ? json(req, { ok: true }) : json(req, { error: 'Este navegador no se puede suscribir.' }, 400);
  if (ruta === 'desuscribir') { await desuscribir(store, s.e, String(d.endpoint || '')); return json(req, { ok: true }); }
  if (ruta === 'probar') return json(req, await notificar(store, E.vapid, [s.e], { titulo: 'Así te van a llegar los avisos', texto: 'Notificaciones de Claraboya activadas.', tag: 'prueba' }));

  const c = admin && d.como ? lista.find((x) => x.nombre === d.como) : propio;
  if (!c || !c.carpeta) return json(req, { error: 'Falta la carpeta de ese cliente.' }, 404);
  if (ruta === 'link-cortar') {   // un link se corta aunque el archivo ya no esté
    if (!await cortarLink(store, c.carpeta, d.token)) return json(req, { error: 'Ese link ya no estaba.' }, 404);
    return json(req, await charlaDe(store, E, lista, c, admin));
  }
  const archivo = leerPermiso(E.secreto, d.oir);   // prueba que ese archivo es de los que se le mostraron
  if (!archivo) return json(req, { error: 'Actualizá la página y probá de nuevo.' }, 400);
  const de = admin ? 'estudio' : 'cliente', quien = admin ? 'Claraboya' : (s.n || c.nombre).slice(0, 60), nombre = String(d.nombre || '').slice(0, 200), tema = titulo(nombre) || 'un tema';
  // al estudio se le avisa siempre; al cliente, solo con el portal abierto y su acceso en Sí
  const alEstudio = (a, clave) => avisar(store, E.vapid, 'estudio', E.admins, { ...a, archivo, cliente: c.nombre }, clave);
  const alCliente = (a, clave) => (lista.ajustes.abierto && c.acceso ? avisar(store, E.vapid, c.carpeta, c.mails, { ...a, archivo }, clave) : null);

  const hoja = lista.ajustes.actividad;
  if (ruta === 'nota') {
    // la del cliente queda en borrador hasta que manda la ronda
    const n = await sumarNota(store, c.carpeta, archivo, { texto: d.texto, seg: d.seg, de, quien, nombre, borrador: !admin, tema: temaLimpio(d.tema) || tema });
    if (n.error) return json(req, { error: n.error }, 400);
    const texto = (n.seg === null ? '' : reloj(n.seg) + ' · ') + n.texto;
    if (admin) await alCliente({ titulo: 'Claraboya te dejó una nota en ' + tema, texto, varios: (k) => k + ' notas nuevas' }, 'nota-' + archivo);
  } else if (ruta === 'ronda') {
    if (admin) return json(req, { error: 'La ronda la manda el cliente.' }, 403);
    const que = temaLimpio(d.tema) || tema, r = await mandarRonda(store, c.carpeta, que);
    if (r.error) return json(req, { error: r.error }, 400);
    const cual = r.n + (lista.ajustes.rondas && r.n <= lista.ajustes.rondas ? ' de ' + lista.ajustes.rondas : '');
    await anotarVarias(store, E, hoja, 'Pendientes', r.notas.map((n) => pendiente(n.id, c, quien, 'Nota', que, n.seg === null ? '' : reloj(n.seg), n.texto, n.archivo, n.nombre, cual)));
    await alEstudio({ titulo: `${c.nombre} mandó la ronda ${cual} de ${que}`, texto: r.notas.length === 1 ? r.notas[0].texto : r.notas.length + ' notas' }, 'ronda-' + archivo);
  } else if (ruta === 'nota-cambio') {
    if (!d.borrar && !admin) return json(req, { error: 'Eso lo marca el estudio.' }, 403);
    if (!await cambiarNota(store, c.carpeta, archivo, d.id, { borrar: !!d.borrar, hecho: !!d.hecho, de })) return json(req, { error: 'Esa nota ya no está.' }, 404);
    await marcar(E, hoja, d.id, d.borrar ? 'Borrada' : d.hecho ? 'Sí' : '');
  } else if (ruta === 'aprobar') {
    await aprobar(store, c.carpeta, archivo, !!d.si, { quien, nombre });
    if (!admin) await alEstudio(d.si ? { titulo: c.nombre + ' aprobó ' + tema, texto: 'Versión aprobada: ' + nombre } : { titulo: c.nombre + ' sacó la aprobación de ' + tema, texto: nombre }, 'ok-' + archivo);
    if (!admin) await anotar(store, E, hoja, 'Pendientes', pendiente(crypto.randomUUID(), c, quien, d.si ? 'Aprobó' : 'Sacó la aprobación', tema, '', nombre, archivo, nombre));
  } else if (ruta === 'link') {
    const que = temaLimpio(d.tema) || tema, l = await crearLink(store, { carpeta: c.carpeta, archivo, titulo: que, artista: c.nombre, quien, admin, dias: Number(d.dias) });
    if (l.error) return json(req, { error: l.error }, 400);
    if (!admin) await anotar(store, E, hoja, 'Uso', [fechaHora(), c.nombre, quien, 'Compartió un tema', que]);
    return json(req, { ...await charlaDe(store, E, lista, c, admin), token: l.token });
  } else if (ruta === 'salida' || ruta === 'comentario') {
    const que = temaLimpio(d.tema);
    if (!que || !await store.get(`ok/${c.carpeta}/${archivo}`, { type: 'json' })) return json(req, { error: 'Primero aprobá el master de ese tema.' }, 400);
    if (ruta === 'salida') {
      const r = await cambiarSalida(store, c.carpeta, que, d);
      if (r.error) return json(req, { error: r.error }, 400);
      if (r.recien && !admin) {
        const texto = 'Sale el ' + r.fecha.split('-').reverse().map(Number).join('/');
        await alEstudio({ titulo: c.nombre + ' ya tiene todo para publicar ' + que, texto }, 'salida-' + archivo);
        await anotar(store, E, hoja, 'Pendientes', pendiente(crypto.randomUUID(), c, quien, 'Tiene todo para publicar', que, '', texto, '', nombre));
      }
    } else {
      if (admin) return json(req, { error: 'El comentario lo escribe el cliente.' }, 403);
      const r = await comentar(store, c.carpeta, que, d);
      if (r.error) return json(req, { error: r.error }, 400);
      const texto = [r.texto, r.texto && (d.publicar ? 'Podemos publicarlo: sí.' : 'Podemos publicarlo: no.'), 'De la maqueta al master: ' + (d.maqueta ? 'sí, podemos mostrarlo.' : 'no.')].filter(Boolean).join('\n');
      await alEstudio({ titulo: c.nombre + ' dejó un comentario sobre ' + que, texto }, 'comentario-' + archivo);
      await anotar(store, E, hoja, 'Pendientes', pendiente(crypto.randomUUID(), c, quien, 'Dejó un comentario sobre', que, '', texto, '', nombre));
    }
  } else return json(req, { error: 'No existe.' }, 404);
  return json(req, await charlaDe(store, E, lista, c, admin));
}

export default (req) => crear(getStore({ name: 'portal', consistency: 'strong' }))(req);

export const config = {
  path: '/api/portal/*',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
