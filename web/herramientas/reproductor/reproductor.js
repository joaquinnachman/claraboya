/* 13 · Reproductor — abre cualquier audio: los de WhatsApp, WAV de todo tipo, MP3, M4A, FLAC, AIFF, WMA, AMR…
   El formato se reconoce por el contenido del archivo, no por la extensión.
   Cómo suena:
   - En la app de Android, primero con el reproductor de Android (lee del disco, sigue sonando con la pantalla
     apagada y aunque cambies de herramienta). Si Android no lo entiende, lo reproduce la página.
   - En la página: directo si el navegador lo entiende; si no, lo convierte a WAV con FFmpeg (conversor.js).
   La parte Android está en app/reproductor (plugin "Reproductor"). */
(function () {
  'use strict';

  var MB = 1024 * 1024;
  var MAX_ENTERO = 150 * MB;   // más que esto no se carga en la página
  var VELOCIDADES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  var VOLUMENES = [1, 1.5, 2, 3];
  var cap = window.Capacitor;
  var R = (cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.Reproductor) || null;
  var CB = window.CB || { toast: function () {}, draft: function () { return null; }, confirm: function () { return Promise.resolve(true); } };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  var IC = {
    play: '<path d="M8 5v14l11-7z"/>',
    pausa: '<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>',
    sig: '<path d="M6 18l8.5-6L6 6v12zM16 6h2v12h-2z"/>',
    ant: '<path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/>',
    atras: '<path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/><text x="12" y="16.3" font-size="6.6" font-weight="700" text-anchor="middle" font-family="sans-serif">10</text>',
    adel: '<path d="M18 13c0 3.31-2.69 6-6 6s-6-2.69-6-6 2.69-6 6-6v4l5-5-5-5v4c-4.42 0-8 3.58-8 8s3.58 8 8 8 8-3.58 8-8h-2z"/><text x="12" y="16.3" font-size="6.6" font-weight="700" text-anchor="middle" font-family="sans-serif">10</text>',
    mas: '<path d="M12 8a2 2 0 110-4 2 2 0 010 4zm0 6a2 2 0 110-4 2 2 0 010 4zm0 6a2 2 0 110-4 2 2 0 010 4z"/>'
  };
  function icono(btn, n) { btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>'; }

  /* ---------- estado guardado ---------- */
  var DEF = { schema: 1, cola: [], idx: -1, pos: 0, vel: 1, vol: 1, rep: 'no', autoplay: true, pestana: 'cola', orden: 'rec' };
  function str(v, n) { return typeof v === 'string' ? v.slice(0, n) : ''; }
  function num(v) { return typeof v === 'number' && isFinite(v) && v >= 0 ? v : 0; }
  function limpiarItem(it) {
    if (!it || typeof it.src !== 'string' || it.src.length > 4096 || !/^(rec|uri|tmp|web):/.test(it.src)) return null;
    return { src: it.src, name: str(it.name, 200) || 'audio', size: num(it.size), sub: str(it.sub, 200) };
  }
  function limpiarEstado(o) {
    var s = JSON.parse(JSON.stringify(DEF));
    if (!o || typeof o !== 'object') return s;
    s.cola = Array.isArray(o.cola) ? o.cola.slice(0, 5000).map(limpiarItem).filter(function (x) { return x && x.src.indexOf('web:') !== 0; }) : [];
    s.idx = Number.isInteger(o.idx) && o.idx >= -1 && o.idx < s.cola.length ? o.idx : (s.cola.length ? 0 : -1);
    s.pos = num(o.pos);
    s.vel = VELOCIDADES.indexOf(o.vel) >= 0 ? o.vel : 1;
    s.vol = VOLUMENES.indexOf(o.vol) >= 0 ? o.vol : 1;
    s.rep = ['no', 'todas', 'una'].indexOf(o.rep) >= 0 ? o.rep : 'no';
    s.autoplay = o.autoplay !== false;
    s.pestana = ['cola', 'rec', 'lib', 'dir'].indexOf(o.pestana) >= 0 ? o.pestana : 'cola';
    s.orden = o.orden === 'az' ? 'az' : 'rec';
    return s;
  }
  var S = limpiarEstado(CB.draft('estado'));
  if (!R && S.pestana !== 'cola') S.pestana = 'cola';
  var guardarT = 0;
  function guardar() {
    clearTimeout(guardarT);
    guardarT = setTimeout(guardarYa, 300);
  }
  function guardarYa() {
    clearTimeout(guardarT);
    {
      var copia = JSON.parse(JSON.stringify(S));
      // lo abierto en el navegador no se puede volver a leer después: no se guarda
      var actual = copia.cola[copia.idx];
      copia.cola = copia.cola.filter(function (x) { return x.src.indexOf('web:') !== 0; });
      copia.idx = actual ? copia.cola.findIndex(function (x) { return x.src === actual.src; }) : -1;
      if (copia.idx < 0) { copia.idx = copia.cola.length ? 0 : -1; copia.pos = 0; }
      CB.draft('estado', copia);
    }
  }

  /* ---------- utilidades ---------- */
  function fmtT(s, redondo) {
    if (!isFinite(s) || s < 0) s = 0;
    s = redondo ? Math.round(s) : Math.floor(s);
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
  }
  function fmtTam(b) {
    if (!b) return '';
    if (b < MB) return Math.max(1, Math.round(b / 1024)) + ' KB';
    return (b / MB).toFixed(b < 10 * MB ? 1 : 0).replace('.', ',') + ' MB';
  }
  function khz(sr) { return String(sr / 1000).replace('.', ',') + ' kHz'; }
  function canales(c) { return c === 1 ? 'mono' : c === 2 ? 'estéreo' : c + ' canales'; }
  function ext(n) { var m = /\.([a-z0-9]{1,5})$/i.exec(n || ''); return m ? m[1].toUpperCase() : '♪'; }
  function base(n) { return (n || 'audio').replace(/\.[a-z0-9]{1,5}$/i, '') || 'audio'; }
  function mimePorNombre(n) {
    var m = { wav: 'audio/wav', mp3: 'audio/mpeg', opus: 'audio/ogg', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac',
      flac: 'audio/flac', amr: 'audio/amr', '3gp': 'audio/3gpp', wma: 'audio/x-ms-wma', aif: 'audio/aiff', aiff: 'audio/aiff', webm: 'audio/webm' };
    return m[ext(n).toLowerCase()] || 'application/octet-stream';
  }
  function b64aU8(b64) {
    var bin = atob(b64 || ''), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function blobAB64(b) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result).split(',')[1] || ''); };
      fr.onerror = rej;
      fr.readAsDataURL(b);
    });
  }
  function toast(m, error) { CB.toast(m, !!error); }
  function fecha(ms) {
    if (!ms) return '';
    var d = new Date(ms), hoy = new Date();
    var hm = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    if (d.toDateString() === hoy.toDateString()) return 'hoy ' + hm;
    var ay = new Date(hoy); ay.setDate(hoy.getDate() - 1);
    if (d.toDateString() === ay.toDateString()) return 'ayer ' + hm;
    return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }) + ' ' + hm;
  }
  var ocupadoT = 0;
  function ocupado(m) {
    $('rpBusyTxt').textContent = m;
    $('rpBusy').hidden = false;
    clearTimeout(ocupadoT);
    ocupadoT = setTimeout(libre, 120000);
  }
  function libre() { $('rpBusy').hidden = true; clearTimeout(ocupadoT); }

  /* ---------- diagnóstico ---------- */
  var LOG = [];
  function dlog(m) {
    var d = new Date();
    LOG.push(d.toTimeString().slice(0, 8) + ' ' + m);
    if (LOG.length > 150) LOG.shift();
  }

  /* ---------- reconocer el formato por el contenido ----------
     web: el navegador lo reproduce (true / false / undefined = probar)
     andr: el reproductor de Android lo reproduce (false = ni probar) */
  var WAV_TAGS = { 1: 'PCM', 3: 'PCM flotante', 6: 'A-law', 7: 'µ-law', 2: 'MS ADPCM', 0x11: 'IMA ADPCM', 0x31: 'GSM 6.10',
    0x55: 'MP3', 0x50: 'MPEG', 0x40: 'G.721', 0x45: 'G.726', 0x64: 'G.726', 0x161: 'WMA', 0x22: 'TrueSpeech', 0x14: 'G.723' };
  function sniff(u8) {
    var n = u8.length;
    function s(o, l) { return o + l <= n ? String.fromCharCode.apply(null, u8.subarray(o, o + l)) : ''; }
    function u16(o) { return u8[o] | (u8[o + 1] << 8); }
    function u32(o) { return (u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16) | (u8[o + 3] << 24)) >>> 0; }
    function b16(o) { return (u8[o] << 8) | u8[o + 1]; }
    function r(fmt, detalle, mime, web, andr, no) { return { fmt: fmt, detalle: detalle || '', mime: mime || 'application/octet-stream', web: web, andr: andr, no: no }; }
    var h4 = s(0, 4);
    if ((h4 === 'RIFF' || h4 === 'RF64') && s(8, 4) === 'WAVE') {
      var p = 12, f = null, dataOff = 0;
      while (p + 8 <= n) {
        var id = s(p, 4), sz = u32(p + 4);
        if (id === 'fmt ' && p + 24 <= n) {
          var tag = u16(p + 8);
          if (tag === 0xFFFE && p + 34 <= n) tag = u16(p + 32);
          f = { tag: tag, ch: u16(p + 10), sr: u32(p + 12), bits: u16(p + 22), align: u16(p + 20) };
        }
        if (id === 'data') { dataOff = p + 8; break; }
        if (sz > 0x7fffffff) break;
        p += 8 + sz + (sz & 1);
      }
      if (!f) return r('WAV', '', 'audio/wav');
      var nom = WAV_TAGS[f.tag] || ('códec 0x' + f.tag.toString(16));
      var o = r('WAV', nom + ((f.tag === 1 || f.tag === 3) ? ' ' + f.bits + '-bit' : '') + ' · ' + khz(f.sr) + ' · ' + canales(f.ch), 'audio/wav',
        f.tag === 1 || f.tag === 6 || f.tag === 7 || f.tag === 0x55 || (f.tag === 3 && f.bits === 32),
        (f.tag === 1 || f.tag === 3 || f.tag === 6 || f.tag === 7) ? undefined : false);
      o.wav = Object.assign({ dataOff: dataOff }, f);
      return o;
    }
    if (h4 === 'FORM' && (s(8, 4) === 'AIFF' || s(8, 4) === 'AIFC')) {
      var q = 12, d = '';
      while (q + 8 <= n) {
        var cid = s(q, 4), csz = ((u8[q + 4] << 24) | (u8[q + 5] << 16) | (u8[q + 6] << 8) | u8[q + 7]) >>> 0;
        if (cid === 'COMM' && q + 26 <= n) {
          var ex = (b16(q + 16) & 0x7fff) - 16383;
          var man = ((u8[q + 18] << 24) | (u8[q + 19] << 16) | (u8[q + 20] << 8) | u8[q + 21]) >>> 0;
          var sr = Math.round(man * Math.pow(2, ex - 31));
          d = 'PCM ' + b16(q + 14) + '-bit · ' + (sr > 0 && sr < 1e6 ? khz(sr) + ' · ' : '') + canales(b16(q + 8));
          break;
        }
        q += 8 + csz + (csz & 1);
      }
      return r('AIFF', d, 'audio/aiff', false, false);
    }
    if (h4 === 'OggS') {
      if (s(28, 8) === 'OpusHead') return r('Opus', canales(u8[37]) + ' · como las notas de voz de WhatsApp', 'audio/ogg', true);
      if (s(29, 6) === 'vorbis') return r('Ogg Vorbis', '', 'audio/ogg', true);
      if (s(29, 4) === 'FLAC') return r('FLAC (Ogg)', '', 'audio/ogg', true);
      if (s(28, 8) === 'Speex   ') return r('Speex', '', 'audio/ogg', false, false);
      return r('Ogg', '', 'audio/ogg');
    }
    if (h4 === 'fLaC' && n >= 22) {
      var fsr = (u8[18] << 12) | (u8[19] << 4) | (u8[20] >> 4);
      return r('FLAC', ((((u8[20] & 1) << 4) | (u8[21] >> 4)) + 1) + '-bit · ' + khz(fsr) + ' · ' + canales(((u8[20] >> 1) & 7) + 1), 'audio/flac', true);
    }
    if (s(0, 3) === 'ID3') return r('MP3', '', 'audio/mpeg');
    if (u8[0] === 0xFF && (u8[1] & 0xE0) === 0xE0) {
      var capa = (u8[1] >> 1) & 3;
      if (capa === 0) return r('AAC', '', 'audio/aac', true);
      if (capa === 1) return r('MP3', '', 'audio/mpeg', true);
      return r('MPEG Layer ' + (capa === 2 ? 'II' : 'I'), '', 'audio/mpeg', false, false);
    }
    if (s(4, 4) === 'ftyp') return /^3g/.test(s(8, 4)) ? r('3GP', '', 'audio/3gpp') : r('M4A / MP4', '', 'audio/mp4');
    if (s(0, 9) === '#!AMR-WB\n') return r('AMR-WB', '16 kHz · mono', 'audio/amr-wb', false);
    if (s(0, 6) === '#!AMR\n') return r('AMR', '8 kHz · mono · grabador de voz', 'audio/amr', false);
    if (u8[0] === 0x1A && u8[1] === 0x45 && u8[2] === 0xDF && u8[3] === 0xA3) return r('WebM / MKA', '', 'audio/webm');
    if (u8[0] === 0x30 && u8[1] === 0x26 && u8[2] === 0xB2 && u8[3] === 0x75) return r('WMA', '', 'audio/x-ms-wma', false, false);
    if (h4 === 'MAC ') return r('APE (Monkey\'s Audio)', '', 'audio/ape', false, false);
    if (h4 === '.snd') return r('AU', '', 'audio/basic', false, false);
    if (h4 === 'caff') return r('CAF', '', 'audio/x-caf', false, false);
    if (h4 === 'wvpk') return r('WavPack', '', 'audio/wavpack', false, false);
    if (h4 === 'TTA1') return r('TTA', '', 'audio/tta', false, false);
    if (h4 === 'DSD ') return r('DSF (DSD)', '', 'audio/dsf', false, false);
    if (h4 === 'FRM8') return r('DFF (DSD)', '', 'audio/dff', false, false);
    if (s(0, 19) === 'Creative Voice File') return r('VOC', '', 'audio/voc', false, false);
    if (u8[0] === 0x0B && u8[1] === 0x77) return r('AC3 (Dolby)', '', 'audio/ac3', false, false);
    if (u8[0] === 0x7F && u8[1] === 0xFE && u8[2] === 0x80 && u8[3] === 0x01) return r('DTS', '', 'audio/vnd.dts', false, false);
    if (s(0, 4) === '.RMF' || s(0, 4) === '.ra\xfd') return r('RealAudio', '', 'audio/x-realaudio', false, false);
    if (h4 === 'MThd') return r('MIDI', 'notas para un sintetizador', 'audio/midi', false, undefined, R ? null : 'Es un MIDI: son notas para un sintetizador, no audio grabado. En la app de Android sí se escucha.');
    if (s(0, 6) === '#!SILK' || s(1, 6) === '#!SILK') return r('SILK', '', 'audio/silk', false, false, 'Es un audio SILK (WeChat/Skype). Ese formato no lo puede abrir el Reproductor.');
    if (h4 === '%PDF' || s(0, 2) === 'PK' || (u8[0] === 0x89 && s(1, 3) === 'PNG') || (u8[0] === 0xFF && u8[1] === 0xD8))
      return r('Otro', '', '', false, false, 'Este archivo no es de audio.');
    return r('Desconocido', '', 'application/octet-stream');
  }

  /* ---------- conversor (FFmpeg) ---------- */
  var W = null, wN = 0, wListo = false;
  var wCola = new Map();
  function convertir(op, buf, fmt) {
    if (!W) {
      W = new Worker('conversor.js');
      W.onmessage = function (e) {
        var d = e.data || {};
        var f = wCola.get(d.id);
        if (f) { wCola.delete(d.id); f(d); }
        if (d.ok) wListo = true;
        if (d.dead) { try { W.terminate(); } catch (x) { /* nada */ } W = null; wListo = false; }
      };
      W.onerror = function () {
        wCola.forEach(function (f) { f({ ok: false }); });
        wCola.clear();
        try { W.terminate(); } catch (x) { /* nada */ }
        W = null; wListo = false;
      };
    }
    return new Promise(function (res) {
      var id = ++wN;
      wCola.set(id, res);
      W.postMessage({ id: id, op: op, buf: buf, fmt: fmt }, [buf]);
    });
  }
  function leerInfo(log) {
    var o = { codec: '', dur: '', br: '', tags: [] };
    if (!log) return o;
    var d = /Duration:\s*([0-9:.]+)/.exec(log); if (d) o.dur = d[1];
    var b = /bitrate:\s*(\d+ kb\/s)/.exec(log); if (b) o.br = b[1];
    var a = /Stream #\d+:\d+[^:]*: Audio: ([^\n]+)/.exec(log); if (a) o.codec = a[1].replace(/\s*\([^)]*\/ 0x[0-9a-f]+\)/i, '').trim();
    var re = /^\s{4}(title|artist|album|date|genre|encoder|comment)\s*:\s*(.+)$/gim, m;
    while ((m = re.exec(log)) && o.tags.length < 8) o.tags.push([m[1], m[2].trim().slice(0, 120)]);
    return o;
  }

  /* ---------- los dos motores ----------
     H: el <audio> de la página. nat: el reproductor de Android.
     "audio" tiene la forma de un <audio> y habla con el que esté sonando. */
  var H = new Audio();
  H.preload = 'auto';
  var useNat = false;
  var nat = { pos: 0, dur: 0, sonando: false, vel: 1, t: 0, poll: 0 };
  var audio = new EventTarget();
  function fire(t) { audio.dispatchEvent(new Event(t)); }
  ['play', 'pause', 'ended', 'seeked', 'ratechange', 'timeupdate', 'durationchange', 'waiting', 'playing', 'error'].forEach(function (t) {
    H.addEventListener(t, function () { if (!useNat) fire(t); });
  });
  function natPos() { return (nat.pos + (nat.sonando ? (performance.now() - nat.t) * nat.vel : 0)) / 1000; }
  Object.defineProperties(audio, {
    currentTime: {
      get: function () { return useNat ? Math.min(natPos(), nat.dur / 1000 || Infinity) : H.currentTime; },
      set: function (v) {
        if (useNat) { nat.pos = Math.max(0, v * 1000); nat.t = performance.now(); R.nIr({ ms: Math.round(nat.pos) }); fire('timeupdate'); }
        else H.currentTime = v;
      }
    },
    duration: { get: function () { return useNat ? nat.dur / 1000 : H.duration; } },
    paused: { get: function () { return useNat ? !nat.sonando : H.paused; } },
    playbackRate: {
      get: function () { return useNat ? nat.vel : H.playbackRate; },
      set: function (v) {
        if (useNat) { nat.pos = natPos() * 1000; nat.t = performance.now(); nat.vel = v; R.nVelocidad({ v: v }); fire('ratechange'); }
        else { H.playbackRate = v; H.defaultPlaybackRate = v; }
      }
    }
  });
  audio.play = function () {
    if (!useNat) return H.play();
    if (nat.sonando) return Promise.resolve();
    if (nat.dur && nat.pos >= nat.dur - 60) { nat.pos = 0; R.nIr({ ms: 0 }); }
    R.nPlay();
    nat.sonando = true; nat.t = performance.now();
    natSondeo();
    fire('play'); fire('playing');
    return Promise.resolve();
  };
  audio.pause = function () {
    if (!useNat) { H.pause(); return; }
    if (!nat.sonando) return;
    nat.pos = natPos() * 1000; nat.sonando = false;
    R.nPausa();
    fire('pause');
  };
  function natSync() {
    if (!R) return Promise.resolve();
    return R.nEstado().then(function (st) {
      if (!st || !st.activo) return;
      nat.pos = st.pos; nat.t = performance.now();
      if (st.dur > 0) nat.dur = st.dur;
    }).catch(function () { /* nada */ });
  }
  function natSondeo() {
    clearInterval(nat.poll);
    nat.poll = setInterval(function () {
      if (!useNat || !nat.sonando || document.hidden) { if (!useNat || !nat.sonando) clearInterval(nat.poll); return; }
      natSync().then(function () { fire('timeupdate'); });
    }, 700);
  }
  function eventoNativo(e) {
    if (!useNat || !e) return;
    dlog('Android: ' + e.ev);
    if (e.ev === 'fin') { nat.sonando = false; nat.pos = nat.dur; fire('pause'); fire('ended'); }
    else if (e.ev === 'salto') { nat.pos = e.pos; nat.t = performance.now(); fire('seeked'); fire('timeupdate'); }
    else if (e.ev === 'error') { nat.sonando = false; fire('pause'); fire('error'); }
    else if (e.ev === 'play' && !nat.sonando) { nat.sonando = true; nat.pos = e.pos; nat.t = performance.now(); natSondeo(); fire('play'); }
    else if (e.ev === 'pausa' && nat.sonando) { nat.sonando = false; nat.pos = e.pos; fire('pause'); }
  }

  var cur = null;   // { item, tok, cargando, info, url, wav, orig, convertido, nativo, picos, detalle, error, tam, ruta }
  var tok = 0;

  function parar() {
    try { H.pause(); } catch (e) { /* nada */ }
    if (cur && cur.url && cur.url.indexOf('blob:') === 0) URL.revokeObjectURL(cur.url);
    H.removeAttribute('src');
    try { H.load(); } catch (e) { /* nada */ }
    if (R && (useNat || nat.dur)) R.nParar().catch(function () { /* nada */ });
    useNat = false;
    nat.sonando = false; nat.pos = 0; nat.dur = 0;
    clearInterval(nat.poll);
  }

  function probarWeb(blob, t) {
    return new Promise(function (res) {
      var url = URL.createObjectURL(blob), hecho = false;
      function fin(ok, por) {
        if (hecho) return;
        hecho = true;
        H.removeEventListener('loadedmetadata', meta);
        H.removeEventListener('error', err);
        clearTimeout(reloj);
        dlog('página: ' + (ok ? 'ok' : 'no (' + por + ')'));
        if (ok && t === tok) { useNat = false; res(url); } else { URL.revokeObjectURL(url); res(null); }
      }
      function meta() { fin(H.duration > 0 || H.duration === Infinity, 'duración ' + H.duration); }
      function err() { fin(false, 'error ' + (H.error ? H.error.code : '?')); }
      H.addEventListener('loadedmetadata', meta);
      H.addEventListener('error', err);
      var reloj = setTimeout(function () { fin(false, 'tiempo'); }, 12000);
      useNat = false;
      H.src = url;
      H.load();
    });
  }

  function probarAndroid(it, t) {
    if (!R) return Promise.resolve(false);
    paso('reproductor de Android');
    return R.nCargar({ src: it.src }).then(function (r) {
      if (t !== tok) { R.nParar(); return false; }
      dlog('Android: ' + JSON.stringify(r));
      if (!r || !r.ok) return false;
      useNat = true;
      nat.pos = 0; nat.dur = r.dur || 0; nat.sonando = false; nat.vel = S.vel; nat.t = performance.now();
      R.nVelocidad({ v: S.vel });
      R.nVolumen({ g: S.vol });
      cur.nativo = true;
      fire('durationchange');
      return true;
    }).catch(function () { return false; });
  }

  function aWav(buf, t) {
    if (buf.byteLength > MAX_ENTERO) return Promise.resolve(null);
    paso(wListo ? 'convirtiendo' : 'preparando el conversor');
    estadoTxt(wListo ? 'Convirtiendo…' : 'Preparando el conversor (la primera vez tarda unos segundos)…');
    return convertir('wav', buf.slice(0)).then(function (r) {
      dlog('conversor: ' + (r && r.ok ? 'ok' : 'falló ' + String((r && (r.err || r.log)) || '').slice(-160)));
      if (t !== tok || !r.ok || !r.out) return null;
      var wav = new Blob([r.out], { type: 'audio/wav' });
      cur.wav = wav;
      cur.convertido = true;
      cur.detalle = leerInfo(r.log);
      return probarWeb(wav, t);
    });
  }

  function paso(m) { if (cur) { cur.paso = m; cur.pasoT = Date.now(); } dlog(m); }
  setInterval(function () {
    if (cur && cur.cargando && cur.pasoT && Date.now() - cur.pasoT > 10000) estadoTxt('Sigue en: ' + cur.paso + ' (' + Math.round((Date.now() - cur.t0) / 1000) + ' s)…');
  }, 2000);

  /* archivos abiertos en el navegador (solo duran mientras la página está abierta) */
  var archivosWeb = new Map(), nWeb = 0;

  function leerEntero(it) {
    if (it.src.indexOf('web:') === 0) {
      var f = archivosWeb.get(it.src);
      return f ? f.arrayBuffer() : Promise.reject(new Error('web'));
    }
    if (!cur || !cur.ruta) return Promise.reject(new Error('sin ruta'));
    return fetch(cap.convertFileSrc(cur.ruta)).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.arrayBuffer();
    });
  }

  function cargar(i, sonar, desde) {
    var it = S.cola[i];
    if (!it) return Promise.resolve();
    var t = ++tok;
    S.idx = i; S.pos = desde || 0; guardar();
    parar();
    cur = { item: it, tok: t, cargando: true, info: null, url: null, wav: null, orig: null, convertido: false, nativo: false, picos: null, detalle: null, error: '', tam: 0, t0: Date.now(), paso: '', ruta: null };
    dibujarReproductor();
    estadoTxt('Abriendo…');
    marcarListas();
    dlog('— abrir: ' + it.name + ' [' + it.src.slice(0, 70) + ']');
    paso('leyendo el principio');
    var cab;
    if (R && it.src.indexOf('web:') !== 0) {
      cab = R.preparar({ src: it.src }).then(function (r) {
        if (!r || !r.ok) throw new Error(r && r.error || 'leer');
        cur.ruta = r.path || null;
        return { u8: b64aU8(r.head), tam: r.size };
      });
    } else {
      var f = archivosWeb.get(it.src);
      cab = f ? f.slice(0, 65536).arrayBuffer().then(function (ab) { return { u8: new Uint8Array(ab), tam: f.size }; })
        : Promise.reject(new Error('web'));
    }
    return cab.then(function (h) {
      if (t !== tok) return;
      if (!h.u8.length) { falla('El archivo está vacío.'); return; }
      var info = sniff(h.u8);
      cur.info = info;
      cur.tam = h.tam > 0 ? h.tam : 0;
      dlog('formato: ' + info.fmt + ' ' + info.detalle + ' · ' + fmtTam(cur.tam));
      if (cur.tam && it.size !== cur.tam) { it.size = cur.tam; guardar(); }
      if (info.no) { falla(info.no); return; }
      var cadena = Promise.resolve(false);
      // 1) en la app de Android, primero el reproductor de Android
      if (R && it.src.indexOf('web:') !== 0 && info.andr !== false) cadena = probarAndroid(it, t);
      return cadena.then(function (ok) {
        if (t !== tok) return;
        if (ok) return listo(t, sonar, desde);
        // 2) en la página: entero en memoria, directo o convertido
        if (cur.tam > MAX_ENTERO || (R && it.src.indexOf('web:') !== 0 && !cur.ruta)) {
          falla('Pesa ' + fmtTam(cur.tam) + ' y Android no lo pudo abrir: es demasiado grande para convertir este ' + info.fmt + ' en el teléfono.');
          return;
        }
        paso('cargando el archivo');
        estadoTxt('Cargando…');
        return leerEntero(it).then(function (buf) {
          if (t !== tok) return;
          cur.orig = buf;
          cur.tam = buf.byteLength;
          var p = info.web !== false ? (paso('página'), probarWeb(new Blob([buf]), t)) : Promise.resolve(null);
          return p.then(function (url) { return url || (t === tok ? aWav(buf, t) : null); }).then(function (url) {
            if (t !== tok) { if (url) URL.revokeObjectURL(url); return; }
            if (url) { cur.url = url; return listo(t, sonar, desde); }
            // 3) último intento: Android, aunque el formato no parezca suyo
            var ult = R && it.src.indexOf('web:') !== 0 && info.andr === false ? probarAndroid(it, t) : Promise.resolve(false);
            return ult.then(function (ok2) {
              if (t !== tok) return;
              if (ok2) return listo(t, sonar, desde);
              falla('No se pudo abrir este ' + info.fmt + '. Puede estar dañado o incompleto.');
            });
          });
        });
      });
    }).catch(function (e) {
      if (t !== tok) return;
      dlog('lectura: ' + (e && e.message));
      falla(it.src.indexOf('web:') === 0
        ? 'Este archivo lo abriste en otra visita a la página: volvé a abrirlo con «Abrir archivos».'
        : 'No se pudo leer el archivo. Puede que se haya borrado, movido o que falte permiso.');
    });
  }

  function listo(t, sonar, desde) {
    if (t !== tok) return;
    cur.cargando = false;
    dlog('listo (' + (useNat ? 'Android' : cur.convertido ? 'convertido' : 'página') + ') en ' + (Date.now() - cur.t0) + ' ms');
    estadoTxt('');
    audio.playbackRate = S.vel;
    if (desde > 0 && isFinite(audio.duration) && desde < audio.duration - 1) audio.currentTime = desde;
    dibujarReproductor();
    if (sonar) tocar(); else avisarSistema();
    hacerPicos(t);
  }

  function falla(m) {
    if (!cur) return;
    dlog('FALLA: ' + m);
    cur.cargando = false;
    cur.error = m;
    estadoTxt(m, true);
    botones();
    avisarSistema();
  }

  function estadoTxt(m, error) {
    var f = $('rpStat');
    f.textContent = m || '';
    f.hidden = !m;
    f.classList.toggle('is-error', !!error);
    $('rpMiniSub').textContent = m || subtitulo();
  }

  // Si se corta a mitad de camino: se convierte y sigue desde el mismo punto (o pasa a Android).
  audio.addEventListener('error', function () {
    if (!cur || cur.cargando) return;
    if (!useNat && !H.getAttribute('src')) return;
    var en = audio.currentTime || 0, t = cur.tok, fmt = cur.info ? cur.info.fmt : 'archivo';
    dlog('se cortó (' + (useNat ? 'Android' : 'página') + ') en ' + en.toFixed(1) + ' s');
    if (useNat) { falla('Android cortó la reproducción de este ' + fmt + '.'); return; }
    cur.cargando = true;
    var p = !cur.convertido && cur.orig ? aWav(cur.orig, t) : Promise.resolve(null);
    p.then(function (url) {
      if (t !== tok) return null;
      if (url) { if (cur.url) URL.revokeObjectURL(cur.url); cur.url = url; return true; }
      return R && cur.item.src.indexOf('web:') !== 0 ? probarAndroid(cur.item, t) : false;
    }).then(function (ok) {
      if (t !== tok || ok === null) return;
      cur.cargando = false;
      if (!ok) { falla('No se pudo seguir reproduciendo este ' + fmt + '.'); return; }
      estadoTxt('');
      audio.playbackRate = S.vel;
      if (en > 0) audio.currentTime = en;
      tocar();
    });
  });
  audio.addEventListener('waiting', function () { if (cur && !cur.cargando && !cur.error) estadoTxt('Cargando…'); });
  audio.addEventListener('playing', function () { if (cur && !cur.error) estadoTxt(''); });

  /* ---------- volumen extra ---------- */
  var actx = null, gan = null, comp = null;
  function aplicarVolumen() {
    if (R && useNat) { R.nVolumen({ g: S.vol }); return; }
    if (S.vol <= 1 && !actx) return;
    try {
      if (!actx) {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        var src = actx.createMediaElementSource(H);
        gan = actx.createGain();
        comp = actx.createDynamicsCompressor();
        comp.attack.value = 0.003;
        comp.release.value = 0.2;
        src.connect(gan); gan.connect(comp); comp.connect(actx.destination);
      }
      gan.gain.value = S.vol;
      comp.threshold.value = S.vol > 1 ? -8 : 0;
      comp.ratio.value = S.vol > 1 ? 12 : 1;
      comp.knee.value = S.vol > 1 ? 6 : 0;
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { /* nada */ }
  }

  /* ---------- controles ---------- */
  function tocar() {
    if (!cur) { if (S.idx >= 0 && S.cola[S.idx]) cargar(S.idx, true, S.pos); return; }
    if (cur.cargando) return;
    if (cur.error || (!cur.url && !useNat)) { cargar(S.idx, true, cur.error ? 0 : S.pos); return; }
    aplicarVolumen();
    var p = audio.play();
    if (p && p.catch) p.catch(function (e) {
      if (e && e.name !== 'AbortError' && cur && !cur.cargando) estadoTxt('No se pudo reproducir (' + e.name + '). Tocá ▶ de nuevo.', true);
    });
  }
  function pausar() { audio.pause(); }
  function alternar() { if (!cur || audio.paused) tocar(); else pausar(); }
  function siguiente(solo) {
    if (solo && S.rep === 'una') { audio.currentTime = 0; tocar(); return; }
    if (S.idx + 1 < S.cola.length) cargar(S.idx + 1, true);
    else if (S.rep === 'todas' && S.cola.length) cargar(0, true);
    else if (!solo) toast('Es el último de la cola');
    else { S.pos = 0; guardar(); avisarSistema(); }
  }
  function anterior() {
    if (cur && audio.currentTime > 4) { audio.currentTime = 0; return; }
    if (S.idx > 0) cargar(S.idx - 1, true);
    else if (cur) audio.currentTime = 0;
  }
  function correr(d) {
    if (!cur || cur.cargando || !isFinite(audio.duration)) return;
    audio.currentTime = Math.max(0, Math.min(audio.duration - 0.05, audio.currentTime + d));
  }
  function orden(c) {
    dlog('orden: ' + c);
    if (c === 'play') tocar();
    else if (c === 'pausa') pausar();
    else if (c === 'alternar') alternar();
    else if (c === 'siguiente') siguiente(false);
    else if (c === 'anterior') anterior();
    else if (c === 'adelantar') correr(10);
    else if (c === 'atrasar') correr(-10);
    else if (typeof c === 'string' && c.indexOf('ir:') === 0) {
      var ms = Number(c.slice(3));
      if (cur && isFinite(ms) && isFinite(audio.duration)) audio.currentTime = Math.max(0, Math.min(audio.duration, ms / 1000));
    }
  }

  audio.addEventListener('ended', function () { siguiente(true); });
  audio.addEventListener('play', function () { botones(); avisarSistema(); animar(); });
  audio.addEventListener('pause', function () { botones(); avisarSistema(); if (cur && !cur.cargando) { S.pos = audio.currentTime || 0; guardar(); } });
  audio.addEventListener('seeked', function () { avisarSistema(); onda(); });
  audio.addEventListener('ratechange', avisarSistema);
  var ultGuardado = 0;
  audio.addEventListener('timeupdate', function () {
    var d = audio.duration, t = audio.currentTime;
    $('rpMiniBar').style.width = (isFinite(d) && d > 0 ? (t / d) * 100 : 0) + '%';
    if (arrastre < 0) $('rpCur').textContent = fmtT(t);
    if (Date.now() - ultGuardado > 5000) { ultGuardado = Date.now(); S.pos = t; guardar(); }
  });
  audio.addEventListener('durationchange', function () { $('rpDur').textContent = fmtT(audio.duration, true); });

  function subtitulo() {
    if (!cur || !cur.info) {
      var it = S.cola[S.idx];
      return it ? (it.sub || fmtTam(it.size) || 'Tocá ▶ para escuchar') : '';
    }
    return [cur.info.fmt, cur.info.detalle.replace(' · como las notas de voz de WhatsApp', ''), fmtTam(cur.tam)].filter(Boolean).join(' · ') + (cur.convertido ? ' · convertido' : '');
  }

  // notificación y controles de la pantalla bloqueada
  function avisarSistema() {
    var it = S.cola[S.idx];
    var datos = {
      titulo: it ? it.name : '', sub: cur && cur.info ? cur.info.fmt : '',
      sonando: !!cur && !audio.paused, pos: Math.round((audio.currentTime || 0) * 1000),
      dur: isFinite(audio.duration) ? Math.round(audio.duration * 1000) : 0, vel: S.vel,
      anterior: S.idx > 0 || audio.currentTime > 4, siguiente: S.idx < S.cola.length - 1 || S.rep === 'todas', propio: useNat
    };
    if (R) {
      if (!it) { R.cerrarAviso(); return; }
      R.estado(datos).catch(function () { /* nada */ });
      return;
    }
    var ms = navigator.mediaSession;
    if (!ms || !it) return;
    try {
      ms.metadata = new MediaMetadata({ title: datos.titulo, artist: datos.sub || 'Claraboya · Reproductor' });
      ms.playbackState = datos.sonando ? 'playing' : 'paused';
    } catch (e) { /* nada */ }
  }
  if (!R && navigator.mediaSession) {
    try {
      navigator.mediaSession.setActionHandler('play', tocar);
      navigator.mediaSession.setActionHandler('pause', pausar);
      navigator.mediaSession.setActionHandler('nexttrack', function () { siguiente(false); });
      navigator.mediaSession.setActionHandler('previoustrack', anterior);
      navigator.mediaSession.setActionHandler('seekforward', function () { correr(10); });
      navigator.mediaSession.setActionHandler('seekbackward', function () { correr(-10); });
    } catch (e) { /* nada */ }
  }

  /* ---------- forma de onda ---------- */
  function hacerPicos(t) {
    if (!cur) return;
    var w = cur.info && cur.info.wav;
    if (R && !cur.wav && !cur.orig && w && w.dataOff && (w.tag === 1 || w.tag === 3) && cur.tam > 4 * MB) { picosWav(t, w); return; }
    var p;
    if (cur.wav || cur.orig) p = Promise.resolve(cur.wav || new Blob([cur.orig]));
    else if (cur.ruta && cur.tam && cur.tam <= 60 * MB) p = fetch(cap.convertFileSrc(cur.ruta)).then(function (r) { return r.ok ? r.blob() : null; });
    else p = Promise.resolve(null);
    p.then(function (b) {
      if (!b || b.size > 80 * MB || t !== tok) { onda(); return null; }
      return b.arrayBuffer();
    }).then(function (ab) {
      if (!ab || t !== tok) return null;
      return new OfflineAudioContext(1, 1, 8000).decodeAudioData(ab);
    }).then(function (dec) {
      if (!dec || t !== tok) return;
      var N = 400, c0 = dec.getChannelData(0), c1 = dec.numberOfChannels > 1 ? dec.getChannelData(1) : null;
      var paso_ = Math.max(1, Math.floor(c0.length / N)), picos = new Float32Array(N);
      for (var b = 0; b < N; b++) {
        var m = 0, fin = Math.min(c0.length, (b + 1) * paso_);
        for (var k = b * paso_; k < fin; k++) {
          var v = Math.abs(c0[k]); if (v > m) m = v;
          if (c1) { var x = Math.abs(c1[k]); if (x > m) m = x; }
        }
        picos[b] = m;
      }
      ponerPicos(picos, t);
    }).catch(function () { onda(); });
  }
  function ponerPicos(picos, t) {
    if (t !== tok || !cur) return;
    var max = 0;
    for (var i = 0; i < picos.length; i++) if (picos[i] > max) max = picos[i];
    if (max > 0) for (var j = 0; j < picos.length; j++) picos[j] = Math.sqrt(picos[j] / max);
    cur.picos = picos;
    onda();
  }
  // WAV enormes: forma de onda aproximada, leyendo 400 pedacitos repartidos por el archivo.
  function picosWav(t, w) {
    var N = 400, bps = w.bits / 8, al = w.align || bps * w.ch;
    if (!al || [8, 16, 24, 32, 64].indexOf(w.bits) < 0) return;
    var largo = cur.tam - w.dataOff, cuadros = Math.floor(largo / al);
    var picos = new Float32Array(N), src = cur.item.src;
    var toma = Math.max(al, Math.floor(Math.min(6144, Math.floor(largo / N)) / al) * al);
    var b = 0;
    function uno() {
      if (t !== tok) return;
      if (b >= N) { ponerPicos(picos, t); return; }
      var desde = w.dataOff + Math.floor((cuadros * b) / N) * al;
      R.leer({ src: src, off: desde, len: toma }).then(function (r) {
        var u = b64aU8(r.b64), dv = new DataView(u.buffer), m = 0;
        for (var o = 0; o + bps <= dv.byteLength; o += bps) {
          var v;
          if (w.tag === 3) v = w.bits === 64 ? dv.getFloat64(o, true) : dv.getFloat32(o, true);
          else if (w.bits === 8) v = (dv.getUint8(o) - 128) / 128;
          else if (w.bits === 16) v = dv.getInt16(o, true) / 32768;
          else if (w.bits === 24) v = (dv.getUint8(o) | (dv.getUint8(o + 1) << 8) | (dv.getInt8(o + 2) << 16)) / 8388608;
          else v = dv.getInt32(o, true) / 2147483648;
          v = Math.abs(v);
          if (v > m) m = v;
        }
        picos[b] = m;
        b++;
        if (b % 80 === 0 && t === tok) { cur.picos = picos; onda(); }
        uno();
      }).catch(function () { /* sin forma de onda */ });
    }
    uno();
  }

  var lienzo = $('rpWave');
  var arrastre = -1;
  function onda() {
    var dpr = window.devicePixelRatio || 1, w = lienzo.clientWidth, h = 84;
    if (!w) return;
    if (lienzo.width !== Math.round(w * dpr)) { lienzo.width = Math.round(w * dpr); lienzo.height = Math.round(h * dpr); }
    var g = lienzo.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    var d = audio.duration, t = arrastre >= 0 ? arrastre : (cur ? audio.currentTime : 0);
    var fr = cur && isFinite(d) && d > 0 ? Math.min(1, t / d) : 0;
    var picos = cur && cur.picos;
    if (picos) {
      var bw = 3, gap = 1.5, n = Math.floor(w / (bw + gap));
      for (var i = 0; i < n; i++) {
        var p = picos[Math.floor((i / n) * picos.length)] || 0;
        var bh = Math.max(2, p * (h - 8));
        g.fillStyle = (i + 0.5) / n <= fr ? '#D9787A' : '#3A4346';
        g.fillRect(i * (bw + gap), (h - bh) / 2, bw, bh);
      }
    } else {
      g.fillStyle = '#3A4346'; g.fillRect(0, h / 2 - 2, w, 4);
      g.fillStyle = '#D9787A'; g.fillRect(0, h / 2 - 2, w * fr, 4);
    }
    g.fillStyle = '#F2F2F2';
    g.fillRect(Math.min(w - 2, w * fr), 4, 2, h - 8);
  }
  var animando = false;
  function animar() {
    if (animando) return;
    animando = true;
    (function vuelta() {
      if (audio.paused || document.hidden) { animando = false; return; }
      onda();
      requestAnimationFrame(vuelta);
    })();
  }
  function tiempoEn(e) {
    var r = lienzo.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (audio.duration || 0);
  }
  lienzo.addEventListener('pointerdown', function (e) {
    if (!cur || cur.cargando || !isFinite(audio.duration)) return;
    lienzo.setPointerCapture(e.pointerId);
    arrastre = tiempoEn(e);
    $('rpCur').textContent = fmtT(arrastre);
    onda();
  });
  lienzo.addEventListener('pointermove', function (e) {
    if (arrastre < 0) return;
    arrastre = tiempoEn(e);
    $('rpCur').textContent = fmtT(arrastre);
    onda();
  });
  lienzo.addEventListener('pointerup', function () { if (arrastre >= 0) { audio.currentTime = arrastre; arrastre = -1; onda(); } });
  lienzo.addEventListener('pointercancel', function () { arrastre = -1; onda(); });

  /* ---------- pantalla del reproductor ---------- */
  function botones() {
    var s = !!cur && !audio.paused;
    [$('bPlay'), $('rpMiniPlay')].forEach(function (b) { icono(b, s ? 'pausa' : 'play'); b.setAttribute('aria-label', s ? 'Pausa' : 'Reproducir'); });
    $('rpPlayer').classList.toggle('is-playing', s);
  }
  function dibujarReproductor() {
    var it = S.cola[S.idx];
    $('rpPlayer').classList.toggle('is-empty', !it);
    $('rpTitle').textContent = it ? it.name : 'Nada sonando';
    $('rpFmt').textContent = it ? subtitulo() : 'Abrí un audio o elegí uno de abajo.';
    $('rpMiniTitle').textContent = it ? it.name : '';
    $('rpMiniSub').textContent = subtitulo();
    $('rpDur').textContent = cur && !cur.cargando ? fmtT(audio.duration, true) : '0:00';
    $('rpCur').textContent = fmtT(cur ? audio.currentTime : S.pos);
    $('bVel').textContent = String(S.vel).replace('.', ',') + '×';
    $('bVel').classList.toggle('is-on', S.vel !== 1);
    $('bVol').textContent = 'Volumen ' + String(S.vol).replace('.', ',') + '×';
    $('bVol').classList.toggle('is-on', S.vol !== 1);
    $('bRep').textContent = 'Repetir: ' + S.rep;
    $('bRep').classList.toggle('is-on', S.rep !== 'no');
    ['bAnt', 'bAtras', 'bPlay', 'bAdel', 'bSig', 'bMas'].forEach(function (id) { $(id).disabled = !it; });
    miniVisible();
    botones();
    onda();
  }

  /* ---------- hoja de opciones ---------- */
  var hojaAbierta = null;
  function hoja(armar) {
    cerrarHoja();
    var fondo = el('div', 'rp-sheet');
    var panel = el('div', 'rp-sheet__panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    fondo.appendChild(panel);
    armar(panel);
    fondo.addEventListener('click', function (e) { if (e.target === fondo) cerrarHoja(); });
    document.body.appendChild(fondo);
    hojaAbierta = fondo;
    var f = panel.querySelector('button');
    if (f) f.focus({ preventScroll: true });
  }
  function cerrarHoja() { if (hojaAbierta) { hojaAbierta.remove(); hojaAbierta = null; return true; } return false; }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') cerrarHoja(); });
  function hItem(p, txt, fn, cls) {
    var b = el('button', 'rp-sheet__it' + (cls ? ' ' + cls : ''), txt);
    b.type = 'button';
    b.addEventListener('click', function () { cerrarHoja(); fn(); });
    p.appendChild(b);
  }
  function hTitulo(p, t, sub) {
    p.appendChild(el('h3', 'rp-sheet__t', t));
    if (sub) p.appendChild(el('p', 'rp-sheet__s', sub));
  }
  function hBotones(p, lista, actual, fn) {
    var g = el('div', 'rp-sheet__grp');
    lista.forEach(function (v) {
      var b = el('button', 'btn small' + (v === actual ? ' primary' : ' ghost'), String(v).replace('.', ',') + '×');
      b.type = 'button';
      b.addEventListener('click', function () { cerrarHoja(); fn(v); });
      g.appendChild(b);
    });
    p.appendChild(g);
  }

  /* ---------- compartir y guardar ---------- */
  function bytesDe(it) {
    if (cur && cur.item === it && cur.orig) return Promise.resolve(cur.orig);
    var tam = (cur && cur.item === it && cur.tam) || it.size;
    if (tam > MAX_ENTERO) return Promise.reject(new Error('grande'));
    if (it.src.indexOf('web:') === 0) return leerEntero(it);
    return R.preparar({ src: it.src }).then(function (r) {
      if (!r || !r.ok || !r.path) throw new Error(r && r.ok ? 'grande' : 'leer');
      return fetch(cap.convertFileSrc(r.path)).then(function (x) { if (!x.ok) throw new Error('leer'); return x.arrayBuffer(); });
    });
  }
  function exportar(it, tipo, modo) {
    var guardarlo = modo === 'guardar';
    if (tipo === 'orig') {
      if (R && it.src.indexOf('web:') !== 0) {
        ocupado('Preparando…');
        var mime = cur && cur.item === it && cur.info && cur.info.mime ? cur.info.mime : mimePorNombre(it.name);
        return R.compartir({ src: it.src, nombre: it.name, mime: mime, modo: modo }).then(function (r) {
          libre();
          if (!r || !r.ok) toast('No se pudo ' + (guardarlo ? 'guardar' : 'compartir'), true);
          else if (r.mensaje) toast(r.mensaje);
        });
      }
      var f = archivosWeb.get(it.src);
      if (!f) { toast('Volvé a abrir el archivo para compartirlo.', true); return; }
      return guardarlo ? window.CB.saveFile(f, it.name) : window.CB.share({ file: f, name: it.name, title: it.name });
    }
    ocupado(tipo === 'mp3' ? 'Convirtiendo a MP3…' : 'Convirtiendo a WAV…');
    var nombre = base(it.name) + '.' + tipo, mime2 = tipo === 'mp3' ? 'audio/mpeg' : 'audio/wav';
    var conseguir = tipo === 'wav' && cur && cur.item === it && cur.wav ? Promise.resolve(cur.wav)
      : bytesDe(it).then(function (buf) {
        return convertir(tipo, buf.slice(0)).then(function (r) {
          if (!r.ok || !r.out) throw new Error('conv');
          return new Blob([r.out], { type: mime2 });
        });
      });
    return conseguir.then(function (blob) {
      if (!R) {
        libre();
        return guardarlo ? window.CB.saveFile(blob, nombre) : window.CB.share({ file: blob, name: nombre, title: nombre });
      }
      // en la app: se pasa a Android de a pedazos y Android lo comparte o lo guarda en Descargas/Claraboya
      var PED = 1536 * 1024, o = 0, src = null;
      function sig() {
        if (o >= blob.size) return Promise.resolve();
        $('rpBusyTxt').textContent = 'Preparando… ' + Math.round((o / blob.size) * 100) + '%';
        var trozo = blob.slice(o, o + PED), nuevo = o === 0;
        o += PED;
        return blobAB64(trozo).then(function (b64) { return R.escribirTemporal({ nombre: nombre, b64: b64, nuevo: nuevo }); })
          .then(function (r) { src = r.src; return sig(); });
      }
      return sig().then(function () { return R.compartir({ src: src, nombre: nombre, mime: mime2, modo: modo }); }).then(function (r) {
        libre();
        if (!r || !r.ok) toast('No se pudo ' + (guardarlo ? 'guardar' : 'compartir'), true);
        else if (r.mensaje) toast(r.mensaje);
      });
    }).catch(function (e) {
      libre();
      toast(e && e.message === 'grande' ? 'Es demasiado grande para convertirlo en el teléfono (el original sí se puede compartir).' : 'No se pudo convertir este archivo.', true);
    });
  }
  function hojaExportar(it, modo) {
    hoja(function (p) {
      hTitulo(p, modo === 'guardar' ? (R ? 'Guardar en Descargas/Claraboya' : 'Guardar') : 'Compartir', it.name);
      hItem(p, 'El archivo original, tal cual', function () { exportar(it, 'orig', modo); });
      hItem(p, 'Como WAV 16-bit (lo abre cualquier app y editor)', function () { exportar(it, 'wav', modo); });
      hItem(p, 'Como MP3 (más liviano para mandar)', function () { exportar(it, 'mp3', modo); });
    });
  }

  function hojaInfo(it) {
    var esCur = cur && cur.item === it;
    function kv(p, k, v) {
      if (!v) return;
      var d = el('div', 'rp-kv');
      d.appendChild(el('span', '', k));
      d.appendChild(el('span', '', v));
      p.appendChild(d);
    }
    function armar(det) {
      hoja(function (p) {
        hTitulo(p, 'Información');
        kv(p, 'Archivo', it.name);
        if (esCur && cur.info) { kv(p, 'Formato', cur.info.fmt); kv(p, 'Detalle', cur.info.detalle); }
        kv(p, 'Tamaño', fmtTam((esCur && cur.tam) || it.size));
        if (esCur && isFinite(audio.duration)) kv(p, 'Duración', fmtT(audio.duration, true));
        if (esCur && !cur.cargando && !cur.error) kv(p, 'Cómo suena', useNat ? 'Con el reproductor de Android' : cur.convertido ? 'Convertido a WAV' : 'Directo, sin convertir');
        if (det) {
          kv(p, 'Códec', det.codec);
          kv(p, 'Bitrate', det.br);
          det.tags.forEach(function (x) { kv(p, x[0].charAt(0).toUpperCase() + x[0].slice(1), x[1]); });
          if (!det.codec) p.appendChild(el('p', 'rp-sheet__s', 'No se pudo leer más detalle de este archivo.'));
        } else {
          hItem(p, 'Ver el detalle técnico (códec, bitrate, etiquetas)', function () {
            ocupado('Analizando…');
            var tam = (esCur && cur.tam) || it.size;
            var leer = tam > MAX_ENTERO && R
              ? R.leer({ src: it.src, off: 0, len: 4 * MB }).then(function (r) { return b64aU8(r.b64).buffer; })
              : bytesDe(it);
            leer.then(function (buf) { return convertir('info', buf.slice(0)); })
              .then(function (r) { libre(); armar(leerInfo(r && r.log)); })
              .catch(function () { libre(); toast('No se pudo analizar', true); });
          });
        }
      });
    }
    armar(esCur && cur.detalle && cur.detalle.codec ? cur.detalle : null);
  }

  function hojaItem(it, op) {
    hoja(function (p) {
      hTitulo(p, it.name, it.sub || fmtTam(it.size));
      if (op.tocar) hItem(p, 'Reproducir', op.tocar);
      if (op.despues) hItem(p, 'Que suene después del actual', op.despues);
      if (op.alFinal) hItem(p, 'Sumar al final de la cola', op.alFinal);
      hItem(p, 'Compartir…', function () { hojaExportar(it, 'compartir'); });
      hItem(p, R ? 'Guardar en Descargas/Claraboya…' : 'Guardar…', function () { hojaExportar(it, 'guardar'); });
      hItem(p, 'Información', function () { hojaInfo(it); });
      if (op.subir) hItem(p, 'Subir', op.subir);
      if (op.bajar) hItem(p, 'Bajar', op.bajar);
      if (op.quitar) hItem(p, op.quitarTxt || 'Quitar', op.quitar, 'is-danger');
    });
  }

  /* ---------- cola ---------- */
  function ponerCola(items, desde) {
    S.cola = items.map(limpiarItem).filter(Boolean).slice(0, 5000);
    guardar();
    cargar(Math.max(0, Math.min(desde, S.cola.length - 1)), true);
    if (S.pestana === 'cola') listar();
  }
  function sumar(items, sonarYa, alFinal) {
    var ok = items.map(limpiarItem).filter(Boolean);
    if (!ok.length) return;
    var en = S.idx >= 0 && !alFinal ? S.idx + 1 : S.cola.length;
    S.cola.splice.apply(S.cola, [en, 0].concat(ok));
    if (S.cola.length > 5000) S.cola.length = 5000;
    guardar();
    if (sonarYa || S.idx < 0) cargar(en, !!sonarYa);
    else { toast(ok.length > 1 ? ok.length + ' audios sumados a la cola' : 'Sumado a la cola'); dibujarReproductor(); }
    if (S.pestana === 'cola' || S.pestana === 'rec') listar();
  }
  function fila(titulo, sub, ico, alTocar, alMas, actual) {
    var r = el('div', 'rp-row' + (actual ? ' is-current' : ''));
    r.appendChild(el('span', 'rp-row__ico', ico));
    var tx = el('button', 'rp-row__txt');
    tx.type = 'button';
    tx.appendChild(el('span', 'rp-row__t', titulo));
    if (sub) tx.appendChild(el('span', 'rp-row__s', sub));
    tx.addEventListener('click', alTocar);
    r.appendChild(tx);
    if (alMas) {
      var m = el('button', 'rp-row__more');
      m.type = 'button';
      icono(m, 'mas');
      m.setAttribute('aria-label', 'Opciones de ' + titulo);
      m.addEventListener('click', alMas);
      r.appendChild(m);
    }
    return r;
  }
  function marcarListas() {
    var s = S.cola[S.idx] && S.cola[S.idx].src;
    document.querySelectorAll('#rpLista .rp-row').forEach(function (r) { r.classList.toggle('is-current', !!s && r.dataset.src === s); });
  }
  function vacio(v, titulo, txt, btn) {
    var e = el('div', 'rp-empty');
    e.appendChild(el('p', 'rp-empty__t', titulo));
    if (txt) e.appendChild(el('p', 'hint', txt));
    if (btn) e.appendChild(btn);
    v.appendChild(e);
  }
  function cabecera(v, txt, boton) {
    var h = el('div', 'rp-listhead');
    h.appendChild(el('span', '', txt));
    if (boton) h.appendChild(boton);
    v.appendChild(h);
  }
  function boton(txt, fn, cls) {
    var b = el('button', 'btn small ' + (cls || 'ghost'), txt);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }

  function verCola(v) {
    if (!S.cola.length) {
      vacio(v, 'La cola está vacía.', R
        ? 'Desde WhatsApp: mantené apretado el audio → Compartir → Claraboya. O tocá el archivo y elegí «Abrir con Claraboya».'
        : 'Abrí audios de tu compu o tu teléfono, o arrastralos a esta página.', boton('Abrir archivos', abrirArchivos, 'primary'));
      return;
    }
    cabecera(v, S.cola.length + (S.cola.length === 1 ? ' audio' : ' audios'), boton('Vaciar', function () {
      CB.confirm('¿Vaciar la cola? Los archivos no se borran.', 'Vaciar').then(function (si) {
        if (!si) return;
        parar(); cur = null; S.cola = []; S.idx = -1; S.pos = 0; guardar(); avisarSistema(); dibujarReproductor(); listar();
      });
    }));
    S.cola.forEach(function (it, i) {
      var r = fila(it.name, [it.sub, fmtTam(it.size)].filter(Boolean).join(' · '), ext(it.name),
        function () { if (i === S.idx && cur) alternar(); else cargar(i, true); },
        function () {
          hojaItem(it, {
            tocar: function () { cargar(i, true); },
            subir: i > 0 ? function () { mover(i, -1); } : null,
            bajar: i < S.cola.length - 1 ? function () { mover(i, 1); } : null,
            quitar: function () { quitar(i); }, quitarTxt: 'Quitar de la cola'
          });
        }, i === S.idx);
      r.dataset.src = it.src;
      v.appendChild(r);
    });
  }
  function mover(i, d) {
    var j = i + d, x = S.cola.splice(i, 1)[0];
    S.cola.splice(j, 0, x);
    if (S.idx === i) S.idx = j; else if (S.idx === j) S.idx = i;
    guardar(); listar(); avisarSistema();
  }
  function quitar(i) {
    S.cola.splice(i, 1);
    if (i === S.idx) { parar(); cur = null; S.pos = 0; S.idx = S.cola.length ? Math.min(i, S.cola.length - 1) : -1; }
    else if (i < S.idx) S.idx--;
    guardar(); dibujarReproductor(); listar(); avisarSistema();
  }

  /* ---------- recibidos ---------- */
  function verRecibidos(v) {
    var caja = el('div');
    v.appendChild(caja);
    caja.appendChild(el('p', 'rp-loading', 'Cargando…'));
    R.listarRecibidos().then(function (r) {
      if (S.pestana !== 'rec') return;
      caja.textContent = '';
      var lista = (r && r.items || []).sort(function (a, b) { return b.mtime - a.mtime; });
      if (!lista.length) {
        vacio(caja, 'Todavía no llegó ningún audio.', 'Todo lo que abras o compartas desde otra app (WhatsApp, Telegram, Gmail, Drive…) queda guardado acá para volver a escucharlo.');
        return;
      }
      var tot = lista.reduce(function (s, x) { return s + (x.size || 0); }, 0);
      cabecera(caja, lista.length + ' · ' + fmtTam(tot), boton('Borrar…', function () {
        hoja(function (p) {
          hTitulo(p, 'Borrar recibidos', 'Se borran las copias guardadas en Claraboya, no los originales de WhatsApp.');
          hItem(p, 'Los de más de 30 días', function () { borrarRec(lista.filter(function (x) { return Date.now() - x.mtime > 30 * 864e5; })); }, 'is-danger');
          hItem(p, 'Todos', function () { borrarRec(lista); }, 'is-danger');
        });
      }));
      var items = lista.map(function (x) { return { src: x.src, name: x.name, size: x.size, sub: 'Recibido ' + fecha(x.mtime) }; });
      var actual = S.cola[S.idx] && S.cola[S.idx].src;
      items.forEach(function (it, i) {
        var f = fila(it.name, it.sub + ' · ' + fmtTam(it.size), ext(it.name), function () { ponerCola(items, i); },
          function () {
            hojaItem(it, {
              tocar: function () { ponerCola(items, i); },
              despues: function () { sumar([it], false); },
              alFinal: function () { sumar([it], false, true); },
              quitar: function () { borrarRec([it]); }, quitarTxt: 'Borrar'
            });
          }, it.src === actual);
        f.dataset.src = it.src;
        caja.appendChild(f);
      });
    });
  }
  function borrarRec(lista) {
    if (!lista.length) { toast('No hay nada para borrar'); return; }
    CB.confirm(lista.length === 1 ? '¿Borrar «' + lista[0].name + '»?' : '¿Borrar ' + lista.length + ' audios recibidos?', 'Borrar').then(function (si) {
      if (!si) return;
      var n = 0;
      var p = Promise.resolve();
      lista.forEach(function (x) {
        p = p.then(function () { return R.borrarRecibido({ src: x.src }); }).then(function (r) {
          if (!r || !r.ok) return;
          n++;
          var qi = S.cola.findIndex(function (q) { return q.src === x.src; });
          if (qi >= 0) quitar(qi);
        });
      });
      p.then(function () { toast(n === 1 ? '1 borrado' : n + ' borrados'); listar(); });
    });
  }

  /* ---------- biblioteca ---------- */
  var biblio = null, busqueda = '', mostrar = 200, denegado = false;
  function verBiblioteca(v) {
    if (!biblio) {
      var e = el('div', 'rp-empty');
      e.appendChild(el('p', 'rp-empty__t', 'Toda la música y los audios del teléfono.'));
      e.appendChild(el('p', 'hint', denegado
        ? 'El permiso quedó rechazado. Abrí los ajustes de la app → Permisos → Música y audio → Permitir.'
        : 'Claraboya necesita permiso para leer la música y los audios del teléfono.'));
      var b = boton(denegado ? 'Abrir ajustes de la app' : 'Permitir acceso', function () {
        if (denegado) { R.abrirAjustes(); denegado = false; return; }
        R.biblioteca({ pedir: true }).then(function (r) {
          if (r && r.ok) { biblio = r.items || []; listar(); return; }
          if (r && r.deNuevo === false) denegado = true;
          listar();
        });
      }, 'primary');
      e.appendChild(b);
      v.appendChild(e);
      R.tienePermisoBiblioteca().then(function (r) {
        if (!r || !r.ok) return;
        b.textContent = 'Cargando…';
        b.disabled = true;
        return R.biblioteca({ pedir: false }).then(function (x) {
          if (x && x.ok) { biblio = x.items || []; if (S.pestana === 'lib') listar(); }
          else { b.textContent = 'Permitir acceso'; b.disabled = false; }
        });
      });
      return;
    }
    var bar = el('div', 'rp-bar');
    var q = el('input');
    q.type = 'search'; q.placeholder = 'Buscar en ' + biblio.length + ' audios'; q.value = busqueda;
    q.setAttribute('aria-label', 'Buscar en la biblioteca');
    q.addEventListener('input', function () { busqueda = q.value.slice(0, 80); mostrar = 200; listaBiblio(); });
    bar.appendChild(q);
    bar.appendChild(boton(S.orden === 'az' ? 'A-Z' : 'Recientes', function () { S.orden = S.orden === 'az' ? 'rec' : 'az'; guardar(); listar(); }));
    v.appendChild(bar);
    var caja = el('div');
    caja.id = 'rpBiblio';
    v.appendChild(caja);
    listaBiblio();
  }
  function sinTildes(t) { return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function listaBiblio() {
    var caja = $('rpBiblio');
    if (!caja) return;
    caja.textContent = '';
    var term = sinTildes(busqueda).split(/\s+/).filter(Boolean), a = biblio;
    if (term.length) a = a.filter(function (x) {
      var h = sinTildes(x.title + ' ' + x.artist + ' ' + x.album + ' ' + x.folder + ' ' + x.name);
      return term.every(function (t) { return h.indexOf(t) >= 0; });
    });
    if (S.orden === 'az') a = a.slice().sort(function (x, y) { return (x.title || x.name).localeCompare(y.title || y.name, 'es'); });
    if (!a.length) { caja.appendChild(el('p', 'rp-loading', 'Nada coincide.')); return; }
    var items = a.map(function (x) { return { src: x.src, name: x.title || x.name, size: x.size, sub: [x.artist, x.folder].filter(Boolean).join(' · ') }; });
    var actual = S.cola[S.idx] && S.cola[S.idx].src;
    a.slice(0, mostrar).forEach(function (x, i) {
      var it = items[i];
      var f = fila(it.name, [it.sub, x.dur ? fmtT(x.dur / 1000, true) : ''].filter(Boolean).join(' · '), ext(x.name), function () { ponerCola(items, i); },
        function () { hojaItem(it, { tocar: function () { ponerCola(items, i); }, despues: function () { sumar([it], false); }, alFinal: function () { sumar([it], false, true); } }); },
        it.src === actual);
      f.dataset.src = it.src;
      caja.appendChild(f);
    });
    if (a.length > mostrar) {
      var m = boton('Mostrar más (' + (a.length - mostrar) + ')', function () { mostrar += 300; listaBiblio(); });
      m.classList.add('rp-more');
      caja.appendChild(m);
    }
  }

  /* ---------- carpetas ---------- */
  var pila = [], carpetaDatos = null;
  function verCarpetas(v) {
    if (pila.length) { navegar(v); return; }
    var bar = el('div', 'rp-bar');
    bar.appendChild(boton('＋ Agregar carpeta', function () {
      R.agregarCarpeta().then(function (r) { if (r && r.ok) { toast('Carpeta agregada'); listar(); } });
    }, 'primary'));
    v.appendChild(bar);
    var caja = el('div');
    v.appendChild(caja);
    R.carpetas().then(function (r) {
      if (S.pestana !== 'dir' || pila.length) return;
      var lista = r && r.items || [];
      if (!lista.length) {
        caja.appendChild(el('p', 'hint rp-pad', 'Ideal para las notas de voz de WhatsApp, que no aparecen en Biblioteca. Al tocar «Agregar carpeta» el selector arranca en la carpeta de WhatsApp: entrá a «WhatsApp Voice Notes» (o «WhatsApp Audio») y tocá «Usar esta carpeta» → «Permitir».'));
        caja.appendChild(el('p', 'hint rp-pad', 'Si no arranca ahí, está en: Android › media › com.whatsapp › WhatsApp › Media.'));
        return;
      }
      lista.forEach(function (c) {
        caja.appendChild(fila(c.name, 'Carpeta', '📁', function () { pila = [{ uri: c.uri, id: '', name: c.name }]; carpetaDatos = null; listar(); },
          function () { hoja(function (p) { hTitulo(p, c.name); hItem(p, 'Quitar de Claraboya', function () { R.quitarCarpeta({ uri: c.uri }).then(listar); }, 'is-danger'); }); }));
      });
    });
  }
  function navegar(v) {
    var top = pila[pila.length - 1];
    var miga = el('div', 'rp-crumb');
    var ini = el('button', '', 'Carpetas');
    ini.type = 'button';
    ini.addEventListener('click', function () { pila = []; listar(); });
    miga.appendChild(ini);
    pila.forEach(function (d, i) {
      miga.appendChild(el('span', '', '›'));
      var b = el('button', '', d.name);
      b.type = 'button';
      b.addEventListener('click', function () { pila = pila.slice(0, i + 1); carpetaDatos = null; listar(); });
      miga.appendChild(b);
    });
    v.appendChild(miga);
    var caja = el('div');
    v.appendChild(caja);
    var clave = top.uri + '|' + top.id;
    if (!carpetaDatos || carpetaDatos.clave !== clave) {
      caja.appendChild(el('p', 'rp-loading', 'Cargando…'));
      R.listarCarpeta({ uri: top.uri, id: top.id }).then(function (r) {
        if (S.pestana !== 'dir' || pila[pila.length - 1] !== top) return;
        carpetaDatos = Object.assign({ clave: clave }, r && r.ok ? r : { ok: false });
        listar();
      });
      return;
    }
    if (!carpetaDatos.ok) { vacio(caja, 'No se pudo abrir la carpeta.', 'Quitala y volvé a agregarla.'); return; }
    var numericas = carpetaDatos.dirs.every(function (d) { return /^\d+$/.test(d.name); });
    var dirs = carpetaDatos.dirs.slice().sort(function (a, b) { return numericas ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name, 'es'); });
    var archivos = carpetaDatos.files.slice().sort(function (a, b) { return b.mtime - a.mtime; });
    var items = archivos.map(function (f) { return { src: f.src, name: f.name, size: f.size, sub: fecha(f.mtime) }; });
    if (archivos.length) cabecera(caja, archivos.length + ' audios', boton('▶ Escuchar todo', function () { ponerCola(items, 0); }));
    dirs.forEach(function (d) {
      caja.appendChild(fila(d.name, '', '📁', function () { pila.push({ uri: top.uri, id: d.id, name: d.name }); carpetaDatos = null; listar(); }));
    });
    var actual = S.cola[S.idx] && S.cola[S.idx].src;
    items.forEach(function (it, i) {
      var f = fila(it.name, [it.sub, fmtTam(it.size)].filter(Boolean).join(' · '), ext(it.name), function () { ponerCola(items, i); },
        function () { hojaItem(it, { tocar: function () { ponerCola(items, i); }, despues: function () { sumar([it], false); }, alFinal: function () { sumar([it], false, true); } }); },
        it.src === actual);
      f.dataset.src = it.src;
      caja.appendChild(f);
    });
    if (!dirs.length && !archivos.length) vacio(caja, 'No hay audios en esta carpeta.');
  }

  /* ---------- pestañas ---------- */
  function listar() {
    var v = $('rpLista');
    v.textContent = '';
    document.querySelectorAll('#rpTabs [data-t]').forEach(function (b) {
      var on = b.dataset.t === S.pestana;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (S.pestana === 'rec' && R) verRecibidos(v);
    else if (S.pestana === 'lib' && R) verBiblioteca(v);
    else if (S.pestana === 'dir' && R) verCarpetas(v);
    else verCola(v);
  }
  document.querySelectorAll('#rpTabs [data-t]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (S.pestana === 'dir' && b.dataset.t === 'dir') pila = [];
      S.pestana = b.dataset.t; guardar(); listar();
    });
  });

  /* ---------- abrir ---------- */
  function abrirArchivos() {
    if (R) {
      R.elegirArchivos().then(function (r) {
        var items = r && r.items || [];
        if (items.length) sumar(items, true);
      }).catch(function () { /* canceló */ });
      return;
    }
    $('rpFile').click();
  }
  function sumarArchivosWeb(lista) {
    var items = Array.prototype.slice.call(lista || []).filter(function (f) { return f && f.size > 0; }).slice(0, 500).map(function (f) {
      var id = 'web:' + (++nWeb);
      archivosWeb.set(id, f);
      return { src: id, name: f.name || 'audio', size: f.size, sub: 'Abierto en esta visita' };
    });
    if (items.length) sumar(items, true);
  }
  $('rpFile').addEventListener('change', function () { sumarArchivosWeb(this.files); this.value = ''; });
  $('bAbrir').addEventListener('click', abrirArchivos);
  if (!R) {
    document.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0) { e.preventDefault(); document.body.classList.add('rp-drop'); } });
    document.addEventListener('dragleave', function (e) { if (!e.relatedTarget) document.body.classList.remove('rp-drop'); });
    document.addEventListener('drop', function (e) {
      document.body.classList.remove('rp-drop');
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      sumarArchivosWeb(e.dataTransfer.files);
    });
  }

  // lo que llega desde otra app (Abrir con / Compartir)
  function tomarRecibidos() {
    if (!R) return;
    R.tomarRecibidos().then(function (r) {
      var items = (r && r.items || []).map(function (x) { return Object.assign({}, x, { sub: 'Recibido' }); });
      if (r && r.copiando) ocupado('Recibiendo audio…'); else libre();
      if (r && r.fallas && !items.length) { toast('No se pudo abrir el archivo', true); return; }
      if (r && r.fallas) toast(r.fallas + ' archivo(s) no se pudieron abrir', true);
      if (items.length) {
        sumar(items, S.autoplay);
        $('rpPlayer').scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    });
  }

  /* ---------- mini reproductor (cuando el grande queda fuera de la pantalla) ---------- */
  var grandeVisible = true;
  function miniVisible() {
    var oculto = grandeVisible || !S.cola[S.idx];
    $('rpMini').hidden = oculto;
    document.body.classList.toggle('rp-mini-on', !oculto);
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { grandeVisible = e[0].isIntersecting; miniVisible(); }).observe($('rpPlayer'));
  }

  /* ---------- ajustes ---------- */
  $('bVel').addEventListener('click', function () {
    hoja(function (p) {
      hTitulo(p, 'Velocidad', 'Sin cambiar el tono de la voz.');
      hBotones(p, VELOCIDADES, S.vel, function (v) { S.vel = v; guardar(); audio.playbackRate = v; dibujarReproductor(); });
    });
  });
  $('bVol').addEventListener('click', function () {
    hoja(function (p) {
      hTitulo(p, 'Volumen extra', 'Para audios grabados muy bajo. Tiene un limitador para que no sature.');
      hBotones(p, VOLUMENES, S.vol, function (v) { S.vol = v; guardar(); aplicarVolumen(); dibujarReproductor(); });
    });
  });
  $('bRep').addEventListener('click', function () {
    S.rep = S.rep === 'no' ? 'todas' : S.rep === 'todas' ? 'una' : 'no';
    guardar(); dibujarReproductor(); avisarSistema();
    toast(S.rep === 'no' ? 'Sin repetir' : S.rep === 'una' ? 'Repite este audio' : 'Repite toda la cola');
  });
  $('bMas').addEventListener('click', function () {
    var it = S.cola[S.idx];
    if (!it) return;
    hoja(function (p) {
      hTitulo(p, it.name, subtitulo());
      hItem(p, 'Compartir…', function () { hojaExportar(it, 'compartir'); });
      hItem(p, R ? 'Guardar en Descargas/Claraboya…' : 'Guardar…', function () { hojaExportar(it, 'guardar'); });
      hItem(p, 'Información', function () { hojaInfo(it); });
      if (R) hItem(p, S.autoplay ? 'Lo que llega de otra app: empieza a sonar (cambiar)' : 'Lo que llega de otra app: solo se suma a la cola (cambiar)', function () {
        S.autoplay = !S.autoplay; guardar();
        toast(S.autoplay ? 'Lo que llegue va a empezar a sonar' : 'Lo que llegue se suma a la cola sin sonar');
      });
      if (R) hItem(p, 'Permitir los controles en la notificación', function () { R.pedirAvisos(); });
      hItem(p, 'Diagnóstico (si un audio no abre)', function () {
        hoja(function (q) {
          hTitulo(q, 'Diagnóstico', 'Si un audio no abre, mandale una captura de esto al estudio.');
          q.appendChild(el('pre', 'rp-pre', (navigator.userAgent.replace(/^.*?(Chrome\/[0-9.]+).*$/, '$1')) + (R ? ' · app Android' : ' · web') + '\n' + (LOG.slice(-60).join('\n') || '(vacío)')));
        });
      });
    });
  });

  /* ---------- arranque ---------- */
  icono($('bAnt'), 'ant'); icono($('bSig'), 'sig'); icono($('bAtras'), 'atras'); icono($('bAdel'), 'adel'); icono($('bMas'), 'mas'); icono($('rpMiniNext'), 'sig');
  $('bPlay').addEventListener('click', alternar);
  $('rpMiniPlay').addEventListener('click', alternar);
  $('rpMiniNext').addEventListener('click', function () { siguiente(false); });
  $('rpMiniOpen').addEventListener('click', function () { $('rpPlayer').scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  $('bAnt').addEventListener('click', anterior);
  $('bSig').addEventListener('click', function () { siguiente(false); });
  $('bAtras').addEventListener('click', function () { correr(-10); });
  $('bAdel').addEventListener('click', function () { correr(10); });
  window.addEventListener('resize', onda);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (cur) { S.pos = audio.currentTime || 0; guardar(); } return; }
    if (useNat) natSync().then(function () { botones(); fire('timeupdate'); onda(); });
  });
  // al irse de la página: lo de la página deja de sonar; el reproductor de Android sigue
  window.addEventListener('pagehide', function () {
    if (cur) S.pos = audio.currentTime || 0;
    guardarYa();
    if (R && !useNat) R.cerrarAviso();
  });
  // el botón atrás de Android cierra primero la hoja abierta
  window.CBCerrarCapa = cerrarHoja;

  document.body.classList.toggle('rp-web', !R);
  dibujarReproductor();
  listar();

  if (R) {
    R.addListener('llegaron', tomarRecibidos);
    R.addListener('recibiendo', function () { ocupado('Recibiendo audio…'); });
    R.addListener('orden', function (e) { orden(e && e.c); });
    R.addListener('nativo', eventoNativo);
    tomarRecibidos();
    // si el reproductor de Android quedó sonando (por ejemplo, volviste de otra herramienta), se retoma
    R.nEstado().then(function (st) {
      if (!st || !st.activo || cur) return;
      var i = S.cola.findIndex(function (x) { return x.src === st.src; });
      if (i < 0) return;
      S.idx = i;
      cur = { item: S.cola[i], tok: ++tok, cargando: false, info: null, nativo: true, picos: null, error: '', tam: S.cola[i].size, t0: Date.now() };
      useNat = true;
      nat.pos = st.pos; nat.dur = st.dur; nat.vel = st.vel || S.vel; nat.sonando = !!st.sonando; nat.t = performance.now();
      if (nat.sonando) natSondeo();
      var t = cur.tok;
      R.leer({ src: st.src, off: 0, len: 65536 }).then(function (r) {
        if (t !== tok) return;
        cur.info = sniff(b64aU8(r.b64));
        dibujarReproductor();
        hacerPicos(t);
      });
      dibujarReproductor();
      animar();
    });
  }

  // para las pruebas automáticas
  window.__rp = { get cur() { return cur; }, get S() { return S; }, audio: audio, sniff: sniff, cargar: cargar, LOG: LOG, sumar: sumar, sumarArchivosWeb: sumarArchivosWeb };
})();
