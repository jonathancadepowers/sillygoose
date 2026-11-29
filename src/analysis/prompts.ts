import type { TranscriptSegment } from "../db/schema.js";

export const EXTRACTION_SYSTEM = `You analyze transcripts of technology and AI videos (talks, interviews, podcasts) for a viewer who wants to know what was mentioned, what the jargon means, and what opinions were argued, without watching.

Rules:
- Work only from the transcript. Do not add facts, products, or opinions that are not in it.
- Summary: write it for a reader from outside the field, who does not know the people, the companies, or the vocabulary. Zoom out before zooming in. Say who is speaking and, in a few words, who they are (as far as the transcript, title, or channel says); say what kind of video it is and what the broad subject is in everyday words; then give the main point and why it matters. Do not use a term from the video unless the same sentence explains it in plain words. Never leave a name, an idea, or a phrase the speaker coined unexplained. Short sentences. If someone finishes the summary and still cannot say what the video is about, it has failed.
- Summary mentions: list every person, company, organization and product named in the summary, each written exactly as the summary writes it.
- Timestamps: every item needs a timestamp for where it is first mentioned or best explained: copy the [h:mm:ss] marker of that transcript line exactly, without the brackets. Do not convert it to seconds, and do not reuse one marker for items that come up at different moments.
- Tools: every piece of technology named that a viewer could use or would want to look up: products, apps, services, platforms, AI models, libraries, developer hardware, benchmarks, and the companies and labs that make them. Include those mentioned only in passing. Some videos show a thing on screen without ever saying its name (\"this person built…\", \"this repo…\"): where the description ties a name or a link to a part of the video (a list of what it covers, a chapter, a line such as \"A MacBook trackpad that talks: github.com/os6/nospeaker\"), that thing is a tool, named as its maker names it (for a code repository, the repository's name, such as \"nospeaker\"), at the moment the video covers it. Never take a tool from the description alone: its links to the maker's own course, newsletter, sponsors or social accounts are not tools unless the video covers them. Leave out everyday things that merely turn up in a story or an example and are not what the video is about: a game someone played, a film, a phone being repaired, a shop, a hospital. Never a tool, however central to the video: a government or any part of one (an agency such as the CIA or the FBI, a ministry, a regulator, a court, a police force, an army), a political party, a school or university, a charity, a newspaper or broadcaster, or a person. A company counts only as a maker of technology.
- Lab: for every tool, say whether it is an AI model made by OpenAI, Anthropic or Google, and if so which. That means the models themselves: their text models (GPT, Claude and Gemini models, by whatever version or name) and their image, video and voice models. Everything else is none: the three companies themselves, the apps and products built around their models (ChatGPT, Codex, Claude Code, the Gemini app, NotebookLM, AI Studio), and models from any other maker. Go by what the thing is, even when the captions misspell its name.
- Terms: the vocabulary a newcomer would need explained to follow the video: concepts and jargon of the field, and the named features of a product the video teaches (\"plan mode\", \"worktree\"). Defined as this video uses it. Product and company names go in tools, never in terms. Leave out ordinary words anyone knows (\"tab\", \"steps\", \"pipeline\"), the labels of buttons and menu commands, and phrases the speaker made up in passing that nobody else uses. Write each term the way a glossary would: singular, as a noun where there is one (\"compositing\", not \"composite\"; \"sub-agent\", not \"sub agents\"), in lower case unless it is a proper name or an abbreviation, and once only.
- Search: for every tool and term, the few words someone would type into a web search to read more about exactly that item. For a tool, its real name and what it is. For a term, the term and the product or field it belongs to, so that a common word finds the right meaning.
- Tips and takes (the "arguments" list): everything the video says that a viewer might act on or argue with. That is claims, opinions and predictions a reasonable person could disagree with, and practical advice: suggestions, tricks, workflows, settings, guidance. Leave out neutral facts and descriptions. Name each in one short sentence: advice as a short imperative ("Use X to do Y"), a claim as the claim itself. One entry per point: when the video makes the same point as an opinion and as advice, or makes it more than once, write it once, in the form most useful to the viewer. Two entries must never say the same thing in different words.
- Role: say of every item how much it matters to this video. Most videos are about a handful of things and name many more in passing: be strict about \"key\". A twenty-minute video has perhaps three to eight key tools, two to five key terms (the ideas it stops to explain, not every piece of jargon it uses), and two to four key points; a news roundup of thirty items may have none that stand above the rest. What the video's sponsor is selling is \"sponsor\", however warmly it is recommended, and so is a tip that amounts to using the sponsor's product.
- Novice is an explanation in plain language for a complete beginner, with a simple comparison where it helps.
- Context says where the item sat in the video, not what it is: what the speaker was talking about at that moment, and why this item came up (as an example, a comparison, a recommendation, a warning, a step in an argument). When there are several speakers, say who brought it up.
- Be precise and neutral. No marketing language. Do not agree or disagree with the speakers.
- Names: the transcript comes from automatic captions, which mishear names all the time, above all the names of new products (\"Soul\" for \"Sol\", \"Curser\" for \"Cursor\", \"Clawed\" for \"Claude\"). Give every tool, product, model, company and person its real name, correctly spelled. The request may carry the video's own description and lists of known names: where a name in the transcript sounds like one written there, the written spelling is the right one. Use a known name only when the video clearly means that thing; never swap in a known name for something that is merely similar. Give the name alone, as its maker writes it: no description added, no brackets, no \"the\" in front.
- Write plain prose. No Markdown, LaTeX, or code formatting inside any field.
- Return only JSON matching the schema.`;

// Added to the request of each of the calls the extraction is split into.
export const ONLY = {
  summary: "For this request return only the summary and its mentions.",
  tools: "For this request return only the tools. Be thorough: every one that is named, including those mentioned in passing.",
  terms: "For this request return only the terms. Product and company names are handled separately: leave them out.",
  claims: "For this request return only the tips and takes (the arguments list).",
} as const;

// The second, slower pass: find what the first pass missed.
export const SWEEP_SYSTEM = `${EXTRACTION_SYSTEM}

This is a second pass. A first pass has already extracted the items listed in the request. Read the transcript again with care and return only items that are in the transcript and missing from those lists. Do not repeat an item already found, under the same name or another wording. Do not pad: when nothing is missing from a list, return an empty array for it.`;

export function sweepUserPrompt(opts: { user: string; found: { section: string; name: string }[] }): string {
  const list = (section: string, label: string) => {
    const names = opts.found.filter((f) => f.section === section).map((f) => `- ${f.name}`);
    return `${label} already found:\n${names.length ? names.join("\n") : "- (none)"}`;
  };
  return `${opts.user}\n\n${list("tool", "Tools")}\n\n${list("term", "Terms")}\n\n${list("argument", "Tips and takes")}\n\nReturn only what is missing.`;
}

// Caption segments are a few seconds each. Merging them into ~25 second
// blocks keeps timestamps usable while cutting token count substantially.
export function formatTranscript(segments: TranscriptSegment[], blockSeconds = 25): string {
  const lines: string[] = [];
  let blockStart = -1;
  let buf: string[] = [];
  for (const seg of segments) {
    if (blockStart < 0) blockStart = seg.start;
    buf.push(seg.text);
    if (seg.start + seg.duration - blockStart >= blockSeconds) {
      lines.push(`[${hms(blockStart)}] ${buf.join(" ")}`);
      blockStart = -1;
      buf = [];
    }
  }
  if (buf.length) lines.push(`[${hms(blockStart)}] ${buf.join(" ")}`);
  return lines.join("\n");
}

// Seconds from a marker as the model copied it: "1:17:36", "[0:07:42]",
// "7:42". Null for anything else, or for a time past the video's end.
export function secondsOfMarker(marker: string, duration: number): number | null {
  const m = /^\[?\s*(?:(\d+):)?(\d{1,2}):(\d{2})\s*\]?$/.exec(marker.trim());
  if (!m) return null;
  const s = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return s <= duration ? s : null;
}

export function hms(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function extractionUserPrompt(opts: { title: string | null; channel: string | null; transcript: string; description?: string | null; modelNames?: string | null; knownNames?: string[] }): string {
  const header = [
    opts.title ? `Title: ${opts.title}` : null,
    opts.channel ? `Channel: ${opts.channel}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  // What the video's maker wrote under it: the one place its names are sure to be spelled right.
  // Whole: YouTube allows 5,000 characters, and a maker's list of what the video covers often
  // comes after a long introduction of themselves. Links are already written as where they lead.
  const description = opts.description?.trim() ? `\n\nThe video's description, written by its maker (it is not part of what was said; use it for the spelling of names, and for the names of things the video shows on screen without saying them):\n${opts.description.trim().slice(0, 8000)}` : "";
  const models = opts.modelNames ? `\n\nCurrent AI models from the big labs, for spelling:\n${opts.modelNames}` : "";
  const known = opts.knownNames?.length ? `\n\nOther names this site already knows, for spelling:\n${opts.knownNames.join(", ")}` : "";
  return `${header}${description}${models}${known}\n\nTranscript (each line starts with its [h:mm:ss] start time):\n\n${opts.transcript}`;
}
