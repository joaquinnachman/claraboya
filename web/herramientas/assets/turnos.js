/* Turnos del estudio y días cerrados. Lo usan «Lugares libres» (Estudio, en la app) y «Pedir una sesión» (portal).
   Para cerrar por vacaciones: sumar [primer día, último día] a CIERRES. */
(function () {
  'use strict';
  var URL_DISPO = 'https://raw.githubusercontent.com/joaquinnachman/claraboya/dispo/dispo.json';
  var CIERRES = [['2026-12-21', '2027-01-11']];
  var TURNOS = [['09:00', '12:00'], ['12:00', '15:00'], ['15:00', '18:00'], ['18:00', '21:00']];
  function cerrado(fecha) { return CIERRES.some(function (c) { return fecha >= c[0] && fecha <= c[1]; }); }
  function cierreDe(fecha) { return CIERRES.filter(function (c) { return fecha >= c[0] && fecha <= c[1]; })[0] || null; }
  // los turnos que entran enteros en lo libre de ese día
  function turnos(dia) {
    if (cerrado(dia.fecha)) return [];
    return TURNOS.filter(function (t) { return dia.libre.some(function (r) { return r[0] <= t[0] && r[1] >= t[1]; }); });
  }
  function hoy() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function cargar() {
    return fetch(URL_DISPO, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); }).then(function (d) {
      var h = /^([01]\d|2[0-4]):[0-5]\d$/;
      if (!d || d.v !== 1 || !Array.isArray(d.dias) || typeof d.generado !== 'string') throw new Error('formato');
      var viejo = (Date.now() - Date.parse(d.generado)) / 864e5 > 4;   // de hace días: mejor no ofrecer nada
      return viejo ? [] : d.dias.slice(0, 14).filter(function (x) { return x && /^\d{4}-\d{2}-\d{2}$/.test(x.fecha) && x.fecha > hoy() && Array.isArray(x.libre); })
        .map(function (x) { return { fecha: x.fecha, libre: x.libre.filter(function (r) { return Array.isArray(r) && h.test(r[0]) && h.test(r[1]); }) }; });
    });
  }
  window.CBTurnos = { cerrado: cerrado, cierreDe: cierreDe, turnos: turnos, hoy: hoy, cargar: cargar };
})();
