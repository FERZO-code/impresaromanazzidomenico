import { salvaAllegato, leggiAllegato, eliminaAllegato } from "../../../lib/db.js";
import { guard, risposta, idValido } from "../../../lib/risposte.js";

/* Documenti allegati ai costi (fatture, ricevute, cassa edile, F24…).
   POST {costo_id, nome, tipo, dati: base64} → { allegato }
   GET  ?id=                                 → il file (si apre nel browser)
   DELETE ?id=                               → elimina */
const TIPI = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;
const MAX = 3 * 1024 * 1024; // 3 MB per file (il limite di Vercel per richiesta è 4,5 MB)

export async function POST(request) {
  const no = await guard(request);
  if (no) return no;
  const b = await request.json().catch(() => null);
  if (!b || !idValido(b.costo_id)) return Response.json({ errore: "Costo non valido." }, { status: 400 });
  if (!TIPI.test(b.tipo || "")) return Response.json({ errore: "Si possono allegare solo PDF e foto (JPG, PNG)." }, { status: 400 });
  const dati = typeof b.dati === "string" ? b.dati.replace(/^data:[^,]*,/, "") : "";
  const dimensione = Math.floor(dati.length * 3 / 4);
  if (!dati || dimensione > MAX) return Response.json({ errore: "Il file è troppo grande: massimo 3 MB." }, { status: 413 });
  const a = { id: crypto.randomUUID(), costo_id: b.costo_id, nome: String(b.nome || "documento").slice(0, 160), tipo: b.tipo, dimensione, dati };
  return risposta(async () => { await salvaAllegato(a); return Response.json({ allegato: { id: a.id, nome: a.nome, tipo: a.tipo, dimensione } }); });
}

export async function GET(request) {
  const no = await guard(request);
  if (no) return no;
  const id = new URL(request.url).searchParams.get("id");
  if (!idValido(id)) return Response.json({ errore: "Allegato non valido." }, { status: 400 });
  return risposta(async () => {
    const a = await leggiAllegato(id);
    if (!a) return Response.json({ errore: "Allegato non trovato." }, { status: 404 });
    const nome = encodeURIComponent(a.nome);
    return new Response(Buffer.from(a.dati, "base64"), { headers: {
      "Content-Type": a.tipo, "Content-Disposition": `inline; filename*=UTF-8''${nome}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  });
}

export async function DELETE(request) {
  const no = await guard(request);
  if (no) return no;
  const id = new URL(request.url).searchParams.get("id");
  if (!idValido(id)) return Response.json({ errore: "Allegato non valido." }, { status: 400 });
  return risposta(async () => Response.json({ eliminato: await eliminaAllegato(id) }));
}
