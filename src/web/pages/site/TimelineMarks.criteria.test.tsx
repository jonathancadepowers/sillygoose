import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Timeline } from "./Timeline.js";
import { frac, layoutTimeline, NARROW, WIDE } from "../../../shared/timeline.js";
import type { Moment } from "../../routes/analyses.js";

// The Timeline draws no black tick under its clusters, none down to a lit
// caption, and no end mark at 0:00 or at the video's length; the ruler, the
// two labels, the "+N" counts, the chapters and the strip's height stay.

const source = { kind: "youtube", externalId: "abc123DEF45", url: "https://www.youtube.com/watch?v=abc123DEF45", durationSeconds: 1800 };
const sections: Moment["section"][] = ["tool", "term", "argument"];
const spread: Moment[] = Array.from({ length: 14 }, (_, i) => ({ id: `s${i}`, section: sections[i % 4]!, name: `Spread ${i}`, seconds: 40 + i * 120 }));
// Forty insights on one moment: too tall a nest to draw in full at either width.
const piled: Moment[] = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, section: sections[i % 4]!, name: `Piled ${i}`, seconds: 600 }));
const chapters = [
  { seconds: 0, title: "Opening" },
  { seconds: 400, title: "Middle" },
  { seconds: 1200, title: "Close" },
];

const render = async (props: Parameters<typeof Timeline>[0]) => String(await (<Timeline {...props} />).toString());
const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]!);
const css = readFileSync(new URL("../../../client/timeline.css", import.meta.url), "utf8");
const client = readFileSync(new URL("../../../client/timeline.ts", import.meta.url), "utf8");
// Every rule body whose selector list mentions `sel`, comments stripped.
const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
const rules = (sel: RegExp) => [...bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => sel.test(m[1]!)).map((m) => m[2]!.replace(/\s+/g, " ").trim());

test("1, 2, 10: no tick element is drawn under any cluster, finished, with chapters, or while being made", async () => {
  for (const props of [
    { source, moments: spread },
    { source, moments: [...spread, ...piled] },
    { source, moments: spread, chapters },
    { source, moments: spread, live: true, still: true, v: "3" },
    { source, moments: [], live: true, still: true, v: "0" },
  ]) {
    const html = await render(props);
    const drops = all(html, /<div class="rp-drops rp-drops-[wn]" aria-hidden="true">([\s\S]*?)<\/div>/g);
    assert.equal(drops.length, 2, "one drops layer per width is still there, for the counts");
    for (const d of drops) assert.ok(!/<i[\s>]/.test(d), "no tick inside the drops layer");
    const marks = all(html, /<i( [^>]*)?>/g).filter((a) => !/class="rp-ch-(bar|play)"/.test(a ?? ""));
    assert.deepEqual(marks, [], "no <i> in the strip but the chapters' own bars and play marks");
  }
  // Nothing in the stylesheet or the script draws one either.
  assert.equal(rules(/\.rp-drops(-[wn])? i\b/).length, 0, "no style for a tick");
  assert.ok(!/@keyframes rp-drop-in/.test(bare), "the ticks' entrance is gone with them");
  assert.ok(!/createElement\("i"\)/.test(client), "the browser does not add ticks when it relays the strip");
});

test("3: a lit ripple has no tick down to its caption, and its caption sits where it did", async () => {
  const html = await render({ source, moments: spread });
  assert.ok(!html.includes("rp-stem"), "no stem element in the markup");
  assert.equal(all(html, /(<span class="rp-cap" aria-hidden="true">)/g).length, spread.length, "every ripple still has its caption");
  assert.equal(rules(/rp-stem/).length, 0, "no style for a stem");
  assert.ok(!client.includes("rp-stem"));
  const cap = rules(/^\s*\.rp-cap\s*$/);
  assert.equal(cap.length, 1);
  assert.match(cap[0]!, /top: calc\(var\(--_rise\) \+ 12px\);/);
  assert.match(cap[0]!, /left: 0; right: 0;/);
  // Lit, pointed at (without script) or focused: the caption shows.
  assert.ok(bare.includes(".rp-item[data-on] .rp-cap"));
  assert.ok(bare.includes(".rp:not([data-on]) .rp-ring:focus-visible ~ .rp-cap"));
  assert.ok(bare.includes(".rp[data-quiet] .rp-ring:focus-visible ~ .rp-cap { opacity: 0; }"), "Escape still puts it away");
});

test("4: nothing is drawn at 0:00 or at the video's length", () => {
  assert.equal(rules(/\.rp(-still)?::(before|after)/).length, 0, "the strip itself has no ::before or ::after");
  assert.ok(!/\.rp::(before|after)/.test(bare));
});

test("5: the grey ruler runs the full width with the same spacing and colour", async () => {
  const ruler = rules(/^\s*\.rp-base::after\s*$/);
  assert.equal(ruler.length, 1);
  for (const decl of [
    'content: "";',
    "left: 0; right: 0; top: 1px;",
    "height: 3px;",
    "background-image: linear-gradient(to right, #c6c1b6 1px, transparent 1px);",
    "background-size: calc(var(--_u) * 2) 100%;",
    "background-position: calc(var(--_u) * 2) 0;",
  ])
    assert.ok(ruler[0]!.includes(decl), `ruler keeps ${decl}`);
  const html = await render({ source, moments: spread });
  assert.equal(all(html, /(<div class="rp-base" aria-hidden="true"><\/div>)/g).length, 1);
});

test("6: the two labels are shown where they were, and step aside for a caption", async () => {
  const html = await render({ source, moments: spread });
  assert.match(html, /<div class="rp-ends" aria-hidden="true"><span>0:00<\/span><span>30:00<\/span><\/div>/);
  const ends = rules(/^\s*\.rp-ends\s*$/);
  assert.equal(ends.length, 1);
  assert.ok(ends[0]!.includes("left: calc(100% * var(--_a0) + 5px);"));
  assert.ok(ends[0]!.includes("right: calc(100% * (1 - var(--_a1)) + 4px);"));
  assert.ok(ends[0]!.includes("top: calc(var(--_rise) + 12px);"));
  assert.ok(bare.includes(".rp-ends span:last-child { margin-right: -0.09em; }"));
  assert.ok(bare.includes(".rp[data-on] .rp-ends, .rp:has(.rp-ring:focus-visible) .rp-ends { opacity: 0; }"));
  assert.ok(bare.includes(".rp[data-chap] .rp-ends { opacity: 0; }"));
});

test("7: a nest too tall to draw keeps its \"+N\", in the same place, at both widths", async () => {
  const moments = [...spread, ...piled];
  const html = await render({ source, moments });
  const items = moments.map((m) => ({ id: m.id, section: m.section, name: m.name, t: m.seconds }));
  for (const [variant, opts] of [["w", WIDE], ["n", NARROW]] as const) {
    const L = layoutTimeline(items, source.durationSeconds, opts);
    const want = L.moments.filter((m) => m.folded > 0).map((m) => `--x:${frac(m.x, L.width)}|+${m.folded}`);
    assert.ok(want.length > 0, `the fixture folds at width ${variant}`);
    const layer = new RegExp(`<div class="rp-drops rp-drops-${variant}" aria-hidden="true">([\\s\\S]*?)</div>`).exec(html)![1]!;
    const got = [...layer.matchAll(/<b class="rp-more" style="([^"]+)">\+(\d+)<\/b>/g)].map((m) => `${m[1]}|+${m[2]}`);
    assert.deepEqual(got, want);
  }
  const more = rules(/^\s*\.rp-more\s*$/);
  assert.equal(more.length, 1);
  assert.ok(more[0]!.includes("left: calc(100% * var(--x));"));
  assert.ok(more[0]!.includes("top: calc(var(--_rise) - 13px);"));
  assert.ok(more[0]!.includes("transform: translateX(-50%);"));
  // The browser's relayout still writes a "+N" for every folded nest.
  assert.match(client, /className = "rp-more"/);
  assert.match(client, /textContent = `\+\$\{m\.folded\}`/);
});

test("8: chapters keep their thick line, gaps, captions and dimming", async () => {
  const html = await render({ source, moments: spread, chapters });
  assert.equal(all(html, /(class="rp-ch-bar")/g).length, chapters.length);
  const bar = rules(/^\s*\.rp-ch-bar\s*$/);
  assert.equal(bar.length, 1);
  for (const decl of ["left: 3px; right: 0;", "top: 0;", "height: 3px;", "background: var(--ink);"]) assert.ok(bar[0]!.includes(decl), decl);
  assert.ok(bare.includes(".rp-ch-item:first-child .rp-ch-bar { left: 0; }"));
  assert.ok(bare.includes(".rp[data-chap] .rp-ch-bar { background: #c6c1b6; }"));
  assert.ok(bare.includes(".rp-ch-item[data-on] .rp-ch-bar { background: var(--ink); top: -1px; height: 5px; }"));
  assert.ok(bare.includes(".rp[data-chap] .rp-item[data-out] .rp-ring:not(:focus-visible) { opacity: 0.2; }"));
  assert.ok(bare.includes(".rp-ch-item[data-on] .rp-ch-cap { opacity: 1; }"));
});

test("9: without chapters the waterline is a thin black line across the full width", async () => {
  const html = await render({ source, moments: spread });
  assert.ok(!html.includes("rp-ch"));
  const base = rules(/^\s*\.rp-base\s*$/);
  assert.equal(base.length, 1);
  for (const decl of ["left: 0; right: 0;", "top: var(--_rise);", "height: 1px;", "background: var(--ink);"]) assert.ok(base[0]!.includes(decl), decl);
});

test("11: the strip keeps its height and the room under the waterline", () => {
  const rp = rules(/^\s*\.rp\s*$/).filter((r) => r.includes("height:"));
  assert.equal(rp.length, 1, "one rule sets the strip's height");
  assert.ok(rp[0]!.includes("--below: 28px;"));
  assert.ok(rp[0]!.includes("height: calc(var(--_rise) + 1px + var(--below));"));
  assert.match(bare, /@media \(max-width: 640px\) \{[^}]*\}\s*\.rp \{[^}]*--below: 44px;/);
});
