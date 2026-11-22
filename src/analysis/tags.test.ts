import { test } from "node:test";
import assert from "node:assert/strict";
import { settleTags, tagKey, VOCABULARY } from "./tags.js";

test("a tag's key is its letters and digits", () => {
  assert.equal(tagKey("Open-Source"), "opensource");
  assert.equal(tagKey("3D"), "3d");
});

test("the vocabulary is small and has no two tags with one key", () => {
  assert.ok(VOCABULARY.length <= 36);
  assert.equal(new Set(VOCABULARY.map(([name]) => tagKey(name))).size, VOCABULARY.length);
});

test("only tags from the vocabulary are kept: one at least, three at most", () => {
  assert.deepEqual(settleTags(["video"]), ["video"]);
  assert.deepEqual(settleTags(["Open Source", "lipsync", "coding"]), ["opensource", "coding"]);
  assert.deepEqual(settleTags(["agent", "model"]), ["agents", "models"], "a singular is its tag");
  assert.deepEqual(settleTags(["video", "video", "image", "audio", "3d"]), ["video", "image", "audio"]);
  assert.equal(settleTags(["lipsync", "ai"]), null);
});
