import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, countDays, daysError, defaultDays, hintFor, realDay, shortDay } from "./draftDays.js";

// The two days a new draft covers, from the card's spec: what the New Draft box opens with and what
// it refuses (a missing day, a last day before the first, a last day after today, all in UTC).

test("a day is a real date written 2026-11-20; anything else, an empty box included, is none", () => {
  assert.equal(realDay("2026-11-20"), "2026-11-20");
  assert.equal(realDay(""), null);
  assert.equal(realDay(undefined), null);
  assert.equal(realDay(20261120), null);
  assert.equal(realDay("2026-02-30"), null);
  assert.equal(realDay("2026-13-01"), null);
  assert.equal(realDay("11/20/2026"), null);
});

test("the box opens with the day after the latest published issue's coverage ends, and 13 days on, or yesterday if that is earlier", () => {
  // Issue 01 covers Nov 6 to 19; today is Dec 4 (UTC): Nov 20, and a fortnight would run to Dec 3, which is yesterday.
  assert.deepEqual(defaultDays("2026-11-19", "2026-12-04"), { from: "2026-11-20", to: "2026-12-03" });
  // Plenty of time since: the full fortnight, 14 days.
  const long = defaultDays("2026-11-19", "2027-01-15")!;
  assert.deepEqual(long, { from: "2026-11-20", to: "2026-12-03" });
  assert.equal(countDays(long.from, long.to), 14);
  // Less than a fortnight since: yesterday.
  assert.deepEqual(defaultDays("2026-11-19", "2026-12-01"), { from: "2026-11-20", to: "2026-11-30" });
  // Across a month and a year.
  assert.deepEqual(defaultDays("2026-12-31", "2027-02-01"), { from: "2027-01-01", to: "2027-01-14" });
  assert.equal(defaultDays(null, "2026-12-04"), null);
});

test("a window of 14 days is counted both ends in; a missing day or a backwards window holds none", () => {
  assert.equal(countDays("2026-11-20", "2026-12-03"), 14);
  assert.equal(countDays("2026-11-20", "2026-11-20"), 1);
  assert.equal(countDays("2026-12-03", "2026-11-20"), 0);
  assert.equal(countDays(null, "2026-11-20"), 0);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(shortDay("2026-12-04"), "Dec 4");
});

test("the box refuses a missing day, a last day before the first, and a last day after today, each with its reason and the box to mark", () => {
  const today = "2026-12-04";
  assert.deepEqual(daysError("", "2026-12-03", today), { message: "Choose a first day.", fields: ["from"] });
  assert.deepEqual(daysError("2026-11-20", "", today), { message: "Choose a last day.", fields: ["to"] });
  assert.deepEqual(daysError("", "", today), { message: "Choose a first and a last day.", fields: ["from", "to"] });
  assert.deepEqual(daysError("2026-12-03", "2026-11-20", today), { message: "The last day is before the first.", fields: ["to"] });
  assert.deepEqual(daysError("2026-11-27", "2026-12-10", today), { message: "The last day cannot be after today, Dec 4 (UTC).", fields: ["to"] });
  // Not a day at all counts as missing.
  assert.equal(daysError("soon", "2026-12-03", today)?.message, "Choose a first day.");
});

test("good days pass: one day, a fortnight, and a last day of today", () => {
  const today = "2026-12-04";
  assert.equal(daysError("2026-11-20", "2026-12-03", today), null);
  assert.equal(daysError("2026-12-03", "2026-12-03", today), null);
  assert.equal(daysError("2026-11-27", "2026-12-04", today), null, "the command allows today, so the box does");
});

test("the line under the boxes recounts the days, and says days are in UTC", () => {
  assert.equal(hintFor("2026-11-20", "2026-12-03", "2026-12-04"), "14 days. Days are counted in UTC; today is Dec 4.");
  assert.equal(hintFor("2026-12-03", "2026-12-03", "2026-12-04"), "1 day. Days are counted in UTC; today is Dec 4.");
  assert.equal(hintFor("2026-11-20", null, "2026-12-04"), "Days are counted in UTC; today is Dec 4.");
  assert.equal(hintFor("2026-12-03", "2026-11-20", "2026-12-04"), "Days are counted in UTC; today is Dec 4.");
});
