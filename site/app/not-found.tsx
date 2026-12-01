import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Pagina non trovata | Romanazzi Domenico", robots: { index: false } };

/* 404 del sito: riusa il contenuto di public/404.html (stessa grafica del sito pubblico),
   con i percorsi resi assoluti perché la pagina può aprirsi a qualsiasi indirizzo. */
const html = fs.readFileSync(path.join(process.cwd(), "public", "404.html"), "utf8");
const assoluti = (s: string) => s.replace(/(href|src)="(?!https?:|\/|#|mailto:|tel:|data:)/g, '$1="/');
const corpo = assoluti(html.slice(html.indexOf(">", html.indexOf("<body")) + 1, html.indexOf("<script src="))).trim();
const css = (html.match(/<link rel="stylesheet" href="([^"]+style\.css[^"]*)"/) || [])[1] || "assets/css/style.css";
const script = [...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)].map(m => "/" + m[1].replace(/^\//, ""));

export default function NotFound() {
  return <>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@75..125,400..700&family=Libre+Caslon+Text:ital@1&display=swap" precedence="default" />
    <link rel="stylesheet" href={"/" + css.replace(/^\//, "")} precedence="default" />
    <div dangerouslySetInnerHTML={{ __html: corpo }} />
    {script.map(s => <script key={s} src={s} defer />)}
  </>;
}
