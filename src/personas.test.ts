import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

// The personas list (docs/personas.md) and the videos sorted under it
// (docs/personas-videos.md): checks on their shape and on their counts
// agreeing with each other.
const docs = new URL("../docs/", import.meta.url);
const listPath = new URL("personas.md", docs);
const videosPath = new URL("personas-videos.md", docs);
const list = existsSync(listPath) ? readFileSync(listPath, "utf8") : "";
const videos = existsSync(videosPath) ? readFileSync(videosPath, "utf8") : "";

const VIDEO_LINK = /\]\((https:\/\/sillygoose\.tv\/a\/[a-z0-9]+)\)/g;
const linksIn = (s: string) => [...s.matchAll(VIDEO_LINK)].map((m) => m[1]!);
const sections = (doc: string) =>
  doc.split(/^## /m).slice(1).map((s) => {
    const nl = s.indexOf("\n");
    return { heading: s.slice(0, nl).trim(), body: s.slice(nl + 1) };
  });

type Persona = { name: string; description: string; neighbour: string | null; count: number; examples: string[] };
const personas: Persona[] = sections(list)
  .filter((s) => /\*\*Videos mainly for them:\*\*/.test(s.body))
  .map(({ heading, body }) => {
    const paragraphs = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    const exampleBlock = body.slice(body.indexOf("Examples:"));
    return {
      name: heading,
      description: paragraphs[0] ?? "",
      neighbour: body.match(/\*\*Nearest neighbour:\*\*\s*(.+)/)?.[1] ?? null,
      count: Number(body.match(/\*\*Videos mainly for them:\*\*\s*(\d+)/)?.[1]),
      examples: body.includes("Examples:") ? linksIn(exampleBlock) : [],
    };
  });

// "## The agent builder (38)" in the second document, and "## None (6)".
const groups = new Map(
  sections(videos).flatMap(({ heading, body }) => {
    const m = heading.match(/^(.+) \((\d+)\)$/);
    return m ? [[m[1], { said: Number(m[2]), links: linksIn(body) }] as const] : [];
  }),
);
const allListed = [...groups.values()].flatMap((g) => g.links);
const sentences = (s: string) => s.split(/(?<=[.!?])\s+(?=[A-Z"“'])/).filter((x) => x.trim()).length;

test("both documents exist in docs/", () => {
  assert.ok(existsSync(listPath), "docs/personas.md is missing");
  assert.ok(existsSync(videosPath), "docs/personas-videos.md is missing");
});

test("the list says how many videos were read and on what date, and that many are sorted", () => {
  const m = list.match(/Read \*\*(\d+) videos\*\* on \*\*(\d{1,2} \w+ \d{4})\*\*/);
  assert.ok(m, "no opening line giving the number of videos read and the date");
  assert.equal(allListed.length, Number(m![1]), "the videos sorted do not add up to the number read");
});

test("there are between six and twelve personas", () => {
  assert.ok(personas.length >= 6 && personas.length <= 12, `${personas.length} personas`);
});

test("every persona has a name, a two-to-four sentence description, a nearest neighbour, a count and three to five linked examples", () => {
  for (const p of personas) {
    assert.ok(p.name.length > 0);
    const n = sentences(p.description);
    assert.ok(n >= 2 && n <= 4, `${p.name}: description has ${n} sentences`);
    assert.ok(p.neighbour && p.neighbour.length > 20, `${p.name}: no nearest-neighbour line`);
    assert.ok(Number.isInteger(p.count) && p.count > 0, `${p.name}: no video count`);
    assert.ok(p.examples.length >= 3 && p.examples.length <= 5, `${p.name}: ${p.examples.length} examples`);
  }
});

test("each persona's examples are videos sorted under that same persona", () => {
  for (const p of personas) {
    const g = groups.get(p.name);
    assert.ok(g, `${p.name} has no group in personas-videos.md`);
    for (const e of p.examples) assert.ok(g!.links.includes(e), `${p.name}: example ${e} is not listed under it`);
  }
});

test("persona names describe a kind of person, not a site subject tag", () => {
  const tags = new Set(["text", "image", "video", "audio", "3d", "coding", "agents", "automation", "models", "theory", "benchmarks", "prompting", "open source", "local", "hardware", "infrastructure", "data", "robotics", "science", "education", "gaming", "design", "marketing", "productivity", "search", "security", "safety", "policy", "business", "work", "society"]);
  for (const p of personas) {
    const bare = p.name.toLowerCase().replace(/^the /, "");
    assert.ok(!tags.has(bare), `${p.name} is a subject tag`);
    assert.match(p.description, /^(Someone|A|An)\b/, `${p.name}: the description does not start with a person`);
  }
});

test("no two personas share a description or a name", () => {
  assert.equal(new Set(personas.map((p) => p.name)).size, personas.length);
  assert.equal(new Set(personas.map((p) => p.description)).size, personas.length);
});

test("personas are in order of video count, most first, and none has fewer than five", () => {
  const counts = personas.map((p) => p.count);
  assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
  for (const p of personas) assert.ok(p.count >= 5, `${p.name} has ${p.count} videos`);
});

test("a Dimensions section either places every persona on its traits or says why not", () => {
  const dim = sections(list).find((s) => s.heading === "Dimensions");
  assert.ok(dim, "no Dimensions section");
  const placesAll = personas.every((p) => dim!.body.includes(`| ${p.name} |`));
  const saysNo = /do not support/i.test(dim!.body);
  assert.ok(placesAll || saysNo, "the Dimensions section neither places every persona nor says the videos do not support dimensions");
});

test("every video is listed once, and each persona's count matches its list", () => {
  assert.equal(new Set(allListed).size, allListed.length, "a video is listed more than once");
  for (const p of personas) {
    const g = groups.get(p.name)!;
    assert.equal(g.said, p.count, `${p.name}: heading says ${g.said}, list says ${p.count}`);
    assert.equal(g.links.length, p.count, `${p.name}: ${g.links.length} videos listed, count says ${p.count}`);
  }
  // The table at the top agrees with the sections.
  for (const p of personas) assert.ok(list.includes(`| [${p.name}](#`) && new RegExp(`\\| \\[${p.name}\\]\\([^)]*\\) \\| ${p.count} \\|`).test(list), `${p.name}: table count differs`);
  // Only personas and None as groups.
  for (const name of groups.keys()) assert.ok(name === "None" || personas.some((p) => p.name === name), `unknown group ${name}`);
  // A second persona, where named, is one of the personas and not the video's own.
  for (const { heading, body } of sections(videos)) {
    for (const also of body.matchAll(/\(also: ([^)]+)\)/g)) {
      assert.ok(personas.some((p) => p.name === also[1]), `unknown second persona ${also[1]}`);
      assert.ok(!heading.startsWith(also[1] + " ("), `a video names its own persona as its second`);
    }
  }
});

test("videos under None are at most 15%, and What did not fit gives their number", () => {
  const none = groups.get("None");
  assert.ok(none, "no None group");
  assert.equal(none!.links.length, none!.said);
  assert.ok(none!.links.length <= allListed.length * 0.15, `${none!.links.length} of ${allListed.length} under None`);
  const fit = sections(list).find((s) => s.heading === "What did not fit");
  assert.ok(fit, "no What did not fit section");
  assert.match(fit!.body, new RegExp(`\\b${none!.links.length} videos\\b`));
});
