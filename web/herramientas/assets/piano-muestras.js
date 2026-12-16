/* Piano grabado: lo usan el Piano (y su Calentar la voz) y Entrenamiento de oído.
   Las notas salen de assets/piano/<piano>/ (p.mp3 y f.mp3: cada nota tocada suave y fuerte, una atrás de otra;
   muestras.json dice dónde empieza cada una). Hay una nota grabada cada tres semitonos: las del medio se afinan
   corriendo la velocidad, y la intensidad mezcla la toma suave con la fuerte.
   Mientras carga (o si no se pudo), las páginas siguen con su sonido de siempre. Lo arma scripts/piano-muestras.py. */
(function () {
  'use strict';
  var PIANO = 'salamander';
  var script = document.currentScript;
  var BASE = (script && script.src ? script.src.replace(/[^/]*$/, '') : '../assets/') + 'piano/';
  var bancos = [];   // uno por contexto de audio

  function cargar(ctx, cual) {
    cual = cual || PIANO;
    for (var i = 0; i < bancos.length; i++) if (bancos[i].ctx === ctx && bancos[i].cual === cual) return bancos[i].promesa;
    var b = { ctx: ctx, cual: cual, listo: null };
    var dir = BASE + cual + '/';
    function bajar(nombre) {
      return fetch(dir + nombre).then(function (r) { if (!r.ok) throw new Error('sin ' + nombre); return r.arrayBuffer(); })
        .then(function (data) {
          return new Promise(function (ok, mal) { var p = ctx.decodeAudioData(data, ok, mal); if (p && p.then) p.then(ok, mal); });
        });
    }
    b.promesa = fetch(dir + 'muestras.json').then(function (r) { if (!r.ok) throw new Error('sin mapa'); return r.json(); })
      .then(function (mapa) {
        // primero la toma suave: con esa ya se puede tocar; la fuerte llega después
        return bajar('p.mp3').then(function (p) {
          b.listo = { mapa: mapa, p: p, f: null };
          bajar('f.mp3').then(function (f) { b.listo.f = f; }).catch(function () { /* queda solo la suave */ });
          return b.listo;
        });
      })
      .catch(function () { return null; });
    bancos.push(b);
    return b.promesa;
  }
  function listo(ctx, cual) {
    cual = cual || PIANO;
    for (var i = 0; i < bancos.length; i++) if (bancos[i].ctx === ctx && bancos[i].cual === cual) return bancos[i].listo;
    return null;
  }

  /* Una nota. Devuelve las fuentes (para pararlas), los nodos (para desarmarlos) y cuándo termina sola, o null si
     el banco todavía no está. vel: 0 a 1 (en la app llega entre 0,5 y 1). */
  function voz(ctx, banco, m, vel, t, destino) {
    if (!banco) return null;
    var notas = banco.mapa.notas, n = notas[0];
    for (var i = 1; i < notas.length; i++) if (Math.abs(notas[i].m - m) < Math.abs(n.m - m)) n = notas[i];
    var rate = Math.pow(2, (m - n.m) / 12);
    var fuerte = banco.f ? Math.max(0, Math.min(1, (vel - 0.55) / 0.4)) : 0;
    var nivel = 0.55 + 0.45 * vel;
    var fuentes = [], nodos = [];
    [['p', Math.cos(fuerte * Math.PI / 2)], ['f', Math.sin(fuerte * Math.PI / 2)]].forEach(function (c) {
      if (c[1] < 0.02 || !banco[c[0]]) return;
      var s = ctx.createBufferSource(); s.buffer = banco[c[0]]; s.playbackRate.value = rate;
      var g = ctx.createGain(); g.gain.value = c[1] * nivel;
      s.connect(g); g.connect(destino);
      s.start(t, n.ini[c[0]], n.dur);
      fuentes.push(s); nodos.push(s, g);
    });
    return { fuentes: fuentes, nodos: nodos, fin: t + n.dur / rate };
  }

  window.CBPiano = { cargar: cargar, listo: listo, voz: voz };
})();
