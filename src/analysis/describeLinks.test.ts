import { test } from "node:test";
import assert from "node:assert/strict";
import { rewriteLinks, withoutTracking } from "./links.js";

test("a tracking link in a description is written as the page it leads to", () => {
  const text = "A MacBook trackpad that talks: https://go.example.com/17-github-2\nMy course: https://go.example.com/course.";
  const landed = new Map([
    ["https://go.example.com/17-github-2", "https://github.com/os6/nospeaker?utm_source=youtube&utm_medium=video"],
    ["https://go.example.com/course", "https://go.example.com/course"],
  ]);
  assert.equal(rewriteLinks(text, landed), "A MacBook trackpad that talks: https://github.com/os6/nospeaker\nMy course: https://go.example.com/course.");
});

test("tracking parameters go and the rest of the address stays", () => {
  assert.equal(withoutTracking("https://example.com/a?id=3&utm_campaign=x"), "https://example.com/a?id=3");
  assert.equal(withoutTracking("https://github.com/a/b?utm_source=yt"), "https://github.com/a/b");
});
