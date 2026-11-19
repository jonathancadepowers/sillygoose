import { test } from "node:test";
import assert from "node:assert/strict";
import { formatTime, frac, layoutTimeline, NARROW, pickRing, rootVars, WIDE, type Layout, type TimelineItem } from "./timeline.js";
import { denseCase as denseFixture, TIMELINE_CASES } from "./timeline.fixtures.js";

const denseCase = () => {
  const c = denseFixture();
  return { items: c.items, duration: c.durationSeconds! };
};

const item = (t: number, section = "tool", id = `i${t}-${section}`): TimelineItem => ({ id, section, name: id, t });

const hero: TimelineItem[] = [23, 54, 54, 74, 86, 112, 137, 142, 164, 195, 217, 235, 275, 365, 580, 620, 783, 894, 987, 1015, 1205, 1308, 1332, 1445, 1475, 1511, 1537, 1604].map(
  (t, i) => item(t, ["tool", "term", "argument", "tip"][i % 4]!, `h${i}`),
);

function assertSound(L: Layout, count: number): void {
  assert.equal(L.rings.length, count, "one ring per item");
  for (let i = 1; i < L.rings.length; i++) assert.ok(L.rings[i]!.t >= L.rings[i - 1]!.t, "rings are in time order");
  for (const r of L.rings) {
    if (r.folded) {
      assert.equal(r.r, 0, "a folded ring has no radius");
      continue;
    }
    assert.ok(r.x - r.r >= 0, `left foot inside the column (x=${r.x}, r=${r.r})`);
    assert.ok(r.x + r.r <= L.width, `right foot inside the column (x=${r.x}, r=${r.r}, width=${L.width})`);
    assert.ok(r.r <= L.rise, "no ring taller than the reported rise");
    assert.equal(r.x % L.lattice, 0, "nest centres sit on the lattice");
    assert.equal(r.r % L.unit, 0, "radii are whole steps");
  }
  for (let i = 1; i < L.moments.length; i++) {
    assert.ok(L.moments[i]!.x - L.moments[i - 1]!.x >= L.r0, "neighbouring nests are at least a base radius apart");
  }
  assert.equal(
    L.moments.reduce((n, m) => n + m.count, 0),
    count,
    "every item belongs to exactly one nest",
  );
}

test("every item gets a ring, in time order, inside the column, on the lattice", () => {
  assertSound(layoutTimeline(hero, 1634, WIDE), hero.length);
  assertSound(layoutTimeline(hero, 1634, NARROW), hero.length);
});

test("the dense case holds at both reference widths without folding", () => {
  const { items, duration } = denseCase();
  for (const opts of [WIDE, NARROW]) {
    const L = layoutTimeline(items, duration, opts);
    assertSound(L, items.length);
    assert.ok(L.rise <= opts.maxRise, `rise ${L.rise} within the cap ${opts.maxRise}`);
    assert.equal(L.rings.filter((r) => r.folded).length, 0, "nothing folded");
  }
});

test("items at the same second nest as concentric rings, earliest innermost", () => {
  const L = layoutTimeline([item(100, "tool", "a"), item(100, "term", "b"), item(100, "tip", "c"), item(900, "tool", "far")], 1000, WIDE);
  const [a, b, c, far] = L.rings;
  assert.deepEqual([a!.id, b!.id, c!.id], ["a", "b", "c"]);
  assert.equal(a!.x, b!.x);
  assert.equal(b!.x, c!.x);
  assert.deepEqual([a!.k, b!.k, c!.k], [0, 1, 2]);
  assert.equal(b!.r - a!.r, L.step);
  assert.equal(c!.r - b!.r, L.step);
  assert.equal(a!.r, L.r0, "the innermost ring is the base ring");
  assert.notEqual(far!.x, a!.x);
  assert.ok(a!.z > c!.z, "inner rings paint over outer ones");
});

test("items hard against either end stay inside the column", () => {
  for (const opts of [WIDE, NARROW]) {
    const L = layoutTimeline([item(0, "tool", "start"), item(0, "term", "start2"), item(600, "tip", "end"), item(600, "tool", "end2"), item(600, "term", "end3")], 600, opts);
    assertSound(L, 5);
  }
});

test("a nest too tall to draw folds the overflow into a count", () => {
  const pile = Array.from({ length: 40 }, (_, i) => item(300, "tool", `p${i}`));
  const L = layoutTimeline(pile, 600, WIDE);
  const shown = L.rings.filter((r) => !r.folded);
  const folded = L.rings.filter((r) => r.folded);
  assert.equal(shown.length + folded.length, 40);
  assert.ok(folded.length > 0, "some rings fold");
  assert.equal(L.moments.length, 1);
  assert.equal(L.moments[0]!.folded, folded.length, "the nest reports how many are folded");
  assert.ok(L.rise <= WIDE.maxRise, "the cap holds");
});

test("it is defensive about bad input", () => {
  assert.equal(layoutTimeline([], 100, WIDE).rings.length, 0);
  assert.equal(layoutTimeline([], null, WIDE).moments.length, 0);
  // Missing, zero and too-short durations fall back to the last timestamp.
  for (const d of [null, undefined, 0, -5, Number.NaN, 30]) {
    const L = layoutTimeline([item(10), item(90)], d as number | null, WIDE);
    assertSound(L, 2);
    assert.ok(L.duration >= 90, `duration ${L.duration} covers the last item`);
  }
  // A timestamp that is not a number is dropped rather than drawn at NaN.
  const L = layoutTimeline([item(10), { id: "bad", section: "tool", name: "bad", t: Number.NaN }, item(-20, "tip")], 100, WIDE);
  assertSound(L, 2);
  assert.ok(L.rings.every((r) => r.t >= 0), "negative timestamps are clamped to the start");
  // One lone item, and a single-second source.
  assertSound(layoutTimeline([item(0)], 1, NARROW), 1);
});

test("the browser can rebuild the server's layout from times alone", () => {
  // The client only knows each ring's kind and time, in DOM (time) order.
  const { items, duration } = denseCase();
  for (const opts of [WIDE, NARROW]) {
    const server = layoutTimeline(items, duration, opts);
    const fromDom = server.rings.map((r, i) => ({ id: String(i), section: r.section, name: "", t: r.t }));
    const client = layoutTimeline(fromDom, server.duration, opts);
    assert.deepEqual(
      client.rings.map((r) => [r.x, r.r, r.k, r.z, r.delay, r.folded, r.moment]),
      server.rings.map((r) => [r.x, r.r, r.k, r.z, r.delay, r.folded, r.moment]),
    );
    assert.deepEqual(client.moments, server.moments);
    assert.equal(client.rise, server.rise);
  }
});

test("a refit at an in-between width stays sound", () => {
  const { items, duration } = denseCase();
  for (const width of [944, 820, 700, 600, 414, 335, 320]) {
    const base = width <= 600 ? NARROW : WIDE;
    assertSound(layoutTimeline(items, duration, { ...base, width }), items.length);
    assertSound(layoutTimeline(hero, 1634, { ...base, width }), hero.length);
  }
});

test("positions written as fractions resolve to the whole pixel they stand for", () => {
  const L = layoutTimeline(hero, 1634, WIDE);
  for (const r of L.rings) assert.equal(Math.floor(frac(r.x, L.width) * L.width), r.x);
});

test("the axis it reports is the axis it used", () => {
  for (const opts of [WIDE, NARROW]) {
    // Lone items at the first and last second sit exactly on the two ends.
    const ends = layoutTimeline([item(0, "tool", "first"), item(1634, "tip", "last")], 1634, opts);
    assert.equal(ends.rings[0]!.x, ends.axisStart, "t = 0 sits at the start of the axis");
    assert.equal(ends.rings[1]!.x, ends.axisStart + ends.axisSpan, "the last second sits at its end");

    // In real and stress data every nest stands within half a lattice step of
    // the mean of its members' true positions on that axis.
    for (const [items, duration] of [[hero, 1634], [denseCase().items, denseCase().duration]] as const) {
      const L = layoutTimeline(items, duration, opts);
      assert.ok(L.axisStart >= 0 && L.axisStart + L.axisSpan <= L.width, "the axis lies inside the column");
      L.moments.forEach((m, mi) => {
        const members = L.rings.filter((r) => r.moment === mi);
        const mean = members.reduce((sum, r) => sum + L.axisStart + (Math.min(r.t, L.duration) / L.duration) * L.axisSpan, 0) / members.length;
        assert.ok(Math.abs(m.x - mean) <= L.lattice / 2 + 1e-9, `nest ${mi} at ${m.x} is on its members' mean ${mean.toFixed(2)}`);
      });
    }
  }
});

test("the axis ends are written into the markup as fractions inside the column", () => {
  const wide = layoutTimeline(hero, 1634, WIDE);
  const narrow = layoutTimeline(hero, 1634, NARROW);
  const vars = new Map(rootVars(wide, narrow));
  for (const [a0, a1, L] of [["--a0", "--a1", wide], ["--a0-n", "--a1-n", narrow]] as const) {
    const start = Number(vars.get(a0));
    const end = Number(vars.get(a1));
    assert.ok(start >= 0 && start < end && end <= 1.0001, `${a0}=${start} ${a1}=${end}`);
    assert.equal(Math.floor(start * L.width), L.axisStart);
    assert.equal(Math.floor(end * L.width), L.axisStart + L.axisSpan);
  }
});

// Points along the middle of a ring's stroke, from near one foot to near the other.
function strokePoints(L: Layout, i: number, count = 19): [x: number, y: number][] {
  const r = L.rings[i]!;
  const rho = r.r - L.stroke / 2;
  return Array.from({ length: count }, (_, k) => {
    const angle = ((8 + (164 * k) / (count - 1)) * Math.PI) / 180;
    return [r.x + rho * Math.cos(angle), rho * Math.sin(angle)] as [number, number];
  });
}

test("every drawn ring can be pointed at somewhere along its stroke", () => {
  const cases: [string, TimelineItem[], number | null][] = [["hero", hero, 1634], ...TIMELINE_CASES().map((c) => [c.key, c.items, c.durationSeconds] as [string, TimelineItem[], number | null])];
  for (const [name, items, duration] of cases) {
    for (const opts of [WIDE, NARROW]) {
      const L = layoutTimeline(items, duration, opts);
      L.rings.forEach((r, i) => {
        if (r.folded) return;
        const hits = strokePoints(L, i).filter(([x, y]) => pickRing(L, x, y, 1, 14) === i).length;
        assert.ok(hits > 0, `${name} at ${opts.width}px: ring ${i} (${r.id}, r=${r.r}) is never selected on its own stroke`);
      });
    }
  }
});

test("the +N of a folded nest does not swallow the rings around it", () => {
  const pile = TIMELINE_CASES().find((c) => c.key === "pile")!;
  for (const opts of [WIDE, NARROW]) {
    const L = layoutTimeline(pile.items, pile.durationSeconds, opts);
    const nest = L.moments.findIndex((m) => m.folded > 0);
    assert.ok(nest >= 0, "the pile case folds");
    const drawn = L.rings.map((r, i) => ({ r, i })).filter(({ r }) => r.moment === nest && !r.folded);
    // The innermost ring was the one swallowed: on a phone it could not be selected at all.
    const inner = drawn.find(({ r }) => r.k === 0)!;
    const innerHits = strokePoints(L, inner.i).filter(([x, y]) => pickRing(L, x, y, 1, 14) === inner.i).length;
    assert.ok(innerHits >= 15, `innermost ring selected at ${innerHits} of 19 stroke points at ${opts.width}px`);
    for (const { i } of drawn) {
      const hits = strokePoints(L, i).filter(([x, y]) => pickRing(L, x, y, 1, 14) === i).length;
      assert.ok(hits >= 15, `ring ${i} selected at ${hits} of 19 stroke points at ${opts.width}px`);
    }
    // The +N itself is still reachable: at the heart of the nest, just above the waterline.
    const cx = L.moments[nest]!.x;
    const atHeart = pickRing(L, cx, 6, 1, 14);
    assert.ok(atHeart !== undefined && atHeart >= 0 && L.rings[atHeart]!.folded, "the heart of the nest selects a folded item");
    // And it shows whichever folded item it has been stepped to.
    const folded = L.rings.map((r, i) => (r.folded && r.moment === nest ? i : -1)).filter((i) => i >= 0);
    assert.equal(pickRing(L, cx, 6, 1, 14, () => folded[3]), folded[3]);
  }
});

test("pointing away from every ring, or below the waterline", () => {
  const L = layoutTimeline(hero, 1634, WIDE);
  assert.equal(pickRing(L, 500, -10, 1, 14), undefined, "below the waterline keeps the current selection");
  const gap = (L.rings[14]!.x + L.rings[15]!.x) / 2; // the long empty stretch after the tip at 6:05
  assert.equal(pickRing(L, 560, 60, 1, 14), -1, "far above everything selects nothing");
  assert.ok(Number.isFinite(gap));
  // Inside a lone ring's dome, away from its stroke, still selects that ring.
  const lone = L.rings.findIndex((r, i) => L.moments[r.moment]!.count === 1 && L.rings.every((o, j) => j === i || Math.abs(o.x - r.x) > o.r + r.r));
  if (lone >= 0) assert.equal(pickRing(L, L.rings[lone]!.x, 8, 1, 14), lone);
});

test("every lab case lays out soundly at both reference widths", () => {
  for (const c of TIMELINE_CASES()) {
    for (const opts of [WIDE, NARROW]) assertSound(layoutTimeline(c.items, c.durationSeconds, opts), c.items.length);
  }
});

test("formatTime", () => {
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(54.9), "0:54");
  assert.equal(formatTime(1634), "27:14");
  assert.equal(formatTime(3725), "1:02:05");
  assert.equal(formatTime(-3), "0:00");
});
