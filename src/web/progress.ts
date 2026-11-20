import type { analyses, ItemSection } from "../db/schema.js";

// Where an analysis stands, in the terms the page shows: which pieces exist,
// what the progress pill says, and whether more is still coming.

type Analysis = Pick<typeof analyses.$inferSelect, "status" | "error" | "parts" | "enrichmentStatus" | "checkDone" | "checkTotal" | "createdAt">;

export type PieceState = "wait" | "working" | "done" | "failed";
export type StepState = "done" | "now" | "wait" | "failed";
export type Progress = {
  // More is still coming: the page keeps asking for updates.
  live: boolean;
  // The web check (links and verdicts) is still running: rows without a result show a placeholder.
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
  pieces: Record<ItemSection | "summary", PieceState>;
};

// After this long an unfinished analysis is taken to be stuck, not running:
// the page stops waiting for it.
const STALE_MS = 30 * 60 * 1000;
// A failed run may be retried by the queue within a few minutes; keep watching that long.
const RETRY_WATCH_MS = 5 * 60 * 1000;

const SECTION_LABEL: Record<ItemSection, string> = { tool: "Tools", term: "Terms", argument: "Takes", tip: "Tips" };
const SECTIONS: ItemSection[] = ["tool", "term", "argument", "tip"];
const stepOf = (piece: PieceState): StepState => (piece === "working" ? "now" : piece);

export function progressOf(analysis: Analysis | null, counts: Record<ItemSection, number>, hasTitle: boolean, now = Date.now()): Progress {
  const none: Progress["pieces"] = { summary: "done", tool: "done", term: "done", argument: "done", tip: "done" };
  if (!analysis) return { live: false, checking: false, failed: null, done: true, text: "", steps: [], elapsed: 0, pieces: none };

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
  const pieces: Progress["pieces"] = { summary: piece("summary"), tool: piece("tool"), term: piece("term"), argument: piece("argument"), tip: piece("tip") };

  const complete = analysis.status === "complete";
  const sweeping = complete && parts.sweep === "working" && recent;
  const checkOver = analysis.enrichmentStatus === "complete" || analysis.enrichmentStatus === "failed";
  const checking = !failed && !checkOver && recent;
  const done = complete && !sweeping && !checking;
  const live = failed ? age < RETRY_WATCH_MS : !done && recent;
  const found = SECTIONS.reduce((n, s) => n + counts[s], 0);

  let text: string;
  if (failed) text = "Could not finish";
  else if (before) text = hasTitle ? "Reading the transcript" : "Finding the video";
  else if (!complete) text = found ? `Finding insights · ${found}` : "Finding insights";
  else if (checking) text = analysis.checkTotal ? `Checking facts and links · ${analysis.checkDone} of ${analysis.checkTotal}` : "Checking facts and links";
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
      label: "Links and fact check",
      state: failed ? ("failed" as const) : checkOver ? ("done" as const) : analysis.enrichmentStatus === "running" ? ("now" as const) : ("wait" as const),
      note: analysis.checkTotal ? `${analysis.checkDone} of ${analysis.checkTotal}` : undefined,
    },
  ];

  return { live, checking, failed: failed ? (analysis.error ?? "The analysis could not be finished.") : null, done, text, steps, elapsed: Math.max(0, Math.floor(age / 1000)), pieces };
}
