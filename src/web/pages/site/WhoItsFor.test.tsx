import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { BestMoments } from "./BestMoments.js";
import { definition, PERSONAS, personasOf } from "../../../analysis/personas.js";
import type { BestMoment } from "../../routes/analyses.js";

// The persona chips in the tl;dr box, as the card's acceptance criteria read:
// up to three chips, in the tl;dr box and nowhere else; each a chip, not a
// link, with its persona's definition reachable by pointer, keyboard and tap;
// a video with no personas shows the box exactly as before, with no label and
// no gap; and three of the longest names never break the box.

const source = { id: "s1", kind: "youtube", externalId: "abc123DEF45", url: "https://www.youtube.com/watch?v=abc123DEF45", durationSeconds: 1634, title: "A video", channelName: "A channel" } as unknown as Parameters<typeof BestMoments>[0]["source"];
const best: BestMoment[] = [
  { position: 1, title: "First moment", why: "Why the first one is worth it.", itemId: "i1", section: "argument", name: "a", seconds: 619 },
  { position: 2, title: "Second moment", why: "Why the second one is worth it.", itemId: "i2", section: "tool", name: "b", seconds: 27 },
  { position: 3, title: "Third moment", why: "Why the third one is worth it.", itemId: "i3", section: "term", name: "c", seconds: 273 },
] as BestMoment[];
const line = "you build search or RAG and want faster, cheaper reranking without a dedicated reranker model.";
const byName = (name: string) => PERSONAS.find((p) => p.name === name)!;
const longest = [byName("The new-model early adopter"), byName("The science-curious onlooker"), byName("The self-reliant sysadmin")];

const render = async (props: Partial<Parameters<typeof BestMoments>[0]>) =>
  String(await (<BestMoments best={best} watchIf={line} source={source} playable={true} {...props} />).toString());
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ");
// A chip's words: what it says, its persona's icon (a drawing, not words) set aside.
const chips = (html: string) => [...html.matchAll(/<button[^>]*class="[^"]*who-chip[^"]*"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1]!.replace(/<svg[\s\S]*?<\/svg>/g, "").trim());

test("three personas show as three chips, most fitting first, inside the tl;dr box", async () => {
  const html = await render({ personas: longest });
  assert.deepEqual(chips(html), ["New-model early adopter", "Science-curious onlooker", "Self-reliant sysadmin"]);
  const box = html.match(/<section[^>]*id="best"[\s\S]*<\/section>/)![0];
  assert.equal(chips(box).length, 3, "all three are in the tl;dr box");
});

test("a chip is not a link", async () => {
  const html = await render({ personas: longest });
  const part = html.match(/<ul class="tldr-who">[\s\S]*?<\/ul>/)![0];
  assert.ok(!/<a\b/.test(part), "no link among the chips");
  assert.ok(!/href=/.test(part), "nothing with an address among the chips");
});

test("each chip carries its persona's definition as a tooltip tied to it, for pointer, keyboard and screen readers", async () => {
  const html = await render({ personas: longest });
  for (const p of longest) {
    const def = definition(p);
    const tip = [...html.matchAll(/<span[^>]*class="who-note"[^>]*>([\s\S]*?)<\/span>/g)].find((m) => text(m[1]!).trim() === def);
    assert.ok(tip, `${p.name}'s definition is on the page word for word`);
    const id = tip![0].match(/id="([^"]+)"/)?.[1];
    assert.ok(id, "the note has an id");
    assert.match(tip![0], /role="tooltip"/);
    assert.match(html, new RegExp(`<button[^>]*type="button"[^>]*aria-describedby="${id}"`), "its chip is a focusable button described by it");
  }
});

test("the chips come first in the box, before the line and the moments", async () => {
  const t = text(await render({ personas: longest }));
  const at = (s: string) => t.indexOf(s);
  assert.ok(at("New-model early adopter") >= 0);
  assert.ok(at("New-model early adopter") < at("Only Watch This Video If…"));
  assert.ok(at("Only Watch This Video If…") < at("Best Three Moments"));
});

test("a video given no personas shows the box exactly as it was, with no label and no empty space", async () => {
  const before = await render({});
  for (const personas of [[], personasOf(null), personasOf([])]) {
    const html = await render({ personas });
    assert.equal(html, before, "the same box as without personas");
    assert.ok(!html.includes("who-chip") && !html.includes("tldr-who") && !html.includes("Who It"), "no chips, no list, no label");
  }
});

test("personas alone still make a box: just the chips, no Watch All 3", async () => {
  const html = await render({ best: [], watchIf: null, personas: [byName("The model maker")] });
  assert.deepEqual(chips(html), ["Model maker"]);
  assert.ok(!html.includes("Watch All 3"));
  assert.ok(!html.includes("Best Three Moments") && !html.includes("Only Watch This Video If"));
});

test("the analysis page shows the box when it has only personas", () => {
  const page = readFileSync(new URL("./AnalysisPage.tsx", import.meta.url), "utf8");
  const cond = page.match(/\{\(\(data\.best[\s\S]*?&&\s*\(?\s*<BestMoments/)![0];
  assert.match(cond, /personas/, "personas count toward showing the box");
});

test("three of the longest names wrap as whole chips and a note stays inside a phone's screen", () => {
  const css = readFileSync(new URL("../../../client/best.css", import.meta.url), "utf8");
  const rule = (sel: string, from = css) => from.match(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
  assert.match(rule(".tldr-who"), /flex-wrap:\s*wrap/, "the chip row wraps");
  assert.match(rule(".who-chip"), /white-space:\s*nowrap/, "a name never breaks inside a chip");
  assert.match(rule(".who-note"), /max-width:\s*\d+px/, "a note has a width limit on wide screens");
  const phone = css.slice(css.indexOf("@media (max-width"));
  const phoneNote = rule(".who-note", phone);
  assert.match(phoneNote, /left:\s*0/);
  assert.match(phoneNote, /right:\s*0/);
  assert.match(phoneNote, /max-width:\s*none/);
});

test("persona chips are drawn only by the tl;dr box, and the box only by the analysis page", () => {
  const root = new URL("../../../", import.meta.url).pathname;
  const files: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx?|css)$/.test(f) && !/\.test\.tsx?$/.test(f)) files.push(p);
    }
  };
  walk(root);
  const drawing = files.filter((f) => /who-chip|tldr-who/.test(readFileSync(f, "utf8"))).map((f) => f.slice(root.length)).sort();
  assert.deepEqual(drawing, ["client/best.css", "client/site.ts", "web/pages/site/BestMoments.tsx"]);
  const usingBox = files.filter((f) => /<BestMoments\b/.test(readFileSync(f, "utf8"))).map((f) => f.slice(root.length));
  assert.deepEqual(usingBox, ["web/pages/site/AnalysisPage.tsx"]);
});
