/* Devoluciones: notas con el minuto sobre lo que está sonando, y aprobar una versión. Vive adentro de la barra para escuchar.
   window.PortalNotas = { iniciar({ api, esc, quien }), cargar(cliente, como), mostrar(archivo), recibir(charla), archivos(lista) }
   Las notas del cliente quedan sin mandar hasta que manda la ronda del tema: ahí salen todas juntas. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var api, esc, admin = false, como = null, turno = 0, archivo = null, escribiendo = null, C = { notas: {}, aprobadas: {} };
  function reloj(s) { return Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2); }
  function dia(t) { return new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }); }
  var de = function (id) { return C.notas[id] || []; }, porId = {};
  // las notas sin mandar, por tema: { tema: { n, id } }
  function pendientes() {
    var r = {};
    Object.keys(C.notas).forEach(function (id) { C.notas[id].forEach(function (n) { if (n.borrador) { (r[n.borrador] = r[n.borrador] || { n: 0, id: id }).n++; } }); });
    return r;
  }
  function numero(tema) { var n = ((C.rondas || {})[tema] || 0) + 1; return n + (C.incluidas && n <= C.incluidas ? ' de ' + C.incluidas : ''); }
  function pasada(tema) { return !!C.incluidas && ((C.rondas || {})[tema] || 0) >= C.incluidas; }
  function pintarRondas() {
    var p = admin ? {} : pendientes(), temas = Object.keys(p);
    $('cajaRonda').hidden = !temas.length;
    $('ronda').innerHTML = temas.map(function (t) {
      return '<div class="lk__f"><span><b>' + esc(t) + '</b><small>' + p[t].n + (p[t].n === 1 ? ' nota' : ' notas') + ' · ronda ' + numero(t) + (pasada(t) ? ' (fuera de las incluidas: la charlamos)' : '') + '</small></span><button type="button" class="nt__b" data-ronda="' + esc(t) + '">Mandar</button></div>';
    }).join('');
    var t = archivo && archivo.tema, mias = t && p[t];
    $('ntRonda').hidden = !mias;
    if (mias) $('ntRondaT').textContent = (mias.n === 1 ? '1 nota sin mandar' : mias.n + ' notas sin mandar') + '. ' + (pasada(t) ? 'Ya usaste las ' + C.incluidas + ' rondas incluidas: mandala igual y lo charlamos.' : 'Sería la ronda ' + numero(t) + '.');
  }
  function mandarRonda(tema, b) {
    if (b.getAttribute('data-seguro') !== '1') { b.setAttribute('data-seguro', '1'); b.textContent = '¿Están todas?'; setTimeout(function () { if (b.isConnected && !b.disabled) { b.removeAttribute('data-seguro'); b.textContent = 'Mandar'; } }, 4000); return; }
    var p = pendientes()[tema], f = p && porId[p.id], este = turno; if (!f) return;
    b.disabled = true;
    api('ronda', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ oir: f.oir, nombre: f.nombre, tema: tema }) }).then(function (r) {
      if (r.__status !== 200) throw new Error(r.error || 'No se pudo. Probá de nuevo.');
      if (este === turno) { C = r; pintar(); }
      b.disabled = false; b.removeAttribute('data-seguro'); b.textContent = 'Mandar';
    }).catch(function (e) { b.disabled = false; b.removeAttribute('data-seguro'); b.textContent = 'Reintentar'; b.title = e.message; if (archivo) error(e); });
  }
  $('ronda').addEventListener('click', function (e) { var b = e.target.closest('[data-ronda]'); if (b) mandarRonda(b.getAttribute('data-ronda'), b); });
  $('ntMandar').addEventListener('click', function () { if (archivo) mandarRonda(archivo.tema, this); });

  function chips() {
    document.querySelectorAll('[data-nf]').forEach(function (s) {
      var id = s.getAttribute('data-nf'), n = de(id).filter(function (x) { return !x.hecho; }).length, ok = C.aprobadas[id];
      s.innerHTML = (ok ? '<i class="nt__ok">Aprobada</i>' : '') + (n ? '<i>' + n + (n === 1 ? ' nota' : ' notas') + '</i>' : '');
    });
  }
  function marcas() {
    var d = window.PortalEscuchar.duracion();
    $('rpMarcas').innerHTML = archivo && d ? de(archivo.id).filter(function (n) { return n.seg !== null && n.seg <= d; }).map(function (n) { return '<i' + (n.hecho ? ' data-h' : '') + ' style="left:' + (n.seg / d * 100).toFixed(2) + '%"></i>'; }).join('') : '';
  }
  function pintar() {
    chips(); marcas(); pintarRondas(); window.PortalSalida.pintar(C);
    if (!archivo) return;
    var l = de(archivo.id), ok = C.aprobadas[archivo.id];
    $('ntVer').textContent = l.length ? 'Notas (' + l.length + ')' : 'Notas';
    $('ntVer').hidden = !l.length;
    $('ntAprobar').hidden = !archivo.aprobable && !ok;
    $('ntAprobar').textContent = ok ? '✓ Aprobada' : 'Aprobar esta versión';
    $('ntAprobar').setAttribute('aria-pressed', ok ? 'true' : 'false');
    if (!l.length) $('ntLista').hidden = true;
    $('ntVer').setAttribute('aria-expanded', String(!$('ntLista').hidden));
    $('ntLista').innerHTML = l.map(function (n) {
      var mia = admin || n.de === 'cliente';
      return '<div class="nt__n"' + (n.hecho ? ' data-hecho' : '') + '>' + (n.seg === null ? '<span class="nt__t">General</span>' : '<button type="button" class="nt__t" data-ir="' + n.seg + '" aria-label="Ir al ' + reloj(n.seg) + '">' + reloj(n.seg) + '</button>') +
        '<span class="nt__x"><span>' + esc(n.texto).replace(/\n/g, '<br>') + '</span><small>' + esc(n.quien) + ' · ' + dia(n.t) + (n.borrador ? ' · sin mandar' : n.hecho ? ' · hecho' : '') + '</small><span class="nt__bs">' +
        (admin ? '<button type="button" class="nt__b" data-hecho="' + (n.hecho ? '' : '1') + '" data-id="' + esc(n.id) + '">' + (n.hecho ? 'Reabrir' : 'Hecho') + '</button>' : '') +
        (mia ? '<button type="button" class="nt__b" data-borrar data-id="' + esc(n.id) + '">Borrar</button>' : '') + '</span></span></div>';
    }).join('') + (l.length > 1 ? '<button type="button" class="nt__b" data-copiar>Copiar todas</button>' : '');
  }
  function mandar(ruta, datos) {
    datos.oir = archivo.oir; datos.nombre = archivo.nombre; datos.tema = archivo.tema; if (como) datos.como = como;
    var este = turno;
    return api(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }).then(function (r) {
      if (r.__status !== 200) throw new Error(r.error || 'No se pudo. Probá de nuevo.');
      if (este === turno) { C = r; pintar(); }
    });
  }
  function aviso(t) { $('ntAviso').textContent = t || ''; $('ntAviso').hidden = !t; }
  var error = function (e) { aviso(e && e.message && !/fetch/i.test(e.message) ? e.message : 'Sin conexión. Probá de nuevo.'); };

  function abrir() {
    escribiendo = Math.floor(window.PortalEscuchar.tiempo());
    $('ntForm').hidden = false; $('ntNueva').hidden = true; aviso('');
    $('ntMin').textContent = 'En ' + reloj(escribiendo); $('ntConMin').checked = true;
    $('ntTexto').focus();
  }
  function cerrar() { escribiendo = null; $('ntForm').hidden = true; $('ntNueva').hidden = false; $('ntTexto').value = ''; aviso(''); }

  $('ntNueva').addEventListener('click', abrir);
  $('ntCancelar').addEventListener('click', cerrar);
  $('ntForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var t = $('ntTexto').value.trim(); if (!t) { aviso('Escribí la nota.'); return; }
    $('ntEnviar').disabled = true;
    mandar('nota', { texto: t, seg: $('ntConMin').checked ? escribiendo : null }).then(function () { cerrar(); $('ntLista').hidden = false; pintar(); }, error).then(function () { $('ntEnviar').disabled = false; });
  });
  $('ntVer').addEventListener('click', function () { $('ntLista').hidden = !$('ntLista').hidden; pintar(); });
  $('ntAprobar').addEventListener('click', function () {
    var ok = !!C.aprobadas[archivo.id], b = this;
    if (b.getAttribute('data-seguro') !== '1') {   // dos toques: no se aprueba sin querer
      b.setAttribute('data-seguro', '1'); b.textContent = ok ? 'Tocá de nuevo para sacarla' : 'Tocá de nuevo para aprobarla';
      setTimeout(function () { if (b.getAttribute('data-seguro')) { b.removeAttribute('data-seguro'); pintar(); } }, 4000);
      return;
    }
    b.removeAttribute('data-seguro'); b.disabled = true; aviso('');
    mandar('aprobar', { si: !ok }).catch(function (e) { pintar(); error(e); }).then(function () { b.disabled = false; });
  });
  $('ntLista').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-ir')) return window.PortalEscuchar.ir(+b.getAttribute('data-ir'));
    if (b.hasAttribute('data-copiar')) {
      var txt = archivo.nombre + '\n' + de(archivo.id).map(function (n) { return (n.seg === null ? 'General' : reloj(n.seg)) + ' – ' + n.texto; }).join('\n');
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { b.textContent = 'Copiadas'; }, function () { window.prompt('Copiá las notas:', txt); });
      return;
    }
    if (b.hasAttribute('data-borrar') && b.getAttribute('data-seguro') !== '1') { b.setAttribute('data-seguro', '1'); b.textContent = '¿Borrar?'; return; }
    b.disabled = true;
    mandar('nota-cambio', b.hasAttribute('data-borrar') ? { id: b.getAttribute('data-id'), borrar: true } : { id: b.getAttribute('data-id'), hecho: !!b.getAttribute('data-hecho') }).catch(function (x) { b.disabled = false; error(x); });
  });

  window.PortalNotas = {
    iniciar: function (o) { api = o.api; esc = o.esc; admin = !!o.admin; $('ntEnviar').textContent = admin ? 'Mandar' : 'Guardar nota'; },
    cargar: function (nombreComo) {
      como = nombreComo || null; C = { notas: {}, aprobadas: {} }; archivo = null; cerrar(); $('ntLista').hidden = true;
      var este = ++turno;
      return api('charla' + (como ? '?como=' + encodeURIComponent(como) : '')).then(function (r) { if (este === turno && r.__status === 200) { C = r; pintar(); } }).catch(function () { /* sin notas por ahora */ });
    },
    mostrar: function (a) { if (!archivo || archivo.id !== a.id) { archivo = a; cerrar(); $('ntLista').hidden = !de(a.id).length; } pintar(); },
    archivos: function (l) { porId = {}; l.forEach(function (f) { if (f.oir) porId[f.id] = f; }); },
    recibir: function (r) { C = r; pintar(); },
    marcas: marcas
  };
})();
