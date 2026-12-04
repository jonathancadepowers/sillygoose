import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Verify J046: the rules the acceptance criteria state, written from the spec.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { dayAfter, freeSlug, numberAfter } = await import("./editionDrafts.js");
const { visibleTo, fileEditions } = await import("./editions.js");

test("a window ending 3 December gives /report/2026-12-04, then -2, -3 when taken", () => {
  assert.equal(dayAfter("2026-12-03"), "2026-12-04");
  assert.equal(dayAfter("2026-12-31"), "2027-01-01");
  assert.equal(freeSlug("2026-12-04", new Set()), "2026-12-04");
  assert.equal(freeSlug("2026-12-04", new Set(["2026-12-04"])), "2026-12-04-2");
  assert.equal(freeSlug("2026-12-04", new Set(["2026-12-04", "2026-12-04-2"])), "2026-12-04-3");
});

test("publishing numbers an issue one above the highest published", () => {
  assert.equal(numberAfter([]), 1);
  assert.equal(numberAfter([1]), 2);
  assert.equal(numberAfter([1, 5, 3]), 6);
});

test("a draft is visible to an administrator alone; a published issue to everyone; Issue 01 is published", () => {
  const base = fileEditions()[0]!;
  assert.equal(base.status, "published");
  assert.equal(base.number, 1);
  assert.equal(visibleTo({ ...base, status: "draft" }, false), false);
  assert.equal(visibleTo({ ...base, status: "draft" }, true), true);
  assert.equal(visibleTo(base, false), true);
});

test("the chips gaps are 12px above, and half the section gap below", () => {
  const css = readFileSync("src/client/site.css", "utf8");
  assert.match(css, /\.rp-facts\s*\{[^}]*margin-top:\s*12px/);
  assert.match(css, /\.rp-brief\s*\{[^}]*margin:\s*calc\(var\(--rp-section-gap\) \/ 2\) 0 0/);
  assert.match(css, /--rp-section-gap:\s*54px/);
  assert.match(css, /--rp-section-gap:\s*38px/);
});
