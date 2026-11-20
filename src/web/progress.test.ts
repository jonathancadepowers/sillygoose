import { test } from "node:test";
import assert from "node:assert/strict";
import { progressOf } from "./progress.js";

const NOW = Date.UTC(2026, 10, 20, 12, 0, 0);
const none = { tool: 0, term: 0, argument: 0, tip: 0 };
const base = { status: "queued" as const, error: null, parts: {}, enrichmentStatus: "pending" as const, checkDone: 0, checkTotal: 0, createdAt: new Date(NOW - 5000) };

test("no analysis: nothing to wait for", () => {
  const p = progressOf(null, none, false, NOW);
  assert.equal(p.live, false);
  assert.equal(p.done, true);
});

test("before extraction: finding the video, then reading the transcript", () => {
  assert.equal(progressOf(base, none, false, NOW).text, "Finding the video");
  const p = progressOf({ ...base, status: "fetching_transcript" }, none, true, NOW);
  assert.equal(p.text, "Reading the transcript");
  assert.equal(p.live, true);
  assert.equal(p.pieces.tool, "wait");
  assert.equal(p.elapsed, 5);
});

test("extracting: pieces follow what the job has recorded, and the count is shown", () => {
  const p = progressOf({ ...base, status: "extracting", parts: { summary: "done", tool: "working", term: "done", argument: "working", tip: "working" } }, { tool: 12, term: 5, argument: 1, tip: 0 }, true, NOW);
  assert.equal(p.text, "Finding insights · 18");
  assert.deepEqual(p.pieces, { summary: "done", tool: "working", term: "done", argument: "working", tip: "working" });
  assert.equal(p.live, true);
  assert.equal(p.checking, true);
  assert.equal(p.steps.find((s) => s.label === "Tools")?.note, "12");
});

test("complete with the web check running: still live, and says how far it is", () => {
  const p = progressOf({ ...base, status: "complete", parts: { sweep: "done" }, enrichmentStatus: "running", checkDone: 7, checkTotal: 29 }, { tool: 20, term: 5, argument: 3, tip: 1 }, true, NOW);
  assert.equal(p.text, "Checking facts and links · 7 of 29");
  assert.equal(p.live, true);
  assert.equal(p.done, false);
  assert.equal(p.pieces.tool, "done");
});

test("everything finished: done, not live", () => {
  const p = progressOf({ ...base, status: "complete", parts: { sweep: "done" }, enrichmentStatus: "complete" }, { tool: 1, term: 0, argument: 0, tip: 0 }, true, NOW);
  assert.equal(p.done, true);
  assert.equal(p.live, false);
  assert.equal(p.checking, false);
  assert.equal(p.text, "Done");
});

test("an old analysis whose web check never ran is not waited for", () => {
  const old = { ...base, status: "complete" as const, parts: {}, createdAt: new Date(NOW - 3 * 3600 * 1000) };
  const p = progressOf(old, { tool: 3, term: 0, argument: 0, tip: 0 }, true, NOW);
  assert.equal(p.live, false);
  assert.equal(p.checking, false);
  assert.equal(p.done, true);
});

test("a failed analysis says why, and is watched briefly in case the queue retries it", () => {
  const p = progressOf({ ...base, status: "failed", error: "This video has no captions." }, none, true, NOW);
  assert.equal(p.failed, "This video has no captions.");
  assert.equal(p.text, "Could not finish");
  assert.equal(p.live, true);
  const later = progressOf({ ...base, status: "failed", error: "x", createdAt: new Date(NOW - 10 * 60 * 1000) }, none, true, NOW);
  assert.equal(later.live, false);
});
