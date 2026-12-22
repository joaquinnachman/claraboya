/* Lo que ve quien recibe el link de un tema: el nombre y un reproductor. El link va después del «#», así no queda en registros ni en «referer». */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, a = new Audio(), arrastra = false;
  var PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>', PAUSA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
  function reloj(s) { s = isFinite(s) && s > 0 ? Math.floor(s) : 0; return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function fin(t, p) { a.pause(); $('titulo').textContent = t; $('info').textContent = p; $('control').hidden = true; $('vence').textContent = ''; }
  function pintar() { var s = !a.paused && !a.ended; $('play').innerHTML = s ? PAUSA : PLAY; $('play').setAttribute('aria-label', s ? 'Pausar' : 'Reproducir'); }
  function posicion() {
    var d = a.duration, p = arrastra && isFinite(d) ? $('pos').value / 1000 * d : a.currentTime;
    $('va').textContent = reloj(p); $('dura').textContent = reloj(d);
    if (!arrastra) $('pos').value = isFinite(d) && d ? Math.round(p / d * 1000) : 0;
    $('pos').setAttribute('aria-valuetext', reloj(p) + ' de ' + reloj(d));
  }
  function buscar() {
    var token = location.hash.slice(1);
    if (!/^[\w-]{22}$/.test(token)) return fin('Falta el link', 'Abrí el link completo que te pasaron.');
    fetch('/api/portal/mostrar?l=' + token, { cache: 'no-store' }).then(function (r) { return r.json().then(function (d) {
      if (r.status === 404) return fin('Este link ya no está disponible', 'Venció o lo cortaron. Pedile uno nuevo a quien te lo pasó.');
      if (r.status !== 200) throw new Error();
      $('titulo').textContent = d.titulo; $('info').textContent = d.artista; document.title = d.titulo + ' · ' + d.artista;
      $('vence').textContent = 'Disponible hasta el ' + new Date(d.vence).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' }) + '.';
      a.preload = 'metadata'; a.src = '/api/portal-audio?l=' + token; $('control').hidden = false; pintar();
      if ('mediaSession' in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: d.titulo, artist: d.artista });
    }); }).catch(function () { fin('No se pudo abrir', 'Revisá tu conexión y probá de nuevo.'); });
  }
  ['play', 'pause', 'ended'].forEach(function (e) { a.addEventListener(e, pintar); });
  a.addEventListener('timeupdate', posicion); a.addEventListener('durationchange', posicion);
  a.addEventListener('waiting', function () { $('play').setAttribute('data-carga', ''); });
  ['playing', 'canplay', 'pause'].forEach(function (e) { a.addEventListener(e, function () { $('play').removeAttribute('data-carga'); }); });
  a.addEventListener('error', function () { $('aviso').hidden = false; $('aviso').textContent = 'No se pudo reproducir. Puede que el link ya no esté disponible.'; pintar(); });
  $('play').addEventListener('click', function () { if (a.paused) { $('aviso').hidden = true; if (a.error) a.load(); a.play().catch(function () { pintar(); }); } else a.pause(); });
  $('pos').addEventListener('input', function () { arrastra = true; posicion(); });
  $('pos').addEventListener('change', function () { if (isFinite(a.duration)) a.currentTime = this.value / 1000 * a.duration; arrastra = false; posicion(); });
  window.addEventListener('hashchange', function () { location.reload(); });
  buscar();
})();
