import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Drafts of Field Notes, from the card's acceptance criteria and the design's "What each action
// does": the Drafts section of /admin (its place in the list, its table, the question Publish and
// Delete ask first, the empty list), the word "Draft" in a draft's nameplate as its only mark, who
// may open a draft, which issue /report opens, the address and number a draft is given, and the two
// tighter gaps on every issue, Issue 01 included.

// The pages reach the database's modules when they are imported; nothing here touches a database.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { AdminPage, ADMIN_SECTIONS } = await import("./AdminPage.js");
const { ReportPage } = await import("./ReportPage.js");
const { fileEditions, newestFirst, visibleTo } = await import("../../editions.js");
const { dayAfter, freeSlug, numberAfter } = await import("../../editionDrafts.js");

const viewer = { id: "u1", email: "a@b.c", username: "jp", admin: true };
const drafts = [
  { slug: "2026-12-04-2", headline: "Cheaper models, pricier mistakes", window: { from: "2026-11-20", to: "2026-12-03" }, model: "claude-fable-5-2", createdAt: new Date("2026-12-04T20:47:00Z") },
  { slug: "2026-12-04", headline: "The agents went to work", window: { from: "2026-11-20", to: "2026-12-03" }, model: "claude-fable-5-2", createdAt: new Date("2026-12-04T15:12:00Z") },
];
const admin = async (list: typeof drafts, note: string | null = null) =>
  String(await (<AdminPage viewer={viewer} section="drafts" note={note} hidden={{ defaults: [] as never, q: "", found: [] }} videos={[]} names={null} drafts={{ drafts: list, next: 2, jobs: [], days: { from: "2026-11-20", to: "2026-12-03", today: "2026-12-04" } }} />).toString());
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

test("Drafts is the one section under Field Notes, at /admin/drafts, marked when it is open", async () => {
  const notes = ADMIN_SECTIONS.filter((s) => s.group === "Field Notes");
  assert.deepEqual(
    notes.map((s) => [s.id, s.title]),
    [["drafts", "Drafts"]],
  );
  const html = await admin(drafts);
  assert.match(html, /<a href="\/admin\/drafts" aria-current="page">Drafts<\/a>/);
  assert.match(html, /<h2>Drafts<\/h2>/);
});

test("every unpublished draft, newest first: its headline a link to its page in the same tab, its address, window and when it was made", async () => {
  const html = await admin(drafts);
  assert.match(html, /<h3>Unpublished \(<span class="nd-count">2<\/span>\)<\/h3>/);
  const rows = [...html.matchAll(/<tr><td class="note-name">([\s\S]*?)<\/tr>/g)].map((m) => m[1]!);
  assert.equal(rows.length, 2);
  assert.match(rows[0]!, /<a class="adm-link" href="\/report\/2026-12-04-2">Cheaper models, pricier mistakes<\/a>/);
  assert.ok(!/target=/.test(rows[0]!), "the same tab");
  assert.match(rows[0]!, /<span class="note-aka">\/report\/2026-12-04-2<\/span>/);
  assert.match(rows[0]!, /<td class="adm-col-covers">Nov 20 – Dec 3, 2026<\/td>/, "the window as the report's own dates line writes it");
  assert.match(rows[0]!, /<td class="adm-col-made"><time datetime="2026-12-04T20:47:00.000Z" data-local="true">Dec 4, 8:47 PM UTC<\/time><\/td>/, "when it was made, said again in the reader's own time by the page's script");
  assert.match(rows[0]!, /<span class="adm-draft-meta"><span>Nov 20 – Dec 3, 2026<\/span> · <time datetime="2026-12-04T20:47:00.000Z" data-local="true">/, "on a phone, the window and the time under the headline");
});

test("Publish and Delete are buttons that post, each asking first in the drawn words; Publish names the number it will get", async () => {
  const html = decode(await admin(drafts));
  const row = html.split('<tr><td class="note-name">')[1]!;
  const forms = [...row.matchAll(/<form method="post" action="([^"]+)" class="adm-do" data-confirm="([^"]+)"><input type="hidden" name="id" value="([^"]+)"\/><button type="submit" class="([^"]+)">([^<]+)<\/button><\/form>/g)].map((m) => m.slice(1));
  assert.deepEqual(forms, [
    ["/admin/drafts/publish", "Publish “Cheaper models, pricier mistakes” as Issue 02? Everyone will be able to read it at once, and it cannot be unpublished.", "2026-12-04-2", "adm-btn", "Publish"],
    ["/admin/drafts/delete", "Delete the draft “Cheaper models, pricier mistakes” (/report/2026-12-04-2)? This cannot be undone.", "2026-12-04-2", "adm-btn adm-btn-quiet", "Delete"],
  ]);
  // The question comes from the browser's own box: the page's script asks it before the form is sent.
  const script = readFileSync(join(import.meta.dirname, "..", "..", "..", "client", "site.ts"), "utf8");
  assert.match(script, /form\?\.dataset\.confirm && !window\.confirm\(form\.dataset\.confirm\)\) e\.preventDefault\(\)/);
});

test("the line saying what was done is plain words above the list; with no drafts the list says so", async () => {
  const done = await admin([drafts[1]!], "Published as Issue 02: “Cheaper models, pricier mistakes”. It is at /report/2026-12-04-2.");
  assert.match(decode(done), /<p class="adm-note" role="status">Published as Issue 02: “Cheaper models, pricier mistakes”. It is at \/report\/2026-12-04-2.<\/p>/);
  assert.match(done, /<h3>Unpublished \(<span class="nd-count">1<\/span>\)<\/h3>/);
  const none = await admin([]);
  assert.match(none, /<h3>Unpublished \(<span class="nd-count">0<\/span>\)<\/h3><p class="adm-empty">No drafts.<\/p>/);
  assert.ok(!none.includes("<table"));
  // The line is said once: the page's script takes it out of the address, so loading again does not say it again.
  const script = readFileSync(join(import.meta.dirname, "..", "..", "..", "client", "site.ts"), "utf8");
  assert.match(script, /url\.searchParams\.delete\("note"\)/);
});

const issue01 = fileEditions().find((e) => e.slug === "2026-11-20")!;
const report = async (e: typeof issue01) => String(await (<ReportPage edition={e} channels={new Map()} viewer={viewer} />).toString());

test("Issue 01 counts as published, as Issue 01", async () => {
  assert.equal(issue01.status, "published");
  assert.equal(issue01.number, 1);
  const html = await report(issue01);
  assert.match(html, /<span class="rp-issue">Issue 01<\/span>/);
  assert.match(html, /<title>The hard part moved · Silly Goose Field Notes, Issue 01/);
});

test("a draft's nameplate reads Draft where the issue number would be, and nothing else on the page marks it", async () => {
  const draft = { ...issue01, slug: "2026-12-04", status: "draft" as const, number: 0, headline: "The agents went to work", method: ["How it was made."], notes: [] };
  const html = await report(draft);
  assert.match(html, /<span class="rp-name">Field Notes<\/span><span class="rp-issue">Draft<\/span><span class="rp-dates">Covers videos from Nov 6 – 19, 2026<\/span>/);
  assert.match(html, /<title>The agents went to work · Silly Goose Field Notes, Draft/);
  const page = html.replace(/<title>[^<]*<\/title>/, "").replace(/<span class="rp-issue">Draft<\/span>/, "");
  assert.ok(!/\bdraft\b/i.test(page.replace(/<[^>]+>/g, " ")), "no other word of it");
  assert.ok(!/Publish|>Delete</.test(page), "no Publish or Delete on the draft's own page");
  const published = await report({ ...draft, status: "published", number: 2 });
  assert.match(published, /<span class="rp-issue">Issue 02<\/span>/);
});

test("a draft opens for an administrator alone; to anyone else it does not exist", () => {
  const draft = { ...issue01, status: "draft" as const };
  assert.equal(visibleTo(draft, true), true);
  assert.equal(visibleTo(draft, false), false);
  assert.equal(visibleTo(issue01, false), true);
});

test("/report and the home page open the published issue with the latest window, never a draft", () => {
  const at = (slug: string, to: string, status: "draft" | "published", number: number) => ({ ...issue01, slug, window: { from: "x", to }, status, number });
  const all = [issue01, at("2026-12-04", "2026-12-03", "draft", 0), at("2026-12-18", "2026-12-17", "draft", 0), at("2026-12-04-2", "2026-12-03", "published", 2)].sort(newestFirst);
  assert.equal(all.find((e) => e.status === "published")?.slug, "2026-12-04-2");
  assert.equal([issue01, at("2026-12-04", "2026-12-03", "draft", 0)].sort(newestFirst).find((e) => e.status === "published")?.slug, "2026-11-20", "while a draft is unpublished, Issue 01 is still the latest");
});

test("a draft's address is the day after its window ends, with -2, -3 and so on when that is taken; the number is one above the highest published", () => {
  assert.equal(dayAfter("2026-12-03"), "2026-12-04");
  assert.equal(dayAfter("2026-12-31"), "2027-01-01");
  assert.equal(freeSlug("2026-12-04", new Set()), "2026-12-04");
  assert.equal(freeSlug("2026-12-04", new Set(["2026-12-04"])), "2026-12-04-2");
  assert.equal(freeSlug("2026-12-04", new Set(["2026-12-04", "2026-12-04-2"])), "2026-12-04-3");
  assert.equal(numberAfter([1]), 2);
  assert.equal(numberAfter([1, 3, 2]), 4);
});

test("the drafts are kept in a table of their own, made by a migration the release step runs", () => {
  const root = join(import.meta.dirname, "..", "..", "..", "..", "drizzle");
  const journal = JSON.parse(readFileSync(join(root, "meta", "_journal.json"), "utf8")) as { entries: { when: number; tag: string }[] };
  const entry = journal.entries.find((e) => e.tag.endsWith("_editions"));
  assert.ok(entry);
  for (let i = 1; i < journal.entries.length; i++) assert.ok(journal.entries[i]!.when > journal.entries[i - 1]!.when);
  const sql = readFileSync(join(root, `${entry.tag}.sql`), "utf8");
  assert.match(sql, /CREATE TABLE "editions"/);
  assert.match(sql, /CREATE UNIQUE INDEX "editions_number"/, "two issues can never share a number");
});

test("on every issue, the gap above the chips is 12px, and below them 27px on a wide screen and 19px on a phone", () => {
  const css = readFileSync(join(import.meta.dirname, "..", "..", "..", "client", "site.css"), "utf8");
  assert.match(css, /\.rp-facts \{ margin-top: 12px;/);
  assert.match(css, /\.rp-brief \{ margin: calc\(var\(--rp-section-gap\) \/ 2\) 0 0;/);
  assert.match(css, /\.report \{[^}]*--rp-section-gap: 54px;/, "half of 54 is 27");
  assert.match(css, /@media \(max-width: 640px\) \{[\s\S]*?\.report \{ --rp-section-gap: 38px; \}/, "half of 38 is 19");
});
