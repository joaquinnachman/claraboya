/* Turnos del estudio y días cerrados. Lo usan «Lugares libres» (Estudio, en la app) y «Pedir una sesión» (portal).
   Se cambian desde la app interna del estudio (`/api/portal/turnos`); lo de acá abajo es solo por si no hay respuesta. */
(function () {
  'use strict';
  var URL_DISPO = 'https://raw.githubusercontent.com/joaquinnachman/claraboya/dispo/dispo.json';
  var URL_CONF = (location.protocol === 'https:' && location.hostname !== 'localhost' ? '' : 'https://claraboyaestudio.netlify.app') + '/api/portal/turnos', K = 'cbdev.turnos';
  var C = { cierres: [['2026-12-21', '2027-01-11']], turnos: [['09:00', '12:00'], ['12:00', '15:00'], ['15:00', '18:00'], ['17:00', '20:00']], dias: [1, 2, 3, 4, 5, 6] };
  var HORA = /^([01]\d|2[0-4]):[0-5]\d$/, FECHA = /^\d{4}-\d{2}-\d{2}$/, espera = null;
  function valida(d) {
    var par = function (re) { return function (x) { return Array.isArray(x) && re.test(x[0]) && re.test(x[1]) && x[0] <= x[1]; }; };
    if (!d || !Array.isArray(d.turnos) || !Array.isArray(d.cierres) || !Array.isArray(d.dias)) return null;
    return { turnos: d.turnos.filter(par(HORA)), cierres: d.cierres.filter(par(FECHA)), dias: d.dias.filter(function (n) { return n >= 0 && n <= 6; }) };
  }
  try { C = valida(JSON.parse(localStorage.getItem(K) || 'null')) || C; } catch (e) { /* sin copia */ }
  // Se cumple siempre: con lo último, con la copia guardada o con lo de arriba
  function conf() {
    return espera || (espera = new Promise(function (ok) {
      var fin = function () { ok(C); };
      setTimeout(fin, 5000);
      fetch(URL_CONF, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); }).then(function (d) {
        var v = valida(d); if (v) { C = v; try { localStorage.setItem(K, JSON.stringify(v)); } catch (e) { /* sin lugar */ } }
      }).catch(function () { /* queda lo que había */ }).then(fin);
    }));
  }
  function cerrado(fecha) { return C.dias.indexOf(new Date(fecha + 'T12:00:00Z').getUTCDay()) < 0 || !C.turnos.length || !!cierreDe(fecha); }
  function cierreDe(fecha) { return C.cierres.filter(function (c) { return fecha >= c[0] && fecha <= c[1]; })[0] || null; }
  // los turnos que entran enteros en lo libre de ese día
  function turnos(dia) {
    if (cerrado(dia.fecha)) return [];
    return C.turnos.filter(function (t) { return dia.libre.some(function (r) { return r[0] <= t[0] && r[1] >= t[1]; }); });
  }
  // lo libre de un día, sin pasarse del horario en que se trabaja
  function recortar(libre) {
    if (!C.turnos.length) return [];
    var a = C.turnos[0][0], b = C.turnos.reduce(function (m, t) { return t[1] > m ? t[1] : m; }, '');
    var min = function (h) { return Number(h.slice(0, 2)) * 60 + Number(h.slice(3)); };
    return libre.map(function (r) { return [r[0] < a ? a : r[0], r[1] > b ? b : r[1]]; }).filter(function (r) { return min(r[1]) - min(r[0]) > 120; });
  }
  function hoy() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function cargar() {
    return conf().then(function () { return fetch(URL_DISPO, { cache: 'no-cache' }); }).then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); }).then(function (d) {
      if (!d || d.v !== 1 || !Array.isArray(d.dias) || typeof d.generado !== 'string') throw new Error('formato');
      var viejo = (Date.now() - Date.parse(d.generado)) / 864e5 > 4;   // de hace días: mejor no ofrecer nada
      return viejo ? [] : d.dias.slice(0, 14).filter(function (x) { return x && FECHA.test(x.fecha) && x.fecha > hoy() && Array.isArray(x.libre); })
        .map(function (x) { return { fecha: x.fecha, libre: x.libre.filter(function (r) { return Array.isArray(r) && HORA.test(r[0]) && HORA.test(r[1]); }) }; });
    });
  }
  window.CBTurnos = { conf: conf, cerrado: cerrado, cierreDe: cierreDe, turnos: turnos, recortar: recortar, hoy: hoy, cargar: cargar };
})();
