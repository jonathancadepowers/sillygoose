// Fonts are self-hosted (bundled by Vite), not fetched from a third party.
// Archivo: the "wdth" files carry both the weight and width axes.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/archivo/wdth-italic.css";
import "@fontsource-variable/caveat/wght.css";
import "./site.css";
import "./timeline.css";
import { enhanceTimeline } from "./timeline.js";

// Browser code for the real UI goes here as the page is built up.
// (The goose's wing loop is pure CSS; see site.css.)

// The timeline is drawn by the server; this adds pointing, touch, keyboard
// stepping and the link to the count chips above it.
document.querySelectorAll<HTMLElement>(".rp").forEach((root) => {
  // The count chips in the same article are this timeline's legend.
  enhanceTimeline(root, root.closest("article")?.querySelector<HTMLElement>(".chips") ?? null);
});
