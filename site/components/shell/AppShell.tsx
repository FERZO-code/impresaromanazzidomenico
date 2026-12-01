"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType, type SVGProps } from "react";
import {
  Archive, Building2, ChevronRight, ClipboardList, FileText, HardHat, House, Inbox, LayoutDashboard, ListChecks, LogOut,
  Menu, Plus, Receipt, Users, WifiOff, X,
} from "lucide-react";
import "./shell.css";

/* Guscio dell'app (area riservata): barra in alto, barra di navigazione in basso sul telefono,
   barra laterale sul computer e menu a foglio. È uguale in tutte le pagine; ogni pagina dice
   solo in quale modulo si trova (data-modulo) e quale scheda è attiva (data-pagina o l'hash). */

type Icona = ComponentType<SVGProps<SVGSVGElement>>;
type Scheda = { id: string; label: string; href: string; icon: Icona; main?: boolean; badge?: "richieste" };
export type Modulo = "home" | "cantieri" | "preventivi";

const CANTIERI = "/admin/cantieri.html";
const SCHEDE: Record<Exclude<Modulo, "home">, Scheda[]> = {
  cantieri: [
    { id: "dashboard", label: "Dashboard", href: CANTIERI + "#dashboard", icon: LayoutDashboard },
    { id: "cantieri", label: "Cantieri", href: CANTIERI + "#cantieri", icon: Building2 },
    { id: "rapportino", label: "Rapportino", href: CANTIERI + "#rapportino", icon: Plus, main: true },
    { id: "lavori", label: "Lavori", href: CANTIERI + "#lavori", icon: ListChecks },
    { id: "costi", label: "Costi", href: CANTIERI + "#costi", icon: Receipt },
    { id: "operai", label: "Operai", href: CANTIERI + "#operai", icon: HardHat },
  ],
  preventivi: [
    { id: "home", label: "Home", href: "/admin", icon: House },
    { id: "richieste", label: "Richieste", href: "/admin/richieste.html", icon: Inbox, badge: "richieste" },
    { id: "nuovo", label: "Nuovo", href: "/admin/preventivo.html", icon: Plus, main: true },
    { id: "archivio", label: "Archivio", href: "/admin/archivio.html", icon: Archive },
    { id: "clienti", label: "Clienti", href: "/admin/clienti.html", icon: Users },
  ],
};
const NOMI: Record<Modulo, string> = { home: "Area riservata", cantieri: "Gestione cantieri", preventivi: "Preventivi" };

/* scheda attiva del gestionale cantieri dall'hash (stessa mappa di gestionale.js) */
const MAPPA_HASH: Record<string, string> = {
  dashboard: "dashboard", cantieri: "cantieri", cantiere: "cantieri", rapportino: "rapportino",
  lavori: "lavori", consuntivo: "lavori", operai: "operai", costi: "costi",
};
const daHash = () => MAPPA_HASH[location.hash.replace(/^#/, "").split(/[/?]/)[0]] || "dashboard";

/* richieste dal sito ancora da leggere: un numero sul pulsante, ricontrollato al massimo ogni minuto */
function useRichiesteNuove() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let vivo = true;
    try {
      const c = JSON.parse(sessionStorage.getItem("rd-nuove") || "null");
      if (c && Date.now() - c.t < 60_000) { setN(c.n); return; }
    } catch { /* memoria del browser non disponibile */ }
    fetch("/api/richieste", { credentials: "same-origin" })
      .then(r => (r.ok ? r.json() : null))
      .then(j => {
        if (!vivo || !j) return;
        const x = (j.richieste || []).filter((r: { stato?: string }) => r.stato === "nuova").length;
        setN(x);
        try { sessionStorage.setItem("rd-nuove", JSON.stringify({ n: x, t: Date.now() })); } catch { /* niente */ }
      })
      .catch(() => {});
    const aggiorna = (e: Event) => setN((e as CustomEvent<number>).detail);
    window.addEventListener("rd:richieste", aggiorna);
    return () => { vivo = false; window.removeEventListener("rd:richieste", aggiorna); };
  }, []);
  return n;
}

/* la barra in alto si toglie scendendo e torna risalendo, come nelle app */
function useBarraNascosta() {
  const [nascosta, setNascosta] = useState(false);
  useEffect(() => {
    let ultimo = scrollY, attesa = false;
    const giro = () => {
      const y = scrollY, d = y - ultimo;
      if (y < 64) setNascosta(false);
      else if (d > 6) setNascosta(true);
      else if (d < -6) setNascosta(false);
      ultimo = y; attesa = false;
    };
    const onScroll = () => { if (!attesa) { attesa = true; requestAnimationFrame(giro); } };
    addEventListener("scroll", onScroll, { passive: true });
    const torna = () => setNascosta(false);
    addEventListener("hashchange", torna);
    return () => { removeEventListener("scroll", onScroll); removeEventListener("hashchange", torna); };
  }, []);
  return nascosta;
}

function useOnline() {
  const [on, setOn] = useState(true); /* sul server si considera sempre in linea */
  useEffect(() => {
    setOn(navigator.onLine);
    const su = () => setOn(true), giu = () => setOn(false);
    addEventListener("online", su); addEventListener("offline", giu);
    return () => { removeEventListener("online", su); removeEventListener("offline", giu); };
  }, []);
  return on;
}

function Esci({ className, label = "Esci" }: { className: string; label?: string }) {
  return <form method="post" action="/api/logout" className="rs-esci-form">
    <button type="submit" className={className}><LogOut aria-hidden="true" /><span>{label}</span></button>
  </form>;
}

function Badge({ n }: { n: number }) {
  return n > 0 ? <b className="rs-badge" aria-label={`${n} da leggere`}>{n > 9 ? "9+" : n}</b> : null;
}

/* menu a foglio: sezioni, azioni rapide, uscita */
function Foglio({ chiudi, modulo, nuove }: { chiudi: () => void; modulo: Modulo; nuove: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prima = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("a, button")?.focus();
    const tasto = (e: KeyboardEvent) => { if (e.key === "Escape") chiudi(); };
    addEventListener("keydown", tasto);
    document.documentElement.classList.add("rs-bloccato");
    return () => { removeEventListener("keydown", tasto); document.documentElement.classList.remove("rs-bloccato"); prima?.focus(); };
  }, [chiudi]);
  const sezioni: { label: string; sub: string; href: string; icon: Icona; on: boolean; badge?: number }[] = [
    { label: "Home", sub: "Tutte le sezioni", href: "/admin", icon: House, on: modulo === "home" },
    { label: "Cantieri", sub: "Dashboard, rapportini, costi", href: CANTIERI + "#dashboard", icon: Building2, on: modulo === "cantieri" },
    { label: "Preventivi", sub: "Nuovo, richieste, archivio", href: "/admin/preventivo.html", icon: FileText, on: modulo === "preventivi", badge: nuove },
    { label: "Clienti", sub: "Rubrica e contatti", href: "/admin/clienti.html", icon: Users, on: false },
  ];
  const azioni = [
    { label: "Rapportino di oggi", href: CANTIERI + "#rapportino", icon: ClipboardList },
    { label: "Nuovo preventivo", href: "/admin/preventivo.html", icon: FileText },
    { label: "Nuovo costo", href: CANTIERI + "#costi/nuovo", icon: Receipt },
    { label: "Nuovo cantiere", href: CANTIERI + "#cantiere/nuovo", icon: Building2 },
  ];
  return <div className="rs-sheet-wrap" onClick={e => { if (e.target === e.currentTarget) chiudi(); }}>
    <div className="rs-sheet" role="dialog" aria-modal="true" aria-label="Menu" ref={ref} onClick={e => { if ((e.target as HTMLElement).closest("a")) chiudi(); }}>
      <div className="rs-sheet-grip" aria-hidden="true" />
      <div className="rs-sheet-head">
        <img src="/assets/img/brand/logo-rd.png" alt="" width={40} height={40} />
        <div><strong>Romanazzi Domenico</strong><small>Area riservata</small></div>
        <button type="button" className="rs-icon-btn" aria-label="Chiudi il menu" onClick={chiudi}><X aria-hidden="true" /></button>
      </div>
      <p className="rs-sheet-k">Sezioni</p>
      <nav className="rs-sheet-grid" aria-label="Sezioni">
        {sezioni.map(s => <a key={s.label} href={s.href} aria-current={s.on ? "page" : undefined}>
          <span className="rs-ico"><s.icon aria-hidden="true" />{s.badge ? <Badge n={s.badge} /> : null}</span>
          <span><b>{s.label}</b><small>{s.sub}</small></span>
        </a>)}
      </nav>
      <p className="rs-sheet-k">Azioni rapide</p>
      <div className="rs-sheet-list">
        {azioni.map(a => <a key={a.label} href={a.href}><a.icon aria-hidden="true" /><span>{a.label}</span><ChevronRight aria-hidden="true" /></a>)}
      </div>
      <Esci className="rs-sheet-esci" label="Esci dall'area riservata" />
    </div>
  </div>;
}

export function AppShell({ modulo, pagina }: { modulo: Modulo; pagina?: string }) {
  const [hashTab, setHashTab] = useState(modulo === "cantieri" ? daHash() : "");
  const [menu, setMenu] = useState(false);
  const chiudiMenu = useCallback(() => setMenu(false), []);
  const nascosta = useBarraNascosta();
  const online = useOnline();
  const nuove = useRichiesteNuove();

  useEffect(() => {
    if (modulo !== "cantieri") return;
    const h = () => setHashTab(daHash());
    addEventListener("hashchange", h);
    return () => removeEventListener("hashchange", h);
  }, [modulo]);

  const schede = modulo === "home" ? [] : SCHEDE[modulo];
  const attiva = modulo === "cantieri" ? hashTab : pagina || "";
  const corrente = schede.find(s => s.id === attiva);
  const titolo = modulo === "home" ? "Home" : corrente?.label || NOMI[modulo];

  /* aggiorna anche il titolo della scheda del browser nel gestionale (cambia vista senza ricaricare) */
  useEffect(() => {
    if (modulo === "cantieri" && corrente) document.title = `${corrente.label} · Cantieri | Romanazzi Domenico`;
  }, [modulo, corrente]);

  const link = (s: Scheda, cls: string) => <a key={s.id} href={s.href} className={cls + (s.main ? " is-main" : "")}
    aria-current={s.id === attiva ? "page" : undefined}>
    <span className="rs-tab-ico"><s.icon aria-hidden="true" />{s.badge ? <Badge n={nuove} /> : null}</span>
    <span className="rs-tab-l">{s.label}</span>
  </a>;

  return <>
    {/* telefono: barra in alto */}
    <header className={"rs-top" + (nascosta && !menu ? " is-hidden" : "")}>
      <a className="rs-brand" href="/admin" aria-label="Home dell'area riservata">
        <img src="/assets/img/brand/logo-rd.png" alt="" width={36} height={36} />
      </a>
      <div className="rs-title">
        <small>{NOMI[modulo]}</small>
        <strong>{titolo}</strong>
      </div>
      {!online && <span className="rs-offline" role="status"><WifiOff aria-hidden="true" />Offline</span>}
      <button type="button" className="rs-icon-btn rs-menu-btn" aria-label="Apri il menu" aria-expanded={menu} onClick={() => setMenu(true)}>
        <Menu aria-hidden="true" />{nuove > 0 && modulo !== "preventivi" && <i className="rs-dot" aria-hidden="true" />}
      </button>
    </header>

    {/* computer: barra laterale */}
    <aside className="rs-side" aria-label="Navigazione">
      <a className="rs-side-brand" href="/admin">
        <img src="/assets/img/brand/logo-rd.png" alt="" width={40} height={40} />
        <span><strong>Romanazzi</strong><small>Area riservata</small></span>
      </a>
      <div className="rs-switch" role="group" aria-label="Modulo">
        <a href={CANTIERI + "#dashboard"} aria-current={modulo === "cantieri" ? "true" : undefined}>Cantieri</a>
        <a href="/admin/preventivo.html" aria-current={modulo === "preventivi" ? "true" : undefined}>Preventivi{nuove > 0 && modulo !== "preventivi" && <i className="rs-dot" aria-hidden="true" />}</a>
      </div>
      <nav className="rs-side-nav" aria-label={NOMI[modulo]}>
        {modulo === "home"
          ? [...SCHEDE.cantieri.slice(0, 2), ...SCHEDE.preventivi.slice(1)].map(s => link(s, "rs-side-a"))
          : schede.filter(s => !(modulo === "preventivi" && s.id === "home")).map(s => link(s, "rs-side-a"))}
      </nav>
      <div className="rs-side-foot">
        {!online && <span className="rs-offline" role="status"><WifiOff aria-hidden="true" />Sei offline</span>}
        <a className="rs-side-a" href="/admin" aria-current={modulo === "home" ? "page" : undefined}><span className="rs-tab-ico"><House aria-hidden="true" /></span><span className="rs-tab-l">Home</span></a>
        <Esci className="rs-side-a rs-side-esci" />
      </div>
    </aside>

    {/* telefono: barra di navigazione in basso */}
    {schede.length > 0 && <nav className="rs-tabs" aria-label={NOMI[modulo]} data-n={schede.length}>
      {schede.map(s => link(s, "rs-tab"))}
    </nav>}

    {menu && <Foglio chiudi={chiudiMenu} modulo={modulo} nuove={nuove} />}
  </>;
}
