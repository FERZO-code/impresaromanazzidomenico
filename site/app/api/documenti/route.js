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
  return risposta(async () => {
    const documento = await salvaDocumento(d);
    if (d.consuntivo_id) await allineaOrigine(d);
    return Response.json({ documento });
  });
}

/* Conto nato da un consuntivo del gestionale: se nell'editor cambi descrizione o unità
   di una riga collegata, la modifica torna al consuntivo e ai rapportini da cui arriva.
   Torna al consuntivo anche il prezzo unitario: il gestionale lo usa per stimare
   quanto vale il lavoro non ancora consuntivato. */
async function allineaOrigine(d) {
  const k = await leggiGestione(d.consuntivo_id);
  if (!k || k.tipo !== "consuntivo") return;
  const cambi = [];
  let prezzi = false;
  for (const v of d.voci) {
    const g = v.rif && k.righe.find((x) => x.id === v.rif);
    if (!g) continue;
    const p = Number.isFinite(v.prezzo_unitario) ? v.prezzo_unitario : null;
    if (p !== (g.prezzo_unitario ?? null)) { g.prezzo_unitario = p; prezzi = true; }
    if (!v.descrizione || (g.descrizione === v.descrizione && g.unita === v.unita)) continue;
    g.descrizione = v.descrizione; g.unita = v.unita;
    cambi.push(g);
  }
  if (!cambi.length) {
    if (prezzi) { k.aggiornato = new Date().toISOString(); await salvaGestione([k]); }
    return;
  }
  const ora = new Date().toISOString(), rapportini = new Map();
  for (const g of cambi) for (const o of g.origini) {
    const r = rapportini.get(o.rapportino_id) || (await leggiGestione(o.rapportino_id));
    if (!r) continue;
    r.lavori.forEach((l) => { if (l.id === o.lavoro_id) { l.descrizione = g.descrizione; l.unita = g.unita; } });
    r.aggiornato = ora; rapportini.set(r.id, r);
  }
  k.aggiornato = ora;
  await salvaGestione([k, ...rapportini.values()]);
}

export async function DELETE(request) {
  const no = await guard(request);
  if (no) return no;
  const id = new URL(request.url).searchParams.get("id");
  if (!idValido(id)) return Response.json({ errore: "Documento non valido." }, { status: 400 });
  return risposta(async () => Response.json({ eliminato: await eliminaDocumento(id) }));
}
