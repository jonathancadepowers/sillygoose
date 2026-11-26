// Public profiles (src/web/profile.ts). On an analysis page: the heart beside
// each insight's pin, and the Share chip under the title, each a single press
// that puts the thing on the person's profile (or takes it off), with a toast.
// On the profile itself, for its owner: Copy link, Edit name and bio, a comment
// under each thing, and Unshare (with Undo).

import { linkify } from "../shared/linkify.js";

const HEART = "M12 20.5s-8-4.8-8-10.4A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 8 2.7c0 5.6-8 10.4-8 10.4z";
const LATER = "sg:heart-later"; // a heart pressed before signing in, to go through after
const NOTE_MAX = 280;

type Heart = { kind: "insight"; item: string } | { kind: "video"; source: string };
type Answer = { on: boolean; profile: string; count: number; note: string | null; id: string | null };

const post = async <T>(url: string, body: unknown): Promise<T | { error: string }> => {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string };
    return res.ok ? json : { error: json.error ?? "That didn’t work. Try again." };
  } catch {
    return { error: "That didn’t go through. Check your connection and try again." };
  }
};
const sendHeart = (what: Heart, on: boolean, note?: string | null) => post<Answer>("/me/hearts", { ...what, on, ...(note ? { note } : {}) });

// The toast: one at a time, bottom left, about five seconds (longer while the pointer is on it).
// Above the progress pill or the site's other toasts, when they are there.
let toastTimer = 0;
export function toast(text: string, opts: { view?: string; undo?: () => void; heart?: boolean } = {}): void {
  document.querySelector(".hz-toast")?.remove();
  window.clearTimeout(toastTimer);
  const box = document.createElement("div");
  box.className = "hz-toast";
  box.setAttribute("role", "status");
  if (opts.heart !== false) box.insertAdjacentHTML("beforeend", `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART}"/></svg>`);
  const words = document.createElement("span");
  words.className = "hz-toast-text";
  words.textContent = text;
  box.append(words);
  if (opts.view) {
    const a = document.createElement("a");
    a.href = opts.view;
    a.textContent = "View";
    box.append(a);
  }
  const gone = () => {
    box.classList.remove("is-on");
    window.setTimeout(() => box.remove(), 250);
  };
  if (opts.undo) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = "Undo";
    b.addEventListener("click", () => {
      gone();
      opts.undo!();
    });
    box.append(b);
  }
  const under = Array.from(document.querySelectorAll<HTMLElement>("#live-pill, .toast-stack > *, .rp-toasts > *"))
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.height > 0 && r.left < 400 && r.bottom > window.innerHeight - 200);
  if (under.length) box.style.setProperty("--hz-bottom", `${Math.round(window.innerHeight - Math.min(...under.map((r) => r.top)) + 10)}px`);
  // Inside an open box (the Best Three Moments viewer), or it would be hidden under it.
  (document.querySelector<HTMLDialogElement>("dialog[open]") ?? document.body).append(box);
  requestAnimationFrame(() => box.classList.add("is-on"));
  const wait = () => (toastTimer = window.setTimeout(gone, 5000));
  box.addEventListener("pointerenter", () => window.clearTimeout(toastTimer));
  box.addEventListener("pointerleave", wait);
  wait();
}

// Every copy of an insight's heart, or the video chip, drawn as on or off.
function draw(what: Heart, on: boolean): void {
  if (what.kind === "insight") {
    document.dispatchEvent(new CustomEvent("sg:mark", { detail: { item: what.item, kind: "heart", on } }));
    document.querySelectorAll<HTMLElement>(`.mark[data-mark="heart"][data-item="${CSS.escape(what.item)}"]`).forEach((b) => b.setAttribute("aria-pressed", String(on)));
    return;
  }
  document.querySelectorAll<HTMLElement>(`.mark-video[data-source="${CSS.escape(what.source)}"]`).forEach((b) => {
    b.setAttribute("aria-pressed", String(on));
    const word = b.querySelector(".chip-heart-word");
    if (word) word.textContent = on ? "Shared" : "Share";
    b.closest(".chip")?.setAttribute("data-tip", on ? "On your public profile. Press to take it off." : "Add this video to your public profile.");
  });
}

const heartOf = (b: HTMLElement): Heart | null =>
  b.dataset.mark === "heart" && b.dataset.item ? { kind: "insight", item: b.dataset.item } : b.dataset.mark === "video" && b.dataset.source ? { kind: "video", source: b.dataset.source } : null;

async function press(b: HTMLElement): Promise<void> {
  const what = heartOf(b);
  if (!what) return;
  const on = b.getAttribute("aria-pressed") !== "true";
  draw(what, on);
  if (on) {
    b.classList.remove("mark-pop");
    void b.offsetWidth; // so the jump plays again on a second press
    b.classList.add("mark-pop");
  }
  const r = await sendHeart(what, on);
  if ("error" in r) {
    draw(what, !on);
    toast(r.error, { heart: false });
    return;
  }
  const said = what.kind === "video" ? "Video" : "Insight";
  toast(on ? (what.kind === "video" ? "Video added to your profile" : "Added to your profile") : `${said} taken off your profile`, { view: r.profile });
}

export function startHearts(signedIn: boolean): void {
  const pick = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('.mark[data-mark="heart"], .mark-video') : null);
  if (!signedIn) {
    // Signed out, the heart opens the sign-up box (site.ts does that for the
    // insight's, here for the chip) and is remembered for after signing in.
    const join = document.querySelector<HTMLDialogElement>("dialog.join");
    document.addEventListener(
      "click",
      (e) => {
        const b = pick(e);
        if (!b) return;
        try {
          sessionStorage.setItem(LATER, JSON.stringify({ page: location.pathname, ...heartOf(b) }));
        } catch {
          /* no storage: it is just not kept */
        }
        if (b.dataset.mark === "video") join?.showModal();
      },
      true,
    );
    document.addEventListener("click", (e) => {
      if (e.target instanceof Element && e.target.closest(".pf-join")) join?.showModal();
    });
    return;
  }
  document.addEventListener("click", (e) => {
    const b = pick(e);
    if (!b) return;
    e.preventDefault();
    void press(b);
  });
  // A heart pressed before signing in, on this same page: it goes through now.
  let later: { page?: string; kind?: string; item?: string; source?: string } | null = null;
  try {
    later = JSON.parse(sessionStorage.getItem(LATER) ?? "null");
    sessionStorage.removeItem(LATER);
  } catch {
    /* none kept */
  }
  if (later && later.page === location.pathname) {
    const sel = later.kind === "video" ? `.mark-video[data-source="${CSS.escape(later.source ?? "")}"]` : `.mark[data-mark="heart"][data-item="${CSS.escape(later.item ?? "")}"]`;
    const b = document.querySelector<HTMLElement>(sel);
    if (b && b.getAttribute("aria-pressed") !== "true") void press(b);
  }
}

// The profile page.
export function startProfile(): void {
  const page = document.querySelector<HTMLElement>("article.pf");
  if (!page) return;

  // The kind pills: one kind, or all.
  page.querySelectorAll<HTMLButtonElement>(".pf-pill").forEach((pill) =>
    pill.addEventListener("click", () => {
      const kind = pill.dataset.kind ?? "";
      page.querySelectorAll<HTMLButtonElement>(".pf-pill").forEach((p) => p.setAttribute("aria-pressed", String(p === pill)));
      page.querySelectorAll<HTMLElement>(".pf-ins").forEach((li) => (li.hidden = !!kind && li.dataset.section !== kind));
    }),
  );

  if (page.dataset.owner !== "1") return;
  const counts = page.querySelector<HTMLElement>(".pf-counts");
  const recount = () => {
    const n = (sel: string) => page.querySelectorAll(sel).length;
    const say = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    if (counts) counts.textContent = `${say(n(".pf-ins"), "insight", "insights")} · ${say(n(".pf-video"), "video", "videos")}`;
    page.querySelectorAll<HTMLElement>(".pf-sec-wrap").forEach((sec) => {
      const k = sec.querySelectorAll(".pf-ins, .pf-video").length;
      const num = sec.querySelector(".pf-sec .pf-n");
      if (num) num.textContent = String(k);
      sec.hidden = k === 0;
    });
  };

  // Copy link.
  page.parentElement?.querySelector<HTMLButtonElement>(".pf-copy")?.addEventListener("click", async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    const url = `${location.origin}/@${page.dataset.handle}`;
    try {
      await navigator.clipboard.writeText(url);
      b.textContent = "Copied";
    } catch {
      window.prompt("Copy this link:", url);
    }
    window.setTimeout(() => (b.textContent = "Copy link"), 1800);
  });

  // Edit name and bio.
  const box = document.querySelector<HTMLDialogElement>("dialog.pf-edit");
  if (box) {
    const form = box.querySelector<HTMLFormElement>("form")!;
    const msg = box.querySelector<HTMLElement>(".name-msg")!;
    page.querySelector(".pf-edit-open")?.addEventListener("click", () => {
      msg.hidden = true;
      box.showModal();
    });
    const shut = () => box.close();
    box.querySelector(".prompt-close")?.addEventListener("click", shut);
    box.querySelector(".pf-edit-cancel")?.addEventListener("click", shut);
    box.addEventListener("click", (e) => e.target === box && shut());
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const field = (n: string) => (form.elements.namedItem(n) as HTMLInputElement).value;
      const save = form.querySelector<HTMLButtonElement>(".name-go")!;
      save.disabled = true;
      const r = await post<{ name: string; handle: string; bio: string | null; profile: string }>("/me/profile", { name: field("name"), handle: field("handle"), bio: field("bio") });
      save.disabled = false;
      if ("error" in r) {
        msg.textContent = r.error;
        msg.hidden = false;
        return;
      }
      // A new address is a new page; otherwise the page is changed where it is.
      if (r.handle !== page.dataset.handle) return void location.assign(r.profile);
      page.querySelector(".pf-name")!.textContent = r.name;
      const bio = page.querySelector<HTMLElement>(".pf-bio");
      if (bio) {
        // As the server draws it: any web address a link.
        bio.replaceChildren(
          ...linkify(r.bio ?? "").map((p) => {
            if (typeof p === "string") return document.createTextNode(p);
            const a = document.createElement("a");
            a.href = p.href;
            a.target = "_blank";
            a.rel = "nofollow ugc noopener noreferrer";
            a.textContent = p.text;
            return a;
          }),
        );
        bio.hidden = !r.bio;
      }
      document.title = `${r.name} · Silly Goose`;
      shut();
    });
  }

  page.addEventListener("click", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const li = t?.closest<HTMLElement>(".pf-ins, .pf-video");
    if (!t || !li) return;

    // Unshare: off at once, with Undo.
    if (t.closest(".pf-unshare")) {
      void unshare(li);
      return;
    }

    // Add or edit the comment: a box under it.
    if (t.closest(".pf-comment")) {
      if (li.querySelector(".pf-writer")) return;
      const note = li.querySelector<HTMLElement>(".pf-note")!;
      const text = li.querySelector<HTMLElement>(".pf-note-text")!;
      const own = li.querySelector<HTMLElement>(".pf-own")!;
      const writer = document.createElement("div");
      writer.className = "pf-writer";
      writer.innerHTML = `<textarea rows="2" aria-label="Your comment"></textarea><div class="pf-writer-foot"><span></span><button type="button" class="pf-cancel">Cancel</button><button type="button" class="pf-save">Save comment</button></div>`;
      const area = writer.querySelector("textarea")!;
      const count = writer.querySelector<HTMLElement>(".pf-writer-foot span")!;
      const save = writer.querySelector<HTMLButtonElement>(".pf-save")!;
      area.value = text.textContent ?? "";
      const tally = () => {
        const n = area.value.trim().length;
        count.textContent = `Optional. ${n} / ${NOTE_MAX}`;
        count.classList.toggle("is-over", n > NOTE_MAX);
        save.disabled = n > NOTE_MAX;
      };
      tally();
      area.addEventListener("input", tally);
      note.hidden = true;
      own.hidden = true;
      own.before(writer);
      area.focus();
      const close = () => {
        writer.remove();
        own.hidden = false;
        note.hidden = !text.textContent;
      };
      writer.querySelector(".pf-cancel")!.addEventListener("click", close);
      save.addEventListener("click", async () => {
        save.disabled = true;
        const r = await post<{ note: string | null }>(`/me/hearts/${encodeURIComponent(li.dataset.id!)}/note`, { note: area.value });
        if ("error" in r) {
          count.textContent = r.error;
          count.classList.add("is-over");
          save.disabled = false;
          return;
        }
        text.textContent = r.note ?? "";
        li.querySelector(".pf-comment span")!.textContent = r.note ? "Edit comment" : "Add a public comment";
        close();
      });
    }
  });

  // Unshare: the row goes at once; Undo puts it back where it was.
  async function unshare(li: HTMLElement): Promise<void> {
    const at = li.nextElementSibling;
    const parent = li.parentElement!;
    const title = li.dataset.title ?? "";
    li.remove();
    recount();
    const r = await post<{ note: string | null; restore: Heart }>(`/me/hearts/${encodeURIComponent(li.dataset.id!)}/off`, {});
    if ("error" in r) {
      parent.insertBefore(li, at);
      recount();
      toast(r.error, { heart: false });
      return;
    }
    const short = title.length > 48 ? `${title.slice(0, 46).trimEnd()}…` : title;
    toast(`Removed “${short}” from your profile`, {
      heart: false,
      undo: async () => {
        const back = await sendHeart(r.restore, true, r.note);
        if ("error" in back) return toast(back.error, { heart: false });
        // Back where it was, under the new id the server gave it.
        if (back.id) li.dataset.id = back.id;
        parent.insertBefore(li, at && at.parentElement === parent ? at : null);
        recount();
      },
    });
  }
}
