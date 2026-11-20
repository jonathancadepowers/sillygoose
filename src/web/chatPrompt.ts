import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { transcripts, type ItemSection, type TranscriptSegment } from "../db/schema.js";
import { formatTranscript, hms } from "../analysis/prompts.js";
import { loadPublicAnalysis } from "./routes/analyses.js";

// A prompt a reader can paste into the AI assistant of their choice to talk
// about a video: what we know about it, what the analysis found, and the
// whole transcript. The instructions come first so that they are what the
// reader sees, and can edit, when the prompt opens on the page; the
// transcript, by far the longest part, comes last.

type PromptItem = { section: ItemSection; name: string; seconds: number };

export function chatPrompt(v: {
  title: string | null;
  channel: string | null;
  durationSeconds: number | null;
  published: string | null; // ISO date
  url: string;
  summary: string | null;
  items: PromptItem[];
  segments: TranscriptSegment[];
}): string {
  const of = (section: ItemSection) => v.items.filter((i) => i.section === section);
  const names = (label: string, rows: PromptItem[]) => (rows.length ? `${label} (${rows.length}): ${rows.map((r) => r.name).join(", ")}` : null);
  const lines = (label: string, rows: PromptItem[]) => (rows.length ? `${label} (${rows.length}):\n${rows.map((r) => `- [${hms(r.seconds)}] ${r.name}`).join("\n")}` : null);
  const published = v.published && !Number.isNaN(Date.parse(v.published)) ? new Date(v.published).toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : null;
  const covers = [names("Tools", of("tool")), names("Terms", of("term")), lines("Takes", of("argument")), lines("Tips", of("tip"))].filter((part) => part !== null);

  return [
    "I want to discuss a YouTube video with you. Below are its details, a short summary, the main things it covers, and its full transcript with timestamps.",
    "",
    "How to help:",
    "- Treat the transcript as the source of truth for what the video says. The summary and the lists are only a guide to it.",
    "- When you refer to something in the video, give its timestamp, like [0:12:34].",
    "- If I ask about something the video does not cover, say so, then answer from your own knowledge and make clear which is which.",
    "- Explain jargon in plain words unless I ask for more depth.",
    "- Be direct. If a speaker is wrong or leaves something out, say so.",
    "",
    "To start: tell me in two or three sentences what you take the video's central idea to be, then ask what I would like to dig into.",
    "",
    "VIDEO",
    v.title ? `Title: ${v.title}` : null,
    v.channel ? `Channel: ${v.channel}` : null,
    v.durationSeconds != null ? `Length: ${hms(v.durationSeconds)}` : null,
    published ? `Published: ${published}` : null,
    `Link: ${v.url}`,
    "",
    v.summary ? `SUMMARY\n${v.summary}\n` : null,
    covers.length ? `WHAT IT COVERS\n${covers.join("\n")}\n` : null,
    "TRANSCRIPT",
    "Each line starts with the time it begins, as [h:mm:ss]. The words come from automatic captions, so names may be misspelled.",
    "",
    formatTranscript(v.segments),
  ]
    .filter((line) => line !== null)
    .join("\n");
}

// The prompt for the analysis shown at /a/:publicId. Null when there is no
// finished analysis there, or no transcript to give.
export async function loadChatPrompt(publicId: string): Promise<string | null> {
  const data = await loadPublicAnalysis(publicId);
  if (!data || data.analysis?.status !== "complete") return null;
  const transcript = await db.query.transcripts.findFirst({ where: eq(transcripts.sourceId, data.source.id) });
  if (!transcript) return null;
  const uploaded = data.source.metadata?.uploadDate;
  return chatPrompt({
    title: data.source.title,
    channel: data.source.channelName,
    durationSeconds: data.source.durationSeconds,
    published: typeof uploaded === "string" ? uploaded : null,
    url: data.source.url,
    summary: data.analysis.summary,
    items: data.moments,
    segments: transcript.segments,
  });
}
