import type { analyses, ItemSection } from "../db/schema.js";

// Where an analysis stands, in the terms the page shows: which pieces exist,
// what the progress pill says, and whether more is still coming.

type Analysis = Pick<typeof analyses.$inferSelect, "status" | "error" | "parts" | "enrichmentStatus" | "checkDone" | "checkTotal" | "createdAt">;

export type PieceState = "wait" | "working" | "done" | "failed";
export type StepState = "done" | "now" | "wait" | "failed";
export type Progress = {
  // More is still coming: the page keeps asking for updates.
  live: boolean;
  // The web check (links for tools, terms and names) is still running: rows without a result show a placeholder.
  checking: boolean;
  // Why the analysis failed, when it did.
  failed: string | null;
  // Everything is finished.
  done: boolean;
  // The pill's one line.
  text: string;
  steps: { label: string; state: StepState; note?: string }[];
  // Seconds since the analysis was asked for.
  elapsed: number;
  // About how many seconds are left before everything is finished; null when
  // nothing is running.
  remaining: number | null;
  pieces: Record<ItemSection | "summary", PieceState>;
};

// After this long an unfinished analysis is taken to be stuck, not running:
// the page stops waiting for it.
const STALE_MS = 30 * 60 * 1000;
// A failed run may be retried by the queue within a few minutes; keep watching that long.
const RETRY_WATCH_MS = 5 * 60 * 1000;

// How long is left, in seconds. It is a guess, and a better one the further
// the run has got. Two things are still to come, side by side: the rest of
// the insights (all in, second look included, within about FINDING_S of the
// request) and the web check, which has one lookup to do for each tool, term
// and name it has not met before.
// For the web check the guess starts from what a lookup usually costs and
// moves over to the pace actually seen as lookups finish.
const FINDING_S = 45;
const CHECK_STARTS_S = 5; // the web check starts about this long after the request
const USUAL_PER_LOOKUP_S = 2.5; // several lookups run at once; this is the usual time between two finishing
const USUAL_LOOKUPS = 15; // while insights are still being found, expect at least this many

export function secondsLeft(at: { elapsed: number; finding: boolean; checking: boolean; checkDone: number; checkTotal: number }): number {
  const findingLeft = at.finding ? Math.max(5, FINDING_S - at.elapsed) : 0;
  let checkLeft = 0;
  if (at.checking) {
    const total = at.finding ? Math.max(at.checkTotal, USUAL_LOOKUPS) : at.checkTotal;
    const left = Math.max(0, total - at.checkDone);
    const usual = left * USUAL_PER_LOOKUP_S;
    const since = at.elapsed - CHECK_STARTS_S;
    const seen = at.checkDone > 0 && since > 0 ? (left * since) / at.checkDone : usual;
    const trust = Math.min(1, at.checkDone / 10);
    checkLeft = usual * (1 - trust) + seen * trust;
  }
  return Math.max(3, Math.round(Math.max(findingLeft, checkLeft)));
}

const SECTION_LABEL: Record<ItemSection, string> = { tool: "Tools", term: "Terms", argument: "Tips & Takes" };
const SECTIONS: ItemSection[] = ["tool", "term", "argument"];
const stepOf = (piece: PieceState): StepState => (piece === "working" ? "now" : piece);

export function progressOf(analysis: Analysis | null, counts: Record<ItemSection, number>, hasTitle: boolean, now = Date.now(), links?: { done: number; total: number }): Progress {
  const none: Progress["pieces"] = { summary: "done", tool: "done", term: "done", argument: "done" };
  if (!analysis) return { live: false, checking: false, failed: null, done: true, text: "", steps: [], elapsed: 0, remaining: null, pieces: none };

  const age = now - analysis.createdAt.getTime();
  const recent = age < STALE_MS;
  const parts = analysis.parts ?? {};
  const before = analysis.status === "queued" || analysis.status === "fetching_transcript";
  const failed = analysis.status === "failed";
  // A piece with nothing recorded has not started, or (in an analysis made
  // before pieces were recorded, or once it is complete) is simply there.
  const piece = (name: ItemSection | "summary"): PieceState => {
    if (failed) return parts[name] === "done" ? "done" : "failed";
    if (before) return "wait";
    return parts[name] ?? (analysis.status === "complete" ? "done" : "working");
  };
  const pieces: Progress["pieces"] = { summary: piece("summary"), tool: piece("tool"), term: piece("term"), argument: piece("argument") };

  const complete = analysis.status === "complete";
  const sweeping = complete && parts.sweep === "working" && recent;
  const checkOver = analysis.enrichmentStatus === "complete" || analysis.enrichmentStatus === "failed";
  const checking = !failed && !checkOver && recent;
  const done = complete && !sweeping && !checking;
  const live = failed ? age < RETRY_WATCH_MS : !done && recent;
  const found = SECTIONS.reduce((n, s) => n + counts[s], 0);

  // "12 of 18": the tools on the page, and how many have their link settled. (Counting the
  // lookups run instead said "1 of 1" for a video whose other seventeen tools were known already.)
  const tally = links ?? { done: analysis.checkDone, total: analysis.checkTotal };
  const linkNote = tally.total ? `${Math.min(tally.done, tally.total)} of ${tally.total}` : undefined;
  let text: string;
  if (failed) text = "Could not finish";
  else if (before) text = hasTitle ? "Reading the transcript" : "Finding the video";
  else if (!complete) text = found ? `Finding insights · ${found}` : "Finding insights";
  else if (checking) text = linkNote ? `Finding links · ${linkNote}` : "Finding links";
  else if (sweeping) text = "Taking a second look";
  else text = "Done";

  const sweep: StepState = !complete ? (failed ? "failed" : "wait") : parts.sweep === "working" ? (recent ? "now" : "done") : parts.sweep === "failed" ? "failed" : "done";
  const steps: Progress["steps"] = [
    { label: "Find the video", state: hasTitle ? "done" : failed ? "failed" : "now" },
    { label: "Read the transcript", state: !before && !(failed && found === 0 && !parts.summary) ? "done" : failed ? "failed" : hasTitle ? "now" : "wait" },
    { label: "Summary", state: stepOf(pieces.summary) },
    ...SECTIONS.map((s) => ({ label: SECTION_LABEL[s], state: stepOf(pieces[s]), note: counts[s] ? String(counts[s]) : undefined })),
    { label: "Second look for anything missed", state: sweep },
    {
      label: "Links",
      state: failed ? ("failed" as const) : checkOver ? ("done" as const) : analysis.enrichmentStatus === "running" ? ("now" as const) : ("wait" as const),
      note: linkNote,
    },
  ];

  const elapsed = Math.max(0, Math.floor(age / 1000));
  const remaining = live && !failed ? secondsLeft({ elapsed, finding: !complete || sweeping, checking, checkDone: analysis.checkDone, checkTotal: analysis.checkTotal }) : null;
  return { live, checking, failed: failed ? (analysis.error ?? "The analysis could not be finished.") : null, done, text, steps, elapsed, remaining, pieces };
}
