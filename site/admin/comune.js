/* Dati condivisi da tutta l'area riservata (editor dei preventivi, gestionale cantieri)
   e, per le etichette, dal PDF (api/_lib/pdf.js legge lo stesso elenco da api/_lib/unita.js:
   tenerli uguali — c'è un controllo in fondo a quel file).
   Unità di misura: [codice salvato, etichetta mostrata]. */
window.RD_UNITA = [['mq', 'm²'], ['ml', 'ml'], ['mc', 'm³'], ['pz', 'pz'], ['cad', 'cad'], ['h', 'ore'], ['kg', 'kg'], ['t', 't'], ['lt', 'lt'], ['a corpo', 'a corpo'], ['', '—']];
/* etichetta di un'unità; un codice sconosciuto si mostra così com'è */
window.RD_UM = function (u) { var x = window.RD_UNITA.filter(function (a) { return a[0] === u; })[0]; return x ? x[1] : (u || ''); };
/* opzioni di una <select>: se il valore salvato non è in elenco viene aggiunto, così non si perde mai */
window.RD_OPZIONI_UM = function (sel, senzaVuota) {
  var l = window.RD_UNITA.filter(function (u) { return !(senzaVuota && u[0] === ''); });
  if (sel && !l.some(function (u) { return u[0] === sel; })) l = l.concat([[sel, sel]]);
  var e = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  return l.map(function (u) { return '<option value="' + e(u[0]) + '"' + (u[0] === sel ? ' selected' : '') + '>' + e(u[1]) + '</option>'; }).join('');
};
