import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chipName, definition, MOST_PERSONAS, PERSONAS, PERSONAS_SYSTEM, personasOf, settlePersonas } from "./personas.js";

// Who a video is for, checked against docs/personas.md as the card's
// acceptance criteria read: only the twelve personas there, none twice, three
// at most, most fitting first, and each chip's note the first sentence of its
// persona's description, word for word.

const doc = readFileSync(new URL("../../docs/personas.md", import.meta.url), "utf8");

// The twelve as the document heads them, each with the paragraph under its heading.
const fromDoc = (() => {
  const out: { name: string; description: string; neighbour: string }[] = [];
  const parts = doc.split(/^## /m).slice(1);
  for (const part of parts) {
    const [heading, ...rest] = part.split("\n");
    if (!heading!.startsWith("The ")) continue; // "Dimensions", "What did not fit"
    const paragraphs = rest.join("\n").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    const neighbour = paragraphs.find((p) => p.startsWith("**Nearest neighbour:**"))!.replace("**Nearest neighbour:**", "").trim();
    out.push({ name: heading!.trim(), description: paragraphs[0]!, neighbour });
  }
  return out;
})();
const firstSentence = (s: string) => s.slice(0, s.indexOf(". ") + 1);

test("the document has twelve personas and the analysis knows exactly those twelve, in its order", () => {
  assert.equal(fromDoc.length, 12);
  assert.deepEqual(
    PERSONAS.map((p) => p.name),
    fromDoc.map((p) => p.name),
  );
});

test("a chip's note is the first sentence of the persona's description in docs/personas.md, word for word", () => {
  for (const d of fromDoc) {
    const p = PERSONAS.find((x) => x.name === d.name)!;
    assert.equal(definition(p), firstSentence(d.description), d.name);
  }
  const adopter = PERSONAS.find((p) => p.name === "The new-model early adopter")!;
  assert.equal(definition(adopter), "Someone who tries each frontier model in the week it ships and keeps a running sense of which one is best.");
  const sysadmin = PERSONAS.find((p) => p.name === "The self-reliant sysadmin")!;
  assert.equal(definition(sysadmin), "Someone who runs machines (a home lab, a personal server, or an employer's systems) and wants them up, private and out of an attacker's hands.");
});

test("a chip names its persona, and no two chips read the same", () => {
  const names = PERSONAS.map(chipName);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, 12);
  for (const p of PERSONAS) assert.ok(p.name.toLowerCase().endsWith(chipName(p).toLowerCase()), `${chipName(p)} names ${p.name}`);
});

test("the choosing is told every persona, with its description and its nearest-neighbour line", () => {
  for (const d of fromDoc) {
    assert.ok(PERSONAS_SYSTEM.includes(d.description), `${d.name}: description`);
    assert.ok(PERSONAS_SYSTEM.includes(d.neighbour), `${d.name}: nearest neighbour`);
  }
});

test("what the model proposes is kept only when it is on the list: never a made-up persona", () => {
  assert.deepEqual(settlePersonas(["the-crypto-trader", "The weekend gardener", "prompt engineer"]), []);
  assert.deepEqual(settlePersonas(["market-watcher", "the-crypto-trader"]), ["market-watcher"]);
});

test("at most three, none twice, in the order given (most fitting first)", () => {
  assert.equal(MOST_PERSONAS, 3);
  const ids = PERSONAS.map((p) => p.id);
  assert.deepEqual(settlePersonas([ids[6]!, ids[6]!, ids[0]!, ids[9]!, ids[3]!, ids[1]!]), [ids[6]!, ids[0]!, ids[9]!]);
  assert.deepEqual(settlePersonas([ids[2]!, ids[1]!]), [ids[2]!, ids[1]!]);
  assert.deepEqual(settlePersonas([]), []);
});

test("a page shows the kept personas in order, three at most, none twice, and nothing for an untagged analysis", () => {
  const ids = PERSONAS.map((p) => p.id);
  assert.deepEqual(personasOf(null), []);
  assert.deepEqual(personasOf(undefined), []);
  assert.deepEqual(personasOf([]), []);
  assert.deepEqual(
    personasOf([ids[9]!, "not-a-persona", ids[9]!, ids[0]!, ids[4]!, ids[5]!]).map((p) => p.id),
    [ids[9]!, ids[0]!, ids[4]!],
  );
});
