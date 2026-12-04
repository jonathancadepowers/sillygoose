import { test } from "node:test";
import assert from "node:assert/strict";
import { BestMoments } from "./BestMoments.js";
import { PERSONAS } from "../../../analysis/personas.js";

// Verify J045: acceptance criteria 1-3, 6, 8, 10, 11 as a reader of the page sees them.
const source = { id: "s1", kind: "youtube", externalId: "abc123DEF45", url: "https://www.youtube.com/watch?v=abc123DEF45", durationSeconds: 100, title: "V", channelName: "C" } as unknown as Parameters<typeof BestMoments>[0]["source"];
const render = async (personas: typeof PERSONAS[number][]) =>
  String(await (<BestMoments best={[]} watchIf="you test." source={source} playable={true} personas={personas as never} />).toString());
const chipHtml = (html: string) => [...html.matchAll(/<button[^>]*who-chip[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1]!);

test("twelve personas, twelve different icons, each before the name, aria-hidden", async () => {
  assert.equal(PERSONAS.length, 12);
  const drawings = new Set<string>();
  for (const p of PERSONAS) {
    const [c] = chipHtml(await render([p]));
    assert.ok(c!.startsWith("<svg"), `${p.id} icon first`);
    assert.match(c!, /aria-hidden="true"/);
    drawings.add(c!.match(/<svg[\s\S]*?<\/svg>/)![0]);
  }
  assert.equal(drawings.size, 12);
});

test("same persona, same icon on two renders; note has no icon; no personas, no section", async () => {
  const p = PERSONAS[3]!;
  assert.equal(chipHtml(await render([p]))[0], chipHtml(await render([p, PERSONAS[0]!]))[0]);
  const html = await render([p]);
  const note = html.match(/<span class="who-note"[\s\S]*?<\/span>/)![0];
  assert.ok(!note.includes("<svg"));
  assert.ok(!(await render([])).includes("who-chip"));
});
