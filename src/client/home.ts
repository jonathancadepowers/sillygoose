// The homepage's behaviour. Sending a link does not leave the page: the same
// screen follows the work and then turns into the analysis page.
//
//   idle     the goose and the link box
//   working  the box reads out what is being done; four steps tick off; the
//            analysis page's header assembles as its facts arrive; a short
//            lesson on the site plays underneath, one idea at a time
//   done     a beat, then on to the page (the stylesheet lets the goose,
//            title and chips travel there rather than vanish and reappear)
//
// The work itself runs on the server. This asks how it is getting on every
// second and a half (GET /api/analyses/:id) and shows what comes back.

type Report = {
  status: "queued" | "fetching_transcript" | "extracting" | "complete" | "failed";
  error: string | null;
  enrichmentStatus: "pending" | "running" | "complete" | "failed";
  path: string | null;
  title: string | null;
  channel: string | null;
  durationSeconds: number | null;
  words: number | null;
  counts: Record<"tool" | "term" | "argument" | "tip", number> | null;
  costUsd: number | null;
};

const POLL_MS = 1500;
const LESSON_MS = 7500;
const CHECK_LIMIT_MS = 90_000; // the web check is a bonus: do not wait on it for ever

// What the box says at each step. Steps: 0 find, 1 read, 2 extract, 3 check.
const STAGE_TEXT = ["Finding the video...", "Reading the transcript...", "Pulling out the insights...", "Checking facts and finding links..."];

const COUNT_CHIPS = [
  { key: "tool", one: "tool", many: "tools", color: "blue" },
  { key: "term", one: "term", many: "terms", color: "orange" },
  { key: "argument", one: "take", many: "takes", color: "green" },
  { key: "tip", one: "tip", many: "tips", color: "grey" },
] as const;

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
  const steps = Array.from(root.querySelectorAll<HTMLElement>(".step"));
  const titleEl = root.querySelector<HTMLElement>(".found-title");
  const chipsEl = root.querySelector<HTMLElement>(".found-chips");
  const skip = root.querySelector<HTMLAnchorElement>(".found-skip");
  const learn = root.querySelector<HTMLElement>(".learn");
  const lessons = Array.from(root.querySelectorAll<HTMLElement>(".lesson"));
  const dots = Array.from(root.querySelectorAll<HTMLElement>(".learn-dot"));
  const countEl = root.querySelector<HTMLElement>(".learn-count");
  if (!form || !input || !go || !stageEl || !clockEl || !errorEl || !titleEl || !chipsEl) return;

  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Change the page inside a view transition where the browser has them, so
  // the goose and the box glide to their new places instead of jumping.
  const morph = (change: () => void) => {
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !calm) doc.startViewTransition(change);
    else change();
  };
  // The goose beats its wings faster while it is working.
  const flap = (rate: number) => {
    root.querySelectorAll(".goose-near, .goose-far").forEach((wing) => wing.getAnimations().forEach((a) => (a.playbackRate = rate)));
  };

  let job: string | null = null; // the analysis being followed
  let path: string | null = null; // where its page will be
  let startedAt = 0;
  let step = -1;
  let checkSince = 0;
  let misses = 0;
  let pollTimer = 0;
  let clockTimer = 0;
  let lessonTimer = 0;
  let learnTimer = 0;
  let leaving = false;
  const shown = new Set<string>(); // which facts are already on screen

  const say = (text: string) => {
    if (stageEl.textContent === text) return;
    stageEl.textContent = text;
    stageEl.classList.remove("swap");
    void stageEl.offsetWidth; // restart the little rise-in
    stageEl.classList.add("swap");
  };
  const setStep = (now: number) => {
    step = now;
    steps.forEach((li, i) => {
      li.classList.toggle("is-done", i < now);
      li.classList.toggle("is-now", i === now);
    });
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

  // The lesson: one card at a time, changing by itself, or by its dots.
  let lesson = -1;
  const showLesson = (i: number) => {
    lesson = (i + lessons.length) % lessons.length;
    lessons.forEach((el, n) => el.classList.toggle("is-on", n === lesson));
    dots.forEach((el, n) => {
      el.classList.toggle("is-on", n === lesson);
      el.setAttribute("aria-current", n === lesson ? "true" : "false");
    });
    if (countEl) countEl.textContent = `${lesson + 1} / ${lessons.length}`;
  };
  const runLessons = () => {
    window.clearInterval(lessonTimer);
    lessonTimer = window.setInterval(() => showLesson(lesson + 1), LESSON_MS);
  };
  dots.forEach((dot, i) =>
    dot.addEventListener("click", () => {
      showLesson(i);
      runLessons(); // a fresh full turn for the card that was asked for
    }),
  );

  const stopTimers = () => {
    window.clearTimeout(pollTimer);
    window.clearInterval(clockTimer);
    window.clearInterval(lessonTimer);
    window.clearTimeout(learnTimer);
  };

  // Back to the empty box, optionally saying what went wrong.
  const reset = (message?: string) => {
    stopTimers();
    job = null;
    path = null;
    leaving = false;
    step = -1;
    shown.clear();
    history.replaceState(null, "", location.pathname);
    morph(() => {
      root.dataset.state = "idle";
      titleEl.textContent = "";
      titleEl.classList.remove("in");
      chipsEl.replaceChildren();
      if (skip) skip.hidden = true;
      learn?.classList.remove("is-on");
      steps.forEach((li) => li.classList.remove("is-done", "is-now"));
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
    location.assign(path);
  };
  const finish = () => {
    if (root.dataset.state === "done") return;
    window.clearTimeout(pollTimer);
    window.clearInterval(clockTimer);
    root.dataset.state = "done";
    setStep(steps.length);
    say("Ready. Opening it now...");
    flap(1);
    if (skip) skip.hidden = true;
    window.setTimeout(leave, calm ? 400 : 1300);
  };

  const apply = (r: Report) => {
    path = r.path;
    if (r.status === "failed") {
      reset(r.error ?? "That video could not be analysed.");
      return;
    }
    // Facts, in the order the work learns them.
    if (r.title && !shown.has("title")) {
      shown.add("title");
      titleEl.textContent = r.title;
      titleEl.classList.add("in");
      document.title = `${r.title} · Silly Goose`;
    }
    if (r.channel) addChip("channel", "yellow", r.channel);
    if (r.durationSeconds != null) addChip("length", "pink", clock(r.durationSeconds));
    if (r.counts) {
      const counts = r.counts;
      COUNT_CHIPS.forEach((c, i) => {
        const n = counts[c.key];
        // One after another, not all at once.
        window.setTimeout(() => addChip(c.key, c.color, `${n} ${n === 1 ? c.one : c.many}`), shown.has(c.key) ? 0 : i * 160);
      });
    }

    // Which step that puts us on.
    let now = 0;
    if (r.status === "fetching_transcript" && r.title) now = 1;
    if (r.status === "extracting") now = 2;
    if (r.status === "complete") now = 3;
    if (now === 1 && r.words) say(`Read ${r.words.toLocaleString("en")} words of transcript...`);
    if (now !== step) {
      setStep(now);
      say(STAGE_TEXT[now] ?? "");
      if (now === 3) checkSince = performance.now();
    }
    if (r.status === "complete") {
      // The breakdown is readable from here; the web check adds links and verdicts.
      if (skip && path) {
        skip.href = path;
        skip.hidden = false;
      }
      const checked = r.enrichmentStatus === "complete" || r.enrichmentStatus === "failed";
      // Last of all, what the whole thing cost (worded as the analysis page words it).
      if (checked && r.costUsd != null) addChip("cost", "cost", (r.costUsd < 0.005 ? "<$0.01" : "$" + r.costUsd.toFixed(2)) + " cost");
      if (checked || performance.now() - checkSince > CHECK_LIMIT_MS) finish();
    }
  };

  const poll = async () => {
    if (!job || leaving) return;
    const mine = job;
    try {
      const res = await fetch(`/api/analyses/${encodeURIComponent(mine)}`, { headers: { accept: "application/json" } });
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
    step = -1;
    history.replaceState(null, "", `${location.pathname}?w=${encodeURIComponent(id)}`);
    morph(() => {
      root.dataset.state = "working";
      errorEl.hidden = true;
      input.disabled = true;
      go.disabled = true;
      setStep(0);
      say(STAGE_TEXT[0]!);
      clockEl.textContent = "0:00";
      // Only now ask how the work is going: an answer that arrived before
      // this change had been made would be overwritten by it.
      void poll();
    });
    flap(1.7);
    clockTimer = window.setInterval(() => (clockEl.textContent = clock((performance.now() - startedAt) / 1000)), 500);
    // The lesson waits a moment: a video analysed before opens almost at once.
    learnTimer = window.setTimeout(() => {
      if (root.dataset.state !== "working") return;
      showLesson(0);
      learn?.classList.add("is-on");
      runLessons();
    }, 2600);
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = input.value.trim();
    if (!url || job || go.disabled) return;
    go.disabled = true;
    errorEl.hidden = true;
    try {
      const res = await fetch(form.action, { method: "POST", headers: { accept: "application/json" }, body: new URLSearchParams({ url }) });
      if (res.status === 404) throw new Error("Silly Goose is not taking new videos yet.");
      const data = (await res.json().catch(() => ({}))) as { id?: string; path?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error ?? "Something went wrong. Try again in a moment.");
      path = data.path ?? null;
      begin(data.id);
    } catch (err) {
      go.disabled = false;
      errorEl.textContent = err instanceof TypeError ? "Could not reach Silly Goose. Check your connection and try again." : (err as Error).message;
      errorEl.hidden = false;
      input.select();
    }
  });
  skip?.addEventListener("click", (e) => {
    e.preventDefault();
    leave();
  });

  // Reloading mid-wait picks the wait back up.
  const waiting = new URLSearchParams(location.search).get("w");
  if (waiting) begin(waiting);
  // Coming Back to a remembered copy of this page: start clean.
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) reset();
  });
}
