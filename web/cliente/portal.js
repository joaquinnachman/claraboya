/* Portal de clientes (etapa 1): entrar con Google, Cómo vienen tus temas y Mis archivos. Admin: ver como cada cliente.
   La sesión se guarda en el teléfono (cbdev.portal, fuera de la copia de «Tus datos») y viaja como «Bearer» al servidor.
   Lo que ya se vio de cada cliente se recuerda para marcar «Nuevo». */
(function () {
  'use strict';
  var WEB = 'https://claraboyaestudio.netlify.app';
  var html = document.documentElement;
  var NATIVE = html.hasAttribute('data-native') || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  var API = (location.origin === WEB ? '' : WEB) + '/api/portal/';
  var K = 'cbdev.portal', KV = 'cbdev.portal.visto';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function leer(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function guardar(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* sin lugar */ } }
  function estado(t) { var e = $('estado'); e.hidden = !t; e.textContent = t || ''; }

  function api(ruta, opciones) {
    opciones = opciones || {};
    var h = opciones.headers || {}, s = leer(K);
    if (s && !opciones.sinSesion) h.Authorization = 'Bearer ' + s;
    return fetch(API + ruta, { method: opciones.method || 'GET', headers: h, body: opciones.body, cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.__status = r.status; return j; }); });
  }

  /* ---------- entrar ---------- */
  function mostrarEntrar(clientId, aviso) {
    $('vAdentro').hidden = true; $('vEntrar').hidden = false; $('salir').hidden = true;
    estado(aviso || '');
    var desdeApp = /[?&]desde=app\b/.test(location.search);
    if (NATIVE) {
      // en la APK, Google no deja entrar desde adentro: se abre el navegador y vuelve con un código
      $('gis').hidden = true; $('btnApp').hidden = false;
      $('btnApp').href = WEB + '/cliente/?desde=app';
      return;
    }
    if (!clientId) { estado('El portal todavía no está abierto.'); return; }
    var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = function () {
      if (!window.google || !google.accounts) return;
      google.accounts.id.initialize({ client_id: clientId, ux_mode: 'redirect', login_uri: WEB + '/api/portal/' + (desdeApp ? 'google-app' : 'google'), auto_select: false });
      google.accounts.id.renderButton($('gis'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', locale: 'es-419', width: Math.min(320, $('gis').clientWidth || 300) });
    };
    s.onerror = function () { estado('No se pudo cargar el botón de Google. Revisá tu conexión.'); };
    document.head.appendChild(s);
    if (desdeApp) $('entrarNota').textContent = 'Entrá con tu cuenta de Google y después tocá «Volver a la app».';
  }

  /* ---------- adentro ---------- */
  var O = window.PortalOrden;
  var ETAPAS = { terminado: /termin|entreg|listo/i, proceso: /proceso|mezcl|graba|produc|master|edici/i };
  function claseEtapa(e) { return ETAPAS.terminado.test(e) ? 'terminado' : ETAPAS.proceso.test(e) ? 'proceso' : 'otro'; }
  function chip(e) { return e ? '<span class="pc__etapa" data-e="' + claseEtapa(e) + '">' + esc(e) + '</span>' : ''; }
  function peso(b) { if (!b) return ''; return b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? Math.round(b / 1e6) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB'; }
  var ICO = {
    audio: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    zip: '<path d="M6 3h9l4 4v14H6z"/><path d="M11 3v2M11 7v2M11 11v2M10 15h2v3h-2z"/>',
    texto: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 14.5h7M9 18h4"/>',
    planilla: '<path d="M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9"/>',
    imagen: '<path d="M4 5h16v14H4z"/><circle cx="9" cy="10" r="1.6"/><path d="M5 18l5-5 3 3 3-3 4 4"/>',
    video: '<path d="M4 6h11v12H4zM15 10l5-3v10l-5-3"/>',
    otro: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/>',
    carpeta: '<path d="M3 6h6l2 2.5h10V19H3z"/>'
  };
  function ico(k) { return '<span class="pc__ico"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICO[k] + '</svg></span>'; }
  var BAJAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14"/></svg>';
  var FLECHA = '<svg class="pc__flecha" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  function cuantos(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }

  function vistos() { try { return JSON.parse(leer(KV) || '{}') || {}; } catch (e) { return {}; } }
  var datos = null, vapid = null;   // lo que se está mostrando
  var limite = 0;   // lo que cambió después de esto es nuevo para el cliente
  function esNuevo(f) { return (Date.parse(f.fecha) || 0) > limite; }

  /* ---------- cómo viene cada tema (la pestaña DASHBOARD de su planilla) ---------- */
  var FASES = [['pre', 'Pre', 'Preproducción'], ['grabacion', 'Grabación'], ['edicion', 'Edición'], ['mezcla', 'Mezcla'], ['master', 'Master']];
  function barra(fases) {
    return '<span class="pr__barra" aria-hidden="true">' + FASES.map(function (x) {
      var v = fases[x[0]];
      return v === null ? '<i data-no></i>' : '<i style="--v:' + Math.round(v * 100) + '%"></i>';
    }).join('') + '</span>';
  }
  function lista(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1]; }
  function filaTema(t, d) {
    var c = O.carpetaDeTema(t.nombre, d.carpetas), u = O.ultimaDeTema(t.nombre, c, d.archivos);
    var faltaGrabar = t.pasos.filter(function (p) { return p.e < 1; }).map(function (p) { return p.paso.toLowerCase(); });
    var faltaFase = FASES.filter(function (x) { return x[0] !== 'grabacion' && t.fases[x[0]] !== null && t.fases[x[0]] < 1; }).map(function (x) { return (x[2] || x[1]).toLowerCase(); });
    var listo = t.etapa === 'Listo', sigla = c && O.norm(c.nombre).replace(/ /g, '') !== O.norm(t.nombre).replace(/ /g, '');   // si en la planilla está la sigla, se muestra el nombre entero
    var datos = [t.tono && 'Tono: ' + t.tono, t.bpm && t.bpm + ' BPM'].filter(Boolean).join(' · ');
    return '<details class="pr__tema"' + (listo ? ' data-listo' : '') + '><summary><span class="pr__cab">' + FLECHA + '<b>' + esc(sigla ? c.nombre : t.nombre) + '</b>' + chip(t.etapa) + '<em>' + t.avance + '%</em></span>' + barra(t.fases) + '</summary><div class="pr__det">' +
      (t.pasos.length ? '<div class="pr__pasos">' + t.pasos.map(function (p) { return '<span data-v="' + p.e + '">' + (p.e === 1 ? '✓ ' : '') + esc(p.paso) + (p.e === 0.5 ? ' · en curso' : p.e ? '' : ' · falta') + '</span>'; }).join('') + '</div>' : '') +
      (listo ? '<p><b>Terminado.</b></p>' : '<p>' + (faltaGrabar.length ? '<b>Falta grabar:</b> ' + esc(lista(faltaGrabar)) + '. ' : '') + (faltaFase.length ? '<b>' + (faltaGrabar.length ? 'Después:' : 'Falta:') + '</b> ' + esc(lista(faltaFase)) + '.' : '') + '</p>') +
      (datos ? '<p>' + esc(datos) + '</p>' : '') +
      (u || c ? '<div class="pr__acc">' + (u ? '<button type="button" class="pr__oir" data-oir="' + esc(u.f.oir) + '">Escuchar la última (' + esc(O.fechaCorta(u.t)) + ')</button>' : '') + (c ? '<button type="button" data-abrir="' + esc(c.id) + '">Ver sus archivos</button>' : '') + '</div>' : '') +
      '</div></details>';
  }
  function pintarTemas(d) {
    // con el avance a la vista, de la pestaña Trabajos solo suma saber si está en pausa
    var trabajos = d.temas.filter(function (t) { return /pausa|espera/i.test(t.etapa); }).map(function (t) { return '<div class="pr__trabajo"><span>' + esc(t.trabajo) + '</span>' + chip(t.etapa) + '</div>'; }).join('');
    var p = d.progreso;
    if (!p || !p.length) {
      return d.temas.length ? d.temas.map(function (t) { return '<div class="pc__fila"><span class="pc__t"><b>' + esc(t.trabajo) + '</b></span>' + chip(t.etapa) + '</div>'; }).join('') : '<p class="pc__vacio">Todavía no hay temas cargados.</p>';
    }
    var listos = p.filter(function (t) { return t.etapa === 'Listo'; }), sin = p.filter(function (t) { return t.etapa === 'A empezar'; });
    var marcha = p.filter(function (t) { return listos.indexOf(t) < 0 && sin.indexOf(t) < 0; }).sort(function (a, b) { return b.avance - a.avance; });
    var resumen = [marcha.length && marcha.length + ' en marcha', sin.length && sin.length + ' sin empezar'].filter(Boolean).join(' · ');
    return '<div style="display:grid;gap:10px">' +
      '<div class="pr__num"><strong>' + listos.length + ' de ' + p.length + '</strong><span>' + (p.length === 1 ? 'tema listo' : 'temas listos') + (resumen ? ' · ' + resumen : '') + '</span></div>' + trabajos +
      (marcha.length || listos.length ? '<div><div class="pr__fases" aria-hidden="true">' + FASES.map(function (x) { return '<span>' + x[1] + '</span>'; }).join('') + '</div>' + marcha.concat(listos).map(function (t) { return filaTema(t, d); }).join('') + '</div>' : '') +
      (sin.length ? '<div><p class="pr__sub">Todavía sin empezar</p><p class="pr__luego">' + sin.map(function (t) { return esc(t.nombre); }).join(' · ') + '</p></div>' : '') + '</div>';
  }

  /* ---------- qué se usa: le sirve al estudio para saber si el portal ayuda (está contado en Privacidad; lo del admin no se anota) ---------- */
  var esAdmin = false, hechos = {};
  function hizo(que, d) {
    d = d || {}; var k = que + (d.nombre || d.detalle || '');
    if (esAdmin || hechos[k]) return; hechos[k] = 1;
    d.que = que;
    var s = leer(K); if (!s) return;
    fetch(API + 'hizo', { method: 'POST', keepalive: true, headers: { Authorization: 'Bearer ' + s, 'Content-Type': 'application/json' }, body: JSON.stringify(d) }).catch(function () { /* no importa */ });
  }

  /* ---------- mi cuenta (la pestaña «$» de su planilla) ---------- */
  var plata = function (n) { return '$' + Number(n).toLocaleString('es-AR', { maximumFractionDigits: 0 }); };
  var dia = function (iso) { return iso ? O.fechaCorta(new Date(iso + 'T12:00:00').getTime()) : 'Sin fecha'; };
  function titularCuenta(c) {
    var cuando = 'del ' + c.desde + ' al ' + c.hasta + ' de ', ademas = c.delMes ? ' Lo de ' + c.mes + ' (' + plata(c.delMes) + ') se paga ' + cuando + c.proximo + '.' : '';
    if (c.estado === 'favor') return ['A favor: ' + plata(c.saldo), 'Se descuenta solo de las próximas sesiones.', 1];
    if (c.estado === 'aldia') return ['Estás al día', 'No tenés nada pendiente.', 1];
    if (c.estado === 'chico') return ['Estás al día', 'Quedan ' + plata(c.saldo) + ', que se suman al próximo pago.', 1];
    if (c.estado === 'proximo') return [plata(c.saldo), 'Próximo pago: ' + cuando + c.proximo + '.', 0];
    if (c.estado === 'pagar') return [plata(c.anterior), 'Se paga hasta el ' + c.hasta + ' de ' + c.mes + '.' + ademas, 0];
    return [plata(c.anterior), 'Pendiente de pago. Ponete al día para agendar la próxima sesión.' + ademas, 0];
  }
  function filaSesion(s) {
    var info = [dia(s.fecha), s.horas && s.valor ? String(s.horas).replace('.', ',') + ' h × ' + plata(s.valor) : '', s.falta && s.falta < s.total ? 'pagaste ' + plata(s.total - s.falta) + ' de ' + plata(s.total) : ''].filter(Boolean).join(' · ');
    return '<div class="ct__fila"><span>' + esc(s.que ? s.que.charAt(0).toUpperCase() + s.que.slice(1) : 'Sesión') + '<small>' + esc(info) + '</small></span><b>' + plata(s.falta || s.total) + '</b></div>';
  }
  function pintarCuenta(d) {
    var c = d.cuenta, aviso = $('ctAviso');
    $('cajaCuenta').hidden = !c; aviso.hidden = true;
    if (!c) return;
    var t = titularCuenta(c), hay = c.estado === 'pagar' || c.estado === 'pendiente' || c.estado === 'proximo';
    var monto = c.estado === 'proximo' ? c.saldo : c.anterior;
    if (c.estado === 'pagar' || c.estado === 'pendiente') { aviso.hidden = false; aviso.textContent = c.estado === 'pagar' ? 'Hasta el ' + c.hasta + ' se pagan ' + plata(monto) : 'Tenés ' + plata(monto) + ' pendientes'; }
    var wa = 'https://wa.me/5491168499750?text=' + encodeURIComponent('Hola! Soy ' + d.cliente + '. Ya transferí ' + plata(monto) + ', te mando el comprobante.');
    $('cuenta').innerHTML = '<div class="ct"><div class="ct__num"><strong' + (t[2] ? ' data-ok' : '') + '>' + esc(t[0]) + '</strong><p>' + esc(t[1]) + '</p></div>' +
      (hay && c.alias ? '<div class="ct__pago"><span>Alias para transferir<b>' + esc(c.alias) + '</b>' + (c.titular ? 'A nombre de ' + esc(c.titular) : '') + '</span><span class="pr__acc" style="flex:none"><button type="button" data-copiar="' + esc(c.alias) + '">Copiar alias</button></span></div>' : '') +
      (hay ? '<div class="pr__acc">' + (c.link ? '<a href="' + esc(c.link) + '" target="_blank" rel="noopener">Pagar</a>' : '') + '<a data-hizo="pago" href="' + esc(wa) + '" target="_blank" rel="noopener">Avisar que pagué</a></div>' : '') +
      (c.porPagar.length ? '<div class="ar__g"><h3>' + (hay ? 'Sesiones por pagar' : 'Lo que queda') + '</h3>' + c.porPagar.map(filaSesion).join('') + '</div>' : '') +
      '<div>' + pliegue('Sesiones pagadas', c.pagadas.map(filaSesion)) + pliegue('Tus pagos', c.pagos.map(function (p) { return '<div class="ct__fila"><span>' + esc(dia(p.fecha)) + '</span><b>' + plata(p.monto) + '</b></div>'; })) + '</div></div>';
  }
  function pliegue(titulo, filas) { return filas.length ? '<details class="ar__mas"><summary>' + FLECHA + titulo + ' (' + filas.length + ')</summary><div>' + filas.join('') + '</div></details>' : ''; }
  $('cuenta').addEventListener('click', function (e) {
    var u = e.target.closest('[data-hizo]'); if (u) hizo(u.getAttribute('data-hizo'));
    var b = e.target.closest('[data-copiar]'); if (!b) return;
    hizo('cuenta');
    var listo = function () { b.textContent = 'Copiado'; setTimeout(function () { b.textContent = 'Copiar alias'; }, 1800); };
    if (navigator.clipboard) navigator.clipboard.writeText(b.getAttribute('data-copiar')).then(listo, function () { window.prompt('Copiá el alias:', b.getAttribute('data-copiar')); });
    else window.prompt('Copiá el alias:', b.getAttribute('data-copiar'));
  });

  /* ---------- pedir una sesión: los turnos libres de los próximos días, por WhatsApp ---------- */
  function pintarProxima(d) {
    var p = d.proxima, c = $('proxima'); c.hidden = !p; if (!p) return;
    var f = new Date(p.fecha + 'T12:00:00'), hora = function (x) { return x.replace(/^0/, '').replace(/:00$/, ''); };
    c.innerHTML = '<small>Tu próxima sesión</small><b>' + esc(O.capital(f.toLocaleDateString('es-AR', { weekday: 'long' })) + ' ' + f.getDate() + ' de ' + f.toLocaleDateString('es-AR', { month: 'long' })) + '</b><span>de ' + esc(hora(p.desde)) + ' a ' + esc(hora(p.hasta)) + ' h</span>';
  }
  function pintarSesion(d) { window.CBTurnos.conf().then(function () { if (datos === d) sesiones(d); }); }
  function sesiones(d) {
    var T = window.CBTurnos, hoy = T.hoy(), cierre = T.cierreDe(hoy), hola = 'Hola! Soy ' + d.cliente + '. ';
    var link = function (msg) { return 'https://wa.me/5491168499750?text=' + encodeURIComponent(hola + msg); };
    var boton = function (t, msg) { return '<div class="pr__acc" style="margin-top:12px"><a href="' + esc(link(msg)) + '" target="_blank" rel="noopener">' + t + '</a></div>'; };
    var corta = function (f) { return Number(f.slice(8)) + '/' + Number(f.slice(5, 7)); };
    var h = function (x) { return String(Number(x.slice(0, 2))); };
    var base = cierre ? '<p>El estudio está cerrado hasta el ' + corta(cierre[1]) + '. Pedinos turno para la vuelta y te guardamos el lugar.</p>' : '<p>Escribinos y buscamos un turno.</p>';
    $('sesion').innerHTML = base + boton(cierre ? 'Pedir turno para la vuelta' : 'Pedir una sesión', cierre ? 'Quiero agendar una sesión para la vuelta de las vacaciones.' : 'Quiero agendar una sesión.');
    T.cargar().then(function (dias) {
      if (datos !== d) return;
      var l = dias.map(function (x) { return { f: x.fecha, t: T.turnos(x) }; }).filter(function (x) { return x.t.length; });
      if (!l.length) return;
      $('sesion').innerHTML = '<p style="margin-bottom:8px">Turnos libres. Tocá uno y te lo confirmamos por WhatsApp.</p>' + l.map(function (x) {
        var nom = new Date(x.f + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long' });
        return '<div class="se__dia"><b>' + nom.charAt(0).toUpperCase() + nom.slice(1) + ' ' + corta(x.f) + '</b>' + x.t.map(function (t) {
          return '<a class="se__t" data-turno="' + esc(nom + ' ' + corta(x.f) + ' de ' + h(t[0]) + ' a ' + h(t[1])) + '" target="_blank" rel="noopener" href="' + esc(link('Quiero reservar el ' + nom + ' ' + corta(x.f) + ' de ' + h(t[0]) + ' a ' + h(t[1]) + ' h.')) + '">' + h(t[0]) + ' a ' + h(t[1]) + ' h</a>';
        }).join('') + '</div>';
      }).join('') + boton('Otra fecha', 'Quiero agendar una sesión. ¿Qué días tienen?');
    }).catch(function () { /* queda el botón de WhatsApp */ });
  }

  $('sesion').addEventListener('click', function (e) { var a = e.target.closest('a'); if (a) hizo('sesion', { detalle: a.getAttribute('data-turno') || '' }); });

  /* ---------- admin: lo que escribieron y aprobaron los clientes ---------- */
  function novedades(sel) {
    api('avisos').then(function (r) {
      if (r.__status !== 200 || !r.avisos.length) return;
      var K = 'cbdev.portal.novedades', visto = +leer(K) || 0, n = r.avisos.filter(function (a) { return a.t > visto; }).length;
      $('novedades').hidden = false;
      $('novTitulo').textContent = n ? (n === 1 ? '1 novedad de tus clientes' : n + ' novedades de tus clientes') : 'Últimas novedades de tus clientes';
      $('novedades').open = !!n;
      $('novLista').innerHTML = r.avisos.slice(0, 12).map(function (a) { return '<button type="button" class="no__n" data-cliente="' + esc(a.cliente) + '"><b>' + esc(a.titulo) + '</b> <small>' + esc(O.fechaCorta(a.t)) + '</small><br>' + esc(a.texto) + '</button>'; }).join('');
      guardar(K, String(r.avisos[0].t));
    }).catch(function () { /* nada */ });
    $('novLista').onclick = function (e) {
      var b = e.target.closest('[data-cliente]'); if (!b) return;
      sel.value = b.getAttribute('data-cliente'); sel.onchange(); $('novedades').open = false;
    };
  }

  /* ---------- archivos: las mismas carpetas que en el Drive ---------- */
  function filaArchivo(x) {
    var f = x.f, info = [x.titulo !== f.nombre.replace(/\.[a-z0-9]{2,5}$/i, '').trim() ? f.nombre : O.fechaCorta(x.t), peso(x.clase === 'texto' || x.clase === 'planilla' ? 0 : f.tam)].filter(Boolean).join(' · ');
    if (f.oir) return '<div class="ar__fila"><button type="button" class="pc__fila" data-oir="' + esc(f.oir) + '">' + ico(x.clase) + '<span class="pc__t"><b>' + esc(x.titulo) + '</b><small>' + esc(info) + '</small><span class="nt__chip" data-nf="' + esc(f.id) + '"></span></span>' + (esNuevo(f) ? '<span class="pc__nuevo">Nuevo</span>' : '') + '</button><button type="button" class="ar__bajar" data-bajar="' + esc(f.oir) + '" aria-label="Bajar ' + esc(f.nombre) + '" title="Bajar">' + BAJAR + '</button></div>';
    return '<a class="pc__fila" href="' + esc(f.link) + '" target="_blank" rel="noopener">' + ico(x.clase) + '<span class="pc__t"><b>' + esc(x.titulo) + '</b><small>' + esc(info) + '</small></span>' + (esNuevo(f) ? '<span class="pc__nuevo">Nuevo</span>' : '') + '</a>';
  }
  function grupo(titulo, items, clase) { return items.length ? '<div class="ar__g ' + (clase || '') + '"><h3>' + titulo + '</h3>' + items.map(filaArchivo).join('') + '</div>' : ''; }
  function plegado(titulo, items) { return items.length ? '<details class="ar__mas"><summary>' + FLECHA + titulo + ' (' + items.length + ')</summary><div>' + items.map(filaArchivo).join('') + '</div></details>' : ''; }
  var hermanas = {};   // de cada versión, todas las de su tema (para comparar)
  function grupos(g) {
    var v = g.versiones.filter(function (x) { return x.f.oir && x.clase === 'audio'; });
    v.forEach(function (x) { hermanas[x.f.id] = v; });
    return grupo('Última versión', g.versiones.slice(0, 1), 'ar__ult') + plegado('Versiones anteriores', g.versiones.slice(1)) +
      grupo('Karaoke y sin algún instrumento', g.variantes) + grupo('Letras, acordes y notas', g.letras) + grupo('Maquetas y referencias', g.maquetas) + grupo('Fotos y videos', g.fotos) + grupo('Otros', g.otros);
  }
  function contenido(archivos, nombre) {
    var a = O.armarCarpeta(archivos, nombre);
    if (!a.mezclada) return grupos(a.grupos);
    return '<div>' + a.temas.map(function (t) {
      var n = t.grupos.versiones.length + t.grupos.variantes.length;
      return carpetaHtml('', t.nombre, 'audio', cuantos(n, 'archivo', 'archivos') + ' · último ' + O.fechaCorta(t.t), t.grupos.versiones.concat(t.grupos.variantes).some(function (x) { return esNuevo(x.f); }), grupos(t.grupos));
    }).join('') + '</div>' + grupos(a.grupos);
  }
  function carpetaHtml(id, nombre, icono, info, nuevo, adentro) {
    return '<details class="ar__carpeta"' + (id ? ' id="c-' + esc(id) + '"' : '') + '><summary>' + ico(icono) + '<span class="pc__t"><b>' + esc(nombre) + '</b><small>' + esc(info) + '</small></span>' + (nuevo ? '<span class="pc__nuevo">Nuevo</span>' : '') + FLECHA + '</summary><div class="ar__dentro">' + adentro + '</div></details>';
  }
  function carpeta(c, d) {
    var propios = d.archivos.filter(function (f) { return f.en === c.id; });
    var subs = d.carpetas.filter(function (x) { return x.dentro === c.id; }), r = subs.map(function (x) { return carpeta(x, d); });
    var todos = propios.concat.apply(propios, r.map(function (x) { return x.todos; }));
    var ult = todos.reduce(function (m, f) { return Math.max(m, O.leer(f).t); }, 0);
    var info = todos.length ? cuantos(todos.length, 'archivo', 'archivos') + ' · último ' + O.fechaCorta(ult) : 'Vacía';
    var adentro = (r.length ? '<div>' + r.map(function (x) { return x.html; }).join('') + '</div>' : '') + contenido(propios, c.nombre) + '<a class="ar__drive" href="' + esc(c.link) + '" target="_blank" rel="noopener">Abrir esta carpeta en Drive</a>';
    return { todos: todos, html: carpetaHtml(c.id, c.nombre, 'carpeta', info, todos.some(esNuevo), adentro) };
  }
  function pintarArchivos(d) {
    if (d.sinCarpeta) return '<p class="pc__vacio">Cuando tengamos algo para mandarte, aparece acá.</p>';
    var orden = function (a, b) { return a.nombre.localeCompare(b.nombre, 'es', { numeric: true }); };
    d.carpetas.sort(orden);
    var sueltos = d.archivos.filter(function (f) { return !f.en; });
    if (!d.archivos.length && !d.carpetas.length) return '<p class="pc__vacio">Todavía no hay archivos.</p>';
    return d.carpetas.filter(function (c) { return !c.dentro; }).map(function (c) { return carpeta(c, d).html; }).join('') +
      (sueltos.length ? (d.carpetas.length ? carpetaHtml('', 'Fuera de las carpetas', 'otro', cuantos(sueltos.length, 'archivo', 'archivos'), sueltos.some(esNuevo), contenido(sueltos)) : '<div style="display:grid;gap:14px">' + contenido(sueltos) + '</div>') : '');
  }
  // escuchar: se toca un archivo y suena abajo, sin salir de acá
  $('vAdentro').addEventListener('click', function (e) {
    var bajar = e.target.closest('[data-bajar]'), b = bajar || e.target.closest('[data-oir]'); if (!b || !datos) return;
    var id = b.getAttribute(bajar ? 'data-bajar' : 'data-oir'), f = datos.archivos.filter(function (x) { return x.oir === id; })[0]; if (!f) return;
    if (bajar) { hizo('bajo', { oir: f.oir, nombre: f.nombre }); return window.PortalBajar(f, urlDe(f), bajar, NATIVE, BAJAR); }
    var x = O.leer(f), tema = x.tema ? temaDe(f, x) : '';
    window.PortalEscuchar.tocar({ id: f.oir, url: urlDe(f), titulo: tema || x.titulo, info: tema ? x.titulo : f.carpeta, link: f.link, video: x.clase === 'video' });
    suena(f, x, tema);
  });
  // lo que acompaña a lo que está sonando: notas, versiones para comparar y link para compartir
  function suena(f, x, tema) {
    hizo('escucho', { oir: f.oir, nombre: f.nombre });
    window.PortalNotas.mostrar({ id: f.id, oir: f.oir, nombre: f.nombre, tema: tema || x.titulo, aprobable: x.grupo === 'versiones' });
    window.PortalSalida.mostrar({ id: f.id, oir: f.oir, nombre: f.nombre, tema: tema || x.titulo });
    window.PortalComparar.mostrar({ id: f.oir }, listaComparar(f, tema));
  }
  var comparables = {};
  function listaComparar(f, tema) {
    var h = hermanas[f.id]; if (!h || h.length < 2) return [];
    var k = h[0].f.id; if (comparables[k]) return comparables[k];
    return (comparables[k] = h.map(function (y) {
      var igual = h.filter(function (z) { return z.titulo === y.titulo; }).length > 1, t = y.titulo + (igual ? ' · ' + (/\.([a-z0-9]{2,5})$/i.exec(y.f.nombre) || ['', fechaDe(y)])[1].toLowerCase() : '');
      return { id: y.f.oir, url: urlDe(y.f), titulo: t, titulo_: tema || y.titulo, info: t, nombre: y.f.nombre, link: y.f.link, alElegir: function () { suena(y.f, y, tema); } };
    }));
  }
  function fechaDe(y) { return O.fechaCorta(y.t); }
  // los masters: los que pueden pasar a «Listo para salir» cuando se aprueban
  function mastersDe(d) {
    return d.archivos.map(O.leer).filter(function (x) {
      if (x.grupo !== 'versiones' || !x.f.oir) return false;
      if (/MASTER/.test(O.norm(x.f.nombre)) && !/PRE ?MASTER/.test(O.norm(x.f.nombre))) return true;
      return (d.progreso || []).some(function (t) { var c = O.carpetaDeTema(t.nombre, d.carpetas); return t.fases.master === 1 && (O.norm(t.nombre) === x.tema || (c && x.f.en === c.id)); });
    }).sort(function (a, b) { return b.t - a.t; }).map(function (x) { return { id: x.f.id, oir: x.f.oir, nombre: x.f.nombre, tema: O.capital((x.tema ? temaDe(x.f, x) : x.titulo).toLowerCase()) }; });
  }
  function urlDe(f) { return API.replace(/portal\/$/, 'portal-audio') + '?p=' + encodeURIComponent(f.oir); }
  function temaDe(f, x) {
    var c = datos.carpetas.filter(function (y) { return y.id === f.en; })[0], n = c && O.norm(c.nombre);
    return c && x.tema.indexOf(n) >= 0 ? c.nombre : x.tema;
  }

  // desde un tema, «Ver sus archivos» abre su carpeta
  $('temas').addEventListener('click', function (e) {
    var b = e.target.closest('[data-abrir]'), c = b && document.getElementById('c-' + b.getAttribute('data-abrir'));
    if (!c) return;
    c.open = true;
    c.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    c.querySelector('summary').focus({ preventScroll: true });
  });

  /* Solo para el admin: lo que está en las carpetas y no en la planilla. */
  function avisosDatos(d) {
    var a = [];
    if (d.cuenta && d.cuenta.sinValor) a.push('En la pestaña $ hay sesiones con horas y sin valor: no suman en la cuenta.');
    if (!d.cuenta && d.progreso) a.push('Su pestaña $ no tiene sesiones cargadas: no ve «Mi cuenta».');
    if (d.cuenta && !d.cuenta.alias) a.push('Falta cargar tu alias en los ajustes de la pestaña Portal: el cliente no ve a dónde transferir.');
    if (!d.progreso) { if (!d.sinCarpeta) a.push('No encontré una planilla PRODU con pestaña DASHBOARD suelta en su carpeta: el avance no se muestra.'); return a; }
    d.carpetas.forEach(function (c) {
      if (c.dentro || d.progreso.some(function (t) { return O.carpetaDeTema(t.nombre, [c]); })) return;
      var ar = O.armarCarpeta(d.archivos.filter(function (f) { return f.en === c.id; }), c.nombre);
      if (!ar.mezclada && ar.grupos.versiones.length) a.push('«' + c.nombre + '» tiene exports pero no figura en su planilla PRODU: no aparece en el avance.');
    });
    return a;
  }

  function pintar(d, quien) {
    d.carpetas = d.carpetas || [];
    datos = d; hermanas = {}; comparables = {};
    var nombre = quien.admin && d.comoAdmin ? d.cliente : (quien.nombre || d.cliente).split(' ')[0];
    $('hola').textContent = 'Hola, ' + nombre;
    var v = vistos();
    limite = Math.max(v[d.cliente] || 0, Date.now() - 7 * 864e5);
    $('temas').innerHTML = pintarTemas(d);
    pintarCuenta(d); pintarProxima(d); pintarSesion(d);
    window.PortalSalida.cliente(d.comoAdmin ? d.cliente : null, mastersDe(d));
    window.PortalNotas.archivos(d.archivos);
    window.PortalNotas.cargar(d.comoAdmin ? d.cliente : null);
    $('archivos').innerHTML = pintarArchivos(d);
    var nuevos = d.archivos.filter(esNuevo).length;
    $('holaSub').textContent = nuevos ? (nuevos === 1 ? 'Tenés un archivo nuevo.' : 'Tenés ' + nuevos + ' archivos nuevos.') : 'Acá ves en qué está cada tema y todo lo que te mandamos.';
    if (d.comoAdmin) $('avisos').insertAdjacentHTML('beforeend', avisosDatos(d).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join(''));
    // lo que se vio hoy deja de ser nuevo la próxima vez (el admin mirando no cuenta)
    if (!d.comoAdmin) { v[d.cliente] = Date.now(); guardar(KV, JSON.stringify(v)); }
  }

  var pedido = 0;
  function cargarDatos(quien, como) {
    var turno = ++pedido;
    window.PortalEscuchar.cerrar();
    estado('Cargando…');
    return api('datos' + (como ? '?como=' + encodeURIComponent(como) : '')).then(function (d) {
      if (turno !== pedido) return;   // ya eligió otro cliente
      if (d.__status !== 200) { estado(d.error || 'No se pudo cargar.'); return; }
      estado(''); pintar(d, quien);
    }).catch(function () { estado('Sin conexión. Probá de nuevo en un rato.'); });
  }

  function adentro(quien) {
    $('vEntrar').hidden = true; $('vAdentro').hidden = false; $('salir').hidden = false;
    window.PortalNotas.iniciar({ api: api, esc: esc, admin: quien.admin });
    window.PortalSalida.iniciar({ api: api, esc: esc, admin: quien.admin });
    esAdmin = quien.admin; hizo('entro');
    window.PortalAvisos.iniciar({ alActivar: function () { hizo('avisos'); }, api: api, sesion: function () { return leer(K); }, vapid: vapid, nativo: NATIVE });
    if (!quien.admin) return cargarDatos(quien);
    var sel = $('como');
    $('admin').hidden = false;
    sel.innerHTML = quien.clientes.map(function (c) { return '<option>' + esc(c.nombre) + '</option>'; }).join('');
    var prev = leer('cbdev.portal.como');
    if (prev && quien.clientes.some(function (c) { return c.nombre === prev; })) sel.value = prev;
    function avisos() {
      var c = quien.clientes.filter(function (x) { return x.nombre === sel.value; })[0]; if (!c) return;
      var a = [];
      if (!quien.abierto) a.push('El portal está cerrado para los clientes: por ahora solo entrás vos. Se abre en los ajustes de la pestaña Portal. Si dejás notas de prueba, borralas antes de abrirlo.');
      if (!c.mails) a.push('Falta su mail de Google en la pestaña Portal: así no puede entrar.');
      if (!c.carpeta) a.push('Falta el link de su carpeta de Drive: no va a ver archivos.');
      if (!c.acceso) a.push('Tiene el acceso en «No»: todavía no puede entrar.');
      if (!c.temas) a.push('No tiene trabajos en la pestaña Trabajos con ese nombre exacto.');
      $('avisos').innerHTML = a.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
    }
    sel.onchange = function () { guardar('cbdev.portal.como', sel.value); avisos(); cargarDatos(quien, sel.value); };
    avisos(); novedades(sel);
    if (sel.value) cargarDatos(quien, sel.value); else estado('Todavía no hay clientes en la pestaña Portal.');
  }

  function salir() { window.PortalEscuchar.cerrar(); $('salir').disabled = true; window.PortalAvisos.salir().then(function () { guardar(K, null); location.replace(location.pathname); }); }
  $('salir').addEventListener('click', salir);

  /* ---------- arranque ---------- */
  function codigoEnUrl() {
    var m = /[#&?]c=([\w-]{32})/.exec(location.hash + location.search);
    if (!m) { try { m = [0, sessionStorage.getItem('cbPortalCodigo')]; sessionStorage.removeItem('cbPortalCodigo'); } catch (e) { m = null; } }
    if (m && m[1]) history.replaceState(null, '', location.pathname);
    return m && m[1];
  }
  function arrancar() {
    api('estado', { sinSesion: true }).then(function (e) {
      if (!(e.listo || e.configurado)) { estado('El portal de clientes todavía no está abierto.'); return; }
      vapid = e.vapid;
      var c = codigoEnUrl();
      var paso = c ? api('canje', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ c: c }), sinSesion: true }).then(function (r) {
        if (r.sesion) guardar(K, r.sesion); else return r.error;
      }) : Promise.resolve();
      return paso.then(function (aviso) {
        if (!leer(K)) return mostrarEntrar(e.clientId, aviso);
        return api('yo').then(function (q) {
          if (q.__status === 401) { guardar(K, null); return mostrarEntrar(e.clientId, q.error); }
          if (q.__status !== 200) { estado(q.error || 'No se pudo entrar.'); $('salir').hidden = false; return; }
          adentro(q);
        });
      });
    }).catch(function () { estado('Sin conexión. El portal necesita internet.'); });
  }
  arrancar();
})();
