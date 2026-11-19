// Browser side of the timeline. The server has already drawn every ring as a
// real link at the right place, so this only adds behaviour:
//   - pointing: the ring nearest the pointer lights up and shows its caption
//   - touch: a first tap reveals, a second tap (or a tap on the caption) opens
//   - keyboard: arrow keys, Home and End step through the rings
//   - the count chips above act as the legend: point at one to isolate a kind
//   - an exact refit when the column is not one of the two reference widths
import {
  cssText,
  layoutTimeline,
  NARROW,
  NARROW_QUERY,
  nestVars,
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
  let kindLock: string | null = null;
  let redirecting = false;
  root.classList.add("rp-js");

  function setActive(i: number): void {
    if (i === active) return;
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

  // The ring nearest a point, measured to the stroke itself: a ring is always
  // the closest thing to any point on it, however many others cross it.
  // Returns undefined when the point is below the waterline (keep the selection).
  function pick(clientX: number, clientY: number, reach: number): number | undefined {
    const L = layout();
    const box = root.getBoundingClientRect();
    const px = clientX - box.left;
    const py = L.rise - (clientY - box.top);
    if (py < -3) return undefined;
    const scale = box.width / L.width;
    const half = L.stroke / 2;
    let best = -1;
    let bestD = reach;
    for (let i = 0; i < L.rings.length; i++) {
      const r = L.rings[i]!;
      const dx = px - r.x * scale;
      let d: number;
      if (r.folded) {
        d = Math.abs(dx) <= 12 && py <= 17 ? 0 : Infinity;
        if (d === 0 && foldAt.has(r.moment) && foldAt.get(r.moment) !== i) d = Infinity;
      } else {
        const rho = r.r - half;
        const h = Math.hypot(dx, Math.max(py, 0));
        d = Math.abs(h - rho);
        if (r.k === 0 && h < rho) d = Math.min(d, 5); // anywhere inside the innermost ring counts as on it
      }
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  const focusedRing = (): number => {
    const el = document.activeElement;
    return el instanceof HTMLAnchorElement ? rings.indexOf(el) : -1;
  };

  root.addEventListener("pointermove", (e) => {
    lastPointer = e.pointerType || "mouse";
    if (lastPointer === "touch") return;
    const i = pick(e.clientX, e.clientY, 14);
    if (i !== undefined) setActive(i);
  });
  root.addEventListener("pointerleave", (e) => {
    if ((e.pointerType || "mouse") === "touch") return;
    const f = focusedRing();
    setActive(f >= 0 && rings[f]!.matches(":focus-visible") ? f : -1);
  });
  root.addEventListener("pointerdown", (e) => {
    lastPointer = e.pointerType || "mouse";
    downAt = performance.now();
    if (lastPointer !== "touch") return;
    if (e.target instanceof Element && e.target.closest(".rp-cap-in")) {
      armed = active; // tapping the caption opens it
      return;
    }
    const i = pick(e.clientX, e.clientY, 26);
    if (i === undefined) return;
    armed = i >= 0 && i === active ? i : -1; // a second tap on the same ring follows the link
    setActive(i);
  });
  // A mouse click opens the ring the pointer is nearest to (not whichever box
  // happens to be on top). A first tap only reveals. A click on a "+N" steps
  // through the items folded into it; the caption is the way through to the source.
  root.addEventListener("click", (e) => {
    if (redirecting) return;
    // Only clicks that follow a real pointer press are ours to steer. Keyboard
    // and assistive-technology activations go straight to the link they target.
    if (e.detail === 0 || performance.now() - downAt > 1500) return;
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
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" && e.target instanceof Node && !root.contains(e.target)) setActive(-1);
  });

  root.addEventListener("focusin", (e) => {
    const i = e.target instanceof HTMLAnchorElement ? rings.indexOf(e.target) : -1;
    if (i >= 0 && rings[i]!.matches(":focus-visible")) setActive(i);
  });
  root.addEventListener("focusout", () => setActive(-1));
  root.addEventListener("keydown", (e) => {
    const i = focusedRing();
    if (i < 0) return;
    let j = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") j = Math.min(i + 1, rings.length - 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = Math.max(i - 1, 0);
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = rings.length - 1;
    else if (e.key === "Escape") {
      rings[i]!.blur();
      return;
    }
    if (j >= 0 && j !== i) {
      e.preventDefault();
      rings[j]!.focus();
    }
  });

  // The count chips above are the legend: point at one and its kind stays lit.
  if (chips) {
    const kindChips = Array.from(chips.querySelectorAll<HTMLElement>("[data-kind]"));
    const show = (kind: string | null) => {
      if (kind) root.setAttribute("data-kind", kind);
      else root.removeAttribute("data-kind");
    };
    for (const chip of kindChips) {
      const kind = chip.dataset.kind ?? "";
      chip.addEventListener("pointerenter", (e) => {
        if (e.pointerType !== "touch") show(kind);
      });
      chip.addEventListener("pointerleave", (e) => {
        if (e.pointerType !== "touch") show(kindLock);
      });
      chip.addEventListener("click", () => {
        kindLock = kindLock === kind ? null : kind;
        for (const c of kindChips) c.toggleAttribute("data-rp-lock", c.dataset.kind === kindLock);
        show(kindLock);
      });
    }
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
  if (typeof ResizeObserver === "function") {
    let raf = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(refit);
    }).observe(root);
  }
}
