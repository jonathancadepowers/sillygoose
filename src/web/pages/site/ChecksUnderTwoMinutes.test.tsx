import { test } from "node:test";
import assert from "node:assert/strict";
import { AdminPage } from "./AdminPage.js";
import type { Check, VideoNow } from "../../../ingest/checks.js";
import type { CheckEvent } from "../../../db/schema.js";

// Each check's grey line at /admin/checks says how many videos were passed over for being under two
// minutes, after the Shorts count; a check that passed over none says nothing of it. A video whose
// length YouTube would not give is listed under its own heading when the check is opened.

const viewer = { id: "u1", email: "jp@example.com", username: "jp", admin: true };
let n = 0;
const check = (counts: Partial<NonNullable<Check["counts"]>> | null, events: CheckEvent[] = []): Check => {
  n++;
  const startedAt = new Date(Date.UTC(2026, 11, 2, 15 - n, 4));
  return {
    id: `c${n}`,
    trigger: "scheduled",
    startedAt,
    finishedAt: startedAt,
    counts: counts && { channels: 41, queued: 0, retried: 0, here: 236, shorts: 0, held: 0, failed: 0, events, ...counts },
    events,
    error: null,
  };
};
const render = async (checks: Check[], videos = new Map<string, VideoNow>()) =>
  String(await (<AdminPage viewer={viewer} section="checks" note={null} hidden={{ defaults: {} as never, q: "", found: [] }} videos={[]} names={null} checks={{ checks, videos }} />).toString());
// Only the list of checks, not the page around it (whose menus are <details> too).
const list = (html: string) => html.slice(html.indexOf('<ol class="adm-checks">'), html.indexOf("</ol>", html.indexOf('<ol class="adm-checks">')));
const lines = (html: string) => [...html.matchAll(/<span class="adm-check-dim">([^<]*)<\/span>/g)].map((m) => m[1]!.replace(/&#39;/g, "'"));

test("the count follows the Shorts count, joined the same way", async () => {
  const html = await render([check({ shorts: 3, brief: 2, queued: 2 })]);
  assert.deepEqual(lines(html), ["41 channels · 236 already here · 3 Shorts skipped · 2 under 2 minutes skipped"]);
});

test("the count shows on its own when no Shorts were skipped, and its words do not change for one", async () => {
  const html = await render([check({ brief: 1 })]);
  assert.deepEqual(lines(html), ["41 channels · 236 already here · 1 under 2 minutes skipped"]);
});

test("a check that passed over none says nothing of it", async () => {
  const html = await render([check({ shorts: 1, brief: 0 }), check({}), check({ brief: undefined })]);
  assert.deepEqual(lines(html), ["41 channels · 236 already here · 1 Short skipped", "41 channels · 236 already here", "41 channels · 236 already here"]);
  assert.doesNotMatch(html, /under 2 minutes/);
});

test("a check with nothing but skipped videos reads Nothing new and does not open", async () => {
  const html = list(await render([check({ shorts: 2, brief: 4 })]));
  assert.match(html, /Nothing new/);
  assert.doesNotMatch(html, /<details/);
});

test("skipped short videos are not listed one by one", async () => {
  const html = list(await render([check({ brief: 2, queued: 1 }, [{ what: "queued", channel: "Fireship", videoId: "aaaaaaaaaaa", title: "A long talk" }])]));
  assert.match(html, /A long talk/);
  assert.equal([...html.matchAll(/<h4>/g)].length, 1);
});

test("a video whose length is not known is listed under its own heading, with no status", async () => {
  const events: CheckEvent[] = [
    { what: "queued", channel: "Fireship", videoId: "aaaaaaaaaaa", title: "The model that reads your whole repo" },
    { what: "unknown", channel: "Matt Wolfe", videoId: "bbbbbbbbbbb", title: "Something big is coming Thursday" },
  ];
  const videos = new Map<string, VideoNow>([
    ["aaaaaaaaaaa", { publicId: "p1", status: "complete", error: null }],
    ["bbbbbbbbbbb", { publicId: "p2", status: "queued", error: null }],
  ]);
  const html = list(await render([check({ queued: 1, brief: 2 }, events)], videos));
  assert.match(html, /<details/);
  assert.match(html, /<h4>Left for the next check \(YouTube would not say how long it is\)<\/h4>/);
  const part = html.slice(html.indexOf("Left for the next check (YouTube would not say how long it is)"));
  assert.match(part, /Matt Wolfe/);
  assert.match(part, /Something big is coming Thursday/);
  assert.doesNotMatch(part.slice(0, part.indexOf("</ul>")), /adm-check-now/);
  // It was left, not skipped: the count is of the short ones only.
  assert.deepEqual(lines(html), ["41 channels · 236 already here · 2 under 2 minutes skipped"]);
});
