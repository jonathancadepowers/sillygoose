import { loadPublicAnalysis } from "./routes/analyses.js";
import { Chips, partVersions, playableOf, SECTIONS, Section, Summary, type PartName } from "./pages/site/AnalysisPage.js";
import { Timeline } from "./pages/site/Timeline.js";
import type { Progress } from "./progress.js";
import { parseReplay } from "./replay.js";
import { marksOn, type Marks } from "./notebook.js";

// Live updates for an analysis page that is still being filled in.
//
// The page is drawn from parts, each carrying a stamp of its content. The
// browser sends the stamps it has; this answers with fresh HTML for the
// parts whose stamp is different now, drawn by the very components that
// drew the page, so the two can never disagree. An empty string means the
// part is no longer on the page. Everything else is left alone.
//
// It is a plain request, asked again every second or so, not a held-open
// stream: the work happens in another process (the worker), and the only
// thing the two share is the database.

export type LiveUpdate = {
  progress: Progress;
  // New HTML for each part that changed. "" = the part has gone.
  html: Partial<Record<PartName, string>>;
};

const PARTS: PartName[] = ["chips", "summary", "timeline", "tools", "terms", "takes"];

// `viewerId`: the person signed in on the page, so that fresh rows carry
// their pin buttons as that person left them.
export async function liveUpdate(publicId: string, have: Record<string, string>, viewerId: string | null = null): Promise<LiveUpdate | null> {
  // A page that is playing a run back says so, and since when, in what it asks.
  const loaded = await loadPublicAnalysis(publicId, parseReplay(have, "page"), viewerId, !viewerId);
  if (!loaded) return null;
  const now = partVersions(loaded);
  // Looked up only when some part has to be drawn again.
  const stale = PARTS.some((part) => (have[part] || "gone") !== now[part]);
  const marks = viewerId && stale ? await marksOn(viewerId, [...loaded.moments, ...loaded.hiddenItems].map((m) => m.id), loaded.source.id) : null;
  const data = { ...loaded, marks };
  const html: LiveUpdate["html"] = {};
  for (const part of PARTS) {
    // A part the browser does not have is, to it, "gone".
    if ((have[part] || "gone") === now[part]) continue;
    html[part] = now[part] === "gone" ? "" : await render(part, data, now[part]);
  }
  return { progress: data.progress, html };
}

type Data = NonNullable<Awaited<ReturnType<typeof loadPublicAnalysis>>> & { marks: Marks | null };

async function render(part: PartName, data: Data, v: string): Promise<string> {
  const node =
    part === "chips" ? (
      <Chips {...data} v={v} />
    ) : part === "summary" ? (
      <Summary {...data} v={v} />
    ) : part === "timeline" ? (
      <Timeline source={data.source} moments={data.moments} chapters={data.analysis?.chapters ?? null} playable={playableOf(data)} live={data.progress.live} still v={v} />
    ) : (
      <Section data={data} def={SECTIONS.find((def) => def.id === part)!} v={v} />
    );
  return String(await node.toString());
}
