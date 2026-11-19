import type { TranscriptSegment } from "../db/schema.js";

export const EXTRACTION_SYSTEM = `You analyze transcripts of technology and AI videos (talks, interviews, podcasts) for a viewer who wants to know what was mentioned, what the jargon means, and what opinions were argued, without watching.

Rules:
- Work only from the transcript. Do not add facts, products, or opinions that are not in it. The one exception: when the video gives no practical example for an item, you may supply one, and you must set example_from_video to false.
- Timestamps: every item needs timestamp_seconds, taken from the [h:mm:ss] markers, for where the item is first mentioned or best explained.
- Tools: every product, tool, platform, model, library, or company named. Include things mentioned only in passing.
- Terms: jargon a complete newcomer would not know, defined as this video uses it. Product and company names go in tools, never in terms.
- Arguments: claims, opinions, and predictions a reasonable person could disagree with. Leave out neutral facts and descriptions. When there are several speakers, name who says it in the speaker field.
- Tips: practical suggestions, tips, tricks, workflows, settings, and guidance the video gives, things a viewer could act on. Phrase the name as a short imperative ("Use X to do Y"). Advice is a tip; a debatable claim is an argument; when something is both, put it where it fits best and do not duplicate it.
- Intermediate and novice are two different explanations of the same point. Novice is a re-explanation in plain language with a simple comparison where it helps, not a shorter copy.
- Be precise and neutral. No marketing language. Do not agree or disagree with the speakers.
- Transcripts come from automatic captions and may misspell names. Correct obvious misspellings of well-known products and people; otherwise keep the transcript's wording.
- Write plain prose. No Markdown, LaTeX, or code formatting inside any field.
- Return only JSON matching the schema.`;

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

export function hms(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function extractionUserPrompt(opts: { title: string | null; channel: string | null; transcript: string }): string {
  const header = [
    opts.title ? `Title: ${opts.title}` : null,
    opts.channel ? `Channel: ${opts.channel}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  return `${header}\n\nTranscript (each line starts with its [h:mm:ss] start time):\n\n${opts.transcript}`;
}
