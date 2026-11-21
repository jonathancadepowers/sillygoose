import type { AnalysisMarks, ItemSection } from "../db/schema.js";

// Replay: a finished analysis played back on its own page, so the whole of
// what a visitor sees during a run (the page filling in, the progress pill,
// the finish) can be watched again without anything being analysed. It is
// for testing, and is linked from nowhere:
//
//   /a/<id>?replay        the page, from the moment it would first be shown
//   /a/<id>?replay=4      the same, four times as fast
//   /a/<id>?replay=fail   a run that fails part of the way through
//   /?replay              the homepage: paste the link of a video already
//                         analysed and the wait before the page is played too
//
// Nothing is run and nothing is written. The stored result is simply shown
// as it stood so many seconds into the run: the page and its live updates
// are drawn by the same code as ever, from an earlier state of the same rows.
// Runs record when each piece landed (analyses.marks, analysis_items
// .created_at and the web check's own times); a run made before that was
// recorded is played at a made-up but typical pace.

export type Replay = {
  // As written in the address: "1", "4", "fail".
  value: string;
  speed: number;
  fail: boolean;
  // Where the clock starts: the request itself (the homepage's wait), or the
  // moment the analysis page would first be shown.
  from: "start" | "page";
  // When this playback began, by the server's clock. The page carries it in
  // the address it asks for updates at, so nothing is kept between requests.
  t0: number;
};

export function parseReplay(query: Record<string, string | undefined>, from: Replay["from"], now = Date.now()): Replay | null {
  const raw = query.replay;
  if (raw == null) return null;
  const fail = raw === "fail";
  const n = Number(raw);
  const speed = !fail && Number.isFinite(n) && n > 0 ? Math.min(20, Math.max(0.25, n)) : 1;
  const t0 = Number(query.t0);
  return { value: fail ? "fail" : String(speed), speed, fail, from, t0: Number.isFinite(t0) && t0 > 0 && t0 <= now ? t0 : now };
}

export const replayQuery = (r: Replay): string => `replay=${r.value}&t0=${r.t0}`;

// When each thing in a run happened, in milliseconds after it was asked for.
export type RunTimes = {
  // False: nothing was recorded for this run, and the times are made up.
  recorded: boolean;
  title: number;
  extracting: number;
  summary: number;
  done: Record<ItemSection, number>;
  complete: number;
  sweep: number;
  end: number;
  // By item id: when it was found, and when its link arrived (the same
  // moment as found, if it needed no lookup, as a take or tip never does).
  found: Map<string, number>;
  checked: Map<string, number>;
  // By place in the summary's list of names: when that name's link arrived.
  mentions: number[];
};

export type RunRow = { id: string; section: ItemSection; position: number; foundAt: number | null; checkedAt: number | null };
type Run = { marks: AnalysisMarks | null; completeAt: number | null; endAt: number | null; rows: RunRow[]; mentionAt: (number | null)[] };

const SECTIONS: ItemSection[] = ["tool", "term", "argument", "tip"];
const clamp = (n: number, low: number, high: number): number => Math.min(Math.max(n, low), high);

export function runTimes(run: Run): RunTimes {
  const found = new Map<string, number>();
  const checked = new Map<string, number>();
  const extracting = run.marks?.extracting;
  if (extracting == null || run.rows.some((r) => r.foundAt == null)) return typicalTimes(run);

  for (const r of run.rows) found.set(r.id, Math.max(extracting, r.foundAt!));
  const lastFound = Math.max(extracting, ...found.values());
  const complete = run.completeAt ?? lastFound;
  const sweep = Math.max(complete, run.marks?.sweep ?? complete);
  const lastCheck = Math.max(0, ...run.rows.map((r) => r.checkedAt ?? 0), ...run.mentionAt.map((at) => at ?? 0));
  const end = Math.max(sweep, lastFound, run.endAt ?? lastCheck);
  // A lookup finished before the item was found (the tool was already known
  // from another video) shows at once; one with no time shows at the end.
  for (const r of run.rows) checked.set(r.id, r.checkedAt == null ? end : clamp(r.checkedAt, found.get(r.id)!, end));
  const summary = run.marks?.summary ?? complete;
  const done = Object.fromEntries(SECTIONS.map((s) => [s, run.marks?.[s] ?? complete])) as Record<ItemSection, number>;
  return {
    recorded: true,
    title: Math.min(run.marks?.title ?? extracting, extracting),
    extracting,
    summary,
    done,
    complete,
    sweep,
    end,
    found,
    checked,
    mentions: run.mentionAt.map((at) => (at == null ? end : clamp(at, summary, end))),
  };
}

// A typical run, for one whose own times were never recorded: the page after
// four seconds, each section filling in steadily until about twenty, then
// the links of the tools and terms one after another.
function typicalTimes(run: Run): RunTimes {
  const found = new Map<string, number>();
  const checked = new Map<string, number>();
  const pace: Record<ItemSection, { from: number; over: number }> = {
    tool: { from: 6000, over: 14000 },
    term: { from: 7000, over: 12000 },
    argument: { from: 9000, over: 11000 },
    tip: { from: 9500, over: 11000 },
  };
  const done = {} as Record<ItemSection, number>;
  for (const s of SECTIONS) {
    const mine = run.rows.filter((r) => r.section === s).sort((a, b) => a.position - b.position);
    mine.forEach((r, i) => found.set(r.id, Math.round(pace[s].from + ((i + 1) / mine.length) * pace[s].over)));
    done[s] = pace[s].from + (mine.length ? pace[s].over + 300 : 0);
  }
  const complete = 21500;
  const sweep = 36000;
  const linked = (r: RunRow) => r.section === "tool" || r.section === "term";
  const inOrder = run.rows.filter(linked).sort((a, b) => found.get(a.id)! - found.get(b.id)!);
  inOrder.forEach((r, k) => checked.set(r.id, Math.max(found.get(r.id)! + 1000, 14000 + k * 2500)));
  for (const r of run.rows) if (!linked(r)) checked.set(r.id, found.get(r.id)!);
  const mentions = run.mentionAt.map((_, j) => 16000 + j * 4000);
  const end = Math.max(sweep, ...checked.values(), ...mentions) + 1500;
  return { recorded: false, title: 1500, extracting: 4000, summary: 8000, done, complete, sweep, end, found, checked, mentions };
}

// How far into the run the playback is now, in milliseconds.
export function replayClock(replay: Replay, times: RunTimes, now = Date.now()): number {
  return (replay.from === "page" ? times.extracting : 0) + Math.max(0, now - replay.t0) * replay.speed;
}

// A played failure. From the homepage it comes early, as a video with no
// captions is turned away; on the page, ten seconds in, as when the model
// stops answering.
export function replayFailure(replay: Replay, times: RunTimes): { at: number; error: string } | null {
  if (!replay.fail) return null;
  return replay.from === "start"
    ? { at: Math.min(3000, times.extracting - 500), error: "This video has no captions, so there is no transcript to analyze." }
    : { at: times.extracting + 10000, error: "The analysis model stopped answering, so this analysis could not be finished." };
}
