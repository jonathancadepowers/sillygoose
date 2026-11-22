import { z } from "zod";

// Pass 2 (enrichment) outputs. These calls run with web grounding on, so the
// model may use current information. They ask only for what the analysis page
// shows: a link for a tool, term or person. Links the model proposes are
// verified by us before being stored.

export const EntityEnrichment = z.object({
  name: z
    .string()
    .describe("What this thing is properly called, spelled as its maker or the field spells it. The name given, unchanged, when that is already right or when you are not sure what it is."),
  link: z
    .string()
    .nullable()
    .describe("Full URL of the best page for this item: its official site, or its official docs or repository, or a canonical reference page (e.g. Wikipedia). null only if you could not tell what the item is."),
});
export type EntityEnrichment = z.infer<typeof EntityEnrichment>;

function toJsonSchema(s: z.ZodType) {
  const j = z.toJSONSchema(s, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
}
export const entityEnrichmentJsonSchema = toJsonSchema(EntityEnrichment);

// The first, cheap try: what the model already knows, with no web search.
export const KnownEntity = z.object({
  known: z.boolean().describe("True only if you are certain what this is and it is well established. False for anything you do not recognise for certain, and for anything that may be new."),
  name: z.string().describe("What it is properly called. The name given, unchanged, when known is false."),
  link: z.string().nullable().describe("Its official address, only when known is true and you are certain of the address. Otherwise null."),
});
export type KnownEntity = z.infer<typeof KnownEntity>;
export const knownEntityJsonSchema = toJsonSchema(KnownEntity);

// The same first try for many things at once: one call for a video's whole list.
export const KnownMany = z.object({
  items: z.array(
    z.object({
      n: z.number().int().describe("The number of the thing in the list given."),
      known: z.boolean().describe("True only if you are certain what this is and it is well established."),
      name: z.string().describe("What it is properly called. The name given, unchanged, when known is false."),
      link: z.string().nullable().describe("Its official address, only when known is true and you are certain of the address. Otherwise null."),
    }),
  ),
});
export type KnownMany = z.infer<typeof KnownMany>;
export const knownManyJsonSchema = toJsonSchema(KnownMany);

// Choosing among the pages a plain web search returned.
export const Picked = z.object({
  name: z.string().describe("What this thing is properly called, as its maker spells it. The name given, unchanged, when that is already right or when you are not sure."),
  pick: z.number().int().nullable().describe("The number of the result that is this thing's own page. null if none of them is."),
});
export type Picked = z.infer<typeof Picked>;
export const pickedJsonSchema = toJsonSchema(Picked);
