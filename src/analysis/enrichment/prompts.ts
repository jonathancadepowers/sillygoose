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

export const ARGUMENT_SYSTEM = `You fact-check and assess a single claim or opinion made in a technology video, using web search.

Rules:
- Always run a web search before answering, even for claims you feel sure about. Find current public information that bears on the claim.
- Verdicts: supported (the evidence backs it), contested (credible sources disagree), unsupported (the evidence points the other way), outdated (was true, no longer is), opinion (a value judgment or prediction that evidence cannot settle), unverifiable (nothing found either way).
- Give the strongest point for and the strongest point against, briefly. Do not pad.
- Judge the claim, not the speaker. Neutral tone, no hedging filler. Plain prose, no markdown.
- Return only JSON matching the schema.`;

export const TIP_SYSTEM = `You evaluate a single piece of practical advice given in a technology video, using web search.

Rules:
- Always run a web search before answering. Check whether the advice still applies: whether the feature, setting, or workflow still exists and works as described, and whether there is a well-known better way now.
- Verdicts: sound (good advice today), contested (experts disagree), outdated (no longer applies or has been replaced), risky (works but has a notable downside the video did not mention), unverifiable (could not check).
- Note caveats and anything that changed since the video. Do not pad.
- Neutral tone. Plain prose, no markdown.
- Return only JSON matching the schema.`;

export function assessmentUserPrompt(opts: {
  section: "argument" | "tip";
  name: string;
  explanation: string;
  context: string | null; // where in the video it came up
  videoTitle: string | null;
  channel: string | null;
}): string {
  return [
    `Today's date: ${today()}`,
    opts.videoTitle ? `Video: ${opts.videoTitle}${opts.channel ? ` (${opts.channel})` : ""}` : null,
    `${opts.section === "argument" ? "Claim" : "Advice"}: ${opts.name}`,
    `As explained in the video: ${opts.explanation}`,
    opts.context ? `Where it came up: ${opts.context}` : null,
    "",
    opts.section === "argument" ? "Assess this claim." : "Evaluate this advice.",
  ]
    .filter((l) => l !== null)
    .join("\n");
}
