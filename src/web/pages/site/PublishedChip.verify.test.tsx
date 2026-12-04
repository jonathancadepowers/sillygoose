import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { Chips, partVersions, type PageData } from "./AnalysisPage.js";

// Verify J052: the acceptance criteria for the release-date chip, as a reader of the chip row meets them.
type Over = { publishedAt?: Date | null; channelName?: string | null; status?: string; createdAt?: Date; counts?: { tool: number; term: number; argument: number } };
const page = (o: Over = {}): PageData =>
  ({
    source: {
      id: "s1",
      kind: "youtube",
      externalId: "abc123DEF45",
      url: "https://www.youtube.com/watch?v=abc123DEF45",
      title: "A video",
      channelName: o.channelName === undefined ? "Some Channel" : o.channelName,
      channelId: "UC123",
      durationSeconds: 600,
      metadata: { channel: { id: "UCabcdefghij0123456789" } },
      publishedAt: o.publishedAt === undefined ? new Date("2026-11-19T15:00:00Z") : o.publishedAt,
      createdAt: o.createdAt ?? new Date("2026-12-02T10:00:00Z"),
    },
    analysis: { status: o.status ?? "complete", createdAt: o.createdAt ?? new Date("2026-12-02T10:00:00Z"), completedAt: new Date("2026-12-02T10:01:00Z") },
    counts: o.counts ?? { tool: 7, term: 5, argument: 13 },
    marks: null,
    moments: [],
    mentions: [],
    progress: { live: false, pieces: { summary: "done", tool: "done", term: "done", argument: "done" } },
  }) as unknown as PageData;
const row = async (o: Over = {}) => String(await (<Chips {...page(o)} v="v1" />).toString());
// The row's top-level items, in order.
const items = (html: string) => [...html.matchAll(/<li[^>]*>[\s\S]*?<\/li>/g)].map((m) => m[0]);
const dateChip = (html: string) => items(html).filter((li) => /class="[^"]*chip-date/.test(li));
// What a person reads (the sr-only word included), tags stripped.
const text = (html: string) => html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const seen = (li: string) => text(li.replace(/<span class="sr-only">[\s\S]*?<\/span>/g, ""));

test("1: a known release date shows as short month, day and four-digit year", async () => {
  const chips = dateChip(await row({ publishedAt: new Date("2026-11-19T15:00:00Z") }));
  assert.equal(chips.length, 1);
  assert.equal(seen(chips[0]!), "Nov 19, 2026");
  assert.equal(seen(dateChip(await row({ publishedAt: new Date("2017-10-04T12:00:00Z") }))[0]!), "Oct 4, 2017");
});

test("2: the chip gives the release day, not the day the analysis was made", async () => {
  const html = await row({ publishedAt: new Date("2026-03-08T12:00:00Z"), createdAt: new Date("2026-12-02T10:00:00Z") });
  assert.equal(seen(dateChip(html)[0]!), "Mar 8, 2026");
  assert.ok(!text(html).includes("Dec 2"));
});

test("3: the day is the UTC day, whatever the server's time zone", async () => {
  assert.equal(seen(dateChip(await row({ publishedAt: new Date("2026-11-19T23:30:00Z") }))[0]!), "Nov 19, 2026");
  assert.equal(seen(dateChip(await row({ publishedAt: new Date("2026-11-20T00:30:00Z") }))[0]!), "Nov 20, 2026");
  // The same two, drawn by a server far east and far west of UTC.
  const script = `
    import { Chips } from "./src/web/pages/site/AnalysisPage.tsx";
    const draw = async (iso) => String(await Chips({ source: { id: "s", kind: "youtube", channelName: "C", metadata: {}, publishedAt: new Date(iso) }, analysis: { status: "complete" }, counts: { tool: 1, term: 1, argument: 1 }, marks: null, v: "v" }).toString());
    const day = (html) => /<time[^>]*>([^<]*)</.exec(html)[1];
    console.log(day(await draw("2026-11-19T23:30:00Z")) + "|" + day(await draw("2026-11-20T00:30:00Z")));
  `;
  for (const TZ of ["Pacific/Kiritimati", "Pacific/Pago_Pago", "America/Chicago"]) {
    const out = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { env: { ...process.env, TZ }, encoding: "utf8" }).trim();
    assert.equal(out, "Nov 19, 2026|Nov 20, 2026", TZ);
  }
});

test("4: it comes straight after the channel and Subscribe, before the counts; first when there is no channel", async () => {
  const withChannel = items(await row());
  assert.match(withChannel[0]!, /chip-pair/);
  assert.match(withChannel[0]!, /Subscribe/);
  assert.match(withChannel[1]!, /chip-date/);
  assert.match(withChannel[2]!, /href="#tools"/);
  const without = items(await row({ channelName: null }));
  assert.match(without[0]!, /chip-date/);
  assert.match(without[1]!, /href="#tools"/);
});

test("5: no link, no button, not a tab stop; a tip that names YouTube; a screen reader hears Published first", async () => {
  const [chip] = dateChip(await row());
  assert.ok(!/<a[\s>]|<button|tabindex|role="button"|href=/.test(chip!));
  const tip = /data-tip="([^"]*)"/.exec(chip!)?.[1] ?? "";
  assert.match(tip, /published/i);
  assert.match(tip, /YouTube/);
  assert.ok(text(chip!).startsWith("Published "), text(chip!));
  assert.equal(text(chip!), "Published Nov 19, 2026");
});

test("6: no release date, no chip, and every other chip exactly as it is with one", async () => {
  const withDate = items(await row());
  const without = items(await row({ publishedAt: null }));
  assert.equal(dateChip(without.join("")).length, 0);
  assert.ok(!text(without.join("")).includes("Published"));
  assert.deepEqual(without, withDate.filter((li) => !/chip-date/.test(li)));
  // A date that is not a date draws nothing either.
  assert.equal(dateChip(await row({ publishedAt: new Date("nonsense") })).length, 0);
});

test("7: the chip row's stamp changes when the date becomes known, so an open page swaps it in", () => {
  const before = partVersions(page({ publishedAt: null, status: "extracting", counts: { tool: 0, term: 0, argument: 0 } }));
  const after = partVersions(page({ publishedAt: new Date("2026-11-19T15:00:00Z"), status: "extracting", counts: { tool: 0, term: 0, argument: 0 } }));
  assert.notEqual(before.chips, after.chips);
  // Only the chip row is redrawn for it.
  assert.equal(before.summary, after.summary);
  // The same day at another hour is the same row.
  assert.equal(after.chips, partVersions(page({ publishedAt: new Date("2026-11-19T20:00:00Z"), status: "extracting", counts: { tool: 0, term: 0, argument: 0 } })).chips);
});

test("8: the chip is there while the analysis is in progress and after it failed", async () => {
  for (const status of ["queued", "fetching_transcript", "extracting", "enriching", "failed", "complete"]) {
    const chips = dateChip(await row({ status, counts: { tool: 0, term: 0, argument: 0 } }));
    assert.equal(chips.length, 1, status);
    assert.equal(seen(chips[0]!), "Nov 19, 2026", status);
  }
});
