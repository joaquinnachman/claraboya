/* Portal de clientes (etapa 1): entrar con Google, Mis temas y Mis archivos. Admin: ver como cada cliente.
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
  var ETAPAS = { terminado: /termin|entreg|listo/i, proceso: /proceso|mezcl|graba|produc|master/i };
  function claseEtapa(e) { return ETAPAS.terminado.test(e) ? 'terminado' : ETAPAS.proceso.test(e) ? 'proceso' : 'otro'; }
  function fecha(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); }
  function peso(b) { if (!b) return ''; return b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? Math.round(b / 1e6) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB'; }
  var ICO = {
    audio: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    zip: '<path d="M6 3h9l4 4v14H6z"/><path d="M11 3v2M11 7v2M11 11v2M10 15h2v3h-2z"/>',
    otro: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/>'
  };
  function icono(f) { var k = /audio|ogg|wav|mpeg|flac|aiff/i.test(f.tipo + f.nombre) ? 'audio' : /zip|rar|7z/i.test(f.tipo + f.nombre) ? 'zip' : 'otro'; return '<span class="pc__ico"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICO[k] + '</svg></span>'; }

  function vistos() { try { return JSON.parse(leer(KV) || '{}') || {}; } catch (e) { return {}; } }
  function pintar(d, quien) {
    var nombre = quien.admin && d.comoAdmin ? d.cliente : (quien.nombre || d.cliente).split(' ')[0];
    $('hola').textContent = 'Hola, ' + nombre;
    var v = vistos(), ultima = v[d.cliente] || 0, nuevos = 0;
    var semana = Date.now() - 7 * 864e5;
    $('temas').innerHTML = d.temas.length ? d.temas.map(function (t) {
      return '<div class="pc__fila"><span class="pc__t"><b>' + esc(t.trabajo) + '</b></span>' + (t.etapa ? '<span class="pc__etapa" data-e="' + claseEtapa(t.etapa) + '">' + esc(t.etapa) + '</span>' : '') + '</div>';
    }).join('') : '<p class="pc__vacio">Todavía no hay temas cargados.</p>';
    if (d.sinCarpeta) $('archivos').innerHTML = '<p class="pc__vacio">Cuando tengamos algo para mandarte, aparece acá.</p>';
    else $('archivos').innerHTML = d.archivos.length ? d.archivos.map(function (f) {
      var t = Date.parse(f.fecha) || 0, esNuevo = t > ultima && t > semana;
      if (esNuevo) nuevos++;
      var info = [f.carpeta, fecha(f.fecha), peso(f.tam)].filter(Boolean).join(' · ');
      return '<a class="pc__fila" href="' + esc(f.link) + '" target="_blank" rel="noopener">' + icono(f) + '<span class="pc__t"><b>' + esc(f.nombre) + '</b><small>' + esc(info) + '</small></span>' + (esNuevo ? '<span class="pc__nuevo">Nuevo</span>' : '') + '</a>';
    }).join('') : '<p class="pc__vacio">Todavía no hay archivos.</p>';
    $('holaSub').textContent = nuevos ? (nuevos === 1 ? 'Tenés un archivo nuevo.' : 'Tenés ' + nuevos + ' archivos nuevos.') : 'Acá ves en qué está cada tema y todo lo que te mandamos.';
    // lo que se vio hoy deja de ser nuevo la próxima vez (el admin mirando no cuenta)
    if (!d.comoAdmin) { v[d.cliente] = Date.now(); guardar(KV, JSON.stringify(v)); }
  }

  function cargarDatos(quien, como) {
    estado('Cargando…');
    return api('datos' + (como ? '?como=' + encodeURIComponent(como) : '')).then(function (d) {
      if (d.__status !== 200) { estado(d.error || 'No se pudo cargar.'); return; }
      estado(''); pintar(d, quien);
    }).catch(function () { estado('Sin conexión. Probá de nuevo en un rato.'); });
  }

  function adentro(quien) {
    $('vEntrar').hidden = true; $('vAdentro').hidden = false; $('salir').hidden = false;
    if (!quien.admin) return cargarDatos(quien);
    var sel = $('como');
    $('admin').hidden = false;
    sel.innerHTML = quien.clientes.map(function (c) { return '<option>' + esc(c.nombre) + '</option>'; }).join('');
    var prev = leer('cbdev.portal.como');
    if (prev && quien.clientes.some(function (c) { return c.nombre === prev; })) sel.value = prev;
    function avisos() {
      var c = quien.clientes.filter(function (x) { return x.nombre === sel.value; })[0]; if (!c) return;
      var a = [];
      if (!c.mails) a.push('Falta su mail de Google en la pestaña Portal: así no puede entrar.');
      if (!c.carpeta) a.push('Falta el link de su carpeta de Drive: no va a ver archivos.');
      if (!c.acceso) a.push('Tiene el acceso en «No»: todavía no puede entrar.');
      if (!c.temas) a.push('No tiene trabajos en la pestaña Trabajos con ese nombre exacto.');
      $('avisos').innerHTML = a.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
    }
    sel.onchange = function () { guardar('cbdev.portal.como', sel.value); avisos(); cargarDatos(quien, sel.value); };
    avisos();
    if (sel.value) cargarDatos(quien, sel.value); else estado('Todavía no hay clientes en la pestaña Portal.');
  }

  function salir() { guardar(K, null); location.replace(location.pathname); }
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
      if (!e.listo) { estado('El portal de clientes todavía no está abierto.'); return; }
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
