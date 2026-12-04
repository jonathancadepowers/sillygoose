// Writes one new issue of Field Notes for a window of days and saves it as a draft. It is what the
// command (src/worker/edition-write.ts) and the worker's job (started from /admin/drafts) both run,
// so a draft is written the same way whichever started it: the same model, the same checks (job.ts,
// write.ts), the same address rule (editionDrafts.ts). Nothing is saved unless the draft passes.
import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";
import { saveDraft } from "../web/editionDrafts.js";
import { notesOf } from "../web/editionNotes.js";
import { reviewOf } from "../web/editionReview.js";
import { editions } from "../web/editions.js";
import { gatherWindow, type WindowData } from "./gather.js";
import { writeIssue, type Ask, type Outcome } from "./job.js";
import { DEFAULT_MODEL } from "./write.js";

// `why`: the reason as the command says it, after "Nothing was saved:". `reason`: the same in the
// words /admin/drafts shows on the row that did not get written.
export type Failure = { ok: false; why: string; reason: string; problems: string[]; costUsd: number | null };
export type Written = { ok: true; slug: string; data: WindowData; model: { id: string; name: string }; done: Extract<Outcome, { ok: true }> };

export const NO_MODEL = "The model could not be reached.";
export const STOPPED = "It stopped with an error.";

const sentence = (s: string): string => {
  const t = s.trim();
  return `${t[0]!.toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}`;
};
const failure = (why: string, reason: string, extra: Partial<Pick<Failure, "problems" | "costUsd">> = {}): Failure => ({ ok: false, why, reason, problems: extra.problems ?? [], costUsd: extra.costUsd ?? null });

// What a draft that did not pass the checks is put down as, for the row: the checks failing again
// after the draft was sent back once, or the model's own account (it declined, it ran out of room).
export const reasonOf = (o: Extract<Outcome, { ok: false }>): string => (o.problems.length ? "The draft failed its checks twice." : sentence(o.why));

export async function writeEdition(o: { from: string; to: string; model?: string; say?: (line: string) => void }): Promise<Written | Failure> {
  const say = o.say ?? (() => {});
  if (!config.ANTHROPIC_API_KEY) return failure("ANTHROPIC_API_KEY is not set, so no model can be asked to write it.", NO_MODEL);

  // The window first: with nothing in it, no model is asked anything.
  const data = await gatherWindow(o.from, o.to);
  if (!data.videos.length) return failure(`no analysed video from a followed channel was published between ${o.from} and ${o.to}.`, "No analysed videos from those days.");

  const client = new Anthropic({ apiKey: config.ANTHROPIC_API_KEY });
  const modelId = (o.model ?? DEFAULT_MODEL).trim();
  // The model's own name ("Claude Fable 5.2") for the method notes, and how long an answer it may give.
  let model: { id: string; name: string; most: number };
  try {
    const info = await client.models.retrieve(modelId);
    model = { id: info.id, name: info.display_name, most: Math.min(128_000, info.max_tokens ?? 64_000) };
  } catch (err) {
    return failure(err instanceof Anthropic.NotFoundError ? `there is no Claude model called "${modelId}".` : `Anthropic's API could not be reached to look up "${modelId}": ${(err as Error).message}`, err instanceof Anthropic.NotFoundError ? `There is no Claude model called ${modelId}.` : NO_MODEL);
  }

  // What the editor said about the issues already published, and the newest of them as the example.
  const published = (await editions()).filter((e) => e.status === "published");
  const earlier = await Promise.all(published.map(async (e) => ({ edition: { ...e, notes: await notesOf(e) }, review: await reviewOf(e.slug) })));

  const ask: Ask = async ({ system, messages }) => {
    // Streamed: an issue is a long answer, and the model may think for some minutes first.
    const stream = client.messages.stream({ model: model.id, max_tokens: model.most, system, messages, cache_control: { type: "ephemeral" } });
    const done = await stream.finalMessage();
    const text = done.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return { text, usage: done.usage, stop: done.stop_reason };
  };

  say(`Window: ${o.from} to ${o.to}. ${data.videos.length} videos from ${data.channels.filter((c) => c.videos > 0).length} channels.`);
  let outcome: Outcome;
  try {
    outcome = await writeIssue({ data, model, ask, example: earlier[0]?.edition ?? null, earlier: earlier.map((e) => ({ edition: e.edition, review: e.review })), say });
  } catch (err) {
    const api = err instanceof Anthropic.APIError;
    return failure(`the writing failed: ${api ? `Anthropic's API said ${err.status ?? "nothing"}: ${err.message}` : (err as Error).message}`, api ? NO_MODEL : STOPPED);
  }
  if (!outcome.ok) return failure(`the checking failed: ${outcome.why}.`, reasonOf(outcome), { problems: outcome.problems, costUsd: outcome.costUsd });

  const slug = await saveDraft({ window: { from: o.from, to: o.to }, model: model.id, costUsd: outcome.costUsd, content: outcome.edition });
  return { ok: true, slug, data, model, done: outcome };
}
