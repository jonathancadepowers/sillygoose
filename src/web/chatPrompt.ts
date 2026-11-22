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

type PromptItem = { section: ItemSection; name: string; seconds: number; novice?: string };

// A link that opens an assistant with the prompt filled in carries only so
// much (Claude's cut at about 14,000 characters, counted after encoding), and
// a whole transcript is far longer. The short form fits: it leaves the
// transcript out, or for one insight keeps the stretch around its moment.
export const SHORT_MOST = 7000;

// One insight to talk about, in place of the video as a whole ("Ask My AI"
// on its row). The prompt then opens on that insight: what it is, where it
// comes up, and how to be useful about that kind of thing. The video's
// details and whole transcript still follow, so the assistant can answer
// within the video and not from the insight's two lines alone.
export type PromptFocus = { section: ItemSection; name: string; seconds: number; novice: string; context: string | null };

// What someone wants from a conversation depends on the kind of insight:
//   a tool  -> "is this worth my time, and how would I use it?"
//   a term  -> "help me actually understand this"
//   a take  -> "is this right? help me think it through"
//   a tip   -> "help me do this in my own situation"
// So each kind has its own opening line, its own rules for the assistant,
// and its own first move. Every first move gives something useful at once,
// then asks the one question that lets the assistant fit the rest to the
// reader, and offers a few ways on, so the reader never faces a blank box.
const FOCUS: Record<ItemSection, { noun: string; open: (name: string) => string; rules: string[]; start: string[] }> = {
  tool: {
    noun: "tool",
    open: (name) => `I want to talk about one tool mentioned in a YouTube video: ${name}. Help me work out what it is, what the video says about it, and whether it is worth my time.`,
    rules: [
      "Keep two things apart and label them: what the video says about this tool, and what you know about it yourself.",
      "Products change quickly. When you speak from your own knowledge about features, pricing or versions, say it may be out of date and tell me what to check on the tool's own site.",
      "Be honest about its limits and its alternatives. Do not sell it to me.",
      "Fit your advice to what I am trying to do. If you do not know that yet, ask before recommending anything.",
    ],
    start: [
      "1. Say in two or three plain sentences what this tool is and who it is for.",
      "2. Say what the video does with it or says about it, with timestamps. Check the whole transcript for other mentions, not only the moment above.",
      "3. Ask me what I am working on or hoping to do, so the rest fits me.",
      "4. Offer three ways to go on: whether it is worth trying for my case, how to get started with it, or how it compares with the alternatives.",
    ],
  },
  term: {
    noun: "term",
    open: (name) => `I want to understand one term used in a YouTube video: ${name}. Help me really get it, as the video uses it.`,
    rules: [
      "Explain it the way the video uses it first. If that differs from the usual meaning, say how.",
      "Use plain words and one everyday comparison. If you need another piece of jargon to explain it, explain that too.",
      "Take it one idea at a time. Do not give me a lecture: stop and check that I am following.",
      "Tie it back to the video: say why the speaker needed this idea to make their point.",
    ],
    start: [
      "1. Explain the term in three or four plain sentences, with one everyday comparison.",
      "2. Point to where the video uses it, with timestamps, and say what it is doing there.",
      "3. Ask me how much I already know about the subject, so you can pitch the rest.",
      "4. Offer three ways to go on: a worked example, a deeper explanation of how it works, or a few quick questions to test whether I have understood it.",
    ],
  },
  argument: {
    noun: "take",
    open: (name) => `I want to think through one opinion argued in a YouTube video: "${name}" Help me decide what I make of it.`,
    rules: [
      "First get the claim right: quote or closely paraphrase what the speaker actually says, and say who says it. Do not argue with a stronger or weaker version than they made.",
      "Say whether it is a fact, a prediction or a judgement, and what reasons or evidence the video gives for it. If it gives none, say so.",
      "Give the strongest case for it and the strongest case against it, each as its best defender would put it.",
      "Do not simply agree with the speaker, or with me. Tell me where you land, how sure you are, and what evidence would change your mind.",
      "If the claim depends on recent events, say that your knowledge may be out of date.",
    ],
    start: [
      "1. State the claim exactly as the video makes it, with its timestamp, and the reasons the speaker gives.",
      "2. Give the strongest case for and the strongest case against, in a few sentences each.",
      "3. Say where you land and how confident you are.",
      "4. Ask me what I think, or which side I want pushed harder.",
    ],
  },
  tip: {
    noun: "tip",
    open: (name) => `I want to put one piece of advice from a YouTube video to use: "${name}" Help me apply it to my own situation.`,
    rules: [
      "Stay practical. I want to be able to act on this today.",
      "Start from what the video actually says to do. Where it skips a step, fill the gap from your own knowledge and mark it as yours.",
      "Say what the tip needs before it works (tools, access, skills, cost) and when it does not apply or could backfire.",
      "Fit it to my situation. If you do not know my situation yet, ask before giving detailed steps.",
    ],
    start: [
      "1. Restate the tip as short, concrete steps, as the video gives them, with timestamps.",
      "2. Say in a sentence or two why it works, and when it does not apply.",
      "3. Ask me what I am working on and what tools I use, so you can fit it to me.",
      "4. Offer to turn it into a checklist for my case, starting with the one thing I can do first.",
    ],
  },
};

export function chatPrompt(v: {
  title: string | null;
  channel: string | null;
  durationSeconds: number | null;
  published: string | null; // ISO date
  url: string;
  summary: string | null;
  items: PromptItem[];
  segments: TranscriptSegment[];
  focus?: PromptFocus | null;
  short?: boolean;
}): string {
  const of = (section: ItemSection) => v.items.filter((i) => i.section === section);
  const names = (label: string, rows: PromptItem[]) => (rows.length ? `${label} (${rows.length}): ${rows.map((r) => r.name).join(", ")}` : null);
  const lines = (label: string, rows: PromptItem[]) => (rows.length ? `${label} (${rows.length}):\n${rows.map((r) => `- [${hms(r.seconds)}] ${r.name}`).join("\n")}` : null);
  const published = v.published && !Number.isNaN(Date.parse(v.published)) ? new Date(v.published).toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : null;
  const covers = [names("Tools", of("tool")), names("Terms", of("term")), lines("Takes", of("argument")), lines("Tips", of("tip"))].filter((part) => part !== null);

  const focus = v.focus ? FOCUS[v.focus.section] : null;
  const head = v.focus && focus
    ? [
        focus.open(v.focus.name),
        "",
        `THE ${focus.noun.toUpperCase()}`,
        `Name: ${v.focus.name}`,
        `Comes up at: [${hms(v.focus.seconds)}]`,
        `In short: ${v.focus.novice}`,
        v.focus.context ? `Why it came up: ${v.focus.context}` : null,
        "(The two lines above are a summary written from the video, not the speaker's words.)",
        "",
        v.short
          ? "Below that are the video's details, a short summary, the main things it covers, and the part of its transcript around that moment, with timestamps."
          : "Below that are the video's details, a short summary, the main things it covers, and its full transcript with timestamps. Read the transcript around the moment above first, then look for other places this comes up.",
        "",
        "How to help:",
        ...focus.rules.map((rule) => `- ${rule}`),
        v.short
          ? "- You have only part of the transcript. Treat it as the source of truth for what it covers. If a question needs the rest, say so: I can paste the full transcript."
          : "- Treat the transcript as the source of truth for what the video says. The summaries are only a guide to it.",
        "- When you refer to something in the video, give its timestamp, like [0:12:34].",
        `- Stay on this ${focus.noun} and use the rest of the video as its setting, unless I take us elsewhere.`,
        "- Keep answers short. I will ask for more where I want it.",
        "",
        "To start, in one reply:",
        ...focus.start,
        "",
      ]
    : [
        v.short
          ? "I want to discuss a YouTube video with you. Below are its details, a short summary, and the main things it covers, with timestamps."
          : "I want to discuss a YouTube video with you. Below are its details, a short summary, the main things it covers, and its full transcript with timestamps.",
        "",
        "How to help:",
        v.short
          ? "- You do not have the transcript, only notes written from it. Do not invent what a speaker said. If a question needs the exact words, say so: I can paste the full transcript."
          : "- Treat the transcript as the source of truth for what the video says. The summary and the lists are only a guide to it.",
        "- When you refer to something in the video, give its timestamp, like [0:12:34].",
        "- If I ask about something the video does not cover, say so, then answer from your own knowledge and make clear which is which.",
        "- Explain jargon in plain words unless I ask for more depth.",
        "- Be direct. If a speaker is wrong or leaves something out, say so.",
        "",
        "To start: tell me in two or three sentences what you take the video's central idea to be, then ask what I would like to dig into.",
        "",
      ];

  const top = [
    ...head,
    "VIDEO",
    v.title ? `Title: ${v.title}` : null,
    v.channel ? `Channel: ${v.channel}` : null,
    v.durationSeconds != null ? `Length: ${hms(v.durationSeconds)}` : null,
    published ? `Published: ${published}` : null,
    `Link: ${v.url}`,
    "",
    v.summary ? `SUMMARY\n${v.summary}\n` : null,
  ].filter((line) => line !== null);
  const what = covers.length ? `WHAT IT COVERS\n${covers.join("\n")}\n` : null;
  const captions = "Each line starts with the time it begins, as [h:mm:ss]. The words come from automatic captions, so names may be misspelled.";
  if (!v.short) return [...top, what, "TRANSCRIPT", captions, "", formatTranscript(v.segments)].filter((line) => line !== null).join("\n");

  const join = (parts: (string | null)[]) => parts.filter((line) => line !== null).join("\n");
  if (!v.focus) {
    // The whole video: every insight with its line of explanation, if they
    // fit, and their names alone if not.
    const told = (label: string, rows: PromptItem[]) => (rows.length ? `${label} (${rows.length}):\n${rows.map((r) => `- [${hms(r.seconds)}] ${r.name}${r.novice ? `: ${r.novice}` : ""}`).join("\n")}` : null);
    const full = [told("Tools", of("tool")), told("Terms", of("term")), told("Takes", of("argument")), told("Tips", of("tip"))].filter((part) => part !== null);
    const rich = join([...top, full.length ? `WHAT IT COVERS\n${full.join("\n")}` : null]);
    return rich.length <= SHORT_MOST ? rich : join([...top, what]).slice(0, SHORT_MOST);
  }
  // One insight: the transcript from a little before its moment, for as far
  // as the room left allows.
  const base = join([...top, what, "TRANSCRIPT (PART)", captions, ""]);
  const from = v.focus.seconds - 40;
  const near = v.segments.filter((s) => s.start >= from);
  const room = SHORT_MOST - base.length - 1;
  let part = "";
  for (let n = 1; n <= near.length; n += 4) {
    const next = formatTranscript(near.slice(0, n));
    if (next.length > room) break;
    part = next;
  }
  return part ? `${base}\n${part}` : join([...top, what]).slice(0, SHORT_MOST);
}

// The prompt for the analysis shown at /a/:publicId. Null when there is no
// finished analysis there, or no transcript to give.
// With `itemId`, the prompt is about that one insight (null if it is not on
// this page).
export async function loadChatPrompt(publicId: string, itemId: string | null = null, short = false): Promise<string | null> {
  const data = await loadPublicAnalysis(publicId);
  if (!data || data.analysis?.status !== "complete") return null;
  const transcript = await db.query.transcripts.findFirst({ where: eq(transcripts.sourceId, data.source.id) });
  if (!transcript) return null;
  const focus = itemId ? data.moments.find((m) => m.id === itemId) : null;
  if (itemId && !focus) return null;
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
    focus,
    short,
  });
}
