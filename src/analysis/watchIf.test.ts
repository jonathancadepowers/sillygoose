import { test } from "node:test";
import assert from "node:assert/strict";
import { tidyWatchIf, watchIfUserPrompt, WATCH_IF_MAX, WATCH_IF_SYSTEM } from "./watchIf.js";

test("a good line is kept as it is", () => {
  const line = "you build search or RAG and want faster, cheaper reranking without a dedicated reranker model.";
  assert.equal(tidyWatchIf(line), line);
});

test("the label, if the model repeats it, is dropped, and the line starts with a lowercase you", () => {
  assert.equal(tidyWatchIf("Only watch this video if… You run open models on your own GPUs."), "you run open models on your own GPUs.");
  assert.equal(tidyWatchIf('"Only Watch This Video If... you write Python every day."'), "you write Python every day.");
  assert.equal(tidyWatchIf("...you write Python every day."), "you write Python every day.");
});

test("no exclamation marks, and it ends with a full stop", () => {
  assert.equal(tidyWatchIf("you want to ship an agent this week!"), "you want to ship an agent this week.");
  assert.equal(tidyWatchIf("you want to ship an agent this week"), "you want to ship an agent this week.");
});

test("a line that does not finish the sentence with you is refused", () => {
  assert.equal(tidyWatchIf("This video is for people who build agents."), null);
  assert.equal(tidyWatchIf("Your agents will improve."), null);
  assert.equal(tidyWatchIf(""), null);
});

test("a line over the limit keeps only the whole sentences that fit", () => {
  const first = "you build agents with Claude Code and want them to remember decisions between sessions.";
  const long = `${first} ${"It walks through a long and detailed setup that goes on and on for far too many words to fit. ".repeat(3)}`;
  const tidy = tidyWatchIf(long)!;
  assert.ok(tidy.length <= WATCH_IF_MAX);
  assert.ok(tidy.startsWith(first));
  assert.ok(tidy.endsWith("to fit."));
});

test("one sentence too long for the limit is cut at a word", () => {
  const tidy = tidyWatchIf(`you build agents ${"and keep on building them ".repeat(12)}every day.`)!;
  assert.ok(tidy.startsWith("you build agents and keep"));
  assert.ok(tidy.length <= WATCH_IF_MAX);
});

test("the prompt asks only who should watch, never who should skip", () => {
  assert.match(WATCH_IF_SYSTEM, /Only watch this video if…/);
  assert.match(WATCH_IF_SYSTEM, /Never say who should skip it/);
  assert.match(WATCH_IF_SYSTEM, /two at most/);
  assert.match(WATCH_IF_SYSTEM, /Not a list of the video.s topics/);
});

test("the model is given the title, the summary and what the video covers", () => {
  const user = watchIfUserPrompt({
    videoTitle: "Rerankers are dead",
    channel: "Some Channel",
    summary: "A talk on reranking search results.",
    items: [
      { section: "argument", name: "Rerank with tournament brackets", novice: "Compare results two at a time.", role: "key" },
      { section: "tool", name: "Cohere Rerank", novice: "A reranking service.", role: "mention" },
    ],
  });
  assert.match(user, /^Video: Rerankers are dead, by Some Channel/);
  assert.match(user, /Summary:\nA talk on reranking search results\./);
  assert.match(user, /- \[Tip\] Rerank with tournament brackets \(central to the video\): Compare results two at a time\./);
  assert.match(user, /- \[Tool\] Cohere Rerank: A reranking service\./);
});
