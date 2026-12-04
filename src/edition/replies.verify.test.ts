// Verify J048: checks written from the spec's acceptance criteria, not from the build.
import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { config } from "../config.js";
import { stateOf, STALE_MS, GIVE_UP_MS } from "./replies.js";
import { citedBy, costLine } from "./answer.js";
import { notesTold } from "../web/routes/report.js";

test("16: the skill, the watcher and the two reply tools are gone", () => {
  const root = new URL("../../", import.meta.url);
  for (const gone of [".claude/skills/annotate-edition", "scripts/watch-notes.sh", "src/worker/note-reply.ts", "src/worker/review-reply.ts"]) assert.ok(!existsSync(new URL(gone, root)), gone);
});

test("settings: $0.25 a reply, $10 a day, Fable 5.2 as the default, all from config", () => {
  assert.equal(config.REPLY_MOST_USD, Number(process.env.REPLY_MOST_USD ?? 0.25));
  assert.equal(config.REPLY_DAILY_USD, Number(process.env.REPLY_DAILY_USD ?? 10));
  assert.equal(config.REPLY_DEFAULT_MODEL, process.env.REPLY_DEFAULT_MODEL ?? "claude-fable-5-2");
});

test("2 minutes with no answer is given up; a stale writer shows as left waiting", () => {
  const now = Date.now();
  assert.equal(stateOf({ waiting: false, replyState: "failed", replyStartedAt: null }, now), null);
  assert.equal(stateOf({ waiting: true, replyState: "writing", replyStartedAt: new Date(now - 5000) }, now), "writing");
  assert.equal(stateOf({ waiting: true, replyState: "writing", replyStartedAt: new Date(now - STALE_MS - 1000) }, now), "stuck");
  assert.equal(stateOf({ waiting: true, replyState: null, replyStartedAt: null }, now), "stuck");
  assert.equal(stateOf({ waiting: true, replyState: "failed", replyStartedAt: null }, now), "failed");
  assert.equal(stateOf({ waiting: true, replyState: "limit", replyStartedAt: null }, now), "limit");
  assert.equal(GIVE_UP_MS, 120000);
});

test("9, 11: a reader sees no model, cost, fixes or failure; the editor does", () => {
  const notes = [
    { id: "a", where: "lede", quote: "x", waiting: true, state: "failed", turns: [{ who: "editor", text: "hi", fixes: ["teh -> the"] }] },
    { id: "b", where: "lede", quote: "y", waiting: false, state: null, turns: [{ who: "editor", text: "q" }, { who: "ai", text: "r", model: "claude-fable-5-2", costUsd: 0.1 }] },
  ] as never;
  const reader = JSON.stringify(notesTold(notes, null, false));
  assert.ok(!/failed|Fable|\$0\.10|fixes|limit/i.test(reader), reader);
  const editor = JSON.stringify(notesTold(notes, null, true));
  assert.ok(/failed/.test(editor) && /Fable 5\.2/.test(editor) && /\$0\.10/.test(editor) && /teh -> the/.test(editor), editor);
  assert.equal(costLine(0.001), "under $0.01");
});

test("5: the rows a passage's links point to are what it is said to cite", () => {
  const e = { threads: [], tools: [], tips: [], radar: [], lede: "See [a claim](v:abc12345#item-row-1) and [a video](v:zzz99999).", blocks: {} } as never;
  const cited = citedBy(e, "lede");
  assert.ok(cited.videos.includes("abc12345") && cited.videos.includes("zzz99999"));
});
