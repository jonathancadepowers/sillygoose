import { z } from "zod";
import { NOVICE_ASKED } from "./limits.js";
import { FRONTIER_LABS } from "../db/schema.js";

// Pass 1 (extraction) output. Everything here must come from the transcript.
// It asks only for what the analysis page shows: nothing is requested "in
// case". Links come from a separate pass with its own schema.

const baseItem = {
  name: z.string().describe("Short name of the item as the video refers to it."),
  // The marker itself, not a number of seconds: a model asked to turn
  // "1:17:36" into seconds gets the sum wrong often enough to matter.
  timestamp: z
    .string()
    .describe("Where in the video this is first mentioned or best explained: the [h:mm:ss] marker of that line of the transcript, copied exactly, without the brackets. For example 0:07:42 or 1:17:36."),
  novice: z
    .string()
    .describe(
      `One or two short sentences explaining it to a complete beginner in plain language, with a simple comparison where it helps. At most ${NOVICE_ASKED} characters in all, counting spaces: it must fit two lines of a page.`,
    ),
  context: z
    .string()
    .describe(
      "1-2 sentences on the setting in which the video brought this up: what was being discussed at that moment, and why this came up. Not a definition, and not a repeat of the explanation.",
    ),
  search: z
    .string()
    .describe(
      "What to type into a web search to read more about exactly this: 2 to 7 plain words, no quotation marks. Include the product it belongs to, or its field, whenever the name alone could mean something else: \"Claude Code plan mode\", \"YAML front matter notes\", \"one-shot prompt LLM\".",
    ),
};

// How much an item matters to the video. The page puts what is "key" first.
const ROLE_WHAT =
  "key: the video is about it, shows it in use, or spends real time on it. mention: named in passing, as a comparison or an example. Most items are mentions.";

export const ToolItem = z.object({
  ...baseItem,
  role: z
    .enum(["key", "mention", "sponsor", "aside"])
    .describe(
      `${ROLE_WHAT} sponsor: it is there because it paid to be: the video's sponsor and the sponsor's own products, or the maker's own course, community or newsletter being sold. Only those: something else that merely comes up during the advert (the tools a sponsor's product works with, a customer it names) is a mention or an aside, and a company the maker simply works for or praises is not a sponsor. aside: an everyday thing that only turns up in a story or an example and has nothing to do with the subject (a news outlet, a bank, a phone, a game).`,
    ),
  kind: z
    .enum(["product", "model", "company"])
    .describe(
      "What sort of thing it is. model: an AI model itself, from any maker (GPT-6.2 Sol, Kimi K3.1 Pro, DeepSeek R1, Qwen, Flux, Whisper, a named open-weights model). company: a company or lab that makes technology, named as itself (Anthropic, NVIDIA, Microsoft). Never a government body, a school or university, a charity, a news outlet or a person: those are not tools at all. product: everything else a person uses: an app, a service, a library, a framework, a device, a benchmark, including the apps built around a model (ChatGPT, Claude Code). When a name is both a company and the product it makes (Lovable, Cursor, Notion, Midjourney, Perplexity), it is a product: company is only for a technology company or lab named as itself, one that makes several things (Anthropic, NVIDIA, Microsoft).",
    ),
  lab: z
    .enum(["none", ...FRONTIER_LABS])
    .describe("The lab that makes it, when this is an AI model made by OpenAI, Anthropic or Google (for example a GPT, Claude or Gemini model). Otherwise none."),
});
export const TermItem = z.object({ ...baseItem, role: z.enum(["key", "mention"]).describe(ROLE_WHAT) });
// A tip or a take has no search of its own: the page offers none for it.
const { search: _search, ...claimItem } = baseItem;
export const ArgumentItem = z.object({
  ...claimItem,
  role: z
    .enum(["key", "mention", "sponsor"])
    .describe(
      "key: one of the video's few main points, the ones a two-sentence summary of its argument would have to include: usually two to four of them, and never more than a third of the list. mention: every other point, however sound. sponsor: a recommendation of the video's sponsor or of something the maker is selling.",
    ),
  name: z.string().describe("The point, stated in one short sentence: a claim, opinion or prediction as the claim itself, a piece of advice as a short imperative."),
});

// A person, organization or product named in the summary, so the page can
// turn the name into a link.
export const SUMMARY_MENTION_KINDS = ["person", "organization", "product"] as const;
export const SummaryMention = z.object({
  text: z.string().describe("The name exactly as it is written in the summary, character for character."),
  kind: z.enum(SUMMARY_MENTION_KINDS),
});

export const Extraction = z.object({
  summary: z
    .string()
    .describe(
      "3-4 sentences introducing the video to someone who knows nothing about its field. Start wide: who is speaking, what kind of video it is, and the broad subject in everyday words. Then the main point, and why it matters. No jargon: if a term from the video is needed, explain it in plain words in the same sentence.",
    ),
  summary_mentions: z
    .array(SummaryMention)
    .describe("Every person, company, organization and product named in the summary, once each."),
  tools: z
    .array(ToolItem)
    .describe("Every product, tool, platform, model, library, or company named in the video."),
  terms: z
    .array(TermItem)
    .describe("Technical jargon a novice would not know, defined as used in this video. Product names belong in tools, not here."),
  arguments: z
    .array(ArgumentItem)
    .describe("The video's tips and takes, in one list: claims, opinions and predictions someone could disagree with, and practical advice a viewer could go and do. Not neutral facts. Each point once."),
});

export type Extraction = z.infer<typeof Extraction>;
export type ExtractedItem = Omit<z.infer<typeof TermItem>, "search" | "role"> & { search?: string; role: "key" | "mention" | "sponsor" | "aside"; kind?: "product" | "model" | "company"; lab?: z.infer<typeof ToolItem>["lab"] };

// JSON Schema handed to the model as the response format.
const toJsonSchema = (schema: z.ZodType) => {
  const s = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  delete s.$schema;
  return s;
};
export const extractionJsonSchema = toJsonSchema(Extraction);

// The extraction runs as several calls at once, each returning a part of the
// whole (see pipeline.ts). The order of keys is the order the model writes in.
export const SummaryPart = Extraction.pick({ summary: true, summary_mentions: true });
export const summaryPartJsonSchema = toJsonSchema(SummaryPart);
export const toolsPartJsonSchema = toJsonSchema(Extraction.pick({ tools: true }));
export const termsPartJsonSchema = toJsonSchema(Extraction.pick({ terms: true }));
export const claimsPartJsonSchema = toJsonSchema(Extraction.pick({ arguments: true }));
// The sweep for anything missed returns items of all three kinds.
export const sweepPartJsonSchema = toJsonSchema(Extraction.pick({ tools: true, terms: true, arguments: true }));
