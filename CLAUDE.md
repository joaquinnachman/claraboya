# Claraboya — instrucciones para trabajar en este repo

Web de Claraboya Estudio (claraboyaestudio.netlify.app) y sus herramientas gratis para músicos.
Dueño: Joaquín Nachman. Es la fuente única: de acá salen la web, la web instalable (que en iPhone y iPad es la app) y la APK de Android.

## Regla principal: una sola versión, todo se actualiza junto
- La versión está en `VERSION` (formato `7.1.0`) y vale para la web, la web instalada y la APK.
- **Los cambios se juntan y salen los lunes.** Se trabaja siempre en la rama `proxima`; nunca se sube directo a `main`.
- Cada cambio se anota en `CAMBIOS.md`, debajo de `## Próxima versión`, en castellano rioplatense y sin tecnicismos.
- Lo que Joaquín deja para más adelante va en `PENDIENTES.md`, que es una copia del doc `claude/claraboya-app-pendientes.md` del Proyecto Claraboya. Las dos tienen que decir lo mismo. Al empezar una tanda, leerlo.
- Si el cambio es una herramienta o función nueva, subir el número del medio en `VERSION` (7.1.0 → 7.2.0), una sola vez por tanda.
  Si no se toca, al publicar se sube solo el último número.
- Nunca escribir el número de versión a mano en las páginas: se usa `{{VERSION}}` y lo completa `scripts/build.mjs`.

## Cómo se publica
- `Publicar versión` (`.github/workflows/publicar.yml`), lunes 8:47 de Argentina (no en punto: GitHub demora lo programado a la hora justa), o a mano desde Actions:
  1. cierra la versión (`scripts/cerrar-version.mjs`): número final y título en `CAMBIOS.md`;
  2. arma la APK oficial y crea el Release `vX.Y.Z` (marcado como último);
  3. pasa `proxima` a `main` y Netlify publica la web.
- Ojo: GitHub corre lo programado (y el botón "Run workflow") con la versión de los workflows que está en `main`.
  Un cambio en `publicar.yml` o `app.yml` recién vale para los lunes cuando llega a `main`.
- La web toma, al publicarse, la OnMix vigente en ese momento (`_redirects` y textos), así cambia una vez por semana con todo lo demás.
- Cada push a `proxima` arma una APK de prueba (Release `prueba`, preliminar). No llega a la web ni a nadie más.
- Antes de subir: `node scripts/build.mjs && node scripts/check.mjs && node scripts/build-app.mjs` tiene que dar ok.
- Probar en tamaño celular (375 px), tablet y compu, en la web común y en modo app (`?app=1`), sin errores en la consola.

## Qué hay
- `web/index.html` + `style.css` + `main.js`: la página del estudio.
- `web/herramientas/`: el selector y las 13 herramientas (01 Matriz de acordes … 10 Piano, 11 Grabador de ideas, 12 Entrenamiento de oído, 13 Reproductor).
  Herramienta nueva: sumarla al menú `.tn__tools` de todas las páginas, al selector, a `TOOL_NAMES` (tools.js), a `TOOLS` (app.js), al inicio de la app, al sitemap y a los textos que dicen cuántas son.
  - `assets/tools.js`: guardado local, copias, avisos, parámetros entre herramientas y `CB.saveFile` (en la APK guarda en Descargas/Claraboya).
  - `assets/pwa.js`: service worker y botón Instalar de la web.
  - `assets/app.js` + `app.css`: la interfaz de app (barra de arriba, barra de abajo, transiciones, botón atrás, pantalla encendida, aviso de versión nueva). Solo actúa con `<html data-app>`.
  - `assets/vendor/`: librerías servidas desde la web (React, jsPDF, html2canvas). Nada de CDNs: tiene que andar sin internet.
- `web/app/` (Inicio) y `web/app/estudio/` (Estudio): pantallas propias de la app. El Reproductor está en la sección «Practicar y escuchar». Barra de abajo: Inicio, Afinador, Piano, Metrónomo, Estudio.
- `web/bajar/`: la página para pasar la app (Android: APK; iPhone: agregar a inicio; compu: link). Es el link que comparte el botón «Pasale la app a un amigo» y el del QR del estudio. No va en la APK.
- Rider técnico: los textos del PDF en otros idiomas están en `rider-tecnico/idiomas.js` (claves sin prefijo = textos fijos, `v_` = valores de las listas, `c_` = lo que escriben las plantillas). Para letras fuera del latín común se carga `assets/vendor/fonts/dejavu-sans*.ttf`. El stage plot del PDF se arma aparte (`.sp`, 960 × 540, claro).
  Ojo con html2canvas: la regla general `img { display:block }` le corre el texto para abajo; mientras saca la foto se agrega un estilo que la deshace.
- Entrenamiento de oído: siete ejercicios (intervalos, acordes, afinación, escalas, progresiones, dictado y cantá la nota). Suena con el mismo piano de la herramienta Piano y «Cantá la nota» usa el detector del afinador (`afinador/app/pitch.js`). Se puede abrir en un ejercicio con `?ejercicio=dictado`.
- Piano grabado (`assets/piano-muestras.js`, `window.CBPiano`): lo usan el Piano (sonido «Piano», también Calentar la voz) y Entrenamiento de oído. Notas de Salamander Grand Piano (CC BY 3.0, crédito en las dos páginas) en `assets/piano/salamander/` (p.mp3 y f.mp3: suave y fuerte, una nota cada 3 semitonos, en mono; `muestras.json` dice dónde empieza cada una). Las arma `scripts/piano-muestras.py` desde la librería original (no va al repo). Mientras carga, suena el piano de osciladores de antes.
- Grabador de ideas: las grabaciones van en IndexedDB (`claraboya-grabador`), no en la copia de «Tus datos». Tono y BPM se calculan en el teléfono (`grabador-de-ideas/analisis.js`).
  Cada idea tiene `capas` (`{ id, nombre, tipo, buf, dur, vol, mute, corrida }`; `corrida` en segundos). Las ideas de antes de la 7.3 traen el audio en `idea.buf`: se leen como una capa y se pasan al formato nuevo recién al sumarles otra, sin tocar el audio.
  La primera toma se graba con MediaRecorder (m4a); las capas, con un AudioWorklet (WAV) que arranca en un instante exacto del reloj de audio, y se les descuenta la demora del teléfono (`cbdev.grabador.latencia`, por teléfono, fuera de la copia).
  «Grabala en Claraboya»: abre wa.me con el mensaje y después comparte mezcla + capas sueltas con `CB.shareFiles` (en la APK, `agregarArchivo` de a pedazos + `compartirArchivos`).
- Reproductor (`reproductor/reproductor.js`): abre cualquier audio. Reconoce el formato por los primeros 64 KB (`sniff`), no por la extensión.
  Orden: en la APK, primero el reproductor de Android (`nCargar`…, lee del disco, sigue sonando al cambiar de herramienta); si no puede,
  la página carga el archivo entero (hasta 150 MB) y lo prueba con `<audio>`; si tampoco, lo convierte a WAV con FFmpeg (`reproductor/conversor.js`, en un worker).
  `audio` es una fachada con forma de `<audio>` sobre los dos motores (`useNat`).
  - FFmpeg: `assets/vendor/ffmpeg-0.12.10/` (@ffmpeg/core 0.12.10, GPL, `LICENCIA.txt`). El .wasm (32 MB) va partido en 4 pedazos de 8 MB
    (Netlify sirve mal archivos de más de 10 MB) y el worker los junta. No entra en la lista del service worker: se guarda recién cuando se usa.
    Para actualizarlo: carpeta nueva con la versión en el nombre, `split -n 4 --numeric-suffixes=1 -a 1` y cambiar `BASE` en `conversor.js`.
  - Parte Android: plugin propio de Capacitor en `app/reproductor/` (en `app/package.json` como `file:reproductor`, lo suma `npx cap sync`).
    Su `AndroidManifest.xml` se junta solo con el de la app: permisos (audio, notificación, servicio de reproducción), el «Abrir con / Compartir»
    de audios en `MainActivity` y el servicio `PlayService`. Por eso no hace falta tocar `app.yml` (que para la versión oficial se lee de `main`).
    - Archivos: `rec:` (copias de lo que llega de otra app, en files/reproductor/recibidos), `uri:` (biblioteca, carpetas y archivos abiertos,
      con permiso persistente) y `tmp:` (conversiones que manda la página de a pedazos). `preparar` da tamaño, cabecera y una ruta para
      `Capacitor.convertFileSrc` (los `uri:` de hasta 150 MB se copian a la caché). Nunca se piden rangos (`Range`) al servidor interno.
    - `PlayService`: notificación con controles, MediaSession, auriculares y llamadas. Pide el foco de audio solo cuando suena el reproductor
      de Android (`propio`): si lo pidiera mientras suena la página, Android pausaría el `<audio>` del WebView al instante.
    - Lo que llega de otra app: `app.js` (en cualquier página) lleva al Reproductor si hay recibidos o llega algo (`hayRecibidos`, eventos
      `recibiendo`, `llegaron`, `abrir`); la página los toma con `tomarRecibidos`.
  - Estado en `CB.draft('estado')` (cola, posición, velocidad…); lo abierto en el navegador (`web:`) no se guarda porque no se puede volver a leer.
- Modo app: lo activa un script chico en el `<head>` de cada página si es la APK, la web instalada o `?app=1`.
  En iPhone y iPad no hay APK: la app es la web agregada a inicio (misma interfaz que Android). En Safari, `pwa.js` muestra un aviso con los pasos (`window.CBInstalar`).
  El `<meta name="viewport">` va antes de ese script, que le suma `viewport-fit=cover` en modo app. `?app=0` vuelve a la web común en esa pestaña.
  En modo app se esconden cabecera, pie, textos de presentación y bloques de descarga de la web.
- Contador anónimo de uso: `netlify/functions/uso.mjs` (`/api/uso`, Netlify Functions + Netlify Blobs, única dependencia `@netlify/blobs` en `package.json`).
  Cada apertura o acción es una entrada vacía `AAAA-MM/DD/tipo.que.plataforma.azar`; los totales salen de listar los nombres. Solo acepta lo que está en sus listas (herramientas, acciones, plataformas), desde la web o la APK, con tope por IP.
  Lo manda `tools.js` (al abrir cada página y con `CBUso('accion')`); no manda nada en localhost, en pruebas automáticas ni si se apagó en Estudio (`cb.app.sinEstadisticas`).
  Herramienta o acción nueva: sumarla también a las listas de `uso.mjs` y a los nombres de `web/uso/`.
  Los números se ven en `/uso/` (página escondida, sin clave por decisión de Joaquín, `noindex`, sin links, fuera de la APK y del sitemap).
- Lugares libres (Estudio de la app): una tarea diaria lee el calendario, arma la lista de lo ocupado y corre `scripts/dispo.mjs`, que escribe solo lo libre
  (7 días, sin domingos, de 9 a 21 h, huecos de 2 h o menos cuentan como ocupados) en `dispo.json` de la rama `dispo` (rama de datos: no se mergea, commits con `[skip ci]`).
  La app lo lee de raw.githubusercontent.com, lo valida, guarda la última copia en `cbdev.dispo` y cada día abre WhatsApp con el mensaje para reservar (`CBUso('reservar')`).
  Turnos, días y vacaciones: se cargan en Oficina (pestaña «Horarios» de su planilla) y salen por `/api/portal/turnos` (`portal/horarios.mjs`), que usan `assets/turnos.js` y `scripts/dispo.mjs`. Lo escrito en esos archivos es solo por si no responde.
- Portal de clientes (`web/cliente/` + `netlify/functions/portal/`): el cliente entra con Google y ve sus trabajos (nombre y etapa) y los archivos de su carpeta de Drive. Admin (`PORTAL_ADMINS`): «Ver el portal como» cada cliente, con avisos de lo que le falta.
  - Datos: pestaña «Portal» de la planilla de la Oficina (Cliente | Mail de Google | Carpeta de Drive | Acceso Sí/No), «Trabajos» (solo columnas Trabajo, Cliente, Etapa: notas y próximos pasos nunca salen) y Drive, leídos con una cuenta de servicio de solo lectura.
  - Avance: `portal/progreso.mjs` lee la pestaña DASHBOARD de la planilla PRODU suelta en la carpeta del cliente (columnas por título; misma cuenta que AVANCE). Las notas y los textos sueltos de las celdas no salen.
  - Cuenta: `portal/cuenta.mjs` lee la pestaña `$` de la misma planilla (los pagos cubren las sesiones en orden, como la columna ESTADO). Las reglas de cobro y el alias NO van en el código: están en los ajustes de la pestaña «Portal» (columnas G:H), igual que «Portal abierto a clientes» (en No, solo entran los admins y no aparece ningún cartel).
  - Archivos: `archivosDe` trae el árbol del Drive (3 niveles) y `web/cliente/orden.js` los agrupa por el nombre («2026-11-20 TEMA VARIANTE.mp3»: versiones, karaokes, letras, maquetas). Una carpeta con exports de 3 temas o más se separa por tema. Los datos de prueba con nombres de clientes no van al repo.
  - Escuchar: `web/cliente/escuchar.js` (barra de abajo) + `netlify/functions/portal-audio.mjs`, que pasa el archivo de Drive de a 3 MB (tope de Netlify: 6 por respuesta; no guarda nada). El permiso (`portal/permiso.mjs`) viene en `archivos[].oir`: firmado, para un solo archivo, vence en 12 h. Fotos y documentos se abren en Drive. Bajar (`bajar.js`) usa la misma dirección, juntando los pedazos.
  - Devoluciones: `web/cliente/notas.js` + `portal/charla.mjs` (Netlify Blobs, una entrada por nota; la carpeta sale siempre de la sesión y el archivo de su permiso). Lo que escribe el cliente le llega al estudio como aviso y aparece en «Novedades» del admin.
  - Actividad: `portal/actividad.mjs` anota notas, aprobaciones, pagos avisados, sesiones pedidas y uso en la planilla «Claraboya — Portal, actividad» (la única donde la cuenta de servicio puede escribir; el link está en los ajustes de «Portal»). La lee la app interna «Claraboya · Oficina», que también tilda «Hecho» y escribe respuestas; `portal-oficina.mjs` las manda cada 10 minutos. Lo del admin no se anota.
  - Notificaciones: `portal/push.mjs` (Web Push sin dependencias, clave `PORTAL_VAPID` en Netlify), `portal-avisos.mjs` (cada media hora de 9 a 21: audios nuevos y días de pago; con el portal cerrado no hace nada) y, en la APK, `AvisosJob.java` (pregunta a `/api/portal/avisos` cada una hora; sin Firebase). `web/cliente/avisos.js` las prende y apaga.
  - Comparar versiones: `web/cliente/comparar.js` (botones y volumen: mide 5 pedacitos por archivo con el filtro K; WAV y MP3) + `cambiar()` en `escuchar.js` (segundo `<audio>` en silencio hasta caer en el mismo segundo). En iPhone el volumen no se puede tocar desde la página: se avisa.
  - Próxima sesión: la escribe Oficina en la pestaña «Sesiones» de la planilla de actividad (sale del calendario de clientes; solo día y hora). El portal la muestra si se actualizó en los últimos 8 días.
  - Listo para salir (`salida.js` + `portal/salida.mjs`): con un master aprobado, portada, créditos, distribuidora y fecha; al completar, comentario y permisos, que van a Pendientes.
  - Links para mostrar un tema (`portal/links.mjs`, página pública `web/escuchar/`, fuera de la APK): token después del «#», 7 o 30 días, se cortan al momento porque `portal-audio?l=` mira el link en cada pedazo. Dejan de andar si se cierra el portal o se pausa al cliente.
  - Rondas (`portal/rondas.mjs`): la nota del cliente queda en borrador (el estudio no la ve) hasta que manda la ronda del tema; ahí van todas a Pendientes, con un solo aviso. Cuántas incluye: ajuste «Rondas de revisión incluidas» de la pestaña «Portal».
  - Estado: cada hora `portal-oficina.mjs` revisa que se pueda leer la carpeta de cada cliente y lo anota en la pestaña «Estado» (lo muestra el panel de Oficina).
  - Pedir una sesión: turnos de `dispo.json` por WhatsApp.
  - Entrar: botón de Google en modo redirect → `/api/portal/google` (web) o `/google-app` (APK: se abre en el navegador porque Google no deja entrar desde un WebView, y vuelve con `claraboya://cliente?c=…`, intent en el manifiesto del plugin `app/reproductor`). Siempre un código de un solo uso (Netlify Blobs `portal`, 5 min) que se canjea por la sesión: texto firmado con HMAC, 30 días, en `cbdev.portal`, viaja como Bearer.
  - Variables en Netlify (nunca en el repo): PORTAL_GOOGLE_CLIENT_ID, PORTAL_SA (JSON de la cuenta de servicio en base64), PORTAL_SECRET, PORTAL_SHEET_ID, PORTAL_ADMINS, PORTAL_VAPID. Sin ellas (o con el portal cerrado) `/api/portal/estado` da `listo:false` y no aparece ningún cartel; `configurado` dice si se puede entrar como admin.
  - Carteles: «Soy cliente» en la barra de la web y «¿Sos cliente de Claraboya? Entrá acá» en Estudio (con archivos nuevos si ya entró). Privacidad y uso en `web/privacidad/`.
- «Contanos tu proyecto» (`web/contanos/` + `netlify/functions/consulta.mjs`): formulario abierto que va a la pestaña «Consultas» de la planilla de actividad y de ahí a Oficina. `?de=pauta` o `?de=ig` para saber de dónde vino. Sin precios.
  - Aviso por mail: `porMail()` copia la consulta al formulario «consulta» de Netlify (molde escondido en `web/contanos/index.html`), que manda el mail. Tiene que estar prendida la detección de formularios y puesta la dirección en Forms → Submission notifications.
- `web/sw.js`: service worker. Con internet pide todo a la red; sin internet sirve la copia guardada.
- `app/`: la APK (Capacitor 6). `scripts/build-app.mjs` arma `app/www` desde `dist/`:
  marca las páginas con `data-app data-native` y cambia los links `carpeta/` por `carpeta/index.html`
  (el servidor interno de la APK no abre carpetas). En JS, para links entre herramientas usar `CB.toolUrl()`.
  - `app/native/MainActivity.java`: puente `window.ClaraboyaNativo` (guardar y compartir archivos, compartir texto, pantalla encendida, vibrar, actualizar). En JS, para compartir usar `CB.share()`.
  - Íconos: `scripts/iconos.py` (Python con Pillow y numpy) dibuja la claraboya hecha vúmetro (los cuatro cuadros apenas separados, partidos en segmentos, con el pico más claro) y escribe `app/assets/icon-*.png` y `web/img/app-*.png`.
    El tamaño del logo se cambia en `ALTO` (en Android, 0,51 es lo máximo que entra en el recorte redondo); separación, segmentos y colores, arriba del archivo.
    También escribe el logo de adentro de la app (`web/img/app-logo.svg`, en Inicio y Estudio) y la pantalla de carga de la APK (`app/assets/splash*.png`).
    Toda la app usa el vúmetro; la web del estudio y el sticker siguen con la claraboya sola.
    En la app, `initVumetro()` (app.js) pone el SVG adentro de la página y cada 7 a 13 s lo hace moverse un par de segundos (también al tocarlo) y vuelve a quedar como el ícono; usa los `data-` que escribe `iconos.py` y no se mueve con «reducir movimiento».
  - `app/keystore/claraboya.jks`: llave de firma, pública (mismo criterio que OnMix). No cambiarla: si cambia, hay que desinstalar para actualizar.
- La APK la arma GitHub Actions (`.github/workflows/app.yml`); no hay SDK de Android local.
  Maven Central a veces devuelve 429: la compilación busca primero en el espejo de Google, guarda las piezas en caché y reintenta hasta 3 veces.

## OnMix (antes AirMix)
- Cambió de nombre el 01/01/2027. Siguen diciendo «airmix» a propósito: el repo, el link `/descargas/airmix.apk` (no cambiarlo nunca: está compartido), el archivo `AirMix.apk` del Release y las claves `AIRMIX_*` de `build.mjs`.
- El Release se llama «OnMix (antes AirMix X.Y.Z) · build N»: `latestRelease` toma el primer número con puntos, así que el build no molesta.
- Ícono: `web/img/app-onmix.png`, sale de `tools/logo/icon-preview.png` de su repo. Si cambia allá, copiarlo de nuevo a 192 px y con las esquinas transparentes (el original las trae blancas).
- Vive en su propio repo (`joaquinnachman/airmix`, apps nativas Kotlin + Swift). No se copia acá.
- En la app aparece entre las herramientas, pero se baja aparte (es otra app).
- La web toma su último Release al publicarse cada lunes: descarga, versión y peso.

## Claraboya Grab
- Plugin VST3 para Cubase en Windows (y programa suelto), en su propio repo (`joaquinnachman/claraboyagrab`). No se copia acá.
- Cada push a su `main` publica un Release con `ClaraboyaGrab-Windows.zip`; la web lo toma al publicarse cada lunes
  (`/descargas/claraboya-grab.zip`, versión y peso), igual que OnMix.
- Aparece en la app y en la web para todos (decisión de Joaquín), siempre con la aclaración de que es para escuchar referencias.

## Lo que NO va acá
- Herramientas internas del estudio (presupuestos, luces, la ficha de disponibilidad semanal, respuestas a clientes): quedan afuera.
  Qué calendarios y qué eventos cuentan para los lugares libres también queda afuera (vive en la tarea diaria); acá solo está el cálculo de huecos y lo libre.
- Claves, tokens o datos de clientes: el repo es público. Los datos del portal viven en la planilla de la Oficina y en Drive; acá solo el código.
- Precios, políticas comerciales o la dirección exacta del estudio (solo "Vicente López").

## Estilo
- Castellano rioplatense, cálido y directo. Evitar "calidad", "profesional" y "potencial".
- Colores de marca: tinta #1F2426, bordó #551112. Tipografías Bebas Neue y Montserrat (en `web/fonts/`).
- Sin espacios muertos: diseños compactos.
