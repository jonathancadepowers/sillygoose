import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

// The tools framework (docs/tools-framework.md), checked against what was asked of it: its
// layers and groups, its rulings on what counts as a tool, the record it keeps, and the trial
// filing that proves the structure. Written from the acceptance criteria, not from the document.
const path = new URL("../docs/tools-framework.md", import.meta.url);
const doc = existsSync(path) ? readFileSync(path, "utf8") : "";

// "## Heading" sections, by heading.
const sections = new Map(
  doc.split(/^## /m).slice(1).map((s) => {
    const nl = s.indexOf("\n");
    return [s.slice(0, nl).trim(), s.slice(nl + 1)] as const;
  }),
);
const section = (start: string): string => {
  const hit = [...sections].find(([h]) => h.toLowerCase().startsWith(start.toLowerCase()));
  assert.ok(hit, `a section starting "${start}"`);
  return hit[1];
};
// The rows of every Markdown table in a piece of text, as trimmed cells, without header and rule rows.
const tableRows = (text: string): string[][] =>
  text.split("\n").filter((l) => l.startsWith("|") && !/^\|[\s|:-]+\|$/.test(l)).map((l) => l.slice(1, -1).split("|").map((c) => c.trim()));

const layers = [...doc.matchAll(/^### Layer (\d): (.+)$/gm)].map((m) => ({ n: Number(m[1]), name: m[2]! }));
type Group = { id: string; name: string; job: string; belongs: string; not: string; examples: string[] };
const groups: Group[] = [...doc.matchAll(/^#### (\d\.\d) (.+)\n([\s\S]*?)(?=^#{2,4} )/gm)].map((m) => {
  const line = (label: string) => m[3]!.match(new RegExp(`^- \\*\\*${label}:\\*\\* (.+)$`, "m"))?.[1] ?? "";
  return { id: m[1]!, name: m[2]!, job: line("Job"), belongs: line("Belongs"), not: line("Does not belong"), examples: line("Examples").replace(/\.$/, "").split(", ").filter(Boolean) };
});

type Filed = { rank: number; tool: string; channels: number; videos: number; group: string };
const filing: Filed[] = tableRows(doc)
  .filter((c) => c.length === 5 && /^\d+$/.test(c[0]!))
  .map((c) => ({ rank: Number(c[0]), tool: c[1]!.replace(/ \(\d+ names\)$/, ""), channels: Number(c[2]), videos: Number(c[3]), group: c[4]! }));

test("the framework document exists, covers every part asked for, and holds no code", () => {
  assert.ok(doc.length > 0, "docs/tools-framework.md exists");
  for (const part of ["What is in", "The structure", "One home", "The record", "Order", "Filing", "Change", "The MCP", "Proof"]) section(part);
  assert.ok(!doc.includes("```"), "no code blocks");
  assert.ok(!/^( {4}|\t)\S/m.test(doc), "no indented code");
});

test("there are 3 to 5 layers and 12 to 30 groups, each fully defined, none a catch-all", () => {
  assert.ok(layers.length >= 3 && layers.length <= 5, `${layers.length} layers`);
  assert.ok(groups.length >= 12 && groups.length <= 30, `${groups.length} groups`);
  assert.equal(new Set(groups.map((g) => g.name)).size, groups.length, "group names are distinct");
  for (const g of groups) {
    assert.ok(layers.some((l) => String(l.n) === g.id[0]), `${g.id} sits in a named layer`);
    assert.ok(g.job.length > 10 && !g.job.includes("\n"), `${g.id} has a one-line job`);
    assert.ok(g.belongs.length > 10, `${g.id} says what belongs`);
    assert.ok(g.not.length > 10, `${g.id} says what does not`);
    assert.ok(g.examples.length >= 3, `${g.id} has at least three examples`);
    assert.ok(!/\b(other|others|misc|miscellaneous|everything else|general|various)\b/i.test(g.name), `${g.id} "${g.name}" is not a catch-all`);
  }
  for (const l of layers) assert.ok(groups.some((g) => g.id.startsWith(`${l.n}.`)), `layer ${l.n} holds a group`);
});

test("the admission rule rules yes or no, with a reason, on the seven named cases", () => {
  const rulings = tableRows(section("What is in")).filter((c) => c.length === 3);
  for (const thing of ["Anthropic", "Claude Code", "GPT-6.2 Sol", "YouTube", "Slack", "sponsor", "once in passing"]) {
    const row = rulings.find((c) => c[0]!.includes(thing));
    assert.ok(row, `a ruling on ${thing}`);
    assert.match(row[1]!, /^(Yes|No)\b/, `${thing}: yes or no`);
    assert.ok(row[2]!.length > 20, `${thing}: a reason`);
  }
  const verdict = (thing: string) => rulings.find((c) => c[0]!.includes(thing))![1]!.match(/^(Yes|No)\b/)![1];
  assert.equal(verdict("Claude Code"), "Yes");
  for (const out of ["Anthropic", "GPT-6.2 Sol", "YouTube", "Slack"]) assert.equal(verdict(out), "No", out);
});

test("the trial files 150 tools, each in exactly one real group, in order of channels", () => {
  assert.equal(filing.length, 150);
  assert.deepEqual(filing.map((f) => f.rank), Array.from({ length: 150 }, (_, i) => i + 1));
  assert.equal(new Set(filing.map((f) => f.tool.toLowerCase())).size, 150, "no tool is filed twice");
  const names = new Set(groups.map((g) => `${g.id} ${g.name}`));
  for (const f of filing) assert.ok(f.group === "Unplaced" || names.has(f.group), `#${f.rank} ${f.tool}: "${f.group}" is one group of the structure`);
  for (let i = 1; i < filing.length; i++) {
    const a = filing[i - 1]!, b = filing[i]!;
    assert.ok(a.channels > b.channels || (a.channels === b.channels && a.videos >= b.videos), `#${b.rank} ${b.tool} is not ranked above its evidence`);
    assert.ok(b.videos >= b.channels, `#${b.rank} ${b.tool}: no more channels than videos`);
  }
});

test("the trial leaves at most 8 unplaced, no group over 25, no group empty, and its summary agrees", () => {
  const unplaced = filing.filter((f) => f.group === "Unplaced");
  assert.ok(unplaced.length <= 8, `${unplaced.length} unplaced`);
  const summary = new Map(tableRows(section("Proof")).filter((c) => c.length === 2).map((c) => [c[0]!, Number(c[1])]));
  for (const g of groups) {
    const key = `${g.id} ${g.name}`;
    const n = filing.filter((f) => f.group === key).length;
    assert.ok(n >= 1, `${key} is not empty`);
    assert.ok(n <= 25, `${key} holds ${n}`);
    assert.equal(summary.get(key), n, `${key}: the summary's count`);
  }
});

test("no company or everyday platform the document rules out is filed in the trial", () => {
  const filed = new Set(filing.map((f) => f.tool.toLowerCase()));
  for (const out of ["Anthropic", "OpenAI", "Google", "Nvidia", "YouTube", "Slack", "Netflix", "iPhone", "GPT-6.2 Sol", "GPT 6.2 Soul", "Claude Opus 5.5", "Blacksmith", "SciPy"]) {
    assert.ok(!filed.has(out.toLowerCase()), `${out} is not an entry`);
  }
  for (const yes of ["Claude Code", "GPT", "Claude", "Granola"]) assert.ok(filed.has(yes.toLowerCase()), `${yes} is an entry`);
});

test("a group's examples that are in the trial are filed in that group", () => {
  const home = new Map(filing.map((f) => [f.tool.toLowerCase(), f.group]));
  for (const g of groups) {
    for (const e of g.examples) {
      const at = home.get(e.toLowerCase());
      if (at) assert.equal(at, `${g.id} ${g.name}`, `${e} is an example of ${g.id}`);
    }
  }
});

test("it says what happens to a tool that fits two groups, fits none, is merged, or changes its job", () => {
  assert.match(section("One home"), /two jobs/i);
  assert.match(section("Filing"), /fits nowhere/i);
  assert.match(section("Filing"), /unplaced/i);
  assert.match(section("Change"), /Two tools are merged/i);
  assert.match(section("Change"), /changes what it is/i);
});

test("every field of the record is marked known or new, and at most five are new", () => {
  const fields = tableRows(section("The record")).filter((c) => c.length === 4 && c[0] !== "Field");
  assert.ok(fields.length >= 10, `${fields.length} fields`);
  for (const f of fields) assert.match(f[3]!, /^(Known|New)$/, `${f[0]} is marked`);
  const fresh = fields.filter((f) => f[3] === "New");
  assert.ok(fresh.length >= 1 && fresh.length <= 5, `${fresh.length} new fields`);
  assert.ok(fresh.some((f) => /group/i.test(f[0]!)), "the group is a new field");
  for (const known of ["Name", "Nicknames", "Link", "Kind", "Explanation", "Channels", "Videos", "First seen"]) {
    const f = fields.find((c) => c[0]!.startsWith(known));
    assert.ok(f, `the record keeps ${known}`);
    assert.equal(f[3], "Known", known);
  }
});

test("the worked example takes one project through real groups to tools filed in them", () => {
  const mcp = section("The MCP");
  assert.match(mcp, /Worked example/);
  const picks = tableRows(mcp).filter((c) => c.length === 4 && c[0] !== "Job");
  assert.ok(picks.length >= 3, `${picks.length} jobs`);
  const home = new Map(filing.map((f) => [f.tool.toLowerCase(), f.group]));
  const evidence = new Map(filing.map((f) => [f.tool.toLowerCase(), f]));
  for (const [job, where, pick] of picks) {
    const named = groups.filter((g) => where!.includes(`${g.id} ${g.name}`));
    assert.ok(named.length >= 1, `"${job}" is sent to a group of the structure`);
    const tools = [...pick!.matchAll(/\*\*(.+?)\*\*: (\d+) channels, (\d+) videos/g)];
    assert.ok(tools.length >= 1, `"${job}" has a pick with its evidence`);
    for (const [, tool, channels, videos] of tools) {
      assert.ok(named.some((g) => home.get(tool!.toLowerCase()) === `${g.id} ${g.name}`), `${tool} is filed in the group "${job}" was sent to`);
      const f = evidence.get(tool!.toLowerCase())!;
      assert.deepEqual([Number(channels), Number(videos)], [f.channels, f.videos], `${tool}: the same evidence as the trial`);
    }
  }
  assert.match(mcp, /short list/i);
});
