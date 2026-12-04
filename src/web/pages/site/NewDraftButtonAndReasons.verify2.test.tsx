import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Verify J050, round 2: the two differences from the design that round 1 found. A disabled New
// draft button "does neither" of what the button does under the pointer (artboards 14 and 18),
// and a row that was not written gives one of the design's four reasons, word for word (artboard 20).

process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { reasonOf, NO_MODEL } = await import("../../../edition/run.js");
const { AN_HOUR } = await import("../../../shared/draftDays.js");

const css = readFileSync(new URL("../../../client/site.css", import.meta.url), "utf8");

test("under the pointer a disabled New draft button keeps the background it rests with", () => {
  // At rest: the ink button, at 40% when disabled.
  assert.match(css, /\.adm-new\s*\{[^}]*background:\s*var\(--ink\)/);
  assert.match(css, /\.adm-new:disabled\s*\{[^}]*opacity:\s*0\.4/);
  // Every admin button takes a tint under the pointer; the disabled New draft button must be given
  // its own resting colour back, by a rule that comes after that one and is at least as specific.
  const tint = css.search(/\.adm-btn:hover\s*\{[^}]*background/);
  const kept = css.search(/\.adm-new:disabled:hover\s*\{[^}]*background(-color)?:\s*var\(--ink\)/);
  assert.ok(tint >= 0, "the admin buttons' hover rule is in the stylesheet");
  assert.ok(kept > tint, "a disabled New draft button is given its resting background back, after the hover tint");
  // And the black it goes to when it can be pressed is for the enabled button alone.
  assert.match(css, /\.adm-new:not\(:disabled\):hover\s*\{[^}]*background(-color)?:\s*#000/);
  assert.doesNotMatch(css, /\.adm-new:hover\s*\{/);
});

test("the reasons a draft was not written are the design's, word for word", () => {
  const usage = { input_tokens: 1, output_tokens: 1 };
  const failed = (problems: string[], why: string) => reasonOf({ ok: false, why, problems, usage, costUsd: null } as Parameters<typeof reasonOf>[0]);
  assert.equal(failed(["one problem", "another"], "the draft still failed 2 checks after it was sent back once"), "The draft failed its checks twice.");
  assert.equal(NO_MODEL, "The model could not be reached.");
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  assert.ok(src("../../../edition/run.ts").includes('"No analysed videos from those days."'));
  assert.equal(AN_HOUR, "No result after an hour.");
  // The old wording is gone from the product.
  for (const p of ["../../../edition/run.ts", "../../editionJobs.ts", "./AdminPage.tsx"]) assert.ok(!src(p).includes("The checks failed twice."), p);
});
