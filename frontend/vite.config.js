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
    // Stable entry filename (no content hash) for the boot bundle. Reason: the
    // committed backend/build output and the deployed files can skew by one
    // deploy (Dec 2026 outage: index.html referenced a bundle absent from the
    // bundle, and the SPA fallback served HTML for it -> blank page). A stable
    // name means any deployed index.html boots the bundle that is actually
    // deployed instead of a blank page. Trade-off, stated honestly: this
    // relies on revalidation rather than unique URLs, so the server sends
    // `Cache-Control: no-cache` for index.html and the boot bundle, and
    // `immutable` for other hashed assets (see backend/index.js). Bundled
    // non-JS assets keep hashes; `public/` files are copied unhashed and rely
    // on revalidation like everything else under Express defaults.
    // chunkFileNames is left at
    // the default on purpose: pinning it would make a future dynamic import()
    // emit colliding filenames.
    rollupOptions: {
      output: {
        format: "iife",
        inlineDynamicImports: true,
        entryFileNames: "assets/index.js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
  // Expose both prefixes so the original REACT_APP_BACKEND_URL name keeps working.
  envPrefix: ["VITE_", "REACT_APP_"],
});
