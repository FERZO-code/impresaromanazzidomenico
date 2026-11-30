import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

/* Compila la dashboard in un unico file per l'area riservata statica:
   site/admin/dash/rd-dashboard.js (+ .css), che espone window.RDDashboard. */
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: path.resolve(__dirname, "../site/admin/dash"),
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: { entry: path.resolve(__dirname, "src/main.tsx"), name: "RDDashboard", formats: ["iife"], fileName: () => "rd-dashboard.js" },
    rollupOptions: { output: { assetFileNames: "rd-dashboard[extname]" } },
  },
});
