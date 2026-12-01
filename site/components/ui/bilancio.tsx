"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";

/* Vista "Bilancio" della dashboard: i dati annuali del bilancio (riclassificato) inseriti a mano
   e gli indici di bilancio con il loro significato: economici, di liquidità, patrimoniali,
   margini, albero del ROE ed EVA. Formule come nel corso di Ingegneria d'Impresa (indici di bilancio). */

export type VoceBilancio = "ricavi" | "costo_venduto" | "risultato_operativo" | "utile_netto" | "liquidita" | "crediti_clienti" | "rimanenze" | "altre_correnti"
  | "immobilizzazioni" | "passivo_corrente" | "debiti_fornitori" | "debiti_lungo" | "capitale_proprio" | "wacc" | "aliquota";
export type Bilancio = { id?: string; anno: number; note?: string } & Partial<Record<VoceBilancio, number | null>>;
export type DatiBilancio = { anni: Bilancio[]; stima: { anno: number; ricavi: number; risultato: number; copPrezzi: number | null } };

type Tono = "ok" | "warn" | "bad" | "info" | "na";
type N = number | null;
const TONO: Record<Tono, string> = { ok: "Bene", warn: "Attenzione", bad: "Critico", info: "Da leggere", na: "Mancano dati" };

const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format;
const eur = (v: N) => (v == null ? "—" : euro(v));
const pc = (v: N) => (v == null ? "—" : `${(v * 100).toLocaleString("it-IT", { maximumFractionDigits: 1 })}%`);
const x2 = (v: N) => (v == null ? "—" : v.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const gg = (v: N) => (v == null ? "—" : `${Math.round(v)} gg`);
const div = (a: N | undefined, b: N | undefined): N => (a == null || b == null || b === 0 ? null : a / b);
const soglia = (v: N, buono: number, medio: number, alto = true): Tono =>
  v == null ? "na" : alto ? (v >= buono ? "ok" : v >= medio ? "warn" : "bad") : (v <= buono ? "ok" : v <= medio ? "warn" : "bad");
const numero = (t: string): N => {
  const s = t.trim().replace(/\s|€|%/g, ""); if (!s) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/\.(?=\d{3}(\D|$))/g, ""));
  return Number.isFinite(n) ? n : null;
};

/* tutti gli indici di un anno (p = anno precedente, per la giacenza media delle scorte) */
function indici(b: Bilancio, p?: Bilancio) {
  const v = (k: VoceBilancio) => (b[k] == null ? null : (b[k] as number));
  const ac = ["liquidita", "crediti_clienti", "rimanenze", "altre_correnti"].some(k => v(k as VoceBilancio) != null)
    ? (v("liquidita") || 0) + (v("crediti_clienti") || 0) + (v("rimanenze") || 0) + (v("altre_correnti") || 0) : null;
  const imm = v("immobilizzazioni"), pcor = v("passivo_corrente"), dlt = v("debiti_lungo"), cp = v("capitale_proprio");
  const ci = ac != null && imm != null ? ac + imm : null;                               /* capitale investito = totale attivo */
  const fonti = cp != null && pcor != null ? cp + (dlt || 0) + pcor : null;              /* totale passivo */
  const ricavi = v("ricavi"), ro = v("risultato_operativo"), un = v("utile_netto");
  const immediate = ac != null ? ac - (v("rimanenze") || 0) : null;                      /* attività correnti senza le rimanenze */
  const giacenza = v("rimanenze") != null ? (p?.rimanenze != null ? ((v("rimanenze") as number) + (p.rimanenze as number)) / 2 : v("rimanenze")) : null;
  const wacc = v("wacc"), aliq = v("aliquota") ?? 24;
  const nopat = ro != null ? ro * (1 - aliq / 100) : null;
  return {
    ac, ci, fonti, immediate, nopat,
    roe: div(un, cp), roi: div(ro, ci), ros: div(ro, ricavi), roci: div(ricavi, ci), ignc: div(un, ro), leverage: div(ci, cp),
    current: div(ac, pcor), quick: div(immediate, pcor),
    dso: div(v("crediti_clienti"), ricavi) != null ? (div(v("crediti_clienti"), ricavi) as number) * 365 : null,
    dpo: div(v("debiti_fornitori"), ricavi) != null ? (div(v("debiti_fornitori"), ricavi) as number) * 365 : null,
    rotScorte: div(v("costo_venduto"), giacenza),
    autocopertura: div(cp, imm), copertura: cp != null ? div(cp + (dlt || 0), imm) : null,
    rigFonti: cp != null ? div(cp + (dlt || 0), pcor) : null, rigFinanz: div(ci, pcor), elasticita: div(ac, ci),
    ccn: ac != null && pcor != null ? ac - pcor : null, ms: cp != null && imm != null ? cp - imm : null,
    eva: nopat != null && wacc != null && ci != null ? nopat - (wacc / 100) * ci : null,
  };
}
type Indici = ReturnType<typeof indici>;

function Var({ ora, prima, punti, meglioAlto = true, giorni }: { ora: N; prima: N | undefined; punti?: boolean; meglioAlto?: boolean; giorni?: boolean }) {
  if (ora == null || prima == null) return null;
  const d = punti ? (ora - prima) * 100 : giorni ? ora - prima : prima === 0 ? null : (ora - prima) / Math.abs(prima) * 100;
  if (d == null) return null;
  if (Math.abs(d) < 0.5) return <span className="gd-var" data-tono="na">= come l'anno prima</span>;
  const su = d > 0;
  return <span className="gd-var" data-tono={su === meglioAlto ? "ok" : "bad"}>{su ? "▲ +" : "▼ −"}{Math.abs(d).toLocaleString("it-IT", { maximumFractionDigits: punti ? 1 : 0 })}{punti ? " pt" : giorni ? " gg" : "%"} sull'anno prima</span>;
}
function Kpi({ titolo, valore, tono, frase, formula, v }: { titolo: string; valore: string; tono: Tono; frase: string; formula: string; v?: ReactNode }) {
  return <article className="gd-kpi-eng" data-tono={tono}>
    <header><span>{titolo}</span><b className="gd-tono">{TONO[tono]}</b></header>
    <strong>{valore}</strong>{v}<p>{frase}</p><small>{formula}</small>
  </article>;
}
const Sezione = ({ titolo, sotto, children }: { titolo: string; sotto: string; children: ReactNode }) =>
  <section className="gd-bil-sez"><header><h2>{titolo}</h2><p>{sotto}</p></header><div className="gd-eng-grid">{children}</div></section>;

const CAMPI: { gruppo: string; voci: { k: VoceBilancio; label: string; aiuto?: string }[] }[] = [
  { gruppo: "Conto economico", voci: [
    { k: "ricavi", label: "Ricavi di vendita (fatturato)" },
    { k: "costo_venduto", label: "Costo del venduto", aiuto: "materie prime + variazione rimanenze; facoltativo" },
    { k: "risultato_operativo", label: "Risultato operativo (EBIT)", aiuto: "differenza tra valore e costi della produzione (A − B)" },
    { k: "utile_netto", label: "Utile netto" }] },
  { gruppo: "Attivo", voci: [
    { k: "liquidita", label: "Cassa e banche" },
    { k: "crediti_clienti", label: "Crediti verso clienti" },
    { k: "rimanenze", label: "Rimanenze", aiuto: "materiali e lavori in corso" },
    { k: "altre_correnti", label: "Altre attività a breve", aiuto: "crediti tributari, altri crediti entro l'anno" },
    { k: "immobilizzazioni", label: "Immobilizzazioni (attivo non corrente)", aiuto: "mezzi, attrezzature, immobili, al netto degli ammortamenti" }] },
  { gruppo: "Passivo", voci: [
    { k: "passivo_corrente", label: "Debiti a breve (passivo corrente)", aiuto: "tutto ciò che scade entro l'anno" },
    { k: "debiti_fornitori", label: "di cui debiti verso fornitori" },
    { k: "debiti_lungo", label: "Debiti a lungo termine", aiuto: "mutui, finanziamenti oltre l'anno, TFR" },
    { k: "capitale_proprio", label: "Capitale proprio (patrimonio netto)" }] },
  { gruppo: "Per l'EVA", voci: [
    { k: "wacc", label: "Costo medio del capitale (WACC) %", aiuto: "per esempio 8: rendimento minimo atteso da soci e banche" },
    { k: "aliquota", label: "Aliquota imposte sul reddito operativo %", aiuto: "se vuoto si usa 24" }] },
];

function Modulo({ anno: annoIniziale, base, stima, salva, elimina, chiudi, esistenti }: { anno: number; esistenti: number[]; base?: Bilancio; stima?: DatiBilancio["stima"]; salva: (b: Bilancio) => Promise<unknown>; elimina?: () => Promise<unknown>; chiudi: () => void }) {
  const [val, setVal] = useState<Record<string, string>>(() => Object.fromEntries(CAMPI.flatMap(g => g.voci).map(c => [c.k, base?.[c.k] == null ? "" : String(base[c.k]).replace(".", ",")])));
  const [stato, setStato] = useState("");
  const [anno, setAnno] = useState(annoIniziale);
  const b: Bilancio = { ...(base?.id ? { id: base.id } : {}), anno, ...Object.fromEntries(Object.entries(val).map(([k, t]) => [k, numero(t)])) };
  const i = indici(b);
  const sbilancio = i.ci != null && i.fonti != null && Math.abs(i.ci - i.fonti) > Math.max(1, i.ci * 0.005) ? i.ci - i.fonti : null;
  const invia = () => {
    if (!(anno >= 2000 && anno <= 2100)) { setStato("Scrivi un anno valido."); return; }
    if (!base && esistenti.includes(anno)) { setStato(`Il bilancio ${anno} c'è già: aprilo con "Modifica".`); return; }
    setStato("Salvo…"); salva(b).then(() => { setStato("Salvato ✓"); chiudi(); }).catch((e: Error) => setStato(e.message)); };
  return <form className="gd-bil-form" onSubmit={e => { e.preventDefault(); invia(); }}>
    {!base && <label className="gd-bil-anno"><span>Anno del bilancio</span><input type="number" inputMode="numeric" min={2000} max={2100} value={anno} onChange={e => setAnno(Number(e.target.value))} /></label>}
    <p className="gd-bil-aiuto">Prendi i numeri dal bilancio del commercialista (stato patrimoniale e conto economico). Si possono scrivere come 125.000 o 125000,50; i campi vuoti escludono solo gli indici che li usano.</p>
    {stima && stima.anno === anno && <p className="gd-bil-aiuto gd-bil-stima">Dal gestionale, quest'anno: lavoro prodotto <b>{euro(stima.ricavi)}</b>, risultato operativo stimato <b>{euro(stima.risultato)}</b>
      {stima.copPrezzi != null && stima.copPrezzi < 0.999 ? " (non tutti i lavori hanno un prezzo)" : ""}.
      <button type="button" className="gd-link" onClick={() => setVal(v => ({ ...v, ricavi: String(Math.round(stima.ricavi)), risultato_operativo: String(Math.round(stima.risultato)) }))}>Usa questi valori</button></p>}
    {CAMPI.map(g => <fieldset key={g.gruppo}><legend>{g.gruppo}</legend>
      {g.voci.map(c => <label key={c.k}><span>{c.label}{c.aiuto && <small>{c.aiuto}</small>}</span>
        <input inputMode="decimal" autoComplete="off" value={val[c.k]} onChange={e => setVal(v => ({ ...v, [c.k]: e.target.value }))} placeholder="—" /></label>)}
    </fieldset>)}
    <p className="gd-bil-check" data-tono={sbilancio == null ? "ok" : "bad"}>
      {i.ci == null || i.fonti == null ? "Inserisci attivo e passivo per controllare la quadratura."
        : sbilancio == null ? `Quadra: totale attivo ${euro(i.ci)} = totale passivo ${euro(i.fonti)}.`
        : `Non quadra: l'attivo (${euro(i.ci)}) è ${sbilancio > 0 ? "più alto" : "più basso"} del passivo (${euro(i.fonti)}) di ${euro(Math.abs(sbilancio))}. Controlla le voci.`}
    </p>
    <div className="gd-bil-azioni">
      <button type="submit" className="gd-primary">Salva {anno || ""}</button>
      <button type="button" className="gd-secondary" onClick={chiudi}>Annulla</button>
      {elimina && <button type="button" className="gd-secondary gd-danger" onClick={() => { if (confirm(`Eliminare i dati del bilancio ${anno}?`)) elimina().then(chiudi); }}>Elimina</button>}
      <span role="status">{stato}</span>
    </div>
  </form>;
}

/* albero del ROE: ROE = ROS × ROCI × Leverage × IGnC (ROI = ROS × ROCI) */
function Albero({ i }: { i: Indici }) {
  const nodo = (t: string, val: string, f: string, tono?: Tono) => <div className="gd-tree-n" data-tono={tono}><small>{t}</small><b>{val}</b><span>{f}</span></div>;
  return <div className="gd-tree">
    {nodo("ROE", pc(i.roe), "Utile netto ÷ Capitale proprio", soglia(i.roe, 0.1, 0.05))}
    <div className="gd-tree-l">
      <div className="gd-tree-g">
        {nodo("ROI", pc(i.roi), "Risultato operativo ÷ Capitale investito", soglia(i.roi, 0.08, 0.04))}
        <div className="gd-tree-l">{nodo("ROS", pc(i.ros), "Risultato operativo ÷ Ricavi", soglia(i.ros, 0.08, 0.03))}<i>×</i>{nodo("ROCI", x2(i.roci), "Ricavi ÷ Capitale investito")}</div>
      </div>
      <i>×</i>{nodo("Leverage", x2(i.leverage), "Capitale investito ÷ Capitale proprio", soglia(i.leverage, 2, 4, false))}
      <i>×</i>{nodo("IGnC", x2(i.ignc), "Utile netto ÷ Risultato operativo", soglia(i.ignc, 0.6, 0.4))}
    </div>
    <p className="gd-tree-frase">{i.roe == null ? "Servono utile, risultato operativo, ricavi, attivo e capitale proprio." :
      `Il ROE del ${pc(i.roe)} nasce da: margine sulle vendite ${pc(i.ros)} × rotazione del capitale ${x2(i.roci)} = ROI ${pc(i.roi)}; × leva finanziaria ${x2(i.leverage)}; × peso di interessi, imposte e voci straordinarie ${x2(i.ignc)}.`}</p>
  </div>;
}

export function BilancioView({ dati, salva, elimina }: { dati: DatiBilancio; salva?: (b: Bilancio) => Promise<unknown>; elimina?: (id: string) => Promise<unknown> }) {
  const anni = dati.anni;
  const [anno, setAnno] = useState<number | null>(anni[0]?.anno ?? null);
  const [modifica, setModifica] = useState<number | null>(null);
  useEffect(() => { if (anno == null && anni[0]) setAnno(anni[0].anno); }, [anni, anno]);
  const b = anni.find(a => a.anno === anno), p = anni.find(a => a.anno === (anno ?? 0) - 1);
  const i = useMemo(() => (b ? indici(b, p) : null), [b, p]);
  const ip = useMemo(() => (p ? indici(p, anni.find(a => a.anno === p.anno - 1)) : null), [p, anni]);
  const nuovoAnno = Math.max(new Date().getFullYear() - 1, ...anni.map(a => a.anno + 1).filter(a => a <= new Date().getFullYear()));

  if (modifica != null && salva) return <div className="gd-bil"><h2 className="gd-bil-t">{anni.some(a => a.anno === modifica) ? `Bilancio ${modifica}` : "Nuovo bilancio"}</h2>
    <Modulo anno={modifica} esistenti={anni.map(a => a.anno)} base={anni.find(a => a.anno === modifica)} stima={dati.stima} salva={x => salva(x).then(() => setAnno(x.anno))}
      elimina={elimina && anni.find(a => a.anno === modifica)?.id ? () => elimina(anni.find(a => a.anno === modifica)!.id!).then(() => setAnno(null)) : undefined}
      chiudi={() => setModifica(null)} /></div>;

  return <div className="gd-bil">
    <div className="gd-bil-anni" role="group" aria-label="Anno">
      {anni.map(a => <button type="button" key={a.anno} aria-pressed={a.anno === anno} onClick={() => setAnno(a.anno)}>{a.anno}</button>)}
      {salva && <button type="button" className="gd-bil-add" onClick={() => setModifica(nuovoAnno)}>+ Aggiungi anno</button>}
      {salva && b && <button type="button" className="gd-bil-add" onClick={() => setModifica(b.anno)}>Modifica {b.anno}</button>}
    </div>

    {!b || !i ? <div className="gd-bil-vuoto"><b>Nessun bilancio inserito</b>
      <p>Inserisci i numeri dell'ultimo bilancio (bastano una dozzina di voci): la dashboard calcola redditività, liquidità, solidità patrimoniale ed EVA, e li spiega.
        Inserendo anche l'anno prima vedi come cambiano.</p>
      {salva && <button type="button" className="gd-primary" onClick={() => setModifica(nuovoAnno)}>Inserisci il bilancio {nuovoAnno}</button>}</div> : <>

      <Sezione titolo="Redditività" sotto="Quanto rende l'impresa: per i soci, per il capitale investito e sulle vendite">
        <Kpi titolo="ROE · redditività del capitale proprio" valore={pc(i.roe)} tono={soglia(i.roe, 0.1, 0.05)}
          frase={i.roe == null ? "Servono utile netto e capitale proprio." : `Ogni 100 € dei soci hanno reso ${x2((i.roe) * 100)} € di utile.${i.roe < 0.03 ? " Meno di un investimento senza rischio." : ""}`}
          formula="Utile netto ÷ Capitale proprio · bene ≥ 10%" v={<Var ora={i.roe} prima={ip?.roe} punti />} />
        <Kpi titolo="ROI · redditività del capitale investito" valore={pc(i.roi)} tono={soglia(i.roi, 0.08, 0.04)}
          frase={i.roi == null ? "Servono risultato operativo e attivo." : `L'attività tipica rende il ${pc(i.roi)} su tutto il capitale impiegato, prima di interessi e imposte.`}
          formula="Risultato operativo ÷ Capitale investito · bene ≥ 8%" v={<Var ora={i.roi} prima={ip?.roi} punti />} />
        <Kpi titolo="ROS · redditività delle vendite" valore={pc(i.ros)} tono={soglia(i.ros, 0.08, 0.03)}
          frase={i.ros == null ? "Servono risultato operativo e ricavi." : `Su 100 € fatturati restano ${x2((i.ros) * 100)} € di risultato operativo.`}
          formula="Risultato operativo ÷ Ricavi · bene ≥ 8%" v={<Var ora={i.ros} prima={ip?.ros} punti />} />
        <Kpi titolo="ROCI · rotazione del capitale investito" valore={x2(i.roci)} tono={i.roci == null ? "na" : "info"}
          frase={i.roci == null ? "Servono ricavi e attivo." : `Ogni euro investito genera ${x2(i.roci)} € di ricavi in un anno.`}
          formula="Ricavi ÷ Capitale investito · più alto = capitale usato meglio" v={<Var ora={i.roci} prima={ip?.roci} />} />
        <Kpi titolo="IGnC · incidenza gestione non caratteristica" valore={x2(i.ignc)} tono={i.ignc != null && i.ignc > 1 ? "info" : soglia(i.ignc, 0.6, 0.4)}
          frase={i.ignc == null ? "Servono utile netto e risultato operativo." : i.ignc > 1 ? "L'utile supera il risultato operativo: ci sono proventi straordinari o finanziari." : `Del risultato operativo arriva a utile il ${pc(i.ignc)}: il resto va in interessi, imposte e voci straordinarie.`}
          formula="Utile netto ÷ Risultato operativo · bene ≥ 0,6" v={<Var ora={i.ignc} prima={ip?.ignc} />} />
        <Kpi titolo="EVA · valore creato" valore={eur(i.eva)} tono={i.eva == null ? "na" : i.eva >= 0 ? "ok" : "bad"}
          frase={i.eva == null ? "Inserisci il WACC (costo medio del capitale) per calcolarlo." : i.eva >= 0 ? `Dopo aver remunerato tutto il capitale al ${b.wacc}%, l'impresa ha creato ${euro(i.eva)} di valore.` : `Il risultato non basta a remunerare il capitale al ${b.wacc}%: ${euro(-i.eva)} di valore distrutto.`}
          formula={`Risultato operativo × (1 − ${b.aliquota ?? 24}% imposte) − WACC × Capitale investito`} v={<Var ora={i.eva} prima={ip?.eva} />} />
      </Sezione>

      <section className="gd-bil-sez"><header><h2>Albero del ROE</h2><p>Da dove viene la redditività: vendite, uso del capitale, debiti, gestione non caratteristica</p></header><Albero i={i} /></section>

      <Sezione titolo="Liquidità e incassi" sotto="La capacità di pagare i debiti a breve e i tempi di incasso e pagamento">
        <Kpi titolo="Current ratio" valore={x2(i.current)} tono={soglia(i.current, 1.5, 1)}
          frase={i.current == null ? "Servono attività e debiti a breve." : i.current >= 1 ? `Le attività a breve coprono ${x2(i.current)} volte i debiti a breve.` : "Le attività a breve non bastano a coprire i debiti a breve: rischio di tensione di cassa."}
          formula="Attivo corrente ÷ Passivo corrente · bene ≥ 1,5" v={<Var ora={i.current} prima={ip?.current} />} />
        <Kpi titolo="Quick ratio" valore={x2(i.quick)} tono={soglia(i.quick, 1, 0.7)}
          frase={i.quick == null ? "Servono attività e debiti a breve." : `Senza contare le rimanenze, liquidità e crediti coprono ${x2(i.quick)} volte i debiti a breve.`}
          formula="Attività immediate (attivo corrente − rimanenze) ÷ Passivo corrente · bene ≥ 1" v={<Var ora={i.quick} prima={ip?.quick} />} />
        <Kpi titolo="Durata media dei crediti" valore={gg(i.dso)} tono={soglia(i.dso, 60, 90, false)}
          frase={i.dso == null ? "Servono crediti verso clienti e ricavi." : `I clienti pagano in media dopo ${Math.round(i.dso)} giorni.`}
          formula="Crediti ÷ Fatturato × 365 · bene ≤ 60 gg" v={<Var ora={i.dso} prima={ip?.dso} giorni meglioAlto={false} />} />
        <Kpi titolo="Durata media dei debiti" valore={gg(i.dpo)} tono={i.dpo == null ? "na" : i.dso != null && i.dso > i.dpo + 15 ? "warn" : "info"}
          frase={i.dpo == null ? "Servono debiti verso fornitori e ricavi." : i.dso != null && i.dso > i.dpo ? `Paghi i fornitori dopo ${Math.round(i.dpo)} giorni ma incassi dopo ${Math.round(i.dso)}: anticipi tu ${Math.round(i.dso - i.dpo)} giorni di lavoro ai clienti.` : i.dso != null ? `Paghi i fornitori dopo ${Math.round(i.dpo)} giorni, quando hai già incassato dai clienti (dopo ${Math.round(i.dso)}): bene per la cassa.` : `Paghi i fornitori in media dopo ${Math.round(i.dpo)} giorni.`}
          formula="Debiti verso fornitori ÷ Fatturato × 365 · confrontala con la durata dei crediti" v={<Var ora={i.dpo} prima={ip?.dpo} giorni />} />
        <Kpi titolo="Rotazione delle scorte" valore={i.rotScorte == null ? "—" : `${x2(i.rotScorte)} volte`} tono={i.rotScorte == null ? "na" : "info"}
          frase={i.rotScorte == null ? "Servono costo del venduto e rimanenze." : `Le rimanenze si rinnovano ${x2(i.rotScorte)} volte l'anno: ogni ${Math.round(365 / i.rotScorte)} giorni circa.`}
          formula="Costo del venduto ÷ Giacenza media (media con l'anno prima, se c'è)" v={<Var ora={i.rotScorte} prima={ip?.rotScorte} />} />
        <Kpi titolo="Capitale circolante netto" valore={eur(i.ccn)} tono={i.ccn == null ? "na" : i.ccn >= 0 ? "ok" : "bad"}
          frase={i.ccn == null ? "Servono attivo e passivo corrente." : i.ccn >= 0 ? `Dopo aver pagato tutti i debiti a breve con le attività a breve resterebbero ${euro(i.ccn)}.` : `Le attività a breve non coprono i debiti a breve: mancano ${euro(-i.ccn)}.`}
          formula="Attivo corrente − Passivo corrente · bene se positivo" v={<Var ora={i.ccn} prima={ip?.ccn} />} />
      </Sezione>

      <Sezione titolo="Solidità patrimoniale" sotto="Come sono finanziati mezzi e attrezzature, e quanto pesano i debiti">
        <Kpi titolo="Indice di indebitamento (leverage)" valore={x2(i.leverage)} tono={soglia(i.leverage, 2, 4, false)}
          frase={i.leverage == null ? "Servono attivo e capitale proprio." : `Per ogni euro dei soci l'impresa ne impiega ${x2(i.leverage)}: ${i.leverage <= 2 ? "debiti sotto controllo" : i.leverage <= 4 ? "debiti importanti" : "impresa molto indebitata"}.`}
          formula="Capitale investito ÷ Capitale proprio · bene ≤ 2" v={<Var ora={i.leverage} prima={ip?.leverage} meglioAlto={false} />} />
        <Kpi titolo="Tasso di autocopertura" valore={x2(i.autocopertura)} tono={soglia(i.autocopertura, 1, 0.7)}
          frase={i.autocopertura == null ? "Servono capitale proprio e immobilizzazioni." : i.autocopertura >= 1 ? "Mezzi e attrezzature sono pagati interamente con i soldi dei soci." : `Il capitale proprio copre il ${pc(i.autocopertura)} delle immobilizzazioni.`}
          formula="Capitale proprio ÷ Immobilizzazioni · bene ≥ 1" v={<Var ora={i.autocopertura} prima={ip?.autocopertura} />} />
        <Kpi titolo="Tasso di copertura" valore={x2(i.copertura)} tono={soglia(i.copertura, 1, 0.9)}
          frase={i.copertura == null ? "Servono capitale proprio e immobilizzazioni." : i.copertura >= 1 ? "Le immobilizzazioni sono finanziate con fonti a lungo termine: struttura equilibrata." : "Parte delle immobilizzazioni è pagata con debiti a breve: struttura squilibrata."}
          formula="(Capitale proprio + Debiti a lungo) ÷ Immobilizzazioni · bene ≥ 1" v={<Var ora={i.copertura} prima={ip?.copertura} />} />
        <Kpi titolo="Margine di struttura" valore={eur(i.ms)} tono={i.ms == null ? "na" : i.ms >= 0 ? "ok" : "warn"}
          frase={i.ms == null ? "Servono capitale proprio e immobilizzazioni." : i.ms >= 0 ? `Il capitale proprio supera le immobilizzazioni di ${euro(i.ms)}.` : `Mancano ${euro(-i.ms)} di capitale proprio per coprire le immobilizzazioni: le copre il debito.`}
          formula="Capitale proprio − Immobilizzazioni" v={<Var ora={i.ms} prima={ip?.ms} />} />
        <Kpi titolo="Rigidità delle fonti" valore={x2(i.rigFonti)} tono={i.rigFonti == null ? "na" : "info"}
          frase={i.rigFonti == null ? "Servono capitale proprio e passivo corrente." : `Le fonti stabili sono ${x2(i.rigFonti)} volte i debiti a breve: più è alto, meno si dipende dal breve termine.`}
          formula="(Capitale proprio + Debiti a lungo) ÷ Passivo corrente" v={<Var ora={i.rigFonti} prima={ip?.rigFonti} />} />
        <Kpi titolo="Rigidità dei finanziamenti" valore={x2(i.rigFinanz)} tono={i.rigFinanz == null ? "na" : "info"}
          frase={i.rigFinanz == null ? "Servono attivo e passivo corrente." : `Il capitale investito è ${x2(i.rigFinanz)} volte i debiti a breve.`}
          formula="Capitale investito ÷ Passivo corrente" v={<Var ora={i.rigFinanz} prima={ip?.rigFinanz} />} />
        <Kpi titolo="Elasticità del capitale investito" valore={pc(i.elasticita)} tono={i.elasticita == null ? "na" : "info"}
          frase={i.elasticita == null ? "Servono attivo corrente e immobilizzazioni." : `Il ${pc(i.elasticita)} dell'attivo torna liquido entro l'anno: più è alto, più l'impresa si adatta in fretta.`}
          formula="Attivo corrente ÷ Capitale investito" v={<Var ora={i.elasticita} prima={ip?.elasticita} punti />} />
      </Sezione>
      {b.note && <p className="gd-bil-aiuto">Note: {b.note}</p>}
    </>}
  </div>;
}
