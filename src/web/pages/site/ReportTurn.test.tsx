import { test } from "node:test";
import assert from "node:assert/strict";

// Previous and next issue, from the card's acceptance criteria 1 to 7 and the design's "What each
// action does": the line under the nameplate of a published issue, which issue each link leads to,
// the missing side left out, and nothing on a draft, an only issue, or leading to a draft.

process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { ReportPage } = await import("./ReportPage.js");
const { fileEditions, neighbours, newestFirst } = await import("../../editions.js");
const { readFileSync } = await import("node:fs");
const { join } = await import("node:path");

const base = fileEditions().find((e) => e.slug === "2026-11-20")!;
const issue = (slug: string, number: number, from: string, to: string, status: "draft" | "published" = "published") => ({ ...base, slug, number, status, window: { from, to } });
const one = issue("2026-11-20", 1, "2026-11-06", "2026-11-19");
const two = issue("2026-12-04", 2, "2026-11-20", "2026-12-03");
const three = issue("2026-12-18", 3, "2026-12-04", "2026-12-17");
const draft = issue("2027-01-01", 0, "2026-12-18", "2026-12-31", "draft");
const all = [one, three, draft, two]; // in no order at all

const page = async (e: typeof base, turn?: ReturnType<typeof neighbours>) => String(await (<ReportPage edition={{ ...e, notes: [] }} channels={new Map()} viewer={null} turn={turn} />).toString());
const turnOf = (html: string) => html.match(/<nav class="rp-turn"[\s\S]*?<\/nav>/)?.[0] ?? null;

test("each published issue's neighbours are the published issues either side of it by the last day they cover; a draft is never one", () => {
  assert.deepEqual(neighbours(all, "2026-12-04"), { previous: { slug: "2026-11-20", number: 1, window: one.window }, next: { slug: "2026-12-18", number: 3, window: three.window } });
  assert.equal(neighbours(all, "2026-11-20").previous, null, "the earliest has no previous");
  assert.equal(neighbours(all, "2026-11-20").next?.slug, "2026-12-04");
  assert.equal(neighbours(all, "2026-12-18").next, null, "the latest has no next, though a draft covers later days");
  assert.equal(neighbours(all, "2026-12-18").previous?.slug, "2026-12-04");
  assert.deepEqual(neighbours(all, "2027-01-01"), { previous: null, next: null }, "a draft has none");
  assert.deepEqual(neighbours([one], "2026-11-20"), { previous: null, next: null }, "an only issue has none");
  assert.deepEqual(neighbours(all, "nowhere"), { previous: null, next: null });
});

test("issues are ordered by the last day covered, ties by number, whatever their numbers", () => {
  // Numbered out of order with the days they cover: the days decide.
  const early = issue("a", 9, "2026-01-01", "2026-01-14");
  const late = issue("b", 2, "2026-01-15", "2026-01-28");
  assert.equal(neighbours([early, late], "a").next?.slug, "b");
  assert.equal(neighbours([early, late], "b").previous?.slug, "a");
  // The same last day: the higher number is the later.
  const x = issue("x", 4, "2026-02-01", "2026-02-14");
  const y = issue("y", 5, "2026-02-03", "2026-02-14");
  assert.equal(neighbours([x, y], "x").next?.slug, "y");
  assert.equal(neighbours([x, y], "y").previous?.slug, "x");
});

test("the menu's Bi-Weekly Report opens the published issue whose coverage ends latest, never a draft", () => {
  // /report redirects to the first published issue in newestFirst order (routes/report.tsx).
  const latest = [...all].sort(newestFirst).find((e) => e.status === "published");
  assert.equal(latest?.slug, "2026-12-18");
  assert.equal([...all].sort(newestFirst)[0]?.slug, "2027-01-01", "the draft is the newest of all, and is passed over");
  const source = readFileSync(join(import.meta.dirname, "..", "..", "routes", "report.tsx"), "utf8");
  assert.match(source, /reportRoutes\.get\("\/report", async \(c\) => \{\n  const latest = await latestPublished\(\);/);
});

test("the middle issue's line has both links, each naming its issue and its days, the previous on the left", async () => {
  const html = turnOf(await page(two, neighbours(all, two.slug)))!;
  assert.match(html, /^<nav class="rp-turn" aria-label="Other issues">/);
  assert.match(html, /<a class="rp-turn-prev" href="\/report\/2026-11-20" aria-label="Previous issue: Issue 01, covering Nov 6 – 19, 2026"><span aria-hidden="true">←<\/span>Issue 01<\/a>/);
  assert.match(html, /<a class="rp-turn-next" href="\/report\/2026-12-18" aria-label="Next issue: Issue 03, covering Dec 4 – 17, 2026">Issue 03<span aria-hidden="true">→<\/span><\/a>/);
  assert.ok(html.indexOf("rp-turn-prev") < html.indexOf("rp-turn-next"));
});

test("the line sits under the nameplate, above the line about what the page is", async () => {
  const html = await page(two, neighbours(all, two.slug));
  assert.ok(html.indexOf('class="rp-plate"') < html.indexOf('class="rp-turn"'));
  assert.ok(html.indexOf('class="rp-turn"') < html.indexOf('class="rp-kicker"'));
});

test("the earliest issue offers only Next, the latest only Previous: the missing side is not in the page", async () => {
  const first = turnOf(await page(one, neighbours(all, one.slug)))!;
  assert.match(first, /rp-turn-next/);
  assert.ok(!first.includes("rp-turn-prev") && !first.includes("Previous"));
  const last = turnOf(await page(three, neighbours(all, three.slug)))!;
  assert.match(last, /rp-turn-prev/);
  assert.ok(!last.includes("rp-turn-next") && !last.includes("Next issue"));
});

test("an only published issue shows no line, and a draft's page shows none, nor does any page lead to a draft", async () => {
  assert.equal(turnOf(await page(one, neighbours([one, draft], one.slug))), null, "one published issue, a draft beside it");
  assert.equal(turnOf(await page(one)), null, "no neighbours given");
  // A draft's page, even if it were handed neighbours, shows no line.
  assert.equal(turnOf(await page(draft, { previous: neighbours(all, two.slug).previous, next: neighbours(all, two.slug).next })), null);
  for (const e of [one, two, three]) assert.ok(!(await page(e, neighbours(all, e.slug))).includes("/report/2027-01-01"), `${e.slug} does not link to the draft`);
});

test("the links need no sideways room on a phone, and keep their place on every issue", () => {
  const css = readFileSync(join(import.meta.dirname, "..", "..", "..", "client", "site.css"), "utf8");
  assert.match(css, /\.rp-turn \{ display: flex; justify-content: space-between;/);
  assert.match(css, /\.report \.rp-turn \.rp-turn-next \{ margin-left: auto; \}/, "Next stays to the right when it is the only one");
  assert.match(css, /@media \(max-width: 640px\) \{\n  \.rp-turn \{ margin-top: 0; \}\n  \.report \.rp-turn a \{ padding: 14px 0; \}/, "a taller target on a phone");
  assert.match(css, /\.report \.rp-turn a:focus-visible \{ outline: 2px solid var\(--ink\)/);
  assert.match(css, /\.report \.rp-turn \.rp-turn-prev:hover span \{ transform: translateX\(-3px\); \}/);
  assert.match(css, /\.report \.rp-turn \.rp-turn-next:hover span \{ transform: translateX\(3px\); \}/);
});

test("no keyboard shortcut moves between issues: the page's script does not read the left and right arrows for it", () => {
  const script = readFileSync(join(import.meta.dirname, "..", "..", "..", "client", "site.ts"), "utf8");
  assert.ok(!/rp-turn/.test(script), "the links are plain links");
});
