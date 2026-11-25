// Sharing an insight (routes/shares.tsx): the Share switch on an analysis
// page, the name box the first time, the Settings name field, and the share
// page's own buttons (copy, embed, the system share sheet, the owner's note
// and delete).
import { wireShareVideos } from "./shareVideo.js";

const ADJECTIVES = ["Curious", "Clever", "Plucky", "Wandering", "Bold", "Quiet", "Sunny", "Nimble", "Merry", "Gentle", "Brave", "Witty", "Dapper", "Breezy", "Jolly", "Keen", "Lucky", "Mellow", "Spry", "Zesty"];
const madeUpName = (): string => `${ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)]} Goose ${1000 + Math.floor(Math.random() * 9000)}`;

const post = async (url: string, body: unknown): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> => {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body ?? {}) });
    return { ok: res.ok, status: res.status, data: ((await res.json().catch(() => ({}))) as Record<string, unknown>) ?? {} };
  } catch {
    return { ok: false, status: 0, data: { error: "Could not reach Silly Goose. Check your connection and try again." } };
  }
};

// A short message in the bottom-left corner, gone after a few seconds.
export function flash(text: string): void {
  const stack = document.querySelector(".toast-stack") ?? document.body;
  const el = document.createElement("div");
  el.className = "sg-flash";
  el.setAttribute("role", "status");
  el.textContent = text;
  stack.append(el);
  window.setTimeout(() => el.remove(), 4200);
}

// The name box: first share ("Share as ...") or a change of name from a share page ("Save").
function askName(opts: { suggest: string; rename?: boolean }): Promise<string | null> {
  const box = document.querySelector<HTMLDialogElement>("dialog.name-box");
  if (!box) return Promise.resolve(null);
  const form = box.querySelector<HTMLFormElement>(".name-form")!;
  const input = box.querySelector<HTMLInputElement>(".name-input")!;
  const echo = box.querySelector<HTMLElement>(".name-echo")!;
  const msg = box.querySelector<HTMLElement>(".name-msg")!;
  const go = box.querySelector<HTMLButtonElement>(".name-go")!;
  box.querySelector(".prompt-title")!.textContent = opts.rename ? "Change Your Name" : "Your Shares Need a Name";
  box.querySelector(".name-lede")!.textContent = opts.rename ? "It shows on every page you have shared, and the ones you share next." : "It goes on every page you share. We made one up for you. Keep it, or type your own.";
  go.firstChild!.textContent = opts.rename ? "Save as " : "Share as ";
  input.value = opts.suggest;
  msg.hidden = true;
  const sync = () => (echo.textContent = input.value.trim() || "…");
  sync();
  return new Promise((resolve) => {
    let done = false;
    const finish = (name: string | null) => {
      if (done) return;
      done = true;
      input.removeEventListener("input", sync);
      form.removeEventListener("submit", onSubmit);
      again.removeEventListener("click", onAgain);
      later.removeEventListener("click", onLater);
      close.removeEventListener("click", onLater);
      box.removeEventListener("close", onClose);
      if (box.open) box.close();
      resolve(name);
    };
    const again = box.querySelector<HTMLButtonElement>(".name-again")!;
    const later = box.querySelector<HTMLButtonElement>(".name-later")!;
    const close = box.querySelector<HTMLButtonElement>(".prompt-close")!;
    const onAgain = () => {
      input.value = madeUpName();
      sync();
      input.focus();
    };
    const onLater = () => finish(null);
    const onClose = () => finish(null);
    const onSubmit = async (e: Event) => {
      e.preventDefault();
      go.disabled = true;
      const r = await post("/me/name", { name: input.value });
      go.disabled = false;
      if (!r.ok) {
        msg.textContent = String(r.data.error ?? "That name can't be used.");
        msg.hidden = false;
        input.focus();
        return;
      }
      finish(String(r.data.name));
    };
    input.addEventListener("input", sync);
    form.addEventListener("submit", onSubmit);
    again.addEventListener("click", onAgain);
    later.addEventListener("click", onLater);
    close.addEventListener("click", onLater);
    box.addEventListener("close", onClose);
    box.showModal();
    input.select();
  });
}

// The Share switch, for someone signed in: to the share page (made now, or the one made before).
// `newTab` (Shuffle): the share page opens in a new tab. When no name will be asked for first
// (`named`), the tab is opened at once, while the press still allows it, and filled once the
// share is made; otherwise it opens after the name is given, or this tab goes there if the
// browser will not open one.
export async function shareInsight(item: string, button: HTMLButtonElement, opts: { newTab?: boolean; named?: boolean } = {}): Promise<void> {
  if (button.disabled) return;
  button.disabled = true;
  let tab: Window | null = opts.newTab && opts.named ? window.open("", "_blank") : null;
  try {
    let r = await post("/me/shares", { item });
    if (r.ok && r.data.needName) {
      const name = await askName({ suggest: String(r.data.suggest ?? madeUpName()) });
      if (!name) return;
      r = await post("/me/shares", { item });
    }
    if (r.ok && typeof r.data.path === "string") {
      const path = r.data.path;
      if (tab) tab.location.href = path;
      else if (!opts.newTab || !window.open(path, "_blank")) location.assign(path);
      tab = null;
      return;
    }
    flash(String(r.data.error ?? "That could not be shared. Try again in a moment."));
  } finally {
    tab?.close();
    button.disabled = false;
  }
}

const copy = async (text: string, button: HTMLButtonElement) => {
  const label = button.lastChild;
  const was = label?.textContent ?? "";
  try {
    await navigator.clipboard.writeText(text);
    if (label) label.textContent = "Copied";
  } catch {
    if (label) label.textContent = "Press Ctrl+C";
  }
  window.setTimeout(() => label && (label.textContent = was), 1800);
};

// The Settings box's "Name on your shares".
function wireSettingsName(): void {
  const form = document.querySelector<HTMLFormElement>(".set-name");
  if (!form) return;
  const input = form.querySelector<HTMLInputElement>(".name-input")!;
  const msg = form.querySelector<HTMLElement>(".name-msg")!;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = await post("/me/name", { name: input.value });
    msg.textContent = r.ok ? "Saved." : String(r.data.error ?? "That name can't be used.");
    msg.dataset.kind = r.ok ? "ok" : "error";
    msg.hidden = false;
    if (r.ok) input.value = String(r.data.name);
  });
}

// "Saving…", then "Saved" (or what went wrong), beside what is being saved.
const saving = (el: HTMLElement | null, state: "saving" | "saved" | string) => {
  if (!el) return;
  el.dataset.state = state === "saving" || state === "saved" ? state : "error";
  el.textContent = state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state;
};

// The sharer's note, written right on the page and saved as they type.
function wireOwnNote(id: string): void {
  const area = document.querySelector<HTMLTextAreaElement>(".sh-note-in");
  if (!area) return;
  const count = document.querySelector<HTMLElement>(".sh-note-own .sh-count");
  const status = document.querySelector<HTMLElement>(".sh-note-own .sh-saved");
  // The box grows with what is written, like the note it becomes.
  const fit = () => {
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
  };
  let sent = area.value;
  let timer = 0;
  const save = async () => {
    window.clearTimeout(timer);
    const text = area.value;
    if (text.trim() === sent.trim()) return;
    saving(status, "saving");
    const r = await post(`/s/${id}/note`, { note: text });
    if (!r.ok) return saving(status, String(r.data.error ?? "Not saved. Try again."));
    sent = text;
    saving(status, "saved");
  };
  area.addEventListener("input", () => {
    fit();
    if (count) count.textContent = `${area.value.length} / ${area.maxLength}`;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void save(), 800);
  });
  area.addEventListener("blur", () => void save());
  window.addEventListener("pagehide", () => void save());
  fit();
  document.fonts?.ready.then(fit).catch(() => {});
}

// A video share's "Jump to": the big player plays from just before that
// moment, started now if it has not been yet, and brought into view.
function wireJumps(): void {
  const video = document.querySelector<HTMLElement>(".sh-watchbox .sh-video");
  if (!video) return;
  document.querySelectorAll<HTMLButtonElement>(".vs-jump").forEach((b) =>
    b.addEventListener("click", () => {
      const t = Number(b.dataset.at) || 0;
      if (video.classList.contains("is-playing")) video.dispatchEvent(new CustomEvent("sg:seek", { detail: t }));
      else if (video.matches("a")) {
        // A video YouTube will not let other sites play: open it there, at the moment.
        window.open(`https://www.youtube.com/watch?v=${encodeURIComponent((video as HTMLAnchorElement).href.match(/v=([^&]+)/)?.[1] ?? "")}&t=${t}s`, "_blank", "noopener");
        return;
      } else {
        video.dataset.start = String(t);
        video.querySelector<HTMLButtonElement>(".sh-play")?.click();
      }
      video.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    }),
  );
}

// The line under the sharer's name, reworded in place for this share and
// saved as they type. Enter finishes; "Back to the usual line" undoes it.
function wireIntro(id: string): void {
  const line = document.querySelector<HTMLElement>(".sh-intro-in");
  if (!line) return;
  // Browsers without plain-text editing get ordinary editing; only the text is ever sent.
  if (line.contentEditable !== "plaintext-only") line.contentEditable = "true";
  const status = document.querySelector<HTMLElement>(".sh-who-own .sh-saved");
  const reset = document.querySelector<HTMLButtonElement>(".sh-intro-reset");
  const usual = line.dataset.usual ?? "";
  const text = () => (line.textContent ?? "").replace(/\s+/g, " ").trim();
  let sent = text();
  let timer = 0;
  const save = async () => {
    window.clearTimeout(timer);
    const now = text();
    if (now === sent) return;
    saving(status, "saving");
    const r = await post(`/s/${id}/intro`, { intro: now });
    if (!r.ok) return saving(status, String(r.data.error ?? "Not saved. Try again."));
    sent = now;
    if (reset) reset.hidden = !r.data.intro;
    saving(status, "saved");
  };
  line.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void save(), 800);
  });
  line.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      line.blur();
    }
  });
  line.addEventListener("blur", () => {
    // Left empty: the usual line comes back.
    if (!text()) line.textContent = usual;
    void save();
  });
  reset?.addEventListener("click", () => {
    line.textContent = usual;
    void save();
  });
}

// "1:02:05", "4:36" or "276": seconds, or null if it is not a time.
const parseTime = (text: string): number | null => {
  const parts = text.trim().split(":");
  if (!parts.length || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  return parts.reduce((n, p) => n * 60 + Number(p), 0);
};
const clock = (total: number): string => {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};

// Where the video starts, for the sharer: type a time, nudge it a second at
// a time, or take it from where the video is playing. Saved as it changes.
function wireStart(id: string): void {
  const box = document.querySelector<HTMLElement>(".sh-start");
  const input = box?.querySelector<HTMLInputElement>(".sh-start-in");
  const video = document.querySelector<HTMLElement>(".sh-watchbox .sh-video");
  if (!box || !input || !video) return;
  const status = box.querySelector<HTMLElement>(".sh-saved");
  const here = box.querySelector<HTMLButtonElement>(".sh-here");
  const max = Number(box.dataset.max) || Infinity;
  let start = parseTime(input.value) ?? 0;
  let timer = 0;
  const show = (t: number) => {
    input.value = clock(t);
    video.dataset.start = String(t);
    const label = video.querySelector(".sh-from");
    if (label) label.textContent = `Play from ${clock(t)}`;
    video.querySelector(".sh-play")?.setAttribute("aria-label", `Play from ${clock(t)}. Loads YouTube.`);
  };
  const set = (t: number) => {
    const next = Math.min(Math.max(0, Math.round(t)), Number.isFinite(max) ? Math.max(0, max - 1) : t);
    start = next;
    show(next);
    video.dispatchEvent(new CustomEvent("sg:seek", { detail: next }));
    window.clearTimeout(timer);
    saving(status, "saving");
    timer = window.setTimeout(async () => {
      const r = await post(`/s/${id}/start`, { seconds: start });
      saving(status, r.ok ? "saved" : String(r.data.error ?? "Not saved. Try again."));
    }, 500);
  };
  box.querySelectorAll<HTMLButtonElement>(".sh-nudge").forEach((b) => b.addEventListener("click", () => set(start + Number(b.dataset.by))));
  input.addEventListener("change", () => {
    const t = parseTime(input.value);
    if (t == null) {
      show(start);
      return saving(status, "Use a time like 4:36.");
    }
    set(t);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      set(start + (e.key === "ArrowUp" ? 1 : -1));
    } else if (e.key === "Enter") input.blur();
  });
  // Playing: offer to start where it is now.
  video.addEventListener("sg:time", (e) => {
    if (!here) return;
    const now = Number((e as CustomEvent).detail);
    here.hidden = false;
    here.textContent = `Start at ${clock(now)}, where it’s playing`;
    here.dataset.now = String(now);
  });
  here?.addEventListener("click", () => {
    if (here.dataset.now) set(Number(here.dataset.now));
  });
}

// The share page's own buttons.
function wireSharePage(): void {
  const page = document.querySelector<HTMLElement>(".sh[data-share]");
  if (!page) return;
  const id = page.dataset.share!;
  // Copy link copies the post, the link on its last line, ready to paste anywhere.
  document.querySelectorAll<HTMLButtonElement>(".sh-copy").forEach((b) => b.addEventListener("click", () => void copy(b.dataset.text ?? b.dataset.url!, b)));

  const native = document.querySelector<HTMLButtonElement>(".sh-native");
  if (native && typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches) {
    native.hidden = false;
    native.addEventListener("click", () => void navigator.share({ title: native.dataset.title, text: native.dataset.text, url: native.dataset.url }).catch(() => {}));
  }

  const embedOpen = document.querySelector<HTMLButtonElement>(".sh-embed-open");
  const embed = document.querySelector<HTMLElement>(".sh-embed");
  embedOpen?.addEventListener("click", () => {
    if (!embed) return;
    embed.hidden = !embed.hidden;
    embedOpen.setAttribute("aria-expanded", String(!embed.hidden));
    if (!embed.hidden) embed.querySelector("textarea")?.select();
  });
  const code = document.querySelector<HTMLTextAreaElement>("#sh-embed-code");
  const copyCode = document.querySelector<HTMLButtonElement>(".sh-copy-code");
  copyCode?.addEventListener("click", () => code && void copy(code.value.trim(), copyCode));

  wireOwnNote(id);
  wireStart(id);
  wireIntro(id);
  wireJumps();
  const delOpen = document.querySelector<HTMLButtonElement>(".sh-del-open");
  const confirm = document.querySelector<HTMLElement>(".sh-confirm");
  delOpen?.addEventListener("click", () => {
    if (!confirm) return;
    confirm.hidden = false;
    confirm.querySelector<HTMLButtonElement>(".sh-del-keep")?.focus();
  });
  confirm?.querySelector(".sh-del-keep")?.addEventListener("click", () => (confirm.hidden = true));
  confirm?.querySelector<HTMLButtonElement>(".sh-del")?.addEventListener("click", async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    const r = await post(`/s/${id}/delete`, {});
    if (!r.ok) {
      b.disabled = false;
      flash(String(r.data.error ?? "That could not be deleted."));
      return;
    }
    location.assign(document.querySelector<HTMLAnchorElement>(".sh-vtitle a")?.getAttribute("href") ?? "/");
  });
}

// Picking three moments on an analysis page, to share the whole video with
// them (AnalysisPage.tsx, VideoSharePicker). Always three: the fourth tick is
// refused, and the button works only at three.
function wirePicker(): void {
  const root = document.querySelector<HTMLElement>("article.analysis");
  const band = document.querySelector<HTMLElement>(".vs-band");
  const bar = document.querySelector<HTMLElement>(".vs-bar");
  if (!root || !band || !bar) return;
  const count = bar.querySelector<HTMLElement>(".vs-count")!;
  const msg = bar.querySelector<HTMLElement>(".vs-msg")!;
  const make = bar.querySelector<HTMLButtonElement>(".vs-make")!;
  const slots = Array.from(bar.querySelectorAll<HTMLElement>(".vs-slots i"));
  const params = new URLSearchParams(location.search);
  const swapping = params.get("pick"); // a video share whose moments are being swapped
  let picked: string[] = [];
  let busy = false;

  const rows = () => Array.from(root.querySelectorAll<HTMLElement>("ol.items > li.item[id^='item-']"));
  const idOf = (row: HTMLElement) => row.id.slice("item-".length);
  const draw = (warn = false) => {
    const n = picked.length;
    count.textContent = `${n} of 3 picked`;
    msg.textContent = warn
      ? "It’s always three. Untick one before adding another."
      : n === 0
        ? "Pick three moments."
        : n === 1
          ? swapping ? "Two more to go." : "Two more to go. To share just this one, use its own Share button."
          : n === 2
            ? "One more to go."
            : swapping ? "All three picked. Save to update your share." : "All three picked. To swap one, untick it first.";
    msg.dataset.warn = warn ? "1" : "";
    slots.forEach((s, i) => s.classList.toggle("on", i < n));
    make.setAttribute("aria-disabled", String(n !== 3));
    for (const row of rows()) {
      const on = picked.includes(idOf(row));
      row.classList.toggle("vs-on", on);
      row.classList.toggle("vs-dim", n >= 3 && !on);
      row.querySelector(".vs-tick")?.setAttribute("aria-checked", String(on));
    }
  };
  const toggle = (id: string) => {
    if (picked.includes(id)) picked = picked.filter((x) => x !== id);
    else if (picked.length >= 3) return draw(true);
    else picked = [...picked, id];
    draw();
  };
  const start = (keep: string[] = []) => {
    picked = keep.slice(0, 3);
    root.classList.add("picking");
    band.hidden = false;
    bar.hidden = false;
    if (swapping) {
      band.querySelector(".vs-band-h")!.textContent = "Swap a moment";
      band.querySelector(".vs-band-p")!.textContent = "Your other moments are still ticked. Tick the one to take its place, then save.";
      make.textContent = "Save the three moments →";
    }
    // Every list open and showing its rows, each with a tick box.
    root.querySelectorAll<HTMLDetailsElement>("details.block-fold").forEach((d) => (d.open = true));
    root.querySelectorAll<HTMLElement>('.views-tab[data-view="list"][aria-selected="false"]').forEach((t) => t.click());
    for (const row of rows()) {
      if (row.querySelector(".vs-tick")) continue;
      const tick = document.createElement("button");
      tick.type = "button";
      tick.className = "vs-tick";
      tick.setAttribute("role", "checkbox");
      tick.setAttribute("aria-label", `Include ${row.querySelector(".item-title")?.textContent ?? "this"}`);
      tick.innerHTML = '<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
      tick.addEventListener("click", () => toggle(idOf(row)));
      row.prepend(tick);
    }
    draw();
    band.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const stop = () => {
    if (swapping) return location.assign(`/s/${swapping}`);
    root.classList.remove("picking");
    band.hidden = true;
    bar.hidden = true;
    root.querySelectorAll(".vs-tick").forEach((t) => t.remove());
    for (const row of rows()) row.classList.remove("vs-on", "vs-dim");
    picked = [];
  };

  // The Share chip: handled from the document, since the chip row is redrawn when an analysis finishes.
  document.addEventListener("click", (e) => {
    if (!(e.target instanceof Element) || !e.target.closest(".vs-go")) return;
    if (!document.querySelector(".nav-initial")) {
      document.querySelector<HTMLDialogElement>("dialog.join")?.showModal();
      return;
    }
    if (!root.classList.contains("picking")) start();
    else band.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  band.querySelector(".vs-cancel")?.addEventListener("click", stop);
  make.addEventListener("click", async () => {
    if (picked.length !== 3 || busy) return draw(picked.length > 3);
    busy = true;
    try {
      // The share page shows them in the video's order whatever the order of ticking.
      let r = await post(swapping ? `/s/${swapping}/moments` : "/me/video-shares", { items: picked });
      if (r.ok && r.data.needName) {
        const name = await askName({ suggest: String(r.data.suggest ?? madeUpName()) });
        if (!name) return;
        r = await post("/me/video-shares", { items: picked });
      }
      if (r.ok && typeof r.data.path === "string") return location.assign(r.data.path);
      flash(String(r.data.error ?? "That could not be shared. Try again in a moment."));
    } finally {
      busy = false;
    }
  });
  if (swapping) start((params.get("keep") ?? "").split(",").filter(Boolean));
}

export function startSharing(): void {
  wirePicker();
  wireShareVideos();
  wireSettingsName();
  wireSharePage();
}
