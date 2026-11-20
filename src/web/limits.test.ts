import { test } from "node:test";
import assert from "node:assert/strict";

// limits.ts reads the config when it is imported, and the config insists on
// these two. The tests below touch neither a database nor a model.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { refusalFor, visitorKey } = await import("./limits.js");

test("a visitor under the limit may start a new analysis", () => {
  assert.equal(refusalFor(0, 5), null);
  assert.equal(refusalFor(4, 5), null);
});

test("a visitor at the limit is refused, and told the limit", () => {
  assert.match(refusalFor(5, 5) ?? "", /limit of 5 new videos a day/);
  assert.match(refusalFor(9, 5) ?? "", /limit of 5 new videos a day/);
  assert.match(refusalFor(1, 1) ?? "", /limit of 1 new video a day/);
});

test("the visitor is the last address in X-Forwarded-For, never one the client supplied", () => {
  assert.equal(visitorKey(undefined), null);
  assert.equal(visitorKey(""), null);
  const real = visitorKey("203.0.113.9");
  assert.equal(visitorKey("1.2.3.4, 203.0.113.9"), real);
  assert.notEqual(visitorKey("203.0.113.9, 1.2.3.4"), real);
  assert.doesNotMatch(real ?? "", /203/); // a hash, not the address
});
