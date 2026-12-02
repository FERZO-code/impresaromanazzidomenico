import { listaGestione, salvaGestione, eliminaGestione } from "../../../lib/db.js";
import { guard, risposta, idValido } from "../../../lib/risposte.js";

/* Gestionale cantieri: operai, cantieri (commesse), rapportini giornalieri
   e consuntivi. Un solo responsabile li aggiorna dall'area riservata.
   GET                              → { operai, cantieri, rapportini, consuntivi }
   POST { salva:[record], elimina:[id] } → salva/elimina insieme (es. un consuntivo
                                       e i rapportini i cui lavori vi entrano) */
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null; };
const data = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : "");
const id = (v) => (idValido(v) ? v : crypto.randomUUID());
const rif = (v) => (idValido(v) ? v : "");
const lista = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).map(fn).filter(Boolean) : []);
const uno = (v, ammessi) => (ammessi.includes(v) ? v : ammessi[0]);
/* aliquota IVA: 0 = senza IVA, null = non indicata (gli importi si intendono IVA inclusa) */
const iva = (v) => (v === "" || v == null ? null : [0, 4, 5, 10, 22].includes(Number(v)) ? Number(v) : null);

const SPESE = ["materiale", "trasporto", "noli", "subappalto", "smaltimento", "vitto", "altro"];
const CATEGORIE_COSTO = ["materiale", "trasporto", "noli", "subappalto", "smaltimento", "vitto", "cassa_edile", "contributi", "assicurazioni",
  "carburante", "attrezzature", "utenze", "consulenze", "tasse", "altro"];
const STATI_CANTIERE = ["attivo", "sospeso", "chiuso"];

const PULISCI = {
  operaio: (r) => ({
    nome: str(r.nome, 120), mansione: str(r.mansione, 80), telefono: str(r.telefono, 40),
    costo_orario: num(r.costo_orario), cantiere_id: rif(r.cantiere_id), attivo: r.attivo !== false, note: str(r.note, 1000),
  }),
  cantiere: (r) => ({
    codice: str(r.codice, 30), nome: str(r.nome, 160), cliente_id: rif(r.cliente_id), cliente_nome: str(r.cliente_nome, 200),
    indirizzo: str(r.indirizzo, 300), preventivo_id: rif(r.preventivo_id), importo_contratto: num(r.importo_contratto),
    stato: uno(r.stato, STATI_CANTIERE), data_inizio: data(r.data_inizio), data_fine: data(r.data_fine), note: str(r.note, 2000),
    iva: iva(r.iva), /* IVA predefinita del cantiere (acconti) */
    /* acconti ricevuti dal cliente: si inseriscono poi nei consuntivi (conto) */
    acconti: lista(r.acconti, 200, (a) => (a && num(a.importo) > 0 ? {
      id: id(a.id), data: data(a.data) || new Date().toISOString().slice(0, 10), importo: num(a.importo),
      metodo: uno(a.metodo, ["bonifico", "assegno", "contanti", "altro"]), descrizione: str(a.descrizione, 100), note: str(a.note, 500), iva: iva(a.iva),
    } : null)),
  }),
  rapportino: (r) => ({
    data: data(r.data) || new Date().toISOString().slice(0, 10), cantiere_id: rif(r.cantiere_id), meteo: str(r.meteo, 40),
    ore: lista(r.ore, 60, (o) => (o && rif(o.operaio_id) && num(o.ore) > 0 ? { operaio_id: o.operaio_id, ore: Math.min(num(o.ore), 24) } : null)),
    lavori: lista(r.lavori, 80, (l) => {
      if (!l || !str(l.descrizione, 300)) return null;
      /* un lavoro può entrare in più consuntivi (segnalato in rosso nel gestionale);
         consuntivo_id resta il primo, per i dati salvati prima */
      const cons = [...new Set([rif(l.consuntivo_id), ...lista(l.consuntivi, 20, (x) => rif(x) || null)].filter(Boolean))];
      return { id: id(l.id), descrizione: str(l.descrizione, 300), unita: str(l.unita, 12), quantita: num(l.quantita), consuntivo_id: cons[0] || "", consuntivi: cons };
    }),
    spese: lista(r.spese, 60, (s) => (s && num(s.importo) ? { id: id(s.id), categoria: uno(s.categoria, SPESE), descrizione: str(s.descrizione, 200), importo: num(s.importo), iva: iva(s.iva) } : null)),
    note: str(r.note, 3000),
  }),
  costo: (r) => ({
    data: data(r.data) || new Date().toISOString().slice(0, 10), cantiere_id: rif(r.cantiere_id), categoria: uno(r.categoria, CATEGORIE_COSTO),
    descrizione: str(r.descrizione, 300), fornitore: str(r.fornitore, 160), importo: num(r.importo), iva: iva(r.iva), pagato: r.pagato !== false, note: str(r.note, 2000),
    allegati: lista(r.allegati, 20, (a) => (a && rif(a.id) ? { id: a.id, nome: str(a.nome, 160), tipo: str(a.tipo, 80), dimensione: Number(a.dimensione) || 0 } : null)),
  }),
  consuntivo: (r) => ({
    numero: str(r.numero, 30), data: data(r.data) || new Date().toISOString().slice(0, 10), cantiere_id: rif(r.cantiere_id),
    titolo: str(r.titolo, 200), stato: uno(r.stato, ["bozza", "definitivo"]), conto_id: rif(r.conto_id),
    righe: lista(r.righe, 200, (g) => (g && str(g.descrizione, 300) ? {
      id: id(g.id), descrizione: str(g.descrizione, 300), unita: str(g.unita, 12), quantita: num(g.quantita), prezzo_unitario: num(g.prezzo_unitario),
      origini: lista(g.origini, 400, (o) => (o && rif(o.rapportino_id) && rif(o.lavoro_id) ? { rapportino_id: o.rapportino_id, lavoro_id: o.lavoro_id } : null)),
    } : null)),
    note: str(r.note, 3000),
    acconti: lista(r.acconti, 200, (x) => rif(x) || null), /* id degli acconti del cantiere inseriti in questo conto */
    costi: lista(r.costi, 300, (x) => rif(x) || null), /* id dei costi del cantiere riaddebitati in questo conto */
    ricarico: num(r.ricarico), /* % aggiunta ai costi riaddebitati */
  }),
  /* dati annuali del bilancio (riclassificato), per gli indici della dashboard */
  bilancio: (r) => {
    const anno = Math.trunc(Number(r.anno));
    const v = {};
    for (const k of VOCI_BILANCIO) v[k] = num(r[k]);
    return { anno: anno >= 2000 && anno <= 2100 ? anno : null, data: anno >= 2000 && anno <= 2100 ? `${anno}-12-31` : "", ...v, note: str(r.note, 2000) };
  },
};
const VOCI_BILANCIO = ["ricavi", "costo_venduto", "risultato_operativo", "utile_netto", "liquidita", "crediti_clienti", "rimanenze", "altre_correnti",
  "immobilizzazioni", "passivo_corrente", "debiti_fornitori", "debiti_lungo", "capitale_proprio", "wacc", "aliquota"];

function pulisci(r) {
  const fn = r && PULISCI[r.tipo];
  if (!fn) return null;
  const out = { id: id(r.id), tipo: r.tipo, ...fn(r), aggiornato: new Date().toISOString() };
  if (r.tipo === "operaio" && !out.nome) return null;
  if (r.tipo === "cantiere" && !out.nome) return null;
  if (r.tipo === "costo" && (!out.descrizione || !out.importo)) return null;
  if ((r.tipo === "rapportino" || r.tipo === "consuntivo") && !out.cantiere_id) return null;
  if (r.tipo === "bilancio" && !out.anno) return null;
  return out;
}

export async function GET(request) {
  return (await guard(request)) || risposta(async () => {
    const tutti = await listaGestione();
    const per = (t) => tutti.filter((r) => r.tipo === t);
    return Response.json({ operai: per("operaio"), cantieri: per("cantiere"), rapportini: per("rapportino"), consuntivi: per("consuntivo"), costi: per("costo"), bilanci: per("bilancio") });
  });
}

export async function POST(request) {
  const no = await guard(request);
  if (no) return no;
  const b = await request.json().catch(() => null);
  if (!b) return Response.json({ errore: "Dati non leggibili." }, { status: 400 });
  const grezzi = Array.isArray(b.salva) ? b.salva.slice(0, 500) : [];
  const salva = grezzi.map(pulisci);
  if (salva.some((r) => !r)) return Response.json({ errore: "Dati incompleti: controlla nome, cantiere, data, descrizione e importo." }, { status: 400 });
  const elimina = (Array.isArray(b.elimina) ? b.elimina : []).filter(idValido).slice(0, 500);
  return risposta(async () => {
    await salvaGestione(salva);
    await eliminaGestione(elimina);
    return Response.json({ salvati: salva, eliminati: elimina });
  });
}
