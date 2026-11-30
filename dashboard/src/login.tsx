import { createRoot } from "react-dom/client";
import "@/font.css";
import "./login.css";
import Login06 from "@/components/ui/login-3";

/* Monta il login React al posto del modulo HTML di riserva di /admin/login.html */
const el = document.getElementById("rd-login");
if (el) {
  const q = new URLSearchParams(location.search);
  createRoot(el).render(<Login06 logo="/assets/img/brand/logo-rd.png" errore={q.has("errore")} uscito={q.has("uscito")} />);
}
