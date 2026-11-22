// An analysis page that is still being made fills itself in.
//
// The server draws the page from parts (the chips, the summary, the timeline,
// the four sections), each with a stamp of its content in data-v. While more
// is coming, this asks the server about once a second for the parts whose
// stamp has changed (GET /a/:id/live) and puts the new HTML in place:
//   - chips, summary and timeline are swapped whole
//   - a section is brought up to date row by row, so that an open section, a
//     row being read, or a note that is open is never disturbed
// A pill in the corner says what is being done now. When everything is
// finished it says so and goes away.
import { enhanceTimeline } from "./timeline.js";

type StepState = "done" | "now" | "wait" | "failed";
type Progress = {
  live: boolean;
  failed: string | null;
  done: boolean;
  text: string;
  steps: { label: string; state: StepState; note?: string }[];
  elapsed: number;
  remaining: number | null;
  pieces: Record<string, "wait" | "working" | "done" | "failed">;
};
type Part = "chips" | "summary" | "timeline" | "tools" | "terms" | "takes";
type Update = { progress: Progress; html: Partial<Record<Part, string>> };

const PARTS: Part[] = ["chips", "summary", "timeline", "tools", "terms", "takes"];
const SECTIONS: Part[] = ["tools", "terms", "takes"];
const ID: Record<Part, string> = { chips: "live-chips", summary: "live-summary", timeline: "live-timeline", tools: "tools", terms: "terms", takes: "takes" };
const FAST_MS = 1000; // while insights are still being found
const SLOW_MS = 2500; // while only the web check is left

const make = (html: string): HTMLElement | null => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement | null;
};
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// Gives back `refresh`: ask the server once, now, whatever the page's state
// (used after the reader hides or shows something, which changes the rows).
export function startLive(article: HTMLElement, hooks: { rowsChanged: () => void }): { refresh: () => void } {
  const pill = startPill();
  const url = article.dataset.live ?? article.dataset.refresh;
  if (!url) return { refresh: () => {} };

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
  const busy = (row: HTMLElement) => row.contains(document.activeElement) || !!row.querySelector(".tip:hover, .tip[data-open]");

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
    // The tabs over the list, and the two views beside it (the frontier
    // models, what is hidden): each swapped whole. The view that is showing
    // stays, unless its tab has gone.
    const body = old.querySelector<HTMLElement>(".block-body");
    const list = old.querySelector<HTMLElement>(".items");
    if (!body || !list) return;
    for (const [name, where] of [[".views-bar", "first"], [".models-list", "before"], [".hidden-items", "after"]] as const) {
      const part = body.querySelector<HTMLElement>(`:scope > ${name}`);
      const freshPart = fresh.querySelector<HTMLElement>(`.block-body > ${name}`);
      if (part && freshPart) part.replaceWith(freshPart);
      else if (part) part.remove();
      else if (freshPart) where === "first" ? body.prepend(freshPart) : where === "before" ? list.before(freshPart) : list.after(freshPart);
    }
    const view = body.dataset.view ?? "list";
    const tabs = Array.from(body.querySelectorAll<HTMLElement>(".views-tab"));
    if (!tabs.some((tab) => tab.dataset.view === view)) delete body.dataset.view;
    tabs.forEach((tab) => tab.setAttribute("aria-selected", String(tab.dataset.view === (body.dataset.view ?? "list"))));
    // The tag the list is filtered by stays pressed; if no row carries it any more, the filter goes.
    const chips = Array.from(body.querySelectorAll<HTMLElement>(".views-tag"));
    if (body.dataset.tag && !chips.some((chip) => chip.dataset.tag === body.dataset.tag)) {
      delete body.dataset.tag;
      document.getElementById(`tagf-${old.id}`)?.remove();
    }
    chips.forEach((chip) => chip.setAttribute("aria-pressed", String(chip.dataset.tag === body.dataset.tag)));
    // The rows: add what is new, replace what has changed, keep the rest untouched.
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
      const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}${have}`, { headers: { accept: "application/json" } });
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
  if (article.dataset.live) void ask();
  return { refresh: () => void ask() };
}

// The progress pill. Drawn by the server; kept current here.
function startPill(): { show: (progress: Progress) => void } {
  const pill = document.getElementById("live-pill");
  const text = pill?.querySelector<HTMLElement>(".pill-text");
  const time = pill?.querySelector<HTMLElement>(".pill-clock");
  if (!pill || !text || !time) return { show: () => {} };

  // The clock counts down to when everything should be finished. That is a
  // guess, and the server sends a fresh one with every report. The clock does
  // not jump about with each of them: it eases toward the newest guess,
  // running a little fast or standing still for a moment, and only jumps
  // when the guess has moved a long way.
  let target: number | null = pill.dataset.remaining ? Number(pill.dataset.remaining) : null;
  let shown = target;
  let running = pill.dataset.state === "live";
  const draw = () => {
    time.textContent = !running || shown == null ? "" : shown < 5 ? "Almost done" : `~${clock(Math.ceil(shown))} left`;
  };
  const tick = () => {
    if (running && target != null && shown != null) {
      const gap = target - shown; // above zero: more is left than the clock says
      if (Math.abs(gap) > 20) shown = target;
      else shown = Math.max(0, shown - Math.min(3, Math.max(0, 1 - gap * 0.25)));
      target = Math.max(0, target - 1);
    }
    draw();
  };
  draw();
  const ticking = window.setInterval(tick, 1000);

  // The "i" beside the opening sentence opens and closes the longer account.
  const info = pill.querySelector<HTMLButtonElement>(".pill-info");
  const more = pill.querySelector<HTMLElement>(".pill-more");
  if (info && more) {
    info.addEventListener("click", () => {
      more.hidden = !more.hidden;
      info.setAttribute("aria-expanded", String(!more.hidden));
    });
  }

  let finished = false;
  const show = (p: Progress) => {
    if (finished) return;
    text.textContent = p.text;
    target = p.remaining;
    if (shown == null || target == null) shown = target;
    pill.dataset.state = p.failed ? "failed" : p.done ? "done" : "live";
    if (p.failed) {
      running = false;
      if (!pill.querySelector(".pill-note")) {
        const note = document.createElement("p");
        note.className = "pill-note";
        const back = document.createElement("a");
        back.href = "/";
        back.textContent = "Back to the start";
        note.append(`${p.failed} `, back);
        pill.append(note);
      }
    } else if (p.done) {
      // Finished: say so, then leave.
      finished = true;
      running = false;
      window.clearInterval(ticking);
      window.setTimeout(() => pill.classList.add("is-leaving"), 3500);
      window.setTimeout(() => pill.remove(), 4300);
    } else running = true;
    draw();
  };
  return { show };
}
