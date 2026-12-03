import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chipName, definition, MOST_PERSONAS, PERSONAS, PERSONAS_SYSTEM, personasOf, personasUserPrompt, settlePersonas } from "./personas.js";

// The personas a video is for (personas.ts): the twelve are docs/personas.md's,
// word for word; a chip's note is the first sentence of the description; and
// what the model answers is kept only as ids on the list, each once, three at most.

const doc = readFileSync(new URL("../../docs/personas.md", import.meta.url), "utf8");
const fromDoc = doc
  .split(/^## /m)
  .slice(1)
  .filter((s) => s.includes("**Videos mainly for them:**"))
  .map((s) => {
    const nl = s.indexOf("\n");
    const body = s.slice(nl + 1);
    return {
      name: s.slice(0, nl).trim(),
      description: body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)[0]!,
      neighbour: body.match(/\*\*Nearest neighbour:\*\*\s*(.+)/)![1]!.trim(),
    };
  });

test("the twelve personas are docs/personas.md's, in its order and word for word", () => {
  assert.equal(PERSONAS.length, 12);
  assert.deepEqual(
    PERSONAS.map(({ name, description, neighbour }) => ({ name, description, neighbour })),
    fromDoc,
  );
});

test("every persona has its own id", () => {
  assert.equal(new Set(PERSONAS.map((p) => p.id)).size, PERSONAS.length);
});

test("a chip's note is the first sentence of the description, word for word", () => {
  const early = PERSONAS.find((p) => p.id === "new-model-early-adopter")!;
  assert.equal(definition(early), "Someone who tries each frontier model in the week it ships and keeps a running sense of which one is best.");
  for (const p of PERSONAS) {
    const d = definition(p);
    assert.ok(p.description.startsWith(`${d} `), `${p.name}: ${d}`);
    assert.match(d, /\.$/);
    assert.ok(!d.slice(0, -1).match(/[.!?]\s+[A-Z]/), `${p.name}: more than one sentence`);
  }
});

test("a chip names the persona without The", () => {
  assert.equal(chipName(PERSONAS.find((p) => p.id === "model-maker")!), "Model maker");
  assert.equal(chipName(PERSONAS.find((p) => p.id === "new-model-early-adopter")!), "New-model early adopter");
  for (const p of PERSONAS) assert.ok(!/^the\b/i.test(chipName(p)), chipName(p));
});

test("only personas on the list are kept, each once, most fitting first, three at most", () => {
  assert.deepEqual(settlePersonas(["market-watcher", "business-leader"]), ["market-watcher", "business-leader"]);
  assert.deepEqual(settlePersonas(["The everyday power user", "video creator"]), ["everyday-power-user", "video-creator"]);
  assert.deepEqual(settlePersonas(["the-model-maker", "model-maker", "Model Maker"]), ["model-maker"]);
  assert.deepEqual(settlePersonas(["ai-enthusiast", "hands-on-developer", "the curious student"]), ["hands-on-developer"]);
  assert.deepEqual(settlePersonas(["agent-builder", "model-maker", "engineering-lead", "hands-on-developer"]), ["agent-builder", "model-maker", "engineering-lead"]);
  assert.deepEqual(settlePersonas([]), []);
  assert.equal(MOST_PERSONAS, 3);
});

test("a page shows the personas kept, ignoring any no longer on the list, and none when there are none", () => {
  assert.deepEqual(personasOf(["market-watcher", "gone-persona", "market-watcher"]).map((p) => p.id), ["market-watcher"]);
  assert.deepEqual(personasOf(null), []);
  assert.deepEqual(personasOf([]), []);
  assert.equal(personasOf(["agent-builder", "model-maker", "engineering-lead", "video-creator"]).length, 3);
});

test("the model is given every persona's id, description and nearest neighbour, and told it may choose none of its own", () => {
  for (const p of PERSONAS) {
    assert.ok(PERSONAS_SYSTEM.includes(`id: ${p.id}`), p.id);
    assert.ok(PERSONAS_SYSTEM.includes(p.description), `${p.id} description`);
    assert.ok(PERSONAS_SYSTEM.includes(p.neighbour), `${p.id} neighbour`);
  }
  assert.match(PERSONAS_SYSTEM, /Never make one up/);
  assert.match(PERSONAS_SYSTEM, /Most fitting first/);
  assert.match(PERSONAS_SYSTEM, /three is the most/);
});

test("the request names the video and gives its summary and what it covers", () => {
  const user = personasUserPrompt({
    videoTitle: "Claude Sheets Full Tutorial",
    channel: "Skill Leap AI",
    summary: "A walk-through of Claude's spreadsheets.",
    items: [{ section: "tool", name: "Claude Sheets", novice: "Spreadsheets inside Claude.", role: "key" }],
  });
  assert.match(user, /Video: Claude Sheets Full Tutorial, by Skill Leap AI/);
  assert.match(user, /A walk-through of Claude's spreadsheets\./);
  assert.match(user, /\[Tool\] Claude Sheets \(central to the video\): Spreadsheets inside Claude\./);
});
