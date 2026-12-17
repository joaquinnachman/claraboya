/* Lo que el portal necesita de Google, sin dependencias:
   - verificar el inicio de sesión del cliente (el "ID token" que da el botón de Google);
   - leer la planilla de la Oficina y la carpeta de Drive de cada cliente con la cuenta de servicio
     (una cuenta propia del portal, que solo puede LEER lo que Joaquín le compartió). */
import crypto from 'node:crypto';

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

// El token del botón de Google: se valida con Google mismo y se chequea que sea para este portal.
export async function verificarGoogle(idToken, clientId) {
  if (typeof idToken !== 'string' || idToken.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(idToken)) return null;
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken));
  if (!r.ok) return null;
  const t = await r.json();
  const iss = t.iss === 'accounts.google.com' || t.iss === 'https://accounts.google.com';
  if (!iss || t.aud !== clientId || String(t.email_verified) !== 'true' || Number(t.exp) * 1000 < Date.now()) return null;
  return { email: String(t.email).toLowerCase(), nombre: String(t.name || t.given_name || '').slice(0, 80) };
}

// Acceso de la cuenta de servicio (dura una hora; se reusa mientras la función siga viva).
let acceso = null;
async function token(sa) {
  if (acceso && acceso.hasta > Date.now() + 60000) return acceso.token;
  const ahora = Math.floor(Date.now() / 1000);
  const cabeza = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const cuerpo = b64url(JSON.stringify({
    iss: sa.client_email, aud: 'https://oauth2.googleapis.com/token', iat: ahora, exp: ahora + 3600,
    scope: 'https://www.googleapis.com/auth/spreadsheets.readonly https://www.googleapis.com/auth/drive.readonly'
  }));
  const firma = b64url(crypto.sign('RSA-SHA256', Buffer.from(cabeza + '.' + cuerpo), sa.private_key));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: cabeza + '.' + cuerpo + '.' + firma })
  });
  if (!r.ok) throw new Error('google token ' + r.status);
  const j = await r.json();
  acceso = { token: j.access_token, hasta: Date.now() + j.expires_in * 1000 };
  return acceso.token;
}

async function pedir(sa, url) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + await token(sa) } });
  if (!r.ok) throw new Error('google ' + r.status);
  return r.json();
}

export async function leerHoja(sa, hoja, rango) {
  const j = await pedir(sa, `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(hoja)}/values/${encodeURIComponent(rango)}`);
  return j.values || [];
}

const CAMPOS = 'files(id,name,mimeType,modifiedTime,size,webViewLink)';
async function hijos(sa, carpeta) {
  const q = `'${carpeta}' in parents and trashed = false`;
  const j = await pedir(sa, 'https://www.googleapis.com/drive/v3/files?pageSize=200&orderBy=modifiedTime desc&fields=' + encodeURIComponent(CAMPOS) + '&q=' + encodeURIComponent(q));
  return j.files || [];
}

// Lo que hay en la carpeta del cliente y en sus subcarpetas (un nivel: «Temporal/mezcla v2.wav»).
export async function archivosDe(sa, carpeta) {
  const out = [];
  const primeros = await hijos(sa, carpeta);
  const sub = primeros.filter((f) => f.mimeType === 'application/vnd.google-apps.folder').slice(0, 30);
  for (const f of primeros) if (f.mimeType !== 'application/vnd.google-apps.folder') out.push({ ...f, carpeta: '' });
  const listas = await Promise.all(sub.map((s) => hijos(sa, s.id).then((l) => l.map((f) => ({ ...f, carpeta: s.name })))));
  for (const l of listas) for (const f of l) if (f.mimeType !== 'application/vnd.google-apps.folder') out.push(f);
  return out.sort((a, b) => (a.modifiedTime < b.modifiedTime ? 1 : -1)).slice(0, 300);
}
