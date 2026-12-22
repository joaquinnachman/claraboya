/* Links para mostrarle UN tema a alguien que no entra al portal: solo escuchar, con vencimiento, y quien lo creó lo corta cuando quiere.
     link/TOKEN              { carpeta, archivo, titulo, artista, quien, admin, t, x }
     links/CARPETA/TOKEN     { }   para listar los de cada cliente
   El sonido se pide con el token (no con el permiso de 12 h): cada pedazo vuelve a mirar el link, así cortarlo tiene efecto en el momento. */
import crypto from 'node:crypto';

export const DIAS = [7, 30];
const MAX = 20;
const TOKEN = /^[\w-]{22}$/;

export async function crearLink(store, d) {
  const dias = DIAS.includes(d.dias) ? d.dias : DIAS[0];
  if ((await linksDe(store, d.carpeta)).length >= MAX) return { error: 'Ya tenés ' + MAX + ' links activos. Cortá alguno que no uses.' };
  const token = crypto.randomBytes(16).toString('base64url'), t = Date.now();
  await store.setJSON('link/' + token, { carpeta: d.carpeta, archivo: d.archivo, titulo: d.titulo, artista: d.artista, quien: d.quien, admin: !!d.admin, t, x: t + dias * 864e5 });
  await store.setJSON(`links/${d.carpeta}/${token}`, {});
  return { token };
}
// Los activos de un cliente, del más nuevo al más viejo (los vencidos se borran al pasar)
export async function linksDe(store, carpeta) {
  const { blobs } = await store.list({ prefix: `links/${carpeta}/` });
  const l = await Promise.all(blobs.map(async (b) => {
    const token = b.key.split('/')[2], d = await store.get('link/' + token, { type: 'json' });
    if (d && d.x > Date.now()) return { token, archivo: d.archivo, titulo: d.titulo, t: d.t, x: d.x };
    await Promise.all([store.delete(b.key), store.delete('link/' + token)]);
    return null;
  }));
  return l.filter(Boolean).sort((a, b) => b.t - a.t);
}
export async function cortarLink(store, carpeta, token) {
  if (!TOKEN.test(token || '')) return false;
  const d = await store.get('link/' + token, { type: 'json' });
  if (!d || d.carpeta !== carpeta) return false;
  await Promise.all([store.delete('link/' + token), store.delete(`links/${carpeta}/${token}`)]);
  return true;
}
// `lista`: los clientes de la planilla. Si el portal se cierra o al cliente se le pausa el acceso, sus links dejan de andar.
export async function abrirLink(store, token, lista) {
  if (!TOKEN.test(token || '')) return null;
  const d = await store.get('link/' + token, { type: 'json' });
  if (!d || d.x <= Date.now()) return null;
  const c = lista.find((x) => x.carpeta === d.carpeta);
  return c && (d.admin || (lista.ajustes.abierto && c.acceso)) ? { ...d, cliente: c.nombre } : null;
}
