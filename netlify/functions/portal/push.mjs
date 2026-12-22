/* Notificaciones al teléfono o la compu (Web Push), sin dependencias: RFC 8291 (cifrado) y RFC 8292 (firma del estudio).
   PORTAL_VAPID en Netlify: «clave pública.clave privada», las dos en base64url. */
import crypto from 'node:crypto';

const u = (b) => Buffer.from(b).toString('base64url'), de = (s) => Buffer.from(s, 'base64url');
// solo los servicios de notificaciones de los navegadores: nunca se le manda nada a otra dirección
const SERVICIOS = /^https:\/\/(fcm\.googleapis\.com|[\w.-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)\/[^\s]{10,900}$/;

export function clavesVapid(texto) {
  const [pub, priv] = String(texto || '').split('.');
  if (!pub || !priv || de(pub).length !== 65 || de(priv).length !== 32) return null;
  return { pub, priv };
}
export function suscripcionValida(s) {
  if (!s || typeof s.endpoint !== 'string' || !SERVICIOS.test(s.endpoint) || !s.keys) return null;
  const p = String(s.keys.p256dh || ''), a = String(s.keys.auth || '');
  if (!/^[\w-]{80,100}=*$/.test(p) || !/^[\w-]{16,30}=*$/.test(a) || de(p).length !== 65 || de(a).length !== 16) return null;
  return { endpoint: s.endpoint, p, a };
}
const hmac = (clave, ...datos) => { const h = crypto.createHmac('sha256', clave); datos.forEach((d) => h.update(d)); return h.digest(); };

export function cifrar(sub, texto, par = crypto.createECDH('prime256v1'), sal = crypto.randomBytes(16)) {
  const suya = de(sub.p), mia = par.getPublicKey().length ? par.getPublicKey() : null;
  const prk = hmac(de(sub.a), par.computeSecret(suya));
  const ikm = hmac(prk, 'WebPush: info\0', suya, mia, Buffer.from([1]));
  const base = hmac(sal, ikm);
  const cek = hmac(base, 'Content-Encoding: aes128gcm\0', Buffer.from([1])).subarray(0, 16);
  const nonce = hmac(base, 'Content-Encoding: nonce\0', Buffer.from([1])).subarray(0, 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const cuerpo = Buffer.concat([c.update(Buffer.concat([Buffer.from(texto), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const cab = Buffer.alloc(21); sal.copy(cab); cab.writeUInt32BE(4096, 16); cab[20] = 65;
  return Buffer.concat([cab, mia, cuerpo]);
}
function firma(vapid, endpoint, web) {
  const pub = de(vapid.pub);
  const clave = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: vapid.priv, x: u(pub.subarray(1, 33)), y: u(pub.subarray(33)) } });
  const t = u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: web }));
  return t + '.' + crypto.sign('SHA256', Buffer.from(t), { key: clave, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}
// Devuelve 'ok', 'baja' (esa suscripción ya no existe) o 'error'.
export async function mandar(vapid, sub, aviso, web) {
  const par = crypto.createECDH('prime256v1'); par.generateKeys();
  try {
    const r = await fetch(sub.endpoint, {
      method: 'POST', body: cifrar(sub, JSON.stringify(aviso), par), redirect: 'manual', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '172800', Urgency: 'normal', Authorization: `vapid t=${firma(vapid, sub.endpoint, web)}, k=${vapid.pub}` }
    });
    return r.status === 404 || r.status === 410 ? 'baja' : r.ok ? 'ok' : 'error';
  } catch { return 'error'; }
}
