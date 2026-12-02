/* Gestionale cantieri — dashboard, cantieri (commesse), rapportini giornalieri,
   lavori da cumulare nei consuntivi, operai. Pensato prima di tutto per il telefono.
   Dati: /api/gestionale (un solo GET con tutto, un POST {salva, elimina}). */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var main = $('#g-main');
  var G = { operai: [], cantieri: [], rapportini: [], consuntivi: [], costi: [], bilanci: [] };
  var clienti = [], preventivi = [], documenti = [];

  /* ---------- formati ---------- */
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var r2 = function (n) { return Math.round(n * 100) / 100; };
  var eur = function (n) { return n == null || !isFinite(n) ? '—' : n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 }); };
  var qty = function (n) { return n == null ? '—' : n.toLocaleString('it-IT', { maximumFractionDigits: 2 }); };
  var pct = function (n) { return n == null || !isFinite(n) ? '—' : Math.round(n * 100) + '%'; };
  /* numeri scritti all'italiana: "2.500,50", "2500,5", "5.000" (punti come migliaia), "2.5" (punto decimale) */
  var parseNum = function (v) {
    var t = String(v == null ? '' : v).replace(/[\s€]/g, '');
    if (t.indexOf(',') > -1) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    var n = parseFloat(t); return isFinite(n) ? n : null;
  };
  /* IVA: gli importi di acconti e costi si scrivono IVA inclusa (come su fattura o pagamento);
     nei conti del gestionale (margine, costi) conta l'imponibile. */
  var ALIQUOTE = [['', 'IVA non indicata'], ['0', 'Senza IVA'], ['4', 'IVA 4%'], ['10', 'IVA 10%'], ['22', 'IVA 22%']];
  var netto = function (x) { return x && x.iva ? Math.round(x.importo / (1 + x.iva / 100) * 100) / 100 : (x ? x.importo || 0 : 0); };
  var ivaLabel = function (x) { return x && x.iva != null ? (x.iva ? 'IVA ' + x.iva + '%' : 'senza IVA') : ''; };
  var ivaVal = function (v) { return v === '' || v == null ? null : +v; };
  var selIva = function (name, val, extra) { return '<select name="' + name + '"' + (extra || '') + '>' + opzioni(ALIQUOTE, val == null ? '' : String(val)) + '</select>'; };
  var eur2 = function (n) { return n == null || !isFinite(n) ? '—' : n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' }); };
  var oggi = function () { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  var gg = function (iso, lungo) { if (!iso) return ''; var d = new Date(iso + 'T12:00:00'); return d.toLocaleDateString('it-IT', lungo ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: '2-digit', month: 'short', year: '2-digit' }); };
  var norm = function (t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); };
  /* unità di misura condivise con l'editor dei preventivi e il PDF (admin/comune.js) */
  var umLabel = window.RD_UM;
  var SPESE = [['materiale', 'Materiale'], ['trasporto', 'Trasporto'], ['noli', 'Noli / attrezzature'], ['subappalto', 'Subappalto'], ['smaltimento', 'Smaltimento'], ['vitto', 'Vitto / trasferta'], ['altro', 'Altro']];
  /* categorie dei costi (sezione Costi): comprendono anche quelle generali dell'impresa */
  var CATEGORIE = [['materiale', 'Materiale'], ['trasporto', 'Trasporto'], ['noli', 'Noli / attrezzature'], ['subappalto', 'Subappalto'], ['smaltimento', 'Smaltimento'],
    ['vitto', 'Vitto / trasferta'], ['cassa_edile', 'Cassa edile'], ['contributi', 'Contributi / INPS / INAIL'], ['assicurazioni', 'Assicurazioni'], ['carburante', 'Carburante'],
    ['attrezzature', 'Attrezzature / acquisti'], ['utenze', 'Utenze / affitti'], ['consulenze', 'Commercialista / consulenze'], ['tasse', 'Tasse / F24'], ['altro', 'Altro']];
  var speseLabel = function (k) { var x = CATEGORIE.filter(function (a) { return a[0] === k; })[0]; return x ? x[1] : k; };
  var STATI = { attivo: 'Attivo', sospeso: 'Sospeso', chiuso: 'Chiuso' };

  /* ---------- dati ---------- */
  var byId = function (lista, id) { for (var i = 0; i < lista.length; i++) if (lista[i].id === id) return lista[i]; return null; };
  var cantiere = function (id) { return byId(G.cantieri, id); };
  var operaio = function (id) { return byId(G.operai, id); };
  var nomeCantiere = function (id) { var c = cantiere(id); return c ? c.nome : 'Cantiere eliminato'; };
  var uid = function () { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10)); };

  function salva(records, elimina) {
    return window.Api('POST', '/api/gestionale', { salva: records || [], elimina: elimina || [] }).then(function (j) {
      j.salvati.forEach(function (r) {
        var k = { operaio: 'operai', cantiere: 'cantieri', rapportino: 'rapportini', consuntivo: 'consuntivi', costo: 'costi', bilancio: 'bilanci' }[r.tipo];
        var l = G[k], i = l.findIndex(function (x) { return x.id === r.id; });
        if (i > -1) l[i] = r; else l.push(r);
      });
      (j.eliminati || []).forEach(function (id) { ['operai', 'cantieri', 'rapportini', 'consuntivi', 'costi', 'bilanci'].forEach(function (k) { G[k] = G[k].filter(function (x) { return x.id !== id; }); }); });
      return j;
    });
  }
  function carica() {
    return Promise.all([
      window.Api('GET', '/api/gestionale'),
      window.Rubrica.lista().catch(function () { return []; }),
      window.Api('GET', '/api/documenti').catch(function () { return { documenti: [] }; }),
    ]).then(function (r) {
      G = r[0]; G.costi = G.costi || []; G.bilanci = G.bilanci || []; clienti = r[1];
      documenti = r[2].documenti || [];
      preventivi = documenti.filter(function (d) { return d.tipo === 'preventivo'; });
    });
  }

  /* ---------- calcoli ---------- */
  function costoOre(o) { var op = operaio(o.operaio_id); return op && op.costo_orario != null ? o.ore * op.costo_orario : null; }
  function importoRiga(g) { return g.quantita != null && g.prezzo_unitario != null ? r2(g.quantita * g.prezzo_unitario) : 0; }
  /* valore del consuntivo: l'imponibile del conto nell'editor (con sconti, oneri…);
     se il conto non c'è ancora, la somma delle righe */
  function totConsuntivo(c) {
    var d = c.conto_id && byId(documenti, c.conto_id);
    if (d && d.imponibile != null) return d.imponibile;
    return r2(c.righe.reduce(function (s, g) { return s + importoRiga(g); }, 0));
  }
  function nelPeriodo(d, p) { return (!p.da || d >= p.da) && (!p.a || d <= p.a); }

  /* riepilogo di un insieme di rapportini/consuntivi */
  function riepilogo(filtro) {
    var R = { ore: 0, oreSenzaCosto: 0, manodopera: 0, spese: 0, perCat: {}, perOperaio: {}, giorni: {}, rapportini: 0, consuntivato: 0, daConsuntivare: 0, consuntivati: 0, doppi: 0 };
    G.rapportini.forEach(function (r) {
      if (!filtro(r)) return;
      R.rapportini++; R.giorni[r.data] = 1;
      r.ore.forEach(function (o) {
        R.ore += o.ore;
        var c = costoOre(o);
        if (c == null) R.oreSenzaCosto += o.ore; else R.manodopera += c;
        R.perOperaio[o.operaio_id] = (R.perOperaio[o.operaio_id] || 0) + o.ore;
      });
      r.spese.forEach(function (s) { var n = netto(s); R.spese += n; R.perCat[s.categoria] = (R.perCat[s.categoria] || 0) + n; });
      r.lavori.forEach(function (l) { var n = consDi(l).length; if (n) R.consuntivati++; else R.daConsuntivare++; if (n > 1) R.doppi++; });
    });
    G.consuntivi.forEach(function (c) { if (filtro(c)) R.consuntivato += totConsuntivo(c); });
    /* acconti: finché non sono in un consuntivo contano come entrata (e nel margine);
       inseriti in un consuntivo diventano parte del consuntivato e da qui spariscono */
    R.acconti = 0; R.accontiN = 0;
    G.cantieri.forEach(function (c) { (c.acconti || []).forEach(function (a) {
      if (consAcconto(a.id).length || !filtro({ data: a.data, cantiere_id: c.id })) return;
      R.acconti += netto(a); R.accontiN++;
    }); });
    R.entrate = R.consuntivato + R.acconti;
    /* costi registrati nella sezione Costi: con cantiere entrano nel cantiere, senza sono costi generali */
    R.generali = 0;
    G.costi.forEach(function (c) {
      if (!filtro(c)) return;
      var n = netto(c);
      R.spese += n; R.perCat[c.categoria] = (R.perCat[c.categoria] || 0) + n;
      if (!c.cantiere_id) R.generali += n;
    });
    R.costo = R.manodopera + R.spese;
    return R;
  }
  var perCantiere = function (id) { return riepilogo(function (r) { return r.cantiere_id === id; }); };

  /* ---------- interfaccia comune ---------- */
  function errore(msg) { var e = $('#g-err'); e.textContent = msg || ''; e.hidden = !msg; if (msg) window.scrollTo(0, 0); }
  var toastT;
  function toast(msg) { var t = $('#g-toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 2600); }
  function opzioni(lista, sel, vuota) {
    return (vuota != null ? '<option value="">' + esc(vuota) + '</option>' : '') + lista.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === sel ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
  }
  var opzCantieri = function (sel, soloAperti) {
    return opzioni(G.cantieri.filter(function (c) { return !soloAperti || c.stato !== 'chiuso' || c.id === sel; })
      .sort(function (a, b) { return a.nome.localeCompare(b.nome, 'it'); }).map(function (c) { return [c.id, c.nome + (c.stato === 'chiuso' ? ' (chiuso)' : '')]; }), sel, '— Scegli il cantiere —');
  };
  function vuoto(titolo, testo, azione) {
    return '<div class="g-empty"><b>' + esc(titolo) + '</b><p>' + esc(testo) + '</p>' + (azione || '') + '</div>';
  }
  function testa(label, titolo, destra) {
    return '<div class="g-head"><div><p class="label">' + esc(label) + '</p><h1>' + esc(titolo) + '</h1></div>' + (destra || '') + '</div>';
  }
  /* barre orizzontali semplici: etichetta, barra proporzionale, valore */
  function barre(righe, fmt) {
    if (!righe.length) return '<p class="muted">Nessun dato nel periodo.</p>';
    var max = Math.max.apply(null, righe.map(function (r) { return r.v; })) || 1;
    return '<ul class="g-bars">' + righe.map(function (r) {
      return '<li><span class="g-bar-l">' + esc(r.l) + '</span><span class="g-bar-t"><i style="width:' + Math.max(2, r.v / max * 100) + '%"></i></span><b>' + esc(fmt(r.v)) + '</b></li>';
    }).join('') + '</ul>';
  }
  function kpi(valore, titolo, significato, extra, tono) {
    return '<article class="g-kpi' + (tono ? ' g-kpi--' + tono : '') + '"><p class="g-kpi-t">' + esc(titolo) + '</p><p class="g-kpi-v">' + esc(valore) + '</p>' +
      (extra ? '<p class="g-kpi-x">' + extra + '</p>' : '') + '<p class="g-kpi-m">' + esc(significato) + '</p></article>';
  }


  /* ---------- grafici (SVG senza librerie) ---------- */
  var PAL = ['#143039', '#FF680B', '#3E8A99', '#F4B183', '#7A9EA6', '#B94400', '#C9D3D5', '#1F6B3A'];
  /* ciambella: segmenti in proporzione, totale al centro, legenda con percentuali */
  function torta(righe, fmt, centro) {
    righe = righe.filter(function (r) { return r.v > 0; });
    if (!righe.length) return '<p class="muted g-nodata">Nessun dato nel periodo.</p>';
    if (righe.length > 6) { var resto = righe.slice(5).reduce(function (s, r) { return s + r.v; }, 0); righe = righe.slice(0, 5).concat([{ l: 'Altro', v: resto }]); }
    var tot = righe.reduce(function (s, r) { return s + r.v; }, 0), C = 2 * Math.PI * 42, off = 0;
    var seg = righe.map(function (r, i) {
      var len = r.v / tot * C, gap = righe.length > 1 ? Math.min(2, len / 3) : 0;
      var out = '<circle r="42" cx="60" cy="60" fill="none" stroke="' + PAL[i % PAL.length] + '" stroke-width="16" stroke-dasharray="' + (len - gap).toFixed(2) + ' ' + C.toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '"><title>' + esc(r.l + ': ' + fmt(r.v)) + '</title></circle>';
      off += len; return out;
    }).join('');
    return '<div class="g-pie"><svg viewBox="0 0 120 120" role="img" aria-label="' + esc(righe.map(function (r) { return r.l + ' ' + Math.round(r.v / tot * 100) + '%'; }).join(', ')) + '">' +
      '<circle r="42" cx="60" cy="60" fill="none" stroke="var(--g-track)" stroke-width="16"/><g transform="rotate(-90 60 60)">' + seg + '</g>' +
      '<text x="60" y="58" text-anchor="middle" class="g-pie-v">' + esc(fmt(tot)) + '</text><text x="60" y="72" text-anchor="middle" class="g-pie-l">' + esc(centro || 'totale') + '</text></svg>' +
      '<ul class="g-legend">' + righe.map(function (r, i) {
        return '<li><i style="background:' + PAL[i % PAL.length] + '"></i><span>' + esc(r.l) + '</span><b>' + Math.round(r.v / tot * 100) + '%</b><small>' + esc(fmt(r.v)) + '</small></li>'; }).join('') + '</ul></div>';
  }
  /* andamento: colonne impilate manodopera + costi per giorno (o per mese sull'anno) */
  function andamento(p) {
    var perMese = !p.da || (new Date(p.a) - new Date(p.da)) / 864e5 > 62, b = {};
    G.rapportini.forEach(function (r) {
      if (!nelPeriodo(r.data, p)) return;
      var k = perMese ? r.data.slice(0, 7) : r.data, x = b[k] || (b[k] = { m: 0, s: 0 });
      r.ore.forEach(function (o) { var c = costoOre(o); if (c != null) x.m += c; });
      r.spese.forEach(function (s) { x.s += netto(s); });
    });
    var keys = Object.keys(b).sort().slice(-31);
    if (!keys.length) return '<p class="muted g-nodata">Nessun rapportino nel periodo.</p>';
    var max = Math.max.apply(null, keys.map(function (k) { return b[k].m + b[k].s; })) || 1;
    return '<div class="g-trend" style="--n:' + keys.length + '">' + keys.map(function (k) {
      var x = b[k], lab = perMese ? new Date(k + '-15').toLocaleDateString('it-IT', { month: 'short' }) : String(+k.slice(8));
      return '<div class="g-col" title="' + esc((perMese ? lab : gg(k)) + ' · manodopera ' + eur(x.m) + ' · costi ' + eur(x.s)) + '"><span class="g-col-b"><i class="s" style="height:' + (x.s / max * 100) + '%"></i><i class="m" style="height:' + (x.m / max * 100) + '%"></i></span><small>' + esc(lab) + '</small></div>';
    }).join('') + '</div><ul class="g-legend g-legend--row"><li><i style="background:#143039"></i><span>Manodopera</span></li><li><i style="background:#FF680B"></i><span>Costi</span></li></ul>';
  }


  /* ---------- dati per la dashboard React (window.RDDashboard) ---------- */
  /* ---------- prezzi noti dei lavori ----------
     Il prezzo di un lavoro (descrizione + unità) si prende, in ordine: dai consuntivi dello stesso cantiere,
     dal preventivo del cantiere (se è già stato letto), dai consuntivi degli altri cantieri. */
  function listino() {
    var tutti = {}, perCant = {};
    G.consuntivi.slice().sort(function (a, b) { return (a.data || '').localeCompare(b.data || ''); }).forEach(function (k) {
      k.righe.forEach(function (g) { if (g.prezzo_unitario == null) return; var key = chiaveLav(g); tutti[key] = g.prezzo_unitario; (perCant[k.cantiere_id] || (perCant[k.cantiere_id] = {}))[key] = g.prezzo_unitario; });
    });
    return function (cid, l) {
      var key = chiaveLav(l), p = (perCant[cid] || {})[key];
      var c = p == null && cantiere(cid), prev = c && vociPrev[c.preventivo_id];
      if (prev) prev.forEach(function (v) { if (p == null && v.prezzo_unitario != null && norm(v.descrizione) + '|' + (v.unita || '') === key) p = v.prezzo_unitario; });
      return p == null ? (tutti[key] == null ? null : tutti[key]) : p;
    };
  }
  /* Quanto vale il lavoro già fatto ma non ancora in un consuntivo, e da quanti giorni aspetta (media pesata sul valore). */
  function valoreDaConsuntivare(prezzo) {
    prezzo = prezzo || listino();
    var out = { valore: 0, giornate: 0, senzaPrezzo: 0, eta: null }, pesi = 0, adesso = new Date(oggi() + 'T12:00:00');
    G.rapportini.forEach(function (r) {
      r.lavori.forEach(function (l) {
        if (consDi(l).length || !l.quantita) return;
        var p = prezzo(r.cantiere_id, l);
        out.giornate++;
        if (p == null) { out.senzaPrezzo++; return; }
        var v = p * l.quantita; out.valore += v;
        pesi += v * Math.max(0, (adesso - new Date(r.data + 'T12:00:00')) / 864e5);
      });
    });
    out.eta = out.valore > 0 ? Math.round(pesi / out.valore) : null;
    out.valore = r2(out.valore);
    /* acconti non ancora in un consuntivo (imponibile): pagano lavoro che non è ancora nei conti */
    out.acconti = 0;
    G.cantieri.forEach(function (c) { (c.acconti || []).forEach(function (a) { if (!consAcconto(a.id).length) out.acconti += netto(a); }); });
    out.acconti = r2(out.acconti); out.residuo = r2(Math.max(0, out.valore - out.acconti));
    return out;
  }
  /* giorni feriali (lun–ven) in un intervallo */
  function feriali(da, a) {
    if (!da || !a || da > a) return 0;
    var n = 0, d = new Date(da + 'T12:00:00'), fine = new Date(a + 'T12:00:00');
    for (; d <= fine; d.setDate(d.getDate() + 1)) if (d.getDay() % 6) n++;
    return n;
  }
  /* periodo precedente della stessa lunghezza (per il confronto) */
  function periodoPrima(p) {
    if (!p.da) return null;
    var da = new Date(p.da + 'T12:00:00'), a = new Date(p.a + 'T12:00:00'), giorni = Math.round((a - da) / 864e5) + 1;
    var iso = function (x) { return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
    var a2 = new Date(da); a2.setDate(a2.getDate() - 1); var da2 = new Date(a2); da2.setDate(da2.getDate() - giorni + 1);
    return { da: iso(da2), a: iso(a2) };
  }
  /* Indicatori di rendimento di un periodo: valore prodotto (quantità × prezzo, anche se non ancora consuntivato)
     confrontato con i costi diretti (manodopera + costi dei cantieri), più produttività, saturazione e qualità dei dati. */
  function rendimento(p, prezzo) {
    var R = riepilogo(function (r) { return nelPeriodo(r.data, p); });
    var x = { valore: 0, lavori: 0, prezzati: 0, mq: 0 };
    var perCant = {};
    G.rapportini.forEach(function (r) {
      if (!nelPeriodo(r.data, p)) return;
      var pc = perCant[r.cantiere_id] || (perCant[r.cantiere_id] = { valore: 0, manodopera: 0, spese: 0, ore: 0 });
      r.ore.forEach(function (o) { pc.ore += o.ore; var c = costoOre(o); if (c != null) pc.manodopera += c; });
      r.spese.forEach(function (s) { pc.spese += netto(s); });
      r.lavori.forEach(function (l) {
        if (!l.quantita) return;
        x.lavori++; if (l.unita === 'mq') x.mq += l.quantita;
        var pr = prezzo(r.cantiere_id, l); if (pr == null) return;
        x.prezzati++; x.valore += pr * l.quantita; pc.valore += pr * l.quantita;
      });
    });
    G.costi.forEach(function (c) { if (c.cantiere_id && nelPeriodo(c.data, p)) (perCant[c.cantiere_id] || (perCant[c.cantiere_id] = { valore: 0, manodopera: 0, spese: 0, ore: 0 })).spese += netto(c); });
    /* acconti incassati nel periodo (imponibile), consuntivati o no: soldi dei clienti */
    var acc = 0;
    G.cantieri.forEach(function (c) { (c.acconti || []).forEach(function (a) {
      if (!nelPeriodo(a.data, p)) return;
      acc += netto(a); var pc0 = perCant[c.id] || (perCant[c.id] = { valore: 0, manodopera: 0, spese: 0, ore: 0 }); pc0.acconti = (pc0.acconti || 0) + netto(a);
    }); });
    var diretti = R.costo - R.generali, oreCosto = R.ore - R.oreSenzaCosto;
    var primo = G.rapportini.reduce(function (m, r) { return !m || r.data < m ? r.data : m; }, '');
    var da = p.da || primo, a = p.a || oggi();
    var fer = feriali(da, a > oggi() ? oggi() : a);
    var giorniFeriali = Object.keys(R.giorni).filter(function (d) { return new Date(d + 'T12:00:00').getDay() % 6; }).length;
    /* sabato (e domenica) facoltativi: non contano come mancanti, ma se si è lavorato entrano nelle ore disponibili */
    var extra = Object.keys(R.giorni).filter(function (d) { return !(new Date(d + 'T12:00:00').getDay() % 6) && d >= da && d <= a; }).length;
    var squadra = G.operai.filter(function (o) { return o.attivo; }).length;
    var div = function (n, d) { return d > 0 ? n / d : null; };
    return {
      acconti: r2(acc), accontiLiberi: r2(R.acconti), consuntivato: r2(R.consuntivato), entrate: r2(R.entrate), costoTotale: r2(R.costo),
      copAcconti: div(acc, diretti),                                  /* soldi dei clienti ÷ costi diretti */
      margineEntrate: div(R.entrate - R.costo, R.entrate),            /* come il margine della Panoramica */
      valore: r2(x.valore), costiDiretti: r2(diretti), generali: r2(R.generali), manodopera: r2(R.manodopera), spese: r2(R.spese - R.generali), ore: R.ore,
      oreSenzaCosto: R.oreSenzaCosto, copPrezzi: div(x.prezzati, x.lavori),
      cpi: div(x.valore, diretti),                                    /* valore prodotto per ogni euro di costo diretto */
      contribuzione: div(x.valore - diretti, x.valore),               /* margine di contribuzione sul valore prodotto */
      netto: div(x.valore - diretti - R.generali, x.valore),          /* dopo anche i costi generali dell'impresa */
      incManodopera: div(R.manodopera, x.valore),
      incSpese: div(R.spese - R.generali, x.valore),
      resaOraria: div(x.valore, R.ore),                               /* valore prodotto per ora lavorata */
      costoOrario: div(R.manodopera, oreCosto),                       /* costo medio di un'ora di manodopera */
      mqGu: div(x.mq, R.ore / 8),                                     /* m² per giornata-uomo (8 h) */
      saturazione: div(R.ore, squadra * (fer + extra) * 8),           /* ore lavorate / ore disponibili della squadra */
      copertura: div(giorniFeriali, fer),                             /* giorni feriali con almeno un rapportino */
      giorniFeriali: fer, giorniExtra: extra, squadra: squadra,
      perCantiere: Object.keys(perCant).map(function (id) {
        var v = perCant[id], c = cantiere(id), costo = v.manodopera + v.spese;
        return { id: id, nome: c ? c.nome : 'Cantiere eliminato', valore: r2(v.valore), costo: r2(costo), ore: v.ore, acconti: r2(v.acconti || 0), cpi: div(v.valore, costo), margine: costo > 0 ? div(v.valore - costo, v.valore) : null,
          resaOraria: div(v.valore, v.ore), contratto: c && c.importo_contratto || null };
      }).sort(function (a2, b) { return b.valore - a2.valore; }),
    };
  }
  /* avanzamento economico di ogni cantiere aperto: valore prodotto da sempre / importo del contratto */
  function avanzamenti(prezzo) {
    return G.cantieri.filter(function (c) { return c.stato !== 'chiuso' && c.importo_contratto > 0; }).map(function (c) {
      var v = 0; G.rapportini.forEach(function (r) { if (r.cantiere_id === c.id) r.lavori.forEach(function (l) { var p = prezzo(c.id, l); if (p != null && l.quantita) v += p * l.quantita; }); });
      var x = perCantiere(c.id), inc = (c.acconti || []).reduce(function (n, a) { return n + netto(a); }, 0);
      return { id: c.id, nome: c.nome, contratto: c.importo_contratto, valore: r2(v), costo: r2(x.costo), incassato: r2(inc), incassatoSuContratto: inc / c.importo_contratto, avanz: v / c.importo_contratto, costoSuContratto: x.costo / c.importo_contratto };
    }).sort(function (a, b) { return b.avanz - a.avanz; });
  }
  function datiDashboard(k) {
    var p = intervallo(k), R = riepilogo(function (r) { return nelPeriodo(r.data, p); });
    var prezzo = listino(), pp = periodoPrima(p);
    var perMese = !p.da || (new Date(p.a) - new Date(p.da)) / 864e5 > 62, b = {};
    var bucket = function (d) { var key = perMese ? d.slice(0, 7) : d; return b[key] || (b[key] = { m: 0, s: 0, c: 0, a: 0 }); };
    G.rapportini.forEach(function (r) {
      if (!nelPeriodo(r.data, p)) return;
      var x = bucket(r.data);
      r.ore.forEach(function (o) { var c = costoOre(o); if (c != null) x.m += c; });
      r.spese.forEach(function (s2) { x.s += netto(s2); });
    });
    G.consuntivi.forEach(function (c) { if (nelPeriodo(c.data, p)) bucket(c.data).c += totConsuntivo(c); });
    G.costi.forEach(function (c) { if (nelPeriodo(c.data, p)) bucket(c.data).s += netto(c); });
    G.cantieri.forEach(function (c) { (c.acconti || []).forEach(function (a) { if (nelPeriodo(a.data, p) && !consAcconto(a.id).length) bucket(a.data).a += netto(a); }); });
    var keys = Object.keys(b).sort();
    var lab = function (key) { return perMese ? new Date(key + '-15').toLocaleDateString('it-IT', { month: 'short', year: '2-digit' }) : new Date(key + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }); };
    var chiusi = G.cantieri.filter(function (c) { return c.stato === 'chiuso'; });
    var mC = chiusi.reduce(function (a, c) { var x = perCantiere(c.id); return a + x.entrate - x.costo; }, 0);
    var tutti = riepilogo(function () { return true; });
    var prod = {};
    G.rapportini.forEach(function (r) { if (!nelPeriodo(r.data, p)) return; r.lavori.forEach(function (l) {
      var kk = chiaveLav(l), x = prod[kk] || (prod[kk] = { label: l.descrizione, unita: umLabel(l.unita), quantita: 0, giornate: 0 }); x.quantita += l.quantita || 0; x.giornate++; }); });
    return {
      kpi: { costo: R.costo, manodopera: R.manodopera, spese: R.spese, ore: R.ore, oreSenzaCosto: R.oreSenzaCosto, consuntivato: R.consuntivato, acconti: R.acconti, accontiN: R.accontiN,
        giorni: Object.keys(R.giorni).length, rapportini: R.rapportini, attivi: G.cantieri.filter(function (c) { return c.stato === 'attivo'; }).length,
        cantieriTotali: G.cantieri.length, daConsuntivare: tutti.daConsuntivare, mancanti: giorniMancanti(), chiusi: chiusi.length,
        daFatturare: valoreDaConsuntivare(prezzo),
        margineConfermato: chiusi.length ? mC : null, oggiFatto: G.rapportini.some(function (r) { return r.data === oggi(); }),
        contratti: G.cantieri.filter(function (c) { return c.stato !== 'chiuso'; }).reduce(function (a, c) { return a + (c.importo_contratto || 0); }, 0) },
      /* soldi in entrata: acconti incassati nel periodo; quelli già scalati in un conto sono la parte pagata
         di quel conto (non si sommano due volte). Da incassare = totale dei conti del periodo − acconti scalati. */
      soldi: (function () {
        var tutti = [];
        G.cantieri.forEach(function (c) { (c.acconti || []).forEach(function (a) { tutti.push({ a: a, c: c, ks: consAcconto(a.id) }); }); });
        var nel = tutti.filter(function (x) { return nelPeriodo(x.a.data, p); });
        var somma = function (l) { return r2(l.reduce(function (n, x) { return n + x.a.importo; }, 0)); };
        var conti = G.consuntivi.filter(function (k) { return nelPeriodo(k.data, p) && k.conto_id; });
        var totConti = 0, scalati = 0;
        conti.forEach(function (k) {
          var d2 = byId(documenti, k.conto_id); if (d2 && d2.totale != null) totConti += d2.totale;
          var c = cantiere(k.cantiere_id);
          (k.acconti || []).forEach(function (aid) { var a = ((c && c.acconti) || []).filter(function (x) { return x.id === aid; })[0]; if (a) scalati += a.importo; });
        });
        var liberi = nel.filter(function (x) { return !x.ks.length; });
        return {
          incassato: somma(nel), nelConti: somma(nel.filter(function (x) { return x.ks.length; })), daInserire: somma(liberi), nDaInserire: liberi.length,
          totConti: r2(totConti), daIncassare: r2(Math.max(0, totConti - scalati)),
          passati: nel.filter(function (x) { return x.ks.length; }).length,
          /* nella sezione Acconti restano solo quelli non ancora in un consuntivo */
          ultimi: tutti.filter(function (x) { return !x.ks.length; }).sort(function (x, y) { return y.a.data.localeCompare(x.a.data); }).slice(0, 8).map(function (x) {
            return { id: x.a.id, cid: x.c.id, cantiere: x.c.nome, data: x.a.data, importo: x.a.importo, netto: netto(x.a), iva: ivaLabel(x.a), metodo: metodoLabel(x.a.metodo), conto: x.ks.length ? (x.ks[0].titolo || 'Consuntivo') : null, doppio: x.ks.length > 1 };
          }),
        };
      })(),
      /* IVA del periodo: a debito sulle vendite (conti dei consuntivi + acconti non ancora consuntivati),
         a credito sugli acquisti (costi con aliquota). Saldo positivo = da versare. */
      iva: (function () {
        var x = { debitoConti: 0, debitoAcconti: 0, creditoCosti: 0, creditoSpese: 0, senzaAliquota: 0 };
        var ivaDi = function (o) { return o && o.iva ? o.importo - netto(o) : 0; };
        G.consuntivi.forEach(function (k) {
          if (!nelPeriodo(k.data, p) || !k.conto_id) return;
          var d2 = byId(documenti, k.conto_id); if (!d2) return;
          x.debitoConti += d2.iva != null ? d2.iva : (d2.totale != null && d2.imponibile != null ? d2.totale - d2.imponibile : 0);
        });
        G.cantieri.forEach(function (c) { (c.acconti || []).forEach(function (a) { if (nelPeriodo(a.data, p) && !consAcconto(a.id).length) x.debitoAcconti += ivaDi(a); }); });
        G.costi.forEach(function (c) { if (!nelPeriodo(c.data, p)) return; x.creditoCosti += ivaDi(c); if (c.iva == null) x.senzaAliquota++; });
        G.rapportini.forEach(function (r) { if (nelPeriodo(r.data, p)) r.spese.forEach(function (s2) { x.creditoSpese += ivaDi(s2); if (s2.iva == null) x.senzaAliquota++; }); });
        Object.keys(x).forEach(function (k2) { if (k2 !== 'senzaAliquota') x[k2] = r2(x[k2]); });
        x.debito = r2(x.debitoConti + x.debitoAcconti); x.credito = r2(x.creditoCosti + x.creditoSpese); x.saldo = r2(x.debito - x.credito);
        return x;
      })(),
      /* bilanci annuali inseriti a mano + una stima dell'anno in corso dal gestionale */
      bilancio: { anni: G.bilanci.slice().sort(function (a2, b2) { return b2.anno - a2.anno; }), stima: (function () {
        var y = intervallo('anno'), x = rendimento(y, prezzo);
        return { anno: +oggi().slice(0, 4), ricavi: x.valore, risultato: r2(x.valore - x.costiDiretti - x.generali), copPrezzi: x.copPrezzi };
      })() },
      rendimento: { ora: rendimento(p, prezzo), prima: (function () { var x = pp && rendimento(pp, prezzo); return x && x.ore > 0 ? x : null; })(), /* confronto solo se il periodo prima ha dati */
        avanzamenti: avanzamenti(prezzo) },
      serie: { labels: keys.map(lab), manodopera: keys.map(function (x) { return b[x].m; }), spese: keys.map(function (x) { return b[x].s; }), consuntivato: keys.map(function (x) { return b[x].c; }), acconti: keys.map(function (x) { return b[x].a; }) },
      perCategoria: Object.keys(R.perCat).map(function (x) { return { label: speseLabel(x), value: R.perCat[x] }; }),
      perOperaio: Object.keys(R.perOperaio).map(function (x) { var o = operaio(x); return { label: o ? o.nome : 'Operaio eliminato', value: R.perOperaio[x] }; }),
      perCantiere: G.cantieri.map(function (c) { var x = riepilogo(function (r) { return r.cantiere_id === c.id && nelPeriodo(r.data, p); });
        return { id: c.id, label: c.nome, manodopera: x.manodopera, spese: x.spese, consuntivato: x.consuntivato, acconti: x.acconti }; })
        .filter(function (x) { return x.manodopera + x.spese > 0; }).sort(function (a, c) { return (c.manodopera + c.spese) - (a.manodopera + a.spese); }),
      produzione: Object.keys(prod).map(function (x) { return prod[x]; }).sort(function (a, c) { return c.giornate - a.giornate; }),
      ultimi: G.rapportini.slice().sort(function (a, c) { return c.data.localeCompare(a.data); }).slice(0, 40).map(function (r) {
        return { id: r.id, data: r.data, cantiere: nomeCantiere(r.cantiere_id), ore: r.ore.reduce(function (s2, o) { return s2 + o.ore; }, 0), lavori: r.lavori.length, spese: r.spese.reduce(function (s2, x) { return s2 + x.importo; }, 0) }; }),
      cantieri: G.cantieri.map(function (c) { var x = perCantiere(c.id);
        return { id: c.id, nome: c.nome, stato: c.stato, cliente: c.cliente_nome || '', costo: x.costo, consuntivato: x.consuntivato, acconti: x.acconti, daConsuntivare: x.daConsuntivare, contratto: c.importo_contratto }; }),
    };
  }
  function vistaDashboardReact() {
    if (!window.RDDashboard) return false;
    var el = $('#rd-dash');
    if (!el) { main.innerHTML = '<div id="rd-dash" class="rd-dash"></div>'; el = $('#rd-dash'); }
    window.RDDashboard.mount(el, {
      dati: datiDashboard, vai: function (h) { location.hash = h; }, vista: route().id,
      /* il bilancio si salva da dentro la dashboard */
      salvaBilancio: function (b) { var x = G.bilanci.filter(function (y) { return y.anno === b.anno; })[0]; return salva([Object.assign({ tipo: 'bilancio' }, b, { id: (x && x.id) || b.id || uid() })]).then(function () { vistaDashboardReact(); }); },
      nuovoAcconto: function () { modificaAcconto(null, null); },
      eliminaBilancio: function (id) { return salva([], [id]).then(function () { vistaDashboardReact(); }); },
      backgroundImage: '/assets/img/photos/team-01-lg.jpg', logo: '/assets/img/brand/logo-rd.png', workspaceName: 'Romanazzi',
    });
    return true;
  }

  /* ================= DASHBOARD ================= */
  var PERIODI = [['mese', 'Questo mese'], ['scorso', 'Mese scorso'], ['30', 'Ultimi 30 giorni'], ['anno', "Quest'anno"], ['tutto', 'Sempre']];
  var periodo = (function () { try { return localStorage.getItem('rd-g-periodo') || 'mese'; } catch (e) { return 'mese'; } })();
  function intervallo(k) {
    var d = new Date(), y = d.getFullYear(), m = d.getMonth(), iso = function (x) { x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
    if (k === 'mese') return { da: iso(new Date(y, m, 1)), a: oggi() };
    if (k === 'scorso') return { da: iso(new Date(y, m - 1, 1)), a: iso(new Date(y, m, 0)) };
    if (k === '30') { var x = new Date(); x.setDate(x.getDate() - 29); return { da: iso(x), a: oggi() }; }
    if (k === 'anno') return { da: y + '-01-01', a: oggi() };
    return { da: '', a: '' };
  }
  /* giorni feriali (lun–ven) degli ultimi 14 giorni senza alcun rapportino */
  function giorniMancanti() {
    if (!G.cantieri.some(function (c) { return c.stato === 'attivo'; })) return [];
    var fatti = {}; G.rapportini.forEach(function (r) { fatti[r.data] = 1; });
    var primo = G.rapportini.reduce(function (m, r) { return !m || r.data < m ? r.data : m; }, '');
    var out = [];
    for (var i = 1; i <= 14; i++) {
      var d = new Date(); d.setDate(d.getDate() - i);
      var w = d.getDay(); if (w === 0 || w === 6) continue;
      d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
      var iso = d.toISOString().slice(0, 10);
      if (primo && iso >= primo && !fatti[iso]) out.push(iso);
    }
    return out;
  }

  function vistaDashboard() {
    var p = intervallo(periodo);
    var R = riepilogo(function (r) { return nelPeriodo(r.data, p); });
    var tutti = riepilogo(function () { return true; });
    var attivi = G.cantieri.filter(function (c) { return c.stato === 'attivo'; });
    var chiusi = G.cantieri.filter(function (c) { return c.stato === 'chiuso'; });
    var mC = chiusi.reduce(function (a, c) { var x = perCantiere(c.id); a.ricavo += x.entrate; a.costo += x.costo; a.ore += x.ore; a.senza += x.oreSenzaCosto; return a; }, { ricavo: 0, costo: 0, ore: 0, senza: 0 });
    var mancanti = giorniMancanti();
    var oggiFatto = G.rapportini.some(function (r) { return r.data === oggi(); });

    var ora = new Date().getHours(), saluto = ora < 13 ? 'Buongiorno' : ora < 18 ? 'Buon pomeriggio' : 'Buonasera';
    var h = '<section class="g-hero"><div class="g-hero-top"><div><p class="g-hero-k">' + esc(saluto) + ' · ' + esc(gg(oggi(), true)) + '</p><h1>Dashboard</h1></div>' +
      '<a class="g-hero-cta' + (oggiFatto ? ' is-ok' : '') + '" href="#rapportino"><i aria-hidden="true">' + (oggiFatto ? '✓' : '+') + '</i><span><b>' + (oggiFatto ? 'Rapportino inserito' : 'Rapportino di oggi') + '</b><small>' + (oggiFatto ? 'Aggiungine un altro' : 'Ore, lavori e costi') + '</small></span></a></div>' +
      '<div class="g-hero-nums"><div><small>Costo del periodo</small><b>' + esc(eur(R.costo)) + '</b></div><div><small>Ore lavorate</small><b>' + esc(qty(R.ore)) + ' h</b></div><div><small>Consuntivato</small><b>' + esc(eur(R.consuntivato)) + '</b></div><div><small>Margine</small><b class="' + (R.consuntivato - R.costo >= 0 ? 'is-pos' : 'is-neg') + '">' + (R.consuntivato - R.costo >= 0 ? '+' : '−') + esc(eur(Math.abs(R.consuntivato - R.costo))) + '</b></div></div></section>';
    h += '<div class="g-seg g-seg--pill" role="group" aria-label="Periodo">' + PERIODI.map(function (x) { return '<button type="button" data-periodo="' + x[0] + '" aria-pressed="' + (x[0] === periodo) + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>';

    h += '<h2 class="g-h2">Il periodo</h2><div class="g-kpis">';
    h += kpi(String(attivi.length), 'Cantieri attivi', 'Commesse aperte su cui si sta lavorando adesso (non sospese né chiuse).', G.cantieri.length ? esc(G.cantieri.length + ' in totale') : '');
    h += kpi(qty(R.ore) + ' h', 'Ore lavorate', 'Somma delle ore di tutti gli operai, presa dai rapportini del periodo.', R.giorni ? esc(Object.keys(R.giorni).length + ' giorni con rapportino') : '');
    h += kpi(eur(R.manodopera), 'Costo manodopera', 'Ore × costo orario di ogni operaio. Le ore di chi non ha ancora un costo orario non sono contate.',
      R.oreSenzaCosto ? '<a href="#operai">' + esc(qty(R.oreSenzaCosto) + ' h senza costo orario →') + '</a>' : '', R.oreSenzaCosto ? 'warn' : '');
    h += kpi(eur(R.spese), 'Costi', 'Materiale, trasporti, noli e altri costi segnati nei rapportini.');
    h += kpi(eur(R.costo), 'Costo totale', 'Manodopera + spese: quanto è costato lavorare nel periodo.');
    h += kpi(R.costo ? pct(R.manodopera / R.costo) : '—', 'Incidenza manodopera', 'Quota del costo totale dovuta alle ore degli operai; il resto sono costi.');
    h += kpi(eur(R.consuntivato), 'Consuntivato', 'Valore dei lavori inseriti nei consuntivi con data nel periodo: quanto si può fatturare.');
    h += kpi(R.ore && R.consuntivato ? eur(R.consuntivato / R.ore) : '—', 'Consuntivato per ora', "Consuntivato diviso le ore lavorate: quanto rende in media un'ora di lavoro.");
    h += '</div>';

    /* ---- costi a confronto con il consuntivato ---- */
    var diff = R.entrate - R.costo, giorni = Object.keys(R.giorni).length;
    h += '<h2 class="g-h2">Costi e consuntivato</h2><div class="g-kpis">';
    h += kpi(R.consuntivato || R.costo ? (diff >= 0 ? '+' : '−') + eur(Math.abs(diff)) : '—', 'Margine', 'Consuntivato + acconti non ancora consuntivati, meno i costi del periodo. È indicativo finché il cantiere non è chiuso.',
      '', R.consuntivato || R.costo ? (diff >= 0 ? 'ok' : 'warn') : '');
    h += kpi(R.costo ? pct(R.consuntivato / R.costo) : '—', 'Copertura dei costi', 'Quanta parte dei costi è già coperta dal consuntivato: 100% vuol dire pari, sopra 100% si guadagna.',
      R.costo ? '<span class="g-prog"><i style="width:' + Math.min(100, R.consuntivato / R.costo * 100) + '%"></i></span>' : '');
    h += kpi(giorni ? eur(R.costo / giorni) : '—', 'Costo medio al giorno', 'Costo totale diviso i giorni con almeno un rapportino: quanto costa una giornata di lavoro dell\'impresa.');
    h += kpi(qty(R.ore / 8), 'Giornate-uomo', 'Ore lavorate divise per 8: quante giornate piene di un operaio sono state impiegate.', giorni ? esc(qty(R.ore / giorni) + ' h medie al giorno') : '');
    h += '</div>';

    /* confronto per cantiere: costi, consuntivato, contratto */
    var conf = G.cantieri.map(function (c) {
      var x = riepilogo(function (r) { return r.cantiere_id === c.id && nelPeriodo(r.data, p); });
      return { c: c, costo: x.costo, cons: x.consuntivato };
    }).filter(function (o) { return o.costo || o.cons; }).sort(function (a, b) { return (b.costo + b.cons) - (a.costo + a.cons); });
    h += '<section class="g-box g-chart"><div class="g-chart-h"><h2 class="g-h3">Costi e consuntivato per cantiere</h2><p class="g-kpi-m">Per ogni cantiere, nel periodo: barra scura i costi, arancione il consuntivato; a destra il margine.</p></div>';
    if (!conf.length) h += '<p class="muted g-nodata">Nessun dato nel periodo.</p>';
    else {
      var mx = Math.max.apply(null, conf.map(function (o) { return Math.max(o.costo, o.cons); })) || 1;
      h += '<ul class="g-vs">' + conf.slice(0, 10).map(function (o) {
        var d = o.cons - o.costo;
        return '<li><a href="#cantiere/' + esc(o.c.id) + '"><span class="g-vs-h"><b>' + esc(o.c.nome) + '</b><em class="' + (d >= 0 ? 'is-pos' : 'is-neg') + '">' + (d >= 0 ? '+' : '−') + esc(eur(Math.abs(d))) + '</em></span>' +
          '<span class="g-vs-b"><i class="c" style="width:' + (o.costo / mx * 100) + '%"></i><small>Costi ' + esc(eur(o.costo)) + '</small></span>' +
          '<span class="g-vs-b"><i class="k" style="width:' + (o.cons / mx * 100) + '%"></i><small>Consuntivato ' + esc(eur(o.cons)) + '</small></span></a></li>';
      }).join('') + '</ul><ul class="g-legend g-legend--row"><li><i style="background:#143039"></i><span>Costi</span></li><li><i style="background:#FF680B"></i><span>Consuntivato</span></li></ul>';
    }
    h += '</section>';

    /* produzione: quantità dei lavori svolti nel periodo */
    var prod = {};
    G.rapportini.forEach(function (r) { if (!nelPeriodo(r.data, p)) return; r.lavori.forEach(function (l) {
      var k = chiaveLav(l), x = prod[k] || (prod[k] = { l: l.descrizione, u: l.unita, q: 0, n: 0 }); x.q += l.quantita || 0; x.n++; }); });
    var prodL = Object.keys(prod).map(function (k) { return prod[k]; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 8);
    h += '<section class="g-box g-chart"><div class="g-chart-h"><h2 class="g-h3">Produzione del periodo</h2><p class="g-kpi-m">Quantità realizzate per ogni lavoro, sommando tutti i rapportini (es. m² di pavimento posati).</p></div>' +
      (prodL.length ? '<ul class="g-prod">' + prodL.map(function (x) { return '<li><span>' + esc(x.l) + '<small>' + x.n + (x.n === 1 ? ' giornata' : ' giornate') + '</small></span><b>' + esc(qty(x.q)) + ' <small>' + esc(umLabel(x.u)) + '</small></b></li>'; }).join('') + '</ul>' : '<p class="muted g-nodata">Nessun lavoro nel periodo.</p>') + '</section>';

    h += '<h2 class="g-h2">Da tenere d\'occhio</h2><div class="g-kpis">';
    h += kpi(String(tutti.daConsuntivare), 'Lavori da consuntivare', 'Lavori scritti nei rapportini e non ancora inseriti in un consuntivo: lavoro fatto ma non ancora contabilizzato.',
      tutti.daConsuntivare ? '<a href="#lavori">Vai ai lavori →</a>' : '', tutti.daConsuntivare ? 'warn' : 'ok');
    h += kpi(String(mancanti.length), 'Giorni senza rapportino', 'Giorni feriali delle ultime due settimane senza nessun rapportino: ore o costi forse dimenticati.',
      mancanti.length ? esc(mancanti.slice(0, 4).map(function (d) { return gg(d); }).join(', ') + (mancanti.length > 4 ? '…' : '')) : '', mancanti.length ? 'warn' : 'ok');
    h += kpi(chiusi.length ? eur(mC.ricavo - mC.costo) : '—', 'Margine confermato', "Guadagno reale dei cantieri chiusi: consuntivo meno tutti i costi. È l'unico margine definitivo.",
      chiusi.length ? esc(chiusi.length + (chiusi.length === 1 ? ' cantiere chiuso' : ' cantieri chiusi') + (mC.ricavo ? ' · ' + pct((mC.ricavo - mC.costo) / mC.ricavo) + ' del consuntivo' : '')) + (mC.senza ? '<br>' + esc('Attenzione: ' + qty(mC.senza) + ' h senza costo orario') : '') : '',
      chiusi.length ? (mC.ricavo - mC.costo < 0 ? 'bad' : 'ok') : '');
    h += '</div>';

    /* cantieri attivi: costi e avanzamento */
    h += '<h2 class="g-h2">Cantieri attivi</h2>';
    if (!attivi.length) h += vuoto('Nessun cantiere attivo', 'Crea il primo cantiere per iniziare a registrare i rapportini.', '<a class="btn btn--flare" href="#cantiere/nuovo">+ Nuovo cantiere</a>');
    else h += '<ul class="g-list">' + attivi.map(function (c) { return rigaCantiere(c, perCantiere(c.id)); }).join('') + '</ul>';

    var perCat = Object.keys(R.perCat).map(function (k) { return { l: speseLabel(k), v: R.perCat[k] }; }).sort(function (a, b) { return b.v - a.v; });
    var perOp = Object.keys(R.perOperaio).map(function (k) { var o = operaio(k); return { l: o ? o.nome : 'Operaio eliminato', v: R.perOperaio[k] }; }).sort(function (a, b) { return b.v - a.v; });
    var perCant = G.cantieri.map(function (c) { var x = riepilogo(function (r) { return r.cantiere_id === c.id && nelPeriodo(r.data, p); }); return { l: c.nome, v: x.costo }; }).filter(function (x) { return x.v > 0; }).sort(function (a, b) { return b.v - a.v; });
    h += '<div class="g-charts">';
    h += '<section class="g-box g-chart g-chart--wide"><div class="g-chart-h"><h2 class="g-h3">Andamento dei costi</h2><p class="g-kpi-m">Quanto si spende giorno per giorno (mese per mese sui periodi lunghi): colonna scura la manodopera, arancione i costi.</p></div>' + andamento(p) + '</section>';
    h += '<section class="g-box g-chart"><div class="g-chart-h"><h2 class="g-h3">Composizione dei costi</h2><p class="g-kpi-m">Quanto pesano manodopera e costi sul costo totale del periodo.</p></div>' + torta([{ l: 'Manodopera', v: R.manodopera }].concat(perCat), eur, 'costo totale') + '</section>';
    h += '<section class="g-box g-chart"><div class="g-chart-h"><h2 class="g-h3">Costi per cantiere</h2><p class="g-kpi-m">Dove vanno i soldi: manodopera + costi di ogni cantiere.</p></div>' + torta(perCant, eur, 'su ' + perCant.length + (perCant.length === 1 ? ' cantiere' : ' cantieri')) + '</section>';
    h += '<section class="g-box g-chart"><div class="g-chart-h"><h2 class="g-h3">Ore per operaio</h2><p class="g-kpi-m">Come si dividono le ore lavorate nel periodo.</p></div>' + torta(perOp, function (v) { return qty(v) + ' h'; }, 'ore totali') + '</section>';
    h += '<section class="g-box g-chart"><div class="g-chart-h"><h2 class="g-h3">Costi per categoria</h2><p class="g-kpi-m">Materiale, trasporti, noli e il resto.</p></div>' + torta(perCat, eur, 'costi') + '</section>';
    h += '</div>';

    /* ultimi rapportini */
    var ultimi = G.rapportini.slice().sort(function (a, b) { return b.data.localeCompare(a.data) || (b.aggiornato || '').localeCompare(a.aggiornato || ''); }).slice(0, 6);
    h += '<h2 class="g-h2">Ultimi rapportini</h2>' + (ultimi.length ? '<ul class="g-list">' + ultimi.map(rigaRapportino).join('') + '</ul>' : '<p class="muted">Ancora nessun rapportino.</p>');
    main.innerHTML = h;
  }

  function rigaCantiere(c, x) {
    var avanz = c.importo_contratto ? x.consuntivato / c.importo_contratto : null;
    return '<li><a class="g-item" href="#cantiere/' + esc(c.id) + '">' +
      '<span class="g-item-h"><b>' + esc(c.nome) + '</b><em class="g-st g-st--' + esc(c.stato) + '">' + esc(STATI[c.stato]) + '</em></span>' +
      '<span class="g-item-s">' + esc([c.cliente_nome, c.indirizzo].filter(Boolean).join(' · ') || 'Nessun cliente indicato') + '</span>' +
      '<span class="g-nums"><span><small>Ore</small>' + esc(qty(x.ore)) + '</span><span><small>Costi</small>' + esc(eur(x.costo)) + '</span><span><small>Consuntivato</small>' + esc(eur(x.consuntivato)) + '</span>' +
      /* acconti non ancora inseriti in un consuntivo (imponibile): entrano nel margine del cantiere */
      '<span class="is-acc"><small>Acconti</small>' + esc(eur(x.acconti)) + '</span>' +
      '<span' + (x.daConsuntivare ? ' class="is-warn"' : '') + '><small>Da consuntivare</small>' + x.daConsuntivare + '</span></span>' +
      (avanz != null ? '<span class="g-prog" title="Consuntivato sul contratto"><i style="width:' + Math.min(100, avanz * 100) + '%"></i></span><span class="g-item-s">' + esc(pct(avanz) + ' del contratto (' + eur(c.importo_contratto) + ')') + '</span>' : '') +
      '</a></li>';
  }
  function rigaRapportino(r) {
    var ore = r.ore.reduce(function (s, o) { return s + o.ore; }, 0), sp = r.spese.reduce(function (s, x) { return s + x.importo; }, 0);
    return '<li><a class="g-item g-item--r" href="#rapportino/' + esc(r.id) + '"><span class="g-date"><b>' + esc(new Date(r.data + 'T12:00:00').getDate()) + '</b><small>' +
      esc(new Date(r.data + 'T12:00:00').toLocaleDateString('it-IT', { month: 'short' })) + '</small></span><span><b>' + esc(nomeCantiere(r.cantiere_id)) + '</b>' +
      '<span class="g-item-s">' + esc(qty(ore) + ' h · ' + r.ore.length + (r.ore.length === 1 ? ' operaio' : ' operai') + ' · ' + r.lavori.length + (r.lavori.length === 1 ? ' lavoro' : ' lavori') + (sp ? ' · ' + eur(sp) + ' costi' : '')) + '</span></span></a></li>';
  }

  /* ================= CANTIERI ================= */
  var filtroCantieri = 'aperti';
  function vistaCantieri() {
    var l = G.cantieri.filter(function (c) { return filtroCantieri === 'tutti' || (filtroCantieri === 'chiusi' ? c.stato === 'chiuso' : c.stato !== 'chiuso'); })
      .sort(function (a, b) { return (a.stato === 'attivo' ? 0 : 1) - (b.stato === 'attivo' ? 0 : 1) || a.nome.localeCompare(b.nome, 'it'); });
    var h = testa('Commesse', 'Cantieri.', '<a class="btn btn--flare" href="#cantiere/nuovo">+ Nuovo</a>');
    h += '<div class="g-seg" role="group" aria-label="Filtro">' + [['aperti', 'In corso'], ['chiusi', 'Chiusi'], ['tutti', 'Tutti']].map(function (x) {
      return '<button type="button" data-fc="' + x[0] + '" aria-pressed="' + (x[0] === filtroCantieri) + '">' + x[1] + '</button>'; }).join('') + '</div>';
    h += l.length ? '<ul class="g-list">' + l.map(function (c) { return rigaCantiere(c, perCantiere(c.id)); }).join('') + '</ul>'
      : vuoto('Nessun cantiere qui', 'Ogni cantiere è una commessa: cliente, indirizzo, importo del contratto. I rapportini poi si collegano al cantiere.', '<a class="btn btn--flare" href="#cantiere/nuovo">+ Nuovo cantiere</a>');
    main.innerHTML = h;
  }

  function vistaCantiere(id, sezione) {
    var c = cantiere(id);
    if (!c) { main.innerHTML = vuoto('Cantiere non trovato', 'Forse è stato eliminato.', '<a class="btn" href="#cantieri">Torna ai cantieri</a>'); return; }
    var x = perCantiere(id);
    var rap = G.rapportini.filter(function (r) { return r.cantiere_id === id; }).sort(function (a, b) { return b.data.localeCompare(a.data); });
    var cons = G.consuntivi.filter(function (k) { return k.cantiere_id === id; }).sort(function (a, b) { return b.data.localeCompare(a.data); });
    sezione = sezione || 'riepilogo';
    var h = '<a class="g-back" href="#cantieri">← Cantieri</a>' + testa((c.codice ? c.codice + ' · ' : '') + STATI[c.stato], c.nome, '<button class="btn" type="button" data-act="modifica-cantiere" data-id="' + esc(id) + '">Modifica</button>');
    if (c.cliente_nome || c.indirizzo) h += '<p class="muted g-sub">' + esc([c.cliente_nome, c.indirizzo].filter(Boolean).join(' · ')) + '</p>';
    h += '<div class="g-actions-m"><a class="btn btn--flare" href="#rapportino?c=' + esc(id) + '">+ Rapportino</a><a class="btn" href="#lavori/' + esc(id) + '">Lavori' + (x.daConsuntivare ? ' (' + x.daConsuntivare + ')' : '') + '</a></div>';
    var acc = accontiDi(id), totAcc = acc.reduce(function (n, a) { return n + a.importo; }, 0);
    var accLiberi = acc.filter(function (a) { return !consAcconto(a.id).length; });
    h += '<div class="g-seg" role="tablist">' + [['riepilogo', 'Riepilogo'], ['rapportini', 'Rapportini (' + rap.length + ')'], ['consuntivi', 'Consuntivi (' + cons.length + ')'], ['acconti', 'Acconti (' + acc.length + ')']].map(function (s) {
      return '<a role="tab" href="#cantiere/' + esc(id) + '/' + s[0] + '" aria-selected="' + (s[0] === sezione) + '">' + esc(s[1]) + '</a>'; }).join('') + '</div>';

    if (sezione === 'riepilogo') {
      var margine = x.entrate - x.costo, avanz = c.importo_contratto ? x.consuntivato / c.importo_contratto : null;
      h += '<div class="g-kpis">';
      h += kpi(qty(x.ore) + ' h', 'Ore lavorate', 'Tutte le ore degli operai su questo cantiere.', esc(Object.keys(x.giorni).length + ' giorni di lavoro'));
      h += kpi(eur(x.manodopera), 'Manodopera', 'Ore × costo orario di ogni operaio.', x.oreSenzaCosto ? '<a href="#operai">' + esc(qty(x.oreSenzaCosto) + ' h senza costo orario →') + '</a>' : '', x.oreSenzaCosto ? 'warn' : '');
      h += kpi(eur(x.spese), 'Costi', 'Materiale, trasporti, noli e altri costi del cantiere.');
      h += kpi(eur(x.costo), 'Costo totale', 'Manodopera + costi fin qui.');
      h += kpi(eur(x.consuntivato), 'Consuntivato', 'Valore dei lavori già inseriti nei consuntivi di questo cantiere.');
      if (c.importo_contratto) h += kpi(pct(avanz), 'Avanzamento', 'Consuntivato rispetto all\'importo del contratto (' + eur(c.importo_contratto) + ').', '<span class="g-prog"><i style="width:' + Math.min(100, avanz * 100) + '%"></i></span>');
      h += kpi(c.stato === 'chiuso' ? eur(margine) : '—', c.stato === 'chiuso' ? 'Margine confermato' : 'Margine', c.stato === 'chiuso' ? 'Consuntivato + acconti meno tutti i costi: guadagno definitivo del cantiere.' : 'Consuntivato + acconti non ancora consuntivati, meno i costi. Si conferma alla chiusura del cantiere.',
        c.stato !== 'chiuso' && x.entrate ? esc('Ad oggi: ' + eur(margine) + ' (provvisorio)') : '', c.stato === 'chiuso' ? (margine < 0 ? 'bad' : 'ok') : '');
      h += kpi(eur2(x.acconti), 'Acconti', 'Incassati e non ancora in un consuntivo: contano nel margine. Quando li inserisci in un consuntivo passano nel consuntivato.' + (totAcc ? ' Incassato in tutto: ' + eur2(totAcc) + (c.importo_contratto ? ' (' + pct(totAcc / c.importo_contratto) + ' del contratto).' : '.') : ''),
        accLiberi.length ? '<a href="#cantiere/' + esc(id) + '/acconti">' + esc(accLiberi.length + (accLiberi.length === 1 ? ' da inserire in un conto →' : ' da inserire in un conto →')) + '</a>' : '<a href="#cantiere/' + esc(id) + '/acconti">Registra un acconto →</a>', accLiberi.length ? 'warn' : '');
      h += kpi(String(x.daConsuntivare), 'Da consuntivare', 'Righe di lavoro dei rapportini non ancora inserite in un consuntivo.', x.daConsuntivare ? '<a href="#lavori/' + esc(id) + '">Cumula e consuntiva →</a>' : '', x.daConsuntivare ? 'warn' : 'ok');
      h += '</div><div class="g-cols">';
      h += '<section class="g-box"><h2 class="g-h3">Costi per categoria</h2>' + barre(Object.keys(x.perCat).map(function (k) { return { l: speseLabel(k), v: x.perCat[k] }; }).sort(function (a, b) { return b.v - a.v; }), eur) + '</section>';
      h += '<section class="g-box"><h2 class="g-h3">Ore per operaio</h2>' + barre(Object.keys(x.perOperaio).map(function (k) { var o = operaio(k); return { l: o ? o.nome : 'Operaio eliminato', v: x.perOperaio[k] }; }).sort(function (a, b) { return b.v - a.v; }), function (v) { return qty(v) + ' h'; }) + '</section>';
      var squadra = G.operai.filter(function (o) { return o.cantiere_id === id && o.attivo; });
      h += '<section class="g-box"><h2 class="g-h3">Squadra assegnata</h2>' + (squadra.length ? '<ul class="g-chips-ro">' + squadra.map(function (o) { return '<li>' + esc(o.nome) + '</li>'; }).join('') + '</ul>' : '<p class="muted">Nessun operaio assegnato. Assegnali dalla sezione <a href="#operai">Operai</a>.</p>') + '</section>';
      h += '</div>';
      var cc = tuttiCosti().filter(function (k) { return k.cantiere_id === id; }).sort(function (a, b) { return b.data.localeCompare(a.data); });
      h += '<div class="g-sec" style="margin-top:20px"><h2 class="g-h2" style="margin:0">Costi del cantiere</h2><button class="btn g-add" type="button" data-act="nuovo-costo" data-c="' + esc(id) + '">+ Costo</button></div>';
      h += cc.length ? '<ul class="g-list g-costi">' + cc.slice(0, 8).map(rigaCosto).join('') + '</ul>' + (cc.length > 8 ? '<a class="g-link" href="#costi">Tutti i ' + cc.length + ' costi →</a>' : '')
        : '<p class="muted g-sub">Nessun costo extra: fatture e costi registrati nella sezione Costi compariranno qui.</p>';
      if (c.note) h += '<section class="g-box"><h2 class="g-h3">Note</h2><p class="g-pre">' + esc(c.note) + '</p></section>';
    } else if (sezione === 'rapportini') {
      h += rap.length ? '<ul class="g-list">' + rap.map(rigaRapportino).join('') + '</ul>' : vuoto('Nessun rapportino', 'Il primo rapportino registra ore, lavori e costi della giornata.', '<a class="btn btn--flare" href="#rapportino?c=' + esc(id) + '">+ Rapportino</a>');
    } else if (sezione === 'acconti') {
      h += '<div class="g-actions-m"><button class="btn btn--flare" type="button" data-act="nuovo-acconto" data-id="' + esc(id) + '">+ Acconto</button></div>';
      if (acc.length) h += '<div class="g-lav-sum"><span class="is-ok"><b>' + esc(eur2(totAcc)) + '</b> ricevuti' + (c.importo_contratto ? ' · ' + esc(pct(totAcc / c.importo_contratto)) + ' del contratto' : '') + '</span>' +
        (accLiberi.length ? '<span class="is-da"><b>' + accLiberi.length + '</b> da inserire in un conto</span>' : '') + '</div>';
      h += acc.length ? '<ul class="g-list">' + acc.slice().reverse().map(function (a) {
        var ks = consAcconto(a.id);
        return '<li><button type="button" class="g-item" data-act="modifica-acconto" data-id="' + esc(id) + '" data-a="' + esc(a.id) + '"><span class="g-item-h"><b>' + esc(eur2(a.importo)) + '</b>' +
          (ks.length ? '<em class="g-st g-st--chiuso">Nel conto</em>' : '<em class="g-st g-st--sospeso">Da inserire</em>') + '</span>' +
          '<span class="g-item-s">' + esc([gg(a.data), metodoLabel(a.metodo), a.iva ? ivaLabel(a) + ' · imponibile ' + eur2(netto(a)) : ivaLabel(a), a.descrizione].filter(Boolean).join(' · ')) + '</span>' +
          (ks.length ? '<span class="g-gia' + (ks.length > 1 ? ' is-doppio' : '') + '">' + (ks.length > 1 ? '⚠ In ' + ks.length + ' conti: ' : '✓ In ') + esc(ks.map(function (k) { return '«' + (k.titolo || 'Consuntivo') + '»'; }).join(', ')) + '</span>' : '') +
          '</button></li>'; }).join('') + '</ul>'
        : vuoto('Nessun acconto', 'Registra qui i pagamenti ricevuti dal cliente: poi nel consuntivo scegli quali scalare dal conto.', '<button class="btn btn--flare" type="button" data-act="nuovo-acconto" data-id="' + esc(id) + '">+ Acconto</button>');
    } else {
      h += '<div class="g-actions-m"><button class="btn btn--ink" type="button" data-act="nuovo-consuntivo" data-id="' + esc(id) + '">+ Nuovo consuntivo (apre l\'editor)</button></div>';
      h += cons.length ? '<ul class="g-list">' + cons.map(function (k) {
        return '<li><a class="g-item" href="#consuntivo/' + esc(k.id) + '"><span class="g-item-h"><b>' + esc(k.titolo || 'Consuntivo ' + (k.numero || '')) + '</b><em class="g-st g-st--' + (k.stato === 'definitivo' ? 'chiuso' : 'sospeso') + '">' + (k.stato === 'definitivo' ? 'Definitivo' : 'Bozza') + '</em></span>' +
          '<span class="g-item-s">' + esc(gg(k.data) + ' · ' + k.righe.length + ' voci · ' + eur(totConsuntivo(k))) + '</span></a></li>'; }).join('') + '</ul>'
        : vuoto('Nessun consuntivo', 'Dalla pagina Lavori scegli cosa cumulare e inseriscilo in un consuntivo.', '<a class="btn btn--flare" href="#lavori/' + esc(id) + '">Vai ai lavori</a>');
    }
    main.innerHTML = h;
  }

  function dialogo(titolo, corpo, onSubmit, conElimina) {
    var dlg = $('#g-dlg'), f = $('#g-dlg-f');
    f.innerHTML = '<h2 id="g-dlg-t">' + esc(titolo) + '</h2>' + corpo + '<p class="alert error" id="g-dlg-err" hidden role="alert"></p><div class="actions">' +
      '<button class="btn btn--flare" type="submit">Salva</button><button class="btn" type="button" data-chiudi>Annulla</button>' +
      (conElimina ? '<button class="btn danger" type="button" data-elimina style="margin-left:auto">Elimina</button>' : '') + '</div>';
    f.onsubmit = function (e) {
      e.preventDefault();
      var btn = f.querySelector('[type=submit]'); btn.disabled = true;
      Promise.resolve().then(function () { return onSubmit(f); }).then(function () { dlg.close(); render(); })
        .catch(function (err) { var x = $('#g-dlg-err'); x.textContent = err.message; x.hidden = false; }).then(function () { btn.disabled = false; });
    };
    f.querySelector('[data-chiudi]').onclick = function () { dlg.close(); };
    if (conElimina) f.querySelector('[data-elimina]').onclick = function () {
      Promise.resolve().then(conElimina).then(function (ok) { if (ok !== false) { dlg.close(); render(); } }).catch(function (err) { var x = $('#g-dlg-err'); x.textContent = err.message; x.hidden = false; });
    };
    dlg.showModal();
    var primo = f.querySelector('input, select, textarea'); if (primo && window.innerWidth > 700) primo.focus();
  }
  var campo = function (label, html, cls) { return '<label class="field' + (cls ? ' ' + cls : '') + '"><span>' + esc(label) + '</span>' + html + '</label>'; };
  var inp = function (name, val, extra) { return '<input name="' + name + '" value="' + esc(val == null ? '' : val) + '" autocomplete="off" ' + (extra || '') + '>'; };
  var decimale = function (n) { return n == null ? '' : String(n).replace('.', ','); };

  function modificaCantiere(id) {
    var c = id ? cantiere(id) : { stato: 'attivo', data_inizio: oggi() };
    var prev = preventivi.slice(0, 200).map(function (d) { return [d.id, (d.cliente_nome || 'Senza cliente') + ' · ' + (d.oggetto || gg(d.data)) + (d.totale != null ? ' · ' + eur(d.totale) : '')]; });
    var corpo = campo('Nome del cantiere *', inp('nome', c.nome, 'required placeholder="Es. Bagno Rossi, via Roma"')) +
      '<div class="grid grid-2">' + campo('Codice commessa', inp('codice', c.codice, 'placeholder="Es. 2026-07"')) + campo('Stato', '<select name="stato">' + opzioni([['attivo', 'Attivo'], ['sospeso', 'Sospeso'], ['chiuso', 'Chiuso (consuntivo finale)']], c.stato) + '</select>') + '</div>' +
      campo('Cliente (dalla rubrica)', '<input name="cliente_nome" list="g-clienti" value="' + esc(c.cliente_nome || '') + '" autocomplete="off" placeholder="Scrivi o scegli">' +
        '<datalist id="g-clienti">' + clienti.map(function (k) { return '<option value="' + esc(k.nome) + '">'; }).join('') + '</datalist>') +
      campo('Indirizzo del cantiere', inp('indirizzo', c.indirizzo)) +
      campo('Preventivo collegato', '<select name="preventivo_id">' + opzioni(prev, c.preventivo_id || '', '— Nessuno —') + '</select>') +
      '<div class="grid grid-2">' + campo('Importo del contratto €', inp('importo_contratto', decimale(c.importo_contratto), 'inputmode="decimal" placeholder="Dal preventivo, se c\'è"')) +
      campo('Inizio lavori', inp('data_inizio', c.data_inizio, 'type="date"')) + '</div>' +
      '<div class="grid grid-2">' + campo('Fine lavori', inp('data_fine', c.data_fine, 'type="date"')) + campo('IVA degli acconti', selIva('iva', c.iva)) + '</div>' +
      campo('Note', '<textarea name="note">' + esc(c.note || '') + '</textarea>');
    dialogo(id ? 'Modifica cantiere' : 'Nuovo cantiere', corpo, function (f) {
      var v = function (k) { return f.elements[k].value.trim(); };
      if (!v('nome')) throw new Error('Il nome del cantiere è obbligatorio.');
      var cl = clienti.filter(function (k) { return norm(k.nome) === norm(v('cliente_nome')); })[0];
      var p = byId(preventivi, v('preventivo_id'));
      var importo = parseNum(v('importo_contratto'));
      if (importo == null && p && p.totale != null) importo = p.totale;
      var rec = Object.assign({}, c, { tipo: 'cantiere', nome: v('nome'), codice: v('codice'), stato: v('stato'), cliente_nome: v('cliente_nome') || (p ? p.cliente_nome : ''),
        cliente_id: cl ? cl.id : (p ? p.cliente_id : ''), indirizzo: v('indirizzo'), preventivo_id: v('preventivo_id'), importo_contratto: importo, iva: ivaVal(f.elements.iva.value),
        data_inizio: v('data_inizio'), data_fine: v('data_fine') || (v('stato') === 'chiuso' && !c.data_fine ? oggi() : ''), note: v('note') });
      return salva([rec]).then(function (j) { toast('Cantiere salvato'); if (!id) location.hash = '#cantiere/' + j.salvati[0].id; });
    }, id ? function () {
      var n = G.rapportini.filter(function (r) { return r.cantiere_id === id; }).length + G.consuntivi.filter(function (r) { return r.cantiere_id === id; }).length;
      if (n) { alert('Questo cantiere ha ' + n + ' tra rapportini e consuntivi: per non perdere i dati, segnalo come "Chiuso" invece di eliminarlo.'); return false; }
      if (!confirm('Eliminare il cantiere "' + c.nome + '"?')) return false;
      return salva([], [id]).then(function () { location.hash = '#cantieri'; });
    } : null);
    /* scegliendo il preventivo si propongono cliente e importo */
    var f = $('#g-dlg-f');
    f.elements.preventivo_id.addEventListener('change', function () {
      var p = byId(preventivi, this.value); if (!p) return;
      if (!f.elements.cliente_nome.value) f.elements.cliente_nome.value = p.cliente_nome || '';
      if (!f.elements.importo_contratto.value && p.totale != null) f.elements.importo_contratto.value = decimale(p.totale);
      if (!f.elements.nome.value && p.oggetto) f.elements.nome.value = p.oggetto + (p.cliente_nome ? ' ' + p.cliente_nome : '');
    });
  }

  /* ================= RAPPORTINO =================
     Un rapportino è la giornata: può contenere più cantieri (blocchi), perché
     gli operai possono essere in posti diversi. Si salva un record per cantiere. */
  var bozza = null; // { data, meteo, blocchi: [{id?, cantiere_id, ore, lavori, costi, note}], rimossi: [id] }
  var ultimoCantiere = function () { try { return localStorage.getItem('rd-g-ultimo-cantiere') || ''; } catch (e) { return ''; } };
  function nuovoBlocco(cid, esclusi) {
    var c = cid && cantiere(cid) ? cid : '';
    if (!c) {
      var att = G.cantieri.filter(function (x) { return x.stato === 'attivo' && (esclusi || []).indexOf(x.id) < 0; });
      var u = ultimoCantiere();
      c = att.some(function (x) { return x.id === u; }) ? u : (att.length === 1 ? att[0].id : '');
    }
    return { cantiere_id: c, ore: [], lavori: [], spese: [], note: '' };
  }
  function vistaRapportino(id, cid, data) {
    if (!G.cantieri.length) { main.innerHTML = testa('Rapportino', 'Prima un cantiere.') + vuoto('Nessun cantiere', 'Il rapportino si collega a un cantiere: creane uno, poi torna qui.', '<a class="btn btn--flare" href="#cantiere/nuovo">+ Nuovo cantiere</a>'); return; }
    if (id) {
      var r = byId(G.rapportini, id);
      if (!r) { main.innerHTML = vuoto('Rapportino non trovato', 'Forse è stato eliminato.', '<a class="btn" href="#dashboard">Dashboard</a>'); return; }
      bozza = bozzaGiorno(r.data, id);
    } else {
      /* "+" o una data scelta: se quel giorno ha già un rapportino si apre quello, da modificare,
         invece di crearne un doppione; dal cantiere ("+ Rapportino") si aggiunge il suo blocco se manca */
      var giorno = /^\d{4}-\d{2}-\d{2}$/.test(data || '') ? data : oggi();
      bozza = giornoFatto(giorno) ? bozzaGiorno(giorno) : { data: giorno, meteo: '', rimossi: [], blocchi: [nuovoBlocco(cid)] };
      if (bozza.esistente && cid && cantiere(cid) && !bozza.blocchi.some(function (b) { return b.cantiere_id === cid; })) bozza.blocchi.push(nuovoBlocco(cid));
    }
    disegnaRapportino();
  }
  var giornoFatto = function (d) { return G.rapportini.some(function (x) { return x.data === d; }); };
  /* tutta la giornata: tutti i cantieri di quella data (quello aperto per primo) */
  function bozzaGiorno(d, primoId) {
    var stessi = G.rapportini.filter(function (x) { return x.data === d; }).sort(function (a, b) { return a.id === primoId ? -1 : b.id === primoId ? 1 : 0; });
    return { data: d, meteo: (stessi[0] && stessi[0].meteo) || '', esistente: true, rimossi: [], blocchi: JSON.parse(JSON.stringify(stessi)) };
  }
  var spostaGiorno = function (d, n) { var x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  /* ultimi 14 giorni: quelli compilati (✓) e quelli feriali mancanti, per aprirli con un tocco */
  function stripGiorni(sel) {
    var out = [];
    for (var i = 13; i >= 0; i--) {
      var d = spostaGiorno(oggi(), -i), w = new Date(d + 'T12:00:00').getDay(), fatto = giornoFatto(d);
      if (!fatto && w === 0 && d !== sel) continue;             /* domenica: solo se compilata */
      var facolt = !fatto && (w === 6 || w === 0);              /* sabato: si può compilare, non è obbligatorio */
      out.push('<a href="#rapportino?d=' + d + '" class="g-day' + (fatto ? ' is-fatto' : facolt ? ' is-facolt' : ' is-manca') + (d === sel ? ' is-sel' : '') + '"' + (d === sel ? ' aria-current="date"' : '') + ' title="' + esc(gg(d, true) + (fatto ? ' · compilato' : facolt ? ' · facoltativo' : ' · senza rapportino')) + '">' +
        '<small>' + esc(new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'short' })) + '</small><b>' + (+d.slice(8)) + '</b><i aria-hidden="true">' + (fatto ? '✓' : '') + '</i></a>');
    }
    return '<nav class="g-days-strip" aria-label="Ultimi giorni">' + out.join('') + '</nav>';
  }
  function disegnaRapportino() {
    var R = bozza, h = '<a class="g-back" href="#dashboard">← Indietro</a>';
    h += testa(R.esistente ? 'Modifica rapportino' : 'Rapportino giornaliero', gg(R.data, true),
      '<div class="g-giorno-nav"><a class="btn" href="#rapportino?d=' + spostaGiorno(R.data, -1) + '" aria-label="Giorno prima">‹</a>' +
      (R.data < oggi() ? '<a class="btn" href="#rapportino?d=' + spostaGiorno(R.data, 1) + '" aria-label="Giorno dopo">›</a>' : '<span class="btn" aria-disabled="true">›</span>') + '</div>');
    h += stripGiorni(R.data);
    if (R.esistente) h += '<p class="g-nota-ok">✓ Rapportino già compilato: qui vedi quello che è stato inserito e puoi modificarlo. Per un altro cantiere dello stesso giorno usa «+ Aggiungi un altro cantiere» in fondo.</p>';
    h += '<form id="rap" class="g-form" novalidate>';
    h += '<section class="g-box">' + campo('Data', '<input type="date" name="data" value="' + esc(R.data) + '" required>') +
      '<div class="g-meteo" role="group" aria-label="Meteo">' + ['Sereno', 'Nuvoloso', 'Pioggia', 'Vento', 'Freddo'].map(function (m) { return '<button type="button" data-meteo="' + m + '" aria-pressed="' + (R.meteo === m) + '">' + m + '</button>'; }).join('') + '</div></section>';

    /* ore già assegnate per operaio, su tutti i cantieri della giornata */
    var oreGiorno = {};
    R.blocchi.forEach(function (b, bi) { b.ore.forEach(function (o) { (oreGiorno[o.operaio_id] = oreGiorno[o.operaio_id] || []).push({ bi: bi, ore: o.ore }); }); });

    R.blocchi.forEach(function (b, bi) {
      var pre = ' data-b="' + bi + '"';
      h += '<div class="g-blocco"' + pre + '><div class="g-blocco-h"><span class="g-blocco-n">' + (bi + 1) + '</span>' +
        '<div class="g-cant-sel">' + campo('Cantiere', '<select data-campo="cantiere_id"' + pre + ' required>' + opzCantieri(b.cantiere_id, true) + '</select>') +
        '<button type="button" class="g-plus" data-act="pop-cantiere"' + pre + ' aria-label="Crea un nuovo cantiere" aria-expanded="' + (R.pop === bi) + '">+</button>' +
        (R.pop === bi ? '<div class="g-pop" role="dialog" aria-label="Nuovo cantiere"><p class="g-pop-t">Nuovo cantiere</p>' +
          '<input data-pop="nome" placeholder="Nome del cantiere *" autocomplete="off">' +
          '<input data-pop="cliente" list="g-pop-cl" placeholder="Cliente (dalla rubrica)" autocomplete="off"><datalist id="g-pop-cl">' + clienti.map(function (k) { return '<option value="' + esc(k.nome) + '">'; }).join('') + '</datalist>' +
          '<input data-pop="indirizzo" placeholder="Indirizzo" autocomplete="off">' +
          '<p class="g-pop-err" hidden></p><div class="g-pop-a"><button type="button" class="btn" data-act="pop-chiudi">Annulla</button><button type="button" class="btn btn--flare" data-act="pop-crea"' + pre + '>Crea</button></div></div>' : '') + '</div>' +
        (R.blocchi.length > 1 ? '<button type="button" class="del" data-del-b="' + bi + '" aria-label="Togli questo cantiere dal rapportino">×</button>' : '') + '</div>';

      /* ore */
      var tot = b.ore.reduce(function (s, o) { return s + o.ore; }, 0);
      h += '<section class="g-box"><div class="g-sec"><h2 class="g-h3">Ore operai</h2><b class="g-tot">' + qty(tot) + ' h</b></div>';
      if (!G.operai.length) h += '<p class="muted">Nessun operaio in elenco. <a href="#operai">Aggiungili qui</a>.</p>';
      else {
        var squadra = G.operai.filter(function (o) { return o.attivo; }).sort(function (a, c) {
          var pa = a.cantiere_id === b.cantiere_id ? 0 : 1, pc = c.cantiere_id === b.cantiere_id ? 0 : 1; return pa - pc || a.nome.localeCompare(c.nome, 'it'); });
        b.ore.forEach(function (o) { if (!squadra.some(function (x) { return x.id === o.operaio_id; })) { var op = operaio(o.operaio_id); if (op) squadra.push(op); } });
        h += '<ul class="g-ore">' + squadra.map(function (o) {
          var riga = b.ore.filter(function (x) { return x.operaio_id === o.id; })[0];
          var altrove = (oreGiorno[o.id] || []).filter(function (x) { return x.bi !== bi; });
          var nota = altrove.length ? (R.data === oggi() ? 'Oggi anche su ' : 'Quel giorno anche su ') + altrove.map(function (x) { var c = cantiere(R.blocchi[x.bi].cantiere_id); return (c ? c.nome : 'altro cantiere') + ' (' + qty(x.ore) + ' h)'; }).join(', ')
            : (o.cantiere_id === b.cantiere_id && b.cantiere_id ? 'Assegnato a questo cantiere' : (o.cantiere_id ? nomeCantiere(o.cantiere_id) : (o.mansione || 'Non assegnato')));
          return '<li class="' + (riga ? 'is-on' : '') + (altrove.length ? ' is-altrove' : '') + '"><button type="button" class="g-ore-n" data-op="' + esc(o.id) + '"' + pre + ' aria-pressed="' + !!riga + '"><b>' + esc(o.nome) + '</b><small>' + esc(nota) + '</small></button>' +
            (riga ? '<span class="g-step"><button type="button" data-ore="-0.5" data-op="' + esc(o.id) + '"' + pre + ' aria-label="Mezz\'ora in meno">−</button><input inputmode="decimal" data-ore-in="' + esc(o.id) + '"' + pre + ' value="' + esc(qty(riga.ore)) + '" aria-label="Ore di ' + esc(o.nome) + '"><button type="button" data-ore="0.5" data-op="' + esc(o.id) + '"' + pre + ' aria-label="Mezz\'ora in più">+</button></span>' : '<span class="g-ore-add">Aggiungi</span>') + '</li>';
        }).join('') + '</ul>';
        if (!b.id) h += '<button type="button" class="g-link" data-act="come-ieri"' + pre + '>Copia gli operai dall\'ultimo rapportino di questo cantiere</button>';
      }
      h += '</section>';

      /* lavori */
      var suggeriti = {};
      G.rapportini.forEach(function (x) { if (x.cantiere_id === b.cantiere_id) x.lavori.forEach(function (l) { suggeriti[l.descrizione] = 1; }); });
      G.consuntivi.forEach(function (x) { if (x.cantiere_id === b.cantiere_id) x.righe.forEach(function (l) { suggeriti[l.descrizione] = 1; }); });
      var pv = cantiere(b.cantiere_id);
      h += '<section class="g-box"><div class="g-sec"><h2 class="g-h3">Lavori svolti</h2><small class="muted">con le quantità</small></div><ul class="g-righe" data-lavori="' + bi + '">' +
        b.lavori.map(function (l, i) {
          return '<li data-i="' + i + '"><input class="g-desc" data-l="descrizione" value="' + esc(l.descrizione) + '" list="g-sugg-' + bi + '" placeholder="Es. Posa pavimento gres 60×60" aria-label="Lavoro svolto"' + (consDi(l).length ? ' readonly' : '') + '>' +
            '<span class="g-qu"><input inputmode="decimal" data-l="quantita" value="' + esc(l.quantita == null ? '' : qty(l.quantita)) + '" placeholder="Q.tà" aria-label="Quantità"' + (consDi(l).length ? ' readonly' : '') + '>' +
            '<select data-l="unita" aria-label="Unità di misura"' + (consDi(l).length ? ' disabled' : '') + '>' + window.RD_OPZIONI_UM(l.unita || 'mq', true) + '</select>' +
            (consDi(l).length ? (consDi(l).length > 1 ? '<em class="g-badge-ok g-badge-doppio" title="In più consuntivi: ' + esc(consDi(l).map(titoloCons).join(', ')) + '">⚠ in ' + consDi(l).length + ' cons.</em>' : '<em class="g-badge-ok" title="Già in ' + esc(titoloCons(consDi(l)[0])) + '">✓ cons.</em>') : '<button type="button" class="del" data-del-l="' + i + '"' + pre + ' aria-label="Rimuovi lavoro">×</button>') + '</span></li>';
        }).join('') + '</ul><datalist id="g-sugg-' + bi + '">' + Object.keys(suggeriti).map(function (d) { return '<option value="' + esc(d) + '">'; }).join('') + '</datalist>' +
        '<button type="button" class="btn g-add" data-act="add-lavoro"' + pre + '>+ Lavoro</button>' + (pv && pv.preventivo_id ? '<button type="button" class="g-link" data-act="voci-preventivo"' + pre + '>Scegli dalle voci del preventivo</button>' : '') + '</section>';

      /* costi */
      var totS = b.spese.reduce(function (s, x) { return s + (x.importo || 0); }, 0);
      h += '<section class="g-box"><div class="g-sec"><h2 class="g-h3">Costi</h2><b class="g-tot">' + eur(totS) + '</b></div><ul class="g-righe" data-spese="' + bi + '">' +
        b.spese.map(function (s, i) {
          return '<li data-i="' + i + '"><span class="g-qu"><select data-s="categoria" aria-label="Categoria">' + opzioni(SPESE, s.categoria) + '</select>' +
            '<input inputmode="decimal" data-s="importo" value="' + esc(s.importo == null ? '' : decimale(s.importo)) + '" placeholder="€" aria-label="Importo € IVA inclusa">' +
            '<select data-s="iva" class="g-iva" aria-label="IVA">' + opzioni([['', 'IVA ?'], ['0', 'no IVA'], ['4', '4%'], ['10', '10%'], ['22', '22%']], s.iva == null ? '' : String(s.iva)) + '</select>' +
            '<button type="button" class="del" data-del-s="' + i + '"' + pre + ' aria-label="Rimuovi costo">×</button></span>' +
            '<input class="g-desc" data-s="descrizione" value="' + esc(s.descrizione) + '" placeholder="Descrizione (es. 20 sacchi colla, fornitore)" aria-label="Descrizione del costo"></li>';
        }).join('') + '</ul><div class="g-quick">' + SPESE.slice(0, 4).map(function (s) { return '<button type="button" class="btn g-add" data-add-spesa="' + s[0] + '"' + pre + '>+ ' + esc(s[1].split(' ')[0]) + '</button>'; }).join('') + '<button type="button" class="btn g-add" data-add-spesa="altro"' + pre + '>+ Altro</button></div></section>';

      h += '<section class="g-box">' + campo('Note su questo cantiere', '<textarea data-campo="note"' + pre + ' placeholder="Imprevisti, materiale da ordinare, accordi con il cliente…">' + esc(b.note) + '</textarea>') + '</section></div>';
    });
    h += '<button type="button" class="g-addcant" data-act="add-cantiere">+ Aggiungi un altro cantiere a questa giornata<small>Per gli operai che lavorano in un altro posto</small></button>';
    h += '<div class="g-save"><button class="btn btn--flare" type="submit">Salva rapportino</button>' + (R.esistente ? '<button class="btn danger" type="button" data-act="elimina-rap">Elimina</button>' : '') + '</div>';
    h += '</form>';
    main.innerHTML = h;
    /* la striscia dei giorni mostra il giorno aperto */
    var sel = $('.g-days-strip .is-sel'); if (sel) { var st = sel.parentNode; st.scrollLeft += sel.getBoundingClientRect().left - st.getBoundingClientRect().left - st.clientWidth / 2 + sel.clientWidth / 2; }
  }
  /* legge i campi del modulo dentro la bozza (prima di ridisegnare) */
  function leggiRapportino() {
    var f = $('#rap'); if (!f) return;
    bozza.data = f.elements.data.value || oggi();
    $$('.g-blocco').forEach(function (el) {
      var b = bozza.blocchi[+el.dataset.b]; if (!b) return;
      b.cantiere_id = $('[data-campo=cantiere_id]', el).value;
      b.note = $('[data-campo=note]', el).value;
      $$('[data-lavori] li', el).forEach(function (li) {
        var l = b.lavori[+li.dataset.i]; if (!l) return;
        l.descrizione = $('[data-l=descrizione]', li).value; l.quantita = parseNum($('[data-l=quantita]', li).value); l.unita = $('[data-l=unita]', li).value;
      });
      $$('[data-spese] li', el).forEach(function (li) {
        var s = b.spese[+li.dataset.i]; if (!s) return;
        s.categoria = $('[data-s=categoria]', li).value; s.importo = parseNum($('[data-s=importo]', li).value); s.descrizione = $('[data-s=descrizione]', li).value; s.iva = ivaVal($('[data-s=iva]', li).value);
      });
      $$('[data-ore-in]', el).forEach(function (i) { var o = b.ore.filter(function (x) { return x.operaio_id === i.dataset.oreIn; })[0]; var n = parseNum(i.value); if (o && n != null) o.ore = Math.max(0, Math.min(24, n)); });
    });
  }
  function ridisegna(focus) {
    leggiRapportino();
    var y = window.scrollY; disegnaRapportino(); window.scrollTo(0, y);
    if (focus) { var el = $(focus); if (el) el.focus(); }
  }
  function salvaRapportino() {
    leggiRapportino();
    var R = bozza, visti = {};
    var blocchi = R.blocchi.map(function (b) {
      return Object.assign({}, b, { tipo: 'rapportino', data: R.data, meteo: R.meteo,
        lavori: b.lavori.filter(function (l) { return l.descrizione.trim(); }), spese: b.spese.filter(function (s) { return s.importo; }), ore: b.ore.filter(function (o) { return o.ore > 0; }) });
    }).filter(function (b) { return b.cantiere_id || b.ore.length || b.lavori.length || b.spese.length; });
    if (blocchi.some(function (b) { return !b.cantiere_id; })) return Promise.reject(new Error('Scegli il cantiere in ogni blocco.'));
    for (var i = 0; i < blocchi.length; i++) {
      if (visti[blocchi[i].cantiere_id]) return Promise.reject(new Error('Lo stesso cantiere compare due volte: unisci i due blocchi in uno.'));
      visti[blocchi[i].cantiere_id] = 1;
    }
    blocchi = blocchi.filter(function (b) { if (!b.ore.length && !b.lavori.length && !b.spese.length && !b.note.trim()) { if (b.id) R.rimossi.push(b.id); return false; } return true; });
    if (!blocchi.length) return Promise.reject(new Error('Il rapportino è vuoto: aggiungi ore, lavori o costi.'));
    var troppe = {}; blocchi.forEach(function (b) { b.ore.forEach(function (o) { troppe[o.operaio_id] = (troppe[o.operaio_id] || 0) + o.ore; }); });
    var oltre = Object.keys(troppe).filter(function (k) { return troppe[k] > 24; });
    if (oltre.length) return Promise.reject(new Error((operaio(oltre[0]) || {}).nome + ' ha più di 24 ore in questa giornata.'));
    var ids = blocchi.map(function (b) { return b.id; });
    var dop = blocchi.filter(function (b) { return G.rapportini.some(function (x) { return x.data === R.data && x.cantiere_id === b.cantiere_id && ids.indexOf(x.id) < 0 && R.rimossi.indexOf(x.id) < 0; }); });
    if (dop.length && !confirm('Esiste già un rapportino del ' + gg(R.data) + ' per ' + nomeCantiere(dop[0].cantiere_id) + '. Salvarne un altro?')) return Promise.resolve(false);
    return salva(blocchi, R.rimossi).then(function () {
      try { localStorage.setItem('rd-g-ultimo-cantiere', blocchi[0].cantiere_id); } catch (e) {}
      toast(blocchi.length > 1 ? 'Rapportino salvato su ' + blocchi.length + ' cantieri ✓' : 'Rapportino salvato ✓');
      location.hash = blocchi.length > 1 ? '#dashboard' : '#cantiere/' + blocchi[0].cantiere_id + '/rapportini';
    });
  }

  /* ================= LAVORI: cumulo e consuntivo =================
     Ogni giornata di lavoro (rapportino) si somma alle altre uguali e finisce in un consuntivo.
     Una giornata può entrare anche in più consuntivi (per esempio un conto rifatto), ma allora
     viene segnalata in rosso ovunque: nel cumulo, nel consuntivo e nel rapportino. */
  var filtroLavori = 'da';
  var chiaveLav = function (l) { return norm(l.descrizione) + '|' + (l.unita || ''); };
  /* consuntivi in cui è entrato un lavoro: l.consuntivi; consuntivo_id resta il primo (dati già salvati) */
  var consDi = function (l) {
    var a = (l.consuntivi || []).slice(); if (l.consuntivo_id && a.indexOf(l.consuntivo_id) < 0) a.unshift(l.consuntivo_id);
    return a.filter(function (x, i) { return a.indexOf(x) === i && byId(G.consuntivi, x); });
  };
  var segnaCons = function (l, kid, si) { var a = consDi(l).filter(function (x) { return x !== kid; }); if (si) a.push(kid); l.consuntivi = a; l.consuntivo_id = a[0] || ''; };
  var titoloCons = function (id) { var k = byId(G.consuntivi, id); return k ? (k.titolo || 'Consuntivo') : 'Consuntivo'; };
  /* ---------- acconti del cantiere ----------
     Registrati nel cantiere (data, importo, modo di pagamento); nel consuntivo scegli quali scalare dal conto. */
  var METODI = [['bonifico', 'Bonifico'], ['assegno', 'Assegno'], ['contanti', 'Contanti'], ['altro', 'Altro']];
  var metodoLabel = function (m) { var x = METODI.filter(function (a) { return a[0] === m; })[0]; return x ? x[1] : ''; };
  var accontiDi = function (cid) { var c = cantiere(cid); return ((c && c.acconti) || []).slice().sort(function (a, b) { return a.data.localeCompare(b.data); }); };
  /* consuntivi in cui è inserito un acconto */
  var consAcconto = function (aid) { return G.consuntivi.filter(function (k) { return (k.acconti || []).indexOf(aid) > -1; }); };
  var descrAcconto = function (a) { return a.descrizione || ('Acconto' + (a.metodo && a.metodo !== 'altro' ? ' (' + metodoLabel(a.metodo).toLowerCase() + ')' : '')); };
  function modificaAcconto(cid, aid) {
    if (!cid) {
      /* "+ Soldi" dalla dashboard: si sceglie il cantiere nel dialogo */
      if (!G.cantieri.length) { alert('Crea prima un cantiere: gli incassi si registrano sul cantiere.'); return; }
      var ultimo = (function () { try { return localStorage.getItem('rd-g-ultimo-cantiere') || ''; } catch (e) { return ''; } })();
      var attivi0 = G.cantieri.filter(function (x) { return x.stato === 'attivo'; });
      var corpo0 = '<p class="muted" style="margin:0">Registra un pagamento ricevuto dal cliente. Poi, nel consuntivo del cantiere, potrai scalarlo dal conto.</p>' +
        campo('Cantiere *', '<select name="cid" required>' + opzCantieri(cantiere(ultimo) ? ultimo : (attivi0.length === 1 ? attivi0[0].id : ''), true) + '</select>') +
        '<div class="grid grid-2">' + campo('Data', '<input type="date" name="data" value="' + esc(oggi()) + '">') + campo('Importo € *', inp('importo', '', 'inputmode="decimal" required')) + '</div>' +
        '<div class="grid grid-2">' + campo('Pagato con', '<select name="metodo">' + opzioni(METODI, 'bonifico') + '</select>') + campo('IVA (importo IVA inclusa)', selIva('iva', '')) + '</div>' +
        campo('Descrizione nel conto (facoltativa)', inp('descrizione', '', 'placeholder="es. Acconto inizio lavori"'));
      dialogo('+ Soldi incassati', corpo0, function (f) {
        var cc0 = cantiere(f.elements.cid.value); if (!cc0) throw new Error('Scegli il cantiere.');
        var imp0 = parseNum(f.elements.importo.value); if (!imp0 || imp0 <= 0) throw new Error("Scrivi l'importo, per esempio 2.500 o 2500,00.");
        var cc = JSON.parse(JSON.stringify(cc0)); cc.acconti = cc.acconti || [];
        cc.acconti.push({ id: uid(), data: f.elements.data.value || oggi(), importo: imp0, iva: ivaVal(f.elements.iva.value), metodo: f.elements.metodo.value, descrizione: f.elements.descrizione.value.trim(), note: '' });
        return salva([cc]).then(function () { toast('+ ' + eur2(imp0) + ' registrati su ' + cc.nome + ' ✓'); });
      });
      /* l'IVA proposta è quella del cantiere scelto */
      var fs = $('#g-dlg-f'), ivaDi = function () { var x = cantiere(fs.elements.cid.value); fs.elements.iva.value = x && x.iva != null ? String(x.iva) : ''; };
      fs.elements.cid.addEventListener('change', ivaDi); ivaDi();
      return;
    }
    var c = cantiere(cid); if (!c) return;
    var a = aid ? (c.acconti || []).filter(function (x) { return x.id === aid; })[0] : null;
    var dentro = a ? consAcconto(a.id) : [];
    var corpo = (dentro.length ? '<p class="alert">È nel conto ' + dentro.map(function (k) { return '«' + esc(k.titolo || 'Consuntivo') + '»'; }).join(', ') + ': se cambi importo o data, salva il consuntivo per aggiornare anche il conto.</p>' : '') +
      '<div class="grid grid-2">' + campo('Data', '<input type="date" name="data" value="' + esc((a && a.data) || oggi()) + '">') +
      campo('Importo € *', inp('importo', a ? decimale(a.importo) : '', 'inputmode="decimal" required')) + '</div>' +
      '<div class="grid grid-2">' + campo('Pagato con', '<select name="metodo">' + opzioni(METODI, (a && a.metodo) || 'bonifico') + '</select>') +
      campo('IVA (importo IVA inclusa)', selIva('iva', a ? a.iva : c.iva)) + '</div>' +
      campo('Descrizione nel conto (facoltativa)', inp('descrizione', a ? a.descrizione : '', 'placeholder="es. Acconto inizio lavori"')) +
      campo('Note (solo per te)', '<textarea name="note">' + esc(a ? a.note : '') + '</textarea>');
    dialogo(a ? 'Modifica acconto' : 'Nuovo acconto · ' + c.nome, corpo, function (f) {
      var imp = parseNum(f.elements.importo.value);
      if (!imp || imp <= 0) throw new Error("Scrivi l'importo dell'acconto, per esempio 2.500 o 2500,00.");
      var cc = JSON.parse(JSON.stringify(c)); cc.acconti = cc.acconti || [];
      var nuovo = { id: a ? a.id : uid(), data: f.elements.data.value || oggi(), importo: imp, iva: ivaVal(f.elements.iva.value), metodo: f.elements.metodo.value, descrizione: f.elements.descrizione.value.trim(), note: f.elements.note.value.trim() };
      if (a) cc.acconti = cc.acconti.map(function (x) { return x.id === a.id ? nuovo : x; }); else cc.acconti.push(nuovo);
      return salva([cc]).then(function () { toast(a ? 'Acconto aggiornato ✓' : 'Acconto registrato ✓'); });
    }, a ? function () {
      if (dentro.length) { alert("Questo acconto è nel conto «" + (dentro[0].titolo || 'Consuntivo') + "». Toglilo prima dal consuntivo, poi potrai eliminarlo."); return false; }
      if (!confirm('Eliminare l\'acconto di ' + eur2(a.importo) + ' del ' + gg(a.data) + '?')) return false;
      var cc = JSON.parse(JSON.stringify(c)); cc.acconti = (cc.acconti || []).filter(function (x) { return x.id !== a.id; });
      return salva([cc]);
    } : null);
  }
  /* costi del cantiere riaddebitati al cliente nel conto (voce "a corpo" = imponibile + ricarico) */
  var consCosto = function (id) { return G.consuntivi.filter(function (k) { return (k.costi || []).indexOf(id) > -1; }); };
  var rifCosto = function (id) { return 'costo-' + id; };
  var importoRiaddebito = function (c, ric) { return r2(netto(c) * (1 + (ric || 0) / 100)); };
  var lavoroDa = function (o) { var r = byId(G.rapportini, o.rapportino_id), l = r && r.lavori.filter(function (x) { return x.id === o.lavoro_id; })[0]; return l ? { r: r, l: l } : null; };

  /* lavori scritti in modo un po' diverso ("posa pavimento gres" / "posa pavimenti gres"):
     si confrontano le radici delle parole, senza articoli e preposizioni */
  var VUOTE = { di: 1, del: 1, della: 1, dei: 1, delle: 1, in: 1, a: 1, al: 1, da: 1, e: 1, con: 1, per: 1, il: 1, la: 1, lo: 1, le: 1, gli: 1, i: 1, un: 1, una: 1, su: 1, x: 1 };
  var radici = function (t) { var o = {}; norm(t).replace(/[^a-z0-9 ]/g, ' ').split(' ').forEach(function (w) { if (w && !VUOTE[w]) o[w.length > 5 ? w.slice(0, 5) : w] = 1; }); return o; };
  var somiglianza = function (a, b) {
    var x = radici(a), y = radici(b), tutte = {}, comuni = 0;
    Object.keys(x).forEach(function (w) { tutte[w] = 1; if (y[w]) comuni++; }); Object.keys(y).forEach(function (w) { tutte[w] = 1; });
    var n = Object.keys(tutte).length; return n ? comuni / n : 0;
  };

  /* lavori di un cantiere raggruppati per descrizione e unità, giornate in ordine con il totale progressivo */
  function gruppiLavori(cid) {
    var gruppi = {};
    G.rapportini.filter(function (r) { return r.cantiere_id === cid; }).forEach(function (r) {
      r.lavori.forEach(function (l) {
        var k = chiaveLav(l), g = gruppi[k] || (gruppi[k] = { k: k, descrizione: l.descrizione, unita: l.unita, voci: [] });
        g.voci.push({ r: r, l: l, cons: consDi(l) });
      });
    });
    var lista = Object.keys(gruppi).map(function (k) {
      var g = gruppi[k], prog = 0;
      g.voci.sort(function (a, b) { return a.r.data.localeCompare(b.r.data); });
      g.voci.forEach(function (v) { prog += v.l.quantita || 0; v.prog = prog; });
      g.tot = prog;
      g.fatto = g.voci.reduce(function (s2, v) { return s2 + (v.cons.length ? v.l.quantita || 0 : 0); }, 0);
      g.da = g.voci.filter(function (v) { return !v.cons.length; });
      g.doppi = g.voci.filter(function (v) { return v.cons.length > 1; }).length;
      return g;
    }).sort(function (a, b) { return (b.da.length > 0) - (a.da.length > 0) || a.descrizione.localeCompare(b.descrizione, 'it'); });
    lista.forEach(function (g) {
      g.simile = lista.filter(function (x) { return x !== g && x.unita === g.unita && somiglianza(x.descrizione, g.descrizione) >= 0.6; })
        .sort(function (a, b) { return somiglianza(b.descrizione, g.descrizione) - somiglianza(a.descrizione, g.descrizione); })[0] || null;
    });
    return lista;
  }
  var barraCons = function (fatto, tot) { var p = tot > 0 ? Math.min(100, Math.round(fatto / tot * 100)) : 0; return '<span class="g-avanz" role="img" aria-label="' + p + '% consuntivato"><i style="width:' + p + '%"></i></span>'; };

  function vistaLavori(cid) {
    if (!cid) {
      var h0 = testa('Lavori svolti', 'Lavori.');
      var cc = G.cantieri.map(function (c) { return { c: c, x: perCantiere(c.id) }; }).filter(function (o) { return o.x.daConsuntivare || o.x.consuntivati; })
        .sort(function (a, b) { return b.x.daConsuntivare - a.x.daConsuntivare || a.c.nome.localeCompare(b.c.nome, 'it'); });
      var totDa = cc.reduce(function (n, o) { return n + o.x.daConsuntivare; }, 0), totDoppi = cc.reduce(function (n, o) { return n + o.x.doppi; }, 0);
      h0 += '<p class="g-sub muted">Le giornate di lavoro scritte nei rapportini, cantiere per cantiere: sommale e inseriscile in un consuntivo.</p>';
      if (cc.length) h0 += '<div class="g-lav-sum"><span class="' + (totDa ? 'is-da' : 'is-ok') + '"><b>' + totDa + '</b> ' + (totDa === 1 ? 'giornata da consuntivare' : 'giornate da consuntivare') + '</span>' +
        (totDoppi ? '<span class="is-doppio"><b>⚠ ' + totDoppi + '</b> in più consuntivi</span>' : '') + '</div>';
      h0 += cc.length ? '<ul class="g-list">' + cc.map(function (o) {
        var tot = o.x.daConsuntivare + o.x.consuntivati;
        return '<li><a class="g-item" href="#lavori/' + esc(o.c.id) + '"><span class="g-item-h"><b>' + esc(o.c.nome) + '</b>' +
          (o.x.daConsuntivare ? '<em class="g-st g-st--sospeso">' + o.x.daConsuntivare + ' da consuntivare</em>' : '<em class="g-st g-st--chiuso">Tutto consuntivato</em>') + '</span>' +
          barraCons(o.x.consuntivati, tot) +
          '<span class="g-item-s">' + esc(o.x.consuntivati + ' di ' + tot + ' giornate già in un consuntivo') + '</span>' +
          (o.x.doppi ? '<span class="g-gia is-doppio">⚠ ' + o.x.doppi + (o.x.doppi === 1 ? ' giornata è' : ' giornate sono') + ' in più consuntivi</span>' : '') + '</a></li>'; }).join('') + '</ul>'
        : vuoto('Nessun lavoro registrato', 'I lavori svolti si scrivono nei rapportini, con la quantità di ogni giornata.', '<a class="btn btn--flare" href="#rapportino">+ Rapportino</a>');
      main.innerHTML = h0; return;
    }
    var c = cantiere(cid); if (!c) { location.hash = '#lavori'; return; }
    var lista = gruppiLavori(cid);
    var nDa = lista.reduce(function (n, g) { return n + g.da.length; }, 0), nTot = lista.reduce(function (n, g) { return n + g.voci.length; }, 0);
    var nDoppi = lista.reduce(function (n, g) { return n + g.doppi; }, 0);
    if (filtroLavori === 'doppi' && !nDoppi) filtroLavori = 'da';
    var h = '<a class="g-back" href="#cantiere/' + esc(cid) + '">← ' + esc(c.nome) + '</a>' + testa('Lavori svolti', c.nome);
    h += '<p class="g-sub muted">Spunta le giornate da sommare: i lavori uguali (stessa descrizione e unità) diventano una sola voce del consuntivo, con le quantità cumulate.</p>';
    h += '<div class="g-seg" role="group" aria-label="Filtro">' + [['da', 'Da consuntivare (' + nDa + ')'], ['cons', 'Consuntivati (' + (nTot - nDa) + ')']]
      .concat(nDoppi ? [['doppi', '⚠ In più consuntivi (' + nDoppi + ')']] : []).concat([['tutti', 'Tutti']]).map(function (x) {
      return '<button type="button" data-fl="' + x[0] + '" aria-pressed="' + (x[0] === filtroLavori) + '"' + (x[0] === 'doppi' ? ' class="is-doppio"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>';
    if (filtroLavori === 'cons' || filtroLavori === 'tutti')
      h += '<p class="g-nota">Le giornate già consuntivate si possono inserire di nuovo in un conto: restano segnate in rosso e prima di inserirle ti viene chiesta conferma.</p>';
    var vis = lista.map(function (g) {
      var voci = g.voci.filter(function (v) { return filtroLavori === 'tutti' || (filtroLavori === 'da' ? !v.cons.length : filtroLavori === 'doppi' ? v.cons.length > 1 : v.cons.length); });
      return { g: g, voci: voci };
    }).filter(function (o) { return o.voci.length; });
    if (!vis.length) h += vuoto(filtroLavori === 'da' ? 'Niente da consuntivare' : 'Nessun lavoro qui', filtroLavori === 'da' ? 'Tutti i lavori di questo cantiere sono già in un consuntivo.' : 'Cambia filtro per vedere gli altri lavori.');
    var u = function (g, n) { return qty(n) + ' ' + umLabel(g.unita); };
    h += '<form id="cumulo">' + vis.map(function (o) {
      var g = o.g;
      return '<section class="g-box g-grp' + (g.doppi ? ' g-grp--doppio' : '') + '"><div class="g-grp-h"><label class="check"><input type="checkbox" data-grp="' + esc(g.k) + '"' + (g.da.length ? '' : ' disabled') +
        ' aria-label="Seleziona tutte le giornate da consuntivare: ' + esc(g.descrizione) + '"><b>' + esc(g.descrizione) + '</b></label>' +
        barraCons(g.fatto, g.tot) +
        '<span class="g-grp-t"><span>Da consuntivare <b>' + esc(u(g, g.tot - g.fatto)) + '</b></span><span>Consuntivato <b>' + esc(u(g, g.fatto)) + '</b></span><span>Totale <b>' + esc(u(g, g.tot)) + '</b></span></span>' +
        (g.simile ? '<p class="g-simile"><span>Sembra lo stesso lavoro di <b>«' + esc(g.simile.descrizione) + '»</b>: uniscili per sommarli insieme.</span>' +
          '<button class="btn" type="button" data-act="unisci" data-id="' + esc(cid) + '" data-k="' + esc(g.k) + '" data-into="' + esc(g.simile.k) + '">Unisci</button></p>' : '') + '</div>' +
        '<ul class="g-days">' + o.voci.map(function (v) {
          var n = v.cons.length;
          return '<li class="' + (n ? 'is-done' : '') + (n > 1 ? ' is-doppio' : '') + '"><label class="check"><input type="checkbox" name="sel" value="' + esc(v.r.id + '|' + v.l.id) + '" data-in="' + esc(g.k) + '" data-gia="' + n + '">' +
            '<span>' + esc(gg(v.r.data)) + '</span></label><span class="g-day-q"><b>' + esc(u(g, v.l.quantita || 0)) + '</b><small>tot. ' + esc(qty(v.prog)) + '</small></span>' +
            (n ? '<span class="g-gia">' + (n > 1 ? '⚠ In ' + n + ' consuntivi: ' : '✓ Già in ') + v.cons.map(function (id) { return '<a href="#consuntivo/' + esc(id) + '">«' + esc(titoloCons(id)) + '»</a>'; }).join(', ') + '</span>'
              : '<a class="g-link" href="#rapportino/' + esc(v.r.id) + '">apri</a>') + '</li>';
        }).join('') + '</ul>' +
        (lista.some(function (x) { return x !== g && x.unita === g.unita; }) && !g.simile ? '<button class="g-link g-unisci" type="button" data-act="unisci" data-id="' + esc(cid) + '" data-k="' + esc(g.k) + '">Unisci con un altro lavoro…</button>' : '') +
        '</section>';
    }).join('') + '</form>';
    h += '<div class="g-save g-cumula" id="barra-cumulo" hidden><span id="cumulo-info"></span><strong class="g-cumulo-warn" id="cumulo-warn" hidden></strong>' +
      '<button class="btn btn--flare" type="button" data-act="cumula" data-id="' + esc(cid) + '">Cumula nel consuntivo</button></div>';
    main.innerHTML = h;
  }
  function selezioneCumulo() {
    return $$('#cumulo input[name=sel]:checked').map(function (i) { var p = i.value.split('|'); var r = byId(G.rapportini, p[0]); return { r: r, l: r && r.lavori.filter(function (x) { return x.id === p[1]; })[0] }; })
      .filter(function (v) { return v.r && v.l; });
  }
  function aggiornaBarraCumulo() {
    var sel = selezioneCumulo(), bar = $('#barra-cumulo'); if (!bar) return;
    bar.hidden = !sel.length;
    var gruppi = {}; sel.forEach(function (v) { gruppi[chiaveLav(v.l)] = 1; });
    var gia = sel.filter(function (v) { return consDi(v.l).length; }).length, w = $('#cumulo-warn');
    $('#cumulo-info').textContent = sel.length + (sel.length === 1 ? ' giornata' : ' giornate') + ' → ' + Object.keys(gruppi).length + (Object.keys(gruppi).length === 1 ? ' voce' : ' voci');
    w.hidden = !gia; w.textContent = gia ? '⚠ ' + gia + (gia === 1 ? ' è già in un consuntivo' : ' sono già in un consuntivo') : '';
    bar.classList.toggle('is-doppio', !!gia);
    $$('#cumulo [data-grp]').forEach(function (g) {
      var tutte = $$('#cumulo input[data-in="' + g.dataset.grp.replace(/"/g, '\\"') + '"][data-gia="0"]');
      var n = tutte.filter(function (i) { return i.checked; }).length;
      g.checked = n > 0 && n === tutte.length; g.indeterminate = n > 0 && n < tutte.length;
    });
  }
  function cumula(cid) {
    var sel = selezioneCumulo(); if (!sel.length) return;
    var bozze = G.consuntivi.filter(function (k) { return k.cantiere_id === cid && k.stato !== 'definitivo'; });
    var gia = sel.filter(function (v) { return consDi(v.l).length; });
    var corpo = '';
    if (gia.length) corpo += '<div class="g-dup-alert" role="alert"><b>⚠ Attenzione: ' + gia.length + (gia.length === 1 ? ' giornata è GIÀ in un consuntivo' : ' giornate sono GIÀ in un consuntivo') + '</b>' +
      '<ul>' + gia.map(function (v) { return '<li><span>' + esc(gg(v.r.data) + ' · ' + v.l.descrizione + ' · ' + qty(v.l.quantita || 0) + ' ' + umLabel(v.l.unita)) + '</span><em>già in «' + esc(consDi(v.l).map(titoloCons).join('», «')) + '»</em></li>'; }).join('') + '</ul>' +
      '<p>Se le inserisci anche qui, quelle quantità finiscono in due conti e rischi di farle pagare due volte. Resteranno segnate in rosso.</p>' +
      '<label class="check"><input type="checkbox" name="doppio"> <span>Lo so: inseriscile comunque</span></label></div>';
    corpo += '<p>Le giornate scelte diventano voci del consuntivo, una per ogni lavoro, con le quantità sommate.</p>' +
      campo('Consuntivo', '<select name="dest">' + opzioni(bozze.map(function (k) { return [k.id, (k.titolo || 'Consuntivo') + ' · ' + gg(k.data)]; }), bozze.length ? bozze[0].id : '', '+ Nuovo consuntivo') + '</select>') +
      campo('Titolo (per un nuovo consuntivo)', inp('titolo', 'Consuntivo ' + (G.consuntivi.filter(function (k) { return k.cantiere_id === cid; }).length + 1) + ' · ' + nomeCantiere(cid)));
    dialogo('Cumula nel consuntivo', corpo, function (f) {
      if (gia.length && !f.elements.doppio.checked) throw new Error('Alcune giornate sono già in un consuntivo: per inserirle comunque spunta "Lo so: inseriscile comunque", oppure togli la spunta da quelle giornate.');
      var dest = f.elements.dest.value;
      var k = dest ? JSON.parse(JSON.stringify(byId(G.consuntivi, dest))) : { id: uid(), tipo: 'consuntivo', cantiere_id: cid, data: oggi(), stato: 'bozza', titolo: f.elements.titolo.value.trim() || 'Consuntivo', numero: '', righe: [], note: '' };
      /* una giornata non entra due volte nello stesso consuntivo */
      var nuove = sel.filter(function (v) { return consDi(v.l).indexOf(k.id) < 0; }), saltate = sel.length - nuove.length;
      if (!nuove.length) throw new Error('Queste giornate sono già tutte in questo consuntivo.');
      var prezzi = prezziNoti(cid);
      var toccati = {};
      nuove.forEach(function (v) {
        var key = chiaveLav(v.l);
        var riga = k.righe.filter(function (g) { return chiaveLav(g) === key; })[0];
        if (!riga) { riga = { id: uid(), descrizione: v.l.descrizione, unita: v.l.unita, quantita: 0, prezzo_unitario: prezzi[key] != null ? prezzi[key] : null, origini: [] }; k.righe.push(riga); }
        riga.quantita = r2((riga.quantita || 0) + (v.l.quantita || 0));
        riga.origini.push({ rapportino_id: v.r.id, lavoro_id: v.l.id });
        var rc = toccati[v.r.id] || (toccati[v.r.id] = JSON.parse(JSON.stringify(v.r)));
        rc.lavori.forEach(function (l) { if (l.id === v.l.id) segnaCons(l, k.id, true); });
      });
      return syncConto(k).then(function () { return salva([k].concat(Object.keys(toccati).map(function (i) { return toccati[i]; }))); })
        .then(function () { toast('Inserito nel consuntivo ✓' + (saltate ? ' (' + saltate + ' già presenti, saltate)' : '')); location.hash = '#consuntivo/' + k.id; });
    });
  }
  /* unisce due lavori scritti in modo diverso: tutte le giornate prendono la stessa descrizione */
  function unisci(cid, k, into) {
    var lista = gruppiLavori(cid), g = lista.filter(function (x) { return x.k === k; })[0]; if (!g) return;
    var altri = lista.filter(function (x) { return x !== g && x.unita === g.unita; })
      .sort(function (a, b) { return somiglianza(b.descrizione, g.descrizione) - somiglianza(a.descrizione, g.descrizione); });
    if (!altri.length) { alert('Non ci sono altri lavori con la stessa unità di misura da unire.'); return; }
    var scelto = altri.filter(function (x) { return x.k === into; })[0] || altri[0];
    var corpo = '<p>Le giornate di <b>«' + esc(g.descrizione) + '»</b> e del lavoro scelto avranno la stessa descrizione: da quel momento si sommano insieme.</p>' +
      campo('Unisci con', '<select name="into">' + altri.map(function (x) { return '<option value="' + esc(x.k) + '"' + (x === scelto ? ' selected' : '') + '>' + esc(x.descrizione + ' · ' + qty(x.tot) + ' ' + umLabel(x.unita) + (x === g.simile ? ' (simile)' : '')) + '</option>'; }).join('') + '</select>') +
      campo('Descrizione da usare', inp('desc', scelto.descrizione)) +
      (g.voci.some(function (v) { return v.cons.length; }) ? '<p class="muted">Nei consuntivi già fatti le voci restano con il nome che avevano.</p>' : '');
    dialogo('Unisci lavori', corpo, function (f) {
      var t = altri.filter(function (x) { return x.k === f.elements.into.value; })[0]; if (!t) throw new Error('Scegli il lavoro con cui unire.');
      var desc = f.elements.desc.value.trim() || t.descrizione, chiavi = [g.k, t.k], cambiati = [];
      G.rapportini.filter(function (r) { return r.cantiere_id === cid; }).forEach(function (r) {
        if (!r.lavori.some(function (l) { return chiavi.indexOf(chiaveLav(l)) > -1 && l.descrizione !== desc; })) return;
        var rc = JSON.parse(JSON.stringify(r));
        rc.lavori.forEach(function (l) { if (chiavi.indexOf(chiaveLav(l)) > -1) l.descrizione = desc; });
        cambiati.push(rc);
      });
      return (cambiati.length ? salva(cambiati) : Promise.resolve()).then(function () { toast('Lavori uniti ✓'); });
    });
    var f = $('#g-dlg-f');
    f.elements.into.onchange = function () { var t = altri.filter(function (x) { return x.k === f.elements.into.value; })[0]; if (t) f.elements.desc.value = t.descrizione; };
  }
  /* prezzi unitari già usati: consuntivi precedenti, poi voci del preventivo collegato */
  var vociPrev = {};
  function prezziNoti(cid) {
    var p = {};
    var c = cantiere(cid), voci = c && vociPrev[c.preventivo_id];
    (voci || []).forEach(function (v) { if (v.prezzo_unitario != null) p[norm(v.descrizione) + '|' + (v.unita || '')] = v.prezzo_unitario; });
    G.consuntivi.filter(function (k) { return k.cantiere_id === cid; }).forEach(function (k) { k.righe.forEach(function (g) { if (g.prezzo_unitario != null) p[chiaveLav(g)] = g.prezzo_unitario; }); });
    return p;
  }
  function caricaVociPreventivo(cid) {
    var c = cantiere(cid); if (!c || !c.preventivo_id || vociPrev[c.preventivo_id]) return Promise.resolve(c && vociPrev[c.preventivo_id]);
    return window.Api('GET', '/api/documenti?id=' + encodeURIComponent(c.preventivo_id)).then(function (j) { vociPrev[c.preventivo_id] = (j.documento.voci || []).filter(function (v) { return v.descrizione; }); return vociPrev[c.preventivo_id]; }).catch(function () { return []; });
  }

  /* ================= CONSUNTIVO =================
     Il consuntivo è un conto lavori dell'editor dei preventivi (stesse impostazioni:
     IVA, sconto, oneri, condizioni, acconti, dettagli, foto, PDF) salvato nell'archivio.
     Qui restano solo il collegamento ai rapportini e le quantità cumulate. */
  var consBozza = null, tolteChiavi = [];
  /* porta nel conto le quantità cumulate: aggiorna le righe uguali, aggiunge le nuove,
     toglie quelle rimosse; il resto del conto (prezzi, IVA, condizioni…) non si tocca */
  function syncConto(k, togli) {
    togli = togli || [];
    var c = cantiere(k.cantiere_id) || {}, cl = byId(clienti, c.cliente_id) || { nome: c.cliente_nome || '' };
    var prima = k.conto_id ? window.Api('GET', '/api/documenti?id=' + encodeURIComponent(k.conto_id)).then(function (j) { return j.documento; }).catch(function () { return null; }) : Promise.resolve(null);
    return prima.then(function (d) {
      if (!d) d = { tipo: 'conto', data: oggi(), mostra_prezzi: true, condizioni: [], acconti: [], voci: [], oggetto: k.titolo || c.nome, cantiere: c.indirizzo || c.nome,
        cliente: { nome: cl.nome || '', indirizzo: cl.indirizzo || '', codice_fiscale_piva: cl.codice_fiscale_piva || '', telefono: cl.telefono || '' }, cliente_id: cl.id || '' };
      var chiaveV = function (v) { return norm(v.descrizione) + '|' + (v.unita || ''); };
      d.voci = (d.voci || []).filter(function (v) { return togli.indexOf(v.rif || chiaveV(v)) < 0; });
      k.righe.forEach(function (g) {
        /* prima per collegamento (rif = id della riga), poi per descrizione e unità */
        var v = d.voci.filter(function (x) { return x.rif === g.id; })[0] || d.voci.filter(function (x) { return !x.rif && chiaveV(x) === chiaveLav(g); })[0];
        if (v) { v.quantita = g.quantita; v.rif = g.id; }
        else d.voci.push({ descrizione: g.descrizione, dettaglio: '', unita: g.unita, quantita: g.quantita, prezzo_unitario: g.prezzo_unitario, importo: null, rif: g.id });
      });
      /* costi del cantiere riaddebitati: una voce "a corpo" per costo, collegata con rif = costo-ID.
         Si tolgono quelli non più scelti; per quelli già presenti si aggiorna solo l'importo (descrizione modificabile nell'editor). */
      var costiScelti = (k.costi || []).map(function (id) { return costoDa(id); }).filter(Boolean);
      var rifScelti = costiScelti.map(function (x) { return rifCosto(x.id); });
      d.voci = d.voci.filter(function (v) { return !(v.rif && v.rif.indexOf('costo-') === 0) || rifScelti.indexOf(v.rif) > -1; });
      costiScelti.forEach(function (x) {
        var imp = importoRiaddebito(x, k.ricarico), v = d.voci.filter(function (y) { return y.rif === rifCosto(x.id); })[0];
        if (v) { v.importo = imp; v.quantita = null; v.prezzo_unitario = null; }
        else d.voci.push({ descrizione: x.descrizione + (x.fornitore ? ' (' + x.fornitore + ')' : ''), dettaglio: '', unita: 'a corpo', quantita: null, prezzo_unitario: null, importo: imp, rif: rifCosto(x.id) });
      });
      /* acconti: quelli del cantiere scelti nel consuntivo (collegati con rif), più quelli scritti a mano nell'editor */
      var scelti = (k.acconti || []).map(function (aid) { return ((c.acconti || []).filter(function (a) { return a.id === aid; }))[0]; }).filter(Boolean);
      d.acconti = (d.acconti || []).filter(function (a) { return !a.rif; })
        .concat(scelti.map(function (a) { return { descrizione: descrAcconto(a), data: a.data, importo: a.importo, rif: a.id }; }));
      d.tipo = 'conto'; d.consuntivo_id = k.id;
      return window.Api('POST', '/api/documenti', d);
    }).then(function (j) {
      k.conto_id = j.documento.id;
      var i = documenti.findIndex(function (x) { return x.id === j.documento.id; });
      if (i > -1) documenti[i] = j.documento; else documenti.push(j.documento);
      return j.documento;
    });
  }
  function vistaConsuntivo(id) {
    var k = byId(G.consuntivi, id);
    if (!k) { main.innerHTML = vuoto('Consuntivo non trovato', 'Forse è stato eliminato.', '<a class="btn" href="#cantieri">Cantieri</a>'); return; }
    consBozza = JSON.parse(JSON.stringify(k)); tolteChiavi = []; rimossiOrigini = [];
    disegnaConsuntivo();
  }
  function disegnaConsuntivo() {
    var k = consBozza, c = cantiere(k.cantiere_id), d = k.conto_id && byId(documenti, k.conto_id);
    var h = '<a class="g-back" href="#cantiere/' + esc(k.cantiere_id) + '/consuntivi">← ' + esc(c ? c.nome : 'Cantiere') + '</a>';
    h += testa('Consuntivo · conto lavori', k.titolo || 'Consuntivo');
    h += '<section class="g-box g-editor-cta"><div><b>Editor del conto</b><p class="muted">Prezzi, IVA, sconto, oneri, condizioni, acconti, dettagli delle righe, foto e PDF: è lo stesso editor dei preventivi. Il conto è già salvato nell\'archivio.</p></div>' +
      '<button class="btn btn--flare" type="button" data-act="apri-editor">Apri nell\'editor →</button>' +
      (d ? '<div class="g-cons-tot"><span><small>Imponibile</small><b>' + esc(eur(d.imponibile)) + '</b></span><span><small>Totale con IVA</small><b>' + esc(eur(d.totale)) + '</b></span></div>' : '') + '</section>';
    var altrove = function (g) { return g.origini.map(function (o) { var v = lavoroDa(o); return v ? consDi(v.l).filter(function (x) { return x !== k.id; }) : []; })
      .filter(function (x) { return x.length; }); };
    var doppie = k.righe.reduce(function (n, g) { return n + altrove(g).length; }, 0);
    if (doppie) h += '<div class="g-dup-alert" role="alert"><b>⚠ ' + doppie + (doppie === 1 ? ' giornata di questo conto è già fatturata' : ' giornate di questo conto sono già fatturate') + ' in un altro consuntivo</b>' +
      '<p>Le voci segnate in rosso qui sotto contano quantità già inserite altrove. Se non è voluto, toglile con ×.</p></div>';
    h += '<form id="cons" class="g-form" novalidate><section class="g-box"><div class="g-sec"><h2 class="g-h3">Quantità dai rapportini</h2><small class="muted">si aggiornano nel conto</small></div>';
    h += k.righe.length ? '<ul class="g-cons-ro">' + k.righe.map(function (g, i) {
      var alt = altrove(g), titoli = {}; alt.forEach(function (x) { x.forEach(function (id) { titoli[titoloCons(id)] = 1; }); });
      return '<li' + (alt.length ? ' class="is-doppio"' : '') + '><div><b>' + esc(g.descrizione) + '</b>' +
        (alt.length ? '<span class="g-gia">⚠ ' + alt.length + (alt.length === 1 ? ' giornata è' : ' giornate sono') + ' anche in «' + esc(Object.keys(titoli).join('», «')) + '»</span>' : '') + '<small class="muted">' + esc(g.origini.length ? 'Da ' + g.origini.length + (g.origini.length === 1 ? ' giornata' : ' giornate') + ': ' +
        g.origini.map(function (o) { var r = byId(G.rapportini, o.rapportino_id); return r ? gg(r.data) : '?'; }).join(', ') : 'Riga aggiunta a mano') + '</small></div>' +
        '<strong>' + esc(qty(g.quantita) + ' ' + umLabel(g.unita)) + '</strong><button type="button" class="del" data-del-g="' + i + '" aria-label="Togli la voce: i lavori tornano da consuntivare">×</button></li>';
    }).join('') + '</ul>' : '<p class="muted">Nessun lavoro dai rapportini. Aggiungili dalla pagina <a href="#lavori/' + esc(k.cantiere_id) + '">Lavori</a>, oppure scrivi le righe direttamente nell\'editor.</p>';
    h += '</section>';
    var costiC = tuttiCosti().filter(function (x) { return x.cantiere_id === k.cantiere_id; }).sort(function (a, b) { return a.data.localeCompare(b.data); }), sceltiC = k.costi || [];
    h += '<section class="g-box"><div class="g-sec"><h2 class="g-h3">Costi da riaddebitare</h2><a class="g-link" href="#costi">Costi</a></div>';
    if (costiC.length) {
      var totCo = costiC.filter(function (x) { return sceltiC.indexOf(x.id) > -1; }).reduce(function (n, x) { return n + importoRiaddebito(x, k.ricarico); }, 0);
      h += '<p class="muted" style="margin:0 0 8px">Spunta i costi del cantiere da far pagare al cliente (materiali, noli, costi dei rapportini…): entrano nel conto come voci "a corpo", all\'imponibile più l\'eventuale ricarico.</p>' +
        '<label class="field g-ricarico"><span>Ricarico sui costi %</span><input name="ricarico" inputmode="decimal" value="' + esc(k.ricarico ? decimale(k.ricarico) : '') + '" placeholder="0"></label>' +
        '<ul class="g-days g-acc">' + costiC.map(function (x) {
          var altri = consCosto(x.id).filter(function (y) { return y.id !== k.id; }), dentro = sceltiC.indexOf(x.id) > -1;
          return '<li class="' + (altri.length ? 'is-done' : '') + (altri.length && dentro ? ' is-doppio' : '') + '"><label class="check"><input type="checkbox" name="costo" value="' + esc(x.id) + '" data-gia="' + altri.length + '"' + (dentro ? ' checked' : '') + '>' +
            '<span>' + esc(x.descrizione + (x.fornitore ? ' · ' + x.fornitore : '')) + '<small class="muted" style="display:block">' + esc(gg(x.data) + ' · ' + speseLabel(x.categoria) + (x.rapportino_id ? ' · dal rapportino' : '') + (x.iva ? ' · ' + ivaLabel(x) + ', imponibile ' + eur2(netto(x)) : '')) + '</small></span></label>' +
            '<b>' + esc(eur2(importoRiaddebito(x, k.ricarico))) + '</b>' +
            (altri.length ? '<span class="g-gia">' + (dentro ? '⚠ Riaddebitato due volte: è anche in ' : 'Già riaddebitato in ') + esc(altri.map(function (y) { return '«' + (y.titolo || 'Consuntivo') + '»'; }).join(', ')) + '</span>' : '') + '</li>';
        }).join('') + '</ul>' + (totCo ? '<p class="g-acc-tot">Costi nel conto: <b>' + esc(eur2(totCo)) + '</b> (imponibile' + (k.ricarico ? ' + ' + decimale(k.ricarico) + '% di ricarico' : '') + ', IVA del conto a parte)</p>' : '');
    } else h += '<p class="muted" style="margin:0">Nessun costo registrato su questo cantiere. <a href="#costi/nuovo?c=' + esc(k.cantiere_id) + '">Registra un costo →</a></p>';
    h += '</section>';
    var accC = accontiDi(k.cantiere_id), sceltiA = k.acconti || [];
    h += '<section class="g-box"><div class="g-sec"><h2 class="g-h3">Acconti da scalare</h2><a class="g-link" href="#cantiere/' + esc(k.cantiere_id) + '/acconti">Gestisci</a></div>';
    if (accC.length) {
      var totSc = accC.filter(function (a) { return sceltiA.indexOf(a.id) > -1; }).reduce(function (n, a) { return n + a.importo; }, 0);
      h += '<p class="muted" style="margin:0 0 8px">Spunta gli acconti già pagati dal cliente: nel conto e nel PDF vengono scalati dal totale.</p><ul class="g-days g-acc">' + accC.map(function (a) {
        var altri = consAcconto(a.id).filter(function (x) { return x.id !== k.id; }), dentro = sceltiA.indexOf(a.id) > -1;
        return '<li class="' + (altri.length ? 'is-done' : '') + (altri.length && dentro ? ' is-doppio' : '') + '"><label class="check"><input type="checkbox" name="acc" value="' + esc(a.id) + '" data-gia="' + altri.length + '"' + (dentro ? ' checked' : '') + '>' +
          '<span>' + esc(gg(a.data) + (a.metodo ? ' · ' + metodoLabel(a.metodo) : '')) + '</span></label><b>' + esc(eur2(a.importo)) + '</b>' +
          (altri.length ? '<span class="g-gia">' + (dentro ? '⚠ Scalato due volte: è anche in ' : 'Già scalato in ') + esc(altri.map(function (x) { return '«' + (x.titolo || 'Consuntivo') + '»'; }).join(', ')) + '</span>' : '') + '</li>';
      }).join('') + '</ul>' + (totSc ? '<p class="g-acc-tot">Acconti scalati: <b>' + esc(eur2(totSc)) + '</b>' + (d && d.totale > 0 ? ' · resta da saldare circa <b>' + esc(eur2(d.totale - totSc)) + '</b> (IVA compresa)' : '') + '</p>' : '');
    } else h += '<p class="muted" style="margin:0">Nessun acconto registrato per questo cantiere. <a href="#cantiere/' + esc(k.cantiere_id) + '/acconti">Registra un acconto →</a></p>';
    h += '</section><section class="g-box">' + campo('Titolo (per riconoscerlo nel gestionale)', inp('titolo', k.titolo)) +
      '<label class="check"><input type="checkbox" name="definitivo"' + (k.stato === 'definitivo' ? ' checked' : '') + '> Consuntivo definitivo (approvato)</label></section>';
    h += '<div class="g-save"><button class="btn btn--ink" type="submit">Salva</button><button class="btn btn--flare" type="button" data-act="apri-editor">Apri nell\'editor</button><button class="btn danger" type="button" data-act="elimina-cons">Elimina</button></div></form>';
    main.innerHTML = h;
  }
  function leggiConsuntivo() {
    var f = $('#cons'); if (!f) return;
    consBozza.titolo = f.elements.titolo.value.trim(); consBozza.stato = f.elements.definitivo.checked ? 'definitivo' : 'bozza';
    consBozza.acconti = $$('input[name=acc]:checked', f).map(function (i) { return i.value; });
    consBozza.costi = $$('input[name=costo]:checked', f).map(function (i) { return i.value; });
    if (f.elements.ricarico) consBozza.ricarico = parseNum(f.elements.ricarico.value) || 0;
  }
  /* rapportini da aggiornare quando cambiano le origini del consuntivo */
  function liberaOrigini(origini, kid) {
    var toccati = {};
    origini.forEach(function (o) {
      var r = toccati[o.rapportino_id] || byId(G.rapportini, o.rapportino_id); if (!r) return;
      r = toccati[o.rapportino_id] = toccati[o.rapportino_id] || JSON.parse(JSON.stringify(r));
      r.lavori.forEach(function (l) { if (l.id === o.lavoro_id) segnaCons(l, kid, false); });
    });
    return Object.keys(toccati).map(function (i) { return toccati[i]; });
  }
  var rimossiOrigini = [];


  /* ================= COSTI =================
     Costi dell'impresa con documenti allegati (fatture, cassa edile, F24…).
     Un costo può essere legato a un cantiere oppure no (costo generale). */
  var filtroCosti = 'tutti', cantiereCosti = '', meseCosti = 'tutti', cercaCosti = '';
  /* I costi scritti nei rapportini (generatore, noli, materiale comprato in giornata…) sono costi del cantiere
     come quelli della sezione Costi: compaiono negli stessi elenchi (segnate "Dal rapportino", si modificano dal rapportino)
     e si possono riaddebitare nel consuntivo. Nei conti del gestionale erano già contate una volta sola. */
  var speseRapportini = function () {
    var l = [];
    G.rapportini.forEach(function (r) { r.spese.forEach(function (s2, i) {
      l.push({ id: s2.id || ('r-' + r.id + '-' + i), rapportino_id: r.id, data: r.data, cantiere_id: r.cantiere_id, categoria: s2.categoria, descrizione: s2.descrizione || speseLabel(s2.categoria),
        fornitore: '', importo: s2.importo, iva: s2.iva, pagato: true, allegati: [], aggiornato: r.aggiornato });
    }); });
    return l;
  };
  var tuttiCosti = function () { return G.costi.concat(speseRapportini()); };
  var costoDa = function (id) { return byId(G.costi, id) || speseRapportini().filter(function (x) { return x.id === id; })[0] || null; };
  var mesiCosti = function () {
    var m = {}; m[oggi().slice(0, 7)] = 1; tuttiCosti().forEach(function (c) { m[c.data.slice(0, 7)] = 1; });
    return Object.keys(m).sort().reverse();
  };
  var nomeMese = function (k) { return new Date(k + '-15').toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }); };
  var kb = function (n) { return n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; };
  function vistaCosti() {
    var l = tuttiCosti().filter(function (c) {
      if (meseCosti !== 'tutti' && c.data.slice(0, 7) !== meseCosti) return false;
      if (filtroCosti === 'generali' && c.cantiere_id) return false;
      if (filtroCosti === 'cantiere' && !c.cantiere_id) return false;
      if (filtroCosti === 'rapportini' && !c.rapportino_id) return false;
      if (cercaCosti && norm(c.descrizione + ' ' + (c.fornitore || '') + ' ' + speseLabel(c.categoria) + ' ' + (c.cantiere_id ? nomeCantiere(c.cantiere_id) : '')).indexOf(norm(cercaCosti)) < 0) return false;
      if (cantiereCosti && c.cantiere_id !== cantiereCosti) return false;
      return true;
    }).sort(function (a, b) { return b.data.localeCompare(a.data) || (b.aggiornato || '').localeCompare(a.aggiornato || ''); });
    var tot = l.reduce(function (s, c) { return s + c.importo; }, 0);
    var gen = l.filter(function (c) { return !c.cantiere_id; }).reduce(function (s, c) { return s + c.importo; }, 0);
    var doc = l.reduce(function (s, c) { return s + c.allegati.length; }, 0), senzaDoc = l.filter(function (c) { return !c.allegati.length && !c.rapportino_id; }).length;
    var daRap = l.filter(function (c) { return c.rapportino_id; }).length;
    var h = testa('Costi dell\'impresa', 'Costi.', '<button class="btn btn--flare" type="button" data-act="nuovo-costo">+ Nuovo</button>');
    h += '<div class="g-seg" role="group" aria-label="Tipo di costo">' + [['tutti', 'Tutti'], ['generali', 'Generali (senza cantiere)'], ['cantiere', 'Sui cantieri'], ['rapportini', 'Dai rapportini']].map(function (x) {
      return '<button type="button" data-fk="' + x[0] + '" aria-pressed="' + (x[0] === filtroCosti) + '">' + x[1] + '</button>'; }).join('') + '</div>';
    h += '<div class="g-filtri"><label class="field g-cerca"><span>Cerca</span><input type="search" id="costi-q" value="' + esc(cercaCosti) + '" placeholder="es. generatore, Biosquadra" autocomplete="off"></label><label class="field"><span>Mese</span><select id="costi-mese">' + opzioni([['tutti', 'Tutti i mesi']].concat(mesiCosti().map(function (k) { return [k, nomeMese(k)]; })), meseCosti) + '</select></label>' +
      '<label class="field"><span>Cantiere</span><select id="costi-cant">' + opzioni(G.cantieri.map(function (c) { return [c.id, c.nome]; }), cantiereCosti, 'Tutti') + '</select></label></div>';
    h += '<div class="g-kpis">' +
      kpi(eur(tot), 'Totale', 'Somma dei costi mostrati qui sotto (IVA inclusa), compresi i costi scritti nei rapportini.', esc(l.length + (l.length === 1 ? ' costo' : ' costi') + (daRap ? ' · ' + daRap + ' dai rapportini' : ''))) +
      kpi(eur(gen), 'Costi generali', 'Costi non legati a un cantiere: cassa edile, contributi, assicurazioni, utenze, commercialista…') +
      kpi(eur(tot - gen), 'Sui cantieri', 'Costi attribuiti a un cantiere: entrano nei suoi costi e nel suo margine.') +
      kpi(String(doc), 'Documenti allegati', 'Fatture, ricevute e moduli caricati con i costi.', senzaDoc ? esc(senzaDoc + ' costi senza documento') : '', senzaDoc ? 'warn' : 'ok') + '</div>';
    h += l.length ? '<ul class="g-list g-costi">' + l.map(rigaCosto).join('') + '</ul>'
      : vuoto('Nessun costo qui', 'Registra i costi dell\'impresa: anche quelli senza cantiere, come cassa edile o assicurazioni. Puoi allegare la fattura o il documento.', '<button class="btn btn--flare" type="button" data-act="nuovo-costo">+ Nuovo costo</button>');
    main.innerHTML = h;
  }
  function rigaCosto(c) {
    if (c.rapportino_id) return '<li><a class="g-item" href="#rapportino/' + esc(c.rapportino_id) + '">' +
      '<span class="g-item-h"><b>' + esc(c.descrizione) + '</b><em class="g-imp-c">' + esc(eur(c.importo)) + '</em></span>' +
      '<span class="g-item-s">' + esc(gg(c.data) + ' · ' + speseLabel(c.categoria) + (c.iva ? ' · ' + ivaLabel(c) + ', imponibile ' + eur(netto(c)) : c.iva === 0 ? ' · senza IVA' : '')) + '</span>' +
      '<span class="g-costo-m"><em class="g-st">' + esc(nomeCantiere(c.cantiere_id)) + '</em><em class="g-st g-st--rap">Dal rapportino</em>' +
      (consCosto(c.id).length ? '<em class="g-st' + (consCosto(c.id).length > 1 ? ' g-st--doppio' : '') + '">' + (consCosto(c.id).length > 1 ? '⚠ In ' + consCosto(c.id).length + ' conti' : 'Nel conto «' + esc(consCosto(c.id)[0].titolo || 'Consuntivo') + '»') + '</em>' : '') +
      '</span></a></li>';
    return '<li><button type="button" class="g-item" data-act="modifica-costo" data-id="' + esc(c.id) + '">' +
      '<span class="g-item-h"><b>' + esc(c.descrizione) + '</b><em class="g-imp-c">' + esc(eur(c.importo)) + '</em></span>' +
      '<span class="g-item-s">' + esc(gg(c.data) + ' · ' + speseLabel(c.categoria) + (c.fornitore ? ' · ' + c.fornitore : '') + (c.iva ? ' · ' + ivaLabel(c) + ', imponibile ' + eur(netto(c)) : c.iva === 0 ? ' · senza IVA' : '')) + '</span>' +
      '<span class="g-costo-m"><em class="g-st ' + (c.cantiere_id ? '' : 'g-st--chiuso') + '">' + esc(c.cantiere_id ? nomeCantiere(c.cantiere_id) : 'Costo generale') + '</em>' +
      (c.pagato ? '' : '<em class="g-st g-st--sospeso">Da pagare</em>') +
      (consCosto(c.id).length ? '<em class="g-st' + (consCosto(c.id).length > 1 ? ' g-st--doppio' : '') + '">' + (consCosto(c.id).length > 1 ? '⚠ In ' + consCosto(c.id).length + ' conti' : 'Nel conto «' + esc(consCosto(c.id)[0].titolo || 'Consuntivo') + '»') + '</em>' : '') +
      (c.allegati.length ? '<em class="g-doc">📎 ' + c.allegati.length + (c.allegati.length === 1 ? ' documento' : ' documenti') + '</em>' : '<em class="g-doc g-doc--no">Nessun documento</em>') + '</span></button></li>';
  }
  /* foto grandi: ridotte nel browser prima di caricarle */
  function leggiFile(f) {
    return new Promise(function (ok, ko) {
      var r = new FileReader();
      r.onerror = function () { ko(new Error('Impossibile leggere ' + f.name)); };
      r.onload = function () {
        var url = r.result;
        if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 900000) return ok({ nome: f.name, tipo: f.type, dati: url });
        var img = new Image();
        img.onload = function () {
          var k = Math.min(1, 2000 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
          cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          ok({ nome: f.name.replace(/\.\w+$/, '') + '.jpg', tipo: 'image/jpeg', dati: cv.toDataURL('image/jpeg', .82) });
        };
        img.onerror = function () { ok({ nome: f.name, tipo: f.type, dati: url }); };
        img.src = url;
      };
      r.readAsDataURL(f);
    });
  }
  var fornitori = function () { var o = {}; G.costi.forEach(function (c) { if (c.fornitore) o[c.fornitore] = 1; }); return Object.keys(o).sort(); };
  var ivaFornitore = function (nome) { var l = G.costi.filter(function (c) { return c.iva != null && norm(c.fornitore) === norm(nome); }).sort(function (a, b) { return b.data.localeCompare(a.data); }); return l.length ? l[0].iva : null; };
  function modificaCosto(id, cid) {
    var c = id ? JSON.parse(JSON.stringify(byId(G.costi, id))) : { data: oggi(), categoria: cid ? 'materiale' : 'cassa_edile', cantiere_id: cid || '', pagato: true, allegati: [] };
    var rimossi = [];
    var corpo = '<div class="grid grid-2">' + campo('Importo € *', inp('importo', decimale(c.importo), 'inputmode="decimal" required placeholder="0,00"')) + campo('Data', inp('data', c.data, 'type="date"')) + '</div>' +
      campo('Descrizione *', inp('descrizione', c.descrizione, 'required placeholder="Es. Cassa edile novembre, fattura colla…"')) +
      '<div class="grid grid-2">' + campo('Categoria', '<select name="categoria">' + opzioni(CATEGORIE, c.categoria) + '</select>') + campo('Fornitore / ente', inp('fornitore', c.fornitore, 'placeholder="Es. Cassa Edile Bari" list="g-fornitori"') +
        '<datalist id="g-fornitori">' + fornitori().map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>') + '</div>' +
      campo('IVA (importo IVA inclusa)', selIva('iva', c.iva)) +
      campo('Cantiere', '<select name="cantiere_id">' + opzioni(G.cantieri.slice().sort(function (a, b) { return a.nome.localeCompare(b.nome, 'it'); }).map(function (x) { return [x.id, x.nome + (x.stato === 'chiuso' ? ' (chiuso)' : '')]; }), c.cantiere_id || '', '— Nessuno: costo generale —') + '</select>') +
      '<label class="check"><input type="checkbox" name="pagato"' + (c.pagato !== false ? ' checked' : '') + '> Già pagato</label>' +
      '<div class="field"><span>Documenti (PDF o foto, max 3 MB l\'uno)</span><ul class="g-allegati" id="g-alleg"></ul>' +
      '<label class="btn g-add g-file">📎 Allega documenti<input type="file" name="file" accept="application/pdf,image/*" multiple class="visually-hidden"></label><small class="muted" id="g-file-info"></small></div>' +
      campo('Note', '<textarea name="note">' + esc(c.note || '') + '</textarea>');
    var nuovi = [];
    dialogo(id ? 'Modifica costo' : 'Nuovo costo', corpo, function (f) {
      var v = function (k) { return f.elements[k].value.trim(); };
      var importo = parseNum(v('importo'));
      if (!importo) throw new Error('Scrivi l\'importo, per esempio 350,00.');
      if (!v('descrizione')) throw new Error('Scrivi una descrizione del costo.');
      var rec = Object.assign({}, c, { tipo: 'costo', importo: importo, iva: ivaVal(f.elements.iva.value), data: v('data') || oggi(), descrizione: v('descrizione'), categoria: v('categoria'), fornitore: v('fornitore'),
        cantiere_id: v('cantiere_id'), pagato: f.elements.pagato.checked, note: v('note') });
      rec.allegati = c.allegati.filter(function (a) { return rimossi.indexOf(a.id) < 0; });
      if (!rec.id) rec.id = uid();
      $('#g-file-info').textContent = nuovi.length ? 'Caricamento dei documenti…' : '';
      /* prima i file (servono gli id), poi il costo con l'elenco aggiornato */
      return nuovi.reduce(function (p, n) {
        return p.then(function () { return window.Api('POST', '/api/allegati', { costo_id: rec.id, nome: n.nome, tipo: n.tipo, dati: n.dati }).then(function (j) { rec.allegati.push(j.allegato); }); });
      }, Promise.resolve())
        .then(function () { return Promise.all(rimossi.map(function (aid) { return window.Api('DELETE', '/api/allegati?id=' + encodeURIComponent(aid)); })); })
        .then(function () { return salva([rec]); })
        .then(function () { toast('Costo salvato ✓'); });
    }, id ? function () {
      if (consCosto(c.id).length) { alert('Questo costo è nel conto «' + (consCosto(c.id)[0].titolo || 'Consuntivo') + '». Toglilo prima dal consuntivo, poi potrai eliminarlo.'); return false; }
      if (!confirm('Eliminare il costo "' + c.descrizione + '"' + (c.allegati.length ? ' e i suoi documenti' : '') + '?')) return false;
      return salva([], [id]).then(function () { toast('Costo eliminato'); });
    } : null);
    var f = $('#g-dlg-f'), ul = $('#g-alleg');
    /* fornitore già usato: propone la stessa IVA dell'ultima volta */
    f.elements.fornitore.addEventListener('change', function () {
      if (f.elements.iva.value !== '') return;
      var u = ivaFornitore(f.elements.fornitore.value); if (u != null) f.elements.iva.value = String(u);
    });
    function elencoAllegati() {
      var vis = c.allegati.filter(function (a) { return rimossi.indexOf(a.id) < 0; });
      ul.innerHTML = vis.map(function (a) {
        return '<li><a href="/api/allegati?id=' + esc(a.id) + '" target="_blank" rel="noopener">' + (a.tipo === 'application/pdf' ? '📄 ' : '🖼️ ') + esc(a.nome) + '</a><small>' + esc(kb(a.dimensione)) + '</small>' +
          '<button type="button" class="del" data-rimuovi="' + esc(a.id) + '" aria-label="Togli ' + esc(a.nome) + '">×</button></li>'; }).join('') +
        nuovi.map(function (n, i) { return '<li class="is-new"><span>' + (n.tipo === 'application/pdf' ? '📄 ' : '🖼️ ') + esc(n.nome) + '</span><small>da caricare · ' + esc(kb(n.dati.length * .75)) + '</small>' +
          '<button type="button" class="del" data-togli="' + i + '" aria-label="Togli ' + esc(n.nome) + '">×</button></li>'; }).join('');
    }
    elencoAllegati();
    ul.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.rimuovi) rimossi.push(b.dataset.rimuovi);
      if (b.dataset.togli != null) nuovi.splice(+b.dataset.togli, 1);
      elencoAllegati();
    });
    f.elements.file.addEventListener('change', function () {
      var files = Array.prototype.slice.call(this.files), info = $('#g-file-info'); this.value = '';
      Promise.all(files.map(leggiFile)).then(function (l) {
        var grandi = l.filter(function (n) { return n.dati.length * .75 > 3 * 1048576; });
        l.filter(function (n) { return grandi.indexOf(n) < 0; }).forEach(function (n) { nuovi.push(n); });
        info.textContent = grandi.length ? grandi.map(function (n) { return n.nome; }).join(', ') + ': troppo grande (max 3 MB).' : '';
        elencoAllegati();
      }).catch(function (e) { info.textContent = e.message; });
    });
  }

  /* ================= OPERAI ================= */
  /* ================= OPERAI ================= */
  var meseOperai = oggi().slice(0, 7);
  var spostaMese = function (m, d) { var x = new Date(m + '-15T12:00:00'); x.setMonth(x.getMonth() + d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); };
  /* ore di un mese per operaio: totale, giorni lavorati (un giorno conta una volta anche su più cantieri), ore per cantiere */
  function oreMese(m) {
    var o = {};
    G.rapportini.forEach(function (r) {
      if (r.data.slice(0, 7) !== m) return;
      r.ore.forEach(function (x) {
        var a = o[x.operaio_id] || (o[x.operaio_id] = { ore: 0, giorni: {}, perCant: {} });
        a.ore += x.ore; a.giorni[r.data] = 1; a.perCant[r.cantiere_id] = (a.perCant[r.cantiere_id] || 0) + x.ore;
      });
    });
    return o;
  }
  var righeMese = function (m) {
    var o = oreMese(m);
    return G.operai.filter(function (op) { return o[op.id] || op.attivo; }).map(function (op) {
      var a = o[op.id] || { ore: 0, giorni: {}, perCant: {} };
      return { op: op, ore: a.ore, giorni: Object.keys(a.giorni).length, costo: op.costo_orario != null ? a.ore * op.costo_orario : null,
        cant: Object.keys(a.perCant).map(function (c) { return { nome: nomeCantiere(c), ore: a.perCant[c] }; }).sort(function (x, y) { return y.ore - x.ore; }) };
    }).sort(function (x, y) { return y.ore - x.ore || x.op.nome.localeCompare(y.op.nome, 'it'); });
  };
  function vistaOperai() {
    var h = testa('Squadra', 'Operai.', '<button class="btn btn--flare" type="button" data-act="nuovo-operaio">+ Nuovo</button>');
    var senza = G.operai.filter(function (o) { return o.attivo && o.costo_orario == null; }).length;
    if (senza) h += '<p class="alert">' + senza + (senza === 1 ? ' operaio non ha' : ' operai non hanno') + ' ancora il costo orario: le loro ore non entrano nel costo della manodopera finché non lo inserisci.</p>';

    /* ore del mese di ogni operaio */
    var m = meseOperai, righe = righeMese(m), attuale = m >= oggi().slice(0, 7);
    var tot = righe.reduce(function (a, x) { a.ore += x.ore; if (x.costo != null) a.costo += x.costo; else if (x.ore) a.senza = true; return a; }, { ore: 0, costo: 0, senza: false });
    h += '<section class="g-box g-ore-mese"><div class="g-ore-h"><div><h2 class="g-h3">Ore del mese</h2><p class="muted">Dai rapportini: ore e giorni lavorati da ogni operaio, con i cantieri.</p></div>' +
      '<div class="g-mese-nav"><button type="button" class="btn" data-mo="-1" aria-label="Mese precedente">‹</button><b>' + esc(nomeMese(m)) + '</b>' +
      '<button type="button" class="btn" data-mo="1" aria-label="Mese successivo"' + (attuale ? ' disabled' : '') + '>›</button></div></div>';
    h += righe.length ? '<ul class="g-ore-lista">' + righe.map(function (x) {
      return '<li' + (x.ore ? '' : ' class="is-zero"') + '><div class="g-ore-n"><b>' + esc(x.op.nome) + '</b><small>' + esc(x.cant.length ? x.cant.map(function (c) { return c.nome + ' ' + qty(c.ore) + ' h'; }).join(' · ') : 'Nessuna ora nel mese') + '</small></div>' +
        '<span class="g-ore-v"><b>' + esc(qty(x.ore)) + ' h</b><small>' + x.giorni + (x.giorni === 1 ? ' giorno' : ' giorni') + (x.costo != null ? ' · ' + esc(eur(x.costo)) : x.ore ? ' · costo da definire' : '') + '</small></span></li>';
    }).join('') + '</ul>' : '<p class="muted">Nessun operaio.</p>';
    h += '<div class="g-ore-tot"><span>Totale squadra <b>' + esc(qty(tot.ore)) + ' h</b></span><span>Costo <b>' + esc(eur(tot.costo)) + (tot.senza ? '*' : '') + '</b></span>' +
      '<button class="btn" type="button" data-act="esporta-ore">Esporta CSV</button></div>' +
      (tot.senza ? '<p class="muted g-ore-nota">* senza le ore degli operai che non hanno ancora il costo orario.</p>' : '') + '</section>';

    /* schede degli operai, con l'andamento degli ultimi 6 mesi */
    var mesi = []; for (var i = 5; i >= 0; i--) mesi.push(spostaMese(m, -i));
    var perMese = mesi.map(oreMese);
    var l = G.operai.slice().sort(function (a, b) { return (b.attivo - a.attivo) || a.nome.localeCompare(b.nome, 'it'); });
    h += l.length ? '<h2 class="g-h3 g-sez-t">Squadra</h2><ul class="g-list">' + l.map(function (o) {
      var serie = perMese.map(function (pm) { return pm[o.id] ? pm[o.id].ore : 0; }), max = Math.max.apply(null, serie) || 1;
      return '<li><button type="button" class="g-item" data-act="modifica-operaio" data-id="' + esc(o.id) + '"><span class="g-item-h"><b>' + esc(o.nome) + '</b>' + (o.attivo ? '' : '<em class="g-st g-st--chiuso">Non attivo</em>') + '</span>' +
        '<span class="g-item-s">' + esc([o.mansione, o.cantiere_id ? '→ ' + nomeCantiere(o.cantiere_id) : 'Nessun cantiere assegnato'].filter(Boolean).join(' · ')) + '</span>' +
        '<span class="g-nums"><span' + (o.costo_orario == null ? ' class="is-warn"' : '') + '><small>Costo orario</small>' + (o.costo_orario == null ? 'Da definire' : esc(eur(o.costo_orario))) + '</span><span><small>Ore ' + esc(nomeMese(m)) + '</small>' + esc(qty(serie[5])) + '</span></span>' +
        '<span class="g-mesi" aria-label="Ore negli ultimi 6 mesi">' + serie.map(function (v, j) {
          return '<span title="' + esc(nomeMese(mesi[j]) + ': ' + qty(v) + ' h') + '"><i style="height:' + Math.round(v / max * 100) + '%"' + (j === 5 ? ' class="is-on"' : '') + '></i><small>' + esc(new Date(mesi[j] + '-15T12:00:00').toLocaleDateString('it-IT', { month: 'short' })) + '</small></span>';
        }).join('') + '</span></button></li>';
    }).join('') + '</ul>' : vuoto('Nessun operaio', 'Aggiungi gli operai: nome, mansione e cantiere assegnato. Il costo orario puoi inserirlo anche dopo.', '<button class="btn btn--flare" type="button" data-act="nuovo-operaio">+ Nuovo operaio</button>');
    main.innerHTML = h;
  }
  /* file per il commercialista / le buste paga: separatore ";" e virgola decimale, come vuole Excel in italiano */
  function esportaOre() {
    var m = meseOperai, num = function (n) { return n == null ? '' : String(Math.round(n * 100) / 100).replace('.', ','); };
    var cella = function (t) { t = String(t == null ? '' : t); return /[";\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    var righe = [['Operaio', 'Giorni', 'Ore', 'Costo orario (€)', 'Costo (€)', 'Ore per cantiere']].concat(righeMese(m).map(function (x) {
      return [x.op.nome, x.giorni, num(x.ore), num(x.op.costo_orario), num(x.costo), x.cant.map(function (c) { return c.nome + ': ' + num(c.ore); }).join(' | ')];
    }));
    var blob = new Blob(['﻿' + righe.map(function (r) { return r.map(cella).join(';'); }).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'ore-operai-' + m + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }
  function modificaOperaio(id) {
    var o = id ? operaio(id) : { attivo: true };
    var corpo = campo('Nome e cognome *', inp('nome', o.nome, 'required')) +
      '<div class="grid grid-2">' + campo('Mansione', inp('mansione', o.mansione, 'list="g-mans" placeholder="Es. Piastrellista"') + '<datalist id="g-mans"><option value="Capocantiere"><option value="Piastrellista"><option value="Muratore"><option value="Manovale"><option value="Apprendista"></datalist>') +
      campo('Telefono', inp('telefono', o.telefono, 'inputmode="tel"')) + '</div>' +
      campo('Cantiere assegnato', '<select name="cantiere_id">' + opzCantieri(o.cantiere_id || '', true).replace('— Scegli il cantiere —', '— Nessuno —') + '</select>') +
      campo('Costo orario € (lascia vuoto se non è ancora noto)', inp('costo_orario', decimale(o.costo_orario), 'inputmode="decimal" placeholder="Da definire"')) +
      '<label class="check"><input type="checkbox" name="attivo"' + (o.attivo !== false ? ' checked' : '') + '> In squadra (attivo)</label>' +
      campo('Note', '<textarea name="note">' + esc(o.note || '') + '</textarea>');
    dialogo(id ? 'Modifica operaio' : 'Nuovo operaio', corpo, function (f) {
      var v = function (k) { return f.elements[k].value.trim(); };
      if (!v('nome')) throw new Error('Il nome è obbligatorio.');
      var costo = v('costo_orario') ? parseNum(v('costo_orario')) : null;
      if (v('costo_orario') && costo == null) throw new Error('Il costo orario deve essere un numero, per esempio 22,50.');
      return salva([Object.assign({}, o, { tipo: 'operaio', nome: v('nome'), mansione: v('mansione'), telefono: v('telefono'), cantiere_id: v('cantiere_id'), costo_orario: costo, attivo: f.elements.attivo.checked, note: v('note') })])
        .then(function () { toast('Operaio salvato'); });
    }, id ? function () {
      var usato = G.rapportini.some(function (r) { return r.ore.some(function (x) { return x.operaio_id === id; }); });
      if (usato) { alert('Questo operaio compare nei rapportini: per non perdere le ore, togli la spunta "In squadra" invece di eliminarlo.'); return false; }
      if (!confirm('Eliminare ' + o.nome + '?')) return false;
      return salva([], [id]);
    } : null);
  }

  /* ================= ROUTER ================= */
  function route() {
    var h = location.hash.replace(/^#/, ''), q = '';
    if (h.indexOf('?') > -1) { q = h.slice(h.indexOf('?') + 1); h = h.slice(0, h.indexOf('?')); }
    var p = h.split('/'), qs = new URLSearchParams(q);
    return { v: p[0] || 'dashboard', id: p[1] || '', sub: p[2] || '', qs: qs };
  }
  function render() {
    errore();
    var r = route();
    document.body.classList.toggle('g-has-save', r.v === 'rapportino' || r.v === 'consuntivo');
    var isDash = !{ cantieri: 1, cantiere: 1, rapportino: 1, lavori: 1, consuntivo: 1, operai: 1, costi: 1 }[r.v];
    document.body.classList.toggle('g-dash', isDash && !!window.RDDashboard);
    if (!isDash && window.RDDashboard && $('#rd-dash')) window.RDDashboard.unmount();
    if (r.v === 'cantiere' && r.id === 'nuovo') { history.replaceState(null, '', '#cantieri'); vistaCantieri(); modificaCantiere(null); return; }
    if (r.v === 'cantieri') vistaCantieri();
    else if (r.v === 'cantiere') vistaCantiere(r.id, r.sub);
    else if (r.v === 'rapportino') vistaRapportino(r.id, r.qs.get('c'), r.qs.get('d'));
    else if (r.v === 'lavori') { vistaLavori(r.id); if (r.id) caricaVociPreventivo(r.id); }
    else if (r.v === 'consuntivo') vistaConsuntivo(r.id);
    else if (r.v === 'operai') vistaOperai();
    else if (r.v === 'costi') { vistaCosti(); if (r.id === 'nuovo') { history.replaceState(null, '', '#costi'); modificaCosto(null, r.qs.get('c')); } }
    else if (!vistaDashboardReact()) vistaDashboard();
  }
  var ultimaVista = '';
  window.addEventListener('hashchange', function () {
    var v = route(); var chiave = v.v + '/' + v.id;
    render();
    if (chiave !== ultimaVista) window.scrollTo(0, 0);
    ultimaVista = chiave;
  });

  /* ================= EVENTI (delegati) ================= */
  main.addEventListener('click', function (e) {
    var t = e.target.closest('button, [data-act]'); if (!t) return;
    var act = t.dataset.act;
    if (t.dataset.periodo) { periodo = t.dataset.periodo; try { localStorage.setItem('rd-g-periodo', periodo); } catch (x) {} vistaDashboard(); return; }
    if (t.dataset.fc) { filtroCantieri = t.dataset.fc; vistaCantieri(); return; }
    if (t.dataset.fl) { filtroLavori = t.dataset.fl; vistaLavori(route().id); return; }
    if (act === 'modifica-cantiere') return modificaCantiere(t.dataset.id);
    if (act === 'nuovo-operaio') return modificaOperaio(null);
    if (act === 'nuovo-costo') return modificaCosto(null, t.dataset.c || '');
    if (act === 'modifica-costo') return modificaCosto(t.dataset.id);
    if (t.dataset.fk) { filtroCosti = t.dataset.fk; vistaCosti(); return; }
    if (act === 'modifica-operaio') return modificaOperaio(t.dataset.id);
    if (act === 'nuovo-consuntivo') {
      var k = { tipo: 'consuntivo', cantiere_id: t.dataset.id, data: oggi(), stato: 'bozza', titolo: 'Consuntivo ' + (G.consuntivi.filter(function (x) { return x.cantiere_id === t.dataset.id; }).length + 1), righe: [] };
      k.id = uid();
      syncConto(k).then(function () { return salva([k]); }).then(function () { location.href = '/admin/preventivo.html?doc=' + encodeURIComponent(k.conto_id); }).catch(function (x) { errore(x.message); });
      return;
    }
    if (act === 'cumula') return cumula(t.dataset.id);
    if (act === 'unisci') return unisci(t.dataset.id, t.dataset.k, t.dataset.into);
    if (act === 'nuovo-acconto') return modificaAcconto(t.dataset.id, null);
    if (act === 'modifica-acconto') return modificaAcconto(t.dataset.id, t.dataset.a);
    if (t.dataset.mo) { meseOperai = spostaMese(meseOperai, +t.dataset.mo); vistaOperai(); return; }
    if (act === 'esporta-ore') return esportaOre();

    /* rapportino */
    if ($('#rap') && main.contains(t)) {
      var B = t.dataset.b != null ? bozza.blocchi[+t.dataset.b] : null;
      if (t.dataset.meteo) { leggiRapportino(); bozza.meteo = bozza.meteo === t.dataset.meteo ? '' : t.dataset.meteo; ridisegna(); return; }
      if (act === 'pop-cantiere') { leggiRapportino(); bozza.pop = bozza.pop === +t.dataset.b ? null : +t.dataset.b; ridisegna('.g-pop [data-pop=nome]'); return; }
      if (act === 'pop-chiudi') { leggiRapportino(); bozza.pop = null; ridisegna(); return; }
      if (act === 'pop-crea') {
        var pop = t.closest('.g-pop'), v = function (k) { return $('[data-pop=' + k + ']', pop).value.trim(); };
        var perr = $('.g-pop-err', pop);
        if (!v('nome')) { perr.textContent = 'Scrivi il nome del cantiere.'; perr.hidden = false; $('[data-pop=nome]', pop).focus(); return; }
        var cl = clienti.filter(function (k) { return norm(k.nome) === norm(v('cliente')); })[0];
        leggiRapportino(); t.disabled = true;
        var bi2 = +t.dataset.b;
        salva([{ tipo: 'cantiere', nome: v('nome'), cliente_nome: v('cliente'), cliente_id: cl ? cl.id : '', indirizzo: v('indirizzo'), stato: 'attivo', data_inizio: bozza.data }]).then(function (j) {
          bozza.blocchi[bi2].cantiere_id = j.salvati[0].id; bozza.pop = null;
          var y = window.scrollY; disegnaRapportino(); window.scrollTo(0, y); toast('Cantiere creato ✓');
        }).catch(function (x) { perr.textContent = x.message; perr.hidden = false; t.disabled = false; });
        return;
      }
      if (act === 'add-cantiere') {
        leggiRapportino();
        bozza.blocchi.push(nuovoBlocco('', bozza.blocchi.map(function (b) { return b.cantiere_id; })));
        ridisegna('.g-blocco:last-of-type [data-campo=cantiere_id]');
        var ul = $$('.g-blocco'); ul[ul.length - 1].scrollIntoView({ block: 'start', behavior: 'smooth' });
        return;
      }
      if (t.dataset.delB != null) {
        leggiRapportino();
        var bb = bozza.blocchi[+t.dataset.delB];
        if (bb.lavori.some(function (l) { return consDi(l).length; })) { alert('Questo cantiere ha lavori già in un consuntivo: toglili prima dal consuntivo.'); return; }
        if ((bb.ore.length || bb.lavori.length || bb.spese.length) && !confirm('Togliere ' + nomeCantiere(bb.cantiere_id) + ' da questo rapportino?')) return;
        if (bb.id) bozza.rimossi.push(bb.id);
        bozza.blocchi.splice(+t.dataset.delB, 1); ridisegna(); return;
      }
      if (!B && act !== 'elimina-rap') return;
      if (t.classList.contains('g-ore-n')) {
        leggiRapportino();
        var id = t.dataset.op, i = B.ore.findIndex(function (o) { return o.operaio_id === id; });
        if (i > -1) B.ore.splice(i, 1);
        else {
          /* se ha già ore su un altro cantiere, propone il resto della giornata */
          var gia = bozza.blocchi.reduce(function (s, b) { return s + b.ore.filter(function (o) { return o.operaio_id === id; }).reduce(function (a, o) { return a + o.ore; }, 0); }, 0);
          B.ore.push({ operaio_id: id, ore: gia ? Math.max(0.5, 8 - gia) : 8 });
        }
        ridisegna(); return;
      }
      if (t.dataset.ore) {
        var inp = t.parentNode.querySelector('[data-ore-in]'), n = parseNum(inp.value) || 0;
        inp.value = qty(Math.max(0.5, Math.min(24, n + parseFloat(t.dataset.ore)))); ridisegna(); return;
      }
      if (act === 'come-ieri') {
        leggiRapportino();
        var prec = G.rapportini.filter(function (r) { return r.cantiere_id === B.cantiere_id && r.ore.length; }).sort(function (a, b) { return b.data.localeCompare(a.data); })[0];
        if (!prec) { toast('Nessun rapportino precedente per questo cantiere'); return; }
        B.ore = prec.ore.map(function (x) { return { operaio_id: x.operaio_id, ore: x.ore }; }); ridisegna(); toast('Operai copiati dal ' + gg(prec.data)); return;
      }
      if (act === 'add-lavoro') { leggiRapportino(); B.lavori.push({ id: uid(), descrizione: '', unita: 'mq', quantita: null, consuntivo_id: '', consuntivi: [] }); ridisegna('[data-lavori="' + t.dataset.b + '"] li:last-child .g-desc'); return; }
      if (t.dataset.delL != null) { leggiRapportino(); B.lavori.splice(+t.dataset.delL, 1); ridisegna(); return; }
      if (t.dataset.addSpesa) { leggiRapportino(); B.spese.push({ categoria: t.dataset.addSpesa, importo: null, descrizione: '' }); ridisegna('[data-spese="' + t.dataset.b + '"] li:last-child [data-s=importo]'); return; }
      if (t.dataset.delS != null) { leggiRapportino(); B.spese.splice(+t.dataset.delS, 1); ridisegna(); return; }
      if (act === 'voci-preventivo') {
        leggiRapportino();
        caricaVociPreventivo(B.cantiere_id).then(function (voci) {
          if (!voci || !voci.length) { toast('Il preventivo collegato non ha voci'); return; }
          dialogo('Voci del preventivo', '<p class="muted">Spunta i lavori fatti oggi: poi scrivi le quantità.</p><ul class="g-pick">' + voci.map(function (v, i) {
            return '<li><label class="check"><input type="checkbox" name="v" value="' + i + '"> <span>' + esc(v.descrizione) + ' <small class="muted">(' + esc(umLabel(v.unita)) + ')</small></span></label></li>'; }).join('') + '</ul>', function (f) {
            $$('input[name=v]:checked', f).forEach(function (c) { var v = voci[+c.value]; B.lavori.push({ id: uid(), descrizione: v.descrizione, unita: v.unita || 'mq', quantita: null, consuntivo_id: '', consuntivi: [] }); });
            setTimeout(function () { var y = window.scrollY; disegnaRapportino(); window.scrollTo(0, y); }, 0);
          });
        });
        return;
      }
      if (act === 'elimina-rap') {
        var cons = bozza.blocchi.reduce(function (s, b) { return s + b.lavori.filter(function (l) { return consDi(l).length; }).length; }, 0);
        if (cons) { alert('Questo rapportino ha ' + cons + ' lavori già in un consuntivo: toglili prima dal consuntivo.'); return; }
        var ids = bozza.blocchi.filter(function (b) { return b.id; }).map(function (b) { return b.id; }).concat(bozza.rimossi);
        if (!confirm('Eliminare il rapportino del ' + gg(bozza.data) + (bozza.blocchi.length > 1 ? ' (tutti i ' + bozza.blocchi.length + ' cantieri)' : '') + '?')) return;
        salva([], ids).then(function () { toast('Rapportino eliminato'); location.hash = '#dashboard'; }).catch(function (x) { errore(x.message); });
        return;
      }
    }
    /* consuntivo */
    if ($('#cons') && main.contains(t)) {
      if (t.dataset.delG != null) {
        leggiConsuntivo();
        var g = consBozza.righe.splice(+t.dataset.delG, 1)[0];
        rimossiOrigini = rimossiOrigini.concat(g.origini); tolteChiavi.push(g.id, chiaveLav(g));
        var y2 = window.scrollY; disegnaConsuntivo(); window.scrollTo(0, y2);
        toast('Voce tolta: salva per toglierla anche dal conto'); return;
      }
      if (act === 'apri-editor') {
        leggiConsuntivo(); t.disabled = true;
        var k2 = consBozza;
        syncConto(k2, tolteChiavi).then(function () { return salva([k2].concat(liberaOrigini(rimossiOrigini, k2.id))); })
          .then(function () { rimossiOrigini = []; tolteChiavi = []; location.href = '/admin/preventivo.html?doc=' + encodeURIComponent(k2.conto_id); })
          .catch(function (x) { errore(x.message); t.disabled = false; });
        return;
      }
      if (act === 'elimina-cons') {
        var conConto = !!consBozza.conto_id;
        if (!confirm('Eliminare il consuntivo? I lavori che conteneva tornano "da consuntivare".' + (conConto ? '\n\nIl conto nell\'archivio resta: se non ti serve, eliminalo dall\'Archivio.' : ''))) return;
        var tutte = consBozza.righe.reduce(function (a, g) { return a.concat(g.origini); }, []).concat(rimossiOrigini);
        var cid2 = consBozza.cantiere_id;
        salva(liberaOrigini(tutte, consBozza.id), [consBozza.id]).then(function () { rimossiOrigini = []; toast('Consuntivo eliminato'); location.hash = '#lavori/' + cid2; }).catch(function (x) { errore(x.message); });
        return;
      }
    }
  });
  main.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'costi-cant') { cantiereCosti = t.value; vistaCosti(); return; }
    if (t.id === 'costi-mese') { meseCosti = t.value; vistaCosti(); return; }
    if (t.id === 'costi-q') { cercaCosti = t.value; vistaCosti(); return; }
    /* consuntivo: acconto già scalato in un altro conto → conferma esplicita, poi resta segnato in rosso */
    if ((t.name === 'costo' || t.name === 'ricarico') && t.closest('#cons')) {
      if (t.name === 'costo' && t.checked && +t.dataset.gia > 0 && !confirm("ATTENZIONE: questo costo è già riaddebitato in un altro conto.\n\nSe lo inserisci anche qui il cliente lo paga due volte. Inserirlo comunque?")) { t.checked = false; return; }
      leggiConsuntivo(); var y4 = window.scrollY; disegnaConsuntivo(); window.scrollTo(0, y4);
      toast('Salva per aggiornare il conto'); return;
    }
    if (t.name === 'acc' && t.closest('#cons')) {
      if (t.checked && +t.dataset.gia > 0 && !confirm("ATTENZIONE: questo acconto è già scalato in un altro conto.\n\nSe lo inserisci anche qui viene scalato due volte e il cliente risulterà aver pagato di più. Inserirlo comunque?")) { t.checked = false; return; }
      leggiConsuntivo(); var y3 = window.scrollY; disegnaConsuntivo(); window.scrollTo(0, y3);
      toast('Salva per aggiornare il conto'); return;
    }
    if (t.closest('#cumulo')) {
      if (t.dataset.grp) $$('#cumulo input[data-in="' + t.dataset.grp.replace(/"/g, '\\"') + '"][data-gia="0"]').forEach(function (i) { i.checked = t.checked; });
      aggiornaBarraCumulo(); return;
    }
    if (t.closest('#rap') && t.name === 'data' && t.value && t.value !== bozza.data) {
      var nuova = t.value, altri = G.rapportini.filter(function (x) { return x.data === nuova; });
      if (!bozza.esistente) {
        /* rapportino nuovo: se quel giorno è già compilato si apre quello */
        if (altri.length) {
          leggiRapportino();
          var scritto = bozza.blocchi.some(function (b) { return b.ore.length || b.lavori.some(function (l) { return l.descrizione; }) || b.spese.some(function (x) { return x.importo; }) || (b.note || '').trim(); });
          if (scritto && !confirm('Il ' + gg(nuova, true) + ' ha già un rapportino: lo apro per modificarlo.\n\nQuello che hai scritto qui non viene salvato. Continuare?')) { t.value = bozza.data; return; }
          location.hash = '#rapportino?d=' + nuova; return;
        }
        ridisegna(); return;
      }
      /* rapportino esistente: si sposta la giornata a un'altra data */
      var propri = bozza.blocchi.map(function (b) { return b.id; });
      var giaLa = altri.filter(function (x) { return propri.indexOf(x.id) < 0; });
      if (!confirm('Spostare questo rapportino dal ' + gg(bozza.data, true) + ' al ' + gg(nuova, true) + '?' + (giaLa.length ? '\n\nAttenzione: quel giorno ha già un rapportino, li troverai insieme.' : ''))) { t.value = bozza.data; return; }
      ridisegna(); return;
    }
    if (t.closest('#rap') && (t.dataset.campo === 'cantiere_id' || t.name === 'data')) ridisegna();
  });
  /* Costi: la ricerca filtra mentre scrivi, senza perdere il punto in cui stai scrivendo */
  main.addEventListener('input', function (e) {
    if (e.target.id !== 'costi-q') return;
    cercaCosti = e.target.value; var pos = e.target.selectionStart;
    vistaCosti(); var q = $('#costi-q'); if (q) { q.focus(); q.setSelectionRange(pos, pos); }
  });
  main.addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = e.target.querySelector('[type=submit]'); if (btn) btn.disabled = true;
    var p;
    if (e.target.id === 'rap') p = salvaRapportino();
    else if (e.target.id === 'cons') {
      leggiConsuntivo();
      var kk = consBozza;
      p = (kk.conto_id || kk.righe.length || (kk.acconti || []).length || (kk.costi || []).length ? syncConto(kk, tolteChiavi) : Promise.resolve())
        .then(function () { return salva([kk].concat(liberaOrigini(rimossiOrigini, kk.id))); })
        .then(function () { rimossiOrigini = []; tolteChiavi = []; toast('Consuntivo salvato ✓'); vistaConsuntivo(kk.id); });
    }
    if (p) p.catch(function (x) { errore(x.message); }).then(function () { if (btn) btn.disabled = false; });
  });
  /* Invio in un campo del rapportino non deve salvare per sbaglio */
  main.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.closest('.g-form')) e.preventDefault(); });

  /* prima apertura: la squadra dell'impresa, con costo orario da definire */
  var SQUADRA = ['Giuseppe', 'Speedy', 'Damiano', 'Raffaele'];
  function squadraIniziale() {
    if (G.operai.length) return null;
    return salva(SQUADRA.map(function (n) { return { tipo: 'operaio', nome: n, mansione: '', costo_orario: null, attivo: true }; }));
  }

  /* schermata di caricamento: resta almeno un attimo, poi sfuma */
  var inizio = Date.now();
  var frasi = ['Carico cantieri, rapportini e costi…', 'Calcolo ore, costi e margini…', 'Metto in ordine i grafici…'], fi = 0;
  var giro = setInterval(function () { var el = $('#g-loader-s'); if (el) el.textContent = frasi[++fi % frasi.length]; }, 1100);
  function fineCaricamento() {
    clearInterval(giro);
    setTimeout(function () {
      document.body.classList.remove('g-loading');
      var l = $('#g-loader'); if (l) { l.classList.add('is-out'); setTimeout(function () { l.remove(); }, 450); }
    }, Math.max(0, 700 - (Date.now() - inizio)));
  }
  /* la navigazione e la dashboard React arrivano da /assets/app/shell.js (modulo, caricato in differita):
     si aspetta che siano pronte, al massimo qualche secondo, poi si va avanti con la dashboard semplice */
  var guscio = new Promise(function (ok) {
    if (window.RDDashboard) return ok();
    window.addEventListener('rd:pronto', function () { ok(); }, { once: true });
    setTimeout(ok, 6000);
  });
  /* prezzi dei preventivi dei cantieri aperti: servono a dare un valore al lavoro non ancora consuntivato */
  var prezziPreventivi = function () {
    return Promise.all(G.cantieri.filter(function (c) { return c.stato !== 'chiuso' && c.preventivo_id; }).map(function (c) { return caricaVociPreventivo(c.id); }));
  };
  /* Impostazione iniziale dell'IVA (una volta sola, solo dove non è ancora indicata):
     cantieri Romito e Didonna → acconti al 10%; materiali del fornitore Mirisa → 22%. */
  function ivaIniziale() {
    var rec = [], cambi = [];
    G.cantieri.forEach(function (c) {
      if (!/romito|didonna/i.test(c.nome + ' ' + (c.cliente_nome || ''))) return;
      var cc = JSON.parse(JSON.stringify(c)), mod = false;
      if (cc.iva == null) { cc.iva = 10; mod = true; }
      (cc.acconti || []).forEach(function (a) { if (a.iva == null) { a.iva = 10; mod = true; } });
      if (mod) { rec.push(cc); cambi.push(c.nome + ' 10%'); }
    });
    var mirisa = function (t) { return /mirisa/i.test(t || ''); };
    G.costi.forEach(function (c) { if (c.iva == null && (mirisa(c.fornitore) || mirisa(c.descrizione))) { rec.push(Object.assign({}, c, { iva: 22 })); cambi.push('costo Mirisa 22%'); } });
    G.rapportini.forEach(function (r) {
      if (!r.spese.some(function (s) { return s.iva == null && mirisa(s.descrizione); })) return;
      var rc = JSON.parse(JSON.stringify(r)); rc.spese.forEach(function (s) { if (s.iva == null && mirisa(s.descrizione)) s.iva = 22; });
      rec.push(rc); cambi.push('costo Mirisa 22%');
    });
    if (!rec.length) return null;
    return salva(rec).then(function () { toast('IVA impostata: ' + Array.from(new Set(cambi)).join(', ')); });
  }
  function idSpese() {
    var rec = G.rapportini.filter(function (r) { return r.spese.some(function (s2) { return !s2.id; }); });
    return rec.length ? salva(rec.map(function (r) { return JSON.parse(JSON.stringify(r)); })).catch(function () { return null; }) : null;
  }
  carica().then(squadraIniziale).then(idSpese).then(ivaIniziale).then(function () { return Promise.all([guscio, prezziPreventivi()]); }).then(render).then(fineCaricamento)
    .catch(function (e) { fineCaricamento(); main.innerHTML = ''; errore(e.message); });
})();
