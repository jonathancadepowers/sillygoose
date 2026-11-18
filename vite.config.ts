import { defineConfig } from "vite";

// Bundles the small amount of browser code and the stylesheet into public/assets.
// The server renders pages and references these files by fixed names.
export default defineConfig({
  build: {
    outDir: "public/assets",
    emptyOutDir: true,
    manifest: false,
    rollupOptions: {
      input: { app: "src/client/app.ts" },
      output: {
        entryFileNames: "[name].js",
        assetFileNames: "[name][extname]",
      },
    },
  },
});
