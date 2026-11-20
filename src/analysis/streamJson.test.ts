import { test } from "node:test";
import assert from "node:assert/strict";
import { ItemStream } from "./streamJson.js";

const answer = JSON.stringify({
  summary: 'A talk about "tools", with a } and a [ in it.',
  tools: [
    { name: "Bash", novice: "A shell: {curly} and \\ backslash", timestamp_seconds: 12 },
    { name: "React", novice: 'Quotes "inside"', timestamp_seconds: 40.5, nested: { deep: [1, { x: 2 }] } },
  ],
  terms: [],
  tips: [{ name: "Use X", novice: "n", timestamp_seconds: 3 }],
});

function collect(pieces: string[]) {
  const got: [string, unknown][] = [];
  const s = new ItemStream((key, item) => got.push([key, item]));
  for (const p of pieces) s.push(p);
  return got;
}

test("finds every item with its key, whatever the text contains", () => {
  const got = collect([answer]);
  assert.deepEqual(
    got.map(([k, item]) => [k, (item as { name: string }).name]),
    [
      ["tools", "Bash"],
      ["tools", "React"],
      ["tips", "Use X"],
    ],
  );
  assert.deepEqual((got[1]![1] as { nested: unknown }).nested, { deep: [1, { x: 2 }] });
});

test("gives the same items however the text is cut up", () => {
  const whole = collect([answer]);
  for (const size of [1, 2, 7, 23]) {
    const pieces: string[] = [];
    for (let i = 0; i < answer.length; i += size) pieces.push(answer.slice(i, i + size));
    assert.deepEqual(collect(pieces), whole, `pieces of ${size}`);
  }
});

test("hands over an item as soon as it closes, before the answer is finished", () => {
  const got: string[] = [];
  const s = new ItemStream((key, item) => got.push(`${key}:${(item as { name: string }).name}`));
  s.push('{"tools":[{"name":"Bash"},{"name":"Re');
  assert.deepEqual(got, ["tools:Bash"]);
  s.push('act"}');
  assert.deepEqual(got, ["tools:Bash", "tools:React"]);
});

test("handles pretty-printed answers", () => {
  const got = collect([JSON.stringify(JSON.parse(answer), null, 2)]);
  assert.equal(got.length, 3);
});
