import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanBio, cleanHandle, handleFrom } from "./profile.js";

test("a name becomes a URL-safe handle", () => {
  assert.equal(handleFrom("Nimble Goose 8720"), "nimble-goose-8720");
  assert.equal(handleFrom("  Zoë   O'Brien! "), "zoe-o-brien");
  assert.equal(handleFrom("✨"), "goose");
  assert.ok(handleFrom("A very long name that goes on and on forever").length <= 24);
});

test("a typed handle is checked, never an email", () => {
  assert.equal(cleanHandle("@Jonathan"), "jonathan");
  assert.equal(cleanHandle("jo-p"), "jo-p");
  assert.equal(cleanHandle("a"), null);
  assert.equal(cleanHandle("-jo"), null);
  assert.equal(cleanHandle("jo@example.com"), null);
  assert.equal(cleanHandle("has space"), null);
  assert.equal(cleanHandle("x".repeat(31)), null);
});

test("a bio is one line of at most 160 characters", () => {
  assert.equal(cleanBio("  Two\nlines  "), "Two lines");
  assert.equal(cleanBio(""), null);
  assert.equal(cleanBio("x".repeat(161)), undefined);
});
