import { test } from "node:test";
import assert from "node:assert/strict";
import { ago } from "./ago.js";

test("how long ago, in words", () => {
  const now = Date.UTC(2026, 10, 24, 12, 0, 0);
  assert.equal(ago(now - 20_000, now), "just now");
  assert.equal(ago(now - 60_000, now), "1 min ago");
  assert.equal(ago(now - 12 * 60_000, now), "12 mins ago");
  assert.equal(ago(now - 3 * 3600_000, now), "3 hours ago");
  assert.equal(ago(now - 26 * 3600_000, now), "1 day ago");
});
