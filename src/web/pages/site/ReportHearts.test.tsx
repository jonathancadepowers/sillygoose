import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The heart on a report's Tools and Tips rows, from the card's acceptance criteria and the design's
// "What each action does": one heart on every row with a found insight and nowhere else, filled when
// the reader has hearted it, nothing where the insight cannot be found, the same press the video's
// page has (src/client/profile.ts finds a heart by these very attributes), and the places and sizes
// the design draws it in.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { ReportPage } = await import("./ReportPage.js");
const { fileEditions } = await import("../../editions.js");

const issue = fileEditions().find((e) => e.slug === "2026-11-20")!;
const viewer = { id: "u1", email: "a@b.c", username: "jp", admin: false };
const item = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
// Every row has an insight, but the third tool's and the second tip's cannot be found; the first tool and the first tip are hearted.
const hearts = {
  tools: issue.tools.map((_, i) => (i === 2 ? null : { item: item(i), on: i === 0 })),
  tips: issue.tips.map((_, i) => (i === 1 ? null : { item: item(100 + i), on: i === 0 })),
};
const page = async (h: typeof hearts | undefined, v: typeof viewer | null = viewer) => String(await (<ReportPage edition={{ ...issue, notes: [] }} channels={new Map()} viewer={v} hearts={h} />).toString());
const section = (html: string, id: string) => html.split(`id="${id}"`)[1]!.split("</section>")[0]!;
const rows = (html: string, id: string) => section(html, id).split("<li>").slice(1);
const buttons = (html: string) => [...html.matchAll(/<button[^>]*class="mark mark-heart rp-pick-heart"[^>]*>/g)].map((m) => m[0]);

test("every row with an insight has one heart, at the end of its channel and moment line, and no row has more", async () => {
  const html = await page(hearts);
  for (const [id, n] of [["tools", 12], ["tips", 12]] as const) {
    const list = rows(html, id);
    assert.equal(list.length, n);
    list.forEach((li, i) => {
      const found = li.match(/<button[^>]*class="mark mark-heart rp-pick-heart"/g) ?? [];
      const missing = (id === "tools" && i === 2) || (id === "tips" && i === 1);
      assert.equal(found.length, missing ? 0 : 1, `${id} row ${i + 1}`);
      // Inside the line of channel and timestamp, after the timestamp's link: the tab order is title, channel, timestamp, heart.
      const line = li.split('<span class="rp-pick-from">')[1]!;
      const heartAt = line.search(/<button/);
      if (!missing) assert.ok(heartAt > line.lastIndexOf('class="rp-moment"'), `${id} row ${i + 1}: heart after the timestamp`);
    });
  }
  assert.equal(buttons(html).length, 22);
});

test("the heart is the site's own, named for the tool or tip, filled for what the reader has hearted", async () => {
  const html = await page(hearts);
  const first = buttons(rows(html, "tools")[0]!)[0]!;
  assert.match(first, /type="button"/);
  assert.match(first, /data-mark="heart"/);
  assert.match(first, new RegExp(`data-item="${item(0)}"`));
  assert.match(first, /aria-pressed="true"/);
  assert.match(first, new RegExp(`aria-label="Add to your profile: ${issue.tools[0]!.name}"`));
  assert.match(first, /data-tip="Add to your profile" data-tip-on="On your profile"/);
  const second = buttons(rows(html, "tools")[1]!)[0]!;
  assert.match(second, /aria-pressed="false"/);
  assert.equal(buttons(html).filter((b) => b.includes('aria-pressed="true"')).length, 2, "one tool and one tip");
  const tip = buttons(rows(html, "tips")[0]!)[0]!;
  assert.match(tip, new RegExp(`aria-label="Add to your profile: ${issue.tips[0]!.tip.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  // The glyph is the site's heart.
  assert.match(rows(html, "tools")[0]!, /<path class="mark-shape" d="M12 20.5s-8-4.8-8-10.4A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 8 2.7c0 5.6-8 10.4-8 10.4z"/);
});

test("a row whose insight cannot be found has no heart, only its empty space on a wide screen, and is otherwise the same", async () => {
  const html = await page(hearts);
  const li = rows(html, "tools")[2]!;
  assert.ok(!li.includes("<button"));
  assert.match(li, /<span class="rp-pick-heart-none"><\/span><\/span>/);
  // Its title, its channel and its moment are there as for any row.
  assert.match(li, /<h3[^>]*><a href=/);
  assert.match(li, /class="rp-moment"/);
});

test("no Pin, Share or Hide on a row, and no heart anywhere else on the report", async () => {
  const html = await page(hearts);
  assert.equal([...html.matchAll(/class="mark /g)].length, 22, "the only marks on the page are the rows' hearts");
  assert.ok(!/mark-pin|mark-share|mark-hide/.test(html));
  const outside = html.replace(/<section class="rp-list" id="tools"[\s\S]*?<\/section>/, "").replace(/<section class="rp-list" id="tips"[\s\S]*?<\/section>/, "");
  assert.ok(!outside.includes("mark-heart"));
});

test("signed out, and for an editor viewing a draft, the rows look the same; given no hearts, a page draws none", async () => {
  const out = await page(hearts, null);
  assert.equal(buttons(out).length, 22);
  const draft = String(await (<ReportPage edition={{ ...issue, status: "draft", number: 0, notes: [] }} channels={new Map()} viewer={{ ...viewer, admin: true }} hearts={hearts} />).toString());
  assert.equal(buttons(draft).length, 22);
  const none = await page(undefined);
  assert.ok(!none.includes("mark-heart") && !none.includes("rp-pick-heart-none"));
});

// The press is the one the video's page has: the page's script finds a heart by its attributes and sends it to /me/hearts.
test("the press, the toast, the sign-up box and the replay after signing in are the existing ones, found by the row's heart", () => {
  const dir = join(import.meta.dirname, "..", "..", "..", "client");
  const profile = readFileSync(join(dir, "profile.ts"), "utf8");
  assert.match(profile, /closest<HTMLElement>\('\.mark\[data-mark="heart"\], \.mark-video'\)/);
  assert.match(profile, /b\.dataset\.mark === "heart" && b\.dataset\.item \? \{ kind: "insight", item: b\.dataset\.item \}/);
  assert.match(profile, /toast\(on \? \(what\.kind === "video" \? "Video added to your profile\." : "Added to your profile\."\) : `\$\{said\} taken off your profile\.`, \{ view: r\.profile \}\)/);
  assert.match(profile, /sessionStorage\.setItem\(LATER, JSON\.stringify\(\{ page: location\.pathname/);
  const site = readFileSync(join(dir, "site.ts"), "utf8");
  assert.match(site, /closest<HTMLButtonElement>\("\.mark\[data-mark\]"\)/, "signed out, a press opens the sign-up box");
  assert.match(site, /startHearts\(signedIn\)/);
});

test("the design's places and sizes: 14px from the timestamp on a wide screen; on a phone 44 by 32 at the far end of the line, reaching 12px into the margin; the label lined up with the heart's right edge", () => {
  const css = readFileSync(join(import.meta.dirname, "..", "..", "..", "client", "site.css"), "utf8");
  assert.match(css, /\.rp-pick-from \{ flex: none; display: flex; align-items: center; gap: 10px;/);
  assert.match(css, /\.rp-pick-heart \{ flex: none; margin-left: 4px; \}/, "10px gap and 4px margin: 14px from the timestamp");
  assert.match(css, /\.rp-pick-heart-none \{ flex: none; width: 26px; margin-left: 4px; \}/, "the empty space is the heart's");
  const phone = css.slice(css.indexOf("@media (max-width: 640px) {\n  .report { padding: 28px 20px 80px; }"));
  assert.match(phone.split("\n}\n")[0]!, /\.rp-pick-from \{ margin-left: 48px; flex: 1 1 auto; min-height: 32px; \}/);
  assert.match(phone.split("\n}\n")[0]!, /\.rp-pick-heart \{ width: 44px; height: 32px; margin: 0 -12px 0 auto; \}/);
  assert.match(phone.split("\n}\n")[0]!, /\.rp-pick-heart-none \{ display: none; \}/);
  assert.match(css, /\.rp-pick-heart::after \{ left: auto; right: 0; transform: none; \}|, \.rp-pick-heart::after \{ left: auto; right: 0; transform: none; \}/);
  assert.match(css, /\.rp-pick-heart:hover::after \{ display: block; animation: tip-in 0\.15s ease 0\.25s both; \}/, "after a quarter of a second, for a pointer");
  assert.match(css, /\.rp-pick-heart:focus-visible::after \{ display: block; animation: tip-in 0\.15s ease both; \}/, "at once, for the keyboard");
  assert.match(css, /\.rp-pick-heart\[aria-pressed="true"\]::after \{ content: attr\(data-tip-on\); \}/);
});
