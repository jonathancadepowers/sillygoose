import { test } from "node:test";
import assert from "node:assert/strict";
import { progressOf, secondsLeft } from "./progress.js";

const NOW = Date.UTC(2026, 10, 20, 12, 0, 0);
const none = { tool: 0, term: 0, argument: 0 };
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
  const p = progressOf({ ...base, status: "extracting", parts: { summary: "done", tool: "working", term: "done", argument: "working" } }, { tool: 12, term: 5, argument: 1 }, true, NOW);
  assert.equal(p.text, "Finding insights · 18");
  assert.deepEqual(p.pieces, { summary: "done", tool: "working", term: "done", argument: "working" });
  assert.equal(p.live, true);
  assert.equal(p.checking, true);
  assert.equal(p.steps.find((s) => s.label === "Tools")?.note, "12");
});

test("complete with the web check running: still live, and says how far it is", () => {
  const p = progressOf({ ...base, status: "complete", parts: { sweep: "done" }, enrichmentStatus: "running", checkDone: 7, checkTotal: 29 }, { tool: 20, term: 5, argument: 3 }, true, NOW);
  assert.equal(p.text, "Finding links · 7 of 29");
  assert.equal(p.live, true);
  assert.equal(p.done, false);
  assert.equal(p.pieces.tool, "done");
});

test("the link count is of the tools on the page, not of the lookups run", () => {
  const p = progressOf({ ...base, status: "complete", parts: { sweep: "done" }, enrichmentStatus: "running", checkDone: 0, checkTotal: 1 }, { tool: 18, term: 5, argument: 3 }, true, NOW, { done: 17, total: 18 });
  assert.equal(p.text, "Finding links · 17 of 18");
  assert.equal(p.steps.at(-1)?.note, "17 of 18");
});


test("everything finished: done, not live", () => {
  const p = progressOf({ ...base, status: "complete", parts: { sweep: "done" }, enrichmentStatus: "complete" }, { tool: 1, term: 0, argument: 0 }, true, NOW);
  assert.equal(p.done, true);
  assert.equal(p.live, false);
  assert.equal(p.checking, false);
  assert.equal(p.text, "Done");
});

test("an old analysis whose web check never ran is not waited for", () => {
  const old = { ...base, status: "complete" as const, parts: {}, createdAt: new Date(NOW - 3 * 3600 * 1000) };
  const p = progressOf(old, { tool: 3, term: 0, argument: 0 }, true, NOW);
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

test("time left: a usual figure at first, then the pace actually seen", () => {
  // Nothing looked up yet, insights still coming: the usual 15 lookups at the
  // usual pace would take 38 seconds, the rest of the finding 39, so 39.
  assert.equal(secondsLeft({ elapsed: 6, finding: true, checking: true, checkDone: 0, checkTotal: 4 }), 39);
  // With more lookups known than usual, they set the figure.
  assert.equal(secondsLeft({ elapsed: 6, finding: true, checking: true, checkDone: 0, checkTotal: 30 }), 75);
  // Twenty of forty done in a hundred seconds: about as long again.
  assert.equal(secondsLeft({ elapsed: 105, finding: false, checking: true, checkDone: 20, checkTotal: 40 }), 100);
  // Never less than a few seconds while something is running.
  assert.equal(secondsLeft({ elapsed: 200, finding: false, checking: true, checkDone: 40, checkTotal: 40 }), 3);
});

test("time left is given only while the analysis is running", () => {
  const running = progressOf({ ...base, status: "complete", parts: { sweep: "done" }, enrichmentStatus: "running", checkDone: 7, checkTotal: 29 }, none, true, NOW);
  assert.ok(running.remaining != null && running.remaining > 0);
  const over = progressOf({ ...base, status: "complete", parts: { sweep: "done" }, enrichmentStatus: "complete" }, none, true, NOW);
  assert.equal(over.remaining, null);
  assert.equal(progressOf({ ...base, status: "failed", error: "x" }, none, true, NOW).remaining, null);
});
