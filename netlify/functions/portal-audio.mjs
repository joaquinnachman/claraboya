/* /api/portal-audio?p=PERMISO: el sonido de un archivo del cliente, de a pedazos, para escucharlo adentro del portal.
   Con ?l=LINK es el de un tema que un cliente le compartió a alguien: cada pedazo vuelve a mirar que el link siga vivo.
   Los archivos siguen en el Drive: acá solo pasan, no se guarda nada.
   Cada respuesta trae hasta 3 MB (el tope de una función de Netlify es 6); el navegador va pidiendo lo que sigue. */
import { getStore } from '@netlify/blobs';
import { entorno, clientes } from './portal/portal.mjs';
import { abrirLink } from './portal/links.mjs';
import { pedazoDe } from './portal/google.mjs';
import { leerPermiso } from './portal/permiso.mjs';

const PEDAZO = 3 * 1024 * 1024;
// la app de Android pide desde https://localhost (para bajar archivos lee los pedazos con fetch)
const cors = (req) => (req.headers.get('origin') === 'https://localhost' ? { 'Access-Control-Allow-Origin': 'https://localhost', 'Access-Control-Allow-Headers': 'Range', 'Access-Control-Expose-Headers': 'Content-Range', 'Access-Control-Max-Age': '86400' } : {});
const nada = (status, extra) => new Response(null, { status, headers: { 'Cache-Control': 'no-store', ...extra } });

export function crear(E = entorno(), store = null) {
  return async (req) => {
    if (req.method === 'OPTIONS') return nada(204, cors(req));
    if (req.method !== 'GET') return nada(405);
    if (!E.listo) return nada(503);
    const q = new URL(req.url).searchParams, link = q.get('l');
    let id = null;
    if (link) {
      if (req.headers.get('sec-fetch-dest') === 'document') return nada(403);   // es para escuchar en la página, no para abrirlo suelto
      try { const d = await abrirLink(store, link, await clientes(E)); id = d && d.archivo; } catch { return nada(502); }
    } else id = leerPermiso(E.secreto, q.get('p'));
    if (!id) return nada(403);
    // «bytes=100-200», «bytes=100-» o nada (los primeros bytes)
    const pedido = req.headers.get('range');
    const m = /^bytes=(\d{1,12})-(\d{0,12})$/.exec(pedido || 'bytes=0-');
    if (!m) return nada(416);
    const desde = Number(m[1]), hasta = Math.min(m[2] ? Number(m[2]) : Infinity, desde + PEDAZO - 1);
    if (hasta < desde) return nada(416);
    try {
      const r = await pedazoDe(E.sa, id, desde, hasta);
      if (r.status === 416) return nada(416, r.rango ? { 'Content-Range': r.rango } : {});
      if (!r.datos || !/^(audio|video|application\/octet-stream)/i.test(r.tipo)) return nada(404);
      return new Response(r.datos, {
        status: 206,
        headers: {
          'Content-Type': r.tipo, 'Content-Range': r.rango, 'Content-Length': String(r.datos.byteLength), 'Accept-Ranges': 'bytes',
          'Cache-Control': link ? 'private, max-age=600' : 'private, max-age=43200', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin', Vary: 'Origin', ...cors(req)
        }
      });
    } catch { return nada(502); }
  };
}

export default (req) => crear(entorno(), getStore({ name: 'portal', consistency: 'strong' }))(req);

export const config = {
  path: '/api/portal-audio',
  rateLimit: { windowLimit: 240, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
