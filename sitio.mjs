/* La dirección de la web, en un solo lugar. La usan scripts/ y netlify/functions/.
   En las páginas se escribe {{SITIO}} (con https://) o {{SITIO_CORTO}} (sin https://) y lo completa scripts/build.mjs.

   Para pasar a un dominio propio:
     SITIO = 'https://el-dominio-nuevo'   y   ANTERIORES = ['https://claraboyaestudio.netlify.app']
   Con eso solo, la dirección vieja manda a la nueva y las apps ya instaladas siguen andando.
   Los pasos completos (Netlify, Google) están en DOMINIO.md. */
export const SITIO = 'https://claraboyaestudio.netlify.app';
export const ANTERIORES = [];

// desde dónde se aceptan pedidos: la web (la dirección de hoy y las de antes) y la APK
export const ORIGENES = new Set([SITIO, ...ANTERIORES, 'https://localhost']);
