// Fonts are self-hosted (bundled by Vite), not fetched from a third party.
// Archivo: the "wdth" files carry both the weight and width axes.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/archivo/wdth-italic.css";
import "@fontsource-variable/caveat/wght.css";
import "./site.css";
import "./timeline.css";
import "./share-video.css";
import "./share.css";
import "./home.css";
import "./shuffle.css";
import "./best.css";
import "./profile.css";
import { startHome } from "./home.js";
import { shareInsight, startSharing } from "./share.js";
import { startShuffle } from "./shuffle.js";
import { startHearts, startProfile, toast } from "./profile.js";
import { attemptOf, CANNOT_PLAY, verdictFor } from "./playerReports.js";
import { startBestViewer } from "./best.js";

// Modal titles are in title case: every word capitalised but the short
// joining ones (a, the, and, with...), unless it starts the title.
const SMALL = new Set(["a", "an", "the", "and", "but", "or", "nor", "for", "so", "yet", "as", "at", "by", "in", "of", "on", "to", "up", "via", "with"]);
const titleCase = (text: string): string =>
  text.replace(/[A-Za-z][\w'’]*/g, (w, i: number) => (i > 0 && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w[0]!.toUpperCase() + w.slice(1)));
import { startNotebook } from "./notebook.js";
import { enhanceTimeline } from "./timeline.js";
import { startLive } from "./live.js";
import { formatTime } from "../shared/timeline.js";
import { ago } from "../shared/ago.js";

// A person's own settings, kept in this browser (what suits a phone need not
// suit a laptop). Changed in the Settings panel under the account menu.
const readSetting = (name: string): string => {
  try {
    return localStorage.getItem(`sg:${name}`) ?? "";
  } catch {
    return "";
  }
};
const saveSetting = (name: string, value: string): void => {
  try {
    if (value) localStorage.setItem(`sg:${name}`, value);
    else localStorage.removeItem(`sg:${name}`);
  } catch {
    // No storage (a private window): it is asked each time instead.
  }
};
// Where "Open in Claude" opens: Claude's app, or the browser. "" = ask.
type ClaudeWhere = "app" | "browser";
const claudeWhere = (): ClaudeWhere | "" => {
  const v = readSetting("claude-open");
  return v === "app" || v === "browser" ? v : "";
};
const CLAUDE_FILLS = 13_000; // characters a Claude link carries whole, once encoded
const onPhone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));


// Browser code for the real UI goes here as the page is built up.
// (The goose's wing loop is pure CSS; see site.css.)

// An example opens while its icon is pointed at or focused (see site.css).
// Escape puts it away until the pointer or focus has left it.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  document.querySelectorAll<HTMLElement>(".tip:hover, .tip:focus-within").forEach((tip) => tip.setAttribute("data-closed", ""));
});
// (Rows can arrive after the page has loaded, so none of the page's
// listeners is tied to a row: the page listens once and finds what was meant.)
const reopenTip = (e: MouseEvent | FocusEvent) => {
  const tip = e.target instanceof Element ? e.target.closest<HTMLElement>(".tip[data-closed]") : null;
  if (tip && !(e.relatedTarget instanceof Node && tip.contains(e.relatedTarget))) tip.removeAttribute("data-closed");
};
document.addEventListener("mouseout", reopenTip);
document.addEventListener("focusout", reopenTip);

// In a row, the longer note (why the item came up)
// opens when its box is pressed, not when it is pointed at: pointing shows
// only the box's one-line label. One note is open at a time. Another press,
// a press elsewhere, or Escape puts it away.
const shutNote = (tip: Element) => {
  tip.removeAttribute("data-open");
  tip.querySelector(":scope > button")?.setAttribute("aria-expanded", "false");
};
document.addEventListener("click", (e) => {
  const target = e.target instanceof Element ? e.target : null;
  const tip = target?.closest(".tip-press > button")?.parentElement ?? null;
  document.querySelectorAll(".tip-press[data-open]").forEach((open) => {
    if (open !== tip && !(target && open.contains(target))) shutNote(open);
  });
  if (!tip || !tip.querySelector(".pop")) return;
  if (tip.hasAttribute("data-open")) shutNote(tip);
  else {
    tip.setAttribute("data-open", "");
    tip.querySelector(":scope > button")?.setAttribute("aria-expanded", "true");
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") document.querySelectorAll(".tip-press[data-open]").forEach(shutNote);
});

// The tl;dr box's persona chips (BestMoments.tsx): pointing at one or tabbing
// to it shows its definition (see best.css). A tap shows it too, for phones,
// where nothing is pointed at: one is open at a time, and a second tap, a tap
// anywhere else, the pointer or focus leaving it, or Escape puts it away. Escape also
// puts away the one pointed at or focused, until the pointer or focus leaves.
document.addEventListener("click", (e) => {
  const target = e.target instanceof Element ? e.target : null;
  const chip = target?.closest(".who-chip")?.parentElement ?? null;
  document.querySelectorAll(".tldr-who > li[data-open]").forEach((open) => {
    if (open !== chip) open.removeAttribute("data-open");
  });
  // Enter and Space (a click with no press count) do nothing: focus already shows the note.
  if (!chip || e.detail === 0) return;
  chip.removeAttribute("data-closed");
  chip.toggleAttribute("data-open");
});
const leaveChip = (e: MouseEvent | FocusEvent) => {
  const chip = e.target instanceof Element ? e.target.closest<HTMLElement>(".tldr-who > li") : null;
  if (!chip || (e.relatedTarget instanceof Node && chip.contains(e.relatedTarget))) return;
  chip.removeAttribute("data-closed");
  chip.removeAttribute("data-open");
};
document.addEventListener("mouseout", leaveChip);
document.addEventListener("focusout", leaveChip);
// Where a note hangs from its chip (wider than a phone), it starts at the chip's
// left edge; when that would run it off the right of the screen (a narrow
// window, a last chip), it moves left just enough to keep 16px clear.
const wideNotes = window.matchMedia("(min-width: 761px)");
const fitNote = (e: Event) => {
  const chip = e.target instanceof Element ? e.target.closest<HTMLElement>(".tldr-who > li") : null;
  const note = chip?.querySelector<HTMLElement>(".who-note");
  if (!chip || !note) return;
  note.style.left = "";
  if (!wideNotes.matches) return;
  const shown = note.style.display;
  note.style.display = "block"; // measured even before it shows
  const at = note.getBoundingClientRect();
  note.style.display = shown;
  const over = at.right - (document.documentElement.clientWidth - 16);
  if (over > 0) note.style.left = `${-Math.min(over, Math.max(at.left - 16, 0))}px`;
};
document.addEventListener("mouseover", fitNote);
document.addEventListener("focusin", fitNote);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  document.querySelectorAll(".tldr-who > li[data-open]").forEach((open) => open.removeAttribute("data-open"));
  document.querySelectorAll(".tldr-who > li:hover, .tldr-who > li:focus-within").forEach((chip) => chip.setAttribute("data-closed", ""));
});

// On a phone: the summary starts at four lines with Read More, and once the
// chips under the title scroll away, a bar of the sections (their count chips)
// stays at the top of the screen.
const phoneQuery = window.matchMedia("(max-width: 640px)");
const summary = document.querySelector<HTMLElement>(".analysis-summary:not(.is-wait)");
if (summary && phoneQuery.matches) {
  summary.dataset.clamp = "";
  if (summary.scrollHeight > summary.clientHeight + 2) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "summary-more";
    more.textContent = "Read More";
    more.setAttribute("aria-expanded", "false");
    more.addEventListener("click", () => {
      const open = summary.dataset.clamp !== undefined;
      if (open) delete summary.dataset.clamp;
      else summary.dataset.clamp = "";
      more.textContent = open ? "Show Less" : "Read More";
      more.setAttribute("aria-expanded", String(open));
    });
    summary.after(more);
  } else delete summary.dataset.clamp;
}
const titleChips = document.querySelector<HTMLElement>(".analysis .chips");
const sectionChips = titleChips ? Array.from(titleChips.querySelectorAll<HTMLAnchorElement>('.chip-link[href^="#"]')) : [];
if (titleChips && sectionChips.length && "IntersectionObserver" in window) {
  const bar = document.createElement("nav");
  bar.className = "jump-bar";
  bar.setAttribute("aria-label", "Sections");
  for (const link of sectionChips) {
    const a = link.cloneNode(true) as HTMLAnchorElement;
    a.className = "";
    a.removeAttribute("id");
    a.style.background = getComputedStyle(link.closest(".chip") ?? link).backgroundColor;
    a.addEventListener("click", () => bar.classList.remove("is-on"));
    bar.append(a);
  }
  document.body.append(bar);
  new IntersectionObserver(([seen]) => bar.classList.toggle("is-on", !!seen && !seen.isIntersecting && seen.boundingClientRect.top < 0)).observe(titleChips);
}

// A description that fits on one line leaves its row's second line free. Mark
// those rows (the stylesheet then stacks their tags into the room), and look
// again whenever the text may have re-wrapped: once the fonts are in, and when
// the window changes width.
const markShortRows = () => {
  document.querySelectorAll<HTMLElement>(".item").forEach((row) => {
    const text = row.querySelector<HTMLElement>(".item-novice");
    if (!text) return;
    const range = document.createRange();
    range.selectNodeContents(text);
    const lines = new Set(Array.from(range.getClientRects(), (box) => Math.round(box.top))).size;
    if (lines === 0) return; // inside a closed section: nothing to measure yet
    row.classList.toggle("item-short", lines <= 1);
  });
};
markShortRows();
void document.fonts?.ready.then(markShortRows);

// Which of a section's views is showing: its list (the default: no
// data-view), its frontier models, or what is hidden. The stylesheet shows
// the one named and marks its tab.
function showView(body: HTMLElement, view: string): void {
  if (view === "list") delete body.dataset.view;
  else body.dataset.view = view;
  body.querySelectorAll<HTMLElement>(".views-tab").forEach((tab) => tab.setAttribute("aria-selected", String((tab.dataset.view ?? "list") === view)));
}

// Sections start closed. A link to a section, or to a row inside one (a count
// chip, a ring on the timeline), opens it first so there is somewhere to land.
const openForHash = (arriving = false) => {
  const id = decodeURIComponent(location.hash.slice(1));
  const target = id ? document.getElementById(id) : null;
  const fold = target?.closest(".block")?.querySelector<HTMLDetailsElement>(".block-fold");
  if (!target || !fold) return;
  // A row of the list is out of sight while the section shows its frontier models.
  const body = target.closest<HTMLElement>(".block-body");
  if (body) showView(body, target.closest(".models-list") ? "models" : target.closest(".hidden-items") ? "hidden" : "list");
  const wasShut = !fold.open;
  if (wasShut) fold.open = true;
  // A row that was linked to (a ring on the timeline, a claim in the report, a video on the trends
  // page) is put in the middle of the window and kept lit, so there is no doubt which one was meant.
  // The light goes at the next press anywhere else.
  const row = target.matches(".item, .models-row") ? target : null;
  document.querySelectorAll(".is-spot").forEach((lit) => lit !== row && lit.classList.remove("is-spot"));
  if (row) {
    row.classList.add("is-spot");
    if (!arriving) return row.scrollIntoView({ block: "center" });
    // Arriving from another page: the page above the row is still finding its height (the timeline
    // draws itself, pictures come), so the row is brought back to the middle a few times, at once
    // each time, until the reader moves the page themselves.
    let theirs = false;
    const taken = () => (theirs = true);
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach((kind) => window.addEventListener(kind, taken, { once: true, passive: true }));
    const centre = () => !theirs && row.classList.contains("is-spot") && row.scrollIntoView({ block: "center", behavior: "instant" });
    centre();
    requestAnimationFrame(() => requestAnimationFrame(centre));
    [250, 700, 1500].forEach((ms) => window.setTimeout(centre, ms));
    window.addEventListener("load", centre, { once: true });
  } else if (wasShut) target.scrollIntoView();
};
document.addEventListener("pointerdown", (e) => {
  const lit = document.querySelector(".is-spot");
  if (lit && !(e.target instanceof Node && lit.contains(e.target))) lit.classList.remove("is-spot");
});
// A section's tabs (its list, the frontier models, what is hidden): a press
// on one shows that view in the list's place.
document.addEventListener("click", (e) => {
  const tab = e.target instanceof Element ? e.target.closest<HTMLElement>(".views-tab") : null;
  const body = tab?.closest<HTMLElement>(".block-body");
  if (tab && body) showView(body, tab.dataset.view ?? "list");
});
// A tag in that bar keeps only the list's rows that carry it; a second press
// shows them all again. The filter is one style rule for the section, so rows
// that arrive later (live.ts) obey it without being touched.
document.addEventListener("click", (e) => {
  const chip = e.target instanceof Element ? e.target.closest<HTMLElement>(".views-tag") : null;
  const body = chip?.closest<HTMLElement>(".block-body");
  const section = chip?.closest<HTMLElement>(".block");
  const tag = chip?.dataset.tag;
  if (!chip || !body || !section || !tag || !/^[a-z0-9-]+$/.test(tag)) return;
  const on = body.dataset.tag !== tag;
  if (on) body.dataset.tag = tag;
  else delete body.dataset.tag;
  let rule = document.getElementById(`tagf-${section.id}`);
  if (!rule) {
    rule = document.createElement("style");
    rule.id = `tagf-${section.id}`;
    document.head.append(rule);
  }
  rule.textContent = on ? `#${section.id} .block-body > .items > .item:not([data-tags~="${tag}"]) { display: none; }` : "";
  body.querySelectorAll<HTMLElement>(".views-tag").forEach((t) => t.setAttribute("aria-pressed", String(on && t.dataset.tag === tag)));
  showView(body, "list");
});
// Tags that did not fit on the bar's one line are out of sight: they are
// taken out of the keyboard's way too.
const fitTags = () => {
  document.querySelectorAll<HTMLElement>(".views-tags").forEach((row) => {
    const top = row.firstElementChild instanceof HTMLElement ? row.firstElementChild.offsetTop : 0;
    Array.from(row.children).forEach((chip) => {
      if (chip instanceof HTMLElement) chip.tabIndex = chip.offsetTop > top ? -1 : 0;
    });
  });
};
fitTags();
window.addEventListener("resize", fitTags);
// ("toggle" does not bubble, so it is caught on its way down.)
document.addEventListener(
  "toggle",
  (e) => {
    if (e.target instanceof Element && e.target.matches(".block-fold")) {
      markShortRows();
      fitTags();
    }
  },
  true,
);
window.addEventListener("hashchange", () => openForHash());
// The same link pressed twice leaves the hash as it is, so listen for the press too.
document.addEventListener("click", (e) => {
  const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
  if (link) window.setTimeout(openForHash, 0);
});
// A link from elsewhere that names a section or row opens it on arrival. A
// reload does not: the address may still carry the last thing pressed, and
// the page should come back with everything closed.
const arrival = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
if (arrival?.type !== "reload") openForHash(true);

let rewrap = 0;
let rowsWidth = window.innerWidth;
window.addEventListener("resize", () => {
  // A phone's toolbar coming and going changes only the height: nothing re-wraps.
  if (window.innerWidth === rowsWidth) return;
  rowsWidth = window.innerWidth;
  cancelAnimationFrame(rewrap);
  rewrap = requestAnimationFrame(markShortRows);
});

// The floating video. It plays without sound in the corner. A timestamp chip
// brings it to the middle of the window at that moment, with sound;
// a band along its top then says what that moment is about. "Minimize",
// Escape, or a click on the dimmed page sends it back to the corner, muted
// again. Its small tab puts it away, and the next timestamp
// chip brings it back. The player is YouTube's, in a frame, and takes its
// orders as messages.
const pip = document.querySelector<HTMLElement>(".pip");
const firstFrame = pip?.querySelector<HTMLIFrameElement>(".pip-frame");
const tv = document.querySelector<HTMLElement>(".tv");
if (pip && firstFrame) {
  // The player's frame. It is replaced by a new one to throw a player away.
  let frame: HTMLIFrameElement = firstFrame;
  // The video is not loaded until it is asked for (the television, or a
  // Mention chip). Until then its address waits in data-src. It names this
  // site as the origin, as YouTube's embedding rules ask.
  const address = new URL(frame.dataset.src ?? frame.src);
  address.searchParams.set("origin", location.origin);
  const videoUrl = address.toString();
  const videoId = address.pathname.split("/").pop() ?? "";
  const playerOrigin = address.origin;
  const tell = (func: string, ...args: unknown[]) => frame.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), playerOrigin);

  // Captions go away on the small set and come back in the large view.
  const captions = (on: boolean) => tell(on ? "loadModule" : "unloadModule", "captions");

  // Orders sent before the player has loaded are lost, so hold them until it has.
  let ready = false;
  const waiting: (() => void)[] = [];
  const markReady = () => {
    if (ready) return;
    ready = true;
    waiting.splice(0).forEach((order) => order());
  };
  // Which player is current: a new one each time one is loaded or thrown
  // away, so that a timer or a question left by an earlier one does nothing.
  let generation = 0;
  let asking = 0; // the interval that asks the player to report to this page
  let heard = false;
  const attach = (f: HTMLIFrameElement) =>
    f.addEventListener("load", () => {
      const mine = generation;
      window.setTimeout(() => {
        if (mine === generation) markReady();
      }, 400);
      let tries = 0;
      window.clearInterval(asking);
      asking = window.setInterval(() => {
        if (mine !== generation || heard || ++tries > 12) window.clearInterval(asking);
        else frame.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), playerOrigin);
      }, 500);
    });
  attach(frame);
  // Fetch the player into the frame.
  let loaded = false;
  let bootAt = -1; // the start the player was loaded with, until it is used
  let lastFrom = 0; // where the player was last asked to start
  const boot = (url: string) => {
    loaded = true;
    frame.src = url;
    const mine = ++generation;
    window.setTimeout(() => {
      if (mine === generation) markReady(); // in case the frame never says it has loaded
    }, 4000);
    // No captions on the small set: they are unreadable at that size. The
    // player may switch them on a moment after it starts, so ask twice.
    whenReady(() => {
      captions(false);
      window.setTimeout(() => {
        if (!pip.classList.contains("pip-open")) captions(false);
      }, 2000);
    });
  };
  // Get the player ready ahead of the first press: loaded, out of sight, and
  // not playing. Two reasons. Some browsers let a page start a video with
  // sound only in the very moment of a press, and a player that still has to
  // load misses that moment. And a player that is loading shows nothing but
  // black. The page does this once a section is opened (that is where the
  // Mention chips are) or the television is pointed at.
  const warm = () => {
    // Not after a report from the unseen player: the next one is loaded when asked for.
    if (loaded || unavailable || reports > 0) return;
    pip.classList.add("pip-warm");
    pip.hidden = false;
    boot(videoUrl.replace("autoplay=1", "autoplay=0"));
  };
  // Show the video in the panel, in place of the television, loading it now
  // if it has not been warmed up. `from` is where a player loaded here should
  // start: put in its address, so that it begins there by itself.
  let everPlayed = false;
  // Until the first picture arrives the panel says it is loading.
  let loadingTimer = 0;
  const showLoading = () => {
    pip.classList.add("pip-loading");
    window.clearTimeout(loadingTimer);
    loadingTimer = window.setTimeout(() => pip.classList.remove("pip-loading"), 7000); // never hide the player's own play button for long
  };
  const load = (from = 0) => {
    tv?.classList.add("tv-on");
    // The docked bar on a phone names the video until a row names a moment.
    const named = pip.querySelector<HTMLElement>(".pip-name");
    if (named && !named.textContent) named.textContent = document.querySelector(".analysis-title")?.textContent ?? "";
    pip.classList.remove("pip-warm");
    pip.hidden = false;
    if (!everPlayed) showLoading();
    lastFrom = Math.max(0, Math.floor(from));
    if (loaded) return;
    bootAt = lastFrom;
    boot(bootAt > 0 ? `${videoUrl}&start=${bootAt}` : videoUrl);
  };
  const whenReady = (order: () => void) => {
    if (ready) order();
    else waiting.push(order);
  };

  // Some videos will not play inside another site: their owner does not allow
  // it. The server checks for that before drawing the player, but the player
  // has the final word, and may say so wrongly. Ask it to report to this page
  // (it starts once it hears "listening"). What happens when it reports that
  // it cannot play is below (cannotPlay).
  let unavailable = false;
  // What the player says it is doing: 1 playing, 2 paused, 3 buffering,
  // -1 not started, 5 waiting to be started. Null until it has said.
  let state: number | null = null;
  const setState = (now: number) => {
    state = now;
    if (now === 1) {
      everPlayed = true;
      pip.classList.remove("pip-loading");
    }
  };
  // Where the video is now, as the player reports it (several times a second).
  let onPosition: (seconds: number) => void = () => {};
  let here = 0; // the last position it reported
  window.addEventListener("message", (e) => {
    if (e.origin !== playerOrigin || e.source !== frame.contentWindow || typeof e.data !== "string") return;
    let report: { event?: string; info?: unknown };
    try {
      report = JSON.parse(e.data) as typeof report;
    } catch {
      return;
    }
    heard = true;
    if (report.event === "onReady") markReady();
    if (report.event === "onStateChange" && typeof report.info === "number") setState(report.info);
    if ((report.event === "infoDelivery" || report.event === "initialDelivery") && typeof report.info === "object" && report.info !== null) {
      const info = report.info as { currentTime?: unknown; playerState?: unknown; muted?: unknown };
      if (typeof info.playerState === "number") setState(info.playerState);
      // The sound has come on, by the note below or by the player's own button: the note has nothing left to say.
      if (info.muted === false && quietNote) quietNote.hidden = true;
      if (typeof info.currentTime === "number") {
        here = info.currentTime;
        onPosition(info.currentTime);
      }
    }
    if (report.event === "onError" && CANNOT_PLAY.includes(Number(report.info))) cannotPlay(Number(report.info));
  });

  // One "cannot play" report is not taken as final: YouTube's player sends
  // one in some browsers for a video that plays perfectly well. The first
  // report of a visit (from any player) costs a fresh player. Only a second
  // one gives up for good.
  let reports = 0;
  // Throw the player away and leave an empty frame, nothing loaded.
  const discard = () => {
    generation++;
    window.clearInterval(asking);
    ready = false;
    heard = false;
    state = null;
    loaded = false;
    bootAt = -1;
    waiting.length = 0;
    const next = frame.cloneNode(false) as HTMLIFrameElement;
    next.removeAttribute("src");
    frame.replaceWith(next);
    frame = next;
    attach(frame);
  };
  // Load the player again, at the moment the old one had reached, while the
  // panel stays as it is under the loading cover.
  const reload = () => {
    const from = everPlayed && here > 0 ? Math.floor(here) : lastFrom;
    discard();
    everPlayed = false;
    showLoading();
    bootAt = from;
    boot(from > 0 ? `${videoUrl}&start=${from}` : videoUrl);
    if (pip.classList.contains("pip-open")) {
      // Forward: the sound and the countdown carry on, as after a press.
      landed = false;
      openedAt = performance.now();
      whenReady(() => captions(true));
      playAloud();
    } else if (matchMedia("(max-width: 640px)").matches) {
      whenReady(() => tell("pauseVideo")); // the docked video always waits
    }
  };
  // Say where the report came from, to the server's log.
  const send = (code: number, attempt: "first" | "second") => {
    try {
      void fetch("/player-error", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, video: videoId, attempt }), keepalive: true }).catch(() => {});
    } catch {
      /* the log is not worth a fault */
    }
  };
  // The second report: put the panel and the television away for good,
  // leave the timestamps as plain links to the video, and say so.
  const giveUp = () => {
    unavailable = true;
    const focused = pip.contains(document.activeElement);
    aloudTry++;
    counting = false;
    window.clearInterval(clock);
    window.clearTimeout(loadingTimer);
    if (quietNote) quietNote.hidden = true;
    pip.classList.remove("pip-open", "pip-loading", "pip-warm");
    pip.hidden = true;
    discard();
    if (tv) tv.hidden = true;
    document.querySelectorAll<HTMLElement>('[data-tip="Play this moment"]').forEach((el) => (el.dataset.tip = "Watch this moment"));
    if (focused) opener?.focus({ preventScroll: true });
    opener = null;
    toast("This video can’t be played here. Timestamps open it on YouTube.", { heart: false, wrap: true });
  };
  const cannotPlay = (code: number) => {
    if (unavailable) return;
    reports++;
    send(code, attemptOf(reports));
    const verdict = verdictFor(reports, !pip.classList.contains("pip-warm"));
    if (verdict === "giveUp") giveUp();
    else if (verdict === "reload") reload();
    else {
      // Out of sight: nothing changes that a reader can see. The player is thrown away.
      discard();
      pip.classList.remove("pip-warm");
      pip.hidden = true;
    }
  };

  // Play with sound. Browsers differ on when a page may start sound in a
  // player that is not its own. Some allow it only in the very moment of a
  // press, so with the player already loaded the order goes out at once,
  // inside the press. A player that is still loading cannot take it then: it
  // is left to start silently (always allowed), and the sound is switched on
  // once it is playing. Either way, if a moment later the video is not
  // playing, the browser has refused: carry on without sound and say how to
  // get it.
  const quietNote = pip.querySelector<HTMLElement>(".pip-quiet");
  let aloudTry = 0;
  // The way out when the browser has refused: a press on the note itself,
  // which carries the permission the earlier press had lost.
  quietNote?.addEventListener("click", () => {
    aloudTry++;
    tell("unMute");
    tell("playVideo");
    quietNote.hidden = true;
  });
  const playAloud = () => {
    const mine = ++aloudTry;
    if (quietNote) quietNote.hidden = true;
    let soundAt = 0; // when the sound was asked for
    if (ready) {
      tell("unMute");
      tell("playVideo");
      soundAt = performance.now();
    }
    whenReady(() => {
      tell("addEventListener", "onStateChange");
      if (!soundAt) tell("playVideo");
      const began = performance.now();
      let nudged = false;
      const watch = window.setInterval(() => {
        if (mine !== aloudTry) return window.clearInterval(watch);
        const now = performance.now();
        if (!soundAt) {
          // Not playing yet. Once it is, switch the sound on.
          if (state === 1 || (state === null && now - began > 2000)) {
            tell("unMute");
            if (state === null) tell("playVideo"); // the player is not reporting: just ask
            soundAt = now;
          } else if (!nudged && now - began > 1500) {
            nudged = true; // it has not started by itself: start it silently
            tell("mute");
            tell("playVideo");
          } else if (now - began > 8000) window.clearInterval(watch);
          return;
        }
        const since = now - soundAt;
        if (state === null) {
          if (since > 1500) window.clearInterval(watch); // no reports to go by
        } else if (state === 1 && since > 600) {
          window.clearInterval(watch); // playing, with sound
        } else if (state !== 1 && state !== 3 && since > 1200) {
          tell("mute");
          tell("playVideo");
          if (quietNote) quietNote.hidden = false;
          window.clearInterval(watch);
        } else if (since > 6000) window.clearInterval(watch);
      }, 100);
    });
  };

  const minButton = pip.querySelector<HTMLElement>(".pip-min");
  let opener: HTMLElement | null = null;
  let counting = false; // from bringing the video forward until it reaches the mention
  let clock = 0; // the stand-in countdown timer, if one is running

  const minimize = () => {
    if (!pip.classList.contains("pip-open")) return;
    pip.classList.remove("pip-open");
    counting = false;
    window.clearInterval(clock);
    aloudTry++; // an unfinished start with sound is called off
    if (quietNote) quietNote.hidden = true;
    // On a phone the docked bar is too small to watch: the video pauses there, and Enlarge plays it again.
    const phone = matchMedia("(max-width: 640px)").matches;
    whenReady(() => {
      tell("mute");
      if (phone) tell("pauseVideo");
      captions(false);
    });
    opener?.focus();
    opener = null;
  };
  // The band over the forward video: which entry this is, where it is
  // mentioned, and its description, all read from the row that was pressed.
  const barName = pip.querySelector<HTMLElement>(".pip-name");
  const barText = pip.querySelector<HTMLElement>(".pip-text");
  const barAt = pip.querySelector<HTMLElement>(".pip-at");
  const barSite = pip.querySelector<HTMLAnchorElement>(".pip-site");

  // The video starts a little before the mention, so the lead-in is heard,
  // and the pink chip counts down to it: "Mentioned in 5", "in 4", ... and
  // then "Mentioned at 2:17" once the video gets there.
  const LEAD_IN = 5;
  // A chapter plays from its very start, and its chip says so: no lead-in, no countdown.
  let lead = LEAD_IN;
  let atWord = "Mentioned at";
  let startAt = 0; // the moment the entry is mentioned
  let target = 0; // where the video is sent: LEAD_IN seconds earlier
  let landed = false; // the player has reported a position at the target
  let openedAt = 0;
  const showMention = () => {
    counting = false;
    window.clearInterval(clock);
    if (barAt) barAt.textContent = `${atWord} ${formatTime(startAt)}`;
  };
  const showCountdown = (remaining: number) => {
    if (barAt) barAt.textContent = `Mentioned in ${Math.max(1, Math.ceil(remaining))}`;
  };
  // The countdown follows the player's own reports of where it is, so it
  // waits while the video buffers or is paused. Reports from before the jump
  // has landed are ignored.
  onPosition = (seconds) => {
    if (!counting) return;
    if (!landed) {
      if (seconds < target - 3 || seconds > startAt + 1) return;
      landed = true;
    }
    if (seconds >= startAt) showMention();
    else showCountdown(startAt - seconds);
  };
  // Send the video to just before the mention and start counting.
  const cue = () => {
    target = Math.max(0, startAt - lead);
    landed = false;
    counting = startAt > target;
    openedAt = performance.now();
    window.clearInterval(clock);
    if (!counting) showMention();
    else {
      showCountdown(startAt - target);
      // The player should report its position. If it never does, count by the clock.
      clock = window.setInterval(() => {
        if (!counting || landed) return;
        const waited = (performance.now() - openedAt) / 1000;
        if (waited < 2.5) return;
        const remaining = startAt - target - (waited - 1.5);
        if (remaining <= 0) showMention();
        else showCountdown(remaining);
      }, 250);
    }
    // A player loaded for this very moment is already on its way there.
    const there = bootAt === target;
    bootAt = -1;
    whenReady(() => {
      if (!there) tell("seekTo", target, true);
      captions(true);
    });
    playAloud();
  };
  const playFrom = (seconds: number, from: HTMLElement, byKeyboard: boolean) => {
    opener = from;
    startAt = seconds;
    lead = LEAD_IN;
    atWord = "Mentioned at";
    if (barAt) barAt.hidden = false;
    const row = from.closest(".item");
    // The name alone: the row's heading may also hold its "Sponsor" flag.
    if (barName) barName.textContent = row?.querySelector(".item-title, .models-name")?.textContent ?? "";
    if (barText) barText.textContent = row?.querySelector(".item-novice")?.textContent ?? "";
    // The link out to the entry's site is the row's own, when the row has one.
    const site = row?.querySelector<HTMLAnchorElement>(".chip-site");
    if (barSite) {
      barSite.hidden = !site;
      if (site) {
        const host = site.textContent?.trim() ?? "";
        barSite.href = site.href;
        barSite.title = `Open ${host}`;
        barSite.setAttribute("aria-label", `Open ${host} in a new tab`);
      }
    }
    load(Math.max(0, seconds - LEAD_IN));
    pip.classList.add("pip-open");
    cue();
    // Someone using the keyboard is taken to the X; a pointer is left alone.
    if (byKeyboard) minButton?.focus();
  };
  // A chapter on the timeline plays from its start, the band naming the chapter.
  const playChapter = (seconds: number, title: string, from: HTMLElement, byKeyboard: boolean) => {
    opener = from;
    startAt = seconds;
    lead = 0;
    atWord = "Chapter starts at";
    if (barAt) barAt.hidden = false;
    if (barName) barName.textContent = title;
    if (barText) barText.textContent = "";
    if (barSite) barSite.hidden = true;
    load(seconds);
    pip.classList.add("pip-open");
    cue();
    if (byKeyboard) minButton?.focus();
  };
  // The upper knob brings the video forward as it is, where it is, with
  // sound. No entry was pressed, so the band just names the video.
  pip.querySelector<HTMLElement>(".pip-full")?.addEventListener("click", (e) => {
    const knob = e.currentTarget as HTMLElement;
    const byKeyboard = (e as MouseEvent).detail === 0;
    opener = byKeyboard ? knob : null;
    counting = false;
    window.clearInterval(clock);
    if (barName) barName.textContent = document.querySelector(".analysis-title")?.textContent ?? "";
    if (barText) barText.textContent = "";
    if (barAt) barAt.hidden = true;
    if (barSite) barSite.hidden = true;
    pip.classList.add("pip-open");
    whenReady(() => captions(true));
    playAloud();
    if (byKeyboard) minButton?.focus();
  });
  // Pressing the pink chip plays the lead-in and the mention again.
  barAt?.addEventListener("click", cue);

  pip.querySelector(".pip-close")?.addEventListener("click", (e) => {
    aloudTry++;
    whenReady(() => tell("pauseVideo"));
    pip.hidden = true;
    // The television comes back, and brings the video back when pressed.
    if (tv) {
      tv.classList.remove("tv-on");
      // Someone using the keyboard keeps their place, on the television. A
      // pointer is left alone, so no focus outline appears around the set.
      if ((e as MouseEvent).detail === 0) tv.focus({ preventScroll: true });
    }
  });
  tv?.addEventListener("click", () => {
    const again = loaded;
    load();
    bootAt = -1;
    if (again) whenReady(() => tell("playVideo"));
  });
  minButton?.addEventListener("click", minimize);
  // The dimmed page around the player belongs to the panel itself.
  pip.addEventListener("click", (e) => {
    if (e.target === pip) minimize();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") minimize();
  });

  // Warm the player up (see warm) when a section opens or the television is pointed at.
  document.addEventListener(
    "toggle",
    (e) => {
      if (e.target instanceof HTMLDetailsElement && e.target.matches(".block-fold") && e.target.open) warm();
    },
    true,
  );
  tv?.addEventListener("pointerenter", warm);
  tv?.addEventListener("focus", warm);

  document.addEventListener("click", (e) => {
    const chip = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>(".chip-time[data-t]") : null;
    if (!chip) return;
    // A modified click keeps its usual meaning: open the video in a new tab.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (unavailable) return; // the player cannot play this one: follow the link
    e.preventDefault();
    playFrom(Number(chip.dataset.t), chip, e.detail === 0);
  });

  // A chapter on the timeline (Timeline.tsx). The timeline's own script has
  // already cancelled a touch's first tap, which only lights the chapter.
  document.addEventListener("click", (e) => {
    const ch = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>(".rp-ch[data-t]") : null;
    if (!ch || e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (unavailable) return; // the player cannot play this one: follow the link
    e.preventDefault();
    playChapter(Number(ch.dataset.t), ch.dataset.title ?? "", ch, e.detail === 0);
  });

  // A link from elsewhere on the site can name a moment of this video: /a/<id>#t=71 (the
  // report's timestamps do). The player comes forward there as if its chip had been pressed,
  // the band naming the video. There was no press here, so the browser may refuse sound: the
  // player then starts silently and says how to get it (playAloud).
  const linked = /^#t=(\d+)$/.exec(location.hash);
  if (linked) {
    opener = null;
    startAt = Number(linked[1]);
    if (barName) barName.textContent = document.querySelector(".analysis-title")?.textContent ?? "";
    if (barText) barText.textContent = "";
    if (barAt) barAt.hidden = false;
    if (barSite) barSite.hidden = true;
    load(Math.max(0, startAt - LEAD_IN));
    pip.classList.add("pip-open");
    cue();
  }
}

// The AI prompt: its chip opens a panel in the middle of the window with a
// prompt for talking the video over with an AI assistant. The text carries
// the whole transcript, so it is fetched the first time the panel opens. It
// can be edited there, and one button copies it.
const promptBox = document.querySelector<HTMLDialogElement>(".prompt[data-src]");
const promptText = promptBox?.querySelector<HTMLTextAreaElement>(".prompt-text");
const promptCopy = promptBox?.querySelector<HTMLButtonElement>(".prompt-copy:not(.prompt-claude)");
if (promptBox && promptText && promptCopy) {
  const size = promptBox.querySelector<HTMLElement>(".prompt-size");
  const label = promptCopy.querySelector<HTMLElement>(".prompt-copy-label");
  const measure = () => {
    const words = promptText.value.trim().split(/\s+/).filter(Boolean).length;
    if (size) size.textContent = words ? `${words.toLocaleString("en")} words` : "";
    promptCopy.disabled = words === 0;
  };
  // One panel serves the whole video's prompt (the AI prompt chip) and the
  // prompt about a single insight (Ask My AI on its row). Each is fetched
  // the first time it is asked for and kept, with any edits made to it.
  const title = promptBox.querySelector<HTMLElement>(".prompt-title");
  const wholeTitle = title?.textContent ?? "";
  const kept = new Map<string, string>();
  const shorts = new Map<string, string>(); // each prompt's link-sized form
  let showing = "";
  const show = async (src: string, heading: string) => {
    if (showing) kept.set(showing, promptText.value);
    showing = src;
    if (title) title.textContent = heading;
    promptBox.showModal();
    const have = kept.get(src);
    if (have !== undefined) {
      promptText.value = have;
      promptText.scrollTop = 0;
      measure();
      return;
    }
    promptText.value = "";
    promptText.placeholder = "Putting the prompt together...";
    measure();
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text();
      kept.set(src, text);
      // Too long for a link: the short form is fetched now, so that "Open in
      // Claude" has it the moment it is pressed.
      if (encodeURIComponent(text).length > CLAUDE_FILLS) {
        void fetch(`${src}${src.includes("?") ? "&" : "?"}fit=link`)
          .then((r) => (r.ok ? r.text() : ""))
          .then((short) => short && shorts.set(src, short))
          .catch(() => {});
      }
      if (showing !== src) return; // another prompt was opened meanwhile
      promptText.value = text;
      promptText.scrollTop = 0;
    } catch {
      if (showing === src) promptText.placeholder = "The prompt could not be loaded. Close this and try again.";
    }
    measure();
  };
  // The chip is part of the chips row, and the rows are redrawn while an
  // analysis is still being made, so presses are caught on the page.
  document.addEventListener("click", (e) => {
    if (!(e.target instanceof Element)) return;
    const src = promptBox.dataset.src ?? "";
    const ask = e.target.closest<HTMLElement>(".chip-ask[data-ask]");
    if (ask) void show(`${src}?item=${encodeURIComponent(ask.dataset.ask!)}`, `Discuss This ${titleCase(ask.dataset.kind ?? "insight")} with AI`);
    else if (e.target.closest(".chip-prompt")) void show(src, wholeTitle);
  });
  promptBox.querySelector(".prompt-close")?.addEventListener("click", () => promptBox.close());
  // A press on the dimmed page around the panel lands on the dialog itself.
  promptBox.addEventListener("click", (e) => {
    if (e.target === promptBox) promptBox.close();
  });
  promptText.addEventListener("input", measure);
  let doneTimer = 0;
  promptCopy.addEventListener("click", async () => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(promptText.value);
      copied = true;
    } catch {
      // No clipboard access (a page not served over https has none): select
      // the text and copy it the old way.
      promptText.select();
      copied = document.execCommand("copy");
    }
    promptCopy.classList.toggle("is-done", copied);
    if (label) label.textContent = copied ? "Copied" : "Press Ctrl or Cmd + C";
    window.clearTimeout(doneTimer);
    doneTimer = window.setTimeout(() => {
      promptCopy.classList.remove("is-done");
      if (label) label.textContent = "Copy prompt";
    }, 2200);
  });

  // Open in Claude. The prompt is always put on the clipboard; Claude's
  // links also take a prompt to fill in, but only up to a length (its
  // desktop app cuts at about 14,000 characters), and a prompt with a whole
  // transcript is usually longer. So a short prompt arrives filled in, and a
  // long one is pasted by the reader.
  const claude = promptBox.querySelector<HTMLButtonElement>(".prompt-claude");
  const claudeLabel = claude?.querySelector<HTMLElement>(".prompt-claude-label");
  if (claude && claudeLabel) {
    promptText.addEventListener("input", () => (claude.disabled = promptCopy.disabled));
    new MutationObserver(() => (claude.disabled = promptCopy.disabled)).observe(promptCopy, { attributes: true, attributeFilter: ["disabled"] });
    let claudeTimer = 0;
    const open = async (where: ClaudeWhere) => {
      const text = promptText.value;
      let copied = false;
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        promptText.select();
        copied = document.execCommand("copy");
      }
      // The link carries the prompt whole if it fits, and its short form if
      // not; the whole prompt is on the clipboard either way.
      const whole = encodeURIComponent(text);
      const short = encodeURIComponent(shorts.get(showing) ?? "");
      const q = whole.length <= CLAUDE_FILLS ? whole : short.length <= CLAUDE_FILLS ? short : "";
      const fits = q !== "";
      const base = where === "app" ? "claude://claude.ai/new" : "https://claude.ai/new";
      const url = fits ? `${base}?q=${q}` : base;
      if (where === "app") location.href = url;
      else window.open(url, "_blank", "noopener");
      claude.classList.add("is-done");
      claudeLabel.textContent = fits ? "Opened" : copied ? "Copied. Paste it in Claude" : "Opened. Copy the prompt";
      window.clearTimeout(claudeTimer);
      claudeTimer = window.setTimeout(() => {
        claude.classList.remove("is-done");
        claudeLabel.textContent = "Open in Claude";
      }, 4000);
    };
    claude.addEventListener("click", () => {
      const saved = claudeWhere();
      if (saved) return void open(saved);
      popMenu<ClaudeWhere>(
        claude,
        [
          ["app", onPhone ? "Mobile app" : "Desktop app"],
          ["browser", "Browser"],
        ],
        (where) => {
          // Remembered for someone signed in, who can change it in Settings.
          if (signedIn) saveSetting("claude-open", where);
          void open(where);
        },
        promptBox,
      );
    });
  }
}

// The navbar's two menus (the site's pages on the left, the account on the
// right) open and close by themselves: each is a <details>. Here: a press
// anywhere else, or Escape, puts an open one away, so only one is ever open.
const navMenus = Array.from(document.querySelectorAll<HTMLDetailsElement>(".nav-menu"));
if (navMenus.length) {
  // pointerdown as well as click: iOS sends no click for a tap on plain page.
  const shutOthers = (e: Event) => {
    for (const menu of navMenus) if (menu.open && e.target instanceof Node && !menu.contains(e.target)) menu.open = false;
  };
  document.addEventListener("click", shutOthers);
  document.addEventListener("pointerdown", shutOthers);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    for (const menu of navMenus) {
      if (!menu.open) continue;
      menu.open = false;
      menu.querySelector<HTMLElement>("summary")?.focus();
    }
  });
}

// Field Notes on a phone: a moment opens in this tab (new tabs pile up on a
// phone), the Editor's Review comes before the long list of sources, and the
// sources start folded.
{
  const report = document.querySelector<HTMLElement>("article.report");
  if (report && window.matchMedia("(max-width: 760px)").matches) {
    report.querySelectorAll<HTMLAnchorElement>("a.rp-moment[target]").forEach((a) => a.removeAttribute("target"));
    const sources = report.querySelector<HTMLElement>(".rp-sources");
    const review = report.querySelector<HTMLElement>(".rp-review");
    if (sources && review) sources.before(review);
    const cols = sources?.querySelector<HTMLElement>(".rp-source-cols");
    if (sources && cols) {
      cols.hidden = true;
      const n = cols.querySelectorAll(".rp-source").length;
      const open = document.createElement("button");
      open.type = "button";
      open.className = "rp-sources-open";
      open.textContent = `Show all ${n} channels`;
      open.setAttribute("aria-expanded", "false");
      open.addEventListener("click", () => {
        cols.hidden = !cols.hidden;
        open.textContent = cols.hidden ? `Show all ${n} channels` : "Hide the channels";
        open.setAttribute("aria-expanded", String(!cols.hidden));
      });
      cols.before(open);
    }
  }
}

// The Library: the videos 60 at a time, with Show More.
{
  const cards = Array.from(document.querySelectorAll<HTMLElement>(".lib-card"));
  const more = document.querySelector<HTMLButtonElement>(".lib-more");
  if (more && cards.length) {
    const PAGE = 60;
    let shown = PAGE;
    const draw = () => {
      cards.forEach((card, i) => (card.hidden = i >= shown));
      document.querySelectorAll<HTMLElement>(".lib-day").forEach((day) => (day.hidden = !day.querySelector(".lib-card:not([hidden])")));
      more.hidden = shown >= cards.length;
    };
    more.addEventListener("click", () => {
      shown += PAGE;
      draw();
    });
    draw();
  }
}

// When the screen changes size (a phone turned, the Duo opened or closed),
// small menus placed beside a press would be left floating in the wrong
// place: they close.
{
  let w = window.innerWidth;
  let h = window.innerHeight;
  window.addEventListener("resize", () => {
    const turned = window.innerWidth !== w || Math.abs(window.innerHeight - h) > 160;
    w = window.innerWidth;
    h = window.innerHeight;
    if (!turned) return;
    document.querySelectorAll(".sf-menu, .rp-menu, .hide-menu").forEach((m) => m.remove());
    document.querySelectorAll<HTMLDetailsElement>(".nav-menu[open]").forEach((m) => (m.open = false));
  });
}

// On a phone the navbar is sticky: it slides away while the page scrolls
// down and comes back on the way up (or with a menu open, or near the top).
{
  const phoneNav = window.matchMedia("(max-width: 760px)");
  const html = document.documentElement;
  let lastY = window.scrollY;
  window.addEventListener(
    "scroll",
    () => {
      const y = window.scrollY;
      const dy = y - lastY;
      lastY = y;
      const navH = document.querySelector<HTMLElement>(".nav")?.offsetHeight ?? 68;
      let away = html.classList.contains("nav-away");
      if (!phoneNav.matches || y < navH || document.querySelector(".nav-menu[open]")) away = false;
      else if (dy > 6) away = true;
      else if (dy < -6) away = false;
      html.classList.toggle("nav-away", away);
      html.classList.toggle("nav-up", !away && y > navH);
    },
    { passive: true },
  );
}

// Leaving a page, and coming Back to it. The browser animates from one page to the next (the
// goose glides: @view-transition in home.css), and while that runs, the page on screen is only a
// picture of the old one: presses on it do nothing. That picture showed the menu still open, and if
// the next page was slow to be ready it stayed up for seconds, looking like a menu that had stopped
// working. So the glide is kept for the one change it was made for, the homepage handing over to a
// video's analysis, and skipped everywhere else, Back and Forward included. A menu is shut as the
// page is left, and again if the browser brings the page back from its memory as it was.
type Skippable = { skipTransition(): void; ready?: Promise<unknown>; finished?: Promise<unknown>; updateCallbackDone?: Promise<unknown> };
type PageSwap = Event & { viewTransition?: Skippable | null; activation?: { navigationType?: string; entry?: { url?: string } } | null };
window.addEventListener("pageswap", (event) => {
  const e = event as PageSwap;
  document.querySelectorAll<HTMLDetailsElement>(".nav-menu[open]").forEach((menu) => (menu.open = false));
  if (!e.viewTransition) return;
  const to = e.activation?.entry?.url ? new URL(e.activation.entry.url, location.href) : null;
  const handOver = location.pathname === "/" && !!to && to.pathname.startsWith("/a/") && e.activation?.navigationType !== "traverse";
  if (handOver) return;
  // A skipped transition says so by rejecting its promises; that is not an error here.
  for (const p of [e.viewTransition.ready, e.viewTransition.finished, e.viewTransition.updateCallbackDone]) p?.catch(() => {});
  e.viewTransition.skipTransition();
});
// The page arrived at gets the same choice: only a handover from the homepage glides.
window.addEventListener("pagereveal", (event) => {
  const e = event as Event & { viewTransition?: Skippable | null };
  if (!e.viewTransition) return;
  for (const p of [e.viewTransition.ready, e.viewTransition.finished, e.viewTransition.updateCallbackDone]) p?.catch(() => {});
  const from = document.referrer ? new URL(document.referrer) : null;
  const traverse = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "back_forward";
  if (traverse || !(from?.origin === location.origin && from.pathname === "/" && location.pathname.startsWith("/a/"))) e.viewTransition.skipTransition();
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) document.querySelectorAll<HTMLDetailsElement>(".nav-menu[open]").forEach((menu) => (menu.open = false));
});

// Signing in by email. "Continue with email" swaps itself for the form; the
// form is sent from here (the server answers nothing else), and the answer,
// "check your inbox" or what went wrong, is shown in its place.
const emailOpen = document.querySelector<HTMLButtonElement>(".acct-email-open");
const emailForm = document.querySelector<HTMLFormElement>(".acct-email");
if (emailOpen && emailForm) {
  const input = emailForm.querySelector<HTMLInputElement>(".acct-input")!;
  const trap = emailForm.querySelector<HTMLInputElement>(".acct-hp")!;
  const send = emailForm.querySelector<HTMLButtonElement>(".acct-send")!;
  const msg = emailForm.querySelector<HTMLElement>(".acct-msg")!;
  const say = (text: string, kind: "ok" | "error") => {
    msg.textContent = text;
    msg.dataset.kind = kind;
    msg.hidden = false;
  };
  emailOpen.addEventListener("click", () => {
    emailOpen.hidden = true;
    emailForm.hidden = false;
    input.focus();
  });
  emailForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (send.disabled) return;
    send.disabled = true;
    msg.hidden = true;
    try {
      const res = await fetch(emailForm.action, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ email: input.value.trim(), comment: trap.value }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Something went wrong. Try again in a moment.");
      // Sent: the form has done its work.
      input.hidden = true;
      send.hidden = true;
      // In the sign-up box, the person can be told it has done its work.
      const done = emailForm.closest("dialog.join") ? " You can close this box now." : "";
      say((data.message ?? "Check your inbox.") + done, "ok");
    } catch (err) {
      send.disabled = false;
      say(err instanceof TypeError ? "Could not reach Silly Goose. Check your connection and try again." : (err as Error).message, "error");
    }
  });
}

// About the site: the navbar's question mark opens a small panel. Its X, a
// press on the dimmed page around it, or Escape puts it away.
const settingsBox = document.querySelector<HTMLDialogElement>(".settings");
if (settingsBox) {
  const word = settingsBox.querySelector(".set-app-word");
  if (word) word.textContent = onPhone ? "Mobile app" : "Desktop app";
  document.querySelector(".acct-settings")?.addEventListener("click", () => {
    // Each setting shows what is kept now.
    settingsBox.querySelectorAll<HTMLElement>("[data-setting]").forEach((set) => {
      const now = readSetting(set.dataset.setting!);
      set.querySelectorAll<HTMLInputElement>("input[type=radio]").forEach((input) => (input.checked = input.value === now));
    });
    document.querySelectorAll<HTMLDetailsElement>(".nav-menu[open]").forEach((menu) => (menu.open = false));
    settingsBox.showModal();
  });
  settingsBox.addEventListener("change", (e) => {
    const input = e.target instanceof HTMLInputElement ? e.target : null;
    const set = input?.closest<HTMLElement>("[data-setting]");
    if (input && set) saveSetting(set.dataset.setting!, input.value);
  });
  settingsBox.querySelector(".prompt-close")?.addEventListener("click", () => settingsBox.close());
  settingsBox.addEventListener("click", (e) => {
    if (e.target === settingsBox) settingsBox.close();
  });
}

// The library (LibraryPage.tsx): its cards grouped again by the reader's own day, the server
// having grouped them by the day in UTC, with the first two days called Analyzed Today and Analyzed Yesterday, and the rest Analyzed and the date.
const libDays = document.querySelector<HTMLElement>(".lib-days");
if (libDays) {
  const cards = Array.from(libDays.querySelectorAll<HTMLElement>(".lib-card"));
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const name = (d: Date) =>
    `Analyzed ${key(d) === key(today) ? "Today" : key(d) === key(yesterday) ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) })}`;
  const groups: { at: Date; cards: HTMLElement[] }[] = [];
  for (const card of cards) {
    const at = new Date(card.dataset.at ?? "");
    if (Number.isNaN(at.getTime())) continue;
    const last = groups.at(-1);
    if (last && key(last.at) === key(at)) last.cards.push(card);
    else groups.push({ at, cards: [card] });
  }
  if (groups.length) {
    libDays.replaceChildren(
      ...groups.map((g) => {
        const section = document.createElement("section");
        section.className = "lib-day";
        const head = document.createElement("h2");
        head.className = "lib-day-head";
        const dayName = document.createElement("span");
        dayName.className = "lib-day-name";
        dayName.textContent = name(g.at);
        const n = document.createElement("span");
        n.className = "lib-day-n";
        n.textContent = g.cards.length === 1 ? "1 video" : `${g.cards.length} videos`;
        head.append(dayName, n);
        const grid = document.createElement("ol");
        grid.className = "lib-grid";
        grid.append(...g.cards);
        section.append(head, grid);
        return section;
      }),
    );
  }
}

// The Trends board's tabs: one kind on show at a time (the CSS shows the table of the kind named).
document.addEventListener("click", (e) => {
  const tab = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".tr-tab") : null;
  const board = tab?.closest<HTMLElement>(".tr-board");
  if (!tab || !board || !tab.dataset.kind) return;
  board.dataset.kind = tab.dataset.kind;
  board.querySelectorAll<HTMLButtonElement>(".tr-tab").forEach((t) => t.setAttribute("aria-pressed", String(t === tab)));
});

// A time the server wrote in UTC (time[data-local]): said again in the reader's own time.
document.querySelectorAll<HTMLTimeElement>("time[data-local]").forEach((t) => {
  const at = new Date(t.dateTime);
  if (!Number.isNaN(at.getTime())) t.textContent = at.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
});

// The report's "Huh?" (in the line above the headline) opens a panel on what the page is.
const huhBox = document.querySelector<HTMLDialogElement>(".rp-huh-box");
if (huhBox) {
  document.querySelector(".rp-huh")?.addEventListener("click", () => huhBox.showModal());
  huhBox.querySelector(".prompt-close")?.addEventListener("click", () => huhBox.close());
  huhBox.addEventListener("click", (e) => {
    if (e.target === huhBox) huhBox.close();
    // A link to a part of this page (the sources): the panel steps aside so the page can be seen going there.
    else if (e.target instanceof Element && e.target.closest('a[href^="#"]')) huhBox.close();
  });
}

// "Last video analyzed 12 mins ago" under the homepage's headline, kept current while the page is open.
const lastAnalyzed = document.querySelector<HTMLTimeElement>("time.hero-ago");
if (lastAnalyzed) {
  const at = Date.parse(lastAnalyzed.dateTime);
  if (!Number.isNaN(at)) {
    const tick = () => (lastAnalyzed.textContent = ago(at));
    tick();
    window.setInterval(tick, 30_000);
  }
}

// Trends: what's hidden from the board, read-only.
const hiddenBox = document.querySelector<HTMLDialogElement>("dialog.tr-hidden-box");
if (hiddenBox) {
  document.querySelector(".tr-hidden-open")?.addEventListener("click", (e) => {
    e.preventDefault();
    hiddenBox.showModal();
  });
  hiddenBox.querySelector(".prompt-close")?.addEventListener("click", () => hiddenBox.close());
  hiddenBox.addEventListener("click", (e) => {
    if (e.target === hiddenBox) hiddenBox.close();
  });
}

// The channels we follow, from "26 AI channels" under the homepage's headline.
const channelsBox = document.querySelector<HTMLDialogElement>("dialog.channels-box");
if (channelsBox) {
  document.querySelector(".hero-channels")?.addEventListener("click", () => channelsBox.showModal());
  channelsBox.querySelector(".prompt-close")?.addEventListener("click", () => channelsBox.close());
  channelsBox.addEventListener("click", (e) => {
    if (e.target === channelsBox) channelsBox.close();
  });
}

const aboutBox = document.querySelector<HTMLDialogElement>(".about:not(.settings):not(.channels-box):not(.join):not(.name-box):not(.tr-hidden-box)");
if (aboutBox) {
  document.querySelector(".nav-help")?.addEventListener("click", () => aboutBox.showModal());
  aboutBox.querySelector(".prompt-close")?.addEventListener("click", () => aboutBox.close());
  aboutBox.addEventListener("click", (e) => {
    if (e.target === aboutBox) aboutBox.close();
  });
}

// The homepage: sending a link, following the work, and the way into the page.
const home = document.querySelector<HTMLElement>(".home");
if (home) startHome(home);

// The timeline is drawn by the server; this adds pointing, touch, keyboard
// stepping and the link to the count chips above it.
document.querySelectorAll<HTMLElement>(".rp").forEach((root) => {
  // The count chips in the same article are this timeline's legend.
  enhanceTimeline(root, root.closest("article")?.querySelector<HTMLElement>(".chips") ?? null);
});

// An analysis that is still being made fills the page in as it goes.
const analysisPage = document.querySelector<HTMLElement>(".analysis");
const live = analysisPage ? startLive(analysisPage, { rowsChanged: markShortRows }) : null;

// The Notebook (signed in only). The pin on an insight is a
// switch: a press flips the button at once and tells the server, and is
// taken back if the server says no. The same insight can be on the page more
// than once (a Notebook lists it under each thing done with it), so every
// copy of the button is kept in step. Playing an insight's moment in the
// video is noted too, for the Notebook's "Played" list.
const signedIn = !!document.querySelector(".nav-initial");
startShuffle(signedIn);
startHearts(signedIn);
startProfile();
startBestViewer();
type HideScope = "me" | "all";
const tellNotebook = (item: string, kind: "pin" | "played" | "hide", on: boolean, scope?: HideScope): Promise<boolean> =>
  fetch(`/me/items/${encodeURIComponent(item)}/${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(scope ? { on, scope } : { on }),
    keepalive: true,
  }).then(
    (res) => res.ok,
    () => false,
  );
// Administrators (the ones whose menu has the Admin link) choose who a hide
// is for, from a small menu that opens by the eye. The server checks again.
const isAdmin = !!document.querySelector('.nav-drop a[href="/admin"]');
// For an administrator, a right-click on a tool, a term or a frontier model
// opens its row in the admin page's Names list, in a new tab. A right-click
// on a link inside the row keeps the browser's own menu.
if (isAdmin) {
  document.addEventListener("contextmenu", (e) => {
    if (!(e.target instanceof Element) || e.target.closest("a, input, textarea")) return;
    const row = e.target.closest<HTMLElement>("#tools .item, #terms .item, .models-row");
    const name = row?.querySelector(".item-title, .models-name")?.textContent?.trim();
    if (!name) return;
    e.preventDefault();
    window.open(`/admin/names?q=${encodeURIComponent(name)}`, "_blank", "noopener");
  });
}
const HIDE_SCOPES: [HideScope, string][] = [
  ["me", "Hide just for me"],
  ["all", "Hide for everyone"],
];
// A small menu of choices by a button. `host`: where it is put (a menu
// opened from inside a dialog must sit inside that dialog to show above it).
function popMenu<T extends string>(button: HTMLElement, choices: [T, string][], choose: (choice: T) => void, host: HTMLElement = document.body): void {
  document.querySelector(".hide-menu")?.remove();
  const menu = document.createElement("div");
  menu.className = "hide-menu";
  menu.setAttribute("role", "menu");
  const close = () => {
    menu.remove();
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", onKey, true);
    window.removeEventListener("scroll", close, true);
  };
  const outside = (e: Event) => {
    if (!menu.contains(e.target as Node)) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault(); // inside a dialog, Escape puts away the menu, not the dialog
    close();
    button.focus();
  };
  for (const [choice, label] of choices) {
    const option = document.createElement("button");
    option.type = "button";
    option.setAttribute("role", "menuitem");
    option.textContent = label;
    option.addEventListener("click", () => {
      close();
      choose(choice);
    });
    menu.append(option);
  }
  host.append(menu);
  // By the button, its right edge on the button's, kept on the screen:
  // under it if there is room, else over it.
  const at = button.getBoundingClientRect();
  const left = Math.max(8, Math.min(at.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 8));
  const below = at.bottom + 6 + menu.offsetHeight <= window.innerHeight;
  menu.style.left = `${left}px`;
  menu.style.top = `${below ? at.bottom + 6 : at.top - 6 - menu.offsetHeight}px`;
  menu.querySelector("button")?.focus();
  document.addEventListener("pointerdown", outside, true);
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("scroll", close, true);
}
const askHideScope = (button: HTMLElement, choose: (scope: HideScope) => void): void => popMenu(button, HIDE_SCOPES, choose);

// Not signed in: Pin and Hide are there all the same, and a press offers an
// account instead. "Continue with email" goes to the account menu's own form.
const joinBox = document.querySelector<HTMLDialogElement>("dialog.join");
if (!signedIn && joinBox) {
  document.addEventListener("click", (e) => {
    const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".mark[data-mark]") : null;
    if (!button) return;
    e.preventDefault();
    joinBox.showModal();
  });
  joinBox.querySelector(".prompt-close")?.addEventListener("click", () => joinBox.close());
  joinBox.addEventListener("click", (e) => {
    if (e.target === joinBox) joinBox.close();
  });
  // The account menu's email form moves into the box (it keeps its own
  // sending, in site.ts), so the page stays where it is.
  // When the box shuts, the form goes back to the menu and the button returns.
  const joinEmail = joinBox.querySelector<HTMLButtonElement>(".join-email");
  const acctForm = document.querySelector<HTMLFormElement>(".acct-email");
  const acctOpen = document.querySelector<HTMLButtonElement>(".acct-email-open");
  if (joinEmail && acctForm && acctOpen) {
    joinEmail.addEventListener("click", () => {
      joinEmail.replaceWith(acctForm);
      acctForm.hidden = false;
      acctOpen.hidden = true;
      acctForm.querySelector<HTMLInputElement>(".acct-input")?.focus();
    });
    joinBox.addEventListener("close", () => {
      if (!joinBox.contains(acctForm)) return;
      acctForm.replaceWith(joinEmail);
      acctOpen.after(acctForm);
    });
  }
}

if (signedIn) {
  document.addEventListener("click", (e) => {
    const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".mark[data-mark][data-item]") : null;
    if (!button) return;
    const item = button.dataset.item!;
    // On the Trends page the switch sits in a row's heading, which a press would otherwise open.
    if (button.closest("summary")) e.preventDefault();
    if (button.dataset.mark === "share") {
      // From Shuffle, the share page opens in a new tab; on a phone, the
      // phone's own share sheet opens with its link instead.
      const shuffle = button.closest<HTMLElement>(".sf");
      const phone = matchMedia("(pointer: coarse)").matches && typeof navigator.share === "function";
      void shareInsight(item, button, shuffle ? (phone ? { native: true } : { newTab: true, named: shuffle.dataset.named === "1" }) : {});
      return;
    }
    if (button.dataset.mark === "hide") {
      // Hide (or show again): the server says which rows that takes off this
      // page, since the same thing may be here under more than one name.
      const hide = button.getAttribute("aria-pressed") !== "true";
      const send = (scope?: HideScope) => {
        button.disabled = true;
        void tellNotebook(item, "hide", hide, scope).then((ok) => {
          button.disabled = false;
          if (!ok) return;
          button.setAttribute("aria-pressed", String(hide));
          button.blur();
          // A Trends row is the thing itself: hidden, it goes.
          button.closest(".trend-row")?.remove();
          live?.refresh();
          document.dispatchEvent(new CustomEvent("sg:hidden", { detail: { item, on: hide } }));
          // Hiding reaches every video, so it can be taken back at once (not on Shuffle, which has moved on).
          if (hide && !button.closest(".sf, .sf-menu, .sf-sheet"))
            toast("Hidden from your pages.", {
              heart: false,
              action: {
                label: "Undo",
                run: () =>
                  void tellNotebook(item, "hide", false, scope).then((ok) => {
                    if (!ok) return;
                    document.querySelectorAll<HTMLElement>(`.mark[data-mark="hide"][data-item="${CSS.escape(item)}"]`).forEach((b) => b.setAttribute("aria-pressed", "false"));
                    live?.refresh();
                    document.dispatchEvent(new CustomEvent("sg:hidden", { detail: { item, on: false } }));
                  }),
              },
            });
        });
      };
      // An administrator hiding something is first asked for whom.
      if (hide && isAdmin) askHideScope(button, send);
      else send();
      return;
    }
    if (button.dataset.mark !== "pin") return;
    const kind = "pin";
    const on = button.getAttribute("aria-pressed") !== "true";
    const show = (state: boolean) => {
      document.querySelectorAll<HTMLElement>(`.mark[data-mark="${kind}"][data-item="${CSS.escape(item)}"]`).forEach((b) => b.setAttribute("aria-pressed", String(state)));
      // The Notebook's table keeps its own account of it (see notebook.ts).
      document.dispatchEvent(new CustomEvent("sg:mark", { detail: { item, kind, on: state } }));
    };
    show(on);
    if (on) {
      button.classList.remove("mark-pop");
      void button.offsetWidth; // so the jump plays again on a second press
      button.classList.add("mark-pop");
    }
    void tellNotebook(item, kind, on).then((ok) => {
      if (!ok) show(!on);
    });
  });
  document.addEventListener("click", (e) => {
    const chip = e.target instanceof Element ? e.target.closest<HTMLElement>(".chip-time[data-item]") : null;
    if (chip) void tellNotebook(chip.dataset.item!, "played", true);
  });
}

// The Notebook's list of hidden things: Unhide shows one again and takes its
// row off the list.
document.addEventListener("click", (e) => {
  const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".nb-unhide[data-thing]") : null;
  if (!button) return;
  button.disabled = true;
  void fetch(`/me/hidden/${encodeURIComponent(button.dataset.thing!)}`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: "{}" }).then(
    (res) => {
      if (!res.ok) return void (button.disabled = false);
      // The Notebook's table keeps its own account of its rows (see notebook.ts).
      document.dispatchEvent(new CustomEvent("sg:unhide", { detail: { row: button.closest("tr") } }));
    },
    () => void (button.disabled = false),
  );
});

// A form that asks before it is sent (the admin page's Push and Remove).
document.addEventListener("submit", (e) => {
  const form = e.target instanceof HTMLFormElement ? e.target : null;
  if (form?.dataset.confirm && !window.confirm(form.dataset.confirm)) e.preventDefault();
});

// The admin page's line saying what was just done comes in the address (?note=). It is said once:
// taken out of the address, so that loading the page again does not say it again.
if (document.querySelector(".adm-note") && new URLSearchParams(location.search).has("note")) {
  const url = new URL(location.href);
  url.searchParams.delete("note");
  history.replaceState(null, "", url.pathname + url.search + url.hash);
}

// The Notebook: its tabs, search, sorting and panel.
const notebook = document.querySelector<HTMLElement>(".notebook");
if (notebook) startNotebook(notebook);

// Trends: a press on a tag over a list narrows that list to the rows filed
// under it; a second press, or a press on another, changes or clears it.
// (The rule that shows the chosen rows is written per list, as on an analysis page.)
document.addEventListener("click", (e) => {
  const chip = e.target instanceof Element ? e.target.closest<HTMLElement>(".trend-tag") : null;
  const block = chip?.closest<HTMLElement>(".trend-block");
  if (!chip || !block) return;
  const tag = chip.dataset.tag ?? "";
  const on = block.dataset.tag !== tag;
  document.getElementById(`trendf-${block.id}`)?.remove();
  if (on) {
    block.dataset.tag = tag;
    const rule = document.createElement("style");
    rule.id = `trendf-${block.id}`;
    rule.textContent = `#${CSS.escape(block.id)}[data-tag] .trend-row[data-tag="${CSS.escape(tag)}"] { display: list-item; }`;
    document.head.append(rule);
  } else delete block.dataset.tag;
  block.querySelectorAll<HTMLElement>(".trend-tag").forEach((t) => t.setAttribute("aria-pressed", String(on && t.dataset.tag === tag)));
});

// What the editor is told of a reply that is not being written, in place of the "Waiting" line
// (ReportPage.tsx says the same): it failed, met the day's limit (the figure set on Heroku), or was
// never started. A reader is only ever told that it is waiting.
type Stuck = "failed" | "limit" | "stuck";
const dayLimit = document.querySelector<HTMLElement>(".report")?.dataset.limit ?? "";
const stuckWords = (why: Stuck, what: string): string =>
  why === "failed" ? `The AI\u2019s reply failed. Your ${what} is saved.` : why === "limit" ? `Today\u2019s ${dayLimit} limit for AI replies is reached. Your ${what} is saved.` : "No reply has been written yet.";
const NO_SEND = "That did not send. Check the connection and try again.";
const isStuck = (state: string | undefined): state is Stuck => state === "failed" || state === "limit" || state === "stuck";
// Asks the site, as the editor, to do something about a reply ("Try again"); says how it then stands.
const askSite = (path: string, data: unknown) =>
  fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(data) })
    .then(async (r) => ({ ok: r.ok, data: (await r.json().catch(() => ({}))) as { id?: string; error?: string; state?: string | null } }))
    .catch(() => ({ ok: false, data: { error: NO_SEND } as { id?: string; error?: string; state?: string | null } }));
// The model and the cost of a reply, under it, for the editor alone.
const metaLine = (model?: string, cost?: string): HTMLElement | null => {
  if (!model || !cost) return null;
  const meta = document.createElement("small");
  meta.className = "rp-noted-meta";
  meta.textContent = `${model} \u00b7 ${cost}`;
  return meta;
};

// The editor's review at the foot of the report: a few set questions the editor answers after
// an issue, and the reply of the model that wrote it. Sending the answers reads the page again,
// which then waits for the reply and brings it in when it lands (the model writes it the moment
// they are sent, usually within half a minute). Only the editor is given the form, and is told
// when the reply failed, met the day's limit or was never started, with "Try again".
const reviewBox = document.querySelector<HTMLElement>(".rp-review");
if (reviewBox) {
  const here = `/report/${encodeURIComponent(document.querySelector<HTMLElement>(".report")?.dataset.edition ?? "")}`;
  const form = reviewBox.querySelector<HTMLFormElement>(".rp-review-form");
  const again = reviewBox.querySelector<HTMLButtonElement>(".rp-review-again");
  const error = form?.querySelector<HTMLElement>(".rp-note-error") ?? null;
  const wait = reviewBox.querySelector<HTMLElement>(".rp-review-wait");
  const stuck = reviewBox.querySelector<HTMLElement>(".rp-review-stuck");
  const retry = stuck?.querySelector<HTMLButtonElement>(".rp-note-retry") ?? null;
  again?.addEventListener("click", () => {
    if (!form) return;
    form.hidden = false;
    again.hidden = true;
    form.querySelector<HTMLTextAreaElement>("textarea")?.focus();
  });
  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    const send = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!send || send.disabled) return;
    const answers = Array.from(form.querySelectorAll(".rp-review-q")).map((_, i) => {
      const mark = form.querySelector<HTMLInputElement>(`input[name="mark-${i}"]:checked`)?.value;
      return { ...(mark ? { rating: Number(mark) } : {}), text: form.querySelector<HTMLTextAreaElement>(`textarea[name="text-${i}"]`)?.value ?? "" };
    });
    send.disabled = true;
    if (error) error.textContent = "";
    void askSite(`${here}/review`, { answers }).then(({ ok, data }) => {
      if (!ok) {
        send.disabled = false;
        if (error) error.textContent = data.error ?? "That did not send. Try again.";
        return;
      }
      history.replaceState(null, "", "#review");
      location.reload();
    });
  });
  // The line under his answers while there is no reply: "Waiting" while it is written (and always,
  // to a reader), else what became of it, with "Try again".
  const dressReview = () => {
    const state = reviewBox.dataset.state;
    const waiting = !!reviewBox.dataset.waiting;
    if (wait) wait.hidden = !waiting || isStuck(state);
    if (stuck) {
      stuck.hidden = !waiting || !isStuck(state);
      if (isStuck(state)) {
        stuck.dataset.why = state;
        stuck.querySelector("span")!.textContent = stuckWords(state, "review");
      }
    }
  };
  // While the review waits for its reply, ask every 2.5 seconds; when it is there, show it in place.
  const began = Date.now();
  let asking = 0;
  const writing = () => !!reviewBox.dataset.waiting && (!stuck || reviewBox.dataset.state === "writing");
  const bring = async (): Promise<void> => {
    asking = 0;
    if (!reviewBox.dataset.waiting) return;
    const told = await fetch(`${here}/notes.json`, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? (r.json() as Promise<{ review?: { reply?: string | null; state?: string | null; model?: string; cost?: string } | null }>) : null))
      .catch(() => null);
    const reply = told?.review?.reply;
    if (reply) {
      const words = reviewBox.querySelector<HTMLElement>(".rp-review-words");
      words?.replaceChildren(
        ...reply
          .split(/\n\s*\n/)
          .filter((para) => para.trim())
          .map((para) => {
            const p = document.createElement("p");
            p.textContent = para.trim();
            return p;
          }),
      );
      const shown = reviewBox.querySelector<HTMLElement>(".rp-review-reply");
      if (shown) {
        shown.hidden = false;
        shown.parentElement?.querySelector(":scope > .rp-noted-meta")?.remove();
        const meta = metaLine(told?.review?.model, told?.review?.cost);
        if (meta) shown.after(meta);
      }
      delete reviewBox.dataset.waiting;
      delete reviewBox.dataset.state;
      dressReview();
      return;
    }
    if (stuck && told?.review?.state) reviewBox.dataset.state = told.review.state;
    dressReview();
    // While it is being written; to a reader, for an hour. After that the reply is there on the next visit.
    if (writing() && Date.now() - began < 60 * 60 * 1000) asking = window.setTimeout(() => void bring(), 2500);
  };
  // "Try again": the button dims until the site has taken it, then the Waiting line takes the line's
  // place and the reply is asked for. At the day's limit the line comes back as it was.
  retry?.addEventListener("click", () => {
    if (retry.disabled) return;
    retry.disabled = true;
    void askSite(`${here}/review/retry`, {}).then(({ ok, data }) => {
      retry.disabled = false;
      if (!ok) {
        stuck!.dataset.why = "failed";
        stuck!.querySelector("span")!.textContent = data.error ?? NO_SEND;
        return;
      }
      if (data.state) reviewBox.dataset.state = data.state;
      dressReview();
      if (!asking) asking = window.setTimeout(() => void bring(), data.state ? 2500 : 0);
    });
  });
  if (reviewBox.dataset.waiting && writing()) asking = window.setTimeout(() => void bring(), 2500);
}

// The report's editor's notes. A noted phrase, or the number after it, opens
// the exchange about it in a dialog; Previous and Next (or the arrow keys)
// step through the edition's notes in the order they come. The chip at the
// top opens the first, and an address ending #note-<id> opens that one.
//
// For the editor (an administrator) the dialog is also where notes are made.
// Selecting a phrase offers "Add a note"; what is typed is sent to the site,
// and the model that wrote the edition answers at once, through Anthropic's
// API (src/edition/replies.ts). While an answer is being written the page asks
// every 2.5 seconds, and shows the answer when it lands. An answer that failed,
// met the day's limit or was never started is said to him alone, with "Try again".
const noteBox = document.querySelector<HTMLDialogElement>(".rp-note-box");
if (noteBox) {
  type Turn = { who: "editor" | "ai"; text: string; fixes?: string[]; model?: string; cost?: string };
  type Told = { id: string; waiting: boolean; state?: string | null; turns: Turn[] };
  const base = `/report/${encodeURIComponent(document.querySelector<HTMLElement>(".report")?.dataset.edition ?? "")}/notes`;
  const notes = Array.from(document.querySelectorAll<HTMLElement>(".rp-noted:not(.rp-noted-demo)")).sort((a, b) => Number(a.dataset.n) - Number(b.dataset.n));
  const body = noteBox.querySelector<HTMLElement>(".rp-note-body")!;
  const wait = noteBox.querySelector<HTMLElement>(".rp-note-wait")!;
  const stuck = noteBox.querySelector<HTMLElement>(".rp-note-stuck");
  const retry = stuck?.querySelector<HTMLButtonElement>(".rp-note-retry") ?? null;
  const foot = noteBox.querySelector<HTMLElement>(".rp-note-foot")!;
  const form = noteBox.querySelector<HTMLFormElement>(".rp-note-say");
  const field = form?.querySelector<HTMLTextAreaElement>("textarea") ?? null;
  const send = form?.querySelector<HTMLButtonElement>(".rp-note-send") ?? null;
  const remove = form?.querySelector<HTMLButtonElement>(".rp-note-remove") ?? null;
  const error = form?.querySelector<HTMLElement>(".rp-note-error") ?? null;
  const set = (sel: string, text: string) => (noteBox.querySelector(sel)!.textContent = text);
  let at = -1;
  // A note being written, not yet sent: where it is and the words it is about.
  let fresh: { where: string; quote: string } | null = null;
  let asking = 0;
  let asked = 0;
  const lit = (on: boolean) => {
    const id = notes[at]?.id.replace(/^note-/, "");
    if (id) document.querySelectorAll<HTMLElement>(`[data-note="${CSS.escape(id)}"]`).forEach((m) => m.classList.toggle("is-open", on));
  };
  const row = (t: Turn): HTMLElement => {
    const li = document.createElement("li");
    li.className = t.who === "editor" ? "is-editor" : "is-ai";
    const who = document.createElement("span");
    who.className = "rp-noted-who";
    who.textContent = t.who === "editor" ? "Jonathan" : "AI";
    const p = document.createElement("p");
    p.textContent = t.text;
    li.append(who, p);
    if (t.fixes?.length) {
      const fixes = document.createElement("small");
      fixes.className = "rp-noted-fixes";
      fixes.textContent = `Typos fixed: ${t.fixes.join(", ")}`;
      li.append(fixes);
    }
    const meta = metaLine(t.model, t.cost);
    if (meta) li.append(meta);
    return li;
  };
  // How a note's answer stands, as the editor is told it. A reader is told only that it waits.
  const writingOf = (note: HTMLElement | undefined | null): boolean => !!note?.dataset.waiting && (!stuck || note.dataset.state === "writing");
  const stop = () => {
    window.clearTimeout(asking);
    asking = 0;
  };
  // Toasts, for the editor: one at the bottom left for each discussion they have sent something to,
  // stacked, saying whether the answer has come. A press opens that discussion; once its answer has
  // been opened the toast goes. They are kept in this browser, so they are still there after the page
  // is read again (which a new note does) or left and come back to.
  type Sent = { id: string; at: number };
  const sentKey = `sg-notes-sent:${document.querySelector<HTMLElement>(".report")?.dataset.edition ?? ""}`;
  let sent: Sent[] = [];
  if (form) {
    try {
      const kept: unknown = JSON.parse(localStorage.getItem(sentKey) ?? "[]");
      if (Array.isArray(kept)) sent = kept.filter((k): k is Sent => !!k && typeof k.id === "string" && typeof k.at === "number");
    } catch {
      sent = [];
    }
  }
  const keep = () => {
    try {
      localStorage.setItem(sentKey, JSON.stringify(sent));
    } catch {
      // Not kept: the toasts last until the page is left.
    }
  };
  const noteOf = (id: string) => document.getElementById(`note-${id}`);
  // A discussion whose answer is being written: worth asking the site about.
  const owed = () => sent.some((s) => writingOf(noteOf(s.id)));
  const tray = form ? document.createElement("div") : null;
  if (tray) {
    tray.className = "rp-toasts";
    tray.setAttribute("role", "status");
    tray.setAttribute("aria-live", "polite");
    // Above the preview toast, if it is still there, in the shared corner.
    const stack = document.querySelector(".toast-stack");
    if (stack) stack.prepend(tray);
    else document.body.append(tray);
  }
  // What a toast says, by how its discussion stands.
  const toastWords: Record<string, string> = {
    waiting: "Waiting for the AI",
    answered: "The AI replied. Open it",
    failed: "The AI\u2019s reply failed. Open it",
    limit: "Daily limit reached. Open it",
    stuck: "Not answered yet. Open it",
  };
  const toastState = (note: HTMLElement): string => (!note.dataset.waiting ? "answered" : isStuck(note.dataset.state) ? note.dataset.state! : "waiting");
  const toasts = () => {
    if (!tray) return;
    // Gone: a note that is no longer on the page, and one open now that is not being written.
    const before = sent.length;
    sent = sent.filter((s) => {
      const note = noteOf(s.id);
      return note && !(noteBox.open && notes[at] === note && !writingOf(note));
    });
    if (sent.length !== before) keep();
    // A toast that changes kind is changed in place: only a new one slides in.
    const have = new Map(Array.from(tray.querySelectorAll<HTMLElement>(".rp-toast")).map((t) => [t.dataset.id!, t]));
    for (const [id, t] of have) if (!sent.some((s) => s.id === id)) t.remove();
    sent.forEach((s, i) => {
      const note = noteOf(s.id)!;
      const state = toastState(note);
      let toast = have.get(s.id);
      if (!toast) {
        toast = document.createElement("div");
        toast.className = "rp-toast";
        toast.dataset.id = s.id;
        const open = document.createElement("button");
        open.type = "button";
        open.className = "rp-toast-open";
        const dot = document.createElement("i");
        const words = document.createElement("span");
        words.className = "rp-toast-words";
        const status = document.createElement("strong");
        const about = document.createElement("span");
        about.textContent = `Discussion #${note.dataset.n ?? ""}: \u201c${note.querySelector(".rp-noted-quote")?.textContent ?? ""}\u201d`;
        words.append(status, about);
        open.append(dot, words);
        open.addEventListener("click", () => show(notes.indexOf(note), true, true));
        const shut = document.createElement("button");
        shut.type = "button";
        shut.className = "rp-toast-shut";
        shut.setAttribute("aria-label", "Dismiss");
        shut.textContent = "\u00d7";
        shut.addEventListener("click", () => {
          sent = sent.filter((x) => x.id !== s.id);
          keep();
          toasts();
        });
        toast.append(open, shut);
      }
      if (toast.dataset.state !== state) {
        toast.dataset.state = state;
        toast.querySelector("strong")!.textContent = toastWords[state]!;
      }
      // Newest lowest: moved only when out of place, so that it does not slide in again.
      if (tray.children[i] !== toast) tray.insertBefore(toast, tray.children[i] ?? null);
    });
  };
  const track = (id: string) => {
    sent = [...sent.filter((s) => s.id !== id), { id, at: Date.now() }];
    keep();
  };
  // Asks the site how the notes stand, and brings the page up to date. Keeps asking while the open note waits.
  const sync = async (): Promise<void> => {
    stop();
    const told = await fetch(`${base}.json`, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? (r.json() as Promise<{ notes: Told[] }>) : null))
      .catch(() => null);
    const open = notes[at];
    for (const n of told?.notes ?? []) {
      const kept = document.getElementById(`note-${n.id}`);
      const list = kept?.querySelector(".rp-noted-turns");
      if (!kept || !list) continue;
      const before = `${kept.dataset.waiting ?? ""}|${kept.dataset.state ?? ""}|${Array.from(list.querySelectorAll("li")).map((li) => `${li.querySelector("p")?.textContent}~${li.querySelector(".rp-noted-meta")?.textContent ?? ""}`).join("|")}`;
      const now = `${n.waiting ? "true" : ""}|${(n.waiting && n.state) || ""}|${n.turns.map((t) => `${t.text}~${t.model && t.cost ? `${t.model} \u00b7 ${t.cost}` : ""}`).join("|")}`;
      if (before === now) continue;
      list.replaceChildren(...n.turns.map(row));
      if (n.waiting) kept.dataset.waiting = "true";
      else delete kept.dataset.waiting;
      if (n.waiting && n.state) kept.dataset.state = n.state;
      else delete kept.dataset.state;
      if (kept === open && noteBox.open) show(at, true);
    }
    toasts();
    // While an answer is being written (to a reader, while the open note waits, for a quarter of an hour).
    if ((noteBox.open && writingOf(notes[at]) && Date.now() - asked < 15 * 60 * 1000) || owed()) asking = window.setTimeout(() => void sync(), 2500);
  };
  const dress = (aside: HTMLElement | null) => {
    const waiting = writingOf(aside);
    const state = aside?.dataset.waiting ? aside.dataset.state : undefined;
    wait.hidden = !waiting;
    if (stuck) {
      stuck.hidden = !isStuck(state);
      if (isStuck(state)) {
        stuck.dataset.why = state;
        stuck.querySelector("span")!.textContent = stuckWords(state, "note");
      }
    }
    if (remove) remove.hidden = !aside?.dataset.live;
    if (field) field.placeholder = fresh ? "What do you make of it?" : waiting ? "Add to it while you wait" : "Say more";
    if (error) error.textContent = "";
    if (waiting && !asking) {
      asked = Date.now();
      asking = window.setTimeout(() => void sync(), 2500);
    }
  };
  // The page behind the box is moved so the noted words can be seen beside the exchange about them:
  // just under the box when there is room there, else just above it, else mid-window.
  const bringUp = (note: HTMLElement) => {
    const id = note.id.replace(/^note-/, "");
    const mark = Array.from(document.querySelectorAll<HTMLElement>(`.report [data-note="${CSS.escape(id)}"]`)).find((m) => !noteBox.contains(m));
    if (!mark) return;
    const box = noteBox.getBoundingClientRect();
    const spot = mark.getBoundingClientRect();
    const under = window.innerHeight - box.bottom;
    const to = under > 90 ? box.bottom + Math.min(under / 2, 70) : box.top > 90 ? box.top / 2 : window.innerHeight / 2;
    window.scrollBy({ top: spot.top + spot.height / 2 - to });
  };
  // `jump`: bring the page to the note's words as well (going from one note to the next, or to one out of sight).
  function show(index: number, end = false, jump = false) {
    const note = notes[index];
    if (!note) return;
    lit(false);
    fresh = null;
    at = index;
    const copy = note.cloneNode(true) as HTMLElement;
    copy.hidden = false;
    copy.removeAttribute("id");
    body.replaceChildren(copy);
    body.scrollTop = end ? body.scrollHeight : 0;
    set(".rp-note-num", `Discussion #${note.dataset.n ?? ""}`);
    set(".rp-note-pos", notes.length > 1 ? `${index + 1} of ${notes.length}` : "");
    noteBox!.querySelector<HTMLButtonElement>('[data-step="-1"]')!.disabled = index <= 0;
    noteBox!.querySelector<HTMLButtonElement>('[data-step="1"]')!.disabled = index >= notes.length - 1;
    noteBox!.querySelector<HTMLElement>(".rp-note-steps")!.hidden = notes.length < 2;
    foot.hidden = false;
    if (form) form.hidden = false;
    lit(true);
    dress(note);
    if (!noteBox!.open) noteBox!.showModal();
    // Its answer is on screen now, so its toast has done its work.
    toasts();
    if (jump) bringUp(note);
  }
  // The dialog with nothing in it but the phrase and a place to write.
  const begin = (where: string, quote: string) => {
    lit(false);
    stop();
    at = -1;
    fresh = { where, quote };
    const aside = document.createElement("aside");
    aside.className = "rp-noted";
    const said = document.createElement("blockquote");
    said.className = "rp-noted-quote";
    said.textContent = quote;
    aside.append(said);
    body.replaceChildren(aside);
    set(".rp-note-num", "New Discussion");
    set(".rp-note-pos", "");
    foot.hidden = true;
    if (form) form.hidden = false;
    dress(null);
    if (!noteBox.open) noteBox.showModal();
    field?.focus();
  };
  // The made-up exchange behind the example mark in the "Huh?" key: read-only, and
  // opened on top of the "Huh?" box, which stays open beneath it.
  const huh = document.querySelector<HTMLDialogElement>(".rp-huh-box");
  const demo = document.querySelector<HTMLElement>(".rp-noted-demo");
  huh?.querySelector(".rp-huh-demo")?.addEventListener("click", () => {
    if (!demo) return;
    lit(false);
    stop();
    at = -1;
    fresh = null;
    const copy = demo.cloneNode(true) as HTMLElement;
    copy.hidden = false;
    body.replaceChildren(copy);
    body.scrollTop = 0;
    set(".rp-note-num", "Discussion #1");
    set(".rp-note-pos", "");
    foot.hidden = true;
    if (form) form.hidden = true;
    dress(null);
    noteBox.showModal();
  });
  document.addEventListener("click", (e) => {
    if (!(e.target instanceof Element)) return;
    if (e.target.closest("[data-notes-first]")) return show(0, false, true);
    const mark = e.target.closest<HTMLElement>(".rp-mark-n, .rp-mark");
    if (!mark?.dataset.note || noteBox.contains(mark)) return;
    // A noted phrase that is also a link still goes where it says; the number beside it opens the note.
    if (mark.classList.contains("rp-mark") && mark.closest("a")) return;
    // Not while words are being selected across it.
    if (mark.classList.contains("rp-mark") && !window.getSelection()?.isCollapsed) return;
    show(notes.findIndex((n) => n.id === `note-${mark.dataset.note}`));
  });
  noteBox.addEventListener("click", (e) => {
    if (e.target === noteBox) return noteBox.close();
    const step = e.target instanceof Element ? e.target.closest<HTMLElement>(".rp-note-step") : null;
    if (step) show(at + Number(step.dataset.step), false, true);
  });
  noteBox.querySelector(".prompt-close")?.addEventListener("click", () => noteBox.close());
  noteBox.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLTextAreaElement) {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) form?.requestSubmit();
      return;
    }
    if (e.key === "ArrowLeft") show(at - 1, false, true);
    else if (e.key === "ArrowRight") show(at + 1, false, true);
  });
  noteBox.addEventListener("close", () => {
    lit(false);
    stop();
    at = -1;
    fresh = null;
    toasts();
    if (owed()) asking = window.setTimeout(() => void sync(), 2500);
  });
  const post = askSite;
  // "Try again": the button dims until the site has taken it; then the Waiting line takes the line's
  // place and an answer to the whole thread is written. The box stays open; closed now, it leaves a
  // toast, as after a Send. At the day's limit the line comes back as it was.
  retry?.addEventListener("click", () => {
    const open = notes[at];
    if (!open || retry.disabled) return;
    const id = open.id.replace(/^note-/, "");
    retry.disabled = true;
    void post(`${base}/${encodeURIComponent(id)}/retry`, {}).then(({ ok, data }) => {
      retry.disabled = false;
      if (notes[at] !== open) return;
      if (!ok) {
        stuck!.dataset.why = "failed";
        stuck!.querySelector("span")!.textContent = data.error ?? NO_SEND;
        return;
      }
      if (data.state) {
        open.dataset.state = data.state;
        track(id);
      }
      asked = Date.now();
      dress(open);
      void sync();
    });
  });
  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = field?.value.trim() ?? "";
    if (!text || !send || send.disabled) return;
    send.disabled = true;
    if (error) error.textContent = "";
    const open = notes[at];
    void post(fresh ? base : `${base}/${encodeURIComponent(open?.id.replace(/^note-/, "") ?? "")}/turns`, fresh ? { ...fresh, text } : { text }).then(({ ok, data }) => {
      send.disabled = false;
      if (!ok) {
        if (error) error.textContent = data.error ?? "That did not send. Try again.";
        return;
      }
      field!.value = "";
      // Sent: the box closes and a toast at the bottom left says how the discussion stands.
      // A new note changes the page itself (the phrase is marked), so the page is read again; the toast is waiting there.
      if (fresh && data.id) {
        track(data.id);
        history.replaceState(null, "", location.pathname + location.search);
        location.reload();
        return;
      }
      if (open) {
        // How it now stands: being written, or at the day's limit. Asking the site will say the same.
        open.dataset.waiting = "true";
        if (data.state) open.dataset.state = data.state;
        track(open.id.replace(/^note-/, ""));
      }
      asked = Date.now();
      noteBox.close();
      void sync();
    });
  });
  remove?.addEventListener("click", () => {
    const open = notes[at];
    if (!open || !window.confirm("Remove this note and its whole exchange? This cannot be undone.")) return;
    void post(`${base}/${encodeURIComponent(open.id.replace(/^note-/, ""))}/remove`, {}).then(({ ok, data }) => {
      if (!ok) {
        if (error) error.textContent = data.error ?? "That did not work.";
        return;
      }
      history.replaceState(null, "", location.pathname);
      location.reload();
    });
  });
  const named = notes.findIndex((n) => `#${n.id}` === location.hash);
  if (named >= 0) show(named, true, true);
  toasts();
  if (owed() && !asking) asking = window.setTimeout(() => void sync(), 2500);

  // A tool or a tip is noted as a whole, from its title, and so is any other heading of the report
  // (a topic's, the hot take's, a shorter item's). The editor presses the title with the
  // right button (or holds it, on a touch screen) and is offered the note in a small menu of its
  // own, in place of the browser's. Once there is a note its numbered bubble sits to the right of
  // the title, and the menu offers to open it instead.
  // A touch screen has no right button and iOS sends no menu for a held title:
  // each title the editor could note gets a small Note button instead.
  if (form && window.matchMedia("(pointer: coarse)").matches)
    document.querySelectorAll<HTMLElement>(".report h2[data-where], .report h3[data-where]").forEach((title) => {
      if (title.querySelector(".rp-mark-n")) return;
      const words = title.textContent?.trim() ?? "";
      if (!words) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "rp-note-add";
      b.textContent = "Note";
      b.setAttribute("aria-label", `Add a note on: ${words}`);
      b.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        begin(title.dataset.where ?? "", words);
      });
      title.append(b);
    });
  if (form) {
    let menu: HTMLElement | null = null;
    const shutMenu = () => {
      menu?.remove();
      menu = null;
    };
    document.addEventListener("contextmenu", (e) => {
      const title = e.target instanceof Element ? e.target.closest<HTMLElement>(".report h2[data-where], .report h3[data-where]") : null;
      shutMenu();
      const link = title?.querySelector<HTMLAnchorElement>("a");
      // The heading's own words, without the number of a note already on it.
      const words = title?.cloneNode(true) as HTMLElement | undefined;
      words?.querySelectorAll(".rp-mark-n").forEach((n) => n.remove());
      const quote = words?.textContent?.trim() ?? "";
      if (!title || !quote || noteBox.open) return;
      e.preventDefault();
      const where = title.dataset.where ?? "";
      const noted = title.querySelector<HTMLElement>(".rp-mark-n")?.dataset.note;
      const made = document.createElement("div");
      made.className = "rp-menu";
      made.setAttribute("role", "menu");
      const item = (label: string, act: () => void) => {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "menuitem");
        b.textContent = label;
        b.addEventListener("click", () => {
          shutMenu();
          act();
        });
        made.append(b);
        return b;
      };
      const first = noted ? item("Open the discussion", () => show(notes.findIndex((n) => n.id === `note-${noted}`))) : item("Add a note", () => begin(where, quote));
      // The browser's own menu is not shown here, so the one thing most wanted from it is.
      if (link?.href) item("Open link in new tab", () => window.open(link.href, "_blank", "noopener"));
      document.body.append(made);
      const box = made.getBoundingClientRect();
      made.style.left = `${Math.max(8, Math.min(e.clientX, window.innerWidth - box.width - 8))}px`;
      made.style.top = `${Math.max(8, Math.min(e.clientY, window.innerHeight - box.height - 8))}px`;
      menu = made;
      first.focus();
    });
    document.addEventListener("pointerdown", (e) => {
      if (menu && !(e.target instanceof Node && menu.contains(e.target))) shutMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") shutMenu();
    });
    window.addEventListener("scroll", shutMenu, { passive: true });
    window.addEventListener("blur", shutMenu);
  }

  // The editor selects a phrase, within one paragraph, and is offered a note on it.
  if (form) {
    let offer: HTMLButtonElement | null = null;
    let soon = 0;
    const clear = () => {
      offer?.remove();
      offer = null;
    };
    const look = () => {
      clear();
      if (noteBox.open) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
      // A drag that stops inside a word is taken to mean the whole word.
      const range = sel.getRangeAt(0).cloneRange();
      const inWord = /[\p{L}\p{N}’'-]/u;
      if (range.startContainer.nodeType === Node.TEXT_NODE) {
        const t = range.startContainer.textContent ?? "";
        let o = range.startOffset;
        while (o > 0 && o < t.length && inWord.test(t[o - 1]!) && inWord.test(t[o]!)) o--;
        range.setStart(range.startContainer, o);
      }
      if (range.endContainer.nodeType === Node.TEXT_NODE) {
        const t = range.endContainer.textContent ?? "";
        let o = range.endOffset;
        while (o > 0 && o < t.length && inWord.test(t[o - 1]!) && inWord.test(t[o]!)) o++;
        range.setEnd(range.endContainer, o);
      }
      const within = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
      const para = within?.closest<HTMLElement>(".report [data-where]");
      // The numbers after noted phrases are buttons, not words of the edition.
      const piece = range.cloneContents();
      piece.querySelectorAll(".rp-mark-n").forEach((n) => n.remove());
      const words = (piece.textContent ?? "").replace(/\s+/g, " ").trim();
      if (!para || words.length < 3) return;
      const box = range.getBoundingClientRect();
      const button = document.createElement("button");
      button.type = "button";
      button.className = "rp-copy-note";
      button.textContent = "Add a note";
      button.style.left = `${Math.max(8, Math.min(box.left + window.scrollX, window.scrollX + document.documentElement.clientWidth - 120))}px`;
      button.style.top = `${box.bottom + window.scrollY + 8}px`;
      // Pressing it must not let go of the selection before the click lands.
      button.addEventListener("pointerdown", (e) => e.preventDefault());
      button.addEventListener("click", () => {
        clear();
        window.getSelection()?.removeAllRanges();
        begin(para.dataset.where ?? "", words);
      });
      document.body.append(button);
      offer = button;
    };
    document.addEventListener("selectionchange", () => {
      window.clearTimeout(soon);
      soon = window.setTimeout(look, 350);
    });
  }
}

// The "early research preview" toast at the bottom left. "Got feedback?" opens
// the About box. The cross puts it away: for this browser session (a cookie),
// and for good on the account when someone is signed in.
const preview = document.querySelector<HTMLElement>(".pv-toast");
if (preview) {
  preview.querySelector(".pv-toast-feedback")?.addEventListener("click", () => {
    document.querySelector<HTMLDialogElement>(".about:not(.settings)")?.showModal();
  });
  preview.querySelector(".pv-toast-shut")?.addEventListener("click", () => {
    document.cookie = `sg_preview=shut; path=/; max-age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    document.documentElement.classList.add("preview-shut");
    preview.remove();
    if (preview.dataset.signedIn) {
      void fetch("/me/preview/shut", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => {});
    }
  });
}

// On an analysis page the progress pill holds the same corner while it is
// there, so the toasts stand on top of it until it goes.
const stackEl = document.querySelector<HTMLElement>(".toast-stack");
const pillEl = document.getElementById("live-pill");
if (stackEl && pillEl) {
  const lift = () => {
    const h = pillEl.isConnected ? pillEl.getBoundingClientRect().height : 0;
    stackEl.style.bottom = h > 0 ? `${Math.round(h) + 26}px` : "";
  };
  const watch = new ResizeObserver(lift);
  watch.observe(pillEl);
  new MutationObserver(() => {
    if (!pillEl.isConnected) {
      watch.disconnect();
      lift();
    }
  }).observe(pillEl.parentElement ?? document.body, { childList: true });
  lift();
}

// Shared insights: the share page, the name box, the Settings name (share.ts).
startSharing();
