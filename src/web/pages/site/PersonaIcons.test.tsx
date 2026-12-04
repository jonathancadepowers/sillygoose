import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BestMoments } from "./BestMoments.js";
import { PERSONA_ICON_IDS } from "./PersonaIcons.js";
import { chipName, definition, PERSONAS, personasOf } from "../../../analysis/personas.js";
import type { BestMoment } from "../../routes/analyses.js";

// Each persona's icon in its chip under "Who It's For", as the card's
// acceptance criteria read: an icon in every chip, before the name; one for
// each of the twelve personas, no two alike; the same persona the same icon on
// every video, including videos analysed before the icons (their personas are
// only ids); three different icons on a video with three; line drawings in the
// chip's ink at the page's chip-icon size and weight; hidden from screen
// readers; nothing in the note; and the chips' words, order and count as before.

const source = { id: "s1", kind: "youtube", externalId: "abc123DEF45", url: "https://www.youtube.com/watch?v=abc123DEF45", durationSeconds: 1634, title: "A video", channelName: "A channel" } as unknown as Parameters<typeof BestMoments>[0]["source"];
const best: BestMoment[] = [
  { position: 1, title: "First moment", why: "Why the first one is worth it.", itemId: "i1", section: "argument", name: "a", seconds: 619 },
] as BestMoment[];
const render = async (props: Partial<Parameters<typeof BestMoments>[0]>) =>
  String(await (<BestMoments best={best} watchIf="you want a line." source={source} playable={true} {...props} />).toString());

type Chip = { button: string; inner: string; icon: string | null; words: string; note: string };
const chipsOf = (html: string): Chip[] =>
  [...html.matchAll(/<li><button([^>]*class="[^"]*who-chip[^"]*"[^>]*)>([\s\S]*?)<\/button><span class="who-note"[^>]*>([\s\S]*?)<\/span><\/li>/g)].map((m) => {
    const inner = m[2]!;
    const icon = inner.match(/<svg[\s\S]*?<\/svg>/)?.[0] ?? null;
    return { button: m[1]!, inner, icon, words: inner.replace(/<svg[\s\S]*?<\/svg>/g, "").trim(), note: m[3]! };
  });
// An icon's drawing: what is inside its wrapper.
const drawingOf = (icon: string) => icon.replace(/^<svg[^>]*><g[^>]*>/, "").replace(/<\/g><\/svg>$/, "");

test("every chip shows an icon inside the chip, before the persona's name", async () => {
  const html = await render({ personas: personasOf(["hands-on-developer", "agent-builder", "engineering-lead"]) });
  const chips = chipsOf(html);
  assert.equal(chips.length, 3);
  for (const c of chips) {
    assert.ok(c.icon, `${c.words} has an icon`);
    assert.ok(c.inner.trim().startsWith("<svg"), `${c.words}: the icon comes first, before the name`);
  }
});

test("each of the twelve personas has an icon, and no two are drawn alike", async () => {
  assert.deepEqual([...PERSONA_ICON_IDS].sort(), PERSONAS.map((p) => p.id).sort(), "an icon for exactly the twelve personas");
  const drawings = new Map<string, string>();
  for (const p of PERSONAS) {
    const [chip] = chipsOf(await render({ personas: [p] }));
    assert.ok(chip?.icon, `${p.name} has an icon`);
    drawings.set(p.id, drawingOf(chip!.icon!));
  }
  assert.equal(new Set(drawings.values()).size, 12, "twelve different drawings");
  for (const d of drawings.values()) assert.ok(d.length > 0, "each has a drawing");
});

test("the same persona shows the same icon on two different videos, wherever it comes in the row", async () => {
  const one = chipsOf(await render({ personas: personasOf(["market-watcher", "business-leader"]) }));
  const two = chipsOf(await render({ personas: personasOf(["long-view-thinker", "business-leader", "market-watcher"]) }));
  const iconOf = (chips: Chip[], words: string) => chips.find((c) => c.words === words)!.icon;
  assert.equal(iconOf(one, "Market watcher"), iconOf(two, "Market watcher"));
  assert.equal(iconOf(one, "Business leader"), iconOf(two, "Business leader"));
});

test("a video with three persona chips shows three different icons", async () => {
  const chips = chipsOf(await render({ personas: personasOf(["new-model-early-adopter", "science-curious-onlooker", "self-reliant-sysadmin"]) }));
  assert.equal(chips.length, 3);
  assert.equal(new Set(chips.map((c) => c.icon)).size, 3);
});

test("an icon is a line drawing in the chip's ink, at the page's chip-icon size and weight", async () => {
  const page = readFileSync(new URL("./AnalysisPage.tsx", import.meta.url), "utf8");
  // The page's existing chip icons: the robot, the magnifying glass, the chain link.
  const existing = [...page.matchAll(/<svg class="chip-icon" viewBox="0 0 24 24" aria-hidden="true">\s*<g fill="none" stroke="currentColor" stroke-width="([\d.]+)" stroke-linecap="round" stroke-linejoin="round">/g)].map((m) => Number(m[1]));
  assert.ok(existing.length >= 3, "the page's chip icons are there to compare with");
  for (const p of PERSONAS) {
    const [chip] = chipsOf(await render({ personas: [p] }));
    const icon = chip!.icon!;
    assert.match(icon, /^<svg class="chip-icon" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="([\d.]+)" stroke-linecap="round" stroke-linejoin="round">/, p.name);
    const weight = Number(icon.match(/stroke-width="([\d.]+)"/)![1]);
    assert.ok(weight >= Math.min(...existing) && weight <= Math.max(...existing), `${p.name}: weight ${weight} within the page's chip icons'`);
    assert.ok(!/fill="(?!none)[^"]*"/.test(icon), `${p.name}: outline only, nothing filled`);
    assert.ok(!/(?:stroke|fill|color)="#/.test(icon), `${p.name}: no colour of its own`);
  }
  const site = readFileSync(new URL("../../../client/site.css", import.meta.url), "utf8");
  assert.match(site, /\.chip-icon\s*\{[^}]*width:\s*14px;[^}]*height:\s*14px/, "shown at 14px, as the page's other chip icons");
  const css = readFileSync(new URL("../../../client/best.css", import.meta.url), "utf8");
  assert.match(css, /\.who-chip\s*\{[^}]*gap:\s*6px/, "6px between the icon and the name");
  assert.match(css, /\.who-chip\s*\{[^}]*height:\s*28px/, "the chip keeps its height on a wide screen");
  assert.match(css.slice(css.indexOf("@media (max-width: 760px)")), /\.who-chip\s*\{[^}]*height:\s*32px/, "and on a phone");
  const iconRules = [...css.matchAll(/\.who-chip \.chip-icon\s*\{([^}]*)\}/g)].map((m) => m[1]!).join(" ");
  assert.ok(!/cursor|pointer-events|width|height/.test(iconRules), "the icon has no cursor or size of its own");
});

test("a screen reader hears the persona's name and its note, nothing for the icon", async () => {
  const chips = chipsOf(await render({ personas: personasOf(["video-creator", "everyday-power-user"]) }));
  for (const c of chips) {
    assert.match(c.icon!, /^<svg[^>]*aria-hidden="true"/, "the icon is hidden from screen readers");
    assert.ok(!/<title|aria-label|role=|tabindex|<a\b|href=/.test(c.icon!), "no name, role, focus, tooltip or link of its own");
    assert.ok(!/aria-label/.test(c.button), "the chip's name is its words, not a label");
    assert.match(c.button, /aria-describedby="who-[^"]+"/, "and it is described by its note");
  }
  assert.deepEqual(chips.map((c) => c.words), ["Video creator", "Everyday power user"]);
});

test("the note that opens from a chip holds no icon: words only, as before", async () => {
  const ps = personasOf(["new-model-early-adopter", "model-maker", "self-reliant-sysadmin"]);
  const chips = chipsOf(await render({ personas: ps }));
  ps.forEach((p, i) => {
    assert.ok(!/<svg|<img/.test(chips[i]!.note), `${p.name}: no icon in the note`);
    assert.equal(chips[i]!.note.replace(/&#39;/g, "'"), definition(p), `${p.name}: the note's words as before`);
  });
});

test("a video analysed before the icons, whose personas are stored as ids, shows them without analysing again", async () => {
  // What an analysis keeps is its persona ids, in its chosen order; the page
  // turns them into chips when it is drawn (personasOf), so the icon comes
  // with the persona, not with the analysis.
  const stored = ["engineering-lead", "hands-on-developer"];
  const chips = chipsOf(await render({ personas: personasOf(stored) }));
  assert.deepEqual(chips.map((c) => c.words), stored.map((id) => chipName(PERSONAS.find((p) => p.id === id)!)));
  for (const c of chips) assert.ok(c.icon, `${c.words} has its icon`);
  const route = readFileSync(new URL("../../routes/analyses.ts", import.meta.url), "utf8");
  assert.match(route, /personasOf\(analysis\.personas\)/, "the page builds its chips from the stored ids");
});

test("a video with no personas still shows no Who It's For part, and no icon", async () => {
  for (const personas of [[], personasOf(null), personasOf([])]) {
    const html = await render({ personas });
    assert.ok(!html.includes("Who It") && !html.includes("tldr-who"));
    assert.ok(!/<svg class="chip-icon"/.test(html), "no persona icon anywhere in the box");
  }
});

test("the chips' words, order, count and colour are as before", async () => {
  const ids = ["new-model-early-adopter", "science-curious-onlooker", "self-reliant-sysadmin", "model-maker"];
  const chips = chipsOf(await render({ personas: personasOf(ids) }));
  assert.deepEqual(chips.map((c) => c.words), ["New-model early adopter", "Science-curious onlooker", "Self-reliant sysadmin"], "three at most, in the order kept, each its name");
  for (const c of chips) assert.match(c.button, /class="chip chip-yellow who-chip"/, "still yellow");
});
