/* Comparar versiones: pasar de una mezcla a otra del mismo tema en el mismo segundo y al mismo volumen.
   El cambio lo hace escuchar.js; acá están los botones y la medición del volumen: se bajan unos pedacitos de cada archivo
   repartidos por el tema (nunca el archivo entero), se mide su energía con el filtro K (el de los LUFS) y se baja la que suena más fuerte.
   window.PortalComparar = { mostrar(x, versiones), cerrar() }   versiones: [{ id, url, titulo, tam, ... }] la más nueva primero */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var versiones = [], actual = null, parejo = true, medidas = {}, cambiando = null, abierto = false;
  var CON_VOLUMEN = (function () { var a = new Audio(); try { a.volume = 0.5; } catch (e) { return false; } return a.volume === 0.5; })();   // en iPhone el volumen lo maneja solo el teléfono

  /* ---------- medir ---------- */
  var AC = window.OfflineAudioContext || window.webkitOfflineAudioContext, PUNTOS = [0.18, 0.34, 0.5, 0.66, 0.82];
  function pedir(url, a, z) {
    return fetch(url, { headers: { Range: 'bytes=' + a + '-' + z } }).then(function (r) {
      if (r.status !== 206) throw new Error(r.status);
      var total = +((/\/(\d+)$/.exec(r.headers.get('Content-Range') || '') || [])[1] || 0);
      return r.arrayBuffer().then(function (b) { return { b: b, total: total }; });
    });
  }
  // el encabezado de un WAV: dónde empieza el sonido y cómo está escrito
  function cabeceraWav(b) {
    var v = new DataView(b), t = function (o) { return String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3)); };
    if (b.byteLength < 44 || t(0) !== 'RIFF' || t(8) !== 'WAVE') return null;
    var o = 12, f = null;
    while (o + 8 <= b.byteLength) {
      var id = t(o), n = v.getUint32(o + 4, true);
      if (id === 'fmt ') { f = { tipo: v.getUint16(o + 8, true), canales: v.getUint16(o + 10, true), hz: v.getUint32(o + 12, true), bloque: v.getUint16(o + 20, true), bits: v.getUint16(o + 22, true) }; if (f.tipo === 0xFFFE && n >= 26) f.tipo = v.getUint16(o + 32, true); }
      if (id === 'data') { if (!f || !f.bloque) return null; f.desde = o + 8; f.largo = n; return f; }
      o += 8 + n + (n % 2);
    }
    return null;
  }
  function wavABuffer(b, f) {
    var cuadros = Math.floor(b.byteLength / f.bloque), bytes = f.bits / 8, v = new DataView(b), ctx = new AC(1, 1, 44100), r = ctx.createBuffer(f.canales, cuadros, f.hz);
    for (var c = 0; c < f.canales; c++) {
      var d = r.getChannelData(c);
      for (var i = 0; i < cuadros; i++) {
        var o = i * f.bloque + c * bytes;
        d[i] = f.tipo === 3 ? (bytes === 8 ? v.getFloat64(o, true) : v.getFloat32(o, true)) : bytes === 2 ? v.getInt16(o, true) / 32768 : bytes === 3 ? ((v.getUint8(o) | v.getUint8(o + 1) << 8 | v.getInt8(o + 2) << 16) / 8388608) : v.getInt32(o, true) / 2147483648;
      }
    }
    return r;
  }
  function decodificar(b) { return new Promise(function (ok, no) { var c = new AC(1, 1, 44100), p = c.decodeAudioData(b, ok, no); if (p && p.catch) p.catch(no); }); }
  function energia(buf) {
    var ctx = new AC(buf.numberOfChannels, buf.length, buf.sampleRate), s = ctx.createBufferSource(), a = ctx.createBiquadFilter(), h = ctx.createBiquadFilter();
    a.type = 'highshelf'; a.frequency.value = 1500; a.gain.value = 4; h.type = 'highpass'; h.frequency.value = 38; h.Q.value = 0.5;
    s.buffer = buf; s.connect(a); a.connect(h); h.connect(ctx.destination); s.start();
    return new Promise(function (ok, no) { ctx.oncomplete = function (e) { ok(e.renderedBuffer); }; var p = ctx.startRendering(); if (p && p.then) p.then(ok, no); }).then(function (r) {
      var t = 0;
      for (var c = 0; c < r.numberOfChannels; c++) { var d = r.getChannelData(c); for (var i = 0; i < d.length; i++) t += d[i] * d[i]; }
      return t / r.length * (r.numberOfChannels === 1 ? 2 : 1);   // un mono suena por los dos parlantes
    });
  }
  function medir(x) {
    if (medidas[x.id]) return medidas[x.id];
    var p = !AC ? Promise.resolve(null) : pedir(x.url, 0, 65535).then(function (ini) {
      var w = cabeceraWav(ini.b), mp3 = !w && /\.mp3$/i.test(x.nombre), desde = w ? w.desde : 0, largo = w ? Math.min(w.largo || Infinity, ini.total - w.desde) : ini.total;
      if (!w && !mp3) return null;   // de los demás formatos no se puede leer un pedazo suelto
      var trozo = w ? w.hz * w.bloque * 2 : 90000;
      if (largo < trozo * 2) return null;
      return Promise.all(PUNTOS.map(function (q) {
        var a = Math.floor((largo - trozo) * q); if (w) a -= a % w.bloque;
        return pedir(x.url, desde + a, desde + a + trozo - 1).then(function (r) { return w ? wavABuffer(r.b, w) : decodificar(r.b); }).then(energia);
      })).then(function (e) { var m = e.reduce(function (s, y) { return s + y; }, 0) / e.length; return m > 1e-9 ? 10 * Math.log10(m) : null; });
    }).catch(function () { delete medidas[x.id]; return null; });
    return (medidas[x.id] = p);
  }
  // cuánto bajar cada una de las dos: la más suave queda como está
  function volumenes(a, b) {
    if (!parejo || !CON_VOLUMEN) return Promise.resolve([1, 1]);
    return Promise.all([medir(a), medir(b)]).then(function (m) {
      if (m[0] === null || m[1] === null) return null;
      var piso = Math.min(m[0], m[1]), v = function (x) { return Math.max(0.1, Math.min(1, Math.pow(10, (piso - x) / 20))); };
      return [v(m[0]), v(m[1])];
    });
  }

  /* ---------- botones ---------- */
  function nota(t) { $('cmNota').textContent = t || ''; $('cmNota').hidden = !t; }
  function pintar() {
    var hay = versiones.length > 1;
    $('cmVer').hidden = !hay; $('cmVer').setAttribute('aria-expanded', String(hay && abierto)); $('cm').hidden = !hay || !abierto;
    if (!hay || !abierto) return;
    $('cmLista').innerHTML = '';
    versiones.forEach(function (x) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nt__b cm__v'; b.textContent = x.titulo;
      b.setAttribute('aria-pressed', String(!!actual && x.id === actual.id)); if (cambiando === x.id) b.setAttribute('data-carga', '');
      b.addEventListener('click', function () { elegir(x); }); $('cmLista').appendChild(b);
    });
    $('cmParejo').parentNode.hidden = !CON_VOLUMEN;
  }
  function aviso(a, b, vol) {
    var d = Math.abs((a.dura || 0) - (b.dura || 0));
    nota([!CON_VOLUMEN ? 'En iPhone cada versión suena con su propio volumen: que una suene más fuerte no quiere decir que esté mejor.' : parejo && !vol ? 'No pudimos emparejar el volumen de estas dos.' : '',
      a.dura && b.dura && d > 1.5 ? 'No duran lo mismo: puede que no caigan justo en el mismo lugar.' : ''].filter(Boolean).join(' '));
  }
  function elegir(x) {
    if (!actual || x.id === actual.id || cambiando) return;
    var viejo = actual; cambiando = x.id; nota(''); pintar();
    var E = window.PortalEscuchar, vols = volumenes(viejo, x);
    E.cambiar(x, Promise.race([vols.then(function (v) { return v && v[1]; }), new Promise(function (ok) { setTimeout(ok, 6000); })])).then(function (r) {
      cambiando = null;
      if (r === 'ok') { actual = x; x.alElegir(); vols.then(function (v) { if (actual === x) { E.volumenOtro(v ? v[0] : 1); E.volumen(v ? v[1] : 1); aviso(viejo, x, v); } }); }
      else if (r === 'mal') nota('No se pudo abrir esa versión. Sigue sonando la anterior.');
      pintar();
    });
  }
  $('cmVer').addEventListener('click', function () { abierto = !abierto; nota(''); pintar(); if (abierto && parejo && CON_VOLUMEN) versiones.slice(0, 3).concat(actual).forEach(medir); });
  $('cmParejo').addEventListener('change', function () {
    parejo = this.checked;
    var E = window.PortalEscuchar; if (!parejo) { E.volumen(1); E.volumenOtro(1); nota(''); return; }
    var otra = versiones.filter(function (v) { return v.id !== actual.id && v.id === E.otra(); })[0];
    if (otra) volumenes(otra, actual).then(function (v) { if (v) { E.volumenOtro(v[0]); E.volumen(v[1]); } });
  });
  window.PortalComparar = {
    mostrar: function (x, l) { if (cambiando) return; if (versiones !== l) { versiones = l; abierto = false; } actual = l.filter(function (v) { return v.id === x.id; })[0] || null; if (!actual) versiones = []; nota(''); pintar(); },
    dura: function (id, s) { versiones.forEach(function (v) { if (v.id === id && s) v.dura = s; }); },
    cerrar: function () { versiones = []; actual = null; cambiando = null; abierto = false; pintar(); }
  };
})();
