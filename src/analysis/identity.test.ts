import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalId, cosine, nearest } from "./identity.js";

test("closeness: the same direction is 1, unrelated is 0, and nothing is not close to anything", () => {
  assert.equal(cosine([1, 0], [2, 0]), 1);
  assert.equal(cosine([1, 0], [0, 3]), 0);
  assert.equal(cosine([0, 0], [1, 1]), 0);
});

test("only the known things close enough are worth asking about, nearest first, three at most", () => {
  const known = [
    { id: "far", embedding: [0, 1] },
    { id: "near", embedding: [1, 0.1] },
    { id: "nearer", embedding: [1, 0.01] },
    { id: "also", embedding: [1, 0.2] },
    { id: "fourth", embedding: [1, 0.3] },
  ];
  assert.deepEqual(nearest([1, 0], known).map((c) => c.entity.id), ["nearer", "near", "also"]);
  assert.deepEqual(nearest([0.6, 0.8], known, 0.99), []);
});

test("a thing judged another name for an older one answers to the older one", () => {
  assert.equal(canonicalId({ id: "a", sameAs: null }), "a");
  assert.equal(canonicalId({ id: "b", sameAs: "a" }), "a");
});
