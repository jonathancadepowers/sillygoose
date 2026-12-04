import { test } from "node:test";
import assert from "node:assert/strict";

// Verify J046 round 2: a malformed or impossible day is refused (criterion 13).
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { dayOf } = await import("./gather.js");

test("dayOf accepts real days only", () => {
  assert.equal(dayOf("2026-12-03"), "2026-12-03");
  assert.equal(dayOf("2026-13-45"), null);
  assert.equal(dayOf("2026-02-30"), null);
  assert.equal(dayOf("bad"), null);
  assert.equal(dayOf(undefined), null);
  assert.equal(dayOf("2026-1-3"), null);
});
