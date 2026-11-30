import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

/* Pagina di accesso: bundle separato e leggero in site/admin/login-app/
   (cartella lasciata libera dal middleware, perché si apre prima del login). */
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: path.resolve(__dirname, "../site/admin/login-app"),
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: { entry: path.resolve(__dirname, "src/login.tsx"), name: "RDLogin", formats: ["iife"], fileName: () => "rd-login.js" },
    rollupOptions: { output: { assetFileNames: "rd-login[extname]" } },
  },
});
