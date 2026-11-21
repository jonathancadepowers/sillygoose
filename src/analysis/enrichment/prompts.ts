import type { EntityKind } from "../../db/schema.js";

const today = () => new Date().toISOString().slice(0, 10);

export const ENTITY_SYSTEM = `You find the best web page for a single tool, product, model, company, person, or technical term that was mentioned in a technology video, using web search.

Rules:
- Always run a web search before answering, even for things you know well.
- The link must be a URL that appeared in your search results. Never construct or guess a URL. If you did not see a suitable one, return null.
- Tools, products, models, companies: the official site first, then official documentation, then a canonical reference page.
- A general technical term with no owner: a Wikipedia or standards page.
- People: their own site first, then their page at the organization they work for, then Wikipedia, then their main public profile. Be sure it is the person the video means, not someone who shares the name; if you cannot tell, return null.
- Return only JSON matching the schema.`;

const KIND_LABEL: Record<EntityKind, string> = {
  tool: "tool, product, model, library, or company",
  term: "technical term",
  person: "person",
  argument: "opinion",
  tip: "tip",
};

export function entityUserPrompt(opts: {
  kind: EntityKind;
  name: string;
  context: string; // how the video described it
  videoTitle: string | null;
}): string {
  return [
    `Today's date: ${today()}`,
    `Kind: ${KIND_LABEL[opts.kind]}`,
    `Name as the video said it: ${opts.name}`,
    opts.videoTitle ? `Video: ${opts.videoTitle}` : null,
    `How the video described it: ${opts.context}`,
    "",
    "Find the best link.",
  ]
    .filter((l) => l !== null)
    .join("\n");
}
