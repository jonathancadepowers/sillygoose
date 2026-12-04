import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CANNOT_PLAY, attemptOf, verdictFor } from "./playerReports.js";

// Verify J051: acceptance criteria 3, 4, 5 and 7, from the spec.
test("the cannot-play codes are 100, 101, 150 and 153, and no others", () => {
  assert.deepEqual([...CANNOT_PLAY].sort((a, b) => a - b), [100, 101, 150, 153]);
});

test("criterion 3: the visit's first report, from the unseen player, changes nothing a reader sees", () => {
  assert.equal(verdictFor(1, false), "forget");
  assert.equal(attemptOf(1), "first");
});

test("criterion 4: the visit's first report, from a player in view, loads it afresh and does not give up", () => {
  assert.equal(verdictFor(1, true), "reload");
});

test("criterion 5: the second report of the visit gives up, wherever the first came from, and so does any after it", () => {
  for (const inView of [true, false]) for (const n of [2, 3, 7]) assert.equal(verdictFor(n, inView), "giveUp");
  assert.equal(attemptOf(2), "second");
});

const page = readFileSync(new URL("./site.ts", import.meta.url), "utf8");

test("criterion 5: the toast's words are the spec's", () => {
  assert.ok(page.includes("This video can’t be played here. Timestamps open it on YouTube."));
});

test("criterion 7: the player's address names the page's own site as its origin, whichever site that is", () => {
  assert.match(page, /searchParams\.set\(\s*"origin"\s*,\s*location\.origin\s*\)/);
  assert.ok(!/origin=https?:\/\/sillygoose/.test(page), "no site written in");
});
