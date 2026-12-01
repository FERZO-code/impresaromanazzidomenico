import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

/* Pagine dell'area riservata non ancora portate in Next.js (HTML in public/admin):
   compila la stessa navigazione React (components/shell) e la dashboard in public/assets/app/.
   Si lancia a mano con `npm run build:legacy` e i file si pubblicano già compilati.
   Quando tutte le pagine saranno in Next.js, questo file e legacy/ si possono eliminare. */
const qui = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  plugins: [react()],
  base: "/assets/app/",
  publicDir: false,
  resolve: { alias: { "@": qui } },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: path.resolve(qui, "public/assets/app"),
    emptyOutDir: true,
    target: "es2020",
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { shell: path.resolve(qui, "legacy/shell.tsx") },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: a => (/^shell\.css$/.test(a.name || "") ? "[name][extname]" : "chunks/[name]-[hash][extname]"),
        manualChunks: id => (/node_modules\/(react|react-dom|scheduler)\//.test(id) ? "react" : undefined),
      },
    },
  },
});
