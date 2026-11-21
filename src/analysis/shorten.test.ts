import { test } from "node:test";
import assert from "node:assert/strict";
import { cutToFit } from "./shorten.js";

test("an explanation that fits is left as it is", () => {
  assert.equal(cutToFit("A short one.", 40), "A short one.");
});

test("one that runs over keeps its whole sentences", () => {
  assert.equal(cutToFit("The first sentence fits well. The second one would run far past the end.", 40), "The first sentence fits well.");
});

test("with no whole sentence that fits, it is cut at a word and says so", () => {
  const cut = cutToFit("One very long sentence that simply never comes to an end within the room there is", 40);
  assert.ok(cut.length <= 40 && cut.endsWith("…") && !cut.includes("  "));
  assert.equal(cut, "One very long sentence that simply…");
});
