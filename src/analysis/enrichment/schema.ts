import { z } from "zod";

// Pass 2 (enrichment) outputs. These calls run with web grounding on, so the
// model may use current information. They ask only for what the analysis page
// shows: a link for a tool, term or person, and a verdict with its reasoning
// for a take or tip. Links the model proposes are verified by us before being
// stored.

export const EntityEnrichment = z.object({
  link: z
    .string()
    .nullable()
    .describe("Full URL of the best page for this item: the official site, or official docs, or a canonical reference page (e.g. Wikipedia). Only a URL that appeared in your search results. null if none."),
});
export type EntityEnrichment = z.infer<typeof EntityEnrichment>;

export const ARGUMENT_VERDICTS = ["supported", "contested", "unsupported", "outdated", "opinion", "unverifiable"] as const;
export const TIP_VERDICTS = ["sound", "contested", "outdated", "risky", "unverifiable"] as const;

export const ArgumentAssessment = z.object({
  verdict: z.enum(ARGUMENT_VERDICTS),
  assessment: z
    .string()
    .describe("2-3 sentences: how the claim holds up against current public information, with the strongest point for and against. Plain prose, no markdown."),
});
export type ArgumentAssessment = z.infer<typeof ArgumentAssessment>;

export const TipAssessment = z.object({
  verdict: z.enum(TIP_VERDICTS),
  assessment: z
    .string()
    .describe("2-3 sentences: whether this guidance is still good advice today, any caveats, and whether something has changed since the video. Plain prose, no markdown."),
});
export type TipAssessment = z.infer<typeof TipAssessment>;

function toJsonSchema(s: z.ZodType) {
  const j = z.toJSONSchema(s, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
}
export const entityEnrichmentJsonSchema = toJsonSchema(EntityEnrichment);
export const argumentAssessmentJsonSchema = toJsonSchema(ArgumentAssessment);
export const tipAssessmentJsonSchema = toJsonSchema(TipAssessment);
