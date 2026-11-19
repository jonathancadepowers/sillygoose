import { z } from "zod";

// Pass 1 (extraction) output. Everything here must come from the transcript,
// except `example` when example_from_video is false. Enrichment fields (links,
// standing, assessment) are a separate pass and a separate schema.

const baseItem = {
  name: z.string().describe("Short name of the item as the video refers to it."),
  timestamp_seconds: z
    .number()
    .describe("Seconds into the video where this is first mentioned or best explained. Use the [h:mm:ss] markers."),
  intermediate: z
    .string()
    .describe("1-2 sentences for someone moderately familiar with the domain, as the video uses it."),
  novice: z
    .string()
    .describe("1-2 sentences re-explained for a complete beginner in plain language, with a simple comparison where it helps. Not a shortened copy of intermediate."),
  example: z
    .string()
    .describe("2-3 sentence real-world, practical example a novice can follow. Use the video's own example if it gives one."),
  example_from_video: z
    .boolean()
    .describe("true if the example is the video's own; false if you supplied it."),
  speaker: z
    .string()
    .nullable()
    .describe("Who says it, when identifiable and there are several speakers; otherwise null."),
};

export const ToolItem = z.object(baseItem);
export const TermItem = z.object(baseItem);
export const ArgumentItem = z.object({
  ...baseItem,
  name: z.string().describe("The claim, opinion, or prediction, stated in one short sentence."),
});
export const TipItem = z.object({
  ...baseItem,
  name: z.string().describe("The tip, trick, or piece of guidance, stated as a short imperative sentence."),
});

export const Extraction = z.object({
  summary: z.string().describe("1-2 sentence neutral summary of what the video is about."),
  speakers: z.array(z.string()).describe("Names or roles of speakers, if identifiable. Empty if unknown."),
  tools: z
    .array(ToolItem)
    .describe("Every product, tool, platform, model, library, or company named in the video."),
  terms: z
    .array(TermItem)
    .describe("Technical jargon a novice would not know, defined as used in this video. Product names belong in tools, not here."),
  arguments: z
    .array(ArgumentItem)
    .describe("Claims, opinions, and predictions someone could disagree with. Not neutral facts."),
  tips: z
    .array(TipItem)
    .describe("Practical suggestions, tips, tricks, workflows, and guidance the video gives: things a viewer could go and do."),
});

export type Extraction = z.infer<typeof Extraction>;
export type ExtractedItem = z.infer<typeof ToolItem>;

// JSON Schema handed to the model as the response format.
export const extractionJsonSchema = (() => {
  const s = z.toJSONSchema(Extraction, { target: "draft-7" }) as Record<string, unknown>;
  delete s.$schema;
  return s;
})();
