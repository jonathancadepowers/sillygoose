// The Best Three Moments viewer (BestMoments.tsx): the video on this page,
// the three moments as columns under it, and the reader moves between them
// when they choose (a press on a column, Previous and Next, or ← and →).
// Each moment starts a few seconds before it comes up.
import { Player, type Card } from "./shuffle.js";

const LEAD = 3; // seconds of the video before each moment

export function startBestViewer(): void {
  const view = document.querySelector<HTMLDialogElement>("dialog.best-view");
  const open = document.querySelector<HTMLButtonElement>(".best-watch");
  if (!view || !open) return;
  const frames = view.querySelector<HTMLElement>(".bv-frames")!;
  const cols = Array.from(view.querySelectorAll<HTMLButtonElement>(".bv-col"));
  const prev = view.querySelector<HTMLButtonElement>(".bv-prev")!;
  const next = view.querySelector<HTMLButtonElement>(".bv-next")!;
  const where = view.querySelector<HTMLElement>(".bv-where")!;
  const times = cols.map((c) => Number(c.dataset.t) || 0);
  let player: Player | null = null;
  let at = 0;

  const go = (i: number) => {
    if (i < 0 || i >= cols.length) return;
    at = i;
    const start = Math.max(0, times[i]! - LEAD);
    player?.cmd("seekTo", start, true);
    player?.cmd("playVideo");
    cols.forEach((c, k) => (k === i ? c.setAttribute("aria-current", "true") : c.removeAttribute("aria-current")));
    prev.disabled = i === 0;
    next.disabled = i === cols.length - 1;
    where.textContent = `Moment ${i + 1} of ${cols.length}`;
  };

  open.addEventListener("click", (e) => {
    // The button sits in the section's header, which would otherwise close the section.
    e.preventDefault();
    // The page's own little player, if it is playing, stops.
    const pip = document.querySelector<HTMLIFrameElement>(".pip-frame");
    if (pip?.src) pip.contentWindow?.postMessage(JSON.stringify({ event: "command", func: "pauseVideo", args: [] }), new URL(pip.src).origin);
    view.showModal();
    // The press that opened it lets the video play with sound.
    const card = { yt: view.dataset.yt!, start: Math.max(0, times[0]! - LEAD), seconds: times[0]!, video: view.dataset.video ?? null } as unknown as Card;
    player = new Player(card, true);
    player.frame.classList.add("is-on");
    frames.append(player.frame);
    player.cmd("unMute");
    go(0);
  });
  cols.forEach((c, i) => c.addEventListener("click", () => go(i)));
  prev.addEventListener("click", () => go(at - 1));
  next.addEventListener("click", () => go(at + 1));
  view.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") go(at + 1);
    else if (e.key === "ArrowLeft") go(at - 1);
    else return;
    e.preventDefault();
  });
  const shut = () => view.close();
  view.querySelector(".bv-close")?.addEventListener("click", shut);
  view.addEventListener("click", (e) => {
    if (e.target === view) shut();
  });
  // Closed, the video stops and goes.
  view.addEventListener("close", () => {
    player?.drop();
    player = null;
  });
}
