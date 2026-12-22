/* La barra para escuchar adentro del portal (las notas y la aprobación van en notas.js). Un solo archivo a la vez: <audio> para los temas (sigue con la pantalla
   apagada) y <video> para los videos. window.PortalEscuchar = { tocar({ id, url, titulo, info, link, video }), cerrar(), tiempo(), duracion(), ir(s) } */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var audio = new Audio(), video = $('rpVideo'), medio = null, actual = null, arrastra = false, durAntes = 0;
  audio.preload = 'auto';
  var PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>', PAUSA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
  function reloj(s) { if (!isFinite(s) || s < 0) s = 0; s = Math.floor(s); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x; }

  function pintar() {
    var suena = !!medio && !medio.paused && !medio.ended && !medio.error;
    $('rpPlay').innerHTML = suena ? PAUSA : PLAY;
    $('rpPlay').setAttribute('aria-label', suena ? 'Pausar' : 'Reproducir');
    document.querySelectorAll('[data-oir]').forEach(function (b) {
      if (actual && b.getAttribute('data-oir') === actual.id) b.setAttribute('data-suena', suena ? '1' : '0'); else b.removeAttribute('data-suena');
    });
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = !medio ? 'none' : suena ? 'playing' : 'paused';
  }
  function posicion() {
    if (!medio) return;
    var d = medio.duration, p = arrastra && isFinite(d) ? $('rpPos').value / 1000 * d : medio.currentTime;
    $('rpVa').textContent = reloj(p); $('rpDura').textContent = reloj(d);
    if (!arrastra) $('rpPos').value = isFinite(d) && d ? Math.round(p / d * 1000) : 0;
    if (d !== durAntes) { durAntes = d; if (window.PortalNotas) window.PortalNotas.marcas(); }
    $('rpPos').setAttribute('aria-valuetext', reloj(p) + ' de ' + reloj(d));
  }
  function carga(si) { if (si) $('rpPlay').setAttribute('data-carga', ''); else $('rpPlay').removeAttribute('data-carga'); }
  function info(t) { $('rpInfo').textContent = t || ''; }
  function fallo() {
    if (!actual) return;
    carga(false);
    info(navigator.onLine === false ? 'Sin conexión. ' : 'No se pudo reproducir acá. ');
    var a = document.createElement('a'); a.href = actual.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Abrir en Drive';
    $('rpInfo').appendChild(a); pintar();
  }
  function arrancar() {
    var este = actual, p = medio.play();
    if (p && p.catch) p.catch(function (e) { if (actual === este && e.name === 'NotAllowedError') { carga(false); pintar(); } });
  }
  function soltar(m) { m.pause(); m.removeAttribute('src'); m.load(); }

  [audio, video].forEach(function (m) {
    function si(fn) { return function () { if (m === medio) fn(); }; }
    m.addEventListener('play', si(pintar)); m.addEventListener('pause', si(pintar)); m.addEventListener('ended', si(pintar));
    m.addEventListener('timeupdate', si(posicion)); m.addEventListener('durationchange', si(posicion));
    m.addEventListener('waiting', si(function () { carga(true); }));
    m.addEventListener('playing', si(function () { carga(false); pintar(); })); m.addEventListener('canplay', si(function () { carga(false); }));
    m.addEventListener('error', si(fallo));
  });

  function alternar() {
    if (!medio) return;
    if (medio.error) { tocar(actual, true); return; }
    if (medio.paused) arrancar(); else medio.pause();
  }
  function saltar(s) { if (medio && isFinite(medio.duration)) { medio.currentTime = Math.max(0, Math.min(medio.duration, medio.currentTime + s)); posicion(); } }
  function tocar(x, denuevo) {
    if (!denuevo && actual && actual.id === x.id) return alternar();
    if (medio) { var viejo = medio; medio = null; soltar(viejo); }
    actual = x; medio = x.video ? video : audio; video.hidden = !x.video;
    $('rpTitulo').textContent = x.titulo; info(x.info); $('rp').hidden = false; document.documentElement.classList.add('pc-suena');
    carga(true); medio.src = x.url; posicion(); arrancar(); pintar();
    if ('mediaSession' in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: x.titulo, artist: x.info || '', album: 'Claraboya', artwork: [{ src: new URL('../img/app-512.png', location.href).href, sizes: '512x512', type: 'image/png' }] });
  }
  function cerrar() {
    if (medio) { var v = medio; medio = null; soltar(v); }
    actual = null; $('rp').hidden = true; video.hidden = true; document.documentElement.classList.remove('pc-suena'); pintar();
  }
  $('rpPlay').addEventListener('click', alternar);
  $('rpMenos').addEventListener('click', function () { saltar(-10); });
  $('rpMas').addEventListener('click', function () { saltar(10); });
  $('rpCerrar').addEventListener('click', cerrar);
  $('rpPos').addEventListener('input', function () { arrastra = true; posicion(); });
  $('rpPos').addEventListener('change', function () { if (medio && isFinite(medio.duration)) medio.currentTime = this.value / 1000 * medio.duration; arrastra = false; posicion(); });
  if ('mediaSession' in navigator) [['play', function () { if (medio && medio.paused) alternar(); }], ['pause', function () { if (medio) medio.pause(); }], ['seekbackward', function () { saltar(-10); }], ['seekforward', function () { saltar(10); }], ['seekto', function (d) { if (medio) medio.currentTime = d.seekTime; }]].forEach(function (a) {
    try { navigator.mediaSession.setActionHandler(a[0], a[1]); } catch (e) { /* no lo tiene */ }
  });
  window.PortalEscuchar = {
    tocar: tocar, cerrar: cerrar,
    tiempo: function () { return medio ? medio.currentTime || 0 : 0; },
    duracion: function () { return medio && isFinite(medio.duration) ? medio.duration : 0; },
    ir: function (s) { if (!medio) return; medio.currentTime = Math.max(0, s); if (medio.paused) arrancar(); posicion(); }
  };
})();
