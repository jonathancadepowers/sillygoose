import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanName, cleanNote, madeUpName, NOTE_MAX } from "./shares.js";

test("a made-up name is a goose with a number, and is acceptable as it is", () => {
  const name = madeUpName();
  assert.match(name, /^[A-Z][a-z]+ Goose \d{4}$/);
  assert.equal(cleanName(name), name);
});

test("names are tidied, kept to 2-40 characters, and never an email or a link", () => {
  assert.equal(cleanName("  Jonathan   P. "), "Jonathan P.");
  assert.equal(cleanName("J"), null);
  assert.equal(cleanName("x".repeat(41)), null);
  assert.equal(cleanName("me@example.com"), null);
  assert.equal(cleanName("visit www.spam.example"), null);
  assert.equal(cleanName("https://x.example"), null);
  assert.equal(cleanName(42), null);
});

test("a note is trimmed, empty means none, and too long is refused", () => {
  assert.equal(cleanNote("  worth it \\n"), "worth it \\n".trim());
  assert.equal(cleanNote("   "), null);
  assert.equal(cleanNote(null), null);
  assert.equal(cleanNote("x".repeat(NOTE_MAX + 1)), undefined);
  assert.equal(cleanNote("a\\n\\n\\n\\nb"), "a\\n\\n\\n\\nb");
  assert.equal(cleanNote("a\n\n\n\nb"), "a\n\nb");
});
