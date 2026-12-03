import { test } from "node:test";
import assert from "node:assert/strict";
import type { Check } from "../../../ingest/checks.js";

// /admin/checks with the two-minute rule: a look that passed over videos under two minutes says
// how many on its line, after the Shorts, and one that passed over none says nothing of it; a video
// whose length YouTube would not give is listed under a heading of its own.

// The page reaches the database's modules when it is imported; nothing here touches a database.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { AdminPage } = await import("./AdminPage.js");

const viewer = { id: "u1", email: "a@b.c", username: "jp", admin: true };
const at = new Date("2026-12-02T15:04:00Z");
const check = (counts: Partial<NonNullable<Check["counts"]>> | null, events: Check["events"] = []): Check => ({
  id: "c1",
  trigger: "scheduled",
  startedAt: at,
  finishedAt: at,
  counts: counts ? { channels: 41, queued: 0, retried: 0, here: 236, shorts: 0, held: 0, failed: 0, events, ...counts } : null,
  events,
  error: null,
});
const render = async (checks: Check[]) =>
  String(await (<AdminPage viewer={viewer} section="checks" note={null} hidden={{ defaults: [] as never, q: "", found: [] }} videos={[]} names={null} checks={{ checks, videos: new Map() }} />).toString());
const lines = (html: string) => [...html.matchAll(/<span class="adm-check-dim">([^<]*)<\/span>/g)].map((m) => m[1]);

test("the count of videos under two minutes follows the Shorts on a look's line", async () => {
  const html = await render([check({ shorts: 3, brief: 2, queued: 2 })]);
  assert.deepEqual(lines(html), ["41 channels · 236 already here · 3 Shorts skipped · 2 under 2 minutes skipped"]);
});

test("the count stands alone when no Shorts were skipped, and its words do not change with it", async () => {
  const html = await render([check({ brief: 1 })]);
  assert.deepEqual(lines(html), ["41 channels · 236 already here · 1 under 2 minutes skipped"]);
});

test("a look that passed over none, or was made before the rule, says nothing of it", async () => {
  const html = await render([check({ shorts: 1, brief: 0 }), check({ shorts: 2 })]);
  assert.deepEqual(lines(html), ["41 channels · 236 already here · 1 Short skipped", "41 channels · 236 already here · 2 Shorts skipped"]);
});

test("a look with only short videos skipped still reads Nothing new and does not open", async () => {
  const html = await render([check({ brief: 4 })]);
  assert.match(html, /<span class="adm-check-sum">Nothing new<\/span>/);
  assert.ok(!html.includes("<details>"), "nothing to open");
});

test("a video whose length was not known is listed under its own heading, after the Shorts one", async () => {
  const events: Check["events"] = [
    { what: "unsure", channel: "Fireship", videoId: "aaaaaaaaaaa", title: "Maybe a Short" },
    { what: "unknown", channel: "Matt Wolfe", videoId: "v3v3v3v3v3v", title: "Something big is coming Thursday" },
  ];
  const html = await render([check({ shorts: 1 }, events)]);
  const heads = [...html.matchAll(/<h4>([^<]*)<\/h4>/g)].map((m) => m[1]);
  assert.deepEqual(heads, ["Left for the next check (YouTube would not say whether it is a Short)", "Left for the next check (YouTube would not say how long it is)"]);
  assert.match(html, /<span class="adm-check-ch">Matt Wolfe<\/span><a href="https:\/\/www\.youtube\.com\/watch\?v=v3v3v3v3v3v" target="_blank" rel="noopener noreferrer">Something big is coming Thursday<\/a><\/li>/);
  // Not counted as skipped: it was left, not passed over.
  assert.ok(!lines(html)[0]!.includes("under 2 minutes"));
});
