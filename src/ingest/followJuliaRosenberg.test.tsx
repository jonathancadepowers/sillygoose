import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Followed } from "./followed.js";

// Julia Rosenberg is followed, from the card's acceptance criteria: one row, followed, named as
// YouTube names her, in Long-form interviews, from 2 December 2026, so that her episode of that day
// is taken and nothing of hers before it. The change is a migration (drizzle/), made once by the
// release step of the deploy; a row already there, followed or taken off, is made into that one row.

// The admin page and the list reach the database's modules when they are imported; nothing here touches a database.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { GROUPS } = await import("./followed.js");
const { CHANNELS } = await import("./channels.js");
const { parseFeed } = await import("./youtube.js");
const { AdminPage } = await import("../web/pages/site/AdminPage.js");

const ID = "UCiD7UzyF74XvSaAEc7IQEUg";
const root = join(import.meta.dirname, "..", "..", "drizzle");
const journal = JSON.parse(readFileSync(join(root, "meta", "_journal.json"), "utf8")) as { entries: { idx: number; when: number; tag: string }[] };
const entry = journal.entries.find((e) => e.tag.endsWith("_follow_julia_rosenberg"))!;
const sql = readFileSync(join(root, `${entry.tag}.sql`), "utf8").replace(/^--.*$/gm, "");

// The row the migration writes, read from its VALUES.
const [cols, vals] = [...sql.matchAll(/\(([^()]*)\)/g)].slice(0, 2).map((m) => m[1]!.split(",").map((s) => s.trim().replace(/^["']|["']$/g, "")));
const row = Object.fromEntries(cols!.map((c, i) => [c, vals![i]])) as Record<string, string>;

test("the migration is later in time than the one before it, so the migrator does not pass over it", () => {
  assert.ok(entry, "it is in the journal");
  for (let i = 1; i < journal.entries.length; i++) assert.ok(journal.entries[i]!.when > journal.entries[i - 1]!.when, `${journal.entries[i]!.tag} is later than the one before`);
});

test("it follows her channel by its YouTube id, named and handled as YouTube gives them, in Long-form interviews", () => {
  assert.equal(row.youtube_id, ID);
  assert.equal(row.name, "Julia Rosenberg");
  assert.equal(row.handle, "julia-rosenberg", "kept without the @, as every other handle is");
  assert.equal(GROUPS.find((g) => g.key === row.beat)?.label, "Long-form interviews");
  assert.equal(row.active, "true");
});

test("her Since is 2 December 2026, at the start of that day", () => {
  assert.equal(new Date(row.followed_from!).toISOString(), "2026-12-02T00:00:00.000Z");
});

test("already on the list, followed or taken off, she is the same one row with these values, and no other row is touched", () => {
  assert.match(sql, /ON CONFLICT \("youtube_id"\) DO UPDATE SET/);
  for (const col of ["name", "handle", "beat", "followed_from"]) assert.match(sql, new RegExp(`"${col}" = EXCLUDED\\."${col}"`), `${col} is set to the new value`);
  assert.match(sql, /"active" = true/);
  assert.ok(!/\b(DELETE|TRUNCATE|WHERE)\b/i.test(sql), "nothing is removed, and no update reaches beyond her row");
  assert.equal(sql.match(/UC[\w-]{22}/g)?.length, 1, "her id is the only channel named");
});

test("from that Since, a look takes her Mitchell Hashimoto episode and nothing of hers from before it", () => {
  // Her feed as YouTube gave it on 3 December 2026, the newest three.
  const at = (id: string, title: string, published: string) => `<entry><yt:videoId>${id}</yt:videoId><title>${title}</title><published>${published}</published><media:statistics views="1000"/></entry>`;
  const feed = [
    at("rF50NzSIpik", "Why the Ghostty Creator Stopped Using Ghostty | Mitchell Hashimoto", "2026-12-02T20:07:53+00:00"),
    at("Wg96UY3mb7w", "Show Me Your Stack Season 2: OpenAI, Notion, Ghostty &amp; More", "2026-11-18T22:19:20+00:00"),
    at("OFMlvoTFL48", "v0 Is Still My Fastest Idea → Prototype Tool", "2026-09-15T23:01:48+00:00"),
  ].join("");
  const since = new Date(row.followed_from!);
  // The same rule the look applies (src/ingest/youtube.ts feedVideos): published on or after the channel's Since.
  const taken = parseFeed(`<feed>${feed}</feed>`).filter((v) => v.published >= since);
  assert.deepEqual(taken.map((v) => v.videoId), ["rF50NzSIpik"]);
});

test("she is not added to the list the first issue of Field Notes was built from", () => {
  assert.ok(!CHANNELS.some((c) => c.id === ID || c.name === "Julia Rosenberg"));
});

test("Admin, YouTube Channels lists her under Followed, linked to her channel, with Since 12/2/26", async () => {
  const julia: Followed = { id: row.youtube_id!, name: row.name!, handle: row.handle!, group: row.beat!, from: new Date(row.followed_from!), active: true, checkedAt: null, lastError: null, createdAt: new Date("2026-12-03T18:00:00Z") };
  const other: Followed = { ...julia, id: "UCXl4i9dYBrFOabk0xGmbkRA", name: "Dwarkesh Patel", handle: "DwarkeshPatel", from: new Date("2026-11-06T00:00:00Z") };
  const viewer = { id: "u1", email: "a@b.c", username: "jp", admin: true };
  const html = String(
    await (<AdminPage viewer={viewer} section="channels" note={null} hidden={{ defaults: [] as never, q: "", found: [] }} videos={[]} names={null} channels={{ channels: [other, julia], videos: new Map([[ID, 1]]) }} />).toString(),
  );
  assert.match(html, /Followed \(2\)/);
  const rowHtml = html.match(new RegExp(`<tr><td class="note-name"><a href="https://www\\.youtube\\.com/channel/${ID}"[\\s\\S]*?</tr>`))?.[0];
  assert.ok(rowHtml, "her row links her name to her channel");
  assert.match(rowHtml!, />Julia Rosenberg<\/a><span class="note-aka">@julia-rosenberg<\/span>/);
  assert.match(rowHtml!, /<td class="adm-col-since">12\/2\/26<\/td>/);
  assert.match(rowHtml!, /<td class="adm-col-n">1<\/td>/);
  assert.ok(!rowHtml!.includes("Last look failed"));
  assert.equal(html.split(`/channel/${ID}"`).length - 1, 1, "listed once");
});
