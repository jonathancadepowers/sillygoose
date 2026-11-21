import { z } from "zod";

// Pass 2 (enrichment) outputs. These calls run with web grounding on, so the
// model may use current information. They ask only for what the analysis page
// shows: a link for a tool, term or person. Links the model proposes are
// verified by us before being stored.

export const EntityEnrichment = z.object({
  link: z
    .string()
    .nullable()
    .describe("Full URL of the best page for this item: the official site, or official docs, or a canonical reference page (e.g. Wikipedia). Only a URL that appeared in your search results. null if none."),
});
export type EntityEnrichment = z.infer<typeof EntityEnrichment>;

function toJsonSchema(s: z.ZodType) {
  const j = z.toJSONSchema(s, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
}
export const entityEnrichmentJsonSchema = toJsonSchema(EntityEnrichment);
