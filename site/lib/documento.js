/* Un preventivo o conto come arriva dal modulo, ripulito: usato sia per il
   PDF sia per l'archivio, così i due vedono sempre gli stessi campi. */
const str = (v, max = 2000) => (typeof v === "string" ? v.slice(0, max) : "");
const n = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const MAX_FOTO = 24;
const FOTO = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export function pulisciDocumento(b) {
  const c = b.cliente || {};
  return {
    tipo: b.tipo === "conto" ? "conto" : "preventivo",
    numero: str(b.numero, 40),
    data: str(b.data, 10),
    cliente: { nome: str(c.nome, 200), indirizzo: str(c.indirizzo, 300), codice_fiscale_piva: str(c.codice_fiscale_piva, 40), telefono: str(c.telefono, 40) },
    cliente_id: /^[\w-]{8,60}$/.test(b.cliente_id || "") ? b.cliente_id : "",
    cantiere: str(b.cantiere, 300),
    oggetto: str(b.oggetto, 200),
    valido_fino: str(b.valido_fino, 10),
    voci: (Array.isArray(b.voci) ? b.voci : []).slice(0, 200).map((v) => ({
      descrizione: str(v.descrizione, 1000), dettaglio: str(v.dettaglio, 1000), unita: str(v.unita, 20),
      quantita: n(v.quantita), prezzo_unitario: n(v.prezzo_unitario), importo: n(v.importo),
      rif: /^[\w-]{8,60}$/.test(v.rif || "") ? v.rif : "", // riga del consuntivo da cui arriva
      iva: [0, 4, 5, 10, 22].includes(v.iva) ? v.iva : null, // aliquota della voce (vuota = quella del documento)
      bs: v.bs === true, // bene significativo (IVA agevolata 10% solo in parte)
    })),
    mostra_prezzi: b.mostra_prezzi === true,
    totale_manuale: n(b.totale_manuale),
    oneri_sicurezza: n(b.oneri_sicurezza),
    sconto_valore: n(b.sconto_valore),
    sconto_tipo: b.sconto_tipo === "importo" ? "importo" : "percentuale",
    iva_percentuale: n(b.iva_percentuale),
    acconti: (Array.isArray(b.acconti) ? b.acconti : []).slice(0, 40).map((a) => ({ descrizione: str(a.descrizione, 100), data: str(a.data, 10), importo: n(a.importo), rif: str(a.rif, 64) })), /* rif: acconto del cantiere (gestionale) */
    condizioni: (Array.isArray(b.condizioni) ? b.condizioni : []).slice(0, 30).map((x) => str(x, 500)),
    note: str(b.note, 4000),
    /* conto creato dal gestionale: da quale consuntivo arriva */
    consuntivo_id: /^[\w-]{8,60}$/.test(b.consuntivo_id || "") ? b.consuntivo_id : "",
    foto: (Array.isArray(b.foto) ? b.foto : []).slice(0, MAX_FOTO)
      .filter((f) => f && typeof f.src === "string" && FOTO.test(f.src))
      .map((f) => ({ src: f.src, didascalia: str(f.didascalia, 200) })),
  };
}

/* Per il PDF le foto servono come byte. */
export function fotoPerPdf(f) {
  const m = f.src.match(/^data:image\/(jpeg|png);base64,(.+)$/);
  return m ? { tipo: m[1] === "png" ? "png" : "jpg", bytes: Buffer.from(m[2], "base64"), didascalia: f.didascalia } : null;
}

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const round2 = (x) => Math.round(x * 100) / 100;

/* Importo di riga: quantità × prezzo quando ci sono entrambi, altrimenti
   l'importo scritto (le voci "a corpo" hanno spesso solo quello). */
export function importoVoce(v) {
  if (isNum(v.quantita) && isNum(v.prezzo_unitario)) return round2(v.quantita * v.prezzo_unitario);
  return isNum(v.importo) ? round2(v.importo) : 0;
}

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

export function totali(d) { return calcolaTotali(d); }

