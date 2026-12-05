import { test } from "node:test";
import assert from "node:assert/strict";

// The heart on a report's rows (editionHearts.ts): how a row is tied to the analysis row it was
// drawn from. The database is not touched; matchRows is given the rows the videos have now.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { matchRows } = await import("./editionHearts.js");

const tool = (publicId: string, seconds: number | null, item?: string | null) => ({ name: "T", what: "w", link: null, channel: "C", publicId, seconds, ...(item !== undefined ? { item } : {}) });
const tip = (publicId: string, seconds: number, item?: string | null) => ({ tip: "t", why: "w", link: null, channel: "C", publicId, youtubeId: "yt", seconds, ...(item !== undefined ? { item } : {}) });
const row = (id: string, publicId: string, section: string, seconds: number) => ({ id, publicId, section, seconds });

test("an issue written before the row's id was recorded finds it by its video and its moment; a tool among the tool rows", () => {
  const rows = [row("r-term", "aaa", "term", 42), row("r-tool", "aaa", "tool", 42), row("r-other", "bbb", "tool", 42), row("r-late", "aaa", "tool", 43)];
  const found = matchRows({ tools: [tool("aaa", 42)], tips: [] }, rows);
  assert.deepEqual(found.tools, ["r-tool"], "the term row at the same moment is not the tool");
  assert.deepEqual(matchRows({ tools: [tool("aaa", 41.6)], tips: [] }, rows).tools, ["r-tool"], "the moment is the row's own, rounded");
});

test("a tip may come from a row of any section; two rows at one moment are settled by the point made, else left without a heart", () => {
  const rows = [row("r-tool", "aaa", "tool", 10), row("r-point", "bbb", "argument", 300), row("r-term", "ccc", "term", 5), row("r-t1", "ddd", "tool", 7), row("r-t2", "ddd", "term", 7), row("r-a1", "eee", "argument", 9), row("r-a2", "eee", "argument", 9)];
  const found = matchRows({ tools: [], tips: [tip("aaa", 10), tip("bbb", 300), tip("ccc", 5), tip("ddd", 7), tip("eee", 9)] }, rows);
  assert.deepEqual(found.tips, ["r-tool", "r-point", "r-term", null, null]);
});

test("a row with no match has no heart: no such moment, a video that is gone, a tool with no moment", () => {
  const rows = [row("r1", "aaa", "tool", 42)];
  const found = matchRows({ tools: [tool("aaa", 99), tool("zzz", 42), tool("aaa", null), tool("aaa", undefined as never)], tips: [tip("zzz", 42)] }, rows);
  assert.deepEqual(found.tools, [null, null, null, null]);
  assert.deepEqual(found.tips, [null]);
});

test("a recorded id counts while that row is still in the video's newest analysis, and no longer", () => {
  const rows = [row("r1", "aaa", "tool", 42)];
  const found = matchRows({ tools: [tool("aaa", 42, "r1"), tool("aaa", 42, "analysed-again")], tips: [tip("aaa", 42, "r1"), tip("aaa", 42, "gone")] }, rows);
  assert.deepEqual(found.tools, ["r1", null], "an id that points at nothing is not rescued by the moment: the video was analysed again");
  assert.deepEqual(found.tips, ["r1", null]);
});

test("an edition keeps the id the writer records, and Issue 01 has none", async () => {
  const { Edition, fileEditions } = await import("./editions.js");
  const read = Edition.parse({ ...fileEditions()[0]!, tools: [{ ...tool("aaa", 1, "r1"), name: "N" }], tips: [{ ...tip("aaa", 2, "r2"), tip: "x" }] });
  assert.equal(read.tools[0]!.item, "r1");
  assert.equal(read.tips[0]!.item, "r2");
  const issue01 = fileEditions().find((e) => e.slug === "2026-11-20")!;
  assert.ok([...issue01.tools, ...issue01.tips].every((x) => x.item == null));
});
