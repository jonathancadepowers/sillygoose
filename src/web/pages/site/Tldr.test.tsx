import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BestMoments } from "./BestMoments.js";
import { tidyWatchIf } from "../../../analysis/watchIf.js";
import type { BestMoment } from "../../routes/analyses.js";

// The tl;dr box as the spec for it reads: a "tl;dr" header; "Only Watch This
// Video If…" and its line, then "Best Three Moments" and the three cards; only
// the part that exists when one is missing; and the line larger than the
// cards' reasons on wide screens and phones.

const source = { id: "s1", kind: "youtube", externalId: "abc123DEF45", url: "https://www.youtube.com/watch?v=abc123DEF45", durationSeconds: 1634, title: "A video", channelName: "A channel" } as unknown as Parameters<typeof BestMoments>[0]["source"];
const best: BestMoment[] = [
  { position: 1, title: "First moment", why: "Why the first one is worth it.", itemId: "i1", section: "argument", name: "a", seconds: 619 },
  { position: 2, title: "Second moment", why: "Why the second one is worth it.", itemId: "i2", section: "tool", name: "b", seconds: 27 },
  { position: 3, title: "Third moment", why: "Why the third one is worth it.", itemId: "i3", section: "term", name: "c", seconds: 273 },
] as BestMoment[];
const line = "you build search or RAG and want faster, cheaper reranking without a dedicated reranker model.";

const render = async (props: Partial<Parameters<typeof BestMoments>[0]>) =>
  String(await (<BestMoments best={best} watchIf={line} source={source} playable={true} {...props} />).toString());
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("the box's header reads tl;dr, not Best Three Moments", async () => {
  const html = await render({});
  const h2 = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => m[1]!.trim());
  assert.deepEqual(h2, ["tl;dr"]);
  const summary = html.match(/<summary[\s\S]*?<\/summary>/)![0];
  assert.ok(!text(summary).includes("Best Three Moments"), "Best Three Moments is not in the header");
});

test("the line and its label come first, then the moments' label, then the three cards", async () => {
  const t = text(await render({}));
  const at = (s: string) => t.indexOf(s);
  for (const s of ["Only Watch This Video If…", line, "Best Three Moments", "First moment", "Second moment", "Third moment"]) assert.ok(at(s) >= 0, `${s} is shown`);
  assert.ok(at("Only Watch This Video If…") < at(line));
  assert.ok(at(line) < at("Best Three Moments"));
  assert.ok(at("Best Three Moments") < at("First moment"));
  assert.ok(at("First moment") < at("Second moment") && at("Second moment") < at("Third moment"));
});

test("the box starts open and folds from its header", async () => {
  const html = await render({});
  assert.match(html, /<details[^>]*\bopen\b[^>]*>\s*<summary/);
});

test("each card keeps its number, kind, play-at-timestamp link, title and why", async () => {
  const html = await render({});
  const links = [...html.matchAll(/<a[^>]*class="chip chip-time best-at"[^>]*>/g)].map((m) => m[0]);
  assert.equal(links.length, 3);
  assert.ok(links[0]!.includes('href="https://www.youtube.com/watch?v=abc123DEF45&amp;t=619s"'), links[0]);
  assert.deepEqual(links.map((l) => l.match(/data-t="(\d+)"/)?.[1]), ["619", "27", "273"]);
  assert.deepEqual([...html.matchAll(/class="best-n">(\d)</g)].map((m) => m[1]), ["1", "2", "3"]);
  const t = text(html);
  for (const s of ["Tip", "Tool", "Term", "10:19", "0:27", "4:33", "Why the first one is worth it."]) assert.ok(t.includes(s), `${s} is shown`);
  assert.match(html, /class="best-watch"[\s\S]*Watch All 3/);
});

test("moments without a line: just the moments, no empty Only Watch part", async () => {
  const html = await render({ watchIf: null });
  assert.ok(!html.includes("Only Watch This Video If"));
  assert.ok(!html.includes("tldr-if"));
  assert.ok(text(html).includes("Best Three Moments") && html.includes("Watch All 3"));
  assert.equal([...html.matchAll(/class="best-one"/g)].length, 3);
});

test("a line without moments: just the line, no empty moments part and no Watch All 3", async () => {
  const html = await render({ best: [] });
  assert.ok(text(html).includes(line));
  assert.ok(!text(html).includes("Best Three Moments"));
  assert.ok(!html.includes("best-list") && !html.includes("best-one"));
  assert.ok(!html.includes("Watch All 3"));
});

test("the line is larger than the cards' why, on wide screens and on phones", () => {
  const css = readFileSync(new URL("../../../client/best.css", import.meta.url), "utf8");
  const size = (block: string, sel: string) => {
    const m = block.match(new RegExp(`\\${sel}\\s*\\{[^}]*font-size:\\s*([\\d.]+)px`));
    return m ? Number(m[1]) : null;
  };
  const phoneAt = css.indexOf("@media (max-width: 760px)");
  assert.ok(phoneAt > 0, "there is a phone rule");
  const wide = css.slice(0, phoneAt);
  const phone = css.slice(phoneAt);
  const lineWide = size(wide, ".tldr-if")!;
  const whyWide = size(wide, ".best-why")!;
  const linePhone = size(phone, ".tldr-if") ?? lineWide;
  const whyPhone = size(phone, ".best-why") ?? whyWide;
  assert.ok(lineWide >= whyWide * 1.3, `wide: line ${lineWide}px vs why ${whyWide}px`);
  assert.ok(linePhone >= whyPhone * 1.3, `phone: line ${linePhone}px vs why ${whyPhone}px`);
});

test("the line as kept starts with you, has no exclamation marks and never repeats the label", () => {
  assert.equal(tidyWatchIf("Only watch this video if… You run vLLM in production!"), "you run vLLM in production.");
  assert.equal(tidyWatchIf("you build agents and want them cheaper"), "you build agents and want them cheaper.");
  assert.ok(!tidyWatchIf("you want this! Really!")!.includes("!"));
  assert.equal(tidyWatchIf("This video is great for everyone."), null);
  assert.equal(tidyWatchIf(""), null);
});
