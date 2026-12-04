import { test } from "node:test";
import assert from "node:assert/strict";

// Verify J050: previous and next on an issue, the admin menu, and the New draft button, written
// from the spec's acceptance criteria.

// The pages reach the database's modules when they are imported; nothing here touches a database.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { neighbours, newestFirst, fileEditions } = await import("../../editions.js");
const { ReportPage } = await import("./ReportPage.js");
const { ADMIN_SECTIONS, AdminPage } = await import("./AdminPage.js");
const { defaultDays, daysError } = await import("../../../shared/draftDays.js");
const { tooLong } = await import("../../editionJobs.js");

type Status = "published" | "draft";
const issue = (slug: string, number: number, from: string, to: string, status: Status = "published") => ({ slug, number, status, window: { from, to } });
const one = issue("2026-11-20", 1, "2026-11-06", "2026-11-19");
const two = issue("2026-12-04", 2, "2026-11-20", "2026-12-03");
const three = issue("2026-12-18", 3, "2026-12-04", "2026-12-17");
const draft = issue("2027-01-01", 0, "2026-12-18", "2026-12-31", "draft");

// Criteria 1 and 2
test("the latest issue is the published one whose coverage ends latest, whatever its number, and never a draft", () => {
  const renumbered = issue("2026-10-01", 9, "2026-09-10", "2026-09-30");
  const latest = [one, draft, renumbered, three, two].sort(newestFirst).find((e) => e.status === "published");
  assert.equal(latest?.slug, three.slug);
});

// Criteria 3 and 4
test("of three published issues the middle one has both neighbours, the earliest only a next, the latest only a previous", () => {
  const all = [three, one, two];
  assert.deepEqual(neighbours(all, two.slug), { previous: { slug: one.slug, number: 1, window: one.window }, next: { slug: three.slug, number: 3, window: three.window } });
  assert.deepEqual(neighbours(all, one.slug), { previous: null, next: { slug: two.slug, number: 2, window: two.window } });
  assert.deepEqual(neighbours(all, three.slug), { previous: { slug: two.slug, number: 2, window: two.window }, next: null });
});

test("issues are in the order of the last day they cover, ties by number, not in the order of their numbers", () => {
  // Issue 3 covers the earliest days; 4 and 5 end on the same day.
  const early = issue("a", 3, "2026-10-01", "2026-10-14");
  const tieLow = issue("b", 4, "2026-12-04", "2026-12-17");
  const tieHigh = issue("c", 5, "2026-12-10", "2026-12-17");
  const all = [one, two, early, tieLow, tieHigh];
  assert.equal(neighbours(all, one.slug).previous?.slug, "a");
  assert.equal(neighbours(all, two.slug).next?.slug, "b");
  assert.equal(neighbours(all, "b").next?.slug, "c");
  assert.equal(neighbours(all, "c").next, null);
});

// Criteria 5 and 6
test("the only published issue has no neighbours; a draft has none and is nobody's neighbour", () => {
  assert.deepEqual(neighbours([one], one.slug), { previous: null, next: null });
  assert.deepEqual(neighbours([one, draft], one.slug), { previous: null, next: null });
  assert.deepEqual(neighbours([one, two, draft], draft.slug), { previous: null, next: null });
  assert.equal(neighbours([one, two, draft], two.slug).next, null);
  const between = issue("mid", 0, "2026-11-10", "2026-11-25", "draft");
  assert.equal(neighbours([one, two, between], one.slug).next?.slug, two.slug);
});

const base = fileEditions()[0]!;
const page = async (o: { status?: Status; turn?: ReturnType<typeof neighbours>; admin?: boolean }) =>
  String(await (<ReportPage edition={{ ...base, status: o.status ?? "published" }} review={null} channels={new Map()} viewer={o.admin ? { id: "u1", email: "a@b.c", username: "jp", admin: true } : null} turn={o.turn} />).toString());
const turnLinks = (html: string) => {
  const nav = html.match(/<nav class="rp-turn"[\s\S]*?<\/nav>/)?.[0] ?? "";
  return [...nav.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ href: m[1], says: m[2]!.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() }));
};

test("an issue's page links to the previous and the next issue by name, at its top", async () => {
  const html = await page({ turn: neighbours([one, two, three], two.slug) });
  assert.deepEqual(turnLinks(html), [
    { href: "/report/2026-11-20", says: "← Issue 01" },
    { href: "/report/2026-12-18", says: "Issue 03 →" },
  ]);
  assert.ok(html.indexOf('class="rp-turn"') < html.indexOf("<h1"), "the links are above the headline");
});

test("a missing direction is not in the page, and with no neighbours there is no line at all", async () => {
  assert.deepEqual(turnLinks(await page({ turn: neighbours([one, two, three], one.slug) })), [{ href: "/report/2026-12-04", says: "Issue 02 →" }]);
  assert.deepEqual(turnLinks(await page({ turn: neighbours([one, two, three], three.slug) })), [{ href: "/report/2026-12-04", says: "← Issue 02" }]);
  const alone = await page({ turn: neighbours([one], one.slug) });
  assert.ok(!alone.includes("rp-turn"));
});

test("a draft's page has no previous or next, for an administrator too", async () => {
  const html = await page({ status: "draft", admin: true, turn: { previous: { slug: one.slug, number: 1, window: one.window }, next: null } });
  assert.ok(!html.includes('class="rp-turn"'));
});

// Criterion 8
test("Analyses lists YouTube Channels, Channel Checks, Rerun an Analysis, Names and Nicknames; Field Notes only Drafts; addresses unchanged", () => {
  const of = (group: string) => ADMIN_SECTIONS.filter((s) => s.group === group).map((s) => `${s.id}:${s.title}`);
  assert.deepEqual(of("Analyses"), ["channels:YouTube Channels", "checks:Channel Checks", "rerun:Rerun an Analysis", "names:Names and Nicknames"]);
  assert.deepEqual(of("Field Notes"), ["drafts:Drafts"]);
  // Criterion 9: plain /admin opens the first section.
  assert.equal(ADMIN_SECTIONS[0].id, "drafts");
});

const viewer = { id: "u1", email: "a@b.c", username: "jp", admin: true };
const days = { from: "2026-11-20", to: "2026-12-03", today: "2026-12-04" };
type Job = { id: string; from: string; to: string; status: "writing" | "failed"; reason: string | null; startedAt: Date };
const aDraft = { slug: "2026-11-27", headline: "The model nobody uses", window: { from: "2026-11-13", to: "2026-11-26" }, model: "claude-fable-5-2", createdAt: new Date("2026-11-27T15:02:00Z") };
const admin = async (jobs: Job[], drafts = [aDraft]) =>
  String(await (<AdminPage viewer={viewer} section="drafts" note={null} hidden={{ defaults: [] as never, q: "", found: [] }} videos={[]} names={null} drafts={{ drafts, next: 2, jobs, days }} />).toString());
const rows = (html: string) => [...(html.match(/<tbody>[\s\S]*?<\/tbody>/)?.[0] ?? "").matchAll(/<tr[\s\S]*?<\/tr>/g)].map((m) => m[0]);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

test("the admin's list of sections reads in that order on the page", async () => {
  const html = await admin([]);
  const order = ["Drafts", "Hidden for Everyone", "YouTube Channels", "Channel Checks", "Rerun an Analysis", "Names and Nicknames"].map((t) => html.indexOf(`>${t}</a>`));
  assert.ok(order.every((at) => at > 0), "every section is linked");
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  for (const id of ["drafts", "hidden", "channels", "checks", "rerun", "names"]) assert.ok(html.includes(`href="/admin/${id}"`), `/admin/${id}`);
});

// Criterion 10
test("the days are filled in as the day after the latest issue ends, and 13 days on or yesterday if that is earlier", () => {
  assert.deepEqual(defaultDays("2026-11-19", "2026-12-25"), { from: "2026-11-20", to: "2026-12-03" });
  assert.deepEqual(defaultDays("2026-11-19", "2026-12-04"), { from: "2026-11-20", to: "2026-12-03" });
  assert.deepEqual(defaultDays("2026-11-19", "2026-11-28"), { from: "2026-11-20", to: "2026-11-27" });
  assert.deepEqual(defaultDays("2026-12-25", "2027-01-03"), { from: "2026-12-26", to: "2027-01-02" });
});

test("the Drafts section has a New draft button and a box with a first and a last day, filled in", async () => {
  const html = await admin([]);
  assert.match(html, /<button[^>]*class="[^"]*adm-new[^"]*"[^>]*>\s*New draft\s*<\/button>/);
  assert.match(html, /<input[^>]*name="from"[^>]*value="2026-11-20"/);
  assert.match(html, /<input[^>]*name="to"[^>]*value="2026-12-03"/);
  assert.ok(!/<button[^>]*adm-new[^>]*disabled/.test(html), "the button can be pressed when nothing is being written");
});

// Criterion 11
test("a missing day, a last day before the first, and a last day after today are each refused with a reason; today is allowed", () => {
  const today = "2026-12-04";
  for (const [from, to] of [["", "2026-12-03"], ["2026-11-20", ""], ["", ""], ["2026-12-03", "2026-11-20"], ["2026-11-20", "2026-12-05"], ["2026-11-31", "2026-12-03"]]) {
    const bad = daysError(from, to, today);
    assert.ok(bad && bad.message.length > 5, `${from} to ${to} is refused, saying why`);
  }
  assert.equal(daysError("2026-11-20", "2026-12-04", today), null);
  assert.equal(daysError("2026-12-04", "2026-12-04", today), null);
  assert.equal(daysError("2026-11-20", "2026-12-03", today), null);
});

// Criteria 12 and 16
test("a draft being written is a row at the top with its days and no link, Publish or Delete, and the button cannot start another", async () => {
  const html = await admin([{ id: "11111111-1111-4111-8111-111111111111", from: "2026-11-20", to: "2026-12-03", status: "writing", reason: null, startedAt: new Date("2026-12-04T14:14:00Z") }]);
  const [first, second] = rows(html);
  assert.match(text(first!), /Being written/);
  assert.match(text(first!), /Nov 20 – Dec 3, 2026/);
  assert.ok(!/<a |<button|<form/.test(first!), "nothing in the row can be pressed");
  assert.match(text(second!), /The model nobody uses/);
  assert.match(html, /Unpublished \(<span[^>]*>1<\/span>\)/, "the count is of drafts, and this is not one yet");
  assert.match(html, /<button[^>]*adm-new[^>]*disabled/);
});

// Criterion 15
test("a draft that was not written says why and can be removed, and is not a draft", async () => {
  const html = await admin([{ id: "22222222-2222-4222-8222-222222222222", from: "2026-10-01", to: "2026-10-05", status: "failed", reason: "No analysed videos from those days.", startedAt: new Date("2026-12-04T14:14:00Z") }], []);
  const [row] = rows(html);
  assert.match(text(row!), /Not written/);
  assert.match(text(row!), /No analysed videos from those days\./);
  assert.match(row!, /action="\/admin\/drafts\/remove"/);
  assert.match(text(row!), /Remove/);
  assert.ok(!/Publish|Delete|<a /.test(row!));
  assert.match(html, /Unpublished \(<span[^>]*>0<\/span>\)/);
  assert.ok(!/<button[^>]*adm-new[^>]*disabled/.test(html), "a failed row does not stop a new draft being started");
});

test("an attempt with no result after an hour has gone on too long", () => {
  const started = new Date("2026-12-04T14:00:00Z");
  assert.equal(tooLong(started, new Date("2026-12-04T14:59:59Z")), false);
  assert.equal(tooLong(started, new Date("2026-12-04T15:00:00Z")), true);
});

// The design (artboard 20) gives the four reasons a row may show, word for word.
test("a draft whose checks failed twice says so in the design's words", async () => {
  const { reasonOf } = await import("../../../edition/run.js");
  const usage = { input_tokens: 0, output_tokens: 0 };
  assert.equal(reasonOf({ ok: false, why: "the draft still failed 1 check after it was sent back once", problems: ["a problem"], usage, costUsd: null }), "The draft failed its checks twice.");
});
