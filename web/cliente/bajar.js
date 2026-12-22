/* Bajar un archivo del portal: se piden los pedazos de a 4 a la vez, se juntan y se guardan con su nombre.
   El botón muestra el porcentaje. Si es muy pesado para juntarlo en el teléfono, o algo falla, se abre en Drive. */
(function () {
  'use strict';
  var PEDAZO = 3 * 1024 * 1024, TOPE = 300e6, TOPE_APP = 40e6;   // en la APK pasa por un puente de texto: menos
  function pedir(url, desde, hasta) {
    return fetch(url, { headers: { Range: 'bytes=' + desde + '-' + hasta }, cache: 'no-store' }).then(function (r) {
      if (r.status !== 206) throw new Error(r.status);
      var total = +((/\/(\d+)$/.exec(r.headers.get('Content-Range') || '') || [])[1] || 0);
      return r.arrayBuffer().then(function (b) { return { b: b, total: total, tipo: r.headers.get('Content-Type') || '' }; });
    });
  }
  function conReintento(url, a, z) { return pedir(url, a, z).catch(function () { return new Promise(function (ok) { setTimeout(ok, 900); }).then(function () { return pedir(url, a, z); }); }); }
  function guardar(blob, nombre, nativo) {
    if (nativo && window.CB && window.CB.saveFile) return window.CB.saveFile(blob, nombre);
    var a = document.createElement('a'), u = URL.createObjectURL(blob);
    a.href = u; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  window.PortalBajar = function (f, url, boton, nativo, dibujo) {
    if (boton.disabled) return Promise.resolve();
    if (f.tam > (nativo ? TOPE_APP : TOPE)) { window.open(f.link, '_blank', 'noopener'); return Promise.resolve(); }
    boton.disabled = true; boton.textContent = '0%';
    var fin = function (html) { boton.disabled = false; boton.innerHTML = html; };
    return conReintento(url, 0, PEDAZO - 1).then(function (p) {
      var n = Math.ceil(p.total / PEDAZO), partes = [p.b], sigue = 1, hechos = 1;
      if (!p.total) throw new Error('sin tamaño');
      var pinta = function () { boton.textContent = Math.round(hechos / n * 100) + '%'; };
      pinta();
      function obrero() {
        if (sigue >= n) return Promise.resolve();
        var i = sigue++;
        return conReintento(url, i * PEDAZO, Math.min(p.total, (i + 1) * PEDAZO) - 1).then(function (x) { partes[i] = x.b; hechos++; pinta(); return obrero(); });
      }
      return Promise.all([obrero(), obrero(), obrero(), obrero()]).then(function () {
        var blob = new Blob(partes, { type: p.tipo });
        if (blob.size !== p.total) throw new Error('incompleto');
        return guardar(blob, f.nombre, nativo);
      });
    }).then(function () { fin('✓'); setTimeout(function () { if (!boton.disabled) boton.innerHTML = dibujo; }, 2500); }, function () {
      fin(dibujo);
      var a = document.createElement('a'); a.href = f.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Drive'; a.className = 'ar__bajar'; a.title = 'No se pudo bajar acá: abrilo en Drive';
      boton.replaceWith(a);
    });
  };
})();
