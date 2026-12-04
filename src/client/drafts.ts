import { daysError, hintFor, NOT_STARTED, realDay } from "../shared/draftDays.js";

// The time a server wrote in UTC (time[data-local]), said again in the reader's own time.
export function localTimes(root: ParentNode): void {
  root.querySelectorAll<HTMLTimeElement>("time[data-local]").forEach((t) => {
    const at = new Date(t.dateTime);
    if (!Number.isNaN(at.getTime())) t.textContent = at.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  });
}

// Admin, Drafts: the New draft button and its box, and the list of drafts keeping itself up to date
// while one is being written. Writing a draft takes some minutes; the site keeps the row (it is
// not in this browser), and the page asks for the list every few seconds until none is being written.
export const POLL_MS = 5000;

export function startDrafts(): void {
  const btn = document.querySelector<HTMLButtonElement>(".adm-new");
  const box = document.querySelector<HTMLDialogElement>("dialog.nd");
  if (!btn || !box) return;
  const form = box.querySelector<HTMLFormElement>("form")!;
  const from = form.elements.namedItem("from") as HTMLInputElement;
  const to = form.elements.namedItem("to") as HTMLInputElement;
  const msg = form.querySelector<HTMLElement>(".name-msg")!;
  const hint = form.querySelector<HTMLElement>(".nd-hint")!;
  const go = form.querySelector<HTMLButtonElement>(".name-go")!;
  const today = btn.dataset.today ?? "";
  const boxes = { from, to };

  const clear = () => {
    msg.hidden = true;
    from.removeAttribute("aria-invalid");
    to.removeAttribute("aria-invalid");
  };
  const say = (text: string, fields: ("from" | "to")[]) => {
    msg.textContent = text;
    msg.hidden = false;
    for (const f of fields) boxes[f].setAttribute("aria-invalid", "true");
    if (fields[0]) boxes[fields[0]].focus();
  };
  const recount = () => {
    hint.textContent = hintFor(realDay(from.value), realDay(to.value), today);
  };
  for (const input of [from, to]) {
    input.addEventListener("input", () => {
      clear();
      recount();
    });
  }

  // Opening the box fills in the usual days again: nothing is remembered from the last time.
  btn.addEventListener("click", () => {
    if (btn.disabled) return;
    from.value = btn.dataset.from ?? "";
    to.value = btn.dataset.to ?? "";
    clear();
    recount();
    go.disabled = false;
    box.showModal();
    from.focus();
  });
  box.querySelector(".prompt-close")?.addEventListener("click", () => box.close());
  box.querySelector(".nd-cancel")?.addEventListener("click", () => box.close());
  // A press on the dimmed page around the box lands on the dialog itself.
  box.addEventListener("click", (e) => {
    if (e.target === box) box.close();
  });
  box.addEventListener("close", () => btn.focus());

  // The list as the site gives it: put in the page's place, a draft that was not there before marked
  // so that its row fades in, and the button free or not as one is being written.
  let timer = 0;
  const show = (html: string) => {
    const old = document.querySelector<HTMLElement>(".adm-set");
    if (!old) return;
    const known = new Set(Array.from(old.querySelectorAll<HTMLAnchorElement>("a.adm-link")).map((a) => a.getAttribute("href")));
    const made = document.createElement("template");
    made.innerHTML = html.trim();
    const fresh = made.content.firstElementChild as HTMLElement | null;
    if (!fresh) return;
    fresh.querySelectorAll<HTMLAnchorElement>("a.adm-link").forEach((a) => {
      if (!known.has(a.getAttribute("href"))) a.closest("tr")?.classList.add("is-new");
    });
    localTimes(fresh);
    old.replaceWith(fresh);
    const writing = fresh.dataset.writing === "true";
    btn.disabled = writing;
    if (writing) btn.title = "A draft is being written";
    else btn.removeAttribute("title");
    window.clearTimeout(timer);
    if (writing) timer = window.setTimeout(poll, POLL_MS);
  };
  const poll = async () => {
    try {
      const r = await fetch("/admin/drafts/rows", { headers: { Accept: "text/html" }, cache: "no-store" });
      // Signed out, or no longer an administrator: nothing more to ask.
      if (r.status === 404) return;
      if (r.ok) return show(await r.text());
    } catch {
      // The site could not be reached for the moment: ask again.
    }
    timer = window.setTimeout(poll, POLL_MS);
  };
  if (document.querySelector<HTMLElement>(".adm-set")?.dataset.writing === "true") timer = window.setTimeout(poll, POLL_MS);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clear();
    const bad = daysError(from.value, to.value, today);
    if (bad) return say(bad.message, bad.fields);
    go.disabled = true;
    try {
      const r = await fetch("/admin/drafts/new", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ from: from.value, to: to.value }) });
      const told = (await r.json().catch(() => null)) as { ok?: boolean; html?: string; error?: string } | null;
      if (r.ok && told?.ok && told.html) {
        go.disabled = false;
        box.close();
        show(told.html);
        return;
      }
      go.disabled = false;
      say(told?.error ?? NOT_STARTED, r.status === 400 ? ["to"] : []);
      // Another device (or tab) has one under way: the page learns of it, and its button goes quiet.
      if (r.status === 409) void poll();
    } catch {
      go.disabled = false;
      say(NOT_STARTED, []);
    }
  });
}
