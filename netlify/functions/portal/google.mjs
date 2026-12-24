/* Lo que el portal necesita de Google, sin dependencias:
   - verificar el inicio de sesión del cliente (el "ID token" que da el botón de Google);
   - leer la planilla de la Oficina y la carpeta de Drive de cada cliente con la cuenta de servicio
     (una cuenta propia del portal: solo ve lo que Joaquín le compartió, como lector; escribe únicamente en la planilla de actividad). */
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
    scope: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.readonly'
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

// Un pedazo del contenido de un archivo (bytes desde-hasta).
export async function pedazoDe(sa, id, desde, hasta) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { headers: { Authorization: 'Bearer ' + await token(sa), Range: `bytes=${desde}-${hasta}` } });
  const rango = r.headers.get('content-range') || '', tipo = r.headers.get('content-type') || '';
  if (r.status === 416) return { status: 416, rango };
  if (r.status !== 206 || !rango) { await r.body?.cancel(); throw new Error('google ' + r.status); }
  return { status: 206, rango, tipo, datos: await r.arrayBuffer() };
}

// crudo = números y fechas como número, sin el formato de la planilla
export async function leerHoja(sa, hoja, rango, crudo) {
  const j = await pedir(sa, `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(hoja)}/values/${encodeURIComponent(rango)}${crudo ? '?valueRenderOption=UNFORMATTED_VALUE' : ''}`);
  return j.values || [];
}

const HOJAS = 'https://sheets.googleapis.com/v4/spreadsheets/';
async function mandarHoja(sa, url, metodo, cuerpo) {
  const r = await fetch(url, { method: metodo, headers: { Authorization: 'Bearer ' + await token(sa), 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error('google ' + r.status);
  return r.json();
}
// modo «append» (filas nuevas al final) o «update» (esas celdas). RAW: se guarda como texto, nunca como fórmula.
export function escribirHoja(sa, hoja, rango, values, modo) {
  const u = `${HOJAS}${encodeURIComponent(hoja)}/values/${encodeURIComponent(rango)}`;
  return modo === 'append' ? mandarHoja(sa, u + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', 'POST', { values }) : mandarHoja(sa, u + '?valueInputOption=RAW', 'PUT', { values });
}
export async function borrarFilas(sa, hoja, tab, desde, hasta) {
  const j = await pedir(sa, `${HOJAS}${encodeURIComponent(hoja)}?fields=sheets.properties`), s = j.sheets.find((x) => x.properties.title === tab);
  if (s) await mandarHoja(sa, `${HOJAS}${encodeURIComponent(hoja)}:batchUpdate`, 'POST', { requests: [{ deleteDimension: { range: { sheetId: s.properties.sheetId, dimension: 'ROWS', startIndex: desde, endIndex: hasta } } }] });
}

const CAMPOS = 'files(id,name,mimeType,createdTime,modifiedTime,size,webViewLink,lastModifyingUser(emailAddress))';
export async function hijos(sa, carpeta) {
  const q = `'${carpeta}' in parents and trashed = false`;
  const j = await pedir(sa, 'https://www.googleapis.com/drive/v3/files?pageSize=200&orderBy=modifiedTime desc&fields=' + encodeURIComponent(CAMPOS) + '&q=' + encodeURIComponent(q));
  return j.files || [];
}

// El árbol de la carpeta del cliente, tal cual está en Drive (hasta 3 niveles, 80 carpetas y 600 archivos).
// Cada archivo lleva `ruta` (los ids de sus carpetas, de afuera hacia adentro) y `carpeta` (el nombre de la suya).
const CARPETA = 'application/vnd.google-apps.folder';
export async function archivosDe(sa, raiz) {
  const carpetas = [], archivos = [];
  let nivel = [{ id: raiz, nombre: '', ruta: [] }];
  for (let n = 0; n <= 3 && nivel.length; n++) {
    const listas = await Promise.all(nivel.map((c) => hijos(sa, c.id)));
    const sigue = [];
    listas.forEach((lista, i) => {
      const c = nivel[i];
      for (const f of lista) {
        if (f.mimeType !== CARPETA) { archivos.push({ ...f, carpeta: c.nombre, ruta: c.ruta }); continue; }
        if (n === 3 || carpetas.length >= 80) continue;
        const sub = { id: f.id, nombre: String(f.name).trim(), ruta: [...c.ruta, f.id], link: f.webViewLink };
        carpetas.push({ id: sub.id, nombre: sub.nombre, dentro: c.ruta.length ? c.id : '', link: sub.link });
        sigue.push(sub);
      }
    });
    nivel = sigue;
  }
  archivos.sort((a, b) => (a.modifiedTime < b.modifiedTime ? 1 : -1));
  return { carpetas, archivos: archivos.slice(0, 600) };
}
