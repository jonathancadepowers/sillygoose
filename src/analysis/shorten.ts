import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { analysisItems } from "../db/schema.js";
import type { LlmProvider, LlmUsage } from "../providers/llm/index.js";
import { addUsage, spentBy } from "../providers/llm/pricing.js";
import { NOVICE_ASKED, NOVICE_MOST } from "./limits.js";

// An insight's explanation must fit two lines of the analysis page at its
// full width (about 125 characters a line). The extraction is asked to keep
// to NOVICE_ASKED characters; any explanation that still runs past
// NOVICE_MOST is rewritten shorter here, and as a last resort cut back to
// its last whole sentence or word.
export { NOVICE_ASKED, NOVICE_MOST };

// The text cut to fit: whole sentences if at least one fits, else whole words.
export function cutToFit(text: string, most = NOVICE_MOST): string {
  const clean = text.trim().replace(/\s+/g, " ");
  if (clean.length <= most) return clean;
  const head = clean.slice(0, most + 1);
  const sentenceEnd = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  if (sentenceEnd >= most * 0.4) return head.slice(0, sentenceEnd + 1);
  const words = clean.slice(0, most - 1);
  return `${words.slice(0, words.lastIndexOf(" ")).replace(/[,;:\-]+$/, "")}…`;
}

const Shortened = z.object({ items: z.array(z.object({ n: z.number().int(), text: z.string() })) });
const shortenedJsonSchema = (() => {
  const j = z.toJSONSchema(Shortened, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
})();

export const SHORTEN_SYSTEM = `You shorten explanations written for complete beginners. Each numbered explanation is too long. Rewrite each to at most ${NOVICE_ASKED} characters, counting spaces.

Rules:
- Keep the meaning and the plain, beginner-friendly wording. Keep the single most useful point; drop the rest.
- Whole sentences only: one or two. Never end mid-sentence or with an ellipsis.
- Do not add anything the original does not say.
- Return only JSON matching the schema, with one entry for every numbered explanation.`;

// Brings every over-long explanation of an analysis down to size. Safe to
// run again: explanations that fit are left alone.
export async function shortenLong(analysisId: string, llm: LlmProvider): Promise<{ usage: LlmUsage; long: number; rewritten: number; cut: number }> {
  let usage: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 };
  const rows = await db
    .select({ id: analysisItems.id, name: analysisItems.name, novice: analysisItems.novice })
    .from(analysisItems)
    .where(and(eq(analysisItems.analysisId, analysisId), sql`length(${analysisItems.novice}) > ${NOVICE_MOST}`));
  const result = { usage, long: rows.length, rewritten: 0, cut: 0 };
  if (!rows.length) return result;

  const fitted = new Map<string, string>();
  let todo = rows;
  for (let attempt = 1; attempt <= 2 && todo.length; attempt++) {
    try {
      const res = await llm.generateStructured({
        system: SHORTEN_SYSTEM,
        user: todo.map((r, i) => `${i + 1}. [${r.name}] ${r.novice}`).join("\n"),
        schema: Shortened,
        jsonSchema: shortenedJsonSchema,
        thinking: "low",
      });
      usage = addUsage(usage, res.usage);
      for (const a of res.data.items) {
        const row = todo[a.n - 1];
        const text = a.text.trim().replace(/\s+/g, " ");
        if (row && text && text.length <= NOVICE_MOST && !text.endsWith("…")) fitted.set(row.id, text);
      }
    } catch (err) {
      usage = addUsage(usage, spentBy(err));
      console.warn(`[shorten] could not rewrite ${todo.length} explanations: ${err instanceof Error ? err.message : String(err)}`);
    }
    todo = todo.filter((r) => !fitted.has(r.id));
  }
  for (const row of rows) {
    const text = fitted.get(row.id) ?? cutToFit(row.novice);
    await db.update(analysisItems).set({ novice: text }).where(eq(analysisItems.id, row.id));
    if (fitted.has(row.id)) result.rewritten++;
    else result.cut++;
  }
  result.usage = usage;
  return result;
}
