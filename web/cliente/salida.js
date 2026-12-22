/* Dos cosas que hace el cliente con un tema: pasarle un link a alguien para que lo escuche, y «Listo para salir»
   (lo que falta para publicarlo cuando ya aprobó el master).
   window.PortalSalida = { iniciar({ api, esc, admin }), cliente(como), mostrar(archivo, tema), pintar(charla), temas(lista) } */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var WEB = 'https://claraboyaestudio.netlify.app';
  var api, esc, admin = false, como = null, archivo = null, masters = [], C = { salidas: {}, links: [], aprobadas: {} };
  var PASOS = [['portada', 'Portada', 'Cuadrada, de 3000 × 3000 píxeles, en JPG o PNG.'], ['creditos', 'Créditos', 'Quién compuso, tocó, grabó, mezcló y masterizó.'], ['distribuidora', 'Distribuidora', 'El master y la portada subidos a la que uses para llegar a Spotify y las demás.']];
  function dia(t) { return new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' }); }
  function mandar(ruta, d) {
    if (como) d.como = como;
    var este = como;
    return api(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }).then(function (r) {
      if (r.__status !== 200) throw new Error(r.error || 'No se pudo. Probá de nuevo.');
      if (este === como) window.PortalNotas.recibir(r);
      return r;
    }, function () { throw new Error('Sin conexión. Probá de nuevo.'); });
  }

  /* ---------- links ---------- */
  function filaLink(l, conTema) {
    return '<div class="lk__f"><span>' + (conTema ? '<b>' + esc(l.titulo) + '</b>' : '') + '<small>Vence el ' + esc(dia(l.x)) + '</small></span>' +
      '<button type="button" class="nt__b" data-pasar="' + esc(l.token) + '" data-titulo="' + esc(l.titulo) + '">Pasar</button><button type="button" class="nt__b" data-cortar="' + esc(l.token) + '">Cortar</button></div>';
  }
  function pintarLinks() {
    $('cajaLinks').hidden = !C.links.length;
    $('links').innerHTML = C.links.map(function (l) { return filaLink(l, true); }).join('');
    $('lkLista').innerHTML = archivo ? C.links.filter(function (l) { return l.archivo === archivo.id; }).map(function (l) { return filaLink(l); }).join('') : '';
  }
  function avisoLk(t, bien) { $('lkAviso').style.color = bien ? 'var(--green)' : ''; $('lkAviso').textContent = t || ''; $('lkAviso').hidden = !t; }
  function pasar(token, titulo, b) {
    var url = WEB + '/escuchar/#' + token, copia = function () {
      var ok = function () { var antes = b.textContent; b.textContent = 'Link copiado'; setTimeout(function () { b.textContent = antes; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(ok, function () { window.prompt('Copiá el link:', url); }); else window.prompt('Copiá el link:', url);
    };
    if (window.CB && window.CB.share && (navigator.share || document.documentElement.hasAttribute('data-native'))) window.CB.share({ title: titulo, text: 'Escuchá «' + titulo + '»', url: url }); else copia();
  }
  function clicLinks(e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-pasar')) return pasar(b.getAttribute('data-pasar'), b.getAttribute('data-titulo'), b);
    if (!b.hasAttribute('data-cortar')) return;
    if (b.getAttribute('data-seguro') !== '1') { b.setAttribute('data-seguro', '1'); b.textContent = '¿Cortar?'; return; }
    b.disabled = true;
    mandar('link-cortar', { token: b.getAttribute('data-cortar') }).catch(function (x) { b.disabled = false; b.textContent = x.message; });
  }
  $('links').addEventListener('click', clicLinks); $('lkLista').addEventListener('click', clicLinks);
  $('lkVer').addEventListener('click', function () { $('lk').hidden = !$('lk').hidden; this.setAttribute('aria-expanded', String(!$('lk').hidden)); avisoLk(''); });
  $('lk').addEventListener('click', function (e) {
    var b = e.target.closest('[data-dias]'); if (!b || !archivo) return;
    var bs = $('lk').querySelectorAll('[data-dias]'); bs.forEach(function (x) { x.disabled = true; }); avisoLk('');
    mandar('link', { oir: archivo.oir, nombre: archivo.nombre, tema: archivo.tema, dias: +b.getAttribute('data-dias') }).then(function () { avisoLk('Listo. Tocá «Pasar» para mandarlo.', true); }, function (x) { avisoLk(x.message); }).then(function () { bs.forEach(function (x) { x.disabled = false; }); });
  });

  /* ---------- listo para salir ---------- */
  function pintarSalida() {
    var box = $('salida'), foco = box.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA';
    if (foco) return;
    var l = masters.filter(function (m) { return C.aprobadas[m.id]; }), vistos = {}, abiertos = {};
    box.querySelectorAll('details[open]').forEach(function (d) { abiertos[d.getAttribute('data-tema')] = 1; });
    l = l.filter(function (m) { if (vistos[m.tema]) return false; return (vistos[m.tema] = 1); });
    $('cajaSalida').hidden = !l.length;
    box.innerHTML = l.map(function (m, i) {
      var s = C.salidas[m.tema] || { pasos: {}, fecha: '' }, hechos = PASOS.filter(function (p) { return s.pasos[p[0]]; }).length + (s.fecha ? 1 : 0), todo = hechos === PASOS.length + 1;
      return '<details class="sa" data-tema="' + esc(m.tema) + '" data-i="' + i + '"' + (abiertos[m.tema] || (l.length === 1 && !s.comento) ? ' open' : '') + '><summary><b>' + esc(m.tema) + '</b><span class="pc__etapa"' + (todo ? ' data-e="terminado"' : '') + '>' + (todo ? 'Todo listo' : hechos + ' de ' + (PASOS.length + 1)) + '</span></summary><div class="sa__d">' +
        PASOS.map(function (p) { return '<label class="sa__p"><input type="checkbox" data-paso="' + p[0] + '"' + (s.pasos[p[0]] ? ' checked' : '') + '><span><b>' + p[1] + '</b><small>' + p[2] + '</small></span></label>'; }).join('') +
        '<label class="sa__p sa__p--f"><span><b>Fecha de salida</b><small>Subilo con unas 4 semanas de margen para poder proponerlo en playlists.</small></span><input type="date" data-fecha value="' + esc(s.fecha) + '"></label>' +
        '<p class="nt__aviso" role="status" hidden></p>' +
        (!todo ? '' : s.comento ? '<p>¡Gracias por tu comentario!</p>' : admin ? '<p>Acá el cliente puede dejarnos un comentario.</p>' :
          '<form class="nt__form"><p><b>¡Felicitaciones!</b> ¿Nos contás cómo fue hacer este tema en Claraboya?</p><textarea maxlength="600" rows="3" aria-label="Tu comentario"></textarea>' +
          '<label class="nt__min"><input type="checkbox" name="publicar"> <span>Pueden publicar mi comentario</span></label><label class="nt__min"><input type="checkbox" name="maqueta"> <span>Pueden mostrar cómo pasó de la maqueta al master</span></label>' +
          '<div class="pr__acc"><button type="submit">Mandar</button></div></form>') + '</div></details>';
    }).join('');
    box.lista = l;
  }
  function de(e) { var d = e.target.closest('.sa'); return d && { d: d, m: $('salida').lista[+d.getAttribute('data-i')], aviso: function (t) { var a = d.querySelector('.nt__aviso'); a.textContent = t; a.hidden = !t; } }; }
  $('salida').addEventListener('change', function (e) {
    var x = de(e), t = e.target; if (!x) return;
    var c = t.hasAttribute('data-paso') ? { paso: t.getAttribute('data-paso'), si: t.checked } : t.hasAttribute('data-fecha') ? { fecha: t.value } : null;
    if (!c) return;
    c.oir = x.m.oir; c.nombre = x.m.nombre; c.tema = x.m.tema; x.aviso('');
    mandar('salida', c).catch(function (er) { if (t.type === 'checkbox') t.checked = !t.checked; x.aviso(er.message); });
  });
  $('salida').addEventListener('submit', function (e) {
    e.preventDefault(); var x = de(e), f = e.target, b = f.querySelector('button'); b.disabled = true; b.focus(); x.aviso('');
    mandar('comentario', { oir: x.m.oir, nombre: x.m.nombre, tema: x.m.tema, texto: f.querySelector('textarea').value, publicar: f.publicar.checked, maqueta: f.maqueta.checked }).catch(function (er) { b.disabled = false; x.aviso(er.message); });
  });

  window.PortalSalida = {
    iniciar: function (o) { api = o.api; esc = o.esc; admin = !!o.admin; },
    cliente: function (nombre, lista) { como = nombre || null; masters = lista; archivo = null; C = { salidas: {}, links: [], aprobadas: {} }; $('salida').innerHTML = ''; pintarLinks(); pintarSalida(); },
    mostrar: function (a) { if (!archivo || archivo.id !== a.id) { $('lk').hidden = true; $('lkVer').setAttribute('aria-expanded', 'false'); avisoLk(''); } archivo = a; pintarLinks(); },
    pintar: function (r) { C = { salidas: r.salidas || {}, links: r.links || [], aprobadas: r.aprobadas || {} }; pintarLinks(); pintarSalida(); }
  };
})();
