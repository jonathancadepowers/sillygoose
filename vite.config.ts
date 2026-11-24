import { defineConfig } from "vite";

// Bundles the small amount of browser code and the stylesheet into public/assets.
// The server renders pages and references these files by fixed names.
//
// Two separate builds, so that neither shares a chunk with the other: the
// site itself (site.js, site.css), and with `--mode embed` the card other
// sites put in an iframe (embed.js, embed.css; see routes/shares.tsx).
// Neither empties the folder, since each would delete the other's files;
// `npm run build` clears it first.
export default defineConfig(({ mode }) => ({
  // Built files are served from /assets, so URLs inside the CSS (fonts) must
  // be prefixed with it. publicDir is off because the output lives inside
  // public/ and Vite would otherwise copy public/ into itself.
  base: "/assets/",
  publicDir: false,
  build: {
    outDir: "public/assets",
    emptyOutDir: false,
    manifest: false,
    rollupOptions: {
      input: (mode === "embed" ? { embed: "src/client/embed.ts" } : { site: "src/client/site.ts" }) as Record<string, string>,
      output: {
        entryFileNames: "[name].js",
        assetFileNames: "[name][extname]",
      },
    },
  },
}));
