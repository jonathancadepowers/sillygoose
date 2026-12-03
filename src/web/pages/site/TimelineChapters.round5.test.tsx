import { test } from "node:test";
import assert from "node:assert/strict";
import { partVersions, type PageData } from "./AnalysisPage.js";
import { Timeline } from "./Timeline.js";
import type { Moment } from "../../routes/analyses.js";

// Chapters on a live analysis page, from criteria 6, 9 and 10: the timeline is
// redrawn when its chapters arrive (the page swaps a part in when its stamp
// changes), a video without chapters draws exactly as before, and nothing in
// the chapters' markup says whose they are.

const source = { id: "s1", kind: "youtube", externalId: "L7hEflQAQeg", url: "https://www.youtube.com/watch?v=L7hEflQAQeg", durationSeconds: 943, embeddable: true, channelName: "UiPath", metadata: {}, title: "A video" };
const moments: Moment[] = [
  { id: "m1", section: "tool", name: "Maestro", seconds: 25 },
  { id: "m2", section: "term", name: "Reranking", seconds: 462 },
  { id: "m3", section: "argument", name: "Keep it deterministic", seconds: 879 },
];
const chapters = [
  { seconds: 0, title: "Introduction" },
  { seconds: 76, title: "Deterministic automation and focused decisions" },
  { seconds: 462, title: "Reranking and hill climbing" },
];
const page = (over: { chapters?: typeof chapters | null; status?: string; live?: boolean }): PageData =>
  ({
    source,
    analysis: { status: over.status ?? "extracting", chapters: over.chapters ?? null, summary: "A summary." },
    counts: { tool: 1, term: 1, argument: 1 },
    moments: moments.map((m) => ({ ...m, novice: "", context: null, link: null, search: null, tags: [] })),
    hiddenItems: [],
    modelItems: [],
    mentions: [],
    costUsd: null,
    progress: { live: over.live ?? true, pieces: { summary: "done", tool: "working", term: "working", argument: "working" } },
  }) as unknown as PageData;

const draw = async (props: Partial<Parameters<typeof Timeline>[0]>) => String(await (<Timeline source={source as never} moments={moments} live still v="x" {...props} />).toString());

test("a live page's timeline changes its stamp when the chapters arrive, so it is redrawn without a reload", () => {
  const before = partVersions(page({ chapters: null })).timeline;
  const after = partVersions(page({ chapters })).timeline;
  assert.notEqual(before, "gone");
  assert.notEqual(before, after);
  // Nothing else on the page is redrawn for them.
  const a = partVersions(page({ chapters: null }));
  const b = partVersions(page({ chapters }));
  for (const part of ["chips", "summary", "tools", "terms", "takes"] as const) assert.equal(a[part], b[part], `${part} is left alone`);
});

test("the stamp is steady while the chapters stay the same", () => {
  assert.equal(partVersions(page({ chapters })).timeline, partVersions(page({ chapters: chapters.map((c) => ({ ...c })) })).timeline);
});

test("the live copy of the timeline draws the chapters once they are there, and none before", async () => {
  const without = await draw({ chapters: null, playable: true });
  assert.equal((without.match(/class="rp-ch"/g) ?? []).length, 0);
  const withThem = await draw({ chapters, playable: true });
  assert.equal((withThem.match(/class="rp-ch"/g) ?? []).length, 3);
  assert.match(withThem, /aria-label="Chapter 3, 7:42 to 15:43: Reranking and hill climbing"/);
});

test("no chapters, an empty list and a missing list all draw the strip exactly as before", async () => {
  const plain = await draw({});
  assert.equal(await draw({ chapters: null }), plain);
  assert.equal(await draw({ chapters: [] }), plain);
  assert.equal(await draw({ chapters: null, playable: true }), plain, "being playable changes nothing without chapters");
});

test("a maker's chapters and ours are drawn alike: nothing says where they came from", async () => {
  const html = await draw({ chapters, playable: true });
  const part = html.match(/<ol class="rp-chs">[\s\S]*?<\/ol>/)![0].toLowerCase();
  for (const word of ["youtube's", "maker", "creator", "generated", "silly goose", "our own", "model", "automatic", "source"]) assert.ok(!part.includes(word), `no "${word}"`);
});
