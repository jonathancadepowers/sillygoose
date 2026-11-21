import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReplay, replayClock, replayFailure, runTimes } from "./replay.js";

const NOW = 1_800_000_000_000;

test("the address says whether to replay, how fast, and whether to fail", () => {
  assert.equal(parseReplay({}, "page", NOW), null);
  assert.deepEqual(parseReplay({ replay: "" }, "page", NOW), { value: "1", speed: 1, fail: false, from: "page", t0: NOW });
  assert.equal(parseReplay({ replay: "4" }, "page", NOW)?.speed, 4);
  assert.equal(parseReplay({ replay: "9999" }, "page", NOW)?.speed, 20);
  assert.equal(parseReplay({ replay: "fail" }, "page", NOW)?.fail, true);
  // A start time from the address is kept; one in the future is not believed.
  assert.equal(parseReplay({ replay: "", t0: String(NOW - 5000) }, "page", NOW)?.t0, NOW - 5000);
  assert.equal(parseReplay({ replay: "", t0: String(NOW + 5000) }, "page", NOW)?.t0, NOW);
});

const rows = [
  { id: "a", section: "tool" as const, position: 0, foundAt: 6000, checkedAt: 30000 },
  { id: "b", section: "tool" as const, position: 1, foundAt: 7000, checkedAt: 1000 }, // known from an earlier video
  { id: "c", section: "term" as const, position: 0, foundAt: 9000, checkedAt: null },
];

test("a recorded run is played at its own pace", () => {
  const t = runTimes({ marks: { title: 900, extracting: 4200, summary: 8000, tool: 15000 }, completeAt: 20000, endAt: 90000, rows, mentionAt: [50000, null] });
  assert.equal(t.recorded, true);
  assert.equal(t.extracting, 4200);
  assert.equal(t.found.get("a"), 6000);
  assert.equal(t.checked.get("a"), 30000);
  assert.equal(t.checked.get("b"), 7000); // shown with its link at once
  assert.equal(t.checked.get("c"), 90000); // no time kept: at the end
  assert.equal(t.done.tool, 15000);
  assert.equal(t.done.term, 20000);
  assert.deepEqual(t.mentions, [50000, 90000]);
  assert.equal(t.end, 90000);
});

test("a run with nothing recorded gets a typical pace, in order", () => {
  const t = runTimes({ marks: null, completeAt: null, endAt: null, rows: rows.map((r) => ({ ...r, foundAt: null })), mentionAt: [] });
  assert.equal(t.recorded, false);
  assert.ok(t.found.get("a")! < t.found.get("b")!);
  for (const r of rows) assert.ok(t.checked.get(r.id)! > t.found.get(r.id)! && t.checked.get(r.id)! < t.end);
  assert.ok(t.end > t.sweep && t.sweep > t.complete);
});

test("a take or tip waits for nothing: it is finished the moment it is found", () => {
  const take = { id: "d", section: "argument" as const, position: 0, foundAt: null, checkedAt: null };
  const t = runTimes({ marks: null, completeAt: null, endAt: null, rows: [...rows.map((r) => ({ ...r, foundAt: null })), take], mentionAt: [] });
  assert.equal(t.checked.get("d"), t.found.get("d"));
});

test("the clock starts where the page would, and runs at the chosen speed", () => {
  const t = runTimes({ marks: { extracting: 4000 }, completeAt: 20000, endAt: 90000, rows, mentionAt: [] });
  const replay = parseReplay({ replay: "4", t0: String(NOW - 2000) }, "page", NOW)!;
  assert.equal(replayClock(replay, t, NOW), 4000 + 8000);
  assert.equal(replayClock({ ...replay, from: "start" }, t, NOW), 8000);
  assert.equal(replayFailure(replay, t), null);
  assert.equal(replayFailure({ ...replay, fail: true }, t)?.at, 14000);
  assert.equal(replayFailure({ ...replay, fail: true, from: "start" }, t)?.at, 3000);
});
