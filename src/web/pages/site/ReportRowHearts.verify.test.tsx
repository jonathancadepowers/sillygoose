import { test } from "node:test";
import assert from "node:assert/strict";

// Verify J056: a heart on every Tools and Tips row of a report, written from the spec's
// acceptance criteria.

// The pages reach the database's modules when they are imported; nothing here touches a database.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { fileEditions } = await import("../../editions.js");
const { ReportPage } = await import("./ReportPage.js");
const { matchRows } = await import("../../editionHearts.js");
type RowItem = import("../../editionHearts.js").RowItem;
type ReportHearts = import("../../editionHearts.js").ReportHearts;

// Issue 01: a file, written before a row's insight was recorded on it.
const issue = fileEditions().find((e) => e.slug === "2026-11-20")!;
const viewer = { id: "u1", email: "reader@example.com", username: "reader", admin: false };
const render = async (hearts: ReportHearts | undefined, who: typeof viewer | null = viewer) => String(await (<ReportPage edition={issue} channels={new Map()} viewer={who} hearts={hearts} />).toString());
const section = (html: string, id: string) => {
  const from = html.indexOf(`<section class="rp-list" id="${id}"`);
  return html.slice(from, html.indexOf("</section>", from));
};
const rowsOf = (part: string) => part.split("<li>").slice(1);
const buttons = (part: string) => part.match(/<button[^>]*class="[^"]*\bmark\b[^"]*"[^>]*>/g) ?? [];
const all = (on: (i: number) => boolean | null): ReportHearts => ({
  tools: issue.tools.map((_, i) => (on(i) === null ? null : { item: `tool-${i}`, on: on(i) === true })),
  tips: issue.tips.map((_, i) => (on(i) === null ? null : { item: `tip-${i}`, on: on(i) === true })),
});

test("the issue under test has tools and tips, and no insight ids of its own", () => {
  assert.ok(issue.tools.length > 0 && issue.tips.length > 0);
  assert.ok([...issue.tools, ...issue.tips].every((x) => !x.item));
});

test("criterion 1: every Tools row and every Tips row has one heart, and nothing else on the report gains one", async () => {
  const html = await render(all(() => false));
  for (const [id, list] of [["tools", issue.tools], ["tips", issue.tips]] as const) {
    const rows = rowsOf(section(html, id));
    assert.equal(rows.length, list.length, `${id}: a row each`);
    rows.forEach((row, i) => {
      const marks = buttons(row);
      assert.equal(marks.length, 1, `${id} row ${i + 1}: one button`);
      assert.match(marks[0]!, /data-mark="heart"/);
      assert.match(marks[0]!, new RegExp(`data-item="${id === "tools" ? "tool" : "tip"}-${i}"`));
      assert.match(marks[0]!, /aria-pressed="false"/);
    });
  }
  const outside = html.replace(section(html, "tools"), "").replace(section(html, "tips"), "");
  assert.equal(buttons(outside).length, 0, "no heart outside the two lists");
  assert.doesNotMatch(html, /data-mark="(pin|share|hide)"/, "no Pin, Share or Hide");
});

test("criterion 1: the heart is a labelled toggle that names the tool or the tip", async () => {
  const html = await render(all(() => false));
  const tool = buttons(rowsOf(section(html, "tools"))[0]!)[0]!;
  const tip = buttons(rowsOf(section(html, "tips"))[0]!)[0]!;
  assert.match(tool, /^<button type="button"/);
  assert.ok(tool.includes(`aria-label="Add to your profile: ${issue.tools[0]!.name}"`), tool);
  assert.ok(tip.includes(`aria-label="Add to your profile: ${issue.tips[0]!.tip}"`), tip);
  assert.match(tool, /data-tip="Add to your profile"/);
  assert.match(tool, /data-tip-on="On your profile"/);
});

test("criterion 4: the rows the reader has hearted load filled and the rest do not", async () => {
  const html = await render(all((i) => i === 1));
  for (const id of ["tools", "tips"]) {
    rowsOf(section(html, id)).forEach((row, i) => assert.match(buttons(row)[0]!, new RegExp(`aria-pressed="${i === 1 ? "true" : "false"}"`), `${id} row ${i + 1}`));
  }
});

test("criterion 6: signed out, every heart is shown and none is filled", async () => {
  const html = await render(all(() => false), null);
  const marks = [...buttons(section(html, "tools")), ...buttons(section(html, "tips"))];
  assert.equal(marks.length, issue.tools.length + issue.tips.length);
  assert.ok(marks.every((b) => b.includes('aria-pressed="false"')));
});

test("criterion 7: a row whose insight cannot be found has no heart and is otherwise the same row", async () => {
  const withAll = await render(all(() => false));
  const html = await render(all((i) => (i === 2 ? null : false)));
  for (const id of ["tools", "tips"]) {
    const rows = rowsOf(section(html, id));
    const full = rowsOf(section(withAll, id));
    assert.equal(buttons(rows[2]!).length, 0, `${id} row 3: no heart`);
    assert.equal(rows[2]!.replace(/<span class="rp-pick-heart-none"><\/span>/, ""), full[2]!.replace(/<button[^>]*class="[^"]*\bmark\b[^]*?<\/button>/, ""), `${id} row 3: nothing else changed`);
    rows.forEach((row, i) => i !== 2 && assert.equal(buttons(row).length, 1, `${id} row ${i + 1} keeps its heart`));
  }
});

test("criterion 7: an issue already written is tied to its insights by video and moment", () => {
  const rows: RowItem[] = [
    ...issue.tools.map((t, i) => ({ id: `tool-${i}`, publicId: t.publicId, section: "tool", seconds: Math.round(t.seconds ?? 0) })),
    ...issue.tips.map((t, i) => ({ id: `tip-${i}`, publicId: t.publicId, section: "argument", seconds: Math.round(t.seconds) })),
  ];
  const found = matchRows(issue, rows);
  // A tool always comes from a tool row, even when a tip was given at the same moment of the same video.
  issue.tools.forEach((t, i) => t.seconds != null && assert.equal(found.tools[i], `tool-${i}`, `tool ${i + 1}`));
  assert.ok(found.tips.every((id) => id === null || id.startsWith("tip-") || id.startsWith("tool-")));
  assert.ok(found.tips.filter((id) => id?.startsWith("tip-")).length > 0);
});

test("criterion 7: a video analysed again or removed leaves its rows with no insight, without failing", () => {
  const none = matchRows(issue, []);
  assert.deepEqual(none.tools, issue.tools.map(() => null));
  assert.deepEqual(none.tips, issue.tips.map(() => null));
  // The right video, the wrong moment: not guessed at.
  const first = issue.tools.find((t) => t.seconds != null)!;
  const moved = matchRows({ tools: [first], tips: [] }, [{ id: "x", publicId: first.publicId, section: "tool", seconds: Math.round(first.seconds!) + 30 }]);
  assert.deepEqual(moved.tools, [null]);
  // A row that is not a tool is not a tool's insight.
  const other = matchRows({ tools: [first], tips: [] }, [{ id: "x", publicId: first.publicId, section: "argument", seconds: Math.round(first.seconds!) }]);
  assert.deepEqual(other.tools, [null]);
});

test("criterion 7: an issue that records the insight's id uses it only while that row still exists", () => {
  const tool = { ...issue.tools[0]!, item: "kept" };
  const tip = { ...issue.tips[0]!, item: "gone" };
  const rows: RowItem[] = [
    { id: "kept", publicId: tool.publicId, section: "tool", seconds: 999 },
    { id: "new-row", publicId: tip.publicId, section: "argument", seconds: Math.round(tip.seconds) },
  ];
  const found = matchRows({ tools: [tool], tips: [tip] }, rows);
  assert.deepEqual(found.tools, ["kept"]);
  assert.deepEqual(found.tips, [null], "the id on record is gone: no heart, not another row's");
});
