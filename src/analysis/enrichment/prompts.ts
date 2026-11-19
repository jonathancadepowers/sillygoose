import type { EntityKind } from "../../db/schema.js";

const today = () => new Date().toISOString().slice(0, 10);

export const ENTITY_SYSTEM = `You research a single tool, product, model, company, or technical term that was mentioned in a technology video, using web search, and report where it stands today.

Rules:
- Always run a web search before answering, even for things you know well; the point is to report today's state, not your training data. Base everything on what you find; say "unknown" when the search does not settle it.
- The link must be a URL that appeared in your search results: the official site, or official documentation, or a canonical reference page. Never construct or guess a URL. If you did not see a suitable one, return null.
- Prefer the official site over docs, and docs over a reference page. For a general technical term with no owner, a Wikipedia or standards page is the reference.
- Standing is about the thing itself today: is it still offered and maintained, has it been renamed, replaced, discontinued, or acquired. Name the successor or new owner when there is one.
- Be concise and neutral. No marketing language. Plain prose, no markdown.
- Return only JSON matching the schema.`;

export function entityUserPrompt(opts: {
  kind: EntityKind;
  name: string;
  context: string; // how the video described it
  videoTitle: string | null;
}): string {
  return [
    `Today's date: ${today()}`,
    `Kind: ${opts.kind === "tool" ? "tool, product, model, library, or company" : "technical term"}`,
    `Name as the video said it: ${opts.name}`,
    opts.videoTitle ? `Video: ${opts.videoTitle}` : null,
    `How the video described it: ${opts.context}`,
    "",
    "Find the official link and current standing.",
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
  intermediate: string;
  example: string | null;
  speaker: string | null;
  videoTitle: string | null;
  channel: string | null;
}): string {
  return [
    `Today's date: ${today()}`,
    opts.videoTitle ? `Video: ${opts.videoTitle}${opts.channel ? ` (${opts.channel})` : ""}` : null,
    opts.speaker ? `Speaker: ${opts.speaker}` : null,
    `${opts.section === "argument" ? "Claim" : "Advice"}: ${opts.name}`,
    `As explained in the video: ${opts.intermediate}`,
    opts.example ? `Example given: ${opts.example}` : null,
    "",
    opts.section === "argument" ? "Assess this claim." : "Evaluate this advice.",
  ]
    .filter((l) => l !== null)
    .join("\n");
}
