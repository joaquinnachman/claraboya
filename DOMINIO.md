# Pasar la web al dominio propio

La web sigue alojada en Netlify: no hace falta contratar un hosting. El dominio solo apunta ahí.

1. **Joaquín:** registrar el dominio en nic.ar (con Clave Fiscal nivel 2).
2. **Joaquín:** en Netlify, proyecto `claraboyaestudio` → Domain management → Add a domain. Elegir Netlify DNS: da cuatro servidores (`dns1.p0X.nsone.net`…).
3. **Joaquín:** en nic.ar, Delegar el dominio con esos cuatro servidores. Puede tardar hasta un día.
4. Esperar a que Netlify muestre el candado (HTTPS) y que el dominio abra la web. Recién ahí seguir.
5. **Joaquín:** en la consola de Google Cloud, en el cliente de OAuth del portal, sumar el dominio nuevo a los orígenes autorizados y
   `https://DOMINIO/api/portal/google` y `https://DOMINIO/api/portal/google-app` a los redireccionamientos. No borrar los viejos.
6. En `sitio.mjs`: `SITIO = 'https://DOMINIO'` y `ANTERIORES = ['https://claraboyaestudio.netlify.app']`. Build, check y publicar.
7. **Joaquín:** en Search Console, sumar el dominio y mandar `https://DOMINIO/sitemap.xml`.
8. Cambiar el link en Instagram, Linktree, Facebook, la ficha de Google y WhatsApp Business.

Qué pasa con la dirección vieja: las páginas del estudio mandan solas a la nueva; las herramientas avisan y ofrecen bajar una copia a quien
tenga cosas guardadas; `/api` y `/descargas` siguen andando para las apps instaladas. **No renombrar ni borrar el proyecto de Netlify.**
