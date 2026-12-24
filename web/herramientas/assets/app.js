/* Claraboya · interfaz de app
   Corre en todas las páginas, pero solo hace algo con <html data-app> (APK, web instalada o ?app=1).
   - Barra superior (volver, título, info) y barra inferior (Inicio, Afinador, Metrónomo, Estudio).
   - Botón atrás de Android, volver deslizando en iPhone, transiciones entre pantallas.
   - En iPhone se ve igual que en Android cuando está agregada a inicio; en una pestaña de Safari invita a agregarla.
   - En la APK: guardar archivos, pantalla encendida, links externos y aviso de versión nueva. */
(function () {
  'use strict';
  var html = document.documentElement;
  if (!html.hasAttribute('data-app')) return;

  var VERSION = '{{VERSION}}';
  var COMMIT = '{{COMMIT}}';
  var BUILT = '{{BUILD_TIME}}';
  var REPO = 'joaquinnachman/claraboya';
  var WEB = 'https://claraboyaestudio.netlify.app';
  var cap = window.Capacitor;
  var NATIVE = html.hasAttribute('data-native') || !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  var nativo = window.ClaraboyaNativo || null;
  var store = (function () { try { localStorage.setItem('cb.t', '1'); localStorage.removeItem('cb.t'); return localStorage; } catch (e) { return null; } })();
  var session = (function () { try { return sessionStorage; } catch (e) { return null; } })();
  var IOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  var STANDALONE = (function () { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } })();

  var TOOLS = {
    'afinador': { name: 'Afinador', icon: 'afinador' },
    'metronomo': { name: 'Metrónomo', icon: 'metronomo' },
    'buscador-de-bpm': { name: 'Buscador de BPM', icon: 'bpm' },
    'piano': { name: 'Piano', icon: 'piano' },
    'grabador-de-ideas': { name: 'Grabador de ideas', icon: 'mic' },
    'entrenamiento-de-oido': { name: 'Entrenamiento de oído', icon: 'oido' },
    'reproductor': { name: 'Reproductor', icon: 'reproductor' },
    'matriz-de-acordes': { name: 'Matriz de acordes', icon: 'matriz' },
    'brujula-armonica': { name: 'Brújula armónica', icon: 'brujula' },
    'hoja-de-ruta': { name: 'Hoja de ruta', icon: 'ruta' },
    'rider-tecnico': { name: 'Rider técnico', icon: 'rider' },
    'armador-de-setlists': { name: 'Setlists', icon: 'setlist' },
    'calentamiento-vocal': { name: 'Calentamiento vocal', icon: 'voz' }
  };

  /* ---------- íconos ---------- */
  var ICONS = {
    back: '<path d="M15 5l-7 7 7 7"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r="0.6" fill="currentColor"/>',
    chev: '<path d="M9 5l7 7-7 7"/>',
    inicio: '<path d="M4 10.5L12 4l8 6.5V20h-5.5v-6h-5v6H4z"/>',
    estudio: '<path d="M6 4.5l4.6-.4 1.5 7.6H6.3zM11.8 4l4.9-.5 3 8.2h-6.4zM6.4 13h5.9l1.5 7.3-7.1-.6zM13.7 13h6.4l2.4 7.7-7.2-.4z" fill="currentColor" stroke="none"/>',
    afinador: '<path d="M3.5 17a8.5 8.5 0 0 1 17 0"/><path d="M12 17l4.2-6.4"/><path d="M6 11.3l1.2 1M12 8.3v1.6M18 11.3l-1.2 1"/><circle cx="12" cy="17" r="1.4" fill="currentColor"/>',
    metronomo: '<path d="M9.3 3.5h5.4L19 20.5H5z"/><path d="M12 16.5l5.2-9.5"/><path d="M7 16.5h10"/>',
    bpm: '<path d="M3 12h4l2.2-6 4.4 12 2.2-6H21"/>',
    piano: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M7.5 13v6.5M12 13v6.5M16.5 13v6.5"/><path d="M6.3 4.5h2.4v8.5H6.3zM10.8 4.5h2.4v8.5h-2.4zM15.3 4.5h2.4v8.5h-2.4z" fill="currentColor"/>',
    matriz: '<path d="M6 4h12M6 4v16M10 4v16M14 4v16M18 4v16M6 9h12M6 14h12M6 20h12"/><circle cx="10" cy="11.5" r="1.6" fill="currentColor"/><circle cx="14" cy="6.5" r="1.6" fill="currentColor"/><circle cx="18" cy="16.8" r="1.6" fill="currentColor"/>',
    brujula: '<circle cx="12" cy="12" r="9"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/>',
    ruta: '<path d="M5.5 19.5c5 0 2-7 6.5-7s1.5-7 6.5-7"/><circle cx="5.5" cy="19.5" r="2"/><circle cx="18.5" cy="5.5" r="2"/>',
    rider: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3h6v1.5M8.5 10h7M8.5 13.5h7M8.5 17h4"/>',
    setlist: '<path d="M9.5 6h10.5M9.5 12h10.5M9.5 18h10.5"/><circle cx="5" cy="6" r="1.3" fill="currentColor"/><circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="5" cy="18" r="1.3" fill="currentColor"/>',
    voz: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    grab: '<path d="M10.5 13.5a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1.1 1.1"/><path d="M13.5 10.5a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1.1-1.1"/>',
    airmix: '<path d="M6 4v16M12 4v16M18 4v16"/><rect x="3.8" y="12.5" width="4.4" height="3.2" rx="1" fill="currentColor"/><rect x="9.8" y="6.5" width="4.4" height="3.2" rx="1" fill="currentColor"/><rect x="15.8" y="10" width="4.4" height="3.2" rx="1" fill="currentColor"/>',
    whatsapp: '<path d="M4 20l1.2-4A8 8 0 1 1 8.3 19z"/><path d="M9 9.2c.3 2.4 2.4 4.6 5 5.2l1.1-1.2 1.8.8c-.2 1.3-1.2 2-2.4 1.9C11 15.6 8.3 13 8 9.6c0-1.2.7-2.2 1.9-2.4l.8 1.8z" fill="currentColor" stroke="none"/>',
    instagram: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><circle cx="16.8" cy="7.2" r="0.9" fill="currentColor"/>',
    web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 2.6 15.3 0 18M12 3c-2.6 2.7-2.6 15.3 0 18"/>',
    cafe: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5c-.6 1 .6 1.6 0 2.8M11.5 3.5c-.6 1 .6 1.6 0 2.8"/>',
    guardar: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
    recuperar: '<path d="M12 20V9M7.5 13.5L12 9l4.5 4.5M5 4.5h14"/>',
    prueba: '<path d="M9 3h6M10 3v6l-5.2 9.1A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.7-2.9L14 9V3"/><path d="M7.4 15h9.2"/>',
    nuevo: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><circle cx="12" cy="12" r="9.5"/>',
    compartir: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21"/>',
    estadisticas: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
    reproductor: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/><path d="M9 10l10-2"/>',
    oido: '<path d="M7 9.5a5.5 5.5 0 0111 0c0 2.6-1.6 3.8-2.7 4.8-1 .9-1.5 1.7-1.5 3a3 3 0 01-5.5 1.6"/><path d="M10.2 9.8a2.3 2.3 0 014.6 0c0 1.1-.7 1.7-1.3 2.2"/>'
  };
  function svg(name, cls) {
    return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }
  // Sprite para las páginas propias de la app (<svg><use href="#i-afinador">)
  function injectSprite() {
    if (document.getElementById('cb-sprite')) return;
    var s = '<svg id="cb-sprite" width="0" height="0" style="position:absolute" aria-hidden="true">';
    Object.keys(ICONS).forEach(function (k) {
      s += '<symbol id="i-' + k + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICONS[k] + '</symbol>';
    });
    document.body.insertAdjacentHTML('afterbegin', s + '</svg>');
  }

  /* ---------- rutas ---------- */
  // En la APK, el servidor interno no abre "carpeta/": hay que pedir "carpeta/index.html".
  function fixPath(url) {
    if (!NATIVE) return url;
    var u;
    try { u = new URL(url, location.href); } catch (e) { return url; }
    if (u.origin !== location.origin) return url;
    if (/\/$/.test(u.pathname)) u.pathname += 'index.html';
    return u.pathname + u.search + u.hash;
  }
  function go(url, kind) {
    if (kind && session) session.setItem('cbNav', kind);
    location.href = fixPath(url);
  }
  var HOME = '/app/';
  var path = location.pathname.replace(/index\.html$/, '');
  var isHome = path === HOME;
  var tool = document.body.getAttribute('data-tool');
  var page = document.body.getAttribute('data-app-page') || (TOOLS[tool] ? tool : '');

  // El selector de la web no tiene sentido dentro de la app: va al inicio.
  if (path === '/herramientas/' || (NATIVE && path === '/')) { location.replace(fixPath(HOME)); return; }

  function haptic(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms || 8); else if (nativo && nativo.vibrar) nativo.vibrar(ms || 8); } catch (e) { /* nada */ }
  }

  /* ---------- volver ---------- */
  function canGoBack() {
    if (window.navigation && typeof window.navigation.canGoBack === 'boolean') return window.navigation.canGoBack;
    return history.length > 1 && document.referrer.indexOf(location.origin) === 0;
  }
  function goBack() {
    if (session) session.setItem('cbNav', 'back');
    if (canGoBack()) history.back();
    else location.href = fixPath(HOME);
  }

  /* ---------- hoja de abajo ---------- */
  var sheet = null;
  function openSheet(inner) {
    closeSheet();
    sheet = document.createElement('div');
    sheet.className = 'cb-sheet';
    sheet.innerHTML = '<div class="cb-sheet__scrim" data-close></div><div class="cb-sheet__panel" role="dialog" aria-modal="true"><div class="cb-sheet__grip"></div>' + inner + '</div>';
    sheet.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) closeSheet(); });
    // deslizar hacia abajo para cerrar
    var panel = sheet.querySelector('.cb-sheet__panel'), y0 = null;
    panel.addEventListener('touchstart', function (e) { y0 = panel.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
    panel.addEventListener('touchmove', function (e) {
      if (y0 === null) return;
      var dy = Math.max(0, e.touches[0].clientY - y0);
      panel.style.transform = 'translateY(' + dy + 'px)';
    }, { passive: true });
    panel.addEventListener('touchend', function (e) {
      if (y0 === null) return;
      var dy = e.changedTouches[0].clientY - y0; y0 = null;
      if (dy > 90) closeSheet(); else panel.style.transform = '';
    });
    document.body.appendChild(sheet);
    return sheet;
  }
  function closeSheet() { if (sheet) { sheet.remove(); sheet = null; return true; } return false; }

  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ---------- barras ---------- */
  function buildAppBar() {
    if (isHome) return;
    var head = document.querySelector('.tool-head');
    var title = (TOOLS[tool] && TOOLS[tool].name) || document.body.getAttribute('data-app-title') ||
      (head && head.querySelector('h1') ? head.querySelector('h1').textContent.trim() : document.title.split('|')[0].trim());
    var isRoot = page === 'estudio';
    var bar = document.createElement('header');
    bar.className = 'cb-appbar';
    bar.innerHTML =
      (isRoot ? '<span style="width:12px"></span>' : '<button class="cb-iconbtn" type="button" data-cb-back aria-label="Volver">' + svg('back') + '</button>') +
      '<h1 class="cb-appbar__title">' + escapeHtml(title) + '</h1>' +
      '<div class="cb-appbar__slot"></div>' +
      (head ? '<button class="cb-iconbtn" type="button" data-cb-info aria-label="Qué es esta herramienta">' + svg('info') + '</button>' : '');
    document.body.insertBefore(bar, document.body.firstChild);

    // lo que había al costado del título (estado de guardado, etc.) pasa a la barra
    var aside = head && head.querySelector('.tool-head__aside');
    if (aside) {
      var slot = bar.querySelector('.cb-appbar__slot');
      while (aside.firstChild) slot.appendChild(aside.firstChild);
    }
    if (head) {
      var kicker = head.querySelector('.tool-head__kicker');
      var sub = head.querySelector('.tool-head__sub');
      bar.querySelector('[data-cb-info]').addEventListener('click', function () {
        openSheet(
          (kicker ? '<p class="cb-sheet__kicker">' + escapeHtml(kicker.textContent.trim()) + '</p>' : '') +
          '<h2 class="cb-sheet__title">' + escapeHtml(title) + '</h2>' +
          (sub ? '<p class="cb-sheet__text">' + escapeHtml(sub.textContent.trim()) + '</p>' : '') +
          '<p class="cb-sheet__text">Lo que guardás queda en este dispositivo. Desde <b>Estudio</b> podés guardar una copia de todo.</p>' +
          '<div class="cb-sheet__actions"><button class="btn" type="button" data-close>Listo</button></div>'
        );
      });
    }
  }

  function buildTabBar() {
    var tabs = [
      { id: 'inicio', label: 'Inicio', href: HOME, icon: 'inicio' },
      { id: 'afinador', label: 'Afinador', href: '/herramientas/afinador/', icon: 'afinador' },
      { id: 'piano', label: 'Piano', href: '/herramientas/piano/', icon: 'piano' },
      { id: 'metronomo', label: 'Metrónomo', href: '/herramientas/metronomo/', icon: 'metronomo' },
      { id: 'estudio', label: 'Estudio', href: '/app/estudio/', icon: 'estudio' }
    ];
    var current = isHome ? 'inicio' : page;
    var nav = document.createElement('nav');
    nav.className = 'cb-tabbar';
    nav.setAttribute('aria-label', 'Secciones');
    nav.innerHTML = tabs.map(function (t) {
      return '<a class="cb-tab" href="' + fixPath(t.href) + '" data-cb-tab' + (t.id === current ? ' aria-current="page"' : '') + '>' +
        '<span class="cb-tab__icon">' + svg(t.icon) + '</span>' + t.label + '</a>';
    }).join('');
    document.body.appendChild(nav);
  }

  /* ---------- clicks: navegación, vibración, links externos ---------- */
  document.addEventListener('click', function (e) {
    var back = e.target.closest('[data-cb-back]');
    if (back) { e.preventDefault(); haptic(); goBack(); return; }

    var a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented) return;
    if (a.matches('.quick__tile, .tile, .hrow, .resume, .list__row, [data-cb-tab], .hchips a')) haptic();
    var href = a.getAttribute('href');
    if (!href || href.charAt(0) === '#' || /^(mailto:|tel:|blob:|data:|javascript:)/i.test(href) || a.hasAttribute('download')) return;
    var u;
    try { u = new URL(href, location.href); } catch (err) { return; }

    if (a.hasAttribute('data-cb-tab')) {
      e.preventDefault();
      if (a.getAttribute('aria-current') === 'page') { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      go(href, 'tab');
      return;
    }
    if (u.origin === location.origin && NATIVE) {
      var fixed = fixPath(u.href);
      if (fixed !== u.pathname + u.search + u.hash || a.target) { e.preventDefault(); location.href = fixed; }
      return;
    }
    if (u.origin !== location.origin && NATIVE) {
      // en la APK los links de afuera (WhatsApp, Instagram, descargas) se abren en su app o en el navegador
      e.preventDefault();
      location.href = u.href;
    }
  }, false);

  /* ---------- botón atrás de Android / Escape ---------- */
  function closeTopLayer() {
    if (closeSheet()) return true;
    var show = document.getElementById('showMode');
    if (show && show.classList.contains('active')) { var c = document.getElementById('showCloseBtn'); if (c) c.click(); return true; }
    var frames = document.querySelectorAll('iframe');
    for (var i = 0; i < frames.length; i++) {
      try { var fw = frames[i].contentWindow; if (fw && fw.CBCerrarCapa && fw.CBCerrarCapa()) return true; } catch (e) { /* nada */ }
    }
    var dlg = document.querySelector('.cb-confirm, [role="dialog"][aria-modal="true"]:not([hidden])');
    if (dlg && dlg.getClientRects().length) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return true;
    }
    return false;
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet) closeSheet(); });

  if (NATIVE && cap && cap.Plugins && cap.Plugins.App) {
    cap.Plugins.App.addListener('backButton', function () {
      if (closeTopLayer()) return;
      if (isHome) { if (cap.Plugins.App.minimizeApp) cap.Plugins.App.minimizeApp(); else cap.Plugins.App.exitApp(); return; }
      goBack();
    });
    // vuelta del portal de clientes: Google se abre en el navegador y vuelve con claraboya://cliente?c=…
    var deVuelta = function (url) {
      if (!/^claraboya:\/\/cliente/.test(url || '')) return;
      if (/[?&]aviso=(\w+)/.test(url)) {   // tocaron una notificación del portal
        var av = RegExp.$1;
        try { if (sessionStorage.getItem('cbPortalAviso') === av) return; sessionStorage.setItem('cbPortalAviso', av); } catch (e) { return; }
        if (tool !== 'cliente') go('/cliente/', 'forward'); else location.reload();
        return;
      }
      var m = /[?&]c=([\w-]{32})/.exec(url);
      try {
        if (!m || sessionStorage.getItem('cbPortalUltimo') === m[1]) return;   // la app se abrió con ese link: se usa una sola vez
        sessionStorage.setItem('cbPortalUltimo', m[1]); sessionStorage.setItem('cbPortalCodigo', m[1]);
      } catch (e) { return; }
      go('/cliente/', 'forward');
    };
    cap.Plugins.App.addListener('appUrlOpen', function (e) { deVuelta(e && e.url); });
    if (cap.Plugins.App.getLaunchUrl) cap.Plugins.App.getLaunchUrl().then(function (r) { deVuelta(r && r.url); }).catch(function () { /* nada */ });
  }

  /* ---------- audios que llegan de otra app (Abrir con / Compartir) → Reproductor ---------- */
  var rep = NATIVE && cap && cap.Plugins && cap.Plugins.Reproductor;
  if (rep && tool !== 'reproductor') {
    var irReproductor = function () { go('/herramientas/reproductor/', 'forward'); };
    try {
      rep.hayRecibidos().then(function (r) { if (r && (r.n > 0 || r.copiando)) irReproductor(); }).catch(function () { /* nada */ });
      rep.addListener('recibiendo', irReproductor);
      rep.addListener('llegaron', irReproductor);
      rep.addListener('abrir', irReproductor);   // tocaron la notificación del Reproductor
    } catch (e) { /* nada */ }
  }

  /* ---------- volver deslizando desde el borde (iPhone/iPad instalada) ---------- */
  if (IOS && !isHome) {
    var sx = null, sy = 0;
    document.addEventListener('touchstart', function (e) { var t = e.touches[0]; sx = t.clientX < 22 ? t.clientX : null; sy = t.clientY; }, { passive: true });
    document.addEventListener('touchend', function (e) {
      if (sx === null) return;
      var t = e.changedTouches[0];
      if (t.clientX - sx > 70 && Math.abs(t.clientY - sy) < 50) goBack();
      sx = null;
    }, { passive: true });
  }

  /* ---------- teclado abierto: se esconde la barra de abajo ---------- */
  document.addEventListener('focusin', function (e) { if (e.target.matches('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, [contenteditable]')) html.classList.add('cb-keyboard'); });
  document.addEventListener('focusout', function () { html.classList.remove('cb-keyboard'); });

  /* ---------- APK: pantalla encendida, ventanas, archivos ---------- */
  if (NATIVE && nativo) {
    if (nativo.pantallaEncendida) {
      var wakeLocks = 0;
      var fakeLock = function () {
        wakeLocks++; nativo.pantallaEncendida(true);
        var lock = { released: false, type: 'screen', addEventListener: function () {}, removeEventListener: function () {},
          release: function () { if (!lock.released) { lock.released = true; wakeLocks = Math.max(0, wakeLocks - 1); if (!wakeLocks) nativo.pantallaEncendida(false); } return Promise.resolve(); } };
        return Promise.resolve(lock);
      };
      try { Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: fakeLock } }); } catch (e) { /* nada */ }
    }
  }
  if (NATIVE) {
    window.open = function (url) { if (url) location.href = String(url); return null; };
  }

  // Pantalla encendida donde se usa en vivo: afinador abierto y modo show del setlist.
  var keep = null;
  function setKeepAwake(on) {
    if (on && !keep && navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { keep = l; }).catch(function () {});
    if (!on && keep) { keep.release(); keep = null; }
  }
  if (tool === 'afinador') {
    setKeepAwake(true);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { keep = null; setKeepAwake(true); } });
  }
  if (tool === 'armador-de-setlists') {
    var showEl = document.getElementById('showMode');
    if (showEl) new MutationObserver(function () { setKeepAwake(showEl.classList.contains('active')); }).observe(showEl, { attributes: true, attributeFilter: ['class'] });
  }

  /* ---------- última herramienta usada ---------- */
  if (store && TOOLS[tool]) {
    try { store.setItem('cb.app.ultima', JSON.stringify({ tool: tool, t: Date.now() })); } catch (e) { /* nada */ }
  }

  /* ---------- versión nueva (solo APK) ---------- */
  function newer(a, b) {
    var x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
    return false;
  }
  // Canal: "oficial" (lo que sale los lunes) o "prueba" (cada cambio, para probar antes).
  function canal() { try { return store && store.getItem('cb.app.canal') === 'prueba' ? 'prueba' : 'oficial'; } catch (e) { return 'oficial'; } }
  function setCanal(c) { try { store.setItem('cb.app.canal', c); store.removeItem('cb.app.update.oficial'); store.removeItem('cb.app.update.prueba'); } catch (e) { /* nada */ } }
  function getRelease(path) {
    return fetch('https://api.github.com/repos/' + REPO + '/releases/' + path, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rel) {
        if (!rel) return null;
        var m = String(rel.name || rel.tag_name || '').match(/\d+\.\d+\.\d+/);
        var asset = (rel.assets || []).filter(function (a) { return a.name === 'Claraboya.apk'; })[0];
        if (!m || !asset) return null;
        return { version: m[0], sha: rel.target_commitish || '', url: asset.browser_download_url, notes: rel.body || '', fecha: rel.published_at || '', prueba: !!rel.prerelease };
      })
      .catch(function () { return null; });
  }
  // ¿Esa versión es más nueva que la que está corriendo ahora?
  function esNueva(info) {
    if (!info) return false;
    if (info.prueba) return !!info.sha && info.sha !== COMMIT && COMMIT !== 'local' && (!BUILT || info.fecha > BUILT);
    return newer(info.version, VERSION);
  }
  // Devuelve la versión para instalar si es más nueva que la que está corriendo; si no, null.
  // Lo consultado se guarda una hora, pero solo vale para la versión que lo guardó:
  // recién actualizada, la app vuelve a preguntar y no sigue avisando de la que ya instaló.
  var consultando = {};
  function checkUpdate(force) {
    if (!NATIVE || !window.fetch || !store) return Promise.resolve(null);
    var c = canal(), key = 'cb.app.update.' + c, cached = null, yo = VERSION + ' ' + COMMIT;
    try { cached = JSON.parse(store.getItem(key) || 'null'); } catch (e) { /* nada */ }
    if (!force && cached && cached.v === yo && Date.now() - cached.t < 3600 * 1000) return Promise.resolve(esNueva(cached.info) ? cached.info : null);
    if (!force && consultando[c]) return consultando[c];   // el Inicio y el aviso al abrir comparten la misma consulta
    var oficial = getRelease('latest').then(function (r) { return r && newer(r.version, VERSION) ? r : null; });
    var todo = c !== 'prueba' ? oficial : getRelease('tags/prueba').then(function (r) {
      return r && esNueva(r) ? r : oficial;
    });
    consultando[c] = todo.then(function (info) {
      try { store.setItem(key, JSON.stringify({ t: Date.now(), v: yo, info: info })); } catch (e) { /* nada */ }
      consultando[c] = null;
      return info;
    });
    return consultando[c];
  }
  function updLabel(info) { return info.version + (info.prueba ? ' · prueba' : ''); }
  function updKey(info) { return info.prueba ? info.sha : info.version; }

  // Novedades del Release (las líneas "- ..." de CAMBIOS.md)
  function notesHtml(md) {
    var items = String(md || '').split(/\r?\n/).filter(function (l) { return /^\s*[-*]\s+/.test(l); }).map(function (l) { return l.replace(/^\s*[-*]\s+/, ''); });
    if (!items.length) return '';
    var more = items.length > 6 ? '<li>…y más cosas.</li>' : '';
    return '<ul class="cb-notes">' + items.slice(0, 6).map(function (t) { return '<li>' + escapeHtml(t) + '</li>'; }).join('') + more + '</ul>';
  }

  var pendingUpdate = null;
  function promptUpdate(info) {
    var el = openSheet(
      '<p class="cb-sheet__kicker">Hay una versión nueva</p>' +
      '<h2 class="cb-sheet__title">Claraboya ' + escapeHtml(updLabel(info)) + '</h2>' +
      (notesHtml(info.notes) ? '<p class="cb-sheet__text" style="margin-bottom:6px">Qué trae:</p>' + notesHtml(info.notes) : '') +
      '<div class="cb-upd" data-cb-upd hidden><div class="cb-upd__bar"><i></i></div><p class="cb-sheet__text" data-cb-upd-txt></p></div>' +
      '<div class="cb-sheet__actions" data-cb-upd-actions>' +
        '<button class="btn primary" type="button" data-cb-upd-go>Actualizar ahora</button>' +
        '<button class="btn ghost" type="button" data-cb-upd-later>Más tarde</button>' +
      '</div>'
    );
    el.querySelector('[data-cb-upd-go]').addEventListener('click', function () { haptic(); startUpdate(info, el); });
    el.querySelector('[data-cb-upd-later]').addEventListener('click', function () {
      try { store.setItem('cb.app.updSnooze', JSON.stringify({ k: updKey(info), until: Date.now() + 12 * 3600 * 1000 })); } catch (e) { /* nada */ }
      closeSheet();
    });
  }
  function startUpdate(info, el) {
    // APK viejas sin el puente de actualización: se baja con el navegador
    if (!nativo || !nativo.actualizar) { location.href = info.url; return; }
    var box = el && el.querySelector('[data-cb-upd]'), txt = el && el.querySelector('[data-cb-upd-txt]'), bar = el && el.querySelector('.cb-upd__bar i');
    var actions = el && el.querySelector('[data-cb-upd-actions]');
    function say(t, pct) { if (box) box.hidden = false; if (txt) txt.textContent = t; if (bar && pct != null) bar.style.width = pct + '%'; }
    if (nativo.puedeInstalar && !nativo.puedeInstalar()) {
      pendingUpdate = info;
      say('La primera vez, Android te pide permiso: activá «Permitir de esta fuente» para Claraboya y volvé. La descarga arranca sola.', 0);
      if (actions) actions.innerHTML = '<button class="btn primary" type="button" data-cb-perm>Abrir el permiso</button>';
      if (actions) actions.querySelector('[data-cb-perm]').addEventListener('click', function () { nativo.pedirPermisoInstalar(); });
      return;
    }
    pendingUpdate = null;
    var r = nativo.actualizar(info.url);
    if (r !== 'bajando') { say(r, 0); return; }
    if (actions) actions.hidden = true;
    say('Bajando la versión nueva…', 2);
    var poll = setInterval(function () {
      var st = {};
      try { st = JSON.parse(nativo.estadoActualizacion()); } catch (e) { st = { estado: 'error' }; }
      if (st.estado === 'bajando') { say('Bajando la versión nueva… ' + (st.progreso || 0) + '%', Math.max(2, st.progreso || 0)); return; }
      clearInterval(poll);
      if (st.estado === 'listo') {
        say('Listo. Tocá «Instalar» en la ventana de Android: tus cosas guardadas no se pierden.', 100);
        var res = nativo.instalarActualizacion();
        if (res !== 'ok') say(res, 100);
      } else {
        say('No se pudo bajar. Revisá la conexión y probá de nuevo.', 0);
        if (actions) { actions.hidden = false; }
      }
    }, 400);
  }
  // Al volver del ajuste de permisos, si ya está dado, arranca sola
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !pendingUpdate || !nativo || !nativo.puedeInstalar || !nativo.puedeInstalar()) return;
    var info = pendingUpdate; pendingUpdate = null;
    startUpdate(info, sheet);
  });
  // Al abrir la app: si hay versión nueva, avisa una vez por sesión (salvo "Más tarde")
  function autoPrompt() {
    if (!NATIVE || !session || session.getItem('cbUpdAsked')) return;
    checkUpdate(false).then(function (info) {
      if (!info) return;
      var snooze = null;
      try { snooze = JSON.parse(store.getItem('cb.app.updSnooze') || 'null'); } catch (e) { /* nada */ }
      if (snooze && snooze.k === updKey(info) && Date.now() < snooze.until) return;
      try { session.setItem('cbUpdAsked', '1'); } catch (e) { /* nada */ }
      setTimeout(function () { if (!sheet) promptUpdate(info); }, 900);
    });
  }

  /* ---------- copia de todo (Estudio) ---------- */
  function allKeys() {
    var keys = [];
    if (!store) return keys;
    for (var i = 0; i < store.length; i++) { var k = store.key(i); if (k && k.indexOf('cb.') === 0 && k.indexOf('cb.app.') !== 0) keys.push(k); }
    return keys;
  }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  // Pasarle la app a alguien: un link que sirve para Android, iPhone y la compu
  function shareApp() {
    if (!window.CB || !CB.share) return;
    CB.share({
      title: 'Claraboya',
      text: 'Te paso Claraboya: afinador, metrónomo, piano y más herramientas gratis para músicos. Se instala en Android y en iPhone:',
      url: WEB + '/bajar/'
    });
  }

  function backupAll() {
    var data = {};
    allKeys().forEach(function (k) { data[k] = store.getItem(k); });
    var payload = { app: 'claraboya-herramientas', tool: 'todas', version: 1, exportedAt: new Date().toISOString(), data: data };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    if (window.CB && window.CB.saveFile) return window.CB.saveFile(blob, 'claraboya-copia-' + today() + '.json');
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'claraboya-copia-' + today() + '.json'; a.click();
  }
  function restoreAll() {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/json,.json';
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        var p; try { p = JSON.parse(r.result); } catch (e) { p = null; }
        if (!p || p.app !== 'claraboya-herramientas' || !p.data) { toast('Ese archivo no es una copia de Claraboya.'); return; }
        if (p.tool !== 'todas') { toast('Esa es la copia de una sola herramienta: recuperala desde esa herramienta.'); return; }
        var ask = window.CB && window.CB.confirm ? window.CB.confirm('Vas a reemplazar todo lo guardado en la app por la copia del ' + String(p.exportedAt || '').slice(0, 10) + '.', 'Recuperar copia') : Promise.resolve(confirm('¿Recuperar la copia?'));
        ask.then(function (yes) {
          if (!yes) return;
          allKeys().forEach(function (k) { store.removeItem(k); });
          Object.keys(p.data).forEach(function (k) { if (k.indexOf('cb.') === 0) store.setItem(k, p.data[k]); });
          toast('Listo, recuperaste tu copia.');
        });
      };
      r.readAsText(f);
    });
    input.click();
  }
  function toast(msg) {
    if (window.CB && window.CB.toast) return window.CB.toast(msg);
    var t = document.createElement('div'); t.className = 'cb-toast is-on'; t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3600);
  }

  /* ---------- páginas propias: inicio y estudio ---------- */
  function initHome() {
    var hello = document.querySelector('[data-cb-hello]');
    if (hello) {
      var h = new Date().getHours();
      hello.textContent = h < 6 ? 'Buenas noches' : h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
    }
    var resume = document.querySelector('[data-cb-resume]');
    if (resume && store) {
      var last = null;
      try { last = JSON.parse(store.getItem('cb.app.ultima') || 'null'); } catch (e) { /* nada */ }
      if (last && TOOLS[last.tool]) {
        resume.href = fixPath('/herramientas/' + last.tool + '/');
        resume.querySelector('[data-cb-resume-name]').textContent = TOOLS[last.tool].name;
        resume.querySelector('use').setAttribute('href', '#i-' + TOOLS[last.tool].icon);
        resume.hidden = false;
      }
    }
    if (!NATIVE || IOS) document.querySelectorAll('[data-cb-android-only]').forEach(function (el) { if (IOS) el.hidden = true; });
    var banner = document.querySelector('[data-cb-update]');
    if (banner) checkUpdate(false).then(function (info) {
      if (!info) return;
      banner.querySelector('[data-cb-update-v]').textContent = updLabel(info);
      var a = banner.querySelector('a');
      a.href = '#';
      a.textContent = 'Actualizar';
      a.addEventListener('click', function (e) { e.preventDefault(); promptUpdate(info); });
      banner.hidden = false;
    });
    // Abierta en una pestaña de Safari (iPhone o iPad): invitar a agregarla a inicio
    if (IOS && !NATIVE && !STANDALONE) {
      var tip = document.createElement('div');
      tip.className = 'cb-update cb-update--ios';
      tip.innerHTML = '<img src="/img/app-180.png" alt="" width="36" height="36"><p><b>Agregala a inicio</b> y usala a pantalla completa, como en Android.</p><a class="btn" href="#">Ver cómo</a>';
      tip.querySelector('a').addEventListener('click', function (e) { e.preventDefault(); if (window.CBInstalar) window.CBInstalar.abrir(); });
      var ref = banner || document.querySelector('[data-cb-chips]');
      if (ref) ref.parentNode.insertBefore(tip, ref);
    }
  }
  function initChips() {
    var nav = document.querySelector('[data-cb-chips]');
    if (!nav) return;
    var links = Array.prototype.slice.call(nav.querySelectorAll('a[href^="#"]'));
    var lock = 0;
    function mark(id) {
      links.forEach(function (a) { a.setAttribute('aria-current', a.getAttribute('href') === '#' + id ? 'true' : 'false'); });
      var cur = nav.querySelector('[aria-current="true"]');
      if (cur && cur.scrollIntoView) { var l = cur.offsetLeft - 16; nav.scrollTo({ left: l, behavior: 'smooth' }); }
    }
    nav.addEventListener('click', function (e) {
      var a = e.target.closest('a[href^="#"]'); if (!a) return;
      e.preventDefault();
      var sec = document.getElementById(a.getAttribute('href').slice(1)); if (!sec) return;
      lock = Date.now() + 700; mark(sec.id);
      sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    if (!('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      if (Date.now() < lock) return;
      var best = null;
      entries.forEach(function (en) { if (en.isIntersecting && (!best || en.boundingClientRect.top < best.boundingClientRect.top)) best = en; });
      if (best) mark(best.target.id);
    }, { rootMargin: '-70px 0px -55% 0px', threshold: 0 });
    links.forEach(function (a) { var sec = document.getElementById(a.getAttribute('href').slice(1)); if (sec) io.observe(sec); });
  }
  /* ---------- Estudio: lugares libres de la semana ----------
     Una tarea diaria lee el calendario del estudio y publica solo lo libre en la rama `dispo` del repo
     (scripts/dispo.mjs). Se guarda la última copia en el teléfono (fuera de la copia de «Tus datos»). */
  var DISPO_URL = 'https://raw.githubusercontent.com/joaquinnachman/claraboya/dispo/dispo.json';
  var DISPO_KEY = 'cbdev.dispo';
  var WA_ESTUDIO = '5491168499750';
  var DIAS_SEM = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  function dispoValida(d) {
    if (!d || d.v !== 1 || !Array.isArray(d.dias) || d.dias.length > 14 || typeof d.generado !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(d.generado)) return null;
    var hora = /^([01]\d|2[0-4]):[0-5]\d$/, dias = [];
    for (var i = 0; i < d.dias.length; i++) {
      var x = d.dias[i];
      if (!x || !/^\d{4}-\d{2}-\d{2}$/.test(x.fecha) || !Array.isArray(x.libre) || x.libre.length > 8) return null;
      for (var j = 0; j < x.libre.length; j++) {
        var r = x.libre[j];
        if (!Array.isArray(r) || r.length !== 2 || !hora.test(r[0]) || !hora.test(r[1]) || r[0] >= r[1]) return null;
      }
      dias.push({ fecha: x.fecha, libre: x.libre.map(function (r) { return [r[0], r[1]]; }) });
    }
    return { generado: d.generado.slice(0, 16), abre: hora.test(d.abre) ? d.abre : '10:00', cierra: hora.test(d.cierra) ? d.cierra : '22:00', dias: dias };
  }
  function ahoraAR() {   // fecha y hora de Argentina, aunque el teléfono esté en otra zona
    try {
      var p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return { fecha: p.year + '-' + p.month + '-' + p.day, min: Number(p.hour) * 60 + Number(p.minute) };
    } catch (e) { var d = new Date(); return { fecha: d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2), min: d.getHours() * 60 + d.getMinutes() }; }
  }
  function aMin(h) { return Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)); }
  function hTexto(h) { return h.slice(3) === '00' ? String(Number(h.slice(0, 2))) : Number(h.slice(0, 2)) + ':' + h.slice(3); }
  function rangosTexto(libre) {
    return libre.map(function (r) { return 'de ' + hTexto(r[0]) + ' a ' + hTexto(r[1]); }).join(' y ') + ' h';
  }
  function diasEntre(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }
  function pintarDispo(box, d) {
    var ahora = ahoraAR(), lista = box.querySelector('[data-cb-dispo-lista]'), act = box.querySelector('[data-cb-dispo-act]');
    var abre = aMin(d.abre), cierra = aMin(d.cierra), largo = cierra - abre;
    var dias = d.dias.filter(function (x) { return x.fecha >= ahora.fecha; }).map(function (x) {
      if (x.fecha !== ahora.fecha) return x;
      var desde = Math.ceil((ahora.min + 30) / 30) * 30;   // hoy: desde la próxima media hora con margen
      return { fecha: x.fecha, libre: x.libre.map(function (r) { return [Math.max(aMin(r[0]), desde), aMin(r[1])]; })
        .filter(function (r) { return r[1] - r[0] > 120; })
        .map(function (r) { return [('0' + Math.floor(r[0] / 60)).slice(-2) + ':' + ('0' + r[0] % 60).slice(-2), ('0' + Math.floor(r[1] / 60)).slice(-2) + ':' + ('0' + r[1] % 60).slice(-2)]; }) };
    });
    var T = window.CBTurnos, cierre = T && T.cierreDe(ahora.fecha);
    if (T) dias = dias.filter(function (x) { return !T.cerrado(x.fecha); }).map(function (x) { return { fecha: x.fecha, libre: T.recortar(x.libre) }; });
    if (cierre) {   // vacaciones: nada de turnos que no existen
      var hasta = Number(cierre[1].slice(8)) + '/' + Number(cierre[1].slice(5, 7));
      if (act) act.textContent = '';
      if (!dias.length) lista.innerHTML = '<a class="list__row" data-cb-reservar href="https://wa.me/' + WA_ESTUDIO + '?text=' + encodeURIComponent('Hola! Vi en la app que están de vacaciones. Quiero reservar una sesión para la vuelta.') + '"><span class="list__text"><b>Estamos de vacaciones hasta el ' + hasta + '</b><small>Escribinos y te guardamos un lugar para la vuelta.</small></span><span class="dispo__wa"><svg aria-hidden="true"><use href="#i-whatsapp"/></svg></span></a>';
      if (!dias.length) { var nt = box.querySelector('[data-cb-dispo-nota]'); if (nt) nt.textContent = ''; box.hidden = false; return; }
    }
    if (!dias.length) { box.hidden = true; return; }
    var viejo = diasEntre(d.generado.slice(0, 10), ahora.fecha);
    if (act) act.textContent = (viejo <= 0 ? 'Actualizado hoy a las ' : viejo === 1 ? 'Actualizado ayer a las ' : 'Actualizado el ' + d.generado.slice(8, 10) + '/' + d.generado.slice(5, 7) + ' a las ') + hTexto(d.generado.slice(11, 16)) + (viejo >= 2 ? ' · puede haber cambiado' : '');
    var hayLibre = false;
    lista.innerHTML = dias.map(function (x) {
      var f = new Date(x.fecha + 'T12:00:00Z'), dow = DIAS_SEM[f.getUTCDay()], dm = x.fecha.slice(8, 10) + '/' + x.fecha.slice(5, 7);
      var nombre = x.fecha === ahora.fecha ? 'Hoy' : diasEntre(ahora.fecha, x.fecha) === 1 ? 'Mañana' : dow.slice(0, 3);
      var barra = x.libre.map(function (r) {
        var a = Math.max(aMin(r[0]), abre), b = Math.min(aMin(r[1]), cierra);
        return '<i style="left:' + ((a - abre) / largo * 100).toFixed(2) + '%;width:' + ((b - a) / largo * 100).toFixed(2) + '%"></i>';
      }).join('');
      var cabeza = '<span class="dispo__fecha"><b>' + escapeHtml(nombre) + '</b><span>' + dm + '</span></span>' +
        '<span class="dispo__info"><span class="dispo__barra" aria-hidden="true">' + barra + '</span>';
      if (!x.libre.length) return '<div class="list__row dispo__dia is-ocupado">' + cabeza + '<small>Ocupado</small></span><span class="dispo__wa is-vacio" aria-hidden="true"></span></div>';
      hayLibre = true;
      var msg = 'Hola! Vi en la app de Claraboya que el ' + dow + ' ' + dm + ' está libre ' + rangosTexto(x.libre) + '. ¿Puedo reservar una sesión?';
      return '<a class="list__row dispo__dia" data-cb-reservar href="https://wa.me/' + WA_ESTUDIO + '?text=' + encodeURIComponent(msg) + '" aria-label="Reservar el ' + dow + ' ' + dm + ', libre ' + rangosTexto(x.libre) + '">' +
        cabeza + '<small>Libre ' + rangosTexto(x.libre) + '</small></span><span class="dispo__wa"><svg aria-hidden="true"><use href="#i-whatsapp"/></svg></span></a>';
    }).join('');
    var nota = box.querySelector('[data-cb-dispo-nota]');
    if (nota) nota.textContent = hayLibre ? 'Tocá un día y reservá tu sesión por WhatsApp.' : 'Estos días ya están completos. Escribinos y buscamos un lugar en la semana que viene.';
    box.hidden = false;
  }
  function initDispo() {
    var box = document.querySelector('[data-cb-dispo]');
    if (!box) return;
    var guardada = null;
    try { guardada = dispoValida(JSON.parse(localStorage.getItem(DISPO_KEY) || 'null')); } catch (e) { guardada = null; }
    if (guardada) pintarDispo(box, guardada);
    var conf = window.CBTurnos ? window.CBTurnos.conf() : Promise.resolve();
    box.addEventListener('click', function (e) { if (e.target.closest('[data-cb-reservar]') && window.CBUso) window.CBUso('reservar'); });
    if (!window.fetch || navigator.onLine === false) return;
    fetch(DISPO_URL, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); }).then(function (j) {
      var d = dispoValida(j);
      if (!d || (guardada && d.generado < guardada.generado)) return;
      try { localStorage.setItem(DISPO_KEY, JSON.stringify(j)); } catch (e) { /* sin lugar: se muestra igual */ }
      return conf.then(function () { pintarDispo(box, d); });
    }).catch(function () { /* sin internet o sin datos: queda la última copia, o nada */ });
  }
  /* ---------- Estudio: cartel del portal de clientes (solo si el portal está abierto) ---------- */
  function initPortal() {
    var box = document.querySelector('[data-cb-portal]');
    if (!box || !window.fetch) return;
    var base = (location.origin === 'https://claraboyaestudio.netlify.app' ? '' : 'https://claraboyaestudio.netlify.app') + '/api/portal/';
    var sesion = null; try { sesion = localStorage.getItem('cbdev.portal'); } catch (e) { /* nada */ }
    fetch(base + 'estado', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (e) {
      if (!e || !(e.listo || (e.configurado && sesion))) return;   // cerrado: solo lo ve quien ya entró (admin)
      box.hidden = false;
      if (!sesion) return;
      box.querySelector('[data-cb-portal-t]').textContent = 'Tus temas en Claraboya';
      return fetch(base + 'datos', { headers: { Authorization: 'Bearer ' + sesion }, cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (!d || !d.archivos) return;
        if (d.cuenta && d.cuenta.estado === 'pagar') { box.querySelector('[data-cb-portal-txt]').textContent = 'Hasta el ' + d.cuenta.hasta + ' se paga el mes: mirá tu cuenta.'; return; }
        var vistos = {}; try { vistos = JSON.parse(localStorage.getItem('cbdev.portal.visto') || '{}') || {}; } catch (e) { /* nada */ }
        var desde = Math.max(vistos[d.cliente] || 0, Date.now() - 7 * 864e5);
        var n = d.archivos.filter(function (f) { return (Date.parse(f.fecha) || 0) > desde; }).length;
        box.querySelector('[data-cb-portal-txt]').textContent = n ? (n === 1 ? 'Tenés un archivo nuevo para escuchar.' : 'Tenés ' + n + ' archivos nuevos para escuchar.') : 'Mirá en qué está cada tema y todo lo que te mandamos.';
      });
    }).catch(function () { /* sin internet: no se muestra */ });
  }
  function initEstudio() {
    initPortal();
    initDispo();
    var v = document.querySelector('[data-cb-version]');
    if (v) v.textContent = VERSION;
    var status = document.querySelector('[data-cb-update-status]');
    var btn = document.querySelector('[data-cb-check]');
    var found = null;
    if (v && NATIVE && canal() === 'prueba' && COMMIT.length > 7) v.textContent = VERSION + ' · prueba ' + COMMIT.slice(0, 7);
    function paintStatus(info) {
      found = info;
      if (!status) return;
      if (info) status.innerHTML = 'Hay una versión nueva: <b>' + escapeHtml(updLabel(info)) + '</b>. Tocá para actualizar.';
      else status.textContent = 'Tenés la última versión. Tocá para buscar de nuevo.';
    }
    if (status) {
      if (!NATIVE) status.textContent = 'Se actualiza sola cuando la abrís con internet.';
      else { status.textContent = 'Buscando…'; checkUpdate(false).then(paintStatus); }
    }
    if (btn) btn.addEventListener('click', function () {
      if (!NATIVE) { location.reload(); return; }
      if (found) { promptUpdate(found); return; }
      status.textContent = 'Buscando…';
      checkUpdate(true).then(function (info) { paintStatus(info); if (info) promptUpdate(info); else toast('Ya tenés la última versión.'); });
    });
    var canalBox = document.querySelector('[data-cb-canal]');
    if (canalBox) {
      if (!NATIVE) { var row = canalBox.closest('.list__row'); if (row) row.hidden = true; }
      canalBox.checked = canal() === 'prueba';
      canalBox.addEventListener('change', function () {
        setCanal(canalBox.checked ? 'prueba' : 'oficial');
        toast(canalBox.checked ? 'Listo: vas a recibir las versiones de prueba.' : 'Listo: solo las versiones de los lunes.');
        if (status) { status.textContent = 'Buscando…'; checkUpdate(true).then(paintStatus); }
      });
    }
    var uso = document.querySelector('[data-cb-uso]');
    if (uso) {
      try { uso.checked = localStorage.getItem('cb.app.sinEstadisticas') !== '1'; } catch (e) { uso.checked = true; }
      uso.addEventListener('change', function () {
        try { if (uso.checked) localStorage.removeItem('cb.app.sinEstadisticas'); else localStorage.setItem('cb.app.sinEstadisticas', '1'); } catch (e) { /* nada */ }
        toast(uso.checked ? 'Gracias: así sabemos qué mejorar.' : 'Listo: no se manda nada más.');
      });
    }
    document.querySelectorAll('[data-cb-backup-all]').forEach(function (b) { b.addEventListener('click', backupAll); });
    document.querySelectorAll('[data-cb-share-app]').forEach(function (b) { b.addEventListener('click', shareApp); });
    document.querySelectorAll('[data-cb-restore-all]').forEach(function (b) { b.addEventListener('click', restoreAll); });
    if (IOS) document.querySelectorAll('[data-cb-android-only]').forEach(function (el) { el.hidden = true; });
    var addRow = document.querySelector('[data-cb-ios-add]');
    if (addRow && IOS && !NATIVE && !STANDALONE) {
      addRow.hidden = false;
      addRow.addEventListener('click', function () { if (window.CBInstalar) window.CBInstalar.abrir(); });
    }
    var webRow = document.querySelector('[data-cb-web]');
    if (webRow && !NATIVE && !STANDALONE) {
      webRow.hidden = false;
      // la web común no tiene transiciones: se apagan antes de salir para que no quede una a medias
      webRow.addEventListener('click', function () {
        document.querySelectorAll('head style').forEach(function (st) { if (st.textContent.indexOf('@view-transition') >= 0) st.remove(); });
      });
    }
  }

  /* ---------- el logo: un vúmetro que cada tanto se mueve ----------
     El SVG lo arma scripts/iconos.py: cada segmento trae su columna (data-c) y su número desde arriba
     (data-n), y el SVG trae los colores y el pico de reposo, que es como se ve el ícono. Cada tanto
     pasa "un golpe de música": los dos medidores suben y bajan un ratito y vuelven a quedar como el ícono.
     Solo corre mientras se mueve (unos 2 segundos cada 7 a 13), no se mueve si el teléfono pide menos
     movimiento y no gasta nada con la app en segundo plano. */
  function initVumetro() {
    var imgs = Array.prototype.slice.call(document.querySelectorAll('img[src$="app-logo.svg"]'));
    if (!imgs.length || !window.fetch || !window.DOMParser) return;
    fetch(imgs[0].src).then(function (r) { return r.ok ? r.text() : Promise.reject(r.status); }).then(function (txt) {
      var base = new DOMParser().parseFromString(txt, 'image/svg+xml').documentElement;
      if (!base || base.nodeName.toLowerCase() !== 'svg') return;
      var C = (base.getAttribute('data-colores') || '').split(',');  // apagado, prendido, caliente, pico
      var N = +base.getAttribute('data-segmentos') || 12;
      var reposo = (base.getAttribute('data-pico') || '2,4').split(',').map(function (p) { return N - +p; });  // altura prendida
      var medidores = imgs.map(function (img) {
        var s = document.importNode(base, true);
        s.setAttribute('class', (img.getAttribute('class') || '') + ' cb-vumetro');
        s.setAttribute('width', img.getAttribute('width') || '34');
        s.setAttribute('height', img.getAttribute('height') || '34');
        s.setAttribute('aria-hidden', 'true');
        s.setAttribute('focusable', 'false');
        img.parentNode.replaceChild(s, img);
        var segs = [[], []];
        Array.prototype.forEach.call(s.querySelectorAll('polygon'), function (p) { segs[+p.getAttribute('data-c')][+p.getAttribute('data-n')] = p; });
        return { el: s, segs: segs, alto: reposo.slice() };
      });
      if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      var nivel = reposo.slice(), meta = reposo.slice(), corriendo = false, fin = 0, proximoGolpe = 0, antes = 0, espera = null;
      function pintar() {
        medidores.forEach(function (m) {
          for (var c = 0; c < 2; c++) {
            var h = Math.round(nivel[c]);
            if (h === m.alto[c]) continue;
            m.alto[c] = h;
            var p = N - h;  // segmento del pico
            for (var i = 0; i < N; i++) {
              var seg = m.segs[c][i];
              if (seg) seg.setAttribute('fill', i < p ? C[0] : i === p ? C[3] : i === p + 1 ? C[2] : C[1]);
            }
          }
        });
      }
      function cuadro(t) {
        var dt = antes ? Math.min(t - antes, 64) : 16;
        antes = t;
        if (t < fin && t >= proximoGolpe) {
          // un golpe nuevo: los dos canales parecidos, con un poco de diferencia entre sí
          var golpe = Math.random() < 0.12 ? 2 : Math.floor(Math.random() * 6) - 4;  // -4 a +1, a veces llega arriba de todo
          for (var c = 0; c < 2; c++) meta[c] = Math.max(3, Math.min(N, reposo[c] + golpe + Math.round(Math.random() * 2 - 1)));
          proximoGolpe = t + 120 + Math.random() * 120;
        } else if (t >= fin) { meta[0] = reposo[0]; meta[1] = reposo[1]; }
        for (var k = 0; k < 2; k++) {
          if (meta[k] > nivel[k]) nivel[k] = meta[k];                                      // sube de golpe
          else nivel[k] = Math.max(meta[k], nivel[k] - dt * 0.011);                         // baja despacio, como la aguja
        }
        pintar();
        if (t >= fin && Math.round(nivel[0]) === reposo[0] && Math.round(nivel[1]) === reposo[1]) {
          nivel[0] = reposo[0]; nivel[1] = reposo[1]; pintar(); corriendo = false; programar(7000 + Math.random() * 6000);
          return;
        }
        requestAnimationFrame(cuadro);
      }
      function golpe() {
        if (corriendo) return;
        if (document.hidden) { programar(4000); return; }
        clearTimeout(espera);
        corriendo = true; antes = 0; proximoGolpe = 0;
        fin = performance.now() + 1500 + Math.random() * 900;
        requestAnimationFrame(cuadro);
      }
      function programar(ms) { clearTimeout(espera); espera = setTimeout(golpe, ms); }
      medidores.forEach(function (m) { m.el.addEventListener('pointerdown', golpe); });  // si lo tocás, también suena
      programar(1200);
    }).catch(function () { /* queda el logo quieto */ });
  }

  function init() {
    injectSprite();
    buildAppBar();
    buildTabBar();
    initVumetro();
    if (isHome) { initHome(); initChips(); }
    if (page === 'estudio') initEstudio();
    autoPrompt();
    // los links que vienen escritos en las páginas también se corrigen en la APK
    if (NATIVE) document.querySelectorAll('a[href]').forEach(function (a) {
      var h = a.getAttribute('href');
      if (h && h.charAt(0) !== '#' && !/^[a-z]+:/i.test(h)) a.setAttribute('href', fixPath(h));
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  window.CBApp = { native: NATIVE, version: VERSION, fixPath: fixPath, go: go, back: goBack, sheet: openSheet, closeSheet: closeSheet, haptic: haptic };
})();
