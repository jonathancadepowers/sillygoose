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
  box.querySelector(".prompt-title")!.textContent = opts.rename ? "Change your name" : "Your shares need a name";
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
export async function shareInsight(item: string, button: HTMLButtonElement): Promise<void> {
  if (button.disabled) return;
  button.disabled = true;
  try {
    let r = await post("/me/shares", { item });
    if (r.ok && r.data.needName) {
      const name = await askName({ suggest: String(r.data.suggest ?? madeUpName()) });
      if (!name) return;
      r = await post("/me/shares", { item });
    }
    if (r.ok && typeof r.data.path === "string") {
      location.assign(r.data.path);
      return;
    }
    flash(String(r.data.error ?? "That could not be shared. Try again in a moment."));
  } finally {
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

// The share page's own buttons.
function wireSharePage(): void {
  const page = document.querySelector<HTMLElement>(".sh[data-share]");
  if (!page) return;
  const id = page.dataset.share!;
  document.querySelectorAll<HTMLButtonElement>(".sh-copy").forEach((b) => b.addEventListener("click", () => void copy(b.dataset.url!, b)));

  const native = document.querySelector<HTMLButtonElement>(".sh-native");
  if (native && typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches) {
    native.hidden = false;
    native.addEventListener("click", () => void navigator.share({ title: native.dataset.title, url: native.dataset.url }).catch(() => {}));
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

  // The owner: change name, the note, delete.
  document.querySelector<HTMLButtonElement>(".sh-rename")?.addEventListener("click", async (e) => {
    const name = await askName({ suggest: (e.currentTarget as HTMLElement).dataset.name ?? madeUpName(), rename: true });
    if (name) location.reload();
  });
  const noteForm = document.querySelector<HTMLFormElement>(".sh-note-form");
  const note = document.querySelector<HTMLElement>(".sh-note");
  if (noteForm) {
    const area = noteForm.querySelector<HTMLTextAreaElement>("textarea")!;
    const count = noteForm.querySelector<HTMLElement>(".sh-count")!;
    const err = noteForm.querySelector<HTMLElement>(".sh-err")!;
    const kept = area.value;
    const counted = () => (count.textContent = `${area.value.length} / ${area.maxLength}`);
    area.addEventListener("input", counted);
    document.querySelector(".sh-note-edit")?.addEventListener("click", () => {
      noteForm.hidden = false;
      if (note) note.hidden = true;
      area.focus();
    });
    noteForm.querySelector(".sh-note-cancel")?.addEventListener("click", () => {
      area.value = kept;
      counted();
      noteForm.hidden = true;
      if (note) note.hidden = false;
    });
    const save = async (text: string) => {
      const r = await post(`/s/${id}/note`, { note: text });
      if (!r.ok) {
        err.textContent = String(r.data.error ?? "That could not be saved.");
        err.hidden = false;
        return;
      }
      location.reload();
    };
    noteForm.addEventListener("submit", (e) => {
      e.preventDefault();
      void save(area.value);
    });
    document.querySelector(".sh-note-del")?.addEventListener("click", () => void save(""));
  }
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

export function startSharing(): void {
  wireShareVideos();
  wireSettingsName();
  wireSharePage();
}
