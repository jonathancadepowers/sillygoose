import { defineConfig } from "vite";

// Bundles the small amount of browser code and the stylesheet into public/assets.
// The server renders pages and references these files by fixed names.
export default defineConfig({
  // Built files are served from /assets, so URLs inside the CSS (fonts) must
  // be prefixed with it. publicDir is off because the output lives inside
  // public/ and Vite would otherwise copy public/ into itself.
  base: "/assets/",
  publicDir: false,
  build: {
    outDir: "public/assets",
    emptyOutDir: true,
    manifest: false,
    rollupOptions: {
      input: { app: "src/client/app.ts", site: "src/client/site.ts" },
      output: {
        entryFileNames: "[name].js",
        assetFileNames: "[name][extname]",
      },
    },
  },
});
