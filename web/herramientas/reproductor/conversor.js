/* Reproductor · motor de conversión (FFmpeg en WebAssembly), en un worker para no trabar la pantalla.
   Se carga recién cuando hace falta: un formato que el teléfono no reproduce, o exportar a WAV/MP3.
   El .wasm viene partido en 4 pedazos (Netlify sirve mejor archivos de menos de 10 MB) y acá se junta. */
'use strict';
var BASE = '../assets/vendor/ffmpeg-0.12.10/';
importScripts(BASE + 'ffmpeg-core.js');
var core = null, log = [];

function bajarWasm() {
  return Promise.all([1, 2, 3, 4].map(function (i) {
    return fetch(BASE + 'ffmpeg-core.wasm.' + i).then(function (r) {
      if (!r.ok) throw new Error('pedazo ' + i);
      return r.arrayBuffer();
    });
  })).then(function (partes) {
    var total = partes.reduce(function (s, p) { return s + p.byteLength; }, 0);
    var u = new Uint8Array(total), o = 0;
    partes.forEach(function (p) { u.set(new Uint8Array(p), o); o += p.byteLength; });
    return u.buffer;
  });
}

function preparar() {
  if (core) return Promise.resolve(core);
  return bajarWasm().then(function (wasm) {
    return createFFmpegCore({ wasmBinary: wasm, locateFile: function (p) { return BASE + p; } });
  }).then(function (c) {
    c.setLogger(function (m) { if (log.length < 400) log.push(m.message); });
    core = c;
    return c;
  });
}

function borrar(c, f) { try { c.FS.unlink(f); } catch (e) { /* nada */ } }

self.onmessage = function (e) {
  var d = e.data || {}, id = d.id;
  if (!(d.buf instanceof ArrayBuffer)) { self.postMessage({ id: id, ok: false, err: 'datos' }); return; }
  preparar().then(function (c) {
    log = [];
    c.FS.writeFile('in', new Uint8Array(d.buf));
    if (d.op === 'info') {
      c.exec('-hide_banner', '-i', 'in');
      borrar(c, 'in');
      self.postMessage({ id: id, ok: true, log: log.join('\n') });
      return;
    }
    var out = d.fmt === 'mp3' ? 'out.mp3' : 'out.wav';
    var args = d.fmt === 'mp3'
      ? ['-i', 'in', '-vn', '-map', '0:a:0', '-c:a', 'libmp3lame', '-q:a', '2', out]
      : ['-i', 'in', '-vn', '-map', '0:a:0', '-c:a', 'pcm_s16le', '-f', 'wav', out];
    var rc = c.exec.apply(c, ['-hide_banner', '-nostdin', '-y'].concat(args));
    borrar(c, 'in');
    var datos = null;
    try { datos = c.FS.readFile(out); } catch (x) { /* nada */ }
    borrar(c, out);
    if (rc !== 0 || !datos || datos.length < 64) { self.postMessage({ id: id, ok: false, log: log.slice(-30).join('\n') }); return; }
    var ab = datos.buffer.slice(datos.byteOffset, datos.byteOffset + datos.length);
    self.postMessage({ id: id, ok: true, out: ab, log: log.join('\n') }, [ab]);
  }).catch(function (err) {
    core = null;   // si se quedó sin memoria, se rearma la próxima vez
    self.postMessage({ id: id, ok: false, err: String((err && err.message) || err).slice(0, 200), dead: true });
  });
};
