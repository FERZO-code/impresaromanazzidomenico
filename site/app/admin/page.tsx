import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { Saluto } from "@/components/admin/Saluto";

export const metadata: Metadata = { title: "Area riservata" };

const ICONE: Record<string, ReactNode> = {
  cantieri: <path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6" />,
  preventivi: <path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" />,
  richieste: <path d="M4 5h16v11H8l-4 4z" />,
  archivio: <path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4" />,
  costi: <path d="M4 7h16v12H4zM4 7l2-3h12l2 3M9 12h6" />,
  clienti: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>,
};
const Ico = ({ k }: { k: string }) => <span className="h-ico"><svg viewBox="0 0 24 24" aria-hidden="true">{ICONE[k]}</svg></span>;

const SCHEDE = [
  { k: "preventivi", href: "/admin/preventivo.html", t: "Preventivi", s: "Nuovo preventivo o conto lavori, con PDF" },
  { k: "richieste", href: "/admin/richieste.html", t: "Richieste", s: "Richieste di preventivo arrivate dal sito" },
  { k: "archivio", href: "/admin/archivio.html", t: "Archivio", s: "Preventivi e conti salvati" },
  { k: "costi", href: "/admin/cantieri.html#costi", t: "Costi", s: "Spese dell'impresa e documenti: cassa edile, fatture…" },
  { k: "clienti", href: "/admin/clienti.html", t: "Clienti", s: "Rubrica con contatti e dati" },
];

/* Home dell'area riservata: "Dove vuoi andare?" */
export default function AdminHome() {
  return <div className="g-body rs-app rs-app--home">
    <AppShell modulo="home" />
    <main className="h-wrap">
      <header className="h-top">
        <img src="/assets/img/brand/logo-rd.png" alt="" width={56} height={56} />
        <div><Saluto /><h1>Dove vuoi andare?</h1></div>
        <form className="h-esci-top" method="post" action="/api/logout"><button className="h-esci" type="submit">Esci</button></form>
      </header>

      <a className="h-card h-card--main" href="/admin/cantieri.html#dashboard">
        <Ico k="cantieri" />
        <span className="h-txt"><b>Gestione cantieri</b><small>Dashboard, rapportini, lavori da consuntivare e operai</small></span>
        <span className="h-go" aria-hidden="true">→</span>
      </a>
      <a className="h-quick" href="/admin/cantieri.html#rapportino"><span>+</span> Rapportino di oggi</a>

      <div className="h-grid">
        {SCHEDE.map(c => <a key={c.k} className="h-card" href={c.href}>
          <Ico k={c.k} />
          <span className="h-txt"><b>{c.t}</b><small>{c.s}</small></span>
        </a>)}
      </div>
      <form className="h-esci-fondo" method="post" action="/api/logout"><button className="h-esci" type="submit">Esci dall&apos;area riservata</button></form>
    </main>
  </div>;
}
