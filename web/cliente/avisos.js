/* Notificaciones del portal.
   - Web (Android, compu, iPhone con la app agregada a inicio): Web Push; las muestra sw.js.
   - APK: la app pregunta cada una hora si hay avisos nuevos (plugin Reproductor, avisosActivar). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var IOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  var INSTALADA = (function () { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } })();
  var api, sesion, clave, alActivar, rep = null;
  function estado(t, boton, prueba) { $('cajaAvisos').hidden = false; $('avTexto').textContent = t; $('avBoton').hidden = !boton; if (boton) $('avBoton').textContent = boton; $('avProbar').hidden = !prueba; }
  function bytes(s) { var b = atob(s.replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function post(ruta, d) { return api(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }).then(function (r) { if (r.__status !== 200) throw new Error(r.error || 'No se pudo.'); return r; }); }
  var PRENDIDOS = 'Activadas: te avisamos cuando subimos algo nuevo, cuando te respondemos y en los días de pago.';
  var APAGADOS = 'Te avisamos en este equipo cuando subimos algo nuevo, cuando te respondemos y en los días de pago.';

  function suscripcion() { return navigator.serviceWorker.ready.then(function (r) { return r.pushManager.getSubscription(); }); }
  function pintar() {
    if (rep) return rep.avisosEstado().then(function (r) { estado(r.activo ? PRENDIDOS : APAGADOS, r.activo ? 'Desactivar' : 'Activar'); $('avBoton').setAttribute('data-on', r.activo ? '1' : ''); });
    if (Notification.permission === 'denied') { estado('Las notificaciones están bloqueadas para esta página. Se habilitan en los ajustes del navegador o del teléfono.'); return Promise.resolve(); }
    return suscripcion().then(function (s) { estado(s ? PRENDIDOS : APAGADOS, s ? 'Desactivar' : 'Activar', !!s); $('avBoton').setAttribute('data-on', s ? '1' : ''); });
  }
  function apagar() {
    if (rep) return rep.avisosApagar();
    return suscripcion().then(function (s) { return s && post('desuscribir', { endpoint: s.endpoint }).catch(function () { /* se borra sola */ }).then(function () { return s.unsubscribe(); }); });
  }
  function prender() {
    if (rep) return rep.pedirAvisos().then(function () { return rep.avisosActivar({ sesion: sesion() }); });
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') return;
      return navigator.serviceWorker.ready.then(function (r) { return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(clave) }); }).then(function (s) { return post('suscribir', { sub: s.toJSON() }); });
    });
  }
  $('avBoton').addEventListener('click', function () {
    var b = this; b.disabled = true;
    var on = b.getAttribute('data-on');
    (on ? apagar() : prender()).then(pintar).then(function () { if (!on && b.getAttribute('data-on')) alActivar(); }).catch(function () { estado('No se pudo activar. Probá de nuevo en un rato.', 'Activar'); }).then(function () { b.disabled = false; });
  });
  $('avProbar').addEventListener('click', function () {
    var b = this; b.disabled = true;
    post('probar', {}).then(function (r) { b.textContent = r.ok ? 'Te mandamos una' : 'No llegó: desactivala y volvé a activarla'; }, function () { b.textContent = 'No se pudo mandar'; }).then(function () { setTimeout(function () { b.disabled = false; b.textContent = 'Probar'; }, 4000); });
  });

  // tocaron una notificación con el portal abierto: se refresca, salvo que esté sonando algo
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {
    if (e.data && e.data.tipo === 'portal-novedad' && !document.documentElement.classList.contains('pc-suena')) location.reload();
  });

  window.PortalAvisos = {
    iniciar: function (o) {
      api = o.api; alActivar = o.alActivar; sesion = o.sesion; clave = o.vapid;
      var c = window.Capacitor; rep = o.nativo && c && c.Plugins && c.Plugins.Reproductor && c.Plugins.Reproductor.avisosEstado ? c.Plugins.Reproductor : null;
      if (o.nativo && !rep) { $('cajaAvisos').hidden = true; return; }
      if (rep) { rep.avisosEstado().then(function (r) { if (r.activo) return rep.avisosActivar({ sesion: sesion() }); }).then(pintar, function () { $('cajaAvisos').hidden = true; }); return; }
      if (IOS && !INSTALADA) { estado('En iPhone llegan con la app agregada a inicio: en Safari, tocá Compartir y «Agregar a inicio». Después entrá desde ahí y activalas.'); return; }
      if (!clave || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { $('cajaAvisos').hidden = true; return; }
      // si ya estaba activada, se renueva con quien entró ahora
      Promise.race([navigator.serviceWorker.ready, new Promise(function (ok) { setTimeout(ok, 8000); })]).then(function (r) {
        if (!r) { $('cajaAvisos').hidden = true; return; }
        return suscripcion().then(function (s) { if (s) return post('suscribir', { sub: s.toJSON() }); }).then(pintar, pintar);
      });
    },
    salir: function () { return (rep || ('serviceWorker' in navigator && 'PushManager' in window)) && api ? Promise.race([Promise.resolve().then(apagar), new Promise(function (ok) { setTimeout(ok, 2500); })]).catch(function () { /* igual se sale */ }) : Promise.resolve(); }
  };
})();
