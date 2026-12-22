/* Cada media hora, de 9 a 21 h de Argentina: si le subimos audios nuevos a un cliente, o empezaron los días de pago, se le avisa.
   Lo que se sube de noche se avisa a la mañana. Con el portal cerrado no hace nada (y al abrirlo no avisa de lo viejo). */
import { getStore } from '@netlify/blobs';
import { entorno, clientes, leerPlanilla } from './portal/portal.mjs';
import { archivosDe } from './portal/google.mjs';
import { seEscucha } from './portal/permiso.mjs';
import { avisar, titulo } from './portal/charla.mjs';
import { hoyAr } from './portal/cuenta.mjs';

const junto = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1]);

export async function revisar(store, E, c, ajustes, hoy = hoyAr()) {
  const kMirado = 'mirado/' + c.carpeta, antes = await store.get(kMirado, { type: 'json' }), ahora = Date.now();
  const { archivos } = await archivosDe(E.sa, c.carpeta);
  if (antes && ahora - antes.t < 3 * 864e5) {   // recién abierto (o estuvo cerrado un tiempo): se arranca de cero
    const nuevos = archivos.filter((f) => seEscucha(f) && Date.parse(f.createdTime) > antes.t && !c.mails.includes(String(f.lastModifyingUser?.emailAddress || '').toLowerCase()));
    if (nuevos.length) {
      const n = [...new Set(nuevos.map((f) => titulo(f.name)))], texto = n.length > 3 ? junto([...n.slice(0, 3), 'otros']) : junto(n);
      await avisar(store, E.vapid, c.carpeta, c.mails, { titulo: nuevos.length === 1 ? 'Tenés algo nuevo para escuchar' : `Tenés ${nuevos.length} archivos nuevos para escuchar`, texto }, 'archivos-' + ahora.toString(36));
    }
  }
  await store.setJSON(kMirado, { t: ahora });

  // primer día de pago y un recordatorio dos días antes de que cierre; sin montos, por si se ve en la pantalla bloqueada
  const vez = hoy.d >= ajustes.hasta - 2 && hoy.d <= ajustes.hasta ? 'recordatorio' : hoy.d >= ajustes.desde && hoy.d < ajustes.hasta - 2 ? 'aviso' : '';
  if (!vez) return;
  const clave = `pago-${hoy.a}-${hoy.m}-${vez}`;
  if (await store.get(`aviso/${c.carpeta}/${clave}`, { type: 'json' })) return;
  const { cuenta } = await leerPlanilla(E, archivos.filter((f) => !f.ruta.length), ajustes, hoy);
  if (cuenta && cuenta.estado === 'pagar') {
    await avisar(store, E.vapid, c.carpeta, c.mails, { titulo: vez === 'aviso' ? 'Ya podés pagar el mes' : 'Últimos días para pagar el mes', texto: `Se paga hasta el ${ajustes.hasta}. El detalle y el alias están en tu cuenta.` }, clave);
  }
}

export default async () => {
  const E = entorno();
  if (!E.listo) return;
  const lista = await clientes(E);
  if (!lista.ajustes.abierto) return;
  const store = getStore({ name: 'portal', consistency: 'strong' });
  const cola = lista.filter((c) => c.acceso && c.carpeta && c.mails.length);
  const obrero = async () => { while (cola.length) { const c = cola.shift(); try { await revisar(store, E, c, lista.ajustes); } catch { console.error('portal-avisos: un cliente falló'); } } };
  await Promise.all([obrero(), obrero(), obrero(), obrero()]);
};
export const config = { schedule: '*/30 12-23 * * *' };
