/* Area riservata: foto del conto → lettura → controllo → PDF. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var BOZZA = 'rd-admin-bozza';
  var foto = null; // data URL dell'immagine ridotta

  /* ---------- numeri all'italiana ---------- */
  function parseNum(s) {
    s = String(s == null ? '' : s).replace(/[\s€]/g, '');
    if (!s) return null;
    if (s.indexOf(',') > -1) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); /* "5.000" = cinquemila */
    var n = Number(s);
    return isFinite(n) ? n : null;
  }
  function fmtNum(n) { return n == null ? '' : String(n).replace('.', ','); }
  var EUR = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
  var r2 = function (n) { return Math.round(n * 100) / 100; };

  /* ---------- memoria locale: la bozza sopravvive a una ricarica ---------- */
  function store(fn) { try { return fn(window.localStorage); } catch (e) { return null; } }
  function saveDraft() { store(function (ls) { ls.setItem(BOZZA, JSON.stringify(leggiForm())); }); }
  function loadDraft() { return store(function (ls) { return JSON.parse(ls.getItem(BOZZA) || 'null'); }); }
  function clearDraft() { store(function (ls) { ls.removeItem(BOZZA); }); }

  /* ---------- 1. foto ---------- */
  var file = $('#file'), drop = $('#drop'), preview = $('#preview'), leggi = $('#leggi');
  var errFoto = $('#err-foto');
  function errore(el, msg) { el.textContent = msg || ''; el.hidden = !msg; }

  /* La foto del telefono pesa diversi MB: la riduciamo a 2000 px sul lato
     lungo, abbastanza per leggere la penna e sotto il limite di invio. */
  function riduci(f, lato, qualita) {
    lato = lato || 2000; qualita = qualita || 0.88;
    return new Promise(function (resolve, reject) {
      var url = typeof f === 'string' ? f : URL.createObjectURL(f);
      var img = new Image();
      img.onload = function () {
        var k = Math.min(1, lato / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k);
        c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        if (typeof f !== 'string') URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', qualita));
      };
      img.onerror = function () { if (typeof f !== 'string') URL.revokeObjectURL(url); reject(new Error('formato')); };
      img.src = url;
    });
  }

  function scegli(f) {
    errore(errFoto);
    if (!f) return;
    if (!/^image\//.test(f.type) && !/\.(heic|heif)$/i.test(f.name)) { errore(errFoto, 'Il file scelto non è un\'immagine.'); return; }
    riduci(f).then(function (d) {
      foto = d;
      preview.src = d; preview.hidden = false;
      leggi.disabled = false;
    }, function () {
      errore(errFoto, 'Questo browser non riesce ad aprire la foto (succede con le foto HEIC su computer). Prova dal telefono o salvala come JPG.');
    });
  }
  file.addEventListener('change', function () { scegli(file.files[0]); });
  ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('is-over'); }); });
  ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function () { drop.classList.remove('is-over'); }); });
  drop.addEventListener('drop', function (e) { e.preventDefault(); scegli(e.dataTransfer.files[0]); });

  function sessioneScaduta(res) {
    if (res.status === 401) { location.href = '/admin/login'; return true; }
    return false;
  }

  leggi.addEventListener('click', function () {
    if (!foto) return;
    leggi.disabled = true; $('#vuoto').disabled = true;
    $('#wait').classList.add('is-on');
    errore(errFoto);
    fetch('/api/leggi-conto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ immagine: foto }) })
      .then(function (res) {
        if (sessioneScaduta(res)) return null;
        return res.json().then(function (j) { if (!res.ok) throw new Error(j.errore || 'Errore ' + res.status); return j.dati; });
      })
      .then(function (dati) { if (dati) apriEditor(dati); })
      .catch(function (e) { errore(errFoto, e.message || 'La lettura non è riuscita. Riprova.'); })
      .then(function () { leggi.disabled = !foto; $('#vuoto').disabled = false; $('#wait').classList.remove('is-on'); });
  });

  $('#vuoto').addEventListener('click', function () { apriEditor({ voci: [{}] }); });

  var bozza = loadDraft();
  if (bozza && (bozza.voci || []).length) {
    $('#riprendi').hidden = false;
    $('#riprendi').addEventListener('click', function () { apriEditor(bozza, true); });
  }

  /* ---------- foto dei lavori ----------
     Restano nel browser (IndexedDB: la memoria locale normale è troppo
     piccola per delle foto) finché non si inizia un nuovo conto. */
  var MAX_FOTO = 24;
  var fotoLavori = [];
  function idb(mode, fn) {
    return new Promise(function (resolve) {
      try {
        var req = indexedDB.open('rd-admin', 1);
        req.onupgradeneeded = function () { req.result.createObjectStore('kv'); };
        req.onsuccess = function () {
          var tx = req.result.transaction('kv', mode), st = tx.objectStore('kv');
          var r = fn(st);
          tx.oncomplete = function () { resolve(r && r.result); };
          tx.onerror = function () { resolve(null); };
        };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  }
  var salvaFoto = function () { return idb('readwrite', function (st) { st.put(fotoLavori, 'foto'); }); };
  var caricaFoto = function () { return idb('readonly', function (st) { return st.get('foto'); }); };
  var cancellaFoto = function () { return idb('readwrite', function (st) { st.delete('foto'); }); };

  var gal = $('#gal'), errGal = $('#err-gal');
  function renderGal() {
    gal.innerHTML = '';
    fotoLavori.forEach(function (f, i) {
      var li = document.createElement('li');
      li.innerHTML =
        '<div class="ph"><img alt=""><button class="del" type="button" aria-label="Rimuovi foto ' + (i + 1) + '">×</button></div>' +
        '<input placeholder="Didascalia" aria-label="Didascalia foto ' + (i + 1) + '" maxlength="200">' +
        '<div class="mv"><button type="button" data-mv="-1" aria-label="Sposta prima"' + (i === 0 ? ' disabled' : '') + '>←</button>' +
        '<button type="button" data-mv="1" aria-label="Sposta dopo"' + (i === fotoLavori.length - 1 ? ' disabled' : '') + '>→</button></div>';
      li.querySelector('img').src = f.src;
      li.querySelector('input').value = f.didascalia || '';
      li.dataset.i = i;
      gal.appendChild(li);
    });
    $('#gal-info').textContent = fotoLavori.length ? fotoLavori.length + ' di ' + MAX_FOTO + ' foto' : '';
  }
  gal.addEventListener('input', function (e) {
    var li = e.target.closest('li');
    if (li && e.target.tagName === 'INPUT') { fotoLavori[+li.dataset.i].didascalia = e.target.value; salvaFoto(); }
  });
  gal.addEventListener('click', function (e) {
    var li = e.target.closest('li'), b = e.target.closest('button');
    if (!li || !b) return;
    var i = +li.dataset.i;
    if (b.classList.contains('del')) fotoLavori.splice(i, 1);
    else if (b.dataset.mv) {
      var j = i + Number(b.dataset.mv);
      var t = fotoLavori[i]; fotoLavori[i] = fotoLavori[j]; fotoLavori[j] = t;
    } else return;
    renderGal(); salvaFoto();
  });
  $('#foto-lavori').addEventListener('change', function (e) {
    var files = Array.prototype.slice.call(e.target.files || []);
    e.target.value = '';
    errore(errGal);
    var posto = MAX_FOTO - fotoLavori.length;
    if (files.length > posto) errore(errGal, 'Puoi aggiungere al massimo ' + MAX_FOTO + ' foto: ne ho aggiunte ' + Math.max(posto, 0) + '.');
    var falliti = 0;
    files.slice(0, Math.max(posto, 0)).reduce(function (p, f) {
      return p.then(function () {
        return riduci(f, 1200, 0.72).then(function (src) {
          fotoLavori.push({ src: src, didascalia: '' });
          renderGal();
        }, function () { falliti++; });
      });
    }, Promise.resolve()).then(function () {
      if (falliti) errore(errGal, falliti === 1 ? 'Una foto non si è aperta (le HEIC si aprono solo dal telefono).' : falliti + ' foto non si sono aperte (le HEIC si aprono solo dal telefono).');
      salvaFoto();
    });
  });

  /* ---------- condizioni generali ----------
     Le originali sono quelle del modello RD; "Salva come predefinite"
     le sostituisce su questo dispositivo per i documenti successivi. */
  var CONDIZIONI = [
    'I prezzi si intendono validi per il periodo indicato nel presente preventivo e esclusi di IVA.',
    'Eventuali lavori non espressamente indicati saranno quantificati a parte, previo accordo.',
    'Le quantità sono stimate: il consuntivo sarà redatto sulla base delle misure effettivamente eseguite.',
    'Sono esclusi, salvo diversa indicazione: pratiche edilizie, oneri comunali, progettazione e direzione lavori.',
    'Il cantiere sarà consegnato pulito e sgombero da materiali di risulta.',
    "I lavori saranno eseguiti a regola d'arte",
  ];
  function condizioniPredefinite() {
    var c = store(function (ls) { return JSON.parse(ls.getItem('rd-condizioni') || 'null'); });
    return Array.isArray(c) && c.length ? c : CONDIZIONI;
  }
  /* elenco modificabile: una casella di testo per condizione */
  var condList = $('#cond-list');
  function addCondizione(t) {
    var li = document.createElement('li');
    li.innerHTML = '<textarea rows="2" aria-label="Condizione"></textarea><button class="del" type="button" aria-label="Rimuovi condizione">×</button>';
    li.querySelector('textarea').value = t || '';
    condList.appendChild(li);
    return li;
  }
  function setCondizioni(arr) { condList.innerHTML = ''; arr.forEach(addCondizione); }
  function getCondizioni() {
    return Array.prototype.map.call(condList.querySelectorAll('textarea'), function (t) { return t.value.replace(/^\s*[-–•]\s*/, '').trim(); }).filter(Boolean);
  }
  condList.addEventListener('click', function (e) {
    if (!e.target.closest('.del')) return;
    e.target.closest('li').remove();
    aggiorna();
  });
  $('#cond-aggiungi').addEventListener('click', function () { addCondizione('').querySelector('textarea').focus(); });

  /* ---------- acconti: data, descrizione facoltativa, importo ---------- */
  var accList = $('#acc-list');
  function addAcconto(a) {
    a = a || {};
    var li = document.createElement('li');
    li.innerHTML = '<input type="date" aria-label="Data dell\'acconto">' +
      '<input placeholder="Descrizione (facoltativa)" aria-label="Descrizione dell\'acconto" autocomplete="off">' +
      '<input inputmode="decimal" placeholder="Importo €" aria-label="Importo dell\'acconto" autocomplete="off">' +
      '<button class="del" type="button" aria-label="Rimuovi acconto">×</button>';
    var f = li.querySelectorAll('input');
    /* acconto registrato nel cantiere (gestionale): resta collegato, le modifiche tornano là */
    if (a.rif) { li.dataset.rif = a.rif; li.title = 'Acconto registrato nel cantiere: se lo cambi qui si aggiorna anche là'; li.classList.add('is-cantiere'); }
    f[0].value = a.data || new Date().toISOString().slice(0, 10);
    f[1].value = a.descrizione || '';
    f[2].value = fmtNum(a.importo);
    accList.appendChild(li);
    return li;
  }
  function setAcconti(arr) { accList.innerHTML = ''; arr.forEach(addAcconto); }
  function getAcconti() {
    return Array.prototype.map.call(accList.children, function (li) {
      var f = li.querySelectorAll('input');
      return { data: f[0].value, descrizione: f[1].value.trim(), importo: parseNum(f[2].value), rif: li.dataset.rif || '' };
    }).filter(function (a) { return a.importo; });
  }
  accList.addEventListener('click', function (e) {
    if (!e.target.closest('.del')) return;
    e.target.closest('li').remove();
    aggiorna();
  });
  $('#acc-aggiungi').addEventListener('click', function () { addAcconto().querySelectorAll('input')[2].focus(); });

  function piu30(iso) {
    var d = iso ? new Date(iso + 'T12:00:00') : new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  }

  /* ---------- 2. editor ---------- */
  var form = $('#form'), righe = $('#righe');
  /* unità di misura condivise con il gestionale (admin/comune.js) */

  function riga(v) {
    v = v || {};
    var tr = document.createElement('tr');
    tr.innerHTML =
      '<td class="desc" data-l="Descrizione"><textarea class="tit" rows="1" aria-label="Descrizione"></textarea>' +
      '<textarea class="det" rows="1" placeholder="Dettaglio (facoltativo)" aria-label="Dettaglio della voce"></textarea></td>' +
      '<td data-l="U.M."><select class="um" aria-label="Unità di misura">' + window.RD_OPZIONI_UM(v.unita != null ? v.unita : 'mq') + '</select></td>' +
      '<td class="num" data-l="Q.tà"><input inputmode="decimal" aria-label="Quantità"></td>' +
      '<td class="num" data-l="Prezzo €"><input inputmode="decimal" aria-label="Prezzo unitario"></td>' +
      '<td class="num" data-l="Importo €"><input inputmode="decimal" aria-label="Importo"></td>' +
      /* IVA della voce: vuota = quella del documento; "bene significativo" = regola del 10%/22% */
      '<td class="iva" data-l="IVA"><select class="iva-sel" aria-label="IVA della voce"><option value="">Doc.</option><option value="0">0%</option><option value="4">4%</option><option value="10">10%</option><option value="22">22%</option></select>' +
      '<label class="bs" title="Bene significativo (sanitari, rubinetteria, infissi, caldaie…): al 10% solo fino alla differenza tra il totale dei lavori e il suo valore, il resto al 22%"><input type="checkbox" class="bs-chk"> B.S.</label></td>' +
      '<td class="azioni"><button class="mv" type="button" data-mv="-1" aria-label="Sposta la voce su">↑</button>' +
      '<button class="mv" type="button" data-mv="1" aria-label="Sposta la voce giù">↓</button>' +
      '<button class="del" type="button" aria-label="Rimuovi voce">×</button></td>';
    tr.dataset.rif = v.rif || ''; // collegamento alla riga del consuntivo del gestionale
    var f = campi(tr);
    f.tit.value = v.descrizione || '';
    f.det.value = v.dettaglio || '';
    f.um.value = v.unita != null ? v.unita : 'mq';
    f.q.value = fmtNum(v.quantita);
    f.p.value = fmtNum(v.prezzo_unitario);
    f.imp.value = fmtNum(v.importo);
    f.iva.value = v.iva != null ? String(v.iva) : '';
    f.bs.checked = v.bs === true;
    righe.appendChild(tr);
    aggiornaFrecce();
    return tr;
  }

  function campi(tr) {
    var i = tr.querySelectorAll('input[inputmode]');
    return { tit: tr.querySelector('.tit'), det: tr.querySelector('.det'), um: tr.querySelector('select.um'), q: i[0], p: i[1], imp: i[2], iva: tr.querySelector('.iva-sel'), bs: tr.querySelector('.bs-chk') };
  }
  function leggiRiga(tr) {
    var f = campi(tr);
    return { descrizione: f.tit.value.trim(), dettaglio: f.det.value.trim(), unita: f.um.value, quantita: parseNum(f.q.value), prezzo_unitario: parseNum(f.p.value), importo: parseNum(f.imp.value), rif: tr.dataset.rif || '',
      iva: f.iva.value === '' ? null : Number(f.iva.value), bs: f.bs.checked };
  }

  function leggiForm() {
    var g = function (n) { var el = form.elements[n]; return el ? el.value.trim() : ''; };
    return {
      tipo: (form.querySelector('input[name="tipo"]:checked') || {}).value || 'preventivo',
      numero: g('numero'), data: g('data'),
      cliente: { nome: g('cliente.nome'), indirizzo: g('cliente.indirizzo'), codice_fiscale_piva: g('cliente.codice_fiscale_piva'), telefono: g('cliente.telefono') },
      cliente_id: form.dataset.clienteId || '',
      doc_id: form.dataset.docId || '',
      consuntivo_id: form.dataset.consuntivoId || '',
      cantiere: g('cantiere'),
      oggetto: g('oggetto'),
      valido_fino: g('valido_fino'),
      voci: Array.prototype.map.call(righe.children, leggiRiga).filter(function (v) { return v.descrizione || v.importo != null || v.quantita != null; }),
      mostra_prezzi: form.elements.mostra_prezzi.checked,
      totale_manuale: parseNum(g('totale_manuale')),
      oneri_sicurezza: parseNum(g('oneri_sicurezza')),
      sconto_valore: parseNum(g('sconto_valore')),
      sconto_tipo: g('sconto_tipo') === 'importo' ? 'importo' : 'percentuale',
      iva_percentuale: parseNum(g('iva_percentuale')),
      condizioni: getCondizioni(),
      acconti: getAcconti(),
      note: form.elements.note.value.trim(),
      totale_scritto: form.dataset.totaleScritto ? Number(form.dataset.totaleScritto) : null,
    };
  }

  /* Importo = quantità × prezzo quando ci sono entrambi: in quel caso il
     campo importo si blocca e mostra il calcolo, così non ci sono due
     cifre diverse per la stessa voce. */
  function aggiorna() {
    var imponibile = 0;
    Array.prototype.forEach.call(righe.children, function (tr) {
      var v = leggiRiga(tr), imp = campi(tr).imp;
      if (v.quantita != null && v.prezzo_unitario != null) {
        var calc = r2(v.quantita * v.prezzo_unitario);
        imp.value = calc.toFixed(2).replace('.', ','); imp.readOnly = true; imp.title = 'Calcolato da quantità × prezzo';
        imponibile += calc;
      } else {
        imp.readOnly = false; imp.title = '';
        imponibile += v.importo || 0;
      }
    });
    var somma = r2(imponibile);
    /* stesso calcolo del PDF (window.RD_TOTALI in comune.js): IVA divisa per aliquota */
    var dd = leggiForm(), t = window.RD_TOTALI(dd);
    imponibile = t.imponibile;
    var tot = t.totale, lavori = t.lavori, sconto = t.sconto, sp = t.scontoPerc, oneri = t.oneri;
    form.elements.totale_manuale.placeholder = EUR.format(somma);
    var piu = t.righeIva.length > 1;
    $('#totali').innerHTML =
      '<div><span>Totale lavori</span><span>' + EUR.format(lavori) + '</span></div>' +
      (sconto > 0 ? '<div><span>Sconto' + (sp != null ? ' ' + fmtNum(sp) + '%' : '') + '</span><span>− ' + EUR.format(sconto) + '</span></div>' : '') +
      '<div><span>Oneri per la sicurezza</span><span>' + EUR.format(oneri) + '</span></div>' +
      (piu ? '<div class="iva-imp"><span>Imponibile</span><span>' + EUR.format(imponibile) + '</span></div>' : '') +
      t.righeIva.map(function (r) {
        if (r.aliquota == null) return piu ? '<div class="iva-riga"><span>Senza IVA su ' + EUR.format(r.imponibile) + '</span><span>—</span></div>' : '';
        return '<div class="iva-riga"><span>IVA ' + fmtNum(r.aliquota) + '%' + (piu ? ' su ' + EUR.format(r.imponibile) : '') + '</span><span>' + EUR.format(r.iva) + '</span></div>';
      }).join('') +
      '<div class="big"><span>Totale ' + (t.conIva ? 'IVA inclusa' : 'IVA esclusa') + '</span><b>' + EUR.format(tot) + '</b></div>';
    var acc = getAcconti();
    if (acc.length) {
      var versato = r2(acc.reduce(function (s2, a) { return s2 + a.importo; }, 0));
      $('#totali').innerHTML +=
        '<div><span>Acconti versati</span><span>− ' + EUR.format(versato) + '</span></div>' +
        '<div class="big"><span>Da saldare</span><b>' + EUR.format(r2(tot - versato)) + '</b></div>';
    }
    /* "B.S." ha senso solo per le voci al 10% */
    Array.prototype.forEach.call(righe.children, function (tr) {
      var f = campi(tr), al = f.iva.value === '' ? parseNum(form.elements.iva_percentuale.value) : Number(f.iva.value);
      f.bs.parentNode.hidden = al !== 10; if (al !== 10) f.bs.checked = false;
    });
    $('#campo-validita').hidden = leggiForm().tipo === 'conto';

    /* confronto con il totale scritto a penna: se non torna, va guardato */
    var ts = form.dataset.totaleScritto ? Number(form.dataset.totaleScritto) : null;
    var diff = $('#diff');
    if (ts != null && Math.abs(ts - tot) > 0.01 && Math.abs(ts - imponibile) > 0.01) {
      diff.textContent = 'Sul foglio il totale scritto è ' + EUR.format(ts) + ', il calcolo dà ' + EUR.format(tot) + '. Controlla quantità e prezzi.';
      diff.hidden = false;
    } else diff.hidden = true;
    saveDraft();
  }

  function apriEditor(d, daBozza) {
    form.reset();
    righe.innerHTML = '';
    form.dataset.consuntivoId = d.consuntivo_id || ''; // conto nato da un consuntivo del gestionale
    var tipo = d.tipo === 'conto' ? 'conto' : 'preventivo';
    form.querySelector('input[name="tipo"][value="' + tipo + '"]').checked = true;
    form.elements.numero.value = d.numero || '';
    form.elements.data.value = d.data || new Date().toISOString().slice(0, 10);
    var c = d.cliente || {};
    ['nome', 'indirizzo', 'codice_fiscale_piva', 'telefono'].forEach(function (k) { form.elements['cliente.' + k].value = c[k] || ''; });
    form.elements.cantiere.value = d.cantiere || '';
    form.elements.oggetto.value = d.oggetto || '';
    form.elements.valido_fino.value = d.valido_fino || piu30(form.elements.data.value);
    form.elements.mostra_prezzi.checked = d.mostra_prezzi !== false; // prezzi visibili salvo scelta contraria
    /* foglio con sole quantità e un totale finale (come i preventivi RD):
       il totale scritto diventa il "totale lavori a corpo" */
    var senzaPrezzi = (d.voci || []).every(function (v) { return v.importo == null && v.prezzo_unitario == null; });
    form.elements.totale_manuale.value = fmtNum(d.totale_manuale != null ? d.totale_manuale
      : (!daBozza && senzaPrezzi && d.totale_scritto != null ? d.totale_scritto : null));
    form.elements.oneri_sicurezza.value = fmtNum(d.oneri_sicurezza != null ? d.oneri_sicurezza : 0);
    form.elements.sconto_valore.value = fmtNum(d.sconto_valore != null ? d.sconto_valore : null);
    form.elements.sconto_tipo.value = d.sconto_tipo === 'importo' ? 'importo' : 'percentuale';
    setCondizioni(d.condizioni && d.condizioni.length ? d.condizioni : condizioniPredefinite());
    setAcconti(d.acconti || []);
    if (d.cliente_id) form.dataset.clienteId = d.cliente_id; else delete form.dataset.clienteId;
    if (daBozza && d.doc_id) form.dataset.docId = d.doc_id; else delete form.dataset.docId;
    statoDoc(form.dataset.docId ? 'Documento dell\'archivio: le modifiche si salvano con "Salva nell\'archivio" o scaricando il PDF.' : '');
    statoCliente(d.cliente_id ? 'Cliente dalla rubrica' : '', !!d.cliente_id);
    form.elements.iva_percentuale.value = d.iva_percentuale != null && [4, 10, 22].indexOf(d.iva_percentuale) > -1 ? String(d.iva_percentuale) : '';
    form.elements.note.value = d.note || '';
    if (d.totale_scritto != null) form.dataset.totaleScritto = d.totale_scritto; else delete form.dataset.totaleScritto;
    (d.voci && d.voci.length ? d.voci : [{}]).forEach(riga);

    var dubbi = $('#dubbi');
    var lista = (d.dubbi || []).slice();
    if (d.tipo === 'non_chiaro') lista.unshift('Non è chiaro se sia un preventivo o un conto: scegli tu il tipo.');
    if (d.iva_percentuale != null && [4, 10, 22].indexOf(d.iva_percentuale) === -1) lista.push('Sul foglio c\'è un\'IVA del ' + d.iva_percentuale + '%: scegli l\'aliquota corretta.');
    if (lista.length && !daBozza) {
      dubbi.innerHTML = '<b>Da ricontrollare sul foglio:</b><ul></ul>';
      lista.forEach(function (t) { var li = document.createElement('li'); li.textContent = t; dubbi.querySelector('ul').appendChild(li); });
      dubbi.hidden = false;
    } else dubbi.hidden = true;

    fotoLavori = d._daArchivio ? (d.foto || []).slice() : [];
    renderGal();
    if (d._daArchivio) salvaFoto();
    else if (daBozza) caricaFoto().then(function (f) { if (Array.isArray(f)) { fotoLavori = f; renderGal(); } });
    else cancellaFoto();

    $('#side').hidden = !foto;
    if (foto) $('#side-img').src = foto;
    $('#step-foto').hidden = true;
    $('#step-dati').hidden = false;
    aggiorna();
    window.scrollTo(0, 0);
    $('#step-dati h1').setAttribute('tabindex', '-1');
    $('#step-dati h1').focus();
  }

  form.addEventListener('input', aggiorna);
  $('#cond-predefinite').addEventListener('click', function () {
    var c = leggiForm().condizioni;
    store(function (ls) { ls.setItem('rd-condizioni', JSON.stringify(c)); });
    $('#stato-cond').textContent = 'Salvate: le prossime volte partono da queste ✓';
  });
  $('#cond-ripristina').addEventListener('click', function () {
    store(function (ls) { ls.removeItem('rd-condizioni'); });
    setCondizioni(CONDIZIONI);
    $('#stato-cond').textContent = 'Ripristinate le condizioni originali.';
    aggiorna();
  });
  form.addEventListener('change', aggiorna);
  /* Spostamento: la voce scambia posto con la vicina; la numerazione nel PDF
     segue l'ordine. Il focus resta sul pulsante premuto, così si può
     continuare a spostare la stessa voce. */
  function aggiornaFrecce() {
    var tutte = righe.children;
    Array.prototype.forEach.call(tutte, function (tr, i) {
      tr.querySelector('[data-mv="-1"]').disabled = i === 0;
      tr.querySelector('[data-mv="1"]').disabled = i === tutte.length - 1;
    });
  }
  righe.addEventListener('click', function (e) {
    var m = e.target.closest('.mv');
    if (m && !m.disabled) {
      var tr = m.closest('tr'), su = m.dataset.mv === '-1';
      if (su) righe.insertBefore(tr, tr.previousElementSibling);
      else righe.insertBefore(tr.nextElementSibling, tr);
      aggiornaFrecce();
      if (m.disabled) m = tr.querySelector('.mv:not(:disabled)') || m;
      m.focus();
      form.dispatchEvent(new Event('input', { bubbles: true })); // ricalcola e segna le modifiche
      return;
    }
    var b = e.target.closest('.del');
    if (!b) return;
    b.closest('tr').remove();
    if (!righe.children.length) riga();
    aggiornaFrecce();
    aggiorna();
  });
  $('#aggiungi').addEventListener('click', function () {
    var tr = riga();
    tr.querySelector('.tit').focus();
    aggiorna();
  });
  $('#nuovo').addEventListener('click', function () {
    if (!confirm('Iniziare un nuovo conto? I dati inseriti qui verranno cancellati.')) return;
    clearDraft();
    cancellaFoto().then(function () { location.reload(); });
  });

  /* ---------- rubrica clienti ----------
     L'elenco arriva dall'archivio online una volta, all'apertura della
     ricerca; poi si cerca qui nel browser, senza aspettare a ogni lettera. */
  var clienti = null, clientiErr = '';
  function caricaClienti() {
    return window.Rubrica.lista().then(function (l) { clienti = l; clientiErr = ''; })
      .catch(function (e) { clienti = []; clientiErr = e.message; });
  }
  var norm = function (t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  function statoCliente(t, ok) { var el = $('#stato-cliente'); el.textContent = t || ''; el.classList.toggle('ok', !!ok); }

  var cerca = $('#cerca-cliente'), lista = $('#lista-clienti'), trovati = [], attivo = -1;
  function mostraLista(apri) {
    lista.hidden = !apri;
    cerca.setAttribute('aria-expanded', apri ? 'true' : 'false');
  }
  function filtra() {
    var q = norm(cerca.value).trim();
    lista.innerHTML = '';
    attivo = -1;
    if (clienti === null) { lista.innerHTML = '<li class="vuoto">Carico la rubrica…</li>'; return mostraLista(true); }
    if (clientiErr) { lista.innerHTML = ''; var li0 = document.createElement('li'); li0.className = 'vuoto'; li0.textContent = clientiErr; lista.appendChild(li0); return mostraLista(true); }
    trovati = clienti.filter(function (c) {
      return !q || norm(c.nome + ' ' + c.telefono + ' ' + c.indirizzo).indexOf(q) > -1;
    }).slice(0, 8);
    if (!trovati.length) {
      lista.innerHTML = '<li class="vuoto">' + (clienti.length ? 'Nessun cliente trovato.' : 'La rubrica è vuota: salva il primo cliente qui sotto.') + '</li>';
      return mostraLista(true);
    }
    trovati.forEach(function (c, i) {
      var li = document.createElement('li');
      li.id = 'cli-' + i; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false');
      var b = document.createElement('b'); b.textContent = c.nome;
      var sp = document.createElement('span'); sp.textContent = [c.telefono, c.indirizzo].filter(Boolean).join(' · ');
      li.appendChild(b); li.appendChild(sp);
      li.addEventListener('mousedown', function (e) { e.preventDefault(); scegliCliente(c); });
      lista.appendChild(li);
    });
    mostraLista(true);
  }
  function evidenzia(i) {
    var items = lista.querySelectorAll('[role=option]');
    if (!items.length) return;
    attivo = (i + items.length) % items.length;
    items.forEach(function (li, k) { li.setAttribute('aria-selected', k === attivo ? 'true' : 'false'); });
    cerca.setAttribute('aria-activedescendant', items[attivo].id);
    items[attivo].scrollIntoView({ block: 'nearest' });
  }
  function scegliCliente(c) {
    ['nome', 'indirizzo', 'codice_fiscale_piva', 'telefono'].forEach(function (k) { form.elements['cliente.' + k].value = c[k] || ''; });
    form.dataset.clienteId = c.id;
    cerca.value = '';
    mostraLista(false);
    statoCliente('Cliente dalla rubrica', true);
    aggiorna();
  }
  cerca.addEventListener('focus', function () { filtra(); caricaClienti().then(function () { if (document.activeElement === cerca) filtra(); }); });
  cerca.addEventListener('input', filtra);
  cerca.addEventListener('blur', function () { mostraLista(false); });
  cerca.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (lista.hidden) filtra(); evidenzia(attivo + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); evidenzia(attivo - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (trovati[attivo]) scegliCliente(trovati[attivo]); }
    else if (e.key === 'Escape') mostraLista(false);
  });

  /* Modifiche ai dati di un cliente della rubrica: si salvano solo su richiesta. */
  form.addEventListener('input', function (e) {
    if (/^cliente\./.test(e.target.name || '') && form.dataset.clienteId) statoCliente('Modificato: premi "Salva in rubrica" per aggiornarlo');
  });
  $('#salva-cliente').addEventListener('click', function () {
    var d = leggiForm().cliente;
    if (!d.nome) { statoCliente('Scrivi almeno il nome del cliente.'); form.elements['cliente.nome'].focus(); return; }
    var id = form.dataset.clienteId, btn = this;
    btn.disabled = true;
    statoCliente('Salvo…');
    caricaClienti().then(function () {
      var prima = (clienti || []).filter(function (c) { return c.id === id; })[0] || {};
      var cliente = Object.assign({}, prima, d, id ? { id: id } : {}); // email e note della rubrica restano
      return window.Rubrica.salva(cliente);
    }).then(function (salvato) {
      form.dataset.clienteId = salvato.id;
      clienti = null;
      statoCliente(id ? 'Rubrica aggiornata ✓' : 'Salvato in rubrica ✓', true);
      saveDraft();
    }).catch(function (e) { statoCliente(e.message); })
      .then(function () { btn.disabled = false; });
  });

  /* Arrivo dalla rubrica con "Nuovo conto": /admin/preventivo.html?cliente=ID */
  var daRubrica = new URLSearchParams(location.search).get('cliente');
  if (daRubrica) {
    caricaClienti().then(function () {
      var c = (clienti || []).filter(function (x) { return x.id === daRubrica; })[0];
      history.replaceState(null, '', '/admin/preventivo.html');
      if (c) apriEditor({ cliente: c, cliente_id: c.id, voci: [{}] });
    });
  }

  /* Arrivo da una richiesta del sito con "Crea preventivo": /admin/preventivo.html?richiesta=1 */
  if (new URLSearchParams(location.search).get('richiesta')) {
    var rq = null;
    try { rq = JSON.parse(sessionStorage.getItem('rd-richiesta') || 'null'); sessionStorage.removeItem('rd-richiesta'); } catch (e) { rq = null; }
    history.replaceState(null, '', '/admin/preventivo.html');
    if (rq) {
      var mq = parseFloat(String(rq.mq || '').replace(',', '.'));
      apriEditor({
        tipo: 'preventivo',
        cliente: { nome: rq.nome || '', telefono: rq.telefono || '', indirizzo: rq.comune || '' },
        oggetto: rq.lavoro && rq.lavoro !== 'Altro' ? rq.lavoro : '',
        cantiere: rq.comune || '',
        voci: [{ descrizione: rq.lavoro && rq.lavoro !== 'Altro' ? rq.lavoro : '', unita: isFinite(mq) ? 'mq' : '', quantita: isFinite(mq) ? mq : null }],
      });
    }
  }

  /* Arrivo dal gestionale con "Crea conto PDF" di un consuntivo: /admin/preventivo.html?conto=1 */
  if (new URLSearchParams(location.search).get('conto')) {
    var dc = null;
    try { dc = JSON.parse(sessionStorage.getItem('rd-conto') || 'null'); sessionStorage.removeItem('rd-conto'); } catch (e) { dc = null; }
    history.replaceState(null, '', '/admin/preventivo.html');
    if (dc && dc.voci && dc.voci.length) apriEditor(dc);
  }

  /* ---------- archivio: salvataggio e riapertura dei documenti ---------- */
  function statoDoc(t, ok) { var el = $('#stato-doc'); el.textContent = t || ''; el.classList.toggle('ok', !!ok); }
  function salvaDocumento() {
    var dati = leggiForm();
    if (!dati.voci.length) return Promise.reject(new Error('Aggiungi almeno una voce prima di salvare.'));
    dati.id = form.dataset.docId || undefined;
    dati.foto = fotoLavori.map(function (f) { return { src: f.src, didascalia: f.didascalia || '' }; });
    return window.Api('POST', '/api/documenti', dati).then(function (j) {
      form.dataset.docId = j.documento.id;
      saveDraft();
      statoDoc('Salvato nell\'archivio alle ' + new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + ' ✓', true);
      return j.documento;
    });
  }
  $('#salva-doc').addEventListener('click', function () {
    var btn = this; btn.disabled = true; errore($('#err-pdf'));
    salvaDocumento().catch(function (e) { errore($('#err-pdf'), e.message); }).then(function () { btn.disabled = false; });
  });
  form.addEventListener('input', function () {
    if (form.dataset.docId && $('#stato-doc').classList.contains('ok')) statoDoc('Modifiche non ancora salvate nell\'archivio.');
  });

  /* Riapertura dall'archivio: /admin/preventivo.html?doc=ID (con &copia=1 diventa un documento nuovo) */
  var qs = new URLSearchParams(location.search), daArchivio = qs.get('doc');
  if (daArchivio) {
    window.Api('GET', '/api/documenti?id=' + encodeURIComponent(daArchivio)).then(function (j) {
      var d = j.documento, copia = qs.get('copia');
      history.replaceState(null, '', '/admin/preventivo.html');
      if (copia) { d.data = new Date().toISOString().slice(0, 10); d.valido_fino = ''; d.acconti = []; }
      apriEditor(Object.assign({}, d, { doc_id: copia ? '' : d.id, consuntivo_id: copia ? '' : d.consuntivo_id, _daArchivio: true }), true);
      if (d.consuntivo_id && !copia) {
        var back = document.createElement('a');
        back.className = 'btn btn--ink da-gestionale'; back.href = '/admin/cantieri.html#consuntivo/' + encodeURIComponent(d.consuntivo_id);
        back.textContent = '← Torna al consuntivo del cantiere';
        var dove = document.querySelector('main') || document.body; dove.insertBefore(back, dove.firstChild);
      }
      statoDoc(copia ? 'Copia di un documento dell\'archivio: verrà salvata come documento nuovo.' : 'Aperto dall\'archivio. Le modifiche si salvano con "Salva nell\'archivio" o scaricando il PDF.', !copia);
    }).catch(function (e) { errore($('#err-foto'), e.message); });
  }

  /* ---------- PDF: una sola funzione per anteprima e download ---------- */
  function creaPdf() {
    var dati = leggiForm();
    if (!dati.voci.length) return Promise.reject(new Error('Aggiungi almeno una voce.'));
    dati.foto = fotoLavori.map(function (f) { return { src: f.src, didascalia: f.didascalia || '' }; });
    /* Vercel accetta richieste fino a 4,5 MB: se le foto superano il
       limite le riduciamo ancora, solo per questo invio. */
    var corpo = JSON.stringify(dati);
    var pronto = corpo.length < 4.2e6 ? Promise.resolve(corpo) :
      Promise.all(dati.foto.map(function (f) {
        return riduci(f.src, 900, 0.6).then(function (src) { return { src: src, didascalia: f.didascalia }; });
      })).then(function (ff) {
        dati.foto = ff;
        var c = JSON.stringify(dati);
        if (c.length >= 4.2e6) throw new Error('Troppe foto per un solo PDF: rimuovine qualcuna e riprova.');
        return c;
      });
    return pronto.then(function (body) {
      return fetch('/api/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body });
    }).then(function (res) {
      if (sessioneScaduta(res)) return new Promise(function () {}); // si va al login
      if (res.status === 413) throw new Error('Le foto sono troppo pesanti per un solo PDF: rimuovine qualcuna.');
      if (!res.ok) return res.json().then(function (j) { throw new Error(j.errore || 'Errore ' + res.status); });
      var nome = (/filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '') || [])[1] || 'conto.pdf';
      return res.blob().then(function (b) { return { url: URL.createObjectURL(b), nome: nome }; });
    });
  }

  function scarica(pdf) {
    var a = document.createElement('a');
    a.href = pdf.url; a.download = pdf.nome;
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* Pulsante occupato mentre il PDF si crea; gli altri restano fermi. */
  function conPulsante(btn, testo, lavoro) {
    var err = $('#err-pdf'), prima = btn.textContent;
    errore(err);
    $('#crea').disabled = $('#anteprima').disabled = true;
    btn.textContent = testo;
    return lavoro().catch(function (e) { errore(err, e.message || 'Il PDF non è stato creato. Riprova.'); })
      .then(function () { $('#crea').disabled = $('#anteprima').disabled = false; btn.textContent = prima; });
  }

  var ultimo = null; // l'ultimo PDF creato, per liberarne la memoria
  function tieni(pdf) { if (ultimo) URL.revokeObjectURL(ultimo.url); ultimo = pdf; return pdf; }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    conPulsante($('#crea'), 'Creo il PDF…', function () {
      /* il documento scaricato finisce anche nell'archivio; se il database
         non risponde il PDF si scarica comunque */
      return salvaDocumento().catch(function (e) { statoDoc('PDF creato, ma non salvato nell\'archivio: ' + e.message); })
        .then(creaPdf).then(tieni).then(scarica);
    });
  });

  /* Anteprima. Sul computer: finestra sopra il modulo con il PDF, da
     stampare o scaricare. Su iPhone, iPad e Android un PDF dentro la pagina
     mostra solo la prima pagina (o niente), quindi si apre nel visualizzatore
     del telefono, che ha già Stampa e Condividi. La scheda va aperta subito, al tocco:
     aperta dopo l'attesa verrebbe bloccata come popup. */
  var IOS = /iPad|iPhone|iPod|Android/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var dlg = $('#anteprima-dlg'), frame = $('#anteprima-frame');
  $('#anteprima').addEventListener('click', function () {
    var scheda = IOS ? window.open('', '_blank') : null;
    conPulsante($('#anteprima'), 'Preparo l\'anteprima…', function () {
      return creaPdf().then(tieni).then(function (pdf) {
        if (IOS) {
          if (scheda) scheda.location.href = pdf.url; else location.href = pdf.url;
          return;
        }
        frame.src = pdf.url;
        $('#anteprima-nome').textContent = pdf.nome;
        dlg.showModal();
      }).catch(function (e) { if (scheda) scheda.close(); throw e; });
    });
  });
  $('#anteprima-stampa').addEventListener('click', function () {
    try { frame.contentWindow.focus(); frame.contentWindow.print(); }
    catch (e) { window.open(ultimo.url, '_blank'); } // se il browser non stampa da qui, il PDF in una scheda
  });
  $('#anteprima-scarica').addEventListener('click', function () { if (ultimo) scarica(ultimo); });
  $('#anteprima-chiudi').addEventListener('click', function () { dlg.close(); });
  dlg.addEventListener('close', function () { frame.src = 'about:blank'; $('#anteprima').focus(); });
})();
