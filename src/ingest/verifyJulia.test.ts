import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { GROUPS } from "./followed.js";

// From J044's acceptance criteria: one migration follows Julia Rosenberg, in "Long-form interviews",
// from 2 December 2026, as one row that is made again if she was already there, touching no other channel.

const file = readdirSync("drizzle").find((f) => /^0044_.*\.sql$/.test(f));
const sql = file ? readFileSync(`drizzle/${file}`, "utf8").replace(/^--.*$/gm, "") : "";

test("the migration names her channel id, name and handle as YouTube gives them", () => {
  assert.ok(file, "a 0044 migration exists");
  assert.match(sql, /UCiD7UzyF74XvSaAEc7IQEUg/);
  assert.match(sql, /'Julia Rosenberg'/);
  assert.match(sql, /'julia-rosenberg'/);
});

test("her group is the one labelled Long-form interviews", () => {
  const m = sql.match(/'julia-rosenberg',\s*'(\w+)'/);
  assert.equal(GROUPS.find((g) => g.key === m?.[1])?.label, "Long-form interviews");
});

test("she is followed from 2 December 2026 and is active", () => {
  assert.match(sql, /'2026-12-02T00:00:00Z'/);
  assert.match(sql, /'2026-12-02T00:00:00Z',\s*true\)/);
});

test("already on the list, followed or taken off, she stays one row and is followed again", () => {
  assert.match(sql, /ON CONFLICT \("youtube_id"\) DO UPDATE/);
  assert.match(sql, /"active" = true/);
});

test("no other channel is touched and nothing from before 2 December is fetched", () => {
  assert.equal((sql.match(/INSERT INTO/g) ?? []).length, 1);
  assert.doesNotMatch(sql, /DELETE|TRUNCATE|DROP/i);
  assert.doesNotMatch(sql, /UPDATE "?channels"?/i);
  assert.doesNotMatch(sql, /INTO "(sources|analyses)"/);
});
