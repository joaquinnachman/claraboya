/* Estado de cuenta: la pestaña «$» de la planilla PRODU del cliente, tal como la lleva el estudio.
   Las reglas (días de pago, saldo que no se reclama, alias) no están acá: salen de los ajustes de la pestaña «Portal».
   Las notas de los pagos no salen. */
const limpio = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// Hoy en Buenos Aires (el servidor está en otra zona horaria).
export function hoyAr(ahora = new Date()) {
  const [a, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora).split('-').map(Number);
  return { a, m, d };
}
// Fecha de Sheets (días desde el 30/12/1899) o escrita «4/12/2026» → «2026-12-04»
function fecha(v) {
  if (typeof v === 'number' && v > 30000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5).toISOString().slice(0, 10);
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(String(v || '').trim());
  return m ? `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}
const plata = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : 0);

export function armarCuenta(filas, ajustes, hoy = hoyAr()) {
  const iCab = filas.findIndex((f) => limpio(f[0]) === 'FECHA' && f.some((c) => limpio(c) === 'TOTAL'));
  if (iCab < 0) return null;
  const cab = filas[iCab].map(limpio), col = (t) => cab.indexOf(t);
  const cQue = col('QUE SE HIZO'), cHs = col('HORAS'), cValor = col('VALOR HORA'), cTotal = col('TOTAL'), cPago = col('FECHA DE PAGO'), cMonto = col('MONTO');
  const sesiones = [], pagos = [];
  let sinValor = 0;
  for (const f of filas.slice(iCab + 1)) {
    const t = f[cTotal];
    if (typeof t === 'string' && /falta/i.test(t)) sinValor++;
    if (plata(t)) sesiones.push({ fecha: fecha(f[0]), que: String(f[cQue] || '').trim().slice(0, 160), horas: plata(f[cHs]) || null, valor: plata(f[cValor]) || null, total: plata(t) });
    if (cMonto >= 0 && plata(f[cMonto])) pagos.push({ fecha: fecha(f[cPago]), monto: plata(f[cMonto]) });
  }
  if (!sesiones.length && !pagos.length) return null;

  // los pagos van cubriendo las sesiones en orden, igual que la columna ESTADO de la planilla
  const pagado = pagos.reduce((s, p) => s + p.monto, 0);
  let queda = pagado;
  const mes = `${hoy.a}-${String(hoy.m).padStart(2, '0')}`;
  let anterior = 0, delMes = 0;
  for (const s of sesiones) {
    const cubre = Math.max(0, Math.min(queda, s.total));
    queda -= cubre; s.falta = plata(s.total - cubre);
    if (s.fecha.slice(0, 7) >= mes) delMes += s.falta; else anterior += s.falta;
  }
  const saldo = plata(sesiones.reduce((s, x) => s + x.total, 0) - pagado);
  const { minimo, desde, hasta } = ajustes;
  const estado = saldo < 0 ? 'favor' : !saldo ? 'aldia' : saldo < minimo ? 'chico' : anterior >= Math.max(minimo, 1) ? (hoy.d <= hasta ? 'pagar' : 'pendiente') : 'proximo';
  return {
    estado, saldo: Math.abs(saldo), anterior: plata(anterior), delMes: plata(delMes), desde, hasta,
    mes: MESES[hoy.m - 1], proximo: MESES[hoy.m % 12],
    porPagar: sesiones.filter((s) => s.falta), pagadas: sesiones.filter((s) => !s.falta).reverse(), pagos: pagos.reverse(), sinValor,
    alias: ajustes.alias, titular: ajustes.titular, link: ajustes.link
  };
}

/* Los ajustes: dos columnas (nombre | valor) al costado de la lista de clientes, en la pestaña «Portal». */
export function leerAjustes(filas) {
  const v = {};
  for (const f of filas) if (f[0]) v[limpio(f[0])] = String(f[1] == null ? '' : f[1]).trim();
  const de = (re) => { const k = Object.keys(v).find((x) => re.test(x)); return k ? v[k] : ''; };
  const num = (t, sino) => { const n = Number(String(t).replace(/[^\d]/g, '')); return t && isFinite(n) ? n : sino; };
  const link = de(/^LINK DE PAGO/), act = /\/d\/([\w-]{20,80})/.exec(de(/^PLANILLA DE ACTIVIDAD/));
  return {
    abierto: /^(s[ií]|x|ok|true)$/i.test(de(/^PORTAL ABIERTO/)),
    desde: num(de(/DESDE EL DIA/), 1), hasta: num(de(/HASTA EL DIA/), 10), minimo: num(de(/^SALDO CHICO/), 0),
    alias: de(/^ALIAS/).slice(0, 60), titular: de(/^A NOMBRE DE/).slice(0, 80), link: /^https:\/\/[^\s"'<>]+$/.test(link) ? link.slice(0, 300) : '',
    rondas: Math.min(20, num(de(/^RONDAS/), 0)),
    actividad: act ? act[1] : ''
  };
}
