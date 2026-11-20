// An analysis page that is still being made fills itself in.
//
// The server draws the page from parts (the chips, the summary, the timeline,
// the four sections), each with a stamp of its content in data-v. While more
// is coming, this asks the server about once a second for the parts whose
// stamp has changed (GET /a/:id/live) and puts the new HTML in place:
//   - chips, summary and timeline are swapped whole
//   - a section is brought up to date row by row, so that an open section, a
//     row being read, or a note that is open is never disturbed
// A pill in the corner says what is being done now; pressing it opens the
// list of steps. When everything is finished it says so and goes away.
import { enhanceTimeline } from "./timeline.js";

type StepState = "done" | "now" | "wait" | "failed";
type Progress = {
  live: boolean;
  failed: string | null;
  done: boolean;
  text: string;
  steps: { label: string; state: StepState; note?: string }[];
  elapsed: number;
  pieces: Record<string, "wait" | "working" | "done" | "failed">;
};
type Part = "chips" | "summary" | "timeline" | "tools" | "terms" | "takes" | "tips";
type Update = { progress: Progress; html: Partial<Record<Part, string>> };

const PARTS: Part[] = ["chips", "summary", "timeline", "tools", "terms", "takes", "tips"];
const SECTIONS: Part[] = ["tools", "terms", "takes", "tips"];
const ID: Record<Part, string> = { chips: "live-chips", summary: "live-summary", timeline: "live-timeline", tools: "tools", terms: "terms", takes: "takes", tips: "tips" };
const FAST_MS = 1000; // while insights are still being found
const SLOW_MS = 2500; // while only the web check is left

const make = (html: string): HTMLElement | null => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement | null;
};
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function startLive(article: HTMLElement, hooks: { rowsChanged: () => void }): void {
  const pill = startPill();
  const url = article.dataset.live;
  if (!url) return;

  // The timeline and the chips above it are wired together (the chips are its
  // legend), so when either is replaced the pair is wired afresh. A timeline
  // that was not itself replaced is swapped for a copy first, which drops the
  // listeners it had.
  const rewire = (timelineIsNew: boolean) => {
    let root = document.querySelector<HTMLElement>("#live-timeline .rp");
    if (!root) return;
    if (!timelineIsNew) {
      const copy = root.cloneNode(true) as HTMLElement;
      copy.classList.add("rp-still");
      copy.removeAttribute("data-on");
      copy.removeAttribute("data-kind");
      copy.querySelectorAll("[data-on], [data-glow]").forEach((el) => {
        el.removeAttribute("data-on");
        el.removeAttribute("data-glow");
      });
      root.replaceWith(copy);
      root = copy;
    }
    enhanceTimeline(root, document.getElementById("live-chips"));
  };

  const swap = (part: Part, html: string): boolean => {
    const old = document.getElementById(ID[part]);
    if (html === "") {
      old?.remove();
      return true;
    }
    const fresh = make(html);
    if (!fresh) return false;
    if (old) old.replaceWith(fresh);
    else if (part === "timeline") (document.getElementById(ID.summary) ?? document.getElementById(ID.chips))?.after(fresh);
    else return false;
    return true;
  };

  // A row the reader is busy with (a note open under the pointer, or holding focus) is left for the next round.
  const busy = (row: HTMLElement) => row.contains(document.activeElement) || !!row.querySelector(".tip:hover");

  const applySection = (part: Part, html: string) => {
    const old = document.getElementById(ID[part]);
    if (html === "") {
      old?.remove();
      return;
    }
    const fresh = make(html);
    if (!fresh) return;
    if (!old) {
      // A section that was not on the page: put it in its place among the others.
      fresh.style.setProperty("--link-x", `${Math.round(4 + Math.random() * 88)}%`);
      fresh.querySelectorAll(".item").forEach((row) => row.classList.add("item-new"));
      const later = SECTIONS.slice(SECTIONS.indexOf(part) + 1)
        .map((p) => document.getElementById(ID[p]))
        .find(Boolean);
      const earlier = SECTIONS.slice(0, SECTIONS.indexOf(part))
        .reverse()
        .map((p) => document.getElementById(ID[p]))
        .find(Boolean);
      if (later) later.before(fresh);
      else (earlier ?? document.getElementById(ID.timeline) ?? document.getElementById(ID.summary))?.after(fresh);
      return;
    }
    // The header: how far the section has got, and its count.
    old.dataset.state = fresh.dataset.state ?? "";
    const count = old.querySelector(".block-count");
    const freshCount = fresh.querySelector(".block-count");
    if (count && freshCount) count.innerHTML = freshCount.innerHTML;
    // The rows: add what is new, replace what has changed, keep the rest untouched.
    const list = old.querySelector<HTMLElement>(".items");
    if (!list) return;
    const freshRows = Array.from(fresh.querySelectorAll<HTMLElement>(".items > .item"));
    const wanted = new Set(freshRows.map((row) => row.id));
    Array.from(list.children).forEach((row) => {
      if (!wanted.has(row.id)) row.remove();
    });
    let upToDate = true;
    let before: Element | null = null;
    for (const row of freshRows) {
      let now: HTMLElement | null = document.getElementById(row.id);
      if (!now) {
        row.classList.add("item-new");
        now = row;
      } else if (now.dataset.v !== row.dataset.v) {
        if (busy(now)) upToDate = false;
        else {
          now.replaceWith(row);
          now = row;
        }
      }
      const place: Element | null = before ? before.nextElementSibling : list.firstElementChild;
      if (place !== now) list.insertBefore(now, place);
      before = now;
    }
    // Stamped as current only when it is; otherwise the server sends it again.
    old.dataset.v = upToDate ? (fresh.dataset.v ?? "") : "";
  };

  const apply = (update: Update) => {
    const { html } = update;
    let chipsNew = false;
    let timelineNew = false;
    if (html.chips !== undefined) chipsNew = swap("chips", html.chips);
    if (html.summary !== undefined) swap("summary", html.summary);
    if (html.timeline !== undefined) {
      const old = document.querySelector<HTMLElement>("#live-timeline .rp");
      // Not while it is being pointed at or tabbed through: next round.
      if (!old || !(old.matches(":hover") || old.contains(document.activeElement))) {
        const had = new Set(Array.from(old?.querySelectorAll<HTMLAnchorElement>(".rp-ring") ?? [], (a) => a.getAttribute("href")));
        timelineNew = swap("timeline", html.timeline);
        // The rings that were not there before rise into place.
        if (timelineNew && old) {
          document.querySelectorAll<HTMLElement>("#live-timeline .rp-item").forEach((li) => {
            if (!had.has(li.querySelector(".rp-ring")?.getAttribute("href") ?? null)) li.classList.add("rp-new");
          });
        }
      }
    }
    if (chipsNew || timelineNew) rewire(timelineNew);
    let rows = false;
    for (const part of SECTIONS) {
      const fresh = html[part];
      if (fresh === undefined) continue;
      applySection(part, fresh);
      rows = true;
    }
    if (rows) hooks.rowsChanged();
    pill.show(update.progress);
  };

  let misses = 0;
  let timer = 0;
  const ask = async () => {
    window.clearTimeout(timer);
    // A page nobody is looking at does not ask; it catches up when it is looked at again.
    if (document.visibilityState === "hidden") return;
    let wait = FAST_MS;
    try {
      const have = new URLSearchParams();
      for (const part of PARTS) {
        const v = document.getElementById(ID[part])?.dataset.v;
        if (v) have.set(part, v);
      }
      const res = await fetch(`${url}?${have}`, { headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(String(res.status));
      const update = (await res.json()) as Update;
      misses = 0;
      apply(update);
      if (!update.progress.live) {
        // One last look, so nothing held back for a busy row is left stale.
        if (PARTS.some((part) => document.getElementById(ID[part])?.dataset.v === "")) timer = window.setTimeout(ask, SLOW_MS);
        return;
      }
      const finding = Object.values(update.progress.pieces).some((piece) => piece === "wait" || piece === "working");
      wait = finding ? FAST_MS : SLOW_MS;
    } catch {
      // The connection dropped, or the server is restarting: try again, more slowly each time.
      wait = Math.min(15_000, FAST_MS * 2 ** ++misses);
    }
    timer = window.setTimeout(ask, wait);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void ask();
  });
  void ask();
}

// The progress pill. Drawn by the server; kept current here.
function startPill(): { show: (progress: Progress) => void } {
  const pill = document.getElementById("live-pill");
  const main = pill?.querySelector<HTMLButtonElement>(".pill-main");
  const text = pill?.querySelector<HTMLElement>(".pill-text");
  const time = pill?.querySelector<HTMLElement>(".pill-clock");
  const steps = pill?.querySelector<HTMLElement>(".pill-steps");
  if (!pill || !main || !text || !time || !steps) return { show: () => {} };

  // Pressing the pill opens and closes the list of steps.
  main.addEventListener("click", () => {
    steps.hidden = !steps.hidden;
    main.setAttribute("aria-expanded", String(!steps.hidden));
  });

  // The clock runs here between the server's reports of the time elapsed.
  let elapsed = Number(pill.dataset.elapsed) || 0;
  let since = performance.now();
  let running = pill.dataset.state === "live";
  const tick = () => {
    if (running) time.textContent = clock(elapsed + (performance.now() - since) / 1000);
  };
  tick();
  const ticking = window.setInterval(tick, 1000);

  // One tip at a time, changing every few seconds.
  const tips = Array.from(pill.querySelectorAll<HTMLElement>(".pill-tips span"));
  let tip = 0;
  const turning = window.setInterval(() => {
    if (tips.length < 2) return;
    tips[tip]!.classList.remove("is-on");
    tip = (tip + 1) % tips.length;
    tips[tip]!.classList.add("is-on");
  }, 6500);

  let finished = false;
  const show = (p: Progress) => {
    if (finished) return;
    text.textContent = p.text;
    elapsed = p.elapsed;
    since = performance.now();
    pill.dataset.state = p.failed ? "failed" : p.done ? "done" : "live";
    steps.replaceChildren(
      ...p.steps.map((s) => {
        const li = document.createElement("li");
        li.dataset.state = s.state;
        li.append(document.createElement("i"));
        const label = document.createElement("span");
        label.textContent = s.label;
        li.append(label);
        if (s.note) {
          const note = document.createElement("b");
          note.textContent = s.note;
          li.append(note);
        }
        return li;
      }),
    );
    if (p.failed) {
      running = false;
      const note = pill.querySelector<HTMLElement>(".pill-note");
      if (note && !note.querySelector("a")) {
        note.classList.remove("pill-tips");
        note.removeAttribute("aria-hidden");
        const back = document.createElement("a");
        back.href = "/";
        back.textContent = "Back to the start";
        note.replaceChildren(`${p.failed} `, back);
      }
    } else if (p.done) {
      // Finished: say so, then leave.
      finished = true;
      running = false;
      window.clearInterval(ticking);
      window.clearInterval(turning);
      window.setTimeout(() => pill.classList.add("is-leaving"), 3500);
      window.setTimeout(() => pill.remove(), 4300);
    } else running = true;
  };
  return { show };
}
