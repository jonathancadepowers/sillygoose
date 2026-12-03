// Browser side of the timeline. The server has already drawn every ring as a
// real link at the right place, so this only adds behaviour:
//   - pointing: the ring nearest the pointer lights up and shows its caption
//   - touch: a first tap reveals, a second tap (or a tap on the caption) opens
//   - keyboard: arrow keys, Home and End step through the rings; Escape puts
//     the caption away without losing your place
//   - the count chips above double as the legend: pointing at one lights its kind
//   - an exact refit when the column is not one of the two reference widths
//   - at rest: a few rings at a time glow faintly, at random
//   - chapters: below the waterline the pointer picks the chapter under it
//     instead of a ring; a lit chapter shows its caption and the ripples
//     outside it recede. Playing one is site.ts's business (its links carry data-t).
import {
  cssText,
  layoutTimeline,
  NARROW,
  NARROW_QUERY,
  nestVars,
  pickRing,
  ringVars,
  rootVars,
  WIDE,
  type Layout,
} from "../shared/timeline.js";

export function enhanceTimeline(root: HTMLElement, chips: HTMLElement | null): void {
  const items = Array.from(root.querySelectorAll<HTMLElement>(".rp-item"));
  const rings = items.map((li) => li.querySelector<HTMLAnchorElement>(".rp-ring")!);
  if (items.length === 0) return;

  // Rebuild the two layouts the server used. The function is deterministic,
  // and the rings are already in time order, so index i here is item i there.
  const input = items.map((li, i) => ({ id: String(i), section: li.dataset.kind ?? "", name: "", t: Number(li.dataset.t) }));
  const duration = Number(root.dataset.duration) || null;
  const state = {
    wide: layoutTimeline(input, duration, WIDE),
    narrow: layoutTimeline(input, duration, NARROW),
  };

  const mq = window.matchMedia(NARROW_QUERY);
  const layout = (): Layout => (mq.matches ? state.narrow : state.wide);
  const foldAt = new Map<number, number>(); // nest index -> which folded item its "+N" is showing
  const born = performance.now();
  let active = -1;
  let armed = -1;
  let lastPointer = "mouse";
  let downAt = -1e9;
  let redirecting = false;

  // The chapters, if the video has any: their links, and where each starts and ends in seconds.
  const chItems = Array.from(root.querySelectorAll<HTMLElement>(".rp-ch-item"));
  const chLinks = chItems.map((li) => li.querySelector<HTMLAnchorElement>(".rp-ch")!);
  const chSpan = chItems.map((li) => [Number(li.dataset.s), Number(li.dataset.e)] as const);
  let chapter = -1; // the lit chapter
  let chArmed = -1; // on touch: the chapter a second tap will open
  let chByKeyboard = false; // the lit chapter was lit by keyboard focus, and goes out with it
  let ringByKeyboard = false; // the lit ring was lit by keyboard focus

  function setChapter(k: number): void {
    if (k === chapter) return;
    if (chapter >= 0) chItems[chapter]!.removeAttribute("data-on");
    chapter = k;
    chByKeyboard = false;
    if (k < 0) {
      root.removeAttribute("data-chap");
      items.forEach((li) => li.removeAttribute("data-out"));
      return;
    }
    chItems[k]!.setAttribute("data-on", "");
    root.setAttribute("data-chap", String(k));
    const [s, e] = chSpan[k]!;
    items.forEach((li) => {
      const t = Number(li.dataset.t);
      li.toggleAttribute("data-out", !(t >= s && (t < e || k === chItems.length - 1)));
    });
  }
  // True when a point is under the waterline of a strip with chapters: the chapters' ground.
  function onChapters(clientY: number): boolean {
    if (!chItems.length) return false;
    return clientY - root.getBoundingClientRect().top >= layout().rise + 1;
  }
  // The chapter whose stretch of the time axis is under a point, or -1.
  function chapterAt(clientX: number): number {
    if (!chItems.length) return -1;
    const L = layout();
    const box = root.getBoundingClientRect();
    const x = (clientX - box.left) / (box.width / L.width); // px at the layout's width
    const t = ((x - L.axisStart) / L.axisSpan) * L.duration;
    if (t < 0 || t > L.duration) return -1;
    for (let k = chSpan.length - 1; k >= 0; k--) if (t >= chSpan[k]![0]) return k;
    return -1;
  }

  function setActive(i: number): void {
    if (i >= 0) setChapter(-1);
    if (i === active) return;
    ringByKeyboard = false;
    if (active >= 0) items[active]!.removeAttribute("data-on");
    active = i;
    if (i >= 0) {
      items[i]!.setAttribute("data-on", "");
      root.setAttribute("data-on", "");
      if (chips) chips.setAttribute("data-rp-kind", items[i]!.dataset.kind ?? "");
    } else {
      root.removeAttribute("data-on");
      if (chips) chips.removeAttribute("data-rp-kind");
    }
  }

  // The ring nearest a point on screen (see pickRing). Returns undefined when
  // the point is below the waterline, which keeps the current selection.
  function pick(clientX: number, clientY: number, reach: number): number | undefined {
    const L = layout();
    const box = root.getBoundingClientRect();
    return pickRing(L, clientX - box.left, L.rise - (clientY - box.top), box.width / L.width, reach, (m) => foldAt.get(m));
  }

  const focusedRing = (): number => {
    const el = document.activeElement;
    return el instanceof HTMLAnchorElement ? rings.indexOf(el) : -1;
  };
  const focusedChapter = (): number => {
    const el = document.activeElement;
    return el instanceof HTMLAnchorElement ? chLinks.indexOf(el) : -1;
  };
  // "Quiet": the reader pressed Escape, so the focused ring keeps focus but its caption is put away.
  const quiet = (): boolean => root.hasAttribute("data-quiet");

  root.addEventListener("pointermove", (e) => {
    lastPointer = e.pointerType || "mouse";
    if (lastPointer === "touch") return;
    if (onChapters(e.clientY)) {
      // Below the waterline: the chapter there, if any.
      setActive(-1);
      setChapter(chapterAt(e.clientX));
      return;
    }
    const i = pick(e.clientX, e.clientY, 14);
    if (i !== undefined) {
      // Above the waterline: a ring, or nothing (and then no chapter either).
      setActive(i);
      setChapter(-1);
    }
  });
  root.addEventListener("pointerleave", (e) => {
    if ((e.pointerType || "mouse") === "touch") return;
    const f = focusedRing();
    setActive(f >= 0 && !quiet() && rings[f]!.matches(":focus-visible") ? f : -1);
    const c = focusedChapter();
    setChapter(c >= 0 && chLinks[c]!.matches(":focus-visible") ? c : -1);
  });
  root.addEventListener("pointerdown", (e) => {
    lastPointer = e.pointerType || "mouse";
    downAt = performance.now();
    if (lastPointer !== "touch") return;
    // A lit caption opens what it names: a ripple's its entry, a chapter's plays the chapter.
    if (e.target instanceof Element && e.target.closest(".rp-cap-in")) {
      armed = active;
      chArmed = chapter;
      return;
    }
    // Anywhere else below the waterline of a video with chapters (the cut line, and the strip
    // under it where no caption is showing), a tap goes to the chapter under the finger: a first
    // tap lights it, a second plays it.
    const k = onChapters(e.clientY) ? chapterAt(e.clientX) : -1;
    const i = k >= 0 ? undefined : pick(e.clientX, e.clientY, 26);
    if (k >= 0) {
      chArmed = k === chapter ? k : -1;
      armed = -1;
      setActive(-1);
      setChapter(k);
      return;
    }
    if (i === undefined) return;
    chArmed = -1;
    armed = i >= 0 && i === active ? i : -1; // a second tap on the same ring follows the link
    setActive(i);
  });
  // A mouse click opens the ring the pointer is nearest to (not whichever box
  // happens to be on top). A first tap only reveals. A click on a "+N" steps
  // through the items folded into it; the caption is the way through to the entry.
  root.addEventListener("click", (e) => {
    if (redirecting) return;
    // Only clicks that follow a real pointer press are ours to steer. Keyboard
    // and assistive-technology activations go straight to the link they target.
    if (e.detail === 0 || performance.now() - downAt > 1500) return;
    // A chapter: a touch opens only the chapter its first tap lit. Its caption
    // opens it as its link would; the link itself is left to do its work.
    const chItem = e.target instanceof Element ? e.target.closest<HTMLElement>(".rp-ch-item") : null;
    if (chItem) {
      const k = chItems.indexOf(chItem);
      if (lastPointer === "touch" && (chapter < 0 || chArmed !== chapter || k !== chapter)) {
        e.preventDefault();
        return;
      }
      if (e.target instanceof Element && !e.target.closest(".rp-ch")) {
        e.preventDefault();
        redirecting = true;
        chLinks[k]!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
        redirecting = false;
      }
      return;
    }
    const onCaption = e.target instanceof Element && !!e.target.closest(".rp-cap-in");
    if (lastPointer === "touch" && (active < 0 || armed !== active)) {
      e.preventDefault();
      return;
    }
    if (active < 0) return;
    const L = layout();
    const current = L.rings[active]!;
    if (current.folded && !onCaption) {
      e.preventDefault();
      const mates = L.rings.map((r, i) => (r.folded && r.moment === current.moment ? i : -1)).filter((i) => i >= 0);
      const next = mates[(mates.indexOf(active) + 1) % mates.length]!;
      foldAt.set(current.moment, next);
      armed = -1;
      setActive(next);
      return;
    }
    if (e.target === rings[active]) return;
    e.preventDefault();
    redirecting = true;
    rings[active]!.click();
    redirecting = false;
  });
  // A ring whose link has been followed (its entry is opened) puts the strip back to rest.
  root.addEventListener("click", (e) => {
    if (e.defaultPrevented || !(e.target instanceof Element) || !e.target.closest(".rp-ring")) return;
    requestAnimationFrame(() => setActive(-1));
  });
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" && e.target instanceof Node && !root.contains(e.target)) {
      setActive(-1);
      setChapter(-1);
    }
  });

  root.addEventListener("focusin", (e) => {
    root.removeAttribute("data-quiet");
    const i = e.target instanceof HTMLAnchorElement ? rings.indexOf(e.target) : -1;
    if (i >= 0 && rings[i]!.matches(":focus-visible")) {
      setActive(i);
      ringByKeyboard = true;
    }
    const k = e.target instanceof HTMLAnchorElement ? chLinks.indexOf(e.target) : -1;
    if (k >= 0 && chLinks[k]!.matches(":focus-visible")) {
      setActive(-1);
      setChapter(k);
      chByKeyboard = true;
    }
  });
  root.addEventListener("focusout", () => {
    root.removeAttribute("data-quiet");
    // Likewise a ring: a tap focuses the link it lands on, and the next tap (on
    // its caption, say) moves focus away; only a ring lit by the keyboard goes out with it.
    if (ringByKeyboard || lastPointer !== "touch") setActive(-1);
    // A chapter lit by a pointer or a tap stays lit when focus moves (a tap
    // focuses whatever it lands on); one lit by the keyboard goes out with it.
    if (chByKeyboard) setChapter(-1);
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && focusedChapter() >= 0) {
      setChapter(-1); // its caption is put away; focus stays
      return;
    }
    const i = focusedRing();
    if (i < 0) return;
    let j = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") j = Math.min(i + 1, rings.length - 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = Math.max(i - 1, 0);
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = rings.length - 1;
    else if (e.key === "Escape") {
      // Put the caption away but keep focus where it is. Blurring instead
      // would send the next Tab back to the top of the page.
      setActive(-1);
      root.setAttribute("data-quiet", "");
      return;
    }
    if (j >= 0 && j !== i) {
      e.preventDefault();
      rings[j]!.focus();
    }
  });

  // The count chips above double as the legend: point at one, or tab to it,
  // and its kind is lit here while the rest recede. (Pressing a chip is the
  // page's business: each is a link to its section.) Only chips for kinds
  // that actually appear on this timeline are wired up.
  if (chips) {
    const present = new Set(items.map((li) => li.dataset.kind));
    const kindChips = Array.from(chips.querySelectorAll<HTMLElement>("[data-kind]")).filter((c) => present.has(c.dataset.kind));
    const show = (kind: string | null) => {
      if (kind) root.setAttribute("data-kind", kind);
      else root.removeAttribute("data-kind");
    };
    kindChips.forEach((chip) => {
      const kind = chip.dataset.kind ?? "";
      chip.classList.add("chip-legend");
      chip.addEventListener("pointerenter", (e) => {
        if (e.pointerType !== "touch") show(kind);
      });
      chip.addEventListener("pointerleave", (e) => {
        if (e.pointerType !== "touch") show(null);
      });
      const link = chip.querySelector<HTMLElement>("a");
      link?.addEventListener("focus", () => {
        if (link.matches(":focus-visible")) show(kind);
      });
      link?.addEventListener("blur", () => show(null));
    });
  }

  // The markup is pixel-exact at the two reference widths and sound at any
  // other (positions are fractions). Where the column is some other width,
  // re-run the layout for it so the lattice is exact there too.
  function refit(): void {
    const w = Math.round(root.getBoundingClientRect().width);
    const narrowNow = mq.matches;
    const cur = narrowNow ? state.narrow : state.wide;
    if (!w || w === cur.width) return;
    const next = layoutTimeline(input, duration, { ...(narrowNow ? NARROW : WIDE), width: w });
    if (narrowNow) state.narrow = next;
    else state.wide = next;
    if (performance.now() - born > 3200) root.classList.add("rp-still"); // a later resize must not replay the entrance
    for (const [k, v] of rootVars(state.wide, state.narrow)) root.style.setProperty(k, String(v));
    items.forEach((li, i) => {
      const r = state.wide.rings[i]!;
      const m = state.narrow.rings[i]!;
      for (const [k, v] of ringVars(r, m, state.wide, state.narrow)) li.style.setProperty(k, String(v));
      li.classList.toggle("rp-fold", r.folded);
      li.classList.toggle("rp-fold-n", m.folded);
    });
    const drops = root.querySelector<HTMLElement>(narrowNow ? ".rp-drops-n" : ".rp-drops-w");
    if (drops) {
      drops.replaceChildren(
        ...next.moments.flatMap((m) => {
          const tick = document.createElement("i");
          tick.style.cssText = cssText(nestVars(m, next));
          if (!m.folded) return [tick];
          const more = document.createElement("b");
          more.className = "rp-more";
          more.style.cssText = cssText([nestVars(m, next)[0]!]);
          more.textContent = `+${m.folded}`;
          return [tick, more];
        }),
      );
    }
    foldAt.clear();
  }

  // Fit the strip to the real column first, then let the entrance begin: the
  // stylesheet holds every entrance animation until .rp-js is set, so rings
  // never change size or place while they are appearing.
  refit();
  root.classList.add("rp-js");

  if (typeof ResizeObserver === "function") {
    let raf = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(refit);
    }).observe(root);
  }
  // At rest, a few rings at a time send out a slow, faint echo: a random
  // ring, for a random length of time, never more than four at once, and
  // never while the strip is being pointed at, tabbed through or filtered by
  // a chip. Not at all for readers who have asked for less motion.
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const glowing = new Set<HTMLElement>();
    const most = Math.min(4, Math.ceil(items.length / 5));
    const still = () => {
      glowing.forEach((li) => li.removeAttribute("data-glow"));
      glowing.clear();
    };
    const atRest = () =>
      document.visibilityState === "visible" &&
      !root.matches(":hover") &&
      !root.contains(document.activeElement) &&
      !root.hasAttribute("data-on") &&
      !root.hasAttribute("data-chap") &&
      !root.hasAttribute("data-kind");
    const breathe = () => {
      if (!atRest()) still();
      else if (glowing.size < most) {
        const L = layout();
        const free = items.filter((li, i) => !glowing.has(li) && !L.rings[i]!.folded);
        const li = free[Math.floor(Math.random() * free.length)];
        if (li) {
          const ms = Math.round(2200 + Math.random() * 2600);
          li.style.setProperty("--glow", `${ms}ms`);
          li.setAttribute("data-glow", "");
          glowing.add(li);
          window.setTimeout(() => {
            li.removeAttribute("data-glow");
            glowing.delete(li);
          }, ms + 60);
        }
      }
      window.setTimeout(breathe, 350 + Math.random() * 900);
    };
    window.setTimeout(breathe, 3800); // once the entrance has finished
    root.addEventListener("pointerenter", still);
    root.addEventListener("focusin", still);
  }

  // Crossing the phone breakpoint swaps every ring's entrance delay. Rings
  // that had already appeared would vanish and replay, so the entrance simply
  // ends there.
  mq.addEventListener?.("change", () => root.classList.add("rp-still"));
}
