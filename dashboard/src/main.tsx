import { createRoot, type Root } from "react-dom/client";
import "./index.css";
import GlassyDashboard, { type GlassyDashboardProps } from "@/components/ui/glassy-dashboard";

/* Punto d'ingresso per la pagina statica: gestionale.js chiama
   window.RDDashboard.mount(elemento, props) quando apre la dashboard. */
let root: Root | null = null;
let host: HTMLElement | null = null;

export function mount(el: HTMLElement, props: GlassyDashboardProps) {
  if (root && host !== el) unmount();
  if (!root) { root = createRoot(el); host = el; }
  root.render(<GlassyDashboard {...props} />);
}
export function unmount() {
  root?.unmount();
  root = null; host = null;
}
