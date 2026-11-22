import { test } from "node:test";
import assert from "node:assert/strict";
import { secondsOfMarker } from "./prompts.js";

test("a copied marker becomes seconds, and nonsense or a time past the end does not", () => {
  assert.equal(secondsOfMarker("1:17:36", 5900), 4656);
  assert.equal(secondsOfMarker("[0:07:42]", 5900), 462);
  assert.equal(secondsOfMarker("7:42", 5900), 462);
  assert.equal(secondsOfMarker("1:40:00", 5900), null);
  assert.equal(secondsOfMarker("4656", 5900), null);
});
