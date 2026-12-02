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

(function () {
  /* Totali di un preventivo/conto con l'IVA divisa per aliquota.
     - ogni voce ha la sua aliquota (v.iva) oppure quella del documento (iva_percentuale);
     - "bene significativo" (v.bs, solo voci al 10%): nelle manutenzioni agevolate il suo valore va al 10%
       fino alla differenza tra il totale dei lavori e il valore dei beni significativi; l'eccedenza va al 22%;
     - lo sconto si divide in proporzione tra le aliquote; gli oneri per la sicurezza seguono l'aliquota del documento;
     - un totale lavori scritto a mano si divide in proporzione alle voci.
     STESSO CALCOLO in lib/documento.js (server, PDF) e public/admin/comune.js (editor): tenerli uguali. */
  function calcolaTotali(d) {
    var isNum = function (v) { return typeof v === "number" && isFinite(v); };
    var round2 = function (x) { return Math.round(x * 100) / 100; };
    var importoVoce = function (v) { return isNum(v.quantita) && isNum(v.prezzo_unitario) ? round2(v.quantita * v.prezzo_unitario) : isNum(v.importo) ? round2(v.importo) : 0; };
    var voci = d.voci || [];
    var docAl = isNum(d.iva_percentuale) ? d.iva_percentuale : null;
    var somma = round2(voci.reduce(function (s, v) { return s + importoVoce(v); }, 0));
    var lavori = isNum(d.totale_manuale) ? round2(d.totale_manuale) : somma;
    var oneri = isNum(d.oneri_sicurezza) ? round2(d.oneri_sicurezza) : 0;
    var sv = isNum(d.sconto_valore) && d.sconto_valore > 0 ? d.sconto_valore : 0;
    var scontoPerc = sv && d.sconto_tipo !== "importo" ? Math.min(sv, 100) : null;
    var sconto = scontoPerc !== null ? round2(lavori * scontoPerc / 100) : round2(Math.min(sv, Math.max(lavori, 0)));
    var imponibile = round2(lavori - sconto + oneri);

    /* lavori divisi per aliquota (chiave "n" = senza IVA indicata) */
    var b = {}, add = function (al, x) { var k = al === null ? "n" : String(al); b[k] = (b[k] || 0) + x; };
    var fattore = somma !== 0 ? lavori / somma : null, bs = 0;
    if (fattore === null) add(docAl, lavori);
    else voci.forEach(function (v) {
      var al = isNum(v.iva) ? v.iva : docAl, x = importoVoce(v) * fattore;
      if (v.bs && al === 10) bs += x;
      add(al, x);
    });
    if (bs > 0) {
      var ecc = Math.max(0, 2 * bs - lavori); /* parte dei beni significativi oltre la quota agevolata */
      if (ecc > 0) { add(10, -ecc); add(22, ecc); }
    }
    var quota = lavori !== 0 ? (lavori - sconto) / lavori : 0;
    Object.keys(b).forEach(function (k) { b[k] = b[k] * quota; });
    if (oneri) add(docAl, oneri);
    var righe = Object.keys(b).map(function (k) { return { aliquota: k === "n" ? null : Number(k), imponibile: round2(b[k]) }; })
      .filter(function (r) { return Math.abs(r.imponibile) >= 0.005; })
      .sort(function (x, y) { return (x.aliquota === null ? -1 : x.aliquota) - (y.aliquota === null ? -1 : y.aliquota); });
    /* i centesimi di arrotondamento vanno sulla riga più grande, così la somma torna con l'imponibile */
    var diff = round2(imponibile - righe.reduce(function (s, r) { return s + r.imponibile; }, 0));
    if (diff && righe.length) { var big = righe.reduce(function (m, r) { return Math.abs(r.imponibile) > Math.abs(m.imponibile) ? r : m; }); big.imponibile = round2(big.imponibile + diff); }
    if (!righe.length) righe.push({ aliquota: docAl, imponibile: imponibile });
    righe.forEach(function (r) { r.iva = r.aliquota === null ? 0 : round2(r.imponibile * r.aliquota / 100); });
    var iva = round2(righe.reduce(function (s, r) { return s + r.iva; }, 0));
    var conIva = righe.some(function (r) { return r.aliquota !== null; });
    var totale = round2(imponibile + iva);
    var acconti = (d.acconti || []).filter(function (a) { return isNum(a.importo) && a.importo > 0; });
    var versato = round2(acconti.reduce(function (s, a) { return s + a.importo; }, 0));
    return { lavori: lavori, sconto: sconto, scontoPerc: scontoPerc, oneri: oneri, imponibile: imponibile, aliquota: righe.length === 1 ? righe[0].aliquota : docAl,
      righeIva: righe, conIva: conIva, iva: iva, totale: totale, acconti: acconti, versato: versato, saldo: round2(totale - versato) };
  }

  window.RD_TOTALI = calcolaTotali;
})();
