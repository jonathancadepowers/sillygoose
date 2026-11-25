import { test } from "node:test";
import assert from "node:assert/strict";
import { forBluesky, forCopy, forX, postText, shorten } from "./sharePost.js";

const url = "https://sillygoose.tv/s/u8g7zjwg";
const tool = { section: "tool" as const, title: "NVIDIA GB300", description: "Nvidia's next-generation AI server platform, built to train and run the largest models", seconds: 724, video: "AI News: This Is The Make or Break Week!!", channel: "Matt Wolfe" };

test("a tool's post says what it is and where in which video to watch, then the link", () => {
  assert.equal(
    forCopy(tool, url),
    "NVIDIA GB300: Nvidia's next-generation AI server platform, built to train and run the largest models.\n\nWatch at 12:04 in Matt Wolfe’s “AI News: This Is The Make or Break Week!!”:\nhttps://sillygoose.tv/s/u8g7zjwg",
  );
});

test("a term is explained, a tip is quoted with its explanation, and the sharer's note leads", () => {
  assert.match(postText({ ...tool, section: "term", title: "Context window" }), /^Context window, in plain words: /);
  const tip = postText({ ...tool, section: "argument", title: "Treat the AI like a human.", description: "Give it clear steps", note: "This changed how I prompt." });
  assert.equal(tip.split("\n\n")[0], "This changed how I prompt.");
  assert.equal(tip.split("\n\n")[1], "“Treat the AI like a human”\nGive it clear steps.");
});

test("nothing about the site itself", () => {
  assert.doesNotMatch(forCopy(tool, url).replace(url, ""), /silly ?goose/i);
});

test("long posts fit X and Bluesky, shortening a long video title before the description", () => {
  const long = { ...tool, description: "word ".repeat(120), note: "A note of my own that should survive." };
  const x = forX(long);
  assert.ok(x.length <= 256, `x ${x.length}`);
  assert.match(x, /^A note of my own that should survive\./);
  assert.match(x, /Watch at 12:04/);
  const b = forBluesky(long, url);
  assert.ok(b.length <= 300, `bluesky ${b.length}`);
  assert.ok(b.endsWith(url));
});

test("shorten cuts at a word and ends with an ellipsis", () => {
  assert.equal(shorten("one two three four", 12), "one two…");
  assert.equal(shorten("short", 12), "short");
});

test("a long video title is cut before a description that would otherwise fit", () => {
  const p = { ...tool, video: "A very long video title that goes on and on about many different things in AI this week", description: "x ".repeat(60).trim() };
  const x = forX(p);
  assert.ok(x.length <= 256);
  assert.ok(x.includes("x ".repeat(60).trim()), "the description is whole");
  assert.match(x, /“A very long video title[^”]*…”/);
});

test("a term's name starts with a capital", () => {
  assert.match(postText({ ...tool, section: "term", title: "remote code execution" }), /^Remote code execution, in plain words:/);
});
