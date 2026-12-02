import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  // Matches the `@/*` aliases in components.json (L2).
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "src"),
    },
  },
  server: {
    port: 3000,
    host: "0.0.0.0",
  },
  preview: {
    port: 3000,
  },
  build: {
    outDir: "../backend/build",
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
    // Single self-contained IIFE bundle (no import/export statements).
    // Reason: this repo serves the SPA as static files from the Express
    // backend deployed on Vercel with legacy `builds: [{ src: "*.js" }]`.
    // Vercel compiles every ESM .js file to CommonJS ("Node.js functions
    // are compiled from ESM to CommonJS"), which breaks real-ESM Vite
    // chunks in the browser (`exports is not defined` -> blank page).
    // An IIFE bundle has no module syntax, so it is served untouched —
    // the same shape CRA/webpack emitted before the Vite migration.
    assetsInlineLimit: 100000000,
    // Stable filenames (no content hash). Reason: the committed backend/build
    // output and the deployed files can skew by one deploy (Dec 2026 outage:
    // index.html referenced assets/index-6jhb2x1D.js, absent from the bundle,
    // and the SPA fallback served HTML for it -> blank page with no error).
    // Fixed names make any HTML/asset mix boot the same bundle instead of a
    // blank page; caching stays correct because deploys overwrite the files.
    rollupOptions: {
      output: {
        format: "iife",
        inlineDynamicImports: true,
        entryFileNames: "assets/index.js",
        chunkFileNames: "assets/index.js",
        assetFileNames: "assets/[name][extname]",
      },
    },
  },
  // Expose both prefixes so the original REACT_APP_BACKEND_URL name keeps working.
  envPrefix: ["VITE_", "REACT_APP_"],
});
