import { test } from "node:test";
import assert from "node:assert/strict";
import { settleTag, settleThree, tagKey } from "./tags.js";

const existing = new Set(["ai", "database", "agent", "opensource", "chips"]);

test("a tag is cut down to letters and digits", () => {
  assert.equal(tagKey("Open-Source"), "opensource");
  assert.equal(tagKey(" A.I. "), "ai");
});

test("a proposed tag that exists, or is its plural or singular, is that tag", () => {
  assert.equal(settleTag("AI", existing), "ai");
  assert.equal(settleTag("databases", existing), "database");
  assert.equal(settleTag("chip", existing), "chips");
  assert.equal(settleTag("open source", existing), "opensource");
  assert.equal(settleTag("robotics", existing), "robotics"); // new
  assert.equal(settleTag("!", existing), null);
});

test("an insight needs three different tags", () => {
  assert.deepEqual(settleThree(["AI", "agents", "Database", "extra"], existing), ["ai", "agent", "database"]);
  assert.equal(settleThree(["ai", "A.I.", "database"], existing), null);
  assert.equal(settleThree(["ai", "database"], existing), null);
});
