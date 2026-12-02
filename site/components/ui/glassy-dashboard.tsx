"use client";

import { useId, useState, type CSSProperties, type ReactNode, useEffect, useRef, type MouseEvent } from "react";
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, Bell, BarChart3, Building2, CalendarX2, ChevronRight, CircleDollarSign, Clock3,
  ClipboardList, Download, Landmark, Ellipsis, Filter, HardHat, LayoutDashboard, ListChecks, Moon, Plus, Scale, Search, Sun, TrendingUp, Users, Wallet, X,
} from "lucide-react";
import { BilancioView, type Bilancio, type DatiBilancio } from "./bilancio";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import "./glassy-dashboard.css";

/* Dashboard "glassy" dell'area riservata, rimodellata sui dati del gestionale:
   rapportini, costi (manodopera e altri costi), consuntivi, cantieri e operai.
   I dati arrivano già calcolati da gestionale.js tramite la prop `dati(periodo)`. */

export type Periodo = "mese" | "scorso" | "30" | "anno" | "tutto";
export type Voce = { label: string; value: number };
export type DatiDashboard = {
  kpi: {
    costo: number; manodopera: number; spese: number; ore: number; oreSenzaCosto: number; consuntivato: number; acconti: number; accontiN: number;
    giorni: number; rapportini: number; attivi: number; cantieriTotali: number; daConsuntivare: number;
    mancanti: string[]; chiusi: number; margineConfermato: number | null; contratti: number; oggiFatto: boolean;
    daFatturare: { valore: number; giornate: number; senzaPrezzo: number; eta: number | null; acconti: number; residuo: number };
  };
  bilancio: DatiBilancio;
  iva: { debitoConti: number; debitoAcconti: number; debito: number; creditoCosti: number; creditoSpese: number; credito: number; saldo: number; senzaAliquota: number };
  soldi: { incassato: number; nelConti: number; daInserire: number; nDaInserire: number; totConti: number; daIncassare: number; passati: number;
    ultimi: { id: string; cid: string; cantiere: string; data: string; importo: number; netto: number; iva: string; metodo: string; conto: string | null; doppio: boolean }[] };
  rendimento: { ora: Rend; prima: Rend | null; avanzamenti: { id: string; nome: string; contratto: number; valore: number; costo: number; avanz: number; costoSuContratto: number; incassato: number; incassatoSuContratto: number }[] };
  serie: { labels: string[]; manodopera: number[]; spese: number[]; consuntivato: number[]; acconti: number[] };
  perCategoria: Voce[];
  perOperaio: Voce[];
  perCantiere: { id: string; label: string; manodopera: number; spese: number; consuntivato: number; acconti: number }[];
  produzione: { label: string; quantita: number; unita: string; giornate: number }[];
  ultimi: { id: string; data: string; cantiere: string; ore: number; lavori: number; spese: number }[];
  cantieri: { id: string; nome: string; stato: "attivo" | "sospeso" | "chiuso"; cliente: string; costo: number; consuntivato: number; acconti: number; daConsuntivare: number; contratto: number | null }[];
};
type N = number | null;
export type Rend = {
  acconti: number; accontiLiberi: number; consuntivato: number; entrate: number; costoTotale: number; copAcconti: N; margineEntrate: N;
  valore: number; costiDiretti: number; generali: number; manodopera: number; spese: number; ore: number; oreSenzaCosto: number; copPrezzi: N;
  cpi: N; contribuzione: N; netto: N; incManodopera: N; incSpese: N; resaOraria: N; costoOrario: N; mqGu: N; saturazione: N; copertura: N;
  giorniFeriali: number; giorniExtra: number; squadra: number;
  perCantiere: { id: string; nome: string; valore: number; costo: number; ore: number; acconti: number; cpi: N; margine: N; resaOraria: N; contratto: N }[];
};
export interface GlassyDashboardProps {
  dati: (periodo: Periodo) => DatiDashboard;
  vai: (hash: string) => void;
  vista?: string;
  salvaBilancio?: (b: Bilancio) => Promise<unknown>;
  nuovoAcconto?: () => void;
  eliminaBilancio?: (id: string) => Promise<unknown>;
  backgroundImage?: string;
  logo?: string;
  workspaceName?: string;
  panelFrost?: number;
  initialTheme?: "light" | "dark";
}

const PERIODI: { id: Periodo; label: string }[] = [
  { id: "mese", label: "Questo mese" }, { id: "scorso", label: "Mese scorso" }, { id: "30", label: "30 giorni" }, { id: "anno", label: "Anno" }, { id: "tutto", label: "Sempre" },
];

const numero = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });
const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format;
const euroK = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1 }).format;
const dataBreve = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("it-IT", { day: "2-digit", month: "short" });

type ChartTone = "coral" | "ink" | "teal" | "ochre" | "sky" | "sand" | "rust";
const TONI: ChartTone[] = ["ink", "coral", "sky", "sand", "teal", "rust", "ochre"];
type CountFormat = "numero" | "euro" | "euroK" | "percento" | "ore" | "segno";

const formatCount: Record<CountFormat, (v: number) => string> = {
  numero: v => numero.format(Math.round(v)),
  euro,
  euroK,
  percento: v => `${Math.round(v)}%`,
  ore: v => `${numero.format(v)} h`,
  segno: v => (v >= 0 ? "+" : "−") + euro(Math.abs(v)),
};

function Counter({ value, format = "numero" }: { value: number; format?: CountFormat }) {
  const text = formatCount[format](value);
  return <><span data-gd-count={value} data-format={format} aria-hidden="true">{text}</span><span className="gd-sr">{text}</span></>;
}

function Legend({ entries }: { entries: { label: string; tone: ChartTone }[] }) {
  return <div className="gd-legend">{entries.map(({ label, tone }) => <span key={label}><i data-tone={tone} aria-hidden="true" />{label}</span>)}</div>;
}

type Stack = { label: string; lower: number; upper: number; onClick?: () => void };

function StackChart({ items, labels, tones, format, title }: { items: Stack[]; labels: [string, string]; tones: [ChartTone, ChartTone]; format: (v: number) => string; title: string }) {
  const [active, setActive] = useState<number | null>(null);
  if (!items.length) return <p className="gd-empty">Nessun dato nel periodo.</p>;
  const max = Math.max(1, ...items.map(i => i.lower + i.upper)) * 1.11;
  const selected = active === null ? undefined : items[active];
  return <figure className="gd-stack" aria-label={title}>
    <div className="gd-stack-meta">
      <Legend entries={labels.map((label, i) => ({ label, tone: tones[i] }))} />
      {selected && <span className="gd-chart-readout">{selected.label} · {format(selected.lower + selected.upper)}</span>}
    </div>
    <div className="gd-stack-plot" style={{ "--gd-series-count": items.length } as CSSProperties} onMouseLeave={() => setActive(null)}>
      {items.map((item, i) => (
        <button type="button" className="gd-stack-column" key={item.label + i}
          aria-label={`${item.label}: ${format(item.lower)} ${labels[0]}, ${format(item.upper)} ${labels[1]}`} aria-pressed={active === i}
          onFocus={() => setActive(i)} onBlur={() => setActive(null)} onMouseEnter={() => setActive(i)}
          onClick={() => (active === i && item.onClick ? item.onClick() : setActive(i))}>
          <span className="gd-stack-track" aria-hidden="true">
            <span className="gd-stack-bar" style={{ height: `${(item.lower + item.upper) / max * 100}%` }}>
              <i data-tone={tones[1]} style={{ flexGrow: item.upper }} />
              <i data-tone={tones[0]} style={{ flexGrow: item.lower }} />
            </span>
          </span>
          <span className="gd-stack-label" aria-hidden="true">{item.label}</span>
        </button>
      ))}
    </div>
  </figure>;
}

type Point = [number, number];
function curve(points: Point[]) {
  return points.reduce((path, [x, y], i) => {
    if (i === 0) return `M ${x} ${y}`;
    const [px, py] = points[i - 1], mid = (x + px) / 2;
    return `${path} C ${mid} ${py}, ${mid} ${y}, ${x} ${y}`;
  }, "");
}

/* consuntivato e costi cumulati nel periodo: dove le linee si incrociano si va in pari */
function TrendChart({ labels, consuntivato, costi }: { labels: string[]; consuntivato: number[]; costi: number[] }) {
  const fillId = `rd-fill-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [active, setActive] = useState<number | null>(null);
  if (labels.length < 2) return <p className="gd-empty">Servono almeno due giornate di rapportini nel periodo per disegnare l'andamento.</p>;
  const H = 204, W = 600;
  const top = Math.max(1, ...consuntivato, ...costi) * 1.14;
  const pts = (v: number[]): Point[] => v.map((x, i) => [i * W / Math.max(1, v.length - 1), H - x / top * H]);
  const pC = pts(consuntivato), pK = pts(costi);
  const lineC = curve(pC);
  const p = active === null ? undefined : pC[active], k = active === null ? undefined : pK[active];
  const ticks = [top, top * .75, top * .5, top * .25, 0];
  const step = Math.ceil(labels.length / 7);
  return <figure aria-label="Consuntivato e costi cumulati">
    <div className="gd-revenue-main">
      <div className="gd-chart-y" aria-hidden="true">{ticks.map((v, i) => <span key={i}>{v === 0 ? "0" : euroK(v)}</span>)}</div>
      <div className="gd-line-plot" onMouseLeave={() => setActive(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--gd-flare)" stopOpacity=".32" /><stop offset="1" stopColor="var(--gd-flare)" stopOpacity=".02" />
          </linearGradient></defs>
          {ticks.map((t, i) => <line className="gd-grid-line" key={i} x1="0" x2={W} y1={H * i / 4} y2={H * i / 4} />)}
          <g className="gd-line-reveal">
            <path d={`${lineC} L ${W} ${H} H 0 Z`} fill={`url(#${fillId})`} />
            <path className="gd-chart-path" data-tone="coral" d={lineC} />
            <path className="gd-chart-path" data-tone="ink" d={curve(pK)} />
          </g>
          {p && k && <g>
            <line className="gd-line-cursor" x1={p[0]} x2={p[0]} y1="0" y2={H} />
            <circle cx={p[0]} cy={p[1]} r="4" fill="var(--gd-flare)" /><circle cx={k[0]} cy={k[1]} r="4" fill="var(--gd-graph-ink)" />
          </g>}
        </svg>
        <div className="gd-chart-zones">
          {labels.map((label, i) => <button type="button" key={label + i} aria-label={`${label}: consuntivato ${euro(consuntivato[i])}, costi ${euro(costi[i])}`}
            aria-pressed={active === i} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onMouseEnter={() => setActive(i)} onClick={() => setActive(i)} />)}
        </div>
        {active !== null && <div className="gd-line-tooltip" style={{ "--gd-tooltip-x": `${active / (labels.length - 1) * 100}%` } as CSSProperties}>
          <strong>Fino al {labels[active]}</strong>
          <span>Consuntivato + acconti <b>{euro(consuntivato[active])}</b></span>
          <span>Costi <b>{euro(costi[active])}</b></span>
          <span>Margine <b>{formatCount.segno(consuntivato[active] - costi[active])}</b></span>
        </div>}
      </div>
    </div>
    <div className="gd-chart-axis" aria-hidden="true">{labels.map((l, i) => <span key={l + i} style={{ visibility: i % step === 0 || i === labels.length - 1 ? "visible" : "hidden" }}>{l}</span>)}</div>
  </figure>;
}

/* ciambella interattiva: tocca una voce per evidenziarla */
function Donut({ items, format, totale }: { items: Voce[]; format: CountFormat; totale: string }) {
  const maskId = `rd-ring-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [active, setActive] = useState<number | null>(null);
  let voci = items.filter(v => v.value > 0).sort((a, b) => b.value - a.value);
  if (voci.length > 6) voci = [...voci.slice(0, 5), { label: "Altro", value: voci.slice(5).reduce((s, v) => s + v.value, 0) }];
  const tot = voci.reduce((s, v) => s + v.value, 0);
  if (!tot) return <p className="gd-empty">Nessun dato nel periodo.</p>;
  const mix = voci.map(v => v.value / tot * 100);
  return <div className="gd-device">
    <div className="gd-device-ring">
      <svg viewBox="0 0 124 124" aria-hidden="true">
        <defs><mask id={maskId}><circle className="gd-donut-draw" cx="62" cy="62" r="47" fill="none" stroke="white" strokeWidth="15" pathLength="100" strokeDasharray="100 0" transform="rotate(-90 62 62)" /></mask></defs>
        <circle cx="62" cy="62" r="47" fill="none" stroke="var(--gd-track)" strokeWidth="14" />
        <g mask={`url(#${maskId})`} transform="rotate(-90 62 62)">
          {mix.map((r, i) => <circle key={voci[i].label} cx="62" cy="62" r="47" pathLength="100" fill="none" strokeWidth="14" data-tone={TONI[i % TONI.length]}
            className="gd-device-segment" data-muted={active !== null && i !== active}
            strokeDasharray={`${Math.max(0, r - (mix.length > 1 ? 1.1 : 0))} 100`} strokeDashoffset={-mix.slice(0, i).reduce((s, v) => s + v, 0)} />)}
        </g>
      </svg>
      <div className="gd-device-total">
        <strong>{active === null ? <Counter value={tot} format={format} /> : formatCount[format](voci[active].value)}</strong>
        <span>{active === null ? totale : voci[active].label}</span>
      </div>
    </div>
    <div className="gd-device-list">
      {voci.map((v, i) => <button type="button" key={v.label} aria-pressed={active === i} aria-label={`${v.label}, ${Math.round(mix[i])}%`} onClick={() => setActive(active === i ? null : i)}>
        <span><i data-tone={TONI[i % TONI.length]} aria-hidden="true" />{v.label}</span>
        <span className="gd-mix-track" aria-hidden="true"><i className="gd-fill" data-tone={TONI[i % TONI.length]} style={{ width: `${mix[i]}%` }} /></span>
        <strong>{Math.round(mix[i])}%</strong>
      </button>)}
    </div>
  </div>;
}

function Panel({ title, subtitle, action, className = "", children }: { title: string; subtitle?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return <section className={`gd-panel ${className}`} data-gd-enter>
    <header className="gd-panel-head"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</header>
    {children}
  </section>;
}

type View = "panoramica" | "andamento" | "indicatori" | "cantieri" | "bilancio";

function Metric({ title, icon, value, format, detail, tone, badge, onClick }: {
  title: string; icon: ReactNode; value: number; format?: CountFormat; detail: string; tone?: "teal" | "flare"; badge?: { text: string; attention?: boolean; noArrow?: boolean }; onClick?: () => void;
}) {
  return <article className="gd-metric" data-tone={tone} data-gd-enter onClick={onClick} style={onClick ? { cursor: "pointer" } : undefined}>
    <div className="gd-metric-head"><span>{title}</span><span className="gd-metric-icon" aria-hidden="true">{icon}</span></div>
    <strong className="gd-metric-value"><Counter value={value} format={format} /></strong>
    <div className="gd-metric-caption">
      {badge && <span className="gd-delta" data-attention={badge.attention}>{badge.noArrow ? null : badge.attention ? <ArrowDownRight aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}{badge.text}</span>}
      <span>{detail}</span>
    </div>
  </article>;
}

function Badge({ text, state }: { text: string; state: "teal" | "coral" | "ink" }) {
  return <span className="gd-status" data-state={state}><i aria-hidden="true" />{text}</span>;
}

function UltimiRapportini({ d, vai }: { d: DatiDashboard; vai: (h: string) => void }) {
  const [q, setQ] = useState("");
  const [cant, setCant] = useState("Tutti i cantieri");
  const nomi = Array.from(new Set(d.ultimi.map(r => r.cantiere)));
  const show = d.ultimi.filter(r => r.cantiere.toLowerCase().includes(q.trim().toLowerCase()) && (cant === "Tutti i cantieri" || r.cantiere === cant)).slice(0, 12);
  return <Panel title="Ultimi rapportini" subtitle="Tocca una riga per aprire la giornata" className="gd-activity" action={
    <div className="gd-table-tools">
      <label className="gd-search"><Search aria-hidden="true" /><input type="search" placeholder="Cerca cantiere" aria-label="Cerca cantiere" value={q} onChange={e => setQ(e.target.value)} /></label>
      <label className="gd-filter"><Filter aria-hidden="true" /><select aria-label="Filtra per cantiere" value={cant} onChange={e => setCant(e.target.value)}>
        {["Tutti i cantieri", ...nomi].map(n => <option key={n}>{n}</option>)}
      </select></label>
    </div>}>
    <div className="gd-table-scroll">
      <table><thead><tr><th scope="col">Cantiere</th><th scope="col">Data</th><th scope="col">Ore</th><th scope="col">Costi</th><th scope="col">Lavori</th></tr></thead>
        <tbody>{show.map(r => <tr key={r.id} onClick={() => vai("#rapportino/" + r.id)}>
          <td>{r.cantiere}</td><td>{dataBreve(r.data)}</td><td>{numero.format(r.ore)} h</td><td>{r.spese ? euro(r.spese) : "—"}</td>
          <td>{r.lavori ? <Badge text={`${r.lavori} ${r.lavori === 1 ? "lavoro" : "lavori"}`} state="teal" /> : <Badge text="Nessuno" state="ink" />}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {show.length === 0 && <p className="gd-empty" role="status">Nessun rapportino.</p>}
  </Panel>;
}

function Panoramica({ d, vai, open, soldi }: { d: DatiDashboard; vai: (h: string) => void; open: (v: View) => void; soldi?: () => void }) {
  const k = d.kpi, entrate = k.consuntivato + k.acconti, margine = entrate - k.costo, copertura = k.costo ? entrate / k.costo * 100 : 0;
  return <div className="gd-command-grid">
    <Panel title="Margine del periodo" subtitle="Consuntivato + acconti meno costi: indicativo finché il cantiere non è chiuso" className="gd-balance" action={<span className="gd-unit">EUR</span>}>
      <div className="gd-balance-number" data-neg={margine < 0}><Counter value={margine} format="segno" /></div>
      <div className="gd-balance-change"><span className="gd-delta" data-attention={copertura < 100}>{copertura < 100 ? <ArrowDownRight aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}{Math.round(copertura)}%</span><span>dei costi coperti da consuntivato e acconti</span></div>
      <div className="gd-balance-actions">
        <button type="button" className="gd-primary gd-flare" onClick={() => vai("#rapportino")}><Plus aria-hidden="true" />Rapportino</button>
        {soldi && <button type="button" className="gd-primary gd-soldi" onClick={soldi}><Plus aria-hidden="true" />Soldi</button>}
        <button type="button" className="gd-secondary" onClick={() => open("andamento")}>Andamento <ArrowRight aria-hidden="true" /></button>
      </div>
      <div className="gd-streams" aria-label="Composizione">
        <div><span>Manodopera</span><strong>{euro(k.manodopera)}</strong></div>
        <div><span>Costi</span><strong>{euro(k.spese)}</strong></div>
        <div><span>Consuntivato</span><strong>{euro(k.consuntivato)}</strong></div>
        <div className="is-acc"><span>Acconti</span><strong>{euro(k.acconti)}</strong></div>
      </div>
    </Panel>
    <div className="gd-summary">
      <Metric title="Ore lavorate" icon={<Clock3 />} value={k.ore} format="ore" tone="teal" detail={`${k.giorni} giorni con rapportino`} />
      <Metric title="Costo totale" icon={<Wallet />} value={k.costo} format="euro" detail="Manodopera + costi del periodo" />
      <Metric title="Da consuntivare" icon={<ListChecks />} value={k.daConsuntivare} detail="Lavori non ancora in un consuntivo" tone={k.daConsuntivare ? "flare" : undefined} onClick={() => vai("#lavori")} />
      <Metric title="Senza rapportino" icon={<CalendarX2 />} value={k.mancanti.length} detail="Giorni feriali delle ultime 2 settimane" badge={k.mancanti.length ? { text: "da controllare", attention: true } : undefined} />
    </div>
    <Panel title="Costi per giorno" subtitle="Manodopera e costi registrati nei rapportini" className="gd-command-chart">
      <StackChart items={d.serie.labels.map((l, i) => ({ label: l, lower: d.serie.manodopera[i], upper: d.serie.spese[i] })).slice(-14)}
        labels={["Manodopera", "Costi"]} tones={["ink", "coral"]} format={euro} title="Costi per giorno" />
    </Panel>
    <div className="gd-command-side">
      <Panel title="Copertura dei costi" subtitle="Quanta parte dei costi è coperta da consuntivato e acconti" className="gd-capacity">
        <div className="gd-capacity-track" data-low={copertura < 100} role="meter" aria-label="Copertura dei costi" aria-valuenow={Math.round(copertura)} aria-valuemin={0} aria-valuemax={100}>
          <span className="gd-fill" style={{ width: `${Math.min(100, copertura)}%` }} />
        </div>
        <div className="gd-capacity-label"><span><strong>{euro(entrate)}</strong> consuntivato + acconti</span><span>{euro(k.costo)} di costi</span></div>
      </Panel>
      <Panel title="Oggi" subtitle={new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })} className="gd-approvals">
        <div className="gd-approval-content" data-warn={!k.oggiFatto}><span className="gd-list-icon"><ClipboardList aria-hidden="true" /></span>
          <div><strong>{k.oggiFatto ? "Rapportino inserito" : "Rapportino da inserire"}</strong><small>{k.oggiFatto ? "Puoi aggiungerne un altro" : "Ore, lavori e costi della giornata"}</small></div>
          <button type="button" className="gd-icon-button" aria-label="Apri il rapportino di oggi" onClick={() => vai("#rapportino")}><ArrowUpRight aria-hidden="true" /></button></div>
      </Panel>
    </div>
    <SezioneAcconti d={d} vai={vai} soldi={soldi} />
    <SezioneIva d={d} vai={vai} />
    <UltimiRapportini d={d} vai={vai} />
  </div>;
}

const euroC = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format;
/* Acconti: incassati e non ancora in un consuntivo. Contano come entrata e nel margine;
   quando li inserisci in un consuntivo passano nel consuntivato e da qui spariscono. */
function SezioneAcconti({ d, vai, soldi }: { d: DatiDashboard; vai: (h: string) => void; soldi?: () => void }) {
  const m = d.soldi, k = d.kpi;
  return <Panel title="Acconti" subtitle="Incassati e non ancora in un consuntivo: entrano nel margine. Inseriti in un consuntivo passano nel consuntivato." className="gd-soldi-panel"
    action={soldi && <button type="button" className="gd-primary gd-soldi" onClick={soldi}><Plus aria-hidden="true" />Soldi</button>}>
    <div className="gd-soldi-nums">
      <div className="is-in"><span>Acconti · imponibile</span><strong>+{euroC(k.acconti)}</strong><small>{k.accontiN ? `${k.accontiN} ${k.accontiN === 1 ? "acconto" : "acconti"} da inserire in un consuntivo · nel margine senza IVA` : "nessun acconto in sospeso"}</small></div>
      <div><span>Incassato nel periodo</span><strong>{euroC(m.incassato)}</strong><small>{m.passati ? `di cui ${euroC(m.nelConti)} già passati nel consuntivato` : "tutto ancora negli acconti"}</small></div>
      <div><span>Da incassare sui conti</span><strong>{euroC(m.daIncassare)}</strong><small>{m.totConti ? `su ${euroC(m.totConti)} di conti (IVA compresa)` : "nessun conto nel periodo"}</small></div>
    </div>
    {m.ultimi.length ? <ul className="gd-soldi-list">{m.ultimi.map(a => <li key={a.id}><button type="button" onClick={() => vai(`#cantiere/${a.cid}/acconti`)}>
      <b className="gd-piu">+{euroC(a.importo)}</b>
      <span><strong>{a.cantiere}</strong><small>{dataBreve(a.data)}{a.metodo ? ` · ${a.metodo}` : ""}{a.iva ? ` · ${a.iva}` : ""}{a.netto !== a.importo ? ` · imponibile ${euroC(a.netto)}` : ""}</small></span>
      <em data-stato="libero">da inserire in un consuntivo</em>
    </button></li>)}</ul>
      : <p className="gd-empty">{m.passati ? "Tutti gli acconti sono già passati nel consuntivato." : "Nessun acconto. Usa «+ Soldi» quando il cliente ti paga."}</p>}
  </Panel>;
}

/* IVA del periodo: a debito sulle vendite, a credito sugli acquisti. Non entra nel margine (è dello Stato),
   ma pesa sulla cassa: il saldo è quanto andrà versato (o recuperato) nella liquidazione. */
function SezioneIva({ d, vai }: { d: DatiDashboard; vai: (h: string) => void }) {
  const x = d.iva, versare = x.saldo >= 0;
  return <Panel title="IVA del periodo" subtitle="Non è un costo né un guadagno: a debito sulle vendite, a credito sugli acquisti" className="gd-soldi-panel gd-iva-panel">
    <div className="gd-soldi-nums">
      <div className="is-deb"><span>IVA a debito · vendite</span><strong>{euroC(x.debito)}</strong><small>conti {euroC(x.debitoConti)}{x.debitoAcconti ? ` · acconti non consuntivati ${euroC(x.debitoAcconti)}` : ""}</small></div>
      <div className="is-cred"><span>IVA a credito · acquisti</span><strong>{euroC(x.credito)}</strong><small>sezione Costi {euroC(x.creditoCosti)} · rapportini {euroC(x.creditoSpese)}</small></div>
      <div data-warn={versare && x.saldo > 0}><span>{versare ? "Saldo da versare" : "Saldo a credito"}</span><strong>{euroC(Math.abs(x.saldo))}</strong><small>{versare ? "IVA a debito − IVA a credito" : "puoi compensarlo o chiederlo a rimborso"}</small></div>
    </div>
    {x.senzaAliquota > 0 && <p className="gd-eng-nota" role="button" tabIndex={0} onClick={() => vai("#costi")} style={{ cursor: "pointer" }}>
      ⚠ {x.senzaAliquota} {x.senzaAliquota === 1 ? "costo del periodo è" : "costi del periodo sono"} senza aliquota: la loro IVA a credito non è contata. Indicala nei Costi e nei rapportini.</p>}
  </Panel>;
}

function Andamento({ d, scarica }: { d: DatiDashboard; scarica: () => void }) {
  const k = d.kpi, entrate = k.consuntivato + k.acconti, margine = entrate - k.costo;
  let a = 0, b = 0;
  const cumC = d.serie.consuntivato.map((v, i) => (a += v + (d.serie.acconti[i] || 0))), cumK = d.serie.labels.map((_, i) => (b += d.serie.manodopera[i] + d.serie.spese[i]));
  return <div className="gd-analytics">
    <div className="gd-metric-grid">
      <Metric title="Entrate" icon={<CircleDollarSign />} value={entrate} format="euroK" tone="teal" detail={`Consuntivato ${euro(k.consuntivato)} + acconti non ancora consuntivati ${euro(k.acconti)}`} />
      <Metric title="Costi" icon={<Wallet />} value={k.costo} format="euroK" detail="Manodopera + costi dei rapportini" />
      <Metric title="Margine" icon={<Scale />} value={margine} format="segno" detail="Consuntivato + acconti meno costi" badge={{ text: margine >= 0 ? "positivo" : "negativo", attention: margine < 0 }} />
      <Metric title="Copertura" icon={<TrendingUp />} value={k.costo ? entrate / k.costo * 100 : 0} format="percento" detail="Entrate ÷ costi: sopra il 100% si guadagna" />
    </div>
    <div className="gd-analytics-grid">
      <Panel title="Entrate e costi nel tempo" subtitle="Valori cumulati (consuntivato + acconti): la distanza fra le due linee è il margine accumulato"
        action={<Legend entries={[{ label: "Consuntivato + acconti", tone: "coral" }, { label: "Costi", tone: "ink" }]} />}>
        <TrendChart labels={d.serie.labels} consuntivato={cumC} costi={cumK} />
      </Panel>
      <Panel title="Composizione dei costi" subtitle="Manodopera e categorie di costo">
        <Donut items={[{ label: "Manodopera", value: k.manodopera }, ...d.perCategoria]} format="euro" totale="costo totale" />
      </Panel>
    </div>
    <Panel title="Esporta i dati" className="gd-statement">
      <div className="gd-approval-content"><span className="gd-list-icon"><Download aria-hidden="true" /></span>
        <div><strong>Costi e consuntivato per giorno</strong><small>File CSV, si apre con Excel</small></div>
        <button type="button" className="gd-icon-button" aria-label="Scarica il CSV" onClick={scarica}><Download aria-hidden="true" /></button>
      </div>
    </Panel>
  </div>;
}

/* ---------- Rendimento: indicatori da controllo di gestione ----------
   Ogni indicatore ha formula, soglie e una frase che dice cosa significa il numero. */
type Tono = "ok" | "warn" | "bad" | "na";
const euro2 = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format;
const pc = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const dec = (v: number | null, n = 2) => (v == null ? "—" : v.toLocaleString("it-IT", { minimumFractionDigits: n, maximumFractionDigits: n }));
const soglia = (v: number | null, buono: number, medio: number, alto = true): Tono =>
  v == null ? "na" : alto ? (v >= buono ? "ok" : v >= medio ? "warn" : "bad") : (v <= buono ? "ok" : v <= medio ? "warn" : "bad");
const TONO_LABEL: Record<Tono, string> = { ok: "Bene", warn: "Attenzione", bad: "Critico", na: "Dati insufficienti" };

/* variazione rispetto al periodo precedente: in % per i valori, in punti per le percentuali */
function Variazione({ ora, prima, punti, meglioAlto = true }: { ora: number | null; prima: number | null | undefined; punti?: boolean; meglioAlto?: boolean }) {
  if (ora == null || prima == null || (!punti && prima === 0)) return null;
  const d = punti ? (ora - prima) * 100 : (ora - prima) / Math.abs(prima) * 100;
  if (Math.abs(d) < 0.5) return <span className="gd-var" data-tono="na">= come il periodo prima</span>;
  const su = d > 0, buono = su === meglioAlto;
  return <span className="gd-var" data-tono={buono ? "ok" : "bad"}>{su ? "▲" : "▼"} {su ? "+" : "−"}{Math.round(Math.abs(d))}{punti ? " pt" : "%"} sul periodo prima</span>;
}

function Kpi({ titolo, valore, tono, frase, formula, var: v }: { titolo: string; valore: string; tono: Tono; frase: string; formula: string; var?: ReactNode }) {
  return <article className="gd-kpi-eng" data-tono={tono} data-gd-enter>
    <header><span>{titolo}</span><b className="gd-tono">{TONO_LABEL[tono]}</b></header>
    <strong>{valore}</strong>
    {v}
    <p>{frase}</p>
    <small>{formula}</small>
  </article>;
}

function Rendimento({ d, vai }: { d: DatiDashboard; vai: (h: string) => void }) {
  const r = d.rendimento.ora, p = d.rendimento.prima, k = d.kpi;
  const nota: string[] = [];
  if (r.copPrezzi != null && r.copPrezzi < 0.999) nota.push(`solo il ${pc(r.copPrezzi)} dei lavori del periodo ha un prezzo noto: il valore prodotto è sottostimato (i prezzi arrivano da consuntivi e preventivi)`);
  if (r.oreSenzaCosto > 0) nota.push(`${numero.format(r.oreSenzaCosto)} h di operai senza costo orario: i costi sono sottostimati`);
  const cpiT = soglia(r.cpi, 1.25, 1);
  const contrT = soglia(r.contribuzione, 0.25, 0.1);
  const nettoT = soglia(r.netto, 0.15, 0.05);
  const manT = soglia(r.incManodopera, 0.4, 0.55, false);
  const satT = soglia(r.saturazione, 0.85, 0.65);
  const copT = soglia(r.copertura, 0.95, 0.8);
  const etaT = k.daFatturare.eta == null ? (k.daFatturare.giornate ? "na" : "ok") : soglia(k.daFatturare.eta, 20, 45, false);
  const resaT: Tono = r.resaOraria == null || r.costoOrario == null ? "na" : soglia(r.resaOraria / r.costoOrario, 1.6, 1.2);

  return <>
    {nota.length > 0 && <p className="gd-eng-nota">⚠ Affidabilità: {nota.join("; ")}.</p>}
    <div className="gd-eng-grid">
      <Kpi titolo="Indice di rendimento" valore={r.cpi == null ? "—" : `${dec(r.cpi)} €`} tono={cpiT}
        frase={r.cpi == null ? "Servono lavori con prezzo e costi nel periodo." : r.cpi >= 1 ? `Ogni euro speso in cantiere ha prodotto ${dec(r.cpi)} € di lavoro.` : `Ogni euro speso ha prodotto solo ${dec(r.cpi)} €: si lavora in perdita.`}
        formula="Valore prodotto ÷ costi diretti (manodopera + costi di cantiere). Obiettivo ≥ 1,25"
        var={<Variazione ora={r.cpi} prima={p?.cpi} />} />
      <Kpi titolo="Margine di contribuzione" valore={pc(r.contribuzione)} tono={contrT}
        frase={r.contribuzione == null ? "Nessun valore prodotto nel periodo." : `Su 100 € di lavoro fatto ne restano ${Math.round(r.contribuzione * 100)} per coprire i costi generali e guadagnare.`}
        formula="(Valore prodotto − costi diretti) ÷ valore prodotto. Obiettivo ≥ 25%"
        var={<Variazione ora={r.contribuzione} prima={p?.contribuzione} punti />} />
      <Kpi titolo="Margine sulle entrate" valore={pc(r.margineEntrate)} tono={soglia(r.margineEntrate, 0.15, 0.05)}
        frase={r.margineEntrate == null ? "Nessuna entrata nel periodo: né consuntivi né acconti." :
          `Entrate ${euro(r.entrate)} (consuntivato ${euro(r.consuntivato)} + acconti non consuntivati ${euro(r.accontiLiberi)}) meno costi ${euro(r.costoTotale)}: resta il ${pc(r.margineEntrate)}.`}
        formula="(Consuntivato + acconti − tutti i costi) ÷ entrate · come il margine della Panoramica. Obiettivo ≥ 15%"
        var={<Variazione ora={r.margineEntrate} prima={p?.margineEntrate} punti />} />
      <Kpi titolo="Copertura con acconti" valore={pc(r.copAcconti)} tono={soglia(r.copAcconti, 1, 0.5)}
        frase={r.copAcconti == null ? "Nessun costo di cantiere nel periodo." : r.acconti === 0 ? "Nessun acconto incassato nel periodo: i costi dei cantieri li stai anticipando tu." :
          r.copAcconti >= 1 ? `Gli acconti del periodo (${euro(r.acconti)}) coprono tutti i costi dei cantieri: lavori con i soldi dei clienti.` :
          `Gli acconti (${euro(r.acconti)}) coprono il ${pc(r.copAcconti)} dei costi dei cantieri: il resto (${euro(r.costiDiretti - r.acconti)}) lo anticipi tu.`}
        formula="Acconti incassati (imponibile) ÷ costi diretti dei cantieri. Obiettivo ≥ 100%"
        var={<Variazione ora={r.copAcconti} prima={p?.copAcconti} punti />} />
      <Kpi titolo="Margine netto" valore={pc(r.netto)} tono={nettoT}
        frase={r.netto == null ? "Nessun valore prodotto nel periodo." : `Dopo anche i costi generali (${euro(r.generali)}: cassa edile, assicurazioni, consulenze…) resta il ${pc(r.netto)}.`}
        formula="(Valore prodotto − costi diretti − costi generali) ÷ valore prodotto. Obiettivo ≥ 15%"
        var={<Variazione ora={r.netto} prima={p?.netto} punti />} />
      <Kpi titolo="Resa oraria" valore={r.resaOraria == null ? "—" : `${euro2(r.resaOraria)}/h`} tono={resaT}
        frase={r.resaOraria == null ? "Servono ore e lavori con prezzo." : r.costoOrario == null ? "Manca il costo orario degli operai per il confronto." :
          `Un'ora di lavoro produce ${euro2(r.resaOraria)} e costa ${euro2(r.costoOrario)}: rende ${dec(r.resaOraria / r.costoOrario, 1)} volte il suo costo.`}
        formula="Valore prodotto ÷ ore lavorate, confrontato con il costo medio di un'ora. Obiettivo ≥ 1,6 volte"
        var={<Variazione ora={r.resaOraria} prima={p?.resaOraria} />} />
      <Kpi titolo="Incidenza manodopera" valore={pc(r.incManodopera)} tono={manT}
        frase={r.incManodopera == null ? "Nessun valore prodotto nel periodo." : `${pc(r.incManodopera)} del valore prodotto se ne va in manodopera${r.incSpese != null ? `, ${pc(r.incSpese)} in altri costi` : ""}.`}
        formula="Costo manodopera ÷ valore prodotto. Obiettivo ≤ 40%"
        var={<Variazione ora={r.incManodopera} prima={p?.incManodopera} punti meglioAlto={false} />} />
      <Kpi titolo="Produttività posa" valore={r.mqGu == null ? "—" : `${dec(r.mqGu, 1)} m²`} tono={r.mqGu == null ? "na" : "ok"}
        frase={r.mqGu == null ? "Nessun lavoro in m² nel periodo." : `In una giornata di 8 ore un operaio realizza in media ${dec(r.mqGu, 1)} m² (tutte le lavorazioni in m²).`}
        formula="m² realizzati ÷ giornate-uomo (ore ÷ 8). Confrontalo nel tempo"
        var={<Variazione ora={r.mqGu} prima={p?.mqGu} />} />
      <Kpi titolo="Saturazione squadra" valore={pc(r.saturazione)} tono={satT}
        frase={r.saturazione == null ? "Servono operai attivi e giorni lavorativi nel periodo." : `Su ${numero.format(r.squadra * (r.giorniFeriali + r.giorniExtra) * 8)} ore disponibili (${r.squadra} operai × ${r.giorniFeriali} giorni feriali${r.giorniExtra ? ` + ${r.giorniExtra} ${r.giorniExtra === 1 ? "sabato lavorato" : "sabati lavorati"}` : ""}) ne sono state lavorate ${numero.format(r.ore)}.`}
        formula="Ore lavorate ÷ (operai attivi × giorni lun–ven, più i sabati lavorati, × 8). Obiettivo ≥ 85%"
        var={<Variazione ora={r.saturazione} prima={p?.saturazione} punti />} />
      <Kpi titolo="Lavoro da consuntivare" valore={euro(k.daFatturare.valore)} tono={etaT}
        frase={!k.daFatturare.giornate ? "Tutto il lavoro fatto è già nei conti." : `Lavoro fatto e non ancora nei conti${k.daFatturare.eta != null ? `, fermo in media da ${k.daFatturare.eta} ${k.daFatturare.eta === 1 ? "giorno" : "giorni"}` : ""}${k.daFatturare.senzaPrezzo ? ` (${k.daFatturare.senzaPrezzo} giornate senza prezzo escluse)` : ""}.${k.daFatturare.acconti ? ` Già pagati con acconti ${euro(k.daFatturare.acconti)}: restano ${euro(k.daFatturare.residuo)} da incassare.` : ""}`}
        formula="Quantità non consuntivate × prezzo noto, a oggi, meno gli acconti non ancora consuntivati. Età media obiettivo ≤ 20 giorni" />
      <Kpi titolo="Copertura rapportini" valore={pc(r.copertura)} tono={copT}
        frase={r.copertura == null ? "Nessun giorno lavorativo nel periodo." : r.copertura >= 0.999 ? "Ogni giorno feriale ha il suo rapportino: i numeri sono completi." : `${Math.max(0, r.giorniFeriali - Math.round((r.copertura) * r.giorniFeriali))} giorni feriali senza rapportino: i numeri qui sopra sono incompleti.`}
        formula="Giorni lun–ven con rapportino ÷ giorni lun–ven del periodo (il sabato è facoltativo). Obiettivo ≥ 95%" />
    </div>

    <div className="gd-analytics-grid">
      <Panel title="Rendimento per cantiere" subtitle="Nel periodo: valore prodotto, costi diretti, acconti incassati e indice di rendimento">
        {r.perCantiere.length ? <div className="gd-eng-tab" role="table" aria-label="Rendimento per cantiere">
          <div role="row" className="gd-eng-th"><span role="columnheader">Cantiere</span><span role="columnheader">Valore</span><span role="columnheader">Costi</span><span role="columnheader">Incassato</span><span role="columnheader">Indice</span><span role="columnheader">Margine</span></div>
          {r.perCantiere.slice(0, 10).map(c => <button type="button" role="row" key={c.id} onClick={() => vai("#cantiere/" + c.id)}>
            <span role="cell"><b>{c.nome}</b><small>{c.resaOraria != null ? `${euro2(c.resaOraria)}/h · ` : ""}{numero.format(c.ore)} h</small></span>
            <span role="cell">{euro(c.valore)}</span><span role="cell">{euro(c.costo)}</span><span role="cell" className="gd-inc">{euro(c.acconti)}</span>
            <span role="cell"><i className="gd-tono" data-tono={soglia(c.cpi, 1.25, 1)}>{dec(c.cpi)}</i></span>
            <span role="cell">{pc(c.margine)}</span>
          </button>)}
        </div> : <p className="gd-empty">Nessun lavoro nel periodo.</p>}
      </Panel>
      <Panel title="Avanzamento sui contratti" subtitle="Cantieri aperti: lavoro fatto, incassato (striscia verde) e costi (tacca) rispetto al contratto">
        {d.rendimento.avanzamenti.length ? <div className="gd-avanz-list">{d.rendimento.avanzamenti.map(a => {
          const t: Tono = a.costoSuContratto > a.avanz + 0.1 ? "bad" : a.costoSuContratto > a.avanz * 0.8 ? "warn" : "ok";
          return <button type="button" key={a.id} onClick={() => vai("#cantiere/" + a.id)} data-tono={t}>
            <span className="gd-avanz-h"><b>{a.nome}</b><small>{euro(a.contratto)}</small></span>
            <span className="gd-avanz-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, a.avanz * 100)}%` }} /><b className="gd-avanz-inc" style={{ width: `${Math.min(100, a.incassatoSuContratto * 100)}%` }} /><em style={{ left: `${Math.min(100, a.costoSuContratto * 100)}%` }} /></span>
            <small>Fatto {pc(a.avanz)} · incassato {pc(a.incassatoSuContratto)} · speso {pc(a.costoSuContratto)} del contratto{a.incassatoSuContratto < a.costoSuContratto ? " — stai anticipando più di quanto incassi" : ""}{t === "bad" ? " — i costi corrono più del lavoro" : t === "warn" ? " — costi vicini al lavoro fatto" : ""}</small>
          </button>; })}</div>
          : <p className="gd-empty">Inserisci l'importo del contratto nei cantieri per vedere l'avanzamento.</p>}
      </Panel>
    </div>
  </>;
}

function Indicatori({ d, vai }: { d: DatiDashboard; vai: (h: string) => void }) {
  const k = d.kpi;
  return <div className="gd-analytics">
    <Rendimento d={d} vai={vai} />
    <div className="gd-analytics-grid">
      <Panel title="Costi per cantiere" subtitle="Manodopera e costi del periodo · tocca due volte per aprire il cantiere">
        <StackChart title="Costi per cantiere" labels={["Manodopera", "Costi"]} tones={["ink", "coral"]} format={euro}
          items={d.perCantiere.slice(0, 8).map(c => ({ label: c.label, lower: c.manodopera, upper: c.spese, onClick: () => vai("#cantiere/" + c.id) }))} />
      </Panel>
      <Panel title="Ore per operaio" subtitle="Come si dividono le ore del periodo"><Donut items={d.perOperaio} format="ore" totale="ore totali" /></Panel>
    </div>
    <div className="gd-analytics-grid">
      <Panel title="Produzione del periodo" subtitle="Quantità realizzate, sommando tutti i rapportini">
        {d.produzione.length ? <div className="gd-prod">{d.produzione.slice(0, 8).map(p => <div key={p.label + p.unita}>
          <span>{p.label}<small>{p.giornate} {p.giornate === 1 ? "giornata" : "giornate"}</small></span><strong>{numero.format(p.quantita)} {p.unita}</strong></div>)}</div>
          : <p className="gd-empty">Nessun lavoro nel periodo.</p>}
      </Panel>
      <Panel title="Costi per categoria" subtitle="Materiale, trasporti, noli e il resto"><Donut items={d.perCategoria} format="euro" totale="costi" /></Panel>
    </div>
  </div>;
}

const STATI: { id: "attivo" | "sospeso" | "chiuso"; label: string; tone: ChartTone; icon: ReactNode }[] = [
  { id: "attivo", label: "Attivi", tone: "teal", icon: <HardHat /> },
  { id: "sospeso", label: "Sospesi", tone: "ochre", icon: <Clock3 /> },
  { id: "chiuso", label: "Chiusi", tone: "ink", icon: <ListChecks /> },
];

function Cantieri({ d, vai }: { d: DatiDashboard; vai: (h: string) => void }) {
  const [filtro, setFiltro] = useState<"tutti" | "attivo" | "sospeso" | "chiuso">("tutti");
  const k = d.kpi;
  const corsie = filtro === "tutti" ? STATI : STATI.filter(s => s.id === filtro);
  return <div className="gd-analytics">
    <div className="gd-metric-grid">
      <Metric title="Cantieri attivi" icon={<HardHat />} value={k.attivi} tone="teal" detail={`${k.cantieriTotali} in totale`} />
      <Metric title="Valore dei contratti" icon={<CircleDollarSign />} value={k.contratti} format="euroK" detail="Somma degli importi dei cantieri aperti" />
      <Metric title="Da consuntivare" icon={<ListChecks />} value={k.daConsuntivare} detail="Righe di lavoro non ancora consuntivate" onClick={() => vai("#lavori")} />
      <Metric title="Margine confermato" icon={<Scale />} value={k.margineConfermato ?? 0} format="segno"
        detail={k.chiusi ? `Su ${k.chiusi} ${k.chiusi === 1 ? "cantiere chiuso" : "cantieri chiusi"}: l'unico definitivo` : "Compare quando chiudi un cantiere"}
        badge={k.margineConfermato != null && k.margineConfermato < 0 ? { text: "in perdita", attention: true } : undefined} />
    </div>
    <Panel title="Bacheca dei cantieri" subtitle="Tocca un cantiere per aprire la sua scheda" action={
      <div className="gd-table-tools">
        <button type="button" className="gd-secondary" onClick={() => vai("#cantiere/nuovo")}><Plus aria-hidden="true" />Nuovo</button>
        <label className="gd-filter"><Filter aria-hidden="true" /><select aria-label="Filtra per stato" value={filtro} onChange={e => setFiltro(e.target.value as typeof filtro)}>
          <option value="tutti">Tutti</option>{STATI.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select></label>
      </div>}>
      <div className="gd-lanes" data-filtered={filtro !== "tutti"}>
        {corsie.map(s => {
          const items = d.cantieri.filter(c => c.stato === s.id);
          return <section className="gd-lane" key={s.id} aria-label={s.label}>
            <header><i data-tone={s.tone} aria-hidden="true">{s.icon}</i><h3>{s.label}</h3><span>{items.length}</span></header>
            {items.map(c => {
              const m = c.consuntivato + c.acconti - c.costo;
              return <button className="gd-work-item" type="button" key={c.id} onClick={() => vai("#cantiere/" + c.id)}>
                <span className="gd-work-titlerow"><strong>{c.nome}</strong><Ellipsis aria-hidden="true" /></span>
                <span className="gd-work-detail">{c.cliente || "Nessun cliente indicato"} · costi {euro(c.costo)} · consuntivato {euro(c.consuntivato)} · acconti {euro(c.acconti)}</span>
                <span className="gd-work-meta"><b data-warn={m < 0}>{formatCount.segno(m)}</b><span>{c.daConsuntivare ? `${c.daConsuntivare} da consuntivare` : c.contratto ? `contratto ${euroK(c.contratto)}` : ""}</span></span>
              </button>;
            })}
            {items.length === 0 && <p className="gd-empty">Nessun cantiere.</p>}
          </section>;
        })}
      </div>
    </Panel>
  </div>;
}

gsap.registerPlugin(useGSAP);

const views = [
  { id: "panoramica", label: "Panoramica", icon: LayoutDashboard, description: "Margine, costi e quello che richiede attenzione.", prompt: "Cosa devo controllare oggi?" },
  { id: "andamento", label: "Andamento", icon: TrendingUp, description: "Consuntivato e costi nel tempo, con il margine accumulato.", prompt: "Come sta andando il margine?" },
  { id: "indicatori", label: "Indicatori", icon: BarChart3, description: "Ore, produzione, costi per cantiere e per operaio.", prompt: "Chi ha lavorato di più?" },
  { id: "cantieri", label: "Cantieri", icon: Building2, description: "Tutte le commesse divise per stato, con costi e margine.", prompt: "Quali cantieri sono in perdita?" },
  { id: "bilancio", label: "Bilancio", icon: Landmark, description: "Indici di bilancio: redditività, liquidità, solidità patrimoniale ed EVA, anno per anno.", prompt: "L'impresa è solida?" },
] as const;
const ordine: View[] = views.map(v => v.id);
const daHash = (): View => {
  const m = /^#dashboard\/(\w+)/.exec(typeof location === "undefined" ? "" : location.hash);
  return ordine.find(v => v === (m && m[1])) ?? "panoramica";
};

function salvaCsv(nome: string, righe: (string | number)[][]) {
  const csv = "﻿" + righe.map(r => r.map(c => `"${String(c).replaceAll('"', '""')}"`).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function Dock({ active, select, mobile }: { active: View; select: (v: View) => void; mobile?: boolean }) {
  const nav = useRef<HTMLElement>(null), marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const c = nav.current, ind = marker.current;
    if (!c || !ind) return;
    const adjust = () => {
      const cur = c.querySelector<HTMLElement>('[aria-current="page"]');
      if (!cur) return;
      ind.style.width = `${cur.offsetWidth}px`; ind.style.height = `${cur.offsetHeight}px`;
      ind.style.transform = `translate(${cur.offsetLeft}px, ${cur.offsetTop}px)`; ind.dataset.ready = "true";
    };
    const obs = new ResizeObserver(adjust); obs.observe(c); adjust();
    return () => obs.disconnect();
  }, [active]);
  const onSelect = (e: MouseEvent<HTMLAnchorElement>, id: View) => { e.preventDefault(); select(id); };
  return <nav ref={nav} className={mobile ? "gd-views-m" : "gd-dock gd-dock-side"} aria-label="Viste della dashboard">
    {!mobile && <span ref={marker} className="gd-dock-indicator" aria-hidden="true" />}
    {views.map(({ id, label, icon: Icon }) => <a href={`#dashboard/${id}`} key={id} aria-label={label} aria-current={active === id ? "page" : undefined} onClick={e => onSelect(e, id)}>
      <Icon aria-hidden="true" />{mobile ? <span>{label}</span> : <span className="gd-dock-tip" aria-hidden="true">{label}</span>}
    </a>)}
  </nav>;
}

function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), label = useId();
  useEffect(() => { ref.current?.showModal(); if (window.innerWidth > 700) ref.current?.querySelector("input")?.focus(); }, []);
  return <dialog className="gd-dialog" ref={ref} aria-labelledby={label} onClose={close} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
    <section className="gd-dialog-inner">
      <header><h2 id={label}>{title}</h2><button type="button" className="gd-icon-button" aria-label="Chiudi" onClick={() => ref.current?.close()}><X aria-hidden="true" /></button></header>
      {children}
    </section>
  </dialog>;
}

/* ricerca rapida: viste della dashboard, cantieri e azioni */
function Cerca({ d, select, vai, close }: { d: DatiDashboard; select: (v: View) => void; vai: (h: string) => void; close: () => void }) {
  const [q, setQ] = useState("");
  const voci = [
    ...views.map(v => ({ key: v.id, titolo: v.label, testo: v.description, icon: <v.icon aria-hidden="true" />, go: () => select(v.id) })),
    { key: "rap", titolo: "Nuovo rapportino", testo: "Ore, lavori e costi di oggi", icon: <Plus aria-hidden="true" />, go: () => vai("#rapportino") },
    { key: "lav", titolo: "Lavori da consuntivare", testo: "Cumula le quantità nei consuntivi", icon: <ListChecks aria-hidden="true" />, go: () => vai("#lavori") },
    { key: "op", titolo: "Operai", testo: "Squadra e costi orari", icon: <Users aria-hidden="true" />, go: () => vai("#operai") },
    ...d.cantieri.map(c => ({ key: c.id, titolo: c.nome, testo: `Cantiere ${c.stato}${c.cliente ? " · " + c.cliente : ""}`, icon: <HardHat aria-hidden="true" />, go: () => vai("#cantiere/" + c.id) })),
  ];
  const t = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const res = voci.filter(v => t.every(x => `${v.titolo} ${v.testo}`.toLowerCase().includes(x))).slice(0, 12);
  return <Dialog title="Cerca" close={close}>
    <label className="gd-search gd-command-input"><Search aria-hidden="true" /><input type="search" aria-label="Cerca" placeholder="Cantiere, vista o azione" value={q} onChange={e => setQ(e.target.value)} /></label>
    <div className="gd-quick-list">
      {res.map(v => <button key={v.key} type="button" onClick={() => { close(); v.go(); }}>{v.icon}<div><strong>{v.titolo}</strong><small>{v.testo}</small></div><ChevronRight aria-hidden="true" /></button>)}
      {res.length === 0 && <p className="gd-empty" role="status">Nessun risultato.</p>}
    </div>
  </Dialog>;
}

type Modal = "cerca" | "avvisi" | null;

function GlassyDashboard({ dati, vai, vista, salvaBilancio, eliminaBilancio, nuovoAcconto, backgroundImage, logo, workspaceName = "Romanazzi", panelFrost = 12, initialTheme = "light" }: GlassyDashboardProps) {
  const [view, setView] = useState<View>(daHash);
  const [active, setActive] = useState(view);
  const [periodo, setPeriodo] = useState<Periodo>(() => { try { return (localStorage.getItem("rd-g-periodo") as Periodo) || "mese"; } catch { return "mese"; } });
  const [theme, setTheme] = useState<"light" | "dark">(() => { try { return (localStorage.getItem("rd-g-tema") as "light" | "dark") || initialTheme; } catch { return initialTheme; } });
  const [modal, setModal] = useState<Modal>(null);
  const root = useRef<HTMLDivElement>(null), scrollArea = useRef<HTMLDivElement>(null), content = useRef<HTMLDivElement>(null);
  const pending = useRef<View>(view), exit = useRef<gsap.core.Tween | null>(null);
  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const { contextSafe } = useGSAP({ scope: root });
  const d = dati(periodo);

  useEffect(() => { try { localStorage.setItem("rd-g-periodo", periodo); } catch { /* facoltativo */ } }, [periodo]);
  useEffect(() => { try { localStorage.setItem("rd-g-tema", theme); } catch { /* facoltativo */ } }, [theme]);

  const changeView = contextSafe((next: View) => {
    if (pending.current === next) return;
    pending.current = next; setActive(next); exit.current?.kill();
    if (reduced || !content.current) { setView(next); return; }
    exit.current = gsap.to(content.current, { opacity: 0, filter: "blur(8px)", duration: .14, ease: "power1.in", onComplete: () => setView(next) });
  });
  const select = (next: View) => { history.replaceState(null, "", `#dashboard/${next}`); changeView(next); };

  useEffect(() => { scrollArea.current?.scrollTo({ top: 0 }); }, [view]);
  /* la vista può arrivare dall'indirizzo (#dashboard/andamento) tramite la prop `vista` */
  useEffect(() => { if (vista && ordine.includes(vista as View)) changeView(vista as View); }, [vista]);

  useGSAP(() => {
    const layer = content.current;
    if (!layer) return;
    const counts = layer.querySelectorAll<HTMLElement>("[data-gd-count]");
    gsap.set(layer, { clearProps: "opacity,filter" });
    if (reduced) return;
    const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
    tl.fromTo(layer, { opacity: .55, filter: "blur(5px)" }, { opacity: 1, filter: "blur(0px)", clearProps: "opacity,filter", duration: .32 }, 0);
    tl.from("[data-gd-enter]", { y: 18, opacity: 0, stagger: .045, duration: .5, clearProps: "transform,opacity" }, .035);
    const bars = layer.querySelectorAll(".gd-stack-bar"), line = layer.querySelector(".gd-line-reveal"), rings = layer.querySelectorAll(".gd-donut-draw"), meters = layer.querySelectorAll(".gd-fill");
    if (bars.length) tl.from(bars, { scaleY: 0, stagger: .03, duration: .46, clearProps: "transform" }, .17);
    if (line) tl.fromTo(line, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: .74, clearProps: "clipPath" }, .14);
    rings.forEach(r => tl.fromTo(r, { attr: { "stroke-dasharray": "0 100" } }, { attr: { "stroke-dasharray": "100 0" }, duration: .76 }, .16));
    if (meters.length) tl.from(meters, { scaleX: 0, duration: .58, stagger: .045, clearProps: "transform" }, .18);
    counts.forEach((el, i) => {
      const value = Number(el.dataset.gdCount), fmt = formatCount[el.dataset.format as CountFormat], c = { value: 0 };
      tl.to(c, { value, duration: .75, onUpdate: () => { el.textContent = fmt(c.value); } }, .09 + i * .02);
    });
  }, { scope: content, dependencies: [view, periodo], revertOnUpdate: true });

  const current = views.find(v => v.id === view)!;
  const avvisi = [
    ...(d.kpi.oggiFatto ? [] : [{ t: "Rapportino di oggi da inserire", s: "Ore, lavori e costi della giornata", h: "#rapportino" }]),
    ...(d.kpi.mancanti.length ? [{ t: `${d.kpi.mancanti.length} giorni senza rapportino`, s: d.kpi.mancanti.slice(0, 5).map(dataBreve).join(", "), h: `#rapportino?d=${d.kpi.mancanti[0]}` }] : []),
    ...(d.kpi.daConsuntivare ? [{ t: `${d.kpi.daConsuntivare} lavori da consuntivare`, s: "Cumulali e inseriscili in un consuntivo", h: "#lavori" }] : []),
    ...(d.kpi.oreSenzaCosto ? [{ t: "Operai senza costo orario", s: `${numero.format(d.kpi.oreSenzaCosto)} h non entrano nei costi`, h: "#operai" }] : []),
  ];
  const scarica = () => salvaCsv(`costi-consuntivato-${periodo}.csv`, [
    ["Giorno", "Manodopera (€)", "Costi (€)", "Consuntivato (€)", "Acconti (€)"],
    ...d.serie.labels.map((l, i) => [l, Math.round(d.serie.manodopera[i] * 100) / 100, Math.round(d.serie.spese[i] * 100) / 100, Math.round(d.serie.consuntivato[i] * 100) / 100, Math.round((d.serie.acconti[i] || 0) * 100) / 100]),
  ]);

  return <div className="gd-app" data-theme={theme} ref={root} style={{ "--gd-panel-frost": Math.max(0, Math.min(36, panelFrost)) + "px" } as CSSProperties}>
    {backgroundImage && <img className="gd-background" src={backgroundImage} alt="" aria-hidden="true" />}
    <div className="gd-surround">
      <header className="gd-top">
        <div className="gd-brand">{logo && <span className="gd-logo" aria-hidden="true"><img src={logo} alt="" /></span>}
          <div><strong>{workspaceName}</strong><small>Gestione cantieri</small></div></div>
        <button type="button" className="gd-ask" aria-label="Cerca cantieri, viste e azioni" onClick={() => setModal("cerca")}>
          <span className="gd-orb" aria-hidden="true" /><span className="gd-prompt" key={view}>{current.prompt}</span><Search aria-hidden="true" className="gd-ask-search" />
        </button>
        <div className="gd-top-actions">
          <button type="button" className="gd-icon-button" aria-label={theme === "light" ? "Tema scuro" : "Tema chiaro"} title={theme === "light" ? "Tema scuro" : "Tema chiaro"}
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}</button>
          <button type="button" className="gd-icon-button gd-notices" aria-label={`Avvisi (${avvisi.length})`} onClick={() => setModal("avvisi")}>
            <Bell aria-hidden="true" />{avvisi.length > 0 && <i aria-hidden="true" />}
          </button>
        </div>
      </header>
      <Dock active={active} select={select} mobile />

      <div className="gd-stage-wrap">
        <Dock active={active} select={select} />
        <main className="gd-stage">
          <div className="gd-stage-scroll" ref={scrollArea}>
            <header className="gd-view-head">
              <div><h1>{current.label}</h1><p>{current.description}</p></div>
              <div className="gd-view-actions">
                {view !== "cantieri" && view !== "bilancio" && <div className="gd-period" role="group" aria-label="Periodo">
                  {PERIODI.map(p => <button type="button" key={p.id} aria-pressed={p.id === periodo} onClick={() => setPeriodo(p.id)}>{p.label}</button>)}
                </div>}
                {view === "andamento" && <button type="button" className="gd-primary gd-export" onClick={scarica}><Download aria-hidden="true" />Esporta CSV</button>}
              </div>
            </header>
            <div className="gd-content" ref={content} key={view + periodo} data-view={view}>
              {view === "panoramica" && <Panoramica d={d} vai={vai} open={select} soldi={nuovoAcconto} />}
              {view === "andamento" && <Andamento d={d} scarica={scarica} />}
              {view === "indicatori" && <Indicatori d={d} vai={vai} />}
              {view === "cantieri" && <Cantieri d={d} vai={vai} />}
              {view === "bilancio" && <BilancioView dati={d.bilancio} salva={salvaBilancio} elimina={eliminaBilancio} />}
            </div>
          </div>
        </main>
      </div>
      <footer className="gd-footer"><span>{d.kpi.rapportini} rapportini nel periodo</span><span>Dati aggiornati dai rapportini</span></footer>
    </div>

    {modal === "cerca" && <Cerca d={d} select={select} vai={vai} close={() => setModal(null)} />}
    {modal === "avvisi" && <Dialog title="Avvisi" close={() => setModal(null)}>
      <div className="gd-quick-list">
        {avvisi.map(a => <button type="button" key={a.t} onClick={() => { setModal(null); vai(a.h); }}>
          <Bell aria-hidden="true" /><div><strong>{a.t}</strong><small>{a.s}</small></div><ArrowRight aria-hidden="true" />
        </button>)}
        {avvisi.length === 0 && <p className="gd-empty">Tutto in ordine.</p>}
      </div>
    </Dialog>}
  </div>;
}

export { GlassyDashboard };
export default GlassyDashboard;
