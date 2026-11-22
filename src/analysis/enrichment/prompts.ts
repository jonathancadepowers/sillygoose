import type { EntityKind } from "../../db/schema.js";

const today = () => new Date().toISOString().slice(0, 10);

export const ENTITY_SYSTEM = `You identify a single tool, product, model, company, person, or technical term that was mentioned in a technology video, and find the best web page for it, using web search.

The name you are given comes from the video's automatic captions, which often mishear names: "Soul" for "Sol", "Curser" for "Cursor", two words run together, a new product spelled like a common word. Use the description and the video's title to work out what was meant.

Rules:
- Always run a web search before answering, even for things you know well. New products appear every week: search for the name together with what it does.
- Name: give what the thing is properly called, as its maker spells it. If the given name is already right, return it unchanged. If you cannot tell what the thing is, return the given name unchanged and a null link. Never swap in a different, better-known product because its name is similar.
- Link, for tools, products, models, companies: the thing's own official site first (its home page, or its page on its maker's site), then its official documentation or source repository, then a canonical reference page such as Wikipedia. For anything well known, give its official address even if the search results were mostly articles about it: github.com for GitHub, figma.com for Figma.
- Link, for a general technical term with no owner: a Wikipedia article or standards page, or else the clearest explanation from an authoritative source.
- Link, for people: their own site first, then their page at the organization they work for, then Wikipedia, then their main public profile. Be sure it is the person the video means, not someone who shares the name; if you cannot tell, return null.
- Never give a video, a forum thread, a social media post or a news article as the link. Never make up an address: every link is checked, and a page that does not exist or is about something else is thrown away.
- Return only JSON matching the schema.`;

// The first try, with no web search: most of what a video names is well
// known (GitHub, Figma, "gradient descent"), and a web search costs more
// than everything else in a lookup put together.
export const KNOWN_SYSTEM = `You are shown a single tool, product, model, company, person, or technical term that was mentioned in a technology video. Say whether you already know, for certain, what it is, and if so give its proper name and official web address. You have no web search here.

The name comes from the video's automatic captions, which often mishear names. Use the description and the video's title to work out what was meant.

Rules:
- known is true only when you are certain what this is, it is well established, and you are certain of its address. Examples: GitHub, Figma, Blender, NVIDIA, a long-standing technical term.
- known is false for anything you do not recognise for certain, anything that may have appeared recently (a new model, a new product, a new version, a research project), and any name that could be several things. It will then be looked up with a web search, which is the right outcome: a wrong address is far worse than a search.
- Link, when known: for a tool, product or company, its official site (its home page, or its page on its maker's site). For a general technical term, its English Wikipedia article. For a person, their own site or Wikipedia article.
- Never make up or guess an address. If you are not certain of it, known is false and link is null.
- Return only JSON matching the schema.`;

const KIND_LABEL: Record<EntityKind, string> = {
  tool: "tool, product, model, library, or company",
  term: "technical term",
  person: "person",
  argument: "opinion",
};

export function entityUserPrompt(opts: {
  kind: EntityKind;
  name: string;
  context: string; // how the video described it
  videoTitle: string | null;
  description?: string | null; // what the video's maker wrote under it
}): string {
  return [
    `Today's date: ${today()}`,
    `Kind: ${KIND_LABEL[opts.kind]}`,
    `Name as the video said it: ${opts.name}`,
    opts.videoTitle ? `Video: ${opts.videoTitle}` : null,
    `How the video described it: ${opts.context}`,
    opts.description?.trim() ? `\nThe video's own description, which may name it and link to it:\n${opts.description.trim().slice(0, 2500)}` : null,
    "",
    "Find the best link.",
  ]
    .filter((l) => l !== null)
    .join("\n");
}

// The first try for a video's whole list in one call.
export const KNOWN_MANY_SYSTEM = `You are shown a numbered list of tools, products, companies, people and technical terms that were mentioned in one technology video. For each, say whether you already know, for certain, what it is, and if so give its proper name and official web address. You have no web search here.

The names come from the video's automatic captions, which often mishear names. Use each description, and the video's title and description, to work out what was meant.

Rules:
- Answer for every number in the list, once.
- known is true only when you are certain what this is, it is well established, and you are certain of its address. Examples: GitHub, Figma, Blender, NVIDIA, a long-standing technical term.
- known is false for anything you do not recognise for certain, anything that may have appeared recently (a new model, a new product, a new version, a research project), and any name that could be several things. A wrong address is far worse than none.
- Link, when known: for a tool, product or company, its official site (its home page, or its page on its maker's site). For a general technical term, its English Wikipedia article. For a person, their own site or Wikipedia article.
- Never make up or guess an address. If you are not certain of it, known is false and link is null.
- The address must be the maker's own. Never a look-alike domain built from the product's name plus a number or a word.
- Name: the given name is what the captions heard, and they mishear constantly. When you know the thing, give the name its maker uses: \"Wispr Flow\" for \"WhisperFlow\", \"Claude Cowork\" for \"Claude co-work\". Write it as people do in ordinary prose (\"DeepSeek V4 Pro\"), not as a repository or file is named (\"DeepSeek-V4-Pro\").
- Return only JSON matching the schema.`;

export function knownManyUserPrompt(opts: { items: { kind: EntityKind; name: string; context: string }[]; videoTitle: string | null; description?: string | null }): string {
  return [
    `Today's date: ${today()}`,
    opts.videoTitle ? `Video: ${opts.videoTitle}` : null,
    opts.description?.trim() ? `\nThe video's own description, which may name some of these and link to them:\n${opts.description.trim().slice(0, 2500)}` : null,
    "",
    "The list:",
    ...opts.items.map((it, i) => `${i + 1}. [${KIND_LABEL[it.kind]}] ${it.name}: ${it.context.replace(/\s+/g, " ").slice(0, 300)}`),
  ]
    .filter((l) => l !== null)
    .join("\n");
}

// After a plain web search: which of its results is the thing's own page.
export const PICK_SYSTEM = `A tool, product, company or technical term was mentioned in a technology video. You are shown how the video described it and the numbered results of a web search for it. Say what the thing is properly called and which result is the best page for it.

The name comes from the video's automatic captions, which often mishear names ("Curser" for "Cursor"). Use the description and the results to work out what was meant.

Rules:
- For a tool, product or company: pick its own official site first (its home page, or its page on its maker's site), then its official documentation or source repository, then its Wikipedia article.
- For a technical term: pick its Wikipedia article first, then a standards page or the clearest explanation from an authoritative source (a university, a major lab's documentation, a well-known reference). The page must be about this term itself, not a wider subject that only mentions it. Good sources: a paper on arXiv, the documentation or explainer pages of an established company or lab (IBM, NVIDIA, Google, Microsoft, Hugging Face, Anthropic, OpenAI), a university, a well-known researcher's own site. Not good enough: a glossary or "AI wiki" site you do not recognise, a marketing blog, a wiki farm. With only those to choose from, pick null.
- Never pick a video, a forum thread, a social media post, a news article, a review or a list of tools.
- A site that resells, wraps or reviews a well-known model or product is not its own page (\"klingmotion.com\" for Kling, whose maker is Kuaishou). If the maker's own site is not among the results, pick null.
- Beware look-alike sites: a domain made of a well-known product's name plus a number or a word (\"kling3.io\", \"sora-ai.app\") that is not its maker's own is someone else's site built to catch searches. Pick the maker's own domain, or null.
- Be sure the result is about the thing the video means, not something with a similar name. If none of the results fits, pick null.
- Something the video's maker built for themselves in the video (\"the custom agent created in this project\") has no page unless a result is plainly theirs: pick null rather than a stranger's project of the same name.
- Name: read it off the result you pick. The given name is what the captions heard, and they mishear constantly: \"Grokpot\" for a page titled \"Grok Bot\", \"WhisperFlow\" for \"Wispr Flow\", \"Claude co-work\" for \"Claude Cowork\". When the page's own title spells the thing differently from the given name, the title is right. Write it as people do in ordinary prose (\"DeepSeek V4 Pro\"), not as a repository or file is named (\"DeepSeek-V4-Pro\"). For a term, return the given name unchanged unless it was plainly misheard. If you pick null, return the given name unchanged. Never swap in a different, better-known thing because its name is similar.
- Return only JSON matching the schema.`;

export function pickUserPrompt(opts: { kind: EntityKind; name: string; context: string; videoTitle: string | null; results: { url: string; title: string; description: string }[] }): string {
  return [
    `Kind: ${KIND_LABEL[opts.kind]}`,
    `Name as the video said it: ${opts.name}`,
    opts.videoTitle ? `Video: ${opts.videoTitle}` : null,
    `How the video described it: ${opts.context}`,
    "",
    "Search results:",
    ...opts.results.map((r, i) => `${i + 1}. ${r.url}\n   ${r.title}${r.description ? `\n   ${r.description}` : ""}`),
  ]
    .filter((l) => l !== null)
    .join("\n");
}
