import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppShell, type Modulo } from "@/components/shell/AppShell";

/* Punto d'ingresso comune a tutte le pagine dell'area riservata.
   - monta il guscio dell'app (barre di navigazione) in #rd-shell;
   - nel gestionale cantieri carica la dashboard React (in un file a parte, solo lì)
     e avvisa gestionale.js con l'evento "rd:pronto";
   - registra il service worker che rende l'area riservata installabile come app. */
type DashboardApi = { mount: (el: HTMLElement, props: unknown) => void; unmount: () => void };
declare global { interface Window { RDDashboard?: DashboardApi } }

const el = document.getElementById("rd-shell");
if (el) {
  const modulo = (el.dataset.modulo || "home") as Modulo;
  document.body.classList.add("rs-app", "rs-app--" + modulo);
  /* render sincrono: le barre compaiono nello stesso fotogramma, senza salti */
  flushSync(() => createRoot(el).render(<AppShell modulo={modulo} pagina={el.dataset.pagina} />));

  if (modulo === "cantieri") {
    import("./dashboard")
      .then(m => { window.RDDashboard = { mount: m.mount as DashboardApi["mount"], unmount: m.unmount }; })
      .catch(() => { /* senza dashboard React resta quella semplice di gestionale.js */ })
      .finally(() => window.dispatchEvent(new Event("rd:pronto")));
  }
}

if ("serviceWorker" in navigator && location.protocol === "https:") {
  addEventListener("load", () => { navigator.serviceWorker.register("/sw-admin.js", { scope: "/admin" }).catch(() => {}); });
}
