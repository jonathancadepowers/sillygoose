import { test } from "node:test";
import assert from "node:assert/strict";
import { properModelName } from "./frontierModels.js";
import { isFrontier } from "./frontierModels.js";

test("a current model's name is set right from what the captions heard", () => {
  assert.equal(properModelName("openai", "GPT 6.2 Soul"), "GPT-6.2 Sol");
  assert.equal(properModelName("openai", "GPT 6.2 Astra"), "GPT-6.2 Astra");
  assert.equal(properModelName("anthropic", "Cloud Fable 5.2"), "Claude Fable 5.2");
  assert.equal(properModelName("anthropic", "Opus 5.5"), "Claude Opus 5.5", "the family's own word left off");
  assert.equal(properModelName("openai", "GPT 6.1 Soul"), "GPT 6.1 Sol", "another version keeps its number");
});

test("anything else is left as it was given", () => {
  assert.equal(properModelName("openai", "GPT 6 Astra"), "GPT 6 Astra");
  assert.equal(properModelName("anthropic", "Claude Opus"), "Claude Opus");
  assert.equal(properModelName("anthropic", "Opus 4.5"), "Opus 4.5");
  assert.equal(properModelName("google", "Genie 4"), "Genie 4");
  assert.equal(properModelName("nobody", "GPT 6.2 Soul"), "GPT 6.2 Soul");
});

test("a lab's frontier models are its main line, not everything it makes", () => {
  assert.ok(isFrontier("openai", "GPT-6.2 Sol"));
  assert.ok(isFrontier("openai", "GPT-4"));
  assert.ok(isFrontier("anthropic", "Claude Opus 4.5"));
  assert.ok(isFrontier("google", "Gemini 4 Carbon"));
  assert.ok(!isFrontier("openai", "Whisper"));
  assert.ok(!isFrontier("openai", "GPT-Realtime-Whisper"));
  assert.ok(!isFrontier("google", "Gemma 4"));
  assert.ok(isFrontier("google", "Gemini 3 Pro"));
  assert.ok(isFrontier("openai", "o1"));
  assert.ok(isFrontier("openai", "OpenAI o1 preview"));
  assert.ok(!isFrontier("google", "Nano Banana Pro"));
  assert.ok(!isFrontier("openai", "Kimi K3.1 Pro"));
});
