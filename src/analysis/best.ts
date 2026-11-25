import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { analysisItems, bestMoments, type ItemSection } from "../db/schema.js";
import type { LlmProvider, LlmUsage } from "../providers/llm/index.js";
import { addUsage } from "../providers/llm/pricing.js";

// The Best Three Moments: of everything a video's analysis found (its tools,
// terms and tips), the three most worth a reader's time, each with a short
// title and a line on why. Always three, even from a thin video (then the
// three least weak); the model's scores are kept, unseen, to find weak trios.
//
// What "worth it" means, in order: practical (one person, alone, could act on
// it this week with tools available today) is a gate; then impact (the size
// of the payoff); then novelty (would someone who already follows AI channels
// be surprised?). Novelty is helped by the library itself: each candidate
// carries how many other analysed videos named the same thing this past month.

const KIND: Record<ItemSection, string> = { tool: "Tool", term: "Term", argument: "Tip" };

// The line on why a moment is worth it fits three lines of its card: one sentence, this many characters at most.
export const WHY_MAX = 110;

const Best = z.object({
  scores: z.array(
    z.object({
      n: z.number().describe("The candidate's number."),
      practical: z.boolean().describe("True only if one person, working alone, could act on it this coming week with tools available today, from what the video shows."),
      impact: z.number().describe("1 to 5: how big the payoff is for that person if they act on it (time or money saved, a new capability, a costly mistake avoided)."),
      novelty: z.number().describe("1 to 5: how surprising it would be to someone who already follows AI channels closely. A thing many other videos name is rarely novel."),
    }),
  ),
  picks: z
    .array(
      z.object({
        n: z.number().describe("The chosen candidate's number."),
        title: z.string().describe("A short title for the moment, at most 8 words, in sentence case. Says the thing to do or to know, not the video's topic."),
        why: z.string().describe(`One sentence, at most ${WHY_MAX} characters: what the reader can do with it and what it gets them. Plain words.`),
      }),
    )
    .describe("Exactly three, the best first, each a different candidate about a different thing."),
});
const bestJsonSchema = (() => {
  const j = z.toJSONSchema(Best, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
})();

export const BEST_SYSTEM = `You choose the three moments of a video about AI that are most worth a viewer's time. The video's analysis has already listed its tools, terms and tips; you choose only from that list, by number.

Who the reader is: one person, building with AI alone or using it for themselves: a solo developer, a maker, a curious professional. Not a team lead, not an investor, not a company.

How to judge every candidate (give each one scores):
- practical: a gate. True only when that one person could act on it this coming week, with tools available today, from what the video shows: a technique to try, a setting to change, a workflow to copy, a tool with a clear use. A thing merely mentioned, explained in the abstract, or needing a company to do it is false.
- impact, 1 to 5: how big the payoff is for that person if they act on it. Big and certain beats clever and marginal.
- novelty, 1 to 5: how surprising it would be to someone who already follows AI channels closely. Each candidate says how many other analysed videos named the same thing this past month: a thing many videos name is rarely novel, however well this video explains it; a technique only this video shows usually is.

How to choose the three:
- Prefer candidates that pass the practical gate; among them, rank by impact, then novelty. Break ties in favour of the one the video shows most clearly, with steps.
- Never choose: comparisons of which model beats which, benchmark results, news and announcements, predictions and hype, sponsor messages, advice that only a company or a team could use, and generic advice anyone would give ("write clear prompts", "test your code").
- The three must be about three different things: at most two of them about the same tool or product, unless the whole video is about that one tool.
- Always choose exactly three. If the video is thin, choose the three least weak, and still write them plainly and honestly, without overselling.

How to write each pick:
- title: at most 8 words, sentence case, saying the thing to do or to know.
- why: ONE sentence of at most ${WHY_MAX} characters, counting spaces (a strict limit: it must fit three short lines). What the reader can do with it and what it gets them. Plain words. No hype words, no exclamation marks. Never suggest the reader can skip the video; the point is to find the parts worth watching.`;

type Candidate = { id: string; section: ItemSection; name: string; novice: string; context: string | null; role: string | null; seconds: number; others: number };

export function bestUserPrompt(input: { videoTitle: string | null; channel: string | null; candidates: Candidate[] }): string {
  const lines = input.candidates.map(
    (c, i) =>
      `${i + 1}. [${KIND[c.section]}] ${c.name}: ${c.novice}${c.context ? ` Why it came up: ${c.context}` : ""}${c.role === "key" ? " (central to the video)" : ""} (named in ${c.others} other analysed video${c.others === 1 ? "" : "s"} this past month)`,
  );
  return `Video: ${input.videoTitle ?? "(untitled)"}${input.channel ? `, by ${input.channel}` : ""}\n\nCandidates:\n${lines.join("\n")}`;
}

// Chooses and keeps the three. Returns how many were kept (0 when there was nothing to choose from).
export async function pickBestMoments(analysisId: string, llm: LlmProvider, video: { title: string | null; channel: string | null }): Promise<{ usage: LlmUsage; kept: number }> {
  let usage: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 };
  // Every insight listed on the page: no sponsor messages, nothing hidden for everyone,
  // a tool or term once (its first mention), with how many other videos named it this month.
  const rows = (
    await db.execute(sql`
      with mine as (
        select i.id, i.section, i.name, i.novice, i.context, i.role, i.timestamp_seconds as seconds, coalesce(e.same_as, e.id) as thing,
          row_number() over (partition by i.section, case when i.section in ('tool', 'term') then coalesce(e.same_as, e.id, i.id) else i.id end order by i.timestamp_seconds, i.position) as nth
        from analysis_items i left join entities e on e.id = i.entity_id
        where i.analysis_id = ${analysisId}::uuid and coalesce(i.role, '') <> 'sponsor'
      )
      select m.id, m.section, m.name, m.novice, m.context, m.role, m.seconds,
        (select count(distinct a.source_id)::int from analysis_items j
           join analyses a on a.id = j.analysis_id and a.status = 'complete' and a.id <> ${analysisId}::uuid and a.created_at > now() - interval '30 days'
           left join entities f on f.id = j.entity_id
           where m.thing is not null and coalesce(f.same_as, f.id) = m.thing) as others
      from mine m
      where m.nth = 1 and not exists (select 1 from default_hidden d where d.active and d.entity_id = m.thing)
      order by m.seconds`)
  ).rows as Candidate[];
  if (rows.length < 3) return { usage, kept: 0 };

  const user = bestUserPrompt({ videoTitle: video.title, channel: video.channel, candidates: rows });
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await llm.generateStructured({ system: BEST_SYSTEM, user, schema: Best, jsonSchema: bestJsonSchema, thinking: "low" });
    usage = addUsage(usage, res.usage);
    const scoreOf = new Map(res.data.scores.map((s) => [s.n, s]));
    const seen = new Set<number>();
    const picks = res.data.picks.filter((p) => {
      const ok = Number.isInteger(p.n) && p.n >= 1 && p.n <= rows.length && !seen.has(p.n) && p.title.trim() && p.why.trim();
      if (ok) seen.add(p.n);
      return ok;
    });
    if (picks.length < 3) continue;
    await db.delete(bestMoments).where(eq(bestMoments.analysisId, analysisId));
    await db.insert(bestMoments).values(
      picks.slice(0, 3).map((p, i) => {
        const s = scoreOf.get(p.n);
        return {
          analysisId,
          position: i + 1,
          itemId: rows[p.n - 1]!.id,
          title: p.title.trim(),
          why: p.why.trim(),
          scores: s ? { practical: s.practical, impact: s.impact, novelty: s.novelty } : null,
        };
      }),
    );
    const t = await tightenBestWhy(analysisId, llm);
    usage = addUsage(usage, t.usage);
    return { usage, kept: 3 };
  }
  return { usage, kept: 0 };
}

// The three, for a page: in their order, each with its insight (gone if the insight is).
export async function loadBestMoments(analysisId: string) {
  return db
    .select({ position: bestMoments.position, title: bestMoments.title, why: bestMoments.why, itemId: analysisItems.id, section: analysisItems.section, name: analysisItems.name, seconds: analysisItems.timestampSeconds })
    .from(bestMoments)
    .innerJoin(analysisItems, and(eq(analysisItems.id, bestMoments.itemId)))
    .where(eq(bestMoments.analysisId, analysisId))
    .orderBy(bestMoments.position);
}

// A "why" over the limit is rewritten to fit, by a short second call; one still over is cut at a word.
const Tighter = z.object({ items: z.array(z.object({ n: z.number(), why: z.string() })) });
const tighterJsonSchema = (() => {
  const j = z.toJSONSchema(Tighter, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
})();
const TIGHTER_SYSTEM = `You shorten one-line explanations of why a moment in a video about AI is worth watching. Rewrite each to ONE sentence of at most ${WHY_MAX} characters, counting spaces. Keep what the reader can do and what it gets them; drop the rest. Plain words, no hype, no exclamation marks. Answer with every number given.`;

const cutAtWord = (text: string, max: number): string => {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).replace(/[,;:.\s]+$/, "")}…`;
};

export async function tightenBestWhy(analysisId: string, llm: LlmProvider): Promise<{ usage: LlmUsage; long: number; fixed: number }> {
  let usage: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 };
  let rows = (await db.select({ id: bestMoments.id, why: bestMoments.why }).from(bestMoments).where(eq(bestMoments.analysisId, analysisId))).filter((r) => r.why.length > WHY_MAX);
  const long = rows.length;
  for (let attempt = 1; attempt <= 2 && rows.length; attempt++) {
    const user = rows.map((r, i) => `${i + 1}. ${r.why}`).join("\n");
    const res = await llm.generateStructured({ system: TIGHTER_SYSTEM, user, schema: Tighter, jsonSchema: tighterJsonSchema, thinking: "low" });
    usage = addUsage(usage, res.usage);
    for (const a of res.data.items) {
      const row = rows[a.n - 1];
      const why = a.why.trim();
      if (row && why && why.length <= WHY_MAX) {
        await db.update(bestMoments).set({ why }).where(eq(bestMoments.id, row.id));
        row.why = why;
      }
    }
    rows = rows.filter((r) => r.why.length > WHY_MAX);
  }
  for (const r of rows) await db.update(bestMoments).set({ why: cutAtWord(r.why, WHY_MAX) }).where(eq(bestMoments.id, r.id));
  return { usage, long, fixed: long - rows.length };
}
