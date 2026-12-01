/* Service worker dell'area riservata (scope /admin/): rende l'app installabile sul telefono
   e, senza rete, mostra una pagina chiara invece dell'errore del browser.
   Non salva pagine né dati: tutto continua ad arrivare dal server, sempre aggiornato. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const OFFLINE = `<!doctype html><html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#143039">
<title>Offline | Romanazzi Domenico</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#143039;color:#e9eef0;font:16px/1.5 system-ui,sans-serif;text-align:center}
main{max-width:340px}h1{font-size:1.5rem;margin:16px 0 8px}p{color:#a9b8bd;margin:0 0 24px}
button{min-height:50px;padding:0 24px;border:0;border-radius:16px;background:#FF680B;color:#14100d;font:inherit;font-weight:800}
.i{width:64px;height:64px;margin:0 auto;border-radius:20px;background:rgba(255,255,255,.08);display:grid;place-items:center;font-size:30px}</style></head>
<body><main><div class="i" aria-hidden="true">⚡</div><h1>Sei senza connessione</h1>
<p>L'area riservata ha bisogno di internet per leggere e salvare i dati. Riprova appena torna il segnale.</p>
<button onclick="location.reload()">Riprova</button></main></body></html>`;

self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
