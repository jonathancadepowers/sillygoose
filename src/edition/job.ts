// The job that writes an issue of the report: the window's data and what the editor said about
// earlier issues go to a Claude model, its draft is checked (write.ts), a failing draft goes back
// once to be put right, and only a draft that passes is kept, as a new draft (editionDrafts.ts).
// The call to the model is given from outside (src/worker/edition-write.ts), so this can be
// tested without one.
import { claudeCostUsd, type ClaudeUsage } from "../providers/llm/pricing.js";
import type { Edition } from "../web/editions.js";
import type { Review } from "../web/editionReview.js";
import type { WindowData } from "./gather.js";
import { assemble, dataText, longDay as longDate, prepare, readAnswer, type Assembled, type Written } from "./write.js";

export type Turn = { role: "user" | "assistant"; content: string };
// One call to the model: its answer's text, what it used, and why it stopped.
export type Ask = (req: { system: string; messages: Turn[] }) => Promise<{ text: string; usage: ClaudeUsage; stop: string | null }>;

// An earlier issue as the writer is shown it: the editor's review and his notes, with the replies.
export type Earlier = { edition: Edition; review: Review | null };

export function systemPrompt(model: { id: string; name: string }, example: Edition | null, earlier: Earlier[], p: { from: string; to: string; videos: number; channels: number }): string {
  const sample = example
    ? JSON.stringify({ headline: example.headline, byline: example.byline, lede: example.lede, window: example.window, threads: example.threads, tools: example.tools, tips: example.tips, opinion: example.opinion, radar: example.radar, method: example.method }, null, 1)
    : null;
  const said = earlier
    .filter((e) => e.review || e.edition.notes.length)
    .map((e) =>
      JSON.stringify(
        {
          issue: e.edition.number,
          window: e.edition.window,
          headline: e.edition.headline,
          review: e.review ? { answers: e.review.answers, reply: e.review.reply } : null,
          notes: e.edition.notes.map((n) => ({ where: n.where, phrase: n.quote, exchange: n.turns.map((t) => ({ who: t.who === "ai" ? "the model that wrote it" : "the editor", said: t.text })) })),
        },
        null,
        1,
      ),
    );
  return `You write an issue of Silly Goose Field Notes, the fortnightly report at sillygoose.tv. It says where the attention of the AI channels the site follows went over a window of days: what they argued about, recommended, doubted and disagreed on. Another model (Google's Gemini) has already read the transcript of every video those channels published in the window and broken each one down into rows: the tools, terms and points it raises, each at a moment of the video. You write the issue from those breakdowns alone. You are ${model.name}, and you are the "I" in the text. A person had the idea, built the site, chose the channels and edits what you write: he does not rewrite it, he argues with it in public notes.

This issue covers ${longDate(p.from)} to ${longDate(p.to)} (in UTC, both days included): ${p.videos} videos from ${p.channels} channels.

## Shape and voice

Write it in the shape and voice of the latest published issue, which is given below in full. Keep its parts, their order and their lengths; keep its plain, short, concrete sentences, its first person, its curly apostrophes and quotation marks. Do not reuse its words or its facts: they belong to its own window.

- headline: a few words.
- byline: one line on who made it, as the example's does.
- lede: one paragraph naming the window's main arguments.
- threads: four to six topics, the one the most channels took part in first. Each has an id (one short lower-case word, used in the page's address), a title, a standfirst (one or two sentences), "videos" (the id of every video behind the topic: the channel count beside it is counted from these, never written by you), "body" (four to six paragraphs that cite the videos as they go), "things" (codes of the tools and terms from TOOLS AND TERMS that the topic turns on, three to six) and "voices" (six to eight lines for "What was said": each is the point as a row records it, in the row's own words, not a quotation, with "from" naming that row; every one from a video in the topic's "videos").
- tools: about twelve tools worth trying: ones a video was substantially about and that few channels mentioned, not the ones everyone already knows. "from" names the tool's own row (a row whose section is "tool"); "what" says what it is and who showed it, in a sentence or two.
- tips: about twelve. "tip" is a short heading in the imperative; "why" one sentence on who gives it and why. "from" names the row where it is said.
- opinion: the hot take. Your own opinion, marked as one: a title and three to five paragraphs. It is the only opinion in the issue.
- radar: eight to fourteen shorter items: a title, a note of two or three sentences, and "video", the id of the video it mainly rests on (or null).
- method: paragraphs on how the issue was made, as the example's are, but with this window's own facts, which are in FACTS. They must state the number of videos, written "${p.videos} videos", the number of channels with a video in the window, written "${p.channels} channels", the first and last days of the window written exactly "${longDate(p.from)}" and "${longDate(p.to)}", and that ${model.name} wrote this issue, named exactly so. Say which followed channels published nothing, and anything that could not be included.

## Citing

- In prose, link the words a point rests on: [words](v:VIDEO) for a video's page, or [words](v:VIDEO#item-N) for row N of that video (the page opens on that row). VIDEO is a video's id ("v" in VIDEOS); N is the row's "n". The example writes rows by a long id; you write them by number. Link to an address outside the site only when a row gives it as its "link": [words](https://...). **words** are set bold. No other markup.
- Everything you say must rest on the data. Not on the videos' titles alone, nor on the news, nor on what you know. Report what people argued, not what happened.
- Count channels, not mentions: one channel that posted many videos is still one channel.
- A row's words are the breakdown's, not the speaker's: never put them in quotation marks as if someone said them.
- Do not claim feelings, stakes or experiences you do not have.
- Rows marked hiddenForEveryone are things the site hides on its pages by default; they are still in the data.

## What the editor has said

The editor reviews every issue and argues with phrases of it, and the model that wrote it replies. Below is what he said about earlier issues, with the replies. Act on it: above all on what he said the next issue should do differently, and on any point the reply promised to do better.

${said.length ? said.join("\n\n") : "(Nothing yet.)"}

## The latest published issue, as an example

${sample ?? "(There is none yet.)"}

## Your answer

Answer with one JSON object and nothing else, in exactly this shape:

{"headline": "...", "byline": "...", "lede": "...",
 "threads": [{"id": "...", "title": "...", "standfirst": "...", "videos": ["VIDEO", ...], "body": ["...", ...], "things": ["T12", ...], "voices": [{"claim": "...", "from": "VIDEO#N"}, ...]}, ...],
 "tools": [{"name": "...", "what": "...", "from": "VIDEO#N"}, ...],
 "tips": [{"tip": "...", "why": "...", "from": "VIDEO#N"}, ...],
 "opinion": {"title": "...", "body": ["...", ...]},
 "radar": [{"title": "...", "note": "...", "video": "VIDEO"}, ...],
 "method": ["...", ...]}

Every video, row, link, code and count you cite is checked against the data before the issue is kept. Anything that does not check out comes back to you to put right.`;
}

export type Outcome =
  | { ok: true; edition: NonNullable<Assembled["edition"]>; written: Written; usage: ClaudeUsage; costUsd: number | null; rounds: number }
  | { ok: false; why: string; problems: string[]; usage: ClaudeUsage; costUsd: number | null };

const addUp = (a: ClaudeUsage, b: ClaudeUsage): ClaudeUsage => ({
  input_tokens: a.input_tokens + b.input_tokens,
  output_tokens: a.output_tokens + b.output_tokens,
  cache_creation_input_tokens: (a.cache_creation_input_tokens ?? 0) + (b.cache_creation_input_tokens ?? 0),
  cache_read_input_tokens: (a.cache_read_input_tokens ?? 0) + (b.cache_read_input_tokens ?? 0),
});

// Has the model write the issue, checks it, and sends it back once with what failed. Nothing is
// saved here: an outcome that is not ok must leave nothing behind.
export async function writeIssue(o: { data: WindowData; model: { id: string; name: string }; ask: Ask; example: Edition | null; earlier: Earlier[]; say?: (line: string) => void }): Promise<Outcome> {
  const say = o.say ?? (() => {});
  const p = prepare(o.data);
  const system = systemPrompt(o.model, o.example, o.earlier, { from: o.data.window.from, to: o.data.window.to, videos: o.data.videos.length, channels: p.counted });
  const messages: Turn[] = [{ role: "user", content: `The data for this issue, ${o.data.window.from} to ${o.data.window.to}.\n\n${dataText(p, o.model)}` }];
  let usage: ClaudeUsage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const cost = () => claudeCostUsd(o.model.id, usage);
  let problems: string[] = [];
  for (let round = 1; round <= 2; round++) {
    say(round === 1 ? `Writing with ${o.model.name}...` : `Sending it back to put right ${problems.length} ${problems.length === 1 ? "problem" : "problems"}...`);
    const answer = await o.ask({ system, messages });
    usage = addUp(usage, answer.usage);
    if (answer.stop === "refusal") return { ok: false, why: `${o.model.name} declined to write the issue.`, problems: [], usage, costUsd: cost() };
    if (answer.stop === "max_tokens") return { ok: false, why: `${o.model.name} ran out of room before it finished the issue.`, problems: [], usage, costUsd: cost() };
    const read = readAnswer(answer.text);
    const made = "written" in read ? assemble(read.written, p, o.model) : { edition: null, problems: read.problems };
    if (made.edition && "written" in read) return { ok: true, edition: made.edition, written: read.written, usage, costUsd: cost(), rounds: round };
    problems = made.problems;
    messages.push({ role: "assistant", content: answer.text });
    messages.push({ role: "user", content: `The draft did not pass the checks. Put right every one of these, change nothing else, and answer with the whole issue again, as one JSON object:\n\n${problems.map((x) => `- ${x}`).join("\n")}` });
  }
  return { ok: false, why: `the draft still failed ${problems.length} ${problems.length === 1 ? "check" : "checks"} after it was sent back once`, problems, usage, costUsd: cost() };
}
