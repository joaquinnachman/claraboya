/* Ordena los archivos del cliente como están en su Drive y, adentro de cada carpeta, por lo que son.
   Los exports de Claraboya se llaman «2026-11-20 TEMA VARIANTE.mp3»: de ahí salen la fecha, el tema y si es
   una versión, un karaoke o «sin voz». Lo que no sigue ese formato (notas de voz, letras, fotos) va a su grupo. */
(function (raiz) {
  'use strict';
  function norm(s) { return String(s == null ? '' : s).normalize('NFC').toUpperCase().replace(/Ñ/g, '\u0001').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0001/g, 'Ñ').replace(/[^A-Z0-9Ñ]+/g, ' ').trim(); }
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
  function fechaCorta(ms) { var d = new Date(ms); if (isNaN(d)) return ''; return d.getDate() + ' ' + MESES[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''); }

  var VARIANTE = /\b(KARAOKE|INSTRUMENTAL|ACAPELLA|A CAPELLA|(?:SIN|SOLO|CON) (?:CLICK|CLIC|VOZ|VOCES|COROS|BATA|BATERIA|PERCUS|PERCUSION|BAJO|GTRS?|GUITARRAS?|PIANO|SYNTHS|SOLO)(?: FINAL)?|PARA EDIT)\b/;
  var FASE = /\b(PRE ?MIX|PREMASTER|MIX ?MASTER|MASTER|MIX|MEZCLA|DEMO|MAQUETA|TOTAL|FINAL|V ?\d+)(?=\b|V ?\d)/;
  function capital(s) { s = s.toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); }

  function clase(f) {
    var t = (f.tipo || '') + ' ' + f.nombre;
    if (/apps\.(document|spreadsheet|presentation)|pdf|msword|officedocument|text\//i.test(f.tipo || '')) return /spreadsheet|sheet/i.test(f.tipo) ? 'planilla' : 'texto';
    if (/^audio\//i.test(f.tipo || '') || /\.(wav|mp3|m4a|flac|aiff?|ogg|opus)$/i.test(f.nombre)) return 'audio';
    if (/^image\//i.test(f.tipo || '')) return 'imagen';
    if (/^video\//i.test(f.tipo || '')) return 'video';
    return /zip|rar|7z/i.test(t) ? 'zip' : 'otro';
  }

  /* Qué es un archivo: { grupo, tema, titulo, t (fecha del nombre o la de Drive) } */
  function leer(f) {
    var nombre = f.nombre.replace(/\.[a-z0-9]{2,5}$/i, '').trim(), k = clase(f), out = { f: f, clase: k, t: Date.parse(f.fecha) || 0, tema: '', titulo: nombre, grupo: 'otros' };
    if (k === 'texto') { out.grupo = 'letras'; return out; }
    if (k === 'imagen' || k === 'video') { out.grupo = 'fotos'; return out; }
    if (k !== 'audio') return out;
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ _-]*/.exec(nombre), resto = norm(m ? nombre.slice(m[0].length) : nombre);
    if (m) out.t = new Date(+m[1], +m[2] - 1, +m[3], 12).getTime();
    var v = VARIANTE.exec(resto), fase = FASE.exec(resto);
    // sin fecha y del teléfono, o marcado como referencia: es una maqueta, no una versión nuestra
    if (/\bREFERENCIA|\bREFE?\b|WHATSAPP|^AUD\b|^PTT\b/.test(resto) || (!m && !fase && !v)) { out.grupo = 'maquetas'; if (m) out.titulo = nombre.slice(m[0].length); return out; }
    var corte = Math.min(v ? v.index : 1e9, fase ? fase.index : 1e9);
    out.tema = corte < 1e9 ? resto.slice(0, corte).trim() : resto;
    if (v) { out.grupo = 'variantes'; out.titulo = capital(v[0]).replace('clic ', 'click ') + (m ? ' (' + fechaCorta(out.t) + ')' : ''); return out; }
    out.grupo = 'versiones';
    var que = fase ? resto.slice(fase.index) : '';
    out.titulo = que && !/^TOTAL$/.test(que)
      ? capital(que.replace(/MIX ?MASTER/, 'MEZCLA Y MASTER').replace(/\bPRE ?MIX/, 'PREMEZCLA').replace(/\bMIX/, 'MEZCLA').replace(/([A-Z])V ?(\d)/, '$1 V$2')).replace(/\bv(\d)/g, 'V$1').replace(/^V(\d+)$/, 'Versión $1')
      : 'Versión del ' + fechaCorta(out.t);
    return out;
  }

  var porFecha = function (a, b) { return b.t - a.t; };
  function grupos(items) {
    var g = { versiones: [], variantes: [], letras: [], maquetas: [], fotos: [], otros: [] };
    items.forEach(function (x) { g[x.grupo].push(x); });
    Object.keys(g).forEach(function (k) { g[k].sort(porFecha); });
    return g;
  }

  /* Una carpeta: si adentro hay exports de 3 temas o más (la típica «EXPORTS»), se separa por tema.
     Si la carpeta lleva el nombre de uno de esos temas, es de ese tema aunque haya nombres viejos o mal escritos. */
  function armarCarpeta(archivos, nombre) {
    var items = archivos.map(leer), temas = {};
    items.forEach(function (x) { if (x.tema) (temas[x.tema] = temas[x.tema] || []).push(x); });
    var claves = Object.keys(temas), esta = norm(nombre);
    if (claves.length < 3 || (esta && claves.some(function (k) { return k === esta || k.indexOf(esta) >= 0; }))) return { mezclada: false, grupos: grupos(items) };
    var lista = claves.map(function (k) { return { nombre: k, grupos: grupos(temas[k]), t: Math.max.apply(null, temas[k].map(function (x) { return x.t; })) }; }).sort(porFecha);
    return { mezclada: true, temas: lista, grupos: grupos(items.filter(function (x) { return !x.tema; })) };
  }

  function iniciales(s) { return norm(s).split(' ').map(function (p) { return p.charAt(0); }).join(''); }
  /* La carpeta de un tema de la planilla: mismo nombre, sin espacios, o la sigla (UTDS = Un tema de sigla). */
  function carpetaDeTema(nombre, carpetas) {
    var n = norm(nombre), junto = n.replace(/ /g, '');
    var hay = function (fn) { return carpetas.filter(fn)[0]; };
    return hay(function (c) { return norm(c.nombre) === n; }) || hay(function (c) { return norm(c.nombre).replace(/ /g, '') === junto; }) ||
      (junto.length > 2 && hay(function (c) { return iniciales(c.nombre) === junto; })) || null;
  }
  /* La última versión de un tema, esté en su carpeta o en una carpeta con varios. */
  function ultimaDeTema(nombre, carpeta, archivos) {
    var n = norm(nombre), c = archivos.filter(function (f) { return clase(f) === 'audio'; }).map(leer).filter(function (x) { return x.grupo === 'versiones' && (x.tema === n || (carpeta && x.f.en === carpeta.id)); });
    return c.sort(porFecha)[0] || null;
  }

  var api = { norm: norm, clase: clase, leer: leer, armarCarpeta: armarCarpeta, carpetaDeTema: carpetaDeTema, ultimaDeTema: ultimaDeTema, fechaCorta: fechaCorta, capital: capital };
  if (typeof module === 'object' && module.exports) module.exports = api; else raiz.PortalOrden = api;
})(typeof window === 'undefined' ? this : window);
