import { test } from "node:test";
import assert from "node:assert/strict";
import { kindPhrase, searchQuery } from "./searchQuery.js";

test("the search says what kind of thing a name is, from how its explanation opens", () => {
  assert.equal(searchQuery({ name: "Inspect", novice: "An AI coding agent that runs remotely and helps software teams write, review, test, and ship code collaboratively.", tags: ["agent", "coding", "ai"] }), "Inspect AI coding agent");
  assert.equal(kindPhrase("A mobile operating system developed by Google that powers many non-Apple smartphones."), "mobile operating system");
  assert.equal(kindPhrase("The world's largest video-sharing platform."), "world's largest video-sharing platform");
});

test("an opening that says too little, or runs on, falls back to the tags", () => {
  assert.equal(searchQuery({ name: "Ramp", novice: "Software that companies use to pay for things and keep track of what was spent.", tags: ["business", "company", "automation"] }), "Ramp business company automation");
  assert.equal(searchQuery({ name: "Ramp", novice: "Software.", tags: [] }), "Ramp");
});

test("words the name already says are not repeated", () => {
  assert.equal(searchQuery({ name: "Coding agent", novice: "An AI coding agent that writes software.", tags: [] }), "Coding agent AI");
});
