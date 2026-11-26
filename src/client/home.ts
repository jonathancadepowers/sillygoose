// The homepage's behaviour. Sending a link does not leave the page at once:
// the same screen finds the video, and then turns into its analysis page.
//
//   idle     the goose and the link box
//   working  the box says what is being done; the video's title and first
//            chips appear under it as soon as they are known
//   then     on to the analysis page, as soon as the video's details and
//            transcript are in (a few seconds). The page fills itself in from
//            there (src/client/live.ts); the stylesheet lets the goose, the
//            title and the chips travel there rather than vanish and reappear.
//
// A video that cannot be analysed (no captions, private) is found out before
// the hand-off, so the reason is shown here, under the box.
//
// The work itself runs on the server. This asks how it is getting on
// (GET /api/analyses/:id) until it is time to go.

type Report = {
  status: "queued" | "fetching_transcript" | "extracting" | "complete" | "failed";
  error: string | null;
  path: string | null;
  title: string | null;
  channel: string | null;
  durationSeconds: number | null;
};

const POLL_MS = 700;

// "27:14" or "1:02:05".
function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export function startHome(root: HTMLElement): void {
  const form = root.querySelector<HTMLFormElement>(".ask");
  const input = root.querySelector<HTMLInputElement>(".ask-input");
  const go = root.querySelector<HTMLButtonElement>(".ask-go");
  const stageEl = root.querySelector<HTMLElement>(".ask-stage");
  const clockEl = root.querySelector<HTMLElement>(".ask-clock");
  const errorEl = root.querySelector<HTMLElement>(".ask-error");
  const titleEl = root.querySelector<HTMLElement>(".found-title");
  const chipsEl = root.querySelector<HTMLElement>(".found-chips");
  if (!form || !input || !go || !stageEl || !clockEl || !errorEl || !titleEl || !chipsEl) return;

  // A phone: the hero's button goes to the box, and Paste fills it from the clipboard.
  root.querySelector(".hero-ask")?.addEventListener("click", (e) => {
    e.preventDefault();
    form.scrollIntoView({ block: "center", behavior: "smooth" });
    input.focus({ preventScroll: true });
  });
  const paste = root.querySelector<HTMLButtonElement>(".ask-paste");
  if (paste && typeof navigator.clipboard?.readText === "function" && window.matchMedia("(pointer: coarse)").matches) {
    paste.hidden = false;
    paste.addEventListener("click", async () => {
      try {
        const text = (await navigator.clipboard.readText()).trim();
        if (text) input.value = text;
        input.focus();
      } catch {
        input.focus();
      }
    });
  }

  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Change the page inside a view transition where the browser has them, so
  // the goose and the box glide to their new places instead of jumping.
  const morph = (change: () => void) => {
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready?: Promise<unknown>; finished?: Promise<unknown> } };
    if (doc.startViewTransition && !calm) {
      // Leaving for the analysis page can cut a transition short; that is not an error.
      const transition = doc.startViewTransition(change);
      transition.ready?.catch(() => {});
      transition.finished?.catch(() => {});
    } else change();
  };
  // The goose beats its wings faster while it is working.
  const flap = (rate: number) => {
    root.querySelectorAll(".goose-near, .goose-far").forEach((wing) => wing.getAnimations().forEach((a) => (a.playbackRate = rate)));
  };

  let job: string | null = null; // the analysis being followed
  let path: string | null = null; // where its page will be
  // "/?replay" (or "?replay=4", "?replay=fail"): for testing. A video that has
  // already been analysed is played back from the start; nothing is analysed.
  const replay = new URLSearchParams(location.search).get("replay");
  let replaying = ""; // what to add to the progress address during a playback
  let startedAt = 0;
  let misses = 0;
  let pollTimer = 0;
  let clockTimer = 0;
  let leaving = false;
  const shown = new Set<string>(); // which facts are already on screen

  const say = (text: string) => {
    if (stageEl.textContent === text) return;
    stageEl.textContent = text;
    stageEl.classList.remove("swap");
    void stageEl.offsetWidth; // restart the little rise-in
    stageEl.classList.add("swap");
  };
  const addChip = (key: string, color: string, text: string) => {
    if (shown.has(key)) return;
    shown.add(key);
    const li = document.createElement("li");
    li.className = `chip chip-${color}`;
    li.textContent = text;
    // The same name the analysis page gives this chip, so it can travel there.
    li.style.setProperty("view-transition-name", `chip-${key}`);
    chipsEl.append(li);
  };

  const stopTimers = () => {
    window.clearTimeout(pollTimer);
    window.clearInterval(clockTimer);
  };

  // Back to the empty box, optionally saying what went wrong.
  const reset = (message?: string) => {
    stopTimers();
    job = null;
    path = null;
    leaving = false;
    shown.clear();
    history.replaceState(null, "", location.pathname);
    morph(() => {
      root.dataset.state = "idle";
      titleEl.textContent = "";
      titleEl.classList.remove("in");
      chipsEl.replaceChildren();
      errorEl.hidden = !message;
      errorEl.textContent = message ?? "";
      input.disabled = false;
      go.disabled = false;
    });
    flap(1);
    if (message) input.select();
  };

  // On to the analysis page. The address goes back to plain "/" first, so
  // that Back from the page returns to the empty box, not to this wait.
  const leave = () => {
    if (leaving || !path) return;
    leaving = true;
    stopTimers();
    history.replaceState(null, "", location.pathname);
    location.assign(replay != null ? `${path}?replay=${encodeURIComponent(replay)}` : path);
  };

  const apply = (r: Report) => {
    path = r.path;
    if (r.status === "failed") {
      reset(r.error ?? "That video could not be analysed.");
      return;
    }
    // The first facts, as the work learns them.
    if (r.title && !shown.has("title")) {
      shown.add("title");
      titleEl.textContent = r.title;
      titleEl.classList.add("in");
      document.title = `${r.title} · Silly Goose`;
    }
    if (r.channel) addChip("channel", "yellow", r.channel);
    if (r.durationSeconds != null) addChip("length", "pink", clock(r.durationSeconds));

    if (r.status === "extracting" || r.status === "complete") {
      // The video and its transcript are in: the page takes over from here.
      say("Opening it...");
      flap(1);
      root.dataset.state = "done";
      // A beat, so the title and chips are seen before they travel.
      window.setTimeout(leave, calm ? 0 : 450);
      return;
    }
    say(r.title ? "Reading the transcript..." : "Finding the video...");
  };

  const poll = async () => {
    if (!job || leaving) return;
    const mine = job;
    try {
      const res = await fetch(`/api/analyses/${encodeURIComponent(mine)}${replaying}`, { headers: { accept: "application/json" } });
      if (job !== mine) return;
      if (res.status === 404) {
        reset("That analysis could not be found. Try the link again.");
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      misses = 0;
      apply((await res.json()) as Report);
    } catch {
      if (job !== mine) return;
      if (++misses >= 4) say("Lost the connection. Still trying...");
    }
    if (job === mine && !leaving && root.dataset.state === "working") pollTimer = window.setTimeout(poll, POLL_MS);
  };

  // Start following an analysis: the screen changes shape, the clock starts.
  const begin = (id: string) => {
    job = id;
    startedAt = performance.now();
    misses = 0;
    if (replay == null) history.replaceState(null, "", `${location.pathname}?w=${encodeURIComponent(id)}`);
    morph(() => {
      root.dataset.state = "working";
      errorEl.hidden = true;
      input.disabled = true;
      go.disabled = true;
      say("Finding the video...");
      clockEl.textContent = "0:00";
      // Only now ask how the work is going: an answer that arrived before
      // this change had been made would be overwritten by it.
      void poll();
    });
    flap(1.7);
    clockTimer = window.setInterval(() => (clockEl.textContent = clock((performance.now() - startedAt) / 1000)), 500);
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = input.value.trim();
    if (!url || job || go.disabled) return;
    go.disabled = true;
    errorEl.hidden = true;
    try {
      const res = await fetch(form.action, { method: "POST", headers: { accept: "application/json" }, body: new URLSearchParams(replay != null ? { url, replay } : { url }) });
      if (res.status === 404) throw new Error("Silly Goose is not taking new videos yet.");
      const data = (await res.json().catch(() => ({}))) as { id?: string; path?: string; error?: string; t0?: number };
      if (!res.ok || !data.id) throw new Error(data.error ?? "Something went wrong. Try again in a moment.");
      path = data.path ?? null;
      replaying = replay != null && data.t0 ? `?replay=${encodeURIComponent(replay)}&t0=${data.t0}` : "";
      begin(data.id);
    } catch (err) {
      go.disabled = false;
      errorEl.textContent = err instanceof TypeError ? "Could not reach Silly Goose. Check your connection and try again." : (err as Error).message;
      errorEl.hidden = false;
      input.select();
    }
  });

  // Reloading mid-wait picks the wait back up.
  const waiting = new URLSearchParams(location.search).get("w");
  if (waiting) begin(waiting);
  // Coming Back to a remembered copy of this page: start clean.
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) reset();
  });
}
