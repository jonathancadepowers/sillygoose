import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { analyses, analysisItems, type ItemSection } from "../db/schema.js";
import type { LlmProvider, LlmUsage } from "../providers/llm/index.js";
import { addUsage } from "../providers/llm/pricing.js";

// Who a video is for: up to three of the twelve personas in docs/personas.md,
// most fitting first, shown as chips in the tl;dr box under "Who It's For".
// The analysis chooses them; it may only choose from these twelve and never
// makes one up. A video for nobody on the list (a song, a fan livestream) may
// get none.
//
// The twelve are copied here from docs/personas.md, word for word, in its
// order (personas.test.ts checks they still agree). A chip is the persona's
// name without "The"; its note is the first sentence of the description.

export type Persona = {
  id: string; // stable, stored on the analysis
  name: string; // as docs/personas.md heads it
  description: string;
  neighbour: string; // its "Nearest neighbour" line
};

export const PERSONAS: readonly Persona[] = [
  {
    id: "new-model-early-adopter",
    name: "The new-model early adopter",
    description: "Someone who tries each frontier model in the week it ships and keeps a running sense of which one is best. They code a little, make things, and follow the launches closely, for work or for fun. From a video they want hands-on tests, side-by-side comparisons and a verdict on whether the new release is worth switching to.",
    neighbour: "Unlike the market watcher, they judge a release by what it can do in their hands, not by what it does to its maker's share price.",
  },
  {
    id: "hands-on-developer",
    name: "The hands-on developer",
    description: "A programmer who writes software at their own keyboard and now does much of it by directing coding agents such as Claude Code or Codex. They are tuning their own setup: which model to code with, how to instruct it, how to stop it calling broken work finished. From a video they want techniques they can try on their own project that afternoon.",
    neighbour: "Unlike the engineering lead, they are improving how they themselves work, not how a whole team reviews and merges agent-written code.",
  },
  {
    id: "agent-builder",
    name: "The agent builder",
    description: "An engineer whose product is itself an AI agent or AI feature: a bookkeeping agent, a sales assistant, a reader for messy documents. They take the model as given and design everything around it: tools, memory, evaluations, and checks that catch a wrong answer before a customer does. From a video they want the architecture and the hard lessons of a team that has already shipped one, often in work where a wrong number is costly.",
    neighbour: "Unlike the model maker, they never change the model itself; unlike the engineering lead, the agent is what they sell, not how they write their code.",
  },
  {
    id: "model-maker",
    name: "The model maker",
    description: "Someone who works on the models themselves: training and post-training them, studying how they work inside, or running open models on their own hardware and servers. They read papers and model cards and care about architectures, training data, compression and serving costs. From a video they want the technique behind a new model explained well enough to judge it or reuse it.",
    neighbour: "Unlike the agent builder, who uses a model through someone else's service, they train, change or host the model.",
  },
  {
    id: "engineering-lead",
    name: "The engineering lead",
    description: "Someone responsible for how a whole engineering team or company ships software, now that agents write much of the code. Their problems appear only at scale: more pull requests than people can review, merge queues that jam, agents trampling each other, code nobody understands. From a video they want to hear how another company reorganised review, testing and infrastructure, with the numbers.",
    neighbour: "Unlike the hands-on developer, their question is not how to code with an agent but how hundreds of agent-written changes get safely into one codebase.",
  },
  {
    id: "long-view-thinker",
    name: "The long-view thinker",
    description: "Someone trying to work out where AI is taking everyone: how soon machines out-research people, whether labs and governments can keep control, and what happens to work. They read safety reports, essays and forecasts and want arguments, evidence and dates rather than product demos. From a video they want to know how seriously to take the latest warning or prediction.",
    neighbour: "Unlike the science-curious onlooker, they look past a breakthrough to what it says about what comes next.",
  },
  {
    id: "market-watcher",
    name: "The market watcher",
    description: "Someone who follows AI as a story of money and power: valuations and stock offerings, the chip makers and the people who run them, and the governments leaning on them all. They may hold the shares, work in finance, or simply track the industry closely. From a video they want to know what just happened, why it matters for who wins, and what may come next.",
    neighbour: "Unlike the long-view thinker, they ask who profits and who controls the industry, not whether people stay in control of the technology.",
  },
  {
    id: "self-reliant-sysadmin",
    name: "The self-reliant sysadmin",
    description: "Someone who runs machines (a home lab, a personal server, or an employer's systems) and wants them up, private and out of an attacker's hands. They self-host what others rent, wire up Raspberry Pis, and follow every breach and outage, now that AI makes attacks cheaper. From a video they want either a setup they can copy or a clear account of a new threat and how to defend against it.",
    neighbour: "Unlike the hands-on developer, they care about the systems software runs on and how those can be broken into, not about writing software faster.",
  },
  {
    id: "business-leader",
    name: "The business leader",
    description: "A founder or executive deciding what their company does with AI, or what company to start because of it. They weigh how small a team can now be, which software to build or buy, how to get staff to adopt AI, and whether the spending pays. From a video they want the experience of other leaders and the numbers behind it.",
    neighbour: "Unlike the everyday power user, they decide for an organisation, not for their own day; unlike the engineering lead, the question is the business, not the codebase.",
  },
  {
    id: "everyday-power-user",
    name: "The everyday power user",
    description: "Someone who is not a programmer but uses Claude, ChatGPT and similar assistants every day, for a job, a side business or home life. They want each new feature (spreadsheets, whiteboards, desktop apps, an assistant that works their computer) and a way to put it to use. From a video they want a step-by-step walk-through they can copy without writing code.",
    neighbour: "Unlike the hands-on developer, they never read the code the assistant writes; unlike the early adopter, they want to use a feature, not rank a model.",
  },
  {
    id: "science-curious-onlooker",
    name: "The science-curious onlooker",
    description: "Someone outside AI research who is fascinated by what AI is now finding in mathematics, physics, biology and medicine. They want a breakthrough explained in plain terms: what was solved, how the AI helped, and whether the claim holds up. From a video they want to understand the discovery, not to use or build anything.",
    neighbour: "Unlike the long-view thinker, the discovery itself is the point, not what it says about how soon AI overtakes people.",
  },
  {
    id: "video-creator",
    name: "The video creator",
    description: "A YouTuber, filmmaker or marketer who makes videos and wants AI to do more of the work: editing, effects, animation, even whole commercials. They often work alone or with a tiny team and no budget for a crew. From a video they want a workflow they can reproduce, with the tools named and the settings shown.",
    neighbour: "Unlike the everyday power user, what they want out is a finished video, and they will learn tools like Premiere or Blender to get it.",
  },
];

// The most a video gets.
export const MOST_PERSONAS = 3;

const BY_ID = new Map(PERSONAS.map((p) => [p.id, p]));

// A chip's words: the persona's name without "The" ("Model maker").
export function chipName(p: Persona): string {
  const s = p.name.replace(/^the\s+/i, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// A chip's note: the first sentence of the description, word for word.
export function definition(p: Persona): string {
  return p.description.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? p.description;
}

// The personas kept on an analysis, as a page shows them: only ones still on
// the list, each once, in the order kept, three at most.
export function personasOf(ids: readonly string[] | null | undefined): Persona[] {
  const out: Persona[] = [];
  for (const id of ids ?? []) {
    const p = BY_ID.get(id);
    if (p && !out.includes(p)) out.push(p);
  }
  return out.slice(0, MOST_PERSONAS);
}

// "the-market-watcher", "The market watcher", "market watcher" -> "market-watcher".
const keyOf = (s: string) => s.toLowerCase().replace(/^\s*the[\s-]+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// The personas to keep from what the model proposed: those on the list (by id
// or by name), each once, in the order given, three at most.
export function settlePersonas(proposed: readonly string[]): string[] {
  const out: string[] = [];
  for (const p of proposed) {
    const id = keyOf(p);
    if (BY_ID.has(id) && !out.includes(id)) out.push(id);
  }
  return out.slice(0, MOST_PERSONAS);
}

const Choice = z.object({
  personas: z
    .array(z.string())
    .describe(`The ids of the personas the video is for, most fitting first: one to ${MOST_PERSONAS}, or none only when the video is for nobody on the list.`),
});
const choiceJsonSchema = (() => {
  const j = z.toJSONSchema(Choice, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  // The model may only answer with the list's ids.
  const props = j.properties as Record<string, { items?: Record<string, unknown>; maxItems?: number }>;
  props.personas!.items = { type: "string", enum: PERSONAS.map((p) => p.id) };
  props.personas!.maxItems = MOST_PERSONAS;
  return j;
})();

export const PERSONAS_SYSTEM = `You say who a video about AI is for, so that a reader can tell at a glance whether it is aimed at them. You choose from a fixed list of twelve kinds of viewer, the personas below, and from nothing else. Never make one up.

The personas, each with its id, what it is, and the persona it is most easily confused with:

${PERSONAS.map((p) => `- id: ${p.id}\n  ${p.name}. ${p.description}\n  Nearest neighbour: ${p.neighbour}`).join("\n\n")}

How to choose:
- Pick the personas this video is really for: the viewers who would get what they come to videos for out of this one. Judge by what the video does (a walk-through, a test of a new model, a company's lessons, a news story about money), not by the subjects it mentions in passing.
- Most fitting first. The first is the persona the video is mainly for; add a second or third only when the video serves that viewer nearly as well. Many videos have one or two; three is the most.
- Use the nearest-neighbour lines to decide between two that are close.
- Choose at least one whenever any persona fits reasonably. Choose none only when the video is plainly for nobody on the list: a song, a channel's fan livestream, a conference's closing remarks, gaming news.
- Answer with the ids exactly as written above.`;

const KIND: Record<ItemSection, string> = { tool: "Tool", term: "Term", argument: "Tip" };
type Row = { section: ItemSection; name: string; novice: string; role: string | null };

export function personasUserPrompt(input: { videoTitle: string | null; channel: string | null; summary: string | null; items: Row[] }): string {
  const lines = input.items.map((r) => `- [${KIND[r.section]}] ${r.name}${r.role === "key" ? " (central to the video)" : ""}: ${r.novice}`);
  return [
    `Video: ${input.videoTitle ?? "(untitled)"}${input.channel ? `, by ${input.channel}` : ""}`,
    input.summary ? `\nSummary:\n${input.summary}` : "",
    lines.length ? `\nWhat the video covers:\n${lines.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// Chooses and keeps the personas for one analysis: a list of none to three
// once chosen; left unset (null) when there was nothing to go on or the
// choosing failed, so the page shows no chips.
export async function tagPersonas(analysisId: string, llm: LlmProvider, video: { title: string | null; channel: string | null }): Promise<{ usage: LlmUsage; personas: string[] | null }> {
  let usage: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 };
  const analysis = await db.query.analyses.findFirst({ where: eq(analyses.id, analysisId), columns: { summary: true } });
  // What the video is about first, then the rest, in the order the video brings it up; never what paid to be there.
  const items = (await db
    .select({ section: analysisItems.section, name: analysisItems.name, novice: analysisItems.novice, role: analysisItems.role })
    .from(analysisItems)
    .where(and(eq(analysisItems.analysisId, analysisId), ne(sql`coalesce(${analysisItems.role}, '')`, "sponsor")))
    .orderBy(sql`case when ${analysisItems.role} = 'key' then 0 else 1 end`, analysisItems.timestampSeconds)
    .limit(80)) as Row[];
  if (!analysis?.summary && items.length === 0) return { usage, personas: null };

  const user = personasUserPrompt({ videoTitle: video.title, channel: video.channel, summary: analysis?.summary ?? null, items });
  // Asked again once if it answered only with names not on the list.
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await llm.generateStructured({ system: PERSONAS_SYSTEM, user, schema: Choice, jsonSchema: choiceJsonSchema, thinking: "low" });
    usage = addUsage(usage, res.usage);
    const personas = settlePersonas(res.data.personas);
    if (personas.length === 0 && res.data.personas.length > 0) continue;
    await db.update(analyses).set({ personas }).where(eq(analyses.id, analysisId));
    return { usage, personas };
  }
  return { usage, personas: null };
}
