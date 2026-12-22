/* Permiso para escuchar UN archivo, por unas horas: el id de Drive y el vencimiento, firmados.
   Lo da /api/portal/datos (que ya verificó de quién es la carpeta) y lo lee /api/portal-audio.
   Va en la dirección porque <audio> no puede mandar la sesión. No sirve como sesión ni para otro archivo. */
import crypto from 'node:crypto';
const HORAS = 12;
const firma = (secreto, cuerpo) => crypto.createHmac('sha256', secreto).update('escuchar:' + cuerpo).digest('base64url');

export const seEscucha = (f) => /^(audio|video)\//i.test(f.mimeType || '') || /\.(wav|mp3|m4a|flac|aiff?|ogg|opus|mp4|mov)$/i.test(f.name || '');

export function darPermiso(secreto, id, ahora = Date.now()) {
  // el vencimiento se redondea a la hora: la dirección no cambia en cada visita y el teléfono reusa lo que ya bajó
  const cuerpo = Buffer.from(JSON.stringify({ a: id, x: Math.ceil(ahora / 36e5) * 36e5 + HORAS * 36e5 })).toString('base64url');
  return cuerpo + '.' + firma(secreto, cuerpo);
}
export function leerPermiso(secreto, texto, ahora = Date.now()) {
  const m = /^([\w-]{10,400})\.([\w-]{43})$/.exec(texto || '');
  if (!m) return null;
  const dado = Buffer.from(m[2]), bien = Buffer.from(firma(secreto, m[1]));
  if (dado.length !== bien.length || !crypto.timingSafeEqual(dado, bien)) return null;
  try {
    const d = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    return typeof d.a === 'string' && /^[\w-]{5,100}$/.test(d.a) && d.x > ahora ? d.a : null;
  } catch { return null; }
}
