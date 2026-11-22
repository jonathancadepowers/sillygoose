import { test } from "node:test";
import assert from "node:assert/strict";
import { chatPrompt } from "./chatPrompt.js";

const video = { title: "A talk", channel: "Someone", durationSeconds: 600, published: null, url: "https://youtu.be/x", summary: "About things.", items: [], segments: [{ start: 0, duration: 4, text: "hello there" }] };

test("with no insight in focus, the prompt is about the whole video", () => {
  const p = chatPrompt(video);
  assert.ok(p.startsWith("I want to discuss a YouTube video with you."));
  assert.ok(p.includes("TRANSCRIPT"));
});

test("an insight in focus leads the prompt, in the way its kind calls for, and the video still follows", () => {
  const at = { name: "Inspect", seconds: 12, novice: "An AI coding agent.", context: "The speaker was showing their setup." };
  const tool = chatPrompt({ ...video, focus: { section: "tool", ...at } });
  assert.ok(tool.startsWith("I want to talk about one tool mentioned in a YouTube video: Inspect."));
  assert.ok(tool.includes("THE TOOL\nName: Inspect\nComes up at: [0:00:12]"));
  assert.ok(tool.includes("Why it came up: The speaker was showing their setup."));
  assert.ok(tool.includes("VIDEO\nTitle: A talk") && tool.includes("TRANSCRIPT"));
  const take = chatPrompt({ ...video, focus: { section: "argument", ...at, context: null } });
  assert.ok(take.includes("THE POINT") && take.includes("strongest case against") && !take.includes("Why it came up"));
  assert.notEqual(chatPrompt({ ...video, focus: { section: "term", ...at } }), chatPrompt({ ...video, focus: { section: "argument", ...at } }));
});
