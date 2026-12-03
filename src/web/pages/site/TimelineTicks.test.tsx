import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Timeline } from "./Timeline.js";
import { TIMELINE_CASES } from "../../../shared/timeline.fixtures.js";
import type { Moment } from "../../routes/analyses.js";

// Under the waterline, from the card's acceptance criteria: no black tick
// under a cluster, none down to a lit ripple's caption, and no mark at 0:00 or
// at the video's length. The ruler, the labels, the "+N" counts, the chapters
// and the room under the line stay exactly as they were.

const source = { kind: "youtube", externalId: "jzja7354xyz", url: "https://www.youtube.com/watch?v=jzja7354xyz", durationSeconds: 3726 };
const moments: Moment[] = [
  { id: "a", section: "tool", name: "Databricks", seconds: 40 },
  { id: "b", section: "tool", name: "Spark", seconds: 40 },
  { id: "c", section: "term", name: "AGI", seconds: 1400 },
  { id: "d", section: "argument", name: "Stay private as long as you can.", seconds: 2400 },
  { id: "e", section: "argument", name: "Write the eval first", seconds: 3700 },
];
const chapters = [
  { seconds: 0, title: "Ali Ghodsi joins the show" },
  { seconds: 1324, title: "Live Demo" },
  { seconds: 2305, title: "Databricks IPO" },
];

const render = async (props: Parameters<typeof Timeline>[0]) => String(await (<Timeline {...props} />).toString());
// What is drawn inside each of the two layouts' drop rows (wide, then narrow).
const drops = (html: string) => [...html.matchAll(/<div class="rp-drops rp-drops-[wn]" aria-hidden="true">([\s\S]*?)<\/div>/g)].map((m) => m[1]!);

const css = readFileSync(fileURLToPath(new URL("../../../client/timeline.css", import.meta.url)), "utf8");
const rule = (selector: string) => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = css.match(new RegExp(`(^|\\n)${esc}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `the stylesheet has a rule for ${selector}`);
  return m![2]!;
};
const prop = (body: string, name: string) => body.match(new RegExp(`(^|[\\s;])${name}\\s*:\\s*([^;]+);`))?.[2]?.trim();
// Every selector in the stylesheet, one per entry.
const selectors = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1]!.split(",").map((s) => s.trim()));

test("criteria 1, 2 and 10: no tick is drawn under any cluster, in either layout, finished or still being made", async () => {
  for (const props of [
    { source, moments },
    { source, moments, chapters, playable: true },
    { source, moments, live: true, still: true, v: "x" },
    { source, moments: [], live: true, still: true, v: "x" },
  ]) {
    const html = await render(props);
    const rows = drops(html);
    assert.equal(rows.length, 2, "one drop row for each layout");
    for (const row of rows) assert.ok(!row.includes("<i"), `nothing but "+N" counts under the waterline: ${row}`);
  }
  assert.ok(!selectors.some((s) => /\.rp-drops i\b/.test(s)), "the stylesheet draws no ticks");
  assert.ok(!/@keyframes rp-drop-in/.test(css), "the ticks' entrance went with them");
});

test("criterion 3: a lit ripple's caption has no tick down to it, and sits where it did", async () => {
  const html = await render({ source, moments, chapters, playable: true });
  assert.ok(!html.includes("rp-stem"), "no tick is drawn to the caption");
  assert.ok(!selectors.some((s) => s.includes("rp-stem")), "the stylesheet draws no tick to the caption");
  assert.equal(prop(rule(".rp-cap"), "top"), "calc(var(--_rise) + 12px)", "the caption is where it was");
  // The caption still shows when a ripple is lit or focused, and goes on Escape.
  assert.ok(selectors.includes(".rp-item[data-on] .rp-cap"));
  assert.ok(selectors.includes(".rp:not([data-on]) .rp-ring:focus-visible ~ .rp-cap"));
  assert.ok(selectors.includes(".rp[data-quiet] .rp-ring:focus-visible ~ .rp-cap"));
});

test("criterion 4: nothing is drawn at 0:00 or at the video's length", () => {
  assert.ok(!selectors.some((s) => /^\.rp(\.[\w-]+|:not\([^)]*\))*::(before|after)$/.test(s)), "the strip itself draws no end marks");
});

test("criterion 5: the grey ruler is unchanged", () => {
  const ruler = rule(".rp-base::after");
  assert.equal(prop(ruler, "left"), "0");
  assert.equal(prop(ruler, "right"), "0");
  assert.equal(prop(ruler, "height"), "3px");
  assert.equal(prop(ruler, "background-image"), "linear-gradient(to right, #c6c1b6 1px, transparent 1px)");
  assert.equal(prop(ruler, "background-size"), "calc(var(--_u) * 2) 100%");
  assert.equal(prop(ruler, "background-position"), "calc(var(--_u) * 2) 0");
});

test("criterion 6: the 0:00 and length labels keep their places, and still step aside for a caption", async () => {
  const ends = rule(".rp-ends");
  assert.equal(prop(ends, "left"), "calc(100% * var(--_a0) + 5px)");
  assert.equal(prop(ends, "right"), "calc(100% * (1 - var(--_a1)) + 4px)");
  assert.equal(prop(ends, "top"), "calc(var(--_rise) + 12px)");
  assert.ok(selectors.includes(".rp[data-on] .rp-ends"), "a lit ripple's caption takes their place");
  const html = await render({ source, moments });
  assert.match(html, /<div class="rp-ends" aria-hidden="true"><span>0:00<\/span><span>1:02:06<\/span><\/div>/);
});

test("criterion 7: a cluster too tall to draw still shows its +N count, in both layouts", async () => {
  const pile = TIMELINE_CASES().find((c) => c.key === "pile")!;
  const html = await render({ source: { ...source, durationSeconds: pile.durationSeconds }, moments: pile.items.map((i) => ({ id: i.id, section: "tool", name: i.name, seconds: i.t })) });
  for (const row of drops(html)) assert.match(row, /^(<b class="rp-more" style="--x:[0-9.]+">\+\d+<\/b>)+$/);
  const more = rule(".rp-more");
  assert.equal(prop(more, "left"), "calc(100% * var(--x))");
  assert.equal(prop(more, "top"), "calc(var(--_rise) - 13px)");
});

test("criteria 9 and 11: the waterline is a thin ink line across the strip, and the strip keeps its height", () => {
  const base = rule(".rp-base");
  assert.equal(prop(base, "background"), "var(--ink)");
  assert.equal(prop(base, "height"), "1px");
  assert.equal(prop(rule(".rp"), "height"), "calc(var(--_rise) + 1px + var(--below))");
  assert.equal(prop(rule(".rp"), "--below"), "28px");
  assert.match(css, /\.rp \{[^}]*--below: 44px;/, "a phone keeps its room for a two-line caption");
  assert.match(css, /\.rp:has\(\.rp-chs\) \{ --below: 60px; \}/, "and a strip with chapters its room for three");
});
