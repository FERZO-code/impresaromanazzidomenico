import { listaDocumenti, leggiDocumento, salvaDocumento, eliminaDocumento } from "../../../lib/db.js";
import { guard, risposta, idValido } from "../../../lib/risposte.js";
import { leggiGestione, salvaGestione } from "../../../lib/db.js";
import { pulisciDocumento, totali } from "../../../lib/documento.js";

/* Archivio di preventivi e conti.
   GET              → elenco (senza foto)
   GET ?id=         → documento completo, da riaprire nel modulo
   POST {id?, ...}  → salva (crea o aggiorna)
   DELETE ?id=      → elimina */
export async function GET(request) {
  const no = await guard(request);
  if (no) return no;
  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    if (!idValido(id)) return Response.json({ errore: "Documento non valido." }, { status: 400 });
    return risposta(async () => {
      const d = await leggiDocumento(id);
      return d ? Response.json({ documento: d }) : Response.json({ errore: "Documento non trovato: forse è stato eliminato." }, { status: 404 });
    });
  }
  return risposta(async () => Response.json({ documenti: await listaDocumenti() }));
}

export async function POST(request) {
  const no = await guard(request);
  if (no) return no;
  const b = await request.json().catch(() => null);
  if (!b || !Array.isArray(b.voci)) return Response.json({ errore: "Dati del documento mancanti." }, { status: 400 });
  const d = pulisciDocumento(b);
  d.id = idValido(b.id) ? b.id : crypto.randomUUID();
  d.aggiornato = new Date().toISOString();
  const t = totali(d);
  d._totale = t.totale;
  d._imponibile = t.imponibile; // il gestionale usa l'imponibile come "consuntivato"
  d._iva = t.iva; // IVA a debito del documento (gestionale)
  return risposta(async () => {
    const documento = await salvaDocumento(d);
    if (d.consuntivo_id) await allineaOrigine(d);
    return Response.json({ documento });
  });
}

/* Conto nato da un consuntivo del gestionale: quello che cambi nell'editor torna all'origine.
   - righe collegate (rif): descrizione e unità tornano al consuntivo e ai rapportini, il prezzo al consuntivo
     (il gestionale lo usa per stimare il valore del lavoro non ancora consuntivato);
   - acconti collegati (rif = acconto del cantiere): importo, data e descrizione tornano al cantiere,
     e l'elenco degli acconti inseriti torna al consuntivo (se ne togli uno qui, torna "da inserire"). */
async function allineaOrigine(d) {
  const k = await leggiGestione(d.consuntivo_id);
  if (!k || k.tipo !== "consuntivo") return;
  const ora = new Date().toISOString(), daSalvare = new Map();
  const cambia = (r) => { r.aggiornato = ora; daSalvare.set(r.id, r); };

  const cambi = [];
  for (const v of d.voci) {
    const g = v.rif && k.righe.find((x) => x.id === v.rif);
    if (!g) continue;
    const p = Number.isFinite(v.prezzo_unitario) ? v.prezzo_unitario : null;
    if (p !== (g.prezzo_unitario ?? null)) { g.prezzo_unitario = p; cambia(k); }
    if (!v.descrizione || (g.descrizione === v.descrizione && g.unita === v.unita)) continue;
    g.descrizione = v.descrizione; g.unita = v.unita;
    cambi.push(g); cambia(k);
  }
  for (const g of cambi) for (const o of g.origini) {
    const r = daSalvare.get(o.rapportino_id) || (await leggiGestione(o.rapportino_id));
    if (!r) continue;
    r.lavori.forEach((l) => { if (l.id === o.lavoro_id) { l.descrizione = g.descrizione; l.unita = g.unita; } });
    cambia(r);
  }

  const c = k.cantiere_id && (await leggiGestione(k.cantiere_id));
  if (c && c.tipo === "cantiere") {
    const delCantiere = new Map((c.acconti || []).map((a) => [a.id, a]));
    const collegati = (d.acconti || []).filter((a) => a.rif && delCantiere.has(a.rif));
    const ids = collegati.map((a) => a.rif), prima = k.acconti || [];
    if (ids.length !== prima.length || ids.some((x) => !prima.includes(x))) { k.acconti = ids; cambia(k); }
    for (const a of collegati) {
      const x = delCantiere.get(a.rif);
      if (!Number.isFinite(a.importo) || a.importo <= 0) continue;
      /* "Acconto" / "Acconto (bonifico)" è la descrizione automatica del gestionale: non la si copia nel cantiere */
      const descr = /^Acconto( \([a-z]+\))?$/.test(a.descrizione || "") && !x.descrizione ? "" : a.descrizione || "";
      if (x.importo !== a.importo || (a.data && x.data !== a.data) || (x.descrizione || "") !== descr) {
        x.importo = a.importo; if (a.data) x.data = a.data; x.descrizione = descr;
        cambia(c);
      }
    }
  }
  if (daSalvare.size) await salvaGestione([...daSalvare.values()]);
}

export async function DELETE(request) {
  const no = await guard(request);
  if (no) return no;
  const id = new URL(request.url).searchParams.get("id");
  if (!idValido(id)) return Response.json({ errore: "Documento non valido." }, { status: 400 });
  return risposta(async () => Response.json({ eliminato: await eliminaDocumento(id) }));
}
