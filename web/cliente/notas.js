/* Devoluciones: notas con el minuto sobre lo que está sonando, y aprobar una versión. Vive adentro de la barra para escuchar.
   window.PortalNotas = { iniciar({ api, esc, quien }), cargar(cliente, como), mostrar(archivo), recibir(charla) } */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var api, esc, admin = false, como = null, turno = 0, archivo = null, escribiendo = null, C = { notas: {}, aprobadas: {} };
  function reloj(s) { return Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2); }
  function dia(t) { return new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }); }
  var de = function (id) { return C.notas[id] || []; };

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
    chips(); marcas(); window.PortalSalida.pintar(C);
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
        '<span class="nt__x"><span>' + esc(n.texto).replace(/\n/g, '<br>') + '</span><small>' + esc(n.quien) + ' · ' + dia(n.t) + (n.hecho ? ' · hecho' : '') + '</small><span class="nt__bs">' +
        (admin ? '<button type="button" class="nt__b" data-hecho="' + (n.hecho ? '' : '1') + '" data-id="' + esc(n.id) + '">' + (n.hecho ? 'Reabrir' : 'Hecho') + '</button>' : '') +
        (mia ? '<button type="button" class="nt__b" data-borrar data-id="' + esc(n.id) + '">Borrar</button>' : '') + '</span></span></div>';
    }).join('') + (l.length > 1 ? '<button type="button" class="nt__b" data-copiar>Copiar todas</button>' : '');
  }
  function mandar(ruta, datos) {
    datos.oir = archivo.oir; datos.nombre = archivo.nombre; if (como) datos.como = como;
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
    iniciar: function (o) { api = o.api; esc = o.esc; admin = !!o.admin; },
    cargar: function (nombreComo) {
      como = nombreComo || null; C = { notas: {}, aprobadas: {} }; archivo = null; cerrar(); $('ntLista').hidden = true;
      var este = ++turno;
      return api('charla' + (como ? '?como=' + encodeURIComponent(como) : '')).then(function (r) { if (este === turno && r.__status === 200) { C = r; pintar(); } }).catch(function () { /* sin notas por ahora */ });
    },
    mostrar: function (a) { if (!archivo || archivo.id !== a.id) { archivo = a; cerrar(); $('ntLista').hidden = !de(a.id).length; } pintar(); },
    recibir: function (r) { C = r; pintar(); },
    marcas: marcas
  };
})();
