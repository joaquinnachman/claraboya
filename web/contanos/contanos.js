/* «Contanos tu proyecto»: manda las respuestas al estudio (/api/consulta). ?de=pauta o ?de=ig dice de dónde vino. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, f = $('f'), t0 = Date.now();
  var NATIVA = document.documentElement.hasAttribute('data-native'), API = (NATIVA ? 'https://claraboyaestudio.netlify.app' : '') + '/api/consulta';
  var de = (/[?&]de=(pauta|ig)\b/.exec(location.search) || [])[1] || (document.documentElement.hasAttribute('data-app') ? 'app' : 'web');
  function mal(t, campo) { $('mal').textContent = t; $('mal').hidden = !t; if (campo) (campo.length ? campo[0] : campo).focus(); }
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var d = { tardo: Date.now() - t0, origen: de };
    ['que', 'instrumentos', 'temas', 'cuando', 'referencias', 'detalle', 'nombre', 'contacto', 'web'].forEach(function (k) { d[k] = (f.elements[k].value || '').trim(); });
    if (!d.que) return mal('Elegí qué querés hacer.', f.elements.que);
    if (!d.nombre) return mal('Decinos tu nombre.', f.elements.nombre);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.contacto) && !(/^[+\d][\d\s().-]*$/.test(d.contacto) && d.contacto.replace(/\D/g, '').length >= 8)) return mal('Dejanos un WhatsApp o un mail para responderte.', f.elements.contacto);
    mal(''); $('b').disabled = true; $('b').textContent = 'Mandando…';
    fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || ''); }); }).then(function () {
      var que = f.querySelector('[name=que]:checked + span').textContent;
      $('finT').textContent = 'Gracias, ' + d.nombre + '. Lo leemos y te escribimos a ' + d.contacto + '. Si querés adelantar la charla, seguila por WhatsApp.';
      $('wa').href = 'https://wa.me/5491168499750?text=' + encodeURIComponent('Hola! Soy ' + d.nombre + '. Les acabo de mandar mi proyecto desde la web: ' + que + (d.instrumentos ? ' (' + d.instrumentos + ')' : '') + '.');
      $('ida').hidden = true; $('fin').hidden = false; $('fin').focus(); scrollTo(0, 0);
    }).catch(function (x) { $('b').disabled = false; $('b').textContent = 'Mandar'; mal(x.message && !/fetch|json|load/i.test(x.message) ? x.message : 'No se pudo mandar. Revisá tu conexión o escribinos por WhatsApp.'); });
  });
})();
