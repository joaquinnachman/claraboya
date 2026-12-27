/* Contador anónimo de las páginas del estudio: cuenta que se abrió la página y los toques en WhatsApp.
   Nada de la persona: ni cookies, ni identificadores (ver netlify/functions/uso.mjs).
   Las herramientas ya lo mandan desde assets/tools.js. */
(function () {
  'use strict';
  var pagina = document.documentElement.getAttribute('data-pagina');
  if (!pagina || navigator.webdriver || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;
  function mandar(d) {
    try {
      if (localStorage.getItem('cb.app.sinEstadisticas') === '1') return;
    } catch (e) { /* sin permiso para leer: se cuenta igual, no lleva nada de la persona */ }
    try {
      d.p = 'web';
      var t = JSON.stringify(d);
      if (navigator.sendBeacon && navigator.sendBeacon('/api/uso', new Blob([t], { type: 'text/plain' }))) return;
      fetch('/api/uso', { method: 'POST', body: t, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(function () {});
    } catch (e) { /* contar nunca puede romper nada */ }
  }
  mandar({ e: 'pagina', h: pagina });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="https://wa.me/"]');
    if (a) mandar({ e: 'accion', a: 'wa-' + pagina });
  });
})();
