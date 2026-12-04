import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Writing a draft from /admin/drafts, from the card's acceptance criteria 8 to 18 and the design's
// "What each action does": the admin menu's order, the New draft button and the box it opens, the row
// of a draft being written and of one not written, who may see or start any of it, and what the
// page's script does with each press (read from the script itself, which a browser runs).

process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
process.env.ANTHROPIC_API_KEY = ""; // set but empty, so that a developer's own .env cannot fill it in
const { AdminPage, ADMIN_SECTIONS, DraftsList } = await import("./AdminPage.js");
const { adminRoutes } = await import("../../routes/admin.js");
const { tooLong, GIVE_UP_MS, todayUtc } = await import("../../editionJobs.js");
const { writeEdition, reasonOf, NO_MODEL } = await import("../../../edition/run.js");

const viewer = { id: "u1", email: "a@b.c", username: "jp", admin: true };
const days = { from: "2026-11-20", to: "2026-12-03", today: "2026-12-04" };
const draft = { slug: "2026-11-27", headline: "The model nobody uses", window: { from: "2026-11-13", to: "2026-11-26" }, model: "claude-fable-5-2", createdAt: new Date("2026-11-27T09:02:00Z") };
const writing = { id: "11111111-1111-4111-8111-111111111111", from: "2026-11-20", to: "2026-12-03", status: "writing" as const, reason: null, startedAt: new Date("2026-12-04T14:14:00Z") };
const failed = { id: "22222222-2222-4222-8222-222222222222", from: "2026-11-20", to: "2026-12-03", status: "failed" as const, reason: "No analysed videos from those days.", startedAt: new Date("2026-12-04T14:14:00Z") };

const admin = async (section: (typeof ADMIN_SECTIONS)[number]["id"], list: (typeof draft)[], jobs: (typeof writing | typeof failed)[] = []) =>
  String(await (<AdminPage viewer={viewer} section={section} note={null} hidden={{ defaults: { rows: [] } as never, q: "", found: [] }} videos={[]} names={null} drafts={section === "drafts" ? { drafts: list, next: 2, jobs, days } : null} />).toString());
const list = async (drafts: (typeof draft)[], jobs: (typeof writing | typeof failed)[]) => String(await (<DraftsList drafts={drafts} next={2} jobs={jobs} days={days} />).toString());
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const script = readFileSync(join(import.meta.dirname, "..", "..", "..", "client", "drafts.ts"), "utf8");

test("the admin menu: Field Notes holds only Drafts, and Analyses lists YouTube Channels, Channel Checks, Rerun an Analysis, Names and Nicknames, in that order; the addresses are as they were", () => {
  const groups = [...new Set(ADMIN_SECTIONS.map((s) => s.group))];
  assert.deepEqual(groups, ["Field Notes", "Accounts", "Analyses"]);
  assert.deepEqual(ADMIN_SECTIONS.filter((s) => s.group === "Field Notes").map((s) => s.title), ["Drafts"]);
  assert.deepEqual(ADMIN_SECTIONS.filter((s) => s.group === "Analyses").map((s) => s.title), ["YouTube Channels", "Channel Checks", "Rerun an Analysis", "Names and Nicknames"]);
  assert.deepEqual(
    Object.fromEntries(ADMIN_SECTIONS.map((s) => [s.id, s.title])),
    { drafts: "Drafts", hidden: "Hidden for Everyone", channels: "YouTube Channels", checks: "Channel Checks", rerun: "Rerun an Analysis", names: "Names and Nicknames" },
  );
});

test("the menu is drawn in that order, a section's link at its own address; plain /admin opens the first section, Drafts", async () => {
  const html = await admin("channels", []);
  const nav = html.match(/<nav class="adm-nav"[\s\S]*?<\/nav>/)![0];
  assert.deepEqual([...nav.matchAll(/<p class="adm-group-name">([^<]+)<\/p>/g)].map((m) => m[1]), ["Field Notes", "Accounts", "Analyses"]);
  assert.deepEqual([...nav.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]), [
    ["/admin/drafts", "Drafts"],
    ["/admin/hidden", "Hidden for Everyone"],
    ["/admin/channels", "YouTube Channels"],
    ["/admin/checks", "Channel Checks"],
    ["/admin/rerun", "Rerun an Analysis"],
    ["/admin/names", "Names and Nicknames"],
  ]);
  assert.match(nav, /<a href="\/admin\/channels" aria-current="page">YouTube Channels<\/a>/);
  assert.equal(ADMIN_SECTIONS[0]!.id, "drafts");
  const route = readFileSync(join(import.meta.dirname, "..", "..", "routes", "admin.tsx"), "utf8");
  assert.match(route, /adminRoutes\.get\("\/admin", async \(c\) => \(\(await admin\(c\)\) \? c\.redirect\(`\/admin\/\$\{ADMIN_SECTIONS\[0\]!\.id\}`\)/);
});

test("the Drafts section has a New draft button that opens a dialog, with the box's two days and today as the page gives them; other sections have none", async () => {
  const html = await admin("drafts", [draft]);
  assert.match(html, /<header class="adm-head adm-head-acts"><h2>Drafts<\/h2><button type="button" class="adm-btn adm-new" aria-haspopup="dialog" data-from="2026-11-20" data-to="2026-12-03" data-today="2026-12-04">New draft<\/button><\/header>/);
  assert.ok(!/adm-new[^>]*disabled/.test(html), "nothing is being written, so it works");
  assert.ok(!(await admin("checks", [])).includes("adm-new"));
});

test("the box asks for a first day and a last day, filled in, none after today; a line counts them; Write the draft and Cancel; the empty message is hidden", async () => {
  const html = await admin("drafts", []);
  const box = html.match(/<dialog class="prompt about nd"[\s\S]*?<\/dialog>/)![0];
  assert.match(box, /<h2 class="prompt-title" id="nd-title">New Draft<\/h2>/);
  assert.match(box, /<label class="pf-label" for="nd-from">First day<\/label><input id="nd-from" class="name-input" name="from" type="date" value="2026-11-20" max="2026-12-04"\/>/);
  assert.match(box, /<label class="pf-label" for="nd-to">Last day<\/label><input id="nd-to" class="name-input" name="to" type="date" value="2026-12-03" max="2026-12-04"\/>/);
  assert.match(box, /<p class="pf-hint nd-hint">14 days\. Days are counted in UTC; today is Dec 4\.<\/p>/);
  assert.match(box, /<p class="name-msg" role="alert" hidden(="")?><\/p>/);
  assert.match(box, /<button type="submit" class="name-go">Write the draft<\/button><button type="button" class="name-later nd-cancel">Cancel<\/button>/);
  assert.match(box, /aria-label="Close"/);
  assert.match(box, /<form class="about-body pf-edit-form nd-form" novalidate(="")?>/, "the script checks the days, not the browser");
  assert.ok(!(await admin("hidden", [])).includes("dialog class=\"prompt about nd\""));
});

test("a draft being written is a row with its days and 'Being written', no link, no Publish, no Delete; the button is disabled and says why; the count is of finished drafts", async () => {
  const html = await admin("drafts", [draft], [writing]);
  assert.match(html, /<button type="button" class="adm-btn adm-new" aria-haspopup="dialog" disabled(="")? title="A draft is being written"/);
  const rows = [...html.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/g)].map((m) => m[0]).filter((r) => !r.includes("<th"));
  assert.equal(rows.length, 2);
  const row = rows[0]!;
  assert.match(row, /^<tr data-row="writing" data-job="11111111-/, "at the top");
  assert.match(row, /<span class="adm-writing" role="status"><i aria-hidden="true"><\/i>Being written<\/span>/);
  assert.match(row, /<td class="adm-col-covers">Nov 20 – Dec 3, 2026<\/td>/);
  assert.match(row, /Started <time datetime="2026-12-04T14:14:00.000Z" data-local="true">/);
  assert.ok(!/<a |<button|<form/.test(row), "nothing to press");
  assert.match(html, /<h3>Unpublished \(<span class="nd-count">1<\/span>\)<\/h3>/);
  assert.match(await list([draft], [writing]), /^<section class="adm-set" data-writing="true">/);
  assert.match(await list([draft], []), /^<section class="adm-set" data-writing="false">/);
});

test("with nothing but a draft being written, the table shows it, and the count is 0", async () => {
  const html = await list([], [writing]);
  assert.match(html, /<span class="nd-count">0<\/span>/);
  assert.match(html, /data-row="writing"/);
  assert.ok(!html.includes("No drafts."));
});

test("a disabled New draft button does nothing under the pointer: its resting colour is kept", () => {
  const css = readFileSync(join(import.meta.dirname, "..", "..", "..", "client", "site.css"), "utf8");
  assert.match(css, /\.adm-new:disabled:hover \{ background-color: var\(--ink\); \}/);
});

test("a draft not written says so with the reason, and has Remove alone: a plain button that posts, asking nothing", async () => {
  const html = decode(await admin("drafts", [draft], [failed]));
  assert.ok(!/adm-new[^>]*disabled/.test(html), "the button works again");
  const row = html.match(/<tr data-row="failed"[\s\S]*?<\/tr>/)![0];
  assert.match(row, /<span class="adm-failed">Not written<\/span><span class="adm-why">No analysed videos from those days\.<\/span>/);
  assert.match(row, /<form method="post" action="\/admin\/drafts\/remove" class="adm-do"><input type="hidden" name="id" value="22222222-2222-4222-8222-222222222222"\/><button type="submit" class="adm-btn adm-btn-quiet">Remove<\/button><\/form>/);
  assert.ok(!row.includes("data-confirm") && !/<a /.test(row), "no question, no link");
  assert.ok(!row.includes("Publish") && !row.includes("Delete"));
});

test("a finished draft is an ordinary row, with its headline linking to its page, Publish and Delete", async () => {
  const html = decode(await list([draft], []));
  assert.match(html, /<a class="adm-link" href="\/report\/2026-11-27">The model nobody uses<\/a>/);
  assert.match(html, /action="\/admin\/drafts\/publish"/);
  assert.match(html, /action="\/admin\/drafts\/delete"/);
});

test("a window over an hour with no result is put down as failed", () => {
  const start = new Date("2026-12-04T10:00:00Z");
  assert.equal(GIVE_UP_MS, 3600_000);
  assert.equal(tooLong(start, new Date("2026-12-04T10:59:59Z")), false);
  assert.equal(tooLong(start, new Date("2026-12-04T11:00:00Z")), true);
  assert.equal(todayUtc(new Date("2026-12-04T23:59:59Z")), "2026-12-04");
  assert.equal(todayUtc(new Date("2026-12-05T00:00:01Z")), "2026-12-05");
});

test("someone who is not an administrator cannot see the section, ask for the list, or start a draft: to them none of it exists", async () => {
  // No sign-in at all (a signed-in person who is no administrator is answered the same, by the same check).
  for (const [method, path] of [["GET", "/admin"], ["GET", "/admin/drafts"], ["GET", "/admin/drafts/rows"], ["POST", "/admin/drafts/new"], ["POST", "/admin/drafts/remove"], ["POST", "/admin/drafts/publish"]] as const) {
    const res = await adminRoutes.request(path, { method, headers: { "content-type": "application/json", origin: "http://localhost" }, body: method === "POST" ? JSON.stringify({ from: "2026-11-20", to: "2026-12-03" }) : undefined });
    const text = await res.text();
    assert.equal(res.status, 404, `${method} ${path}`);
    assert.ok(!/Being written|New draft|adm-new|nd-count/.test(text), `${method} ${path} says nothing about drafts`);
  }
  const route = readFileSync(join(import.meta.dirname, "..", "..", "routes", "admin.tsx"), "utf8");
  for (const path of ['"/admin/drafts/rows"', '"/admin/drafts/new"']) {
    const at = route.indexOf(path);
    assert.ok(at > 0 && /if \(!\(await admin\(c\)\)\) return missing\(c\);/.test(route.slice(at, at + 200)), `${path} checks the administrator first`);
  }
});

test("a draft is written exactly as the command writes it: the command and the job run the same function, and the command's own checks of its arguments are kept", () => {
  const command = readFileSync(join(import.meta.dirname, "..", "..", "..", "worker", "edition-write.ts"), "utf8");
  const job = readFileSync(join(import.meta.dirname, "..", "..", "..", "worker", "edition-job.ts"), "utf8");
  assert.match(command, /writeEdition\(\{ from: from!, to: to!, model: modelArg/);
  assert.match(job, /writeEdition\(\{ \.\.\.days/);
  assert.match(command, /npx tsx src\/worker\/edition-write\.ts <from> <to> \[model\]/);
  for (const message of ["say the window", "is not a day. Write it like 2026-11-20", "the window ends (", "Nothing was saved: "]) assert.ok(command.includes(message), message);
  const worker = readFileSync(join(import.meta.dirname, "..", "..", "..", "worker", "index.ts"), "utf8");
  assert.match(worker, /boss\.work<EditionJob>\(QUEUES\.edition, \{ batchSize: 1/, "one at a time");
  const queue = readFileSync(join(import.meta.dirname, "..", "..", "..", "db", "queue.ts"), "utf8");
  assert.match(queue, /createQueue\(QUEUES\.edition, \{[^}]*retryLimit: 0/, "a failed attempt is not tried again by itself");
});

test("with no key the writing stops before anything is gathered, in the words the row shows", async () => {
  const made = await writeEdition({ from: "2026-11-20", to: "2026-12-03" });
  assert.equal(made.ok, false);
  if (!made.ok) {
    assert.equal(made.reason, NO_MODEL);
    assert.match(made.why, /ANTHROPIC_API_KEY is not set/);
  }
});

test("why a draft that did not pass is put down: the checks failing twice, or the model's own account", () => {
  const spent = { usage: { input_tokens: 0, output_tokens: 0 }, costUsd: null };
  assert.equal(reasonOf({ ok: false, why: "the draft still failed 2 checks after it was sent back once", problems: ["a", "b"], ...spent }), "The draft failed its checks twice.");
  assert.equal(reasonOf({ ok: false, why: "Claude Fable 5.2 declined to write the issue.", problems: [], ...spent }), "Claude Fable 5.2 declined to write the issue.");
  assert.equal(reasonOf({ ok: false, why: "Claude Fable 5.2 ran out of room before it finished the issue.", problems: [], ...spent }), "Claude Fable 5.2 ran out of room before it finished the issue.");
});

// What each press does, as the page's script does it. The script is run in a browser (checked at
// phone and desktop width for this card); here its wiring is held in place so that a later change cannot quietly drop one.
test("the New draft button opens the box with the usual days filled in and focus on the first day; nothing is started by opening it", () => {
  assert.match(script, /btn\.addEventListener\("click", \(\) => \{\n    if \(btn\.disabled\) return;\n    from\.value = btn\.dataset\.from \?\? "";\n    to\.value = btn\.dataset\.to \?\? "";/);
  assert.match(script, /box\.showModal\(\);\n    from\.focus\(\);/);
  assert.equal(script.match(/fetch\(/g)!.length, 2, "the only requests are asking for the list and starting a draft, and the second is in the submit");
  assert.match(script, /form\.addEventListener\("submit", async \(e\) => \{\n    e\.preventDefault\(\);\n    clear\(\);\n    const bad = daysError\(from\.value, to\.value, today\);\n    if \(bad\) return say\(bad\.message, bad\.fields\);/, "a refused day returns before any request");
});

test("Cancel, the X, a press on the dimmed page and Escape each close the box and return focus to New draft", () => {
  assert.match(script, /querySelector\("\.prompt-close"\)\?\.addEventListener\("click", \(\) => box\.close\(\)\)/);
  assert.match(script, /querySelector\("\.nd-cancel"\)\?\.addEventListener\("click", \(\) => box\.close\(\)\)/);
  assert.match(script, /if \(e\.target === box\) box\.close\(\)/);
  assert.match(script, /box\.addEventListener\("close", \(\) => btn\.focus\(\)\)/, "also what Escape does, as the dialog closes itself");
});

test("a refused day marks its box and focuses the first; typing clears the message and recounts the days", () => {
  assert.match(script, /boxes\[f\]\.setAttribute\("aria-invalid", "true"\)/);
  assert.match(script, /if \(fields\[0\]\) boxes\[fields\[0\]\]\.focus\(\)/);
  assert.match(script, /input\.addEventListener\("input", \(\) => \{\n      clear\(\);\n      recount\(\);/);
});

test("pressing Write the draft sends the days once: the button is held while it waits; on success the box closes and the row appears; on refusal the box stays with the days and the words, and the button works again", () => {
  assert.match(script, /go\.disabled = true;\n    try \{\n      const r = await fetch\("\/admin\/drafts\/new", \{ method: "POST"/);
  assert.match(script, /if \(r\.ok && told\?\.ok && told\.html\) \{\n        go\.disabled = false;\n        box\.close\(\);\n        show\(told\.html\);/);
  assert.match(script, /go\.disabled = false;\n      say\(told\?\.error \?\? NOT_STARTED/);
  assert.match(script, /go\.disabled = false;\n      say\(NOT_STARTED, \[\]\);/, "the site could not be reached");
});

test("the list asks the site every 5 seconds while a draft is being written, marks a draft that was not there before so its row fades in, and frees the button when none is", () => {
  assert.match(script, /export const POLL_MS = 5000;/);
  assert.match(script, /fetch\("\/admin\/drafts\/rows"/);
  assert.match(script, /classList\.add\("is-new"\)/);
  assert.match(script, /const writing = fresh\.dataset\.writing === "true";\n    btn\.disabled = writing;/);
  assert.match(script, /if \(writing\) timer = window\.setTimeout\(poll, POLL_MS\)/, "and stops when none is being written");
  assert.match(script, /if \(document\.querySelector<HTMLElement>\("\.adm-set"\)\?\.dataset\.writing === "true"\) timer = window\.setTimeout\(poll, POLL_MS\)/, "a page opened while one is being written keeps up from the start");
  const css = readFileSync(join(import.meta.dirname, "..", "..", "..", "client", "site.css"), "utf8");
  assert.match(css, /\.adm-drafts tr\.is-new \{ animation: adm-new 1\.6s ease-out; \}/);
});

test("the page's script starts it, and says a time in the reader's own time as it did", () => {
  const site = readFileSync(join(import.meta.dirname, "..", "..", "..", "client", "site.ts"), "utf8");
  assert.match(site, /import \{ localTimes, startDrafts \} from "\.\/drafts\.js";/);
  assert.match(site, /localTimes\(document\);/);
  assert.match(site, /^startDrafts\(\);/m);
});
