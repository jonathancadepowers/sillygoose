import { test } from "node:test";
import assert from "node:assert/strict";
import { linkify } from "./linkify.js";

test("bare domains and full links become links; trailing punctuation stays text", () => {
  assert.deepEqual(linkify("Creator of sillygoose.tv, cinebrats.com, jpowers.io."), [
    "Creator of ",
    { href: "https://sillygoose.tv", text: "sillygoose.tv" },
    ", ",
    { href: "https://cinebrats.com", text: "cinebrats.com" },
    ", ",
    { href: "https://jpowers.io", text: "jpowers.io" },
    ".",
  ]);
  assert.deepEqual(linkify("See (https://example.com/a?b=1)"), ["See (", { href: "https://example.com/a?b=1", text: "https://example.com/a?b=1" }, ")"]);
});

test("email addresses and plain words are left alone", () => {
  assert.deepEqual(linkify("mail me at jo@example.com"), ["mail me at jo@example.com"]);
  assert.deepEqual(linkify("Designer. Mostly here for tips"), ["Designer. Mostly here for tips"]);
});
