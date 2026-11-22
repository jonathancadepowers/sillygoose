// The timeline's geometry ("ripples"). Pure: no DOM, no I/O. It runs on the
// server to render the markup and again in the browser to hit-test the rings
// and to refit them when the column is some width other than the two
// reference widths.
//
// Every item is one semicircular ring rising from the waterline at its
// moment. Items that share a moment nest as concentric rings, so a busy
// moment is a bigger ripple, and neighbouring moments overlap like ripples
// on water.
//
// Everything is built on one unit u, in whole pixels:
//   ring step  = u     distance between nested rings
//   base ring  = 4u    outer radius of a lone item's ring
//   lattice    = 2u    nest centres sit on multiples of 2u from the column's
//                      left edge, so every foot of every ring lands on a
//                      multiple of u
// Moments closer than one base radius merge into one nest. Two lone ripples
// therefore never cross at less than 60 degrees, and because every foot is on
// the lattice, two rings either share a foot exactly or stand a full step
// apart: there are no near-misses to smudge.

export type TimelineItem = { id: string; section: string; name: string; t: number };

export type LayoutOptions = {
  width: number; // column width in px this layout is exact for
  unitMax: number; // largest and smallest unit u to try
  unitMin: number;
  maxRise: number; // tallest a nest may stand, in px
  unit?: number; // force a unit (testing)
  stroke?: number; // force a stroke width (testing)
};

export type Ring = {
  id: string;
  section: string;
  name: string;
  t: number; // seconds from the start
  time: string; // "0:54"
  moment: number; // index of its nest in Layout.moments
  k: number; // position inside the nest, 0 = innermost
  folded: boolean; // true when the nest was too tall and this ring is counted in its "+N"
  r: number; // outer radius in px (0 when folded)
  x: number; // centre of its nest, px from the left at Layout.width
  z: number; // paint order: small rings over large ones
  delay: number; // entrance delay in ms
};

export type Nest = { x: number; R: number; count: number; folded: number; delay: number };

export type Layout = {
  width: number;
  duration: number;
  unit: number;
  step: number;
  r0: number;
  lattice: number;
  stroke: number;
  // The time axis. Nests need room to stand, so it is inset from the column's
  // edges: t = 0 sits at axisStart px and the last second at axisStart + axisSpan.
  axisStart: number;
  axisSpan: number;
  cap: number;
  rise: number; // height of the tallest nest: the space above the waterline
  rings: Ring[]; // in time order, which is also DOM and tab order
  moments: Nest[];
};

// The strip stands inside a panel (.rp-panel) that spans the page's text
// column, so "the column" throughout this file is the strip itself: the text
// column less the panel's side padding. PANEL_PAD is that padding; the
// stylesheet (src/client/timeline.css) must agree, and a test checks it does.
export const PANEL_PAD = 21;

// Two reference layouts; a media query picks one. Positions are written as
// fractions of the column, so each stays sound at any width and is
// pixel-exact at its own: the 1000px text column of a desktop page, and the
// 350px one of a 390px phone.
export const WIDE: LayoutOptions = { width: 1000 - 2 * PANEL_PAD, unitMax: 10, unitMin: 4, maxRise: 84 };
export const NARROW: LayoutOptions = { width: 350 - 2 * PANEL_PAD, unitMax: 6, unitMin: 3, maxRise: 76 };
export const NARROW_QUERY = "(max-width: 640px)"; // the site's own breakpoint; site.css must agree

// "27:14" or "1:02:05".
export function formatTime(total: number): string {
  const s = Math.max(0, Math.floor(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

type Entry = { it: TimelineItem; i: number; t: number };
type Group = { members: Entry[]; sum: number; x: number; R: number };

export function layoutTimeline(
  items: readonly TimelineItem[],
  durationSeconds: number | null | undefined,
  options: Partial<LayoutOptions> = {},
): Layout {
  const o = { ...WIDE, unit: 0, stroke: 0, ...options };
  const W = Math.max(160, Math.round(o.width));
  const list: Entry[] = (Array.isArray(items) ? items : [])
    .filter((it) => it && Number.isFinite(Number(it.t)))
    .map((it, i) => ({ it, i, t: Math.max(0, Number(it.t)) }));
  list.sort((a, b) => a.t - b.t || a.i - b.i);
  const n = list.length;
  const maxT = n ? list[n - 1]!.t : 0;
  // Be defensive about the duration: it can be missing or slightly short.
  const D =
    typeof durationSeconds === "number" && Number.isFinite(durationSeconds) && durationSeconds > 0
      ? Math.max(durationSeconds, maxT)
      : Math.max(maxT, 1);

  const place = (u: number) => {
    const step = u;
    const r0 = 4 * u;
    const q = 2 * u;
    const sw = o.stroke || (u >= 7 ? 3 : u >= 6 ? 2.5 : u >= 4 ? 2 : 1.5);
    const cap = Math.max(2, Math.floor((o.maxRise - r0) / step) + 1); // most rings one nest may show
    const outer = (count: number) => r0 + (Math.min(count, cap) - 1) * step;
    let insetL = r0;
    let insetR = r0;
    let moments: Group[] = [];
    let span = 0;
    let start = insetL; // where t = 0 sits in the placement that was actually used
    for (let pass = 0; pass < 8; pass++) {
      const cols = Math.max(1, Math.floor((W - insetL - insetR) / q));
      span = cols * q; // the time axis: a whole number of lattice columns
      start = insetL;
      const xOf = (t: number) => insetL + (Math.min(t, D) / D) * span;
      const settle = (m: Group) => {
        m.R = outer(m.members.length);
        m.x = Math.round(m.sum / m.members.length / q) * q;
      };
      moments = list.map((e) => ({ members: [e], sum: xOf(e.t), x: 0, R: 0 }));
      moments.forEach(settle);
      for (;;) {
        // merge the closest pair until all are a base radius apart
        let best = -1;
        let bestD = Infinity;
        for (let i = 0; i + 1 < moments.length; i++) {
          const d = moments[i + 1]!.x - moments[i]!.x;
          if (d < r0 && d < bestD) {
            bestD = d;
            best = i;
          }
        }
        if (best < 0) break;
        const a = moments[best]!;
        const b = moments[best + 1]!;
        a.members = a.members.concat(b.members);
        a.sum += b.sum;
        settle(a);
        moments.splice(best + 1, 1);
        moments.sort((m1, m2) => m1.x - m2.x);
      }
      // A nest hard against an end would leave the column: shorten the time
      // axis on that side instead of sliding the nest off its moment.
      let needL = 0;
      let needR = 0;
      for (const m of moments) {
        needL = Math.max(needL, m.R - m.x);
        needR = Math.max(needR, m.x + m.R - W);
      }
      if (needL <= 0 && needR <= 0) break;
      if (needL > 0) insetL += Math.ceil(needL / q) * q;
      if (needR > 0) insetR += Math.ceil(needR / q) * q;
      if (W - insetL - insetR < q) {
        insetL = insetR = r0;
        pass = 7;
      }
    }
    for (const m of moments) {
      // last resort only: never leave the column
      while (m.x - m.R < 0) m.x += q;
      while (m.x + m.R > W && m.x - q - m.R >= 0) m.x -= q;
    }
    // The strip is always as tall as its tallest allowed nest, whatever it
    // holds, so the panel keeps one height from video to video.
    let rise = Math.max(r0, o.maxRise);
    let folded = 0;
    for (const m of moments) {
      rise = Math.max(rise, m.R);
      folded += Math.max(0, m.members.length - cap);
    }
    return { u, step, r0, q, sw, start, span, cap, moments, rise, folded };
  };

  // The largest unit the data allows: roomy for a handful of items, fine for
  // many, stepping down until no nest has to fold rings into a "+N".
  let u = o.unit || Math.round(Math.min(o.unitMax, Math.max(o.unitMin, 1.33 * Math.sqrt(W / Math.max(n, 1)))));
  let P = place(u);
  while (!o.unit && P.folded > 0 && u > o.unitMin) P = place(--u);

  const placed: (Ring & { i: number })[] = [];
  P.moments.forEach((m, mi) => {
    const shown = Math.min(m.members.length, P.cap);
    m.members.forEach((e, k) => {
      const folded = k >= shown;
      placed.push({
        id: e.it.id,
        section: e.it.section,
        name: String(e.it.name == null ? "" : e.it.name),
        t: e.t,
        time: formatTime(e.t),
        moment: mi,
        k: folded ? shown - 1 : k,
        folded,
        r: folded ? 0 : P.r0 + k * P.step, // outer radius of this ring (0: folded into the "+N")
        x: m.x, // centre of its nest, px from the left at `width`
        z: 0,
        delay: 0,
        i: e.i,
      });
    });
  });
  placed.sort((a, b) => a.t - b.t || a.i - b.i); // time order = DOM order = tab order
  const maxK = placed.reduce((m, r) => Math.max(m, r.k), 0);
  const rings: Ring[] = placed.map(({ i: _original, ...r }, i) => {
    const count = P.moments[r.moment]!.members.length;
    return {
      ...r,
      z: (maxK - r.k) * (n + 1) + i + 1, // small rings paint over large ones
      // entrance: nests left to right, each ring a beat after the one inside it
      delay: Math.round(150 + (r.x / W) * 900 + r.k * Math.min(90, 400 / Math.max(1, count - 1))),
    };
  });

  return {
    width: W,
    duration: D,
    unit: P.u,
    step: P.step,
    r0: P.r0,
    lattice: P.q,
    stroke: P.sw,
    axisStart: P.start,
    axisSpan: P.span,
    cap: P.cap,
    rise: P.rise,
    rings,
    moments: P.moments.map((m) => ({
      x: m.x,
      R: m.R,
      count: m.members.length,
      folded: Math.max(0, m.members.length - P.cap),
      delay: Math.round(150 + (m.x / W) * 900),
    })),
  };
}

// --- pointing -----------------------------------------------------------------

// How strongly the "+N" at the heart of a folded nest claims the pointer. It
// must lose to any ring whose stroke the pointer is on (those score under 4)
// and win in the clear space around its label inside the innermost ring (which
// scores 5 there). At 0 it swallowed the innermost rings entirely.
const FOLD_SCORE = 4;

// Which ring a point selects: the one whose stroke is nearest, within `reach`
// px. A ring is always the nearest thing to any point on its own stroke,
// however many others cross it, so every drawn ring can be reached.
//
//   x      px from the column's left edge
//   y      px above the waterline (negative below it)
//   scale  the real column width over layout.width (1 once refitted)
//   shownFold(moment)  which folded item that nest's "+N" is currently showing
//
// Returns the ring's index, -1 when nothing is within reach, or undefined when
// the point is below the waterline (the caller keeps its current selection).
export function pickRing(
  L: Layout,
  x: number,
  y: number,
  scale: number,
  reach: number,
  shownFold: (moment: number) => number | undefined = () => undefined,
): number | undefined {
  if (y < -3) return undefined;
  const half = L.stroke / 2;
  let best = -1;
  let bestD = reach;
  for (let i = 0; i < L.rings.length; i++) {
    const r = L.rings[i]!;
    const dx = x - r.x * scale;
    let d: number;
    if (r.folded) {
      d = Math.abs(dx) <= 12 && y <= 17 ? FOLD_SCORE : Infinity;
      const shown = shownFold(r.moment);
      if (d !== Infinity && shown !== undefined && shown !== i) d = Infinity;
    } else {
      const rho = r.r - half; // the middle of the stroke
      const h = Math.hypot(dx, Math.max(y, 0));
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

// --- how a layout is written into the markup ---------------------------------
//
// Each ring's centre is written as a fraction of the column and its radius in
// px, as CSS custom properties: one set for the wide layout, one for the
// narrow, and a media query in the stylesheet picks between them. The server
// writes these at render; the browser rewrites them when it refits.

export type CssVars = [name: string, value: string | number][];

// A position as a fraction of the column. The hair added (1/200 px) makes the
// percentage resolve to the whole pixel it stands for at the reference width.
export const frac = (x: number, width: number): number => Number(((x + 0.005) / width).toFixed(7));

export function rootVars(wide: Layout, narrow: Layout): CssVars {
  return [
    ["--rise", `${wide.rise}px`],
    ["--sw", `${wide.stroke}px`],
    ["--u", `${wide.unit}px`],
    // Where the time axis starts and ends, as fractions of the column: the
    // end marks and the 0:00 and length labels are placed from these.
    ["--a0", frac(wide.axisStart, wide.width)],
    ["--a1", frac(wide.axisStart + wide.axisSpan, wide.width)],
    ["--rise-n", `${narrow.rise}px`],
    ["--sw-n", `${narrow.stroke}px`],
    ["--u-n", `${narrow.unit}px`],
    ["--a0-n", frac(narrow.axisStart, narrow.width)],
    ["--a1-n", frac(narrow.axisStart + narrow.axisSpan, narrow.width)],
  ];
}

export function ringVars(wide: Ring, narrow: Ring, W: Layout, N: Layout): CssVars {
  return [
    ["--x", frac(wide.x, W.width)],
    ["--r", `${wide.r}px`],
    ["--z", wide.z],
    ["--d", `${wide.delay}ms`],
    ["--xn", frac(narrow.x, N.width)],
    ["--rn", `${narrow.r}px`],
    ["--zn", narrow.z],
    ["--dn", `${narrow.delay}ms`],
  ];
}

export function nestVars(m: Nest, L: Layout): CssVars {
  return [
    ["--x", frac(m.x, L.width)],
    ["--d", `${m.delay}ms`],
  ];
}

export const cssText = (vars: CssVars): string => vars.map(([k, v]) => `${k}:${v}`).join(";");
