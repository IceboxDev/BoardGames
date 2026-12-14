import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig } from "vite";
import { remoteAssets } from "./build/remote-assets.ts";

export default defineConfig({
  define: {
    // Which Vercel environment this bundle was built for. The WebSocket
    // client uses it to keep preview deployments off the production socket
    // (`src/lib/ws-client.ts`). Vitest evaluates this too, so tests see
    // "development".
    __DEPLOY_ENV__: JSON.stringify(process.env.VERCEL_ENV ?? "development"),
  },
  // Module workers (every `new Worker(…, { type: "module" })` here), so a
  // worker can load a chunk on demand — Connect 4's solver fetches a board's
  // opening book only when that board is first solved.
  worker: { format: "es" },
  plugins: [
    // Rulebook PDFs are linked from the assets CDN, never bundled (docs/assets.md).
    remoteAssets(),
    react(),
    tailwindcss(),
    // Bundle analyzer; emits dist/stats.html on build when ANALYZE=1.
    process.env.ANALYZE
      ? visualizer({ filename: "dist/stats.html", gzipSize: true, brotliSize: true })
      : null,
  ],
  server: {
    host: true,
    allowedHosts: true,
    // The local API server; `API_PORT` when 3001 is taken by something else.
    proxy: {
      "/api": `http://localhost:${process.env.API_PORT ?? 3001}`,
      "/ws": { target: `ws://localhost:${process.env.API_PORT ?? 3001}`, ws: true },
    },
  },
  build: {
    // ── Browser baseline: color-mix() ────────────────────────────────────
    // The theming engine and every unit built on it (select styles, ambient
    // effects, the glow-shadow family, the tone conversions) derive alpha
    // variants with `color-mix(in srgb, …)`. That lands at Chrome 111 /
    // Safari 16.2 / Firefox 113 — ABOVE Vite's default
    // `baseline-widely-available` target (chrome107 / safari16.0), so the
    // default would promise support the CSS can't deliver.
    //
    // This is not cosmetic degradation: a Tailwind shadow whose color is an
    // unsupported color-mix becomes invalid-at-computed-value-time, and since
    // ring and shadow share ONE `box-shadow` declaration, the element loses
    // its focus RING too — not just the glow.
    //
    // Decision: raise the target to match reality rather than carry an
    // `@supports` fallback path through every unit. This is a private club
    // site on modern devices; all four engines shipped color-mix in 2023.
    target: ["chrome111", "edge111", "firefox113", "safari16.2"],
    // The quiz trainer loads each of its ~2800 articles as its own chunk, and
    // gzipping every chunk (plus ~600 MB of rulebooks and art) just to print
    // the size report ran the build out of memory. The report is cosmetic.
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        // Split stable third-party libs into their own chunks so a code change
        // in `src/` does not bust the cached vendor bundles. Anything not
        // listed here stays in the entry chunk or its lazy route chunk.
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom"],
          query: ["@tanstack/react-query"],
          motion: ["framer-motion"],
          auth: ["better-auth"],
        },
      },
    },
  },
});
