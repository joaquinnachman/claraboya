/* La barra para escuchar adentro del portal (las notas y la aprobación van en notas.js). Un solo archivo a la vez: <audio> para los temas (sigue con la pantalla
   apagada) y <video> para los videos. Para comparar versiones hay un segundo <audio>: carga la otra en silencio, la pone en el mismo segundo y recién ahí cambia, sin corte.
   window.PortalEscuchar = { tocar({ id, url, titulo, info, link, video }), cerrar(), tiempo(), duracion(), ir(s), cambiar(x, volumen) } */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var audio = new Audio(), audio2 = new Audio(), video = $('rpVideo'), medio = null, actual = null, arrastra = false, durAntes = 0;
  audio.preload = audio2.preload = 'auto';
  var turno = 0;   // para descartar un cambio de versión si en el medio se tocó otra cosa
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
    if (d !== durAntes) { durAntes = d; if (window.PortalComparar && actual && isFinite(d)) window.PortalComparar.dura(actual.id, d); if (window.PortalNotas) window.PortalNotas.marcas(); }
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
  function soltar(m) { m.pause(); m.cual = null; m.volume = 1; m.muted = false; m.removeAttribute('src'); m.load(); }

  [audio, audio2, video].forEach(function (m) {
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
    turno++; medio = null; [audio, audio2, video].forEach(function (m) { if (m.cual) soltar(m); });
    actual = x; medio = x.video ? video : audio; medio.cual = x.id; video.hidden = !x.video;
    $('rpTitulo').textContent = x.titulo; info(x.info); $('rp').hidden = false; document.documentElement.classList.add('pc-suena');
    carga(true); medio.src = x.url; posicion(); arrancar(); pintar(); ficha(x);
  }
  function ficha(x) {
    if ('mediaSession' in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: x.titulo, artist: x.info || '', album: 'Claraboya', artwork: [{ src: new URL('../img/app-512.png', location.href).href, sizes: '512x512', type: 'image/png' }] });
  }
  /* Pasar a otra versión del mismo tema. La que suena sigue hasta que la nueva esté lista en el mismo segundo.
     volumen: promesa con el volumen de la nueva (o null). Devuelve 'ok', 'mal' (no abrió) o 'no' (se tocó otra cosa). */
  function cambiar(x, volumen) {
    if (!medio || medio === video) return Promise.resolve('no');
    var este = ++turno, viejo = medio, nuevo = medio === audio ? audio2 : audio, sonaba = !viejo.paused && !viejo.ended, vueltas = 0;
    return new Promise(function (fin) {
      var reloj = 0, oyen = [], listo = false;
      function oir(e, fn) { nuevo.addEventListener(e, fn); oyen.push([e, fn]); }
      function salir(r) {
        if (listo) return; listo = true;
        clearTimeout(reloj); oyen.forEach(function (o) { nuevo.removeEventListener(o[0], o[1]); });
        if (r !== 'ok' && este === turno) soltar(nuevo);
        fin(r);
      }
      function seguir() {
        if (este !== turno) return salir('no');
        if (listo) return;
        if (nuevo.readyState < 1 || nuevo.seeking) return;
        var meta = Math.min(viejo.currentTime, Math.max(0, nuevo.duration - 0.2)), lejos = Math.abs(nuevo.currentTime - meta);
        if (lejos > 0.06 && vueltas < 4) { nuevo.currentTime = meta + (sonaba && vueltas ? Math.min(0.4, lejos) : 0); vueltas++; return; }   // de la segunda vez en más, apunta un poco adelante: lo que tardó en llegar
        if (nuevo.readyState < 3) return;
        volumen.then(function (v) {
          if (listo) return;
          if (este !== turno) return salir('no');
          nuevo.volume = v || 1; nuevo.muted = false; viejo.pause();
          if (!sonaba) { nuevo.pause(); nuevo.currentTime = Math.min(viejo.currentTime, nuevo.duration || 0); }
          actual = x; medio = nuevo; durAntes = 0;
          $('rpTitulo').textContent = x.titulo_; info(x.info); carga(false); posicion(); pintar(); ficha({ titulo: x.titulo_, info: x.info });
          salir('ok');
        });
      }
      ['loadedmetadata', 'seeked', 'canplay', 'playing', 'timeupdate'].forEach(function (e) { oir(e, seguir); });
      oir('error', function () { salir(este === turno ? 'mal' : 'no'); });
      reloj = setTimeout(function () { salir(este === turno ? 'mal' : 'no'); }, 20000);
      nuevo.muted = true;
      if (nuevo.cual !== x.id || nuevo.error) { nuevo.cual = x.id; nuevo.src = x.url; }
      var p = nuevo.play(); if (p && p.catch) p.catch(function () { /* lo resuelve el error o el tiempo */ });   // en silencio, y dentro del toque: si no, el iPhone no carga nada
      seguir();
    });
  }
  function cerrar() {
    turno++; medio = null; [audio, audio2, video].forEach(function (m) { if (m.cual) soltar(m); }); if (window.PortalComparar) window.PortalComparar.cerrar();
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
    tocar: tocar, cerrar: cerrar, cambiar: cambiar,
    volumen: function (v) { if (medio) medio.volume = v; }, volumenOtro: function (v) { (medio === audio ? audio2 : audio).volume = v; }, otra: function () { return (medio === audio ? audio2 : audio).cual; },
    tiempo: function () { return medio ? medio.currentTime || 0 : 0; },
    duracion: function () { return medio && isFinite(medio.duration) ? medio.duration : 0; },
    ir: function (s) { if (!medio) return; medio.currentTime = Math.max(0, s); if (medio.paused) arrancar(); posicion(); }
  };
})();
