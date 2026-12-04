import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The release-date chip in the row under a video's title: the day the video came out on YouTube,
// in UTC, straight after the channel chip and before the counts; information only; absent when
// the date is unknown; part of the chips' stamp so a live page gains it without a reload.

process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { Chips, partVersions, publishedDay } = await import("./AnalysisPage.js");
type Data = Parameters<typeof Chips>[0];

const progress = { live: false, pieces: {} } as unknown as Data["progress"];
const make = (published: Date | null, over: { channel?: string | null; status?: string; counts?: Partial<Data["counts"]> } = {}): Data =>
  ({
    source: {
      id: "s1",
      kind: "youtube",
      externalId: "abc123DEF45",
      url: "https://www.youtube.com/watch?v=abc123DEF45",
      channelName: over.channel === undefined ? "The AI Advantage" : over.channel,
      metadata: { channel: { id: "UCabcdefghijklmnopqrstuv" } },
      durationSeconds: 996,
      publishedAt: published,
    },
    analysis: { status: over.status ?? "complete" },
    counts: { tool: 7, term: 5, argument: 13, ...over.counts },
    moments: [],
    mentions: [],
    costUsd: null,
    progress,
    marks: null,
    v: "x",
  }) as unknown as Data;
const render = (d: Data) => String((<Chips {...d} />).toString());
const items = (html: string) => [...html.matchAll(/<li class="([^"]*)"/g)].map((m) => m[1]!);
const dateChip = (html: string) => html.match(/<li class="chip chip-date"[\s\S]*?<\/li>/)?.[0] ?? null;

test("shows the release day as short month, day and four-digit year", () => {
  const html = render(make(new Date("2026-11-19T12:00:00Z")));
  assert.match(dateChip(html)!, /<time datetime="2026-11-19">Nov 19, 2026<\/time>/);
});

test("the day is the one in UTC, whatever the server's time zone", () => {
  assert.equal(publishedDay(new Date("2026-11-19T23:30:00Z")), "Nov 19, 2026");
  assert.equal(publishedDay(new Date("2026-11-20T00:30:00Z")), "Nov 20, 2026");
  assert.equal(publishedDay(new Date("2027-01-01T00:00:00Z")), "Jan 1, 2027");
  assert.match(dateChip(render(make(new Date("2026-11-19T23:30:00Z"))))!, /datetime="2026-11-19">Nov 19, 2026</);
  assert.match(dateChip(render(make(new Date("2026-11-20T00:30:00Z"))))!, /datetime="2026-11-20">Nov 20, 2026</);
});

test("it sits straight after the channel chip with Subscribe, before the counts", () => {
  const classes = items(render(make(new Date("2026-11-19T12:00:00Z"))));
  assert.deepEqual(classes.slice(0, 5), ["chip-pair", "chip chip-date", "chip chip-blue", "chip chip-orange", "chip chip-green"]);
});

test("with no channel name it is the first chip", () => {
  const classes = items(render(make(new Date("2026-11-19T12:00:00Z"), { channel: null })));
  assert.equal(classes[0], "chip chip-date");
});

test("it is information only: no link, no button, a hover tip, and screen readers hear Published first", () => {
  const chip = dateChip(render(make(new Date("2026-11-19T12:00:00Z"))))!;
  assert.ok(!/<(a|button)\b/.test(chip), "nothing to press");
  assert.ok(!/tabindex|role=/.test(chip), "not a tab stop");
  assert.match(chip, /data-tip="When the video was published on YouTube\."/);
  assert.match(chip, /<span class="sr-only">Published <\/span><time/);
  assert.equal(chip.replace(/<[^>]+>/g, ""), "Published Nov 19, 2026");
});

test("with no release date there is no chip and the other chips are as they were", () => {
  const without = render(make(null));
  assert.equal(dateChip(without), null);
  assert.ok(!without.includes("chip-date"));
  assert.deepEqual(items(without).slice(0, 4), ["chip-pair", "chip chip-blue", "chip chip-orange", "chip chip-green"]);
  // An unusable date is treated as unknown.
  assert.equal(dateChip(render(make(new Date("not a date")))), null);
});

test("it is there while the analysis is in progress and after it failed", () => {
  for (const status of ["running", "failed", "complete"]) {
    const html = render(make(new Date("2026-12-04T16:49:55Z"), { status, counts: { tool: 0, term: 0, argument: 0 } }));
    assert.match(dateChip(html) ?? "", /Dec 4, 2026/, status);
    assert.equal(items(html)[1], "chip chip-date", status);
  }
});

test("the chips' stamp changes when the date becomes known, so a page open during the analysis swaps the row in", () => {
  const before = partVersions(make(null, { status: "running" })).chips;
  const after = partVersions(make(new Date("2026-12-04T16:49:55Z"), { status: "running" })).chips;
  assert.notEqual(before, after);
  // The same date gives the same stamp; another day a different one.
  assert.equal(after, partVersions(make(new Date("2026-12-04T01:00:00Z"), { status: "running" })).chips);
  assert.notEqual(after, partVersions(make(new Date("2026-12-05T01:00:00Z"), { status: "running" })).chips);
});

test("the style gives it the quiet tone and an arrow pointer, and nothing presses it", () => {
  const css = readFileSync(new URL("../../../client/site.css", import.meta.url), "utf8");
  assert.match(css, /\.chip-date \{[^}]*background-color: var\(--chip-plain\)[^}]*cursor: default/);
  // The outline on hover is only for a chip with a link in it; the date chip has none.
  assert.ok(!/\.chip-date[^{]*:hover/.test(css));
});
