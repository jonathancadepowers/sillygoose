import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

// The model's answers to the editor's notes and review, as the report page and notes.json show
// them, from the card's acceptance criteria and the design's "What each action does": he alone sees
// each reply's model and cost, the "Typos fixed" line, and what became of a reply not being written
// (failed, the day's limit, left waiting) with "Try again"; a signed-out reader sees only "Waiting
// for the AI's reply" for every unanswered note or review. The skill, the watcher and the two reply
// tools are gone.

process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { ReportPage } = await import("./ReportPage.js");
const { fileEditions } = await import("../../editions.js");
const { notesTold } = await import("../../routes/report.js");

const editor = { id: "u1", email: "a@b.c", username: "jp", admin: true };
const base = fileEditions()[0]!;
const quote = "Google’s Gemini 4 Carbon split people by task";
const where = "thread:launches:body:0";
const second = "Theo said not to use it for real engineering work";
const notes = [
  {
    id: "carbon",
    where,
    quote,
    live: true,
    state: null,
    turns: [
      { who: "editor" as const, text: "Says who?", fixes: ['"Sayz" to "Says"'] },
      { who: "ai" as const, text: "Theo, mostly.", model: "claude-fable-5-2", costUsd: 0.19 },
    ],
  },
  { id: "theo", where, quote: second, live: true, state: "failed" as const, turns: [{ who: "editor" as const, text: "Really?" }] },
];
const edition = { ...base, notes };
const review = (over: object = {}) => ({ answers: [{ q: "Overall?", rating: 2, text: "" }, { q: "Next?", text: "Less news." }], fixes: ['"nwes" to "news"'], reply: null as string | null, model: null as string | null, costUsd: null as number | null, state: "failed" as const, at: new Date(), ...over });
const page = async (viewer: typeof editor | null, r = review()) => String(await (<ReportPage edition={edition} review={r} channels={new Map()} viewer={viewer} />).toString());
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

test("9: under each reply he sees its model and cost, set like the typo line; a signed-out reader sees neither", async () => {
  const his = decode(await page(editor));
  assert.match(his, /<small class="rp-noted-meta">Claude Fable 5\.2 · \$0\.19<\/small>/);
  assert.match(his, /Typos fixed: "Sayz" to "Says"/);
  const theirs = decode(await page(null));
  assert.ok(!theirs.includes("rp-noted-meta") && !theirs.includes("Claude Fable 5.2 ·") && !theirs.includes("Typos fixed"));
});

test("11: he is told a reply failed, with Try again; a reader of the same note is told only that it waits", async () => {
  const his = await page(editor);
  assert.match(his, /id="note-theo"[^>]*data-state="failed"/);
  assert.match(his, /<p class="rp-note-stuck" role="status" hidden="">[\s\S]*?<button type="button" class="rp-note-retry">\s*Try again\s*<\/button>/);
  assert.match(his, /data-limit="\$10"/);
  const theirs = await page(null);
  assert.ok(!theirs.includes("data-state="), "no state for a reader");
  assert.ok(!theirs.includes("rp-note-stuck") && !theirs.includes("rp-note-retry") && !theirs.includes("data-limit"));
  assert.match(decode(theirs), /Waiting for the AI's reply\. It will appear here\./);
});

test("the review: failed, limit and left waiting say so to him with Try again; a reader sees his answers and Waiting", async () => {
  const words: Record<string, string> = {
    failed: "The AI’s reply failed. Your review is saved.",
    limit: "Today’s $10 limit for AI replies is reached. Your review is saved.",
    stuck: "No reply has been written yet.",
  };
  for (const [state, said] of Object.entries(words)) {
    const his = decode(await page(editor, review({ state })));
    assert.ok(his.includes(`data-why="${state}"`) && his.includes(said), state);
    assert.match(his, /<p class="rp-note-wait rp-review-wait" hidden="">/, "the Waiting line gives way to it");
    const theirs = decode(await page(null, review({ state })));
    assert.match(theirs, /<p class="rp-note-wait rp-review-wait">/);
    assert.ok(!theirs.includes("rp-review-stuck") && !theirs.includes("Try again") && !theirs.includes("rp-review-again") && !theirs.includes(said), state);
  }
  const writing = decode(await page(editor, review({ state: "writing" })));
  assert.match(writing, /<p class="rp-note-wait rp-review-wait">/);
  assert.match(writing, /<p class="rp-note-stuck rp-review-stuck" role="status" hidden="">/);
  const replied = decode(await page(editor, review({ state: null, reply: "Fair.\n\nNext time, fewer.", model: "claude-opus-5-5", costUsd: 0.004 })));
  assert.match(replied, /<small class="rp-noted-meta">Claude Opus 5\.5 · under \$0\.01<\/small>/);
  assert.ok(!decode(await page(null, review({ state: null, reply: "Fair.", model: "claude-opus-5-5", costUsd: 0.2 }))).includes("rp-noted-meta"));
});

test("notes.json: how each reply stands, its model and cost and the limit for him; to a reader only whether it waits", () => {
  const r = review({ state: "limit" });
  const his = notesTold(notes, r, true);
  assert.equal(his.limit, "$10");
  assert.equal(his.notes[0]!.state, null);
  assert.equal(his.notes[1]!.state, "failed");
  assert.deepEqual(his.notes[0]!.turns[1], { who: "ai", text: "Theo, mostly.", model: "Claude Fable 5.2", cost: "$0.19" });
  assert.equal(his.review!.state, "limit");
  const theirs = notesTold(notes, r, false);
  assert.ok(!("limit" in theirs));
  assert.ok(theirs.notes.every((n) => !("state" in n)));
  assert.deepEqual(theirs.notes[0]!.turns[1], { who: "ai", text: "Theo, mostly." });
  assert.equal(theirs.notes[1]!.waiting, true);
  assert.ok(!("state" in theirs.review!) && !("fixes" in theirs.review!));
});

test("the toasts: failed, limit and not answered are new kinds; \"Still waiting. Check back later\" is gone", () => {
  const site = readFileSync(new URL("../../../client/site.ts", import.meta.url), "utf8");
  for (const said of ["Waiting for the AI", "The AI replied. Open it", "The AI\\u2019s reply failed. Open it", "Daily limit reached. Open it", "Not answered yet. Open it"]) assert.ok(site.includes(said), said);
  assert.ok(!site.includes("Still waiting. Check back later"));
  const css = readFileSync(new URL("../../../client/site.css", import.meta.url), "utf8");
  assert.match(css, /\.rp-toast\[data-state="failed"\] \.rp-toast-open i \{ background: #a3260f; animation: none; \}/);
  assert.match(css, /\.rp-note-retry:disabled \{ opacity: 0\.35;/);
  assert.match(css, /\.rp-note-retry:focus-visible \{ outline: 2px solid var\(--ink\); outline-offset: 2px; \}/);
});

test("16: the skill, the watcher script and the two reply tools are gone; publishing writes no notes file", () => {
  const root = new URL("../../../../", import.meta.url);
  for (const gone of [".claude/skills/annotate-edition/SKILL.md", "scripts/watch-notes.sh", "src/worker/note-reply.ts", "src/worker/review-reply.ts"]) assert.ok(!existsSync(new URL(gone, root)), gone);
  const drafts = readFileSync(new URL("../../editionDrafts.ts", import.meta.url), "utf8");
  assert.ok(!/writeFile|notes\.json/.test(drafts));
});
