import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

// The tools framework (docs/tools-framework.md): checks on its shape and on the trial filing at
// its end agreeing with the limits the document sets itself.
const path = new URL("../docs/tools-framework.md", import.meta.url);
const doc = existsSync(path) ? readFileSync(path, "utf8") : "";

const sections = (text: string, level: string) =>
  text.split(new RegExp(`^${level} `, "m")).slice(1).map((s) => {
    const nl = s.indexOf("\n");
    return { heading: s.slice(0, nl).trim(), body: s.slice(nl + 1) };
  });
const top = sections(doc, "##");
const section = (name: RegExp) => top.find((s) => name.test(s.heading));

const layers = sections(doc, "###").filter((s) => /^Layer \d+: /.test(s.heading));
const groups = sections(doc, "####").filter((s) => /^\d\.\d+ /.test(s.heading));
const field = (body: string, name: string) => body.match(new RegExp(`- \\*\\*${name}:\\*\\* (.+)`))?.[1] ?? "";

const cells = (line: string) => line.split("|").slice(1, -1).map((c) => c.trim());
const tableRows = (body: string) =>
  body.split("\n").filter((l) => l.startsWith("|")).map(cells).filter((r) => !r.every((c) => /^-+$/.test(c))).slice(1);

const trial = section(/^Proof/)!;
const filing = tableRows(trial.body.slice(trial.body.indexOf("| # | Tool |")));
const groupNames = groups.map((g) => g.heading);

test("the document exists and holds no code", () => {
  assert.ok(existsSync(path), "docs/tools-framework.md is missing");
  assert.ok(!doc.includes("```"), "the document has a code block");
});

test("it has a section for each thing the framework must set out", () => {
  for (const name of [/^What is in/, /^The structure/, /^One home/, /^The record/, /^Order/, /^Filing/, /^Change/, /^The MCP's use/, /^Proof/]) {
    assert.ok(section(name), `no section matching ${name}`);
  }
});

test("there are three to five layers and twelve to thirty groups, and none is a catch-all", () => {
  assert.ok(layers.length >= 3 && layers.length <= 5, `${layers.length} layers`);
  assert.ok(groups.length >= 12 && groups.length <= 30, `${groups.length} groups`);
  for (const g of groups) assert.ok(!/\b(other|others|misc|miscellaneous|general)\b/i.test(g.heading), `${g.heading} is a catch-all`);
});

test("every group sits under a layer and has a job, what belongs, what does not, and three or more examples", () => {
  for (const g of groups) {
    const layer = g.heading.split(".")[0];
    assert.ok(layers.some((l) => l.heading.startsWith(`Layer ${layer}:`)), `${g.heading} has no layer`);
    assert.ok(field(g.body, "Job").length > 20, `${g.heading}: no job line`);
    assert.ok(field(g.body, "Belongs").length > 20, `${g.heading}: nothing says what belongs`);
    assert.ok(field(g.body, "Does not belong").length > 20, `${g.heading}: nothing says what does not`);
    const examples = field(g.body, "Examples").replace(/\.$/, "").split(", ").filter(Boolean);
    assert.ok(examples.length >= 3, `${g.heading}: ${examples.length} examples`);
  }
});

test("the admission rule rules yes or no on each named thing", () => {
  const rows = tableRows(section(/^What is in/)!.body.slice(section(/^What is in/)!.body.indexOf("### Rulings")));
  const verdict = new Map(rows.map((r) => [r[0]!, r[1]!]));
  for (const thing of ["Anthropic", "Claude Code", "GPT-6.2 Sol", "YouTube", "Slack", "A video's sponsor", "A tool named once in passing"]) {
    const v = verdict.get(thing);
    assert.ok(v && /^(Yes|No)\b/.test(v), `${thing}: no yes or no`);
    assert.ok((rows.find((r) => r[0] === thing)?.[2] ?? "").length > 30, `${thing}: no reason`);
  }
  assert.match(verdict.get("Anthropic")!, /^No/);
  assert.match(verdict.get("Claude Code")!, /^Yes/);
  assert.match(verdict.get("YouTube")!, /^No/);
  assert.match(verdict.get("Slack")!, /^No/);
});

test("the record marks every field as known or new, and no more than five are new", () => {
  const rows = tableRows(section(/^The record/)!.body);
  assert.ok(rows.length >= 10, `${rows.length} fields`);
  for (const r of rows) assert.ok(/^(Known|New)$/.test(r[3]!), `${r[0]}: marked "${r[3]}"`);
  const fresh = rows.filter((r) => r[3] === "New").length;
  assert.ok(fresh >= 1 && fresh <= 5, `${fresh} new fields`);
});

test("it says what happens to a tool that fits two groups, none, two that are merged, and one that changes its job", () => {
  assert.match(section(/^One home/)!.body, /does two jobs/);
  assert.match(section(/^Filing/)!.body, /\*\*A tool that fits nowhere\.\*\*/);
  assert.match(section(/^Change/)!.body, /\*\*Two tools are merged\.\*\*/);
  assert.match(section(/^Change/)!.body, /\*\*A tool changes what it is\.\*\*/);
});

test("a worked example takes a project description to a short list of tools", () => {
  const body = section(/^The MCP's use/)!.body;
  assert.match(body, /### Worked example/);
  assert.ok(tableRows(body.slice(body.indexOf("### Worked example"))).length >= 3, "the example names fewer than three jobs");
});

test("the trial filing lists 150 tools in order of channels, each in exactly one real group", () => {
  assert.equal(filing.length, 150, `${filing.length} rows`);
  const names = filing.map((r) => r[1]!);
  assert.equal(new Set(names).size, 150, "a tool is listed twice");
  let last = Infinity;
  for (const r of filing) {
    const channels = Number(r[2]);
    assert.ok(Number.isInteger(channels) && channels <= last, `${r[1]}: out of order`);
    last = channels;
    assert.ok(r[4] === "Unplaced" || groupNames.includes(r[4]!), `${r[1]}: "${r[4]}" is not a group`);
  }
});

test("at most 8 are unplaced, no group holds more than 25, and no group is empty", () => {
  const count = new Map<string, number>();
  for (const r of filing) count.set(r[4]!, (count.get(r[4]!) ?? 0) + 1);
  assert.ok((count.get("Unplaced") ?? 0) <= 8, `${count.get("Unplaced")} unplaced`);
  for (const g of groupNames) {
    const n = count.get(g) ?? 0;
    assert.ok(n >= 1, `${g} is empty`);
    assert.ok(n <= 25, `${g} holds ${n}`);
  }
});

test("the sizes table agrees with the filing", () => {
  const sizes = tableRows(trial.body.slice(trial.body.indexOf("| Group | Tools in the trial |"), trial.body.indexOf("**A held-out check.**")));
  assert.equal(sizes.length, groups.length);
  for (const [g, n] of sizes) {
    assert.equal(filing.filter((r) => r[4] === g).length, Number(n), `${g}: the sizes table disagrees with the filing`);
  }
});
