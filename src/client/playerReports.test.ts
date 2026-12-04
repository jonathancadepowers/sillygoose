import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { attemptOf, CANNOT_PLAY, verdictFor } from "./playerReports.js";

// What the video page does with the player's "cannot play" reports (site.ts).

test("the codes that count are 100, 101, 150 and 153", () => {
  assert.deepEqual(CANNOT_PLAY, [100, 101, 150, 153]);
});

test("the first report from a player out of sight changes nothing a reader can see: the player is forgotten", () => {
  assert.equal(verdictFor(1, false), "forget");
});

test("the first report from a player in view loads it afresh, whatever the code", () => {
  assert.equal(verdictFor(1, true), "reload");
});

test("the second report of the visit gives up, from a player in view or not, and so does any after it", () => {
  for (const inView of [true, false]) for (const n of [2, 3, 10]) assert.equal(verdictFor(n, inView), "giveUp", `${n} ${inView}`);
});

test("an unseen report and a later one in view add up to two: the visit's count is not per player", () => {
  let reports = 0;
  reports++;
  assert.equal(verdictFor(reports, false), "forget");
  reports++;
  assert.equal(verdictFor(reports, true), "giveUp");
});

test("the log says first, then second", () => {
  assert.deepEqual([1, 2, 3].map(attemptOf), ["first", "second", "second"]);
});

// The page's wiring, read from the source: these are the promises the rest
// of the card rests on, checked where no browser is at hand.
const site = readFileSync(new URL("./site.ts", import.meta.url), "utf8");

test("the player's address names the page's own site as its origin, wherever it is served", () => {
  assert.match(site, /address\.searchParams\.set\("origin", location\.origin\)/);
});

test("a player out of sight is not loaded again after a report; the television's words on giving up are the agreed ones", () => {
  assert.match(site, /if \(loaded \|\| unavailable \|\| reports > 0\) return;/);
  assert.ok(site.includes("This video can’t be played here. Timestamps open it on YouTube."));
});
