import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import type { LibraryRow } from "../../routes/analyses.js";
import type { ItemSection } from "../../../db/schema.js";
import type { Viewer } from "../../auth/session.js";

// The library: every video that has been analysed, newest first, each a link
// to its analysis page. It is reached from the navbar's menu ("Analysis Library") and
// nowhere else. It has the analysis page's own frame (the same navbar, the
// same column, a title set the same way) and under that one quiet panel: a
// row a video, with its title, who made it, how long it is and when it was
// analysed, and at the row's end how many of each kind of insight it holds,
// in the colours those kinds have everywhere else.

const COUNTS: { section: ItemSection; one: string; many: string; color: string }[] = [
  { section: "tool", one: "tool", many: "tools", color: "blue" },
  { section: "term", one: "term", many: "terms", color: "orange" },
  { section: "argument", one: "take", many: "takes", color: "green" },
  { section: "tip", one: "tip", many: "tips", color: "grey" },
];

// "27:14" or "1:02:05".
function formatLength(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
// "Nov 20, 2026"
const formatDay = (d: Date): string => d.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export const LibraryPage: FC<{ rows: LibraryRow[]; viewer?: Viewer | null }> = ({ rows, viewer }) => (
  <SiteLayout title="Analysis Library" current="library" viewer={viewer}>
    <article class="analysis library">
      <div class="analysis-head">
        <LibraryIcon />
        <h1 class="analysis-title">Analysis Library</h1>
      </div>
      <p class="analysis-summary">{rows.length === 0 ? "No videos have been analysed yet." : rows.length === 1 ? "The one video analysed so far." : `All ${rows.length} videos analysed so far, newest first.`}</p>
      {rows.length > 0 && (
        <ol class="lib">
          {rows.map((r) => (
            <li class="lib-row">
              <a class="lib-link" href={`/a/${r.publicId}`}>
                <div class="lib-main">
                  <h2 class="lib-title">{r.title}</h2>
                  <p class="lib-meta">
                    {r.channel && <span>{r.channel}</span>}
                    {r.durationSeconds != null && (
                      <span>
                        <span class="sr-only">Length </span>
                        {formatLength(r.durationSeconds)}
                      </span>
                    )}
                    <span>
                      <span class="sr-only">Analysed </span>
                      {formatDay(r.analysedAt)}
                    </span>
                  </p>
                </div>
                {r.complete ? (
                  <ul class="lib-counts" aria-label="Insights">
                    {COUNTS.filter((c) => r.counts[c.section] > 0).map((c) => (
                      <li class={`chip chip-${c.color}`}>
                        {r.counts[c.section]} {r.counts[c.section] === 1 ? c.one : c.many}
                      </li>
                    ))}
                  </ul>
                ) : (
                  // Still being analysed: its page is filling in right now.
                  <span class="chip lib-wait">Analysing now</span>
                )}
              </a>
            </li>
          ))}
        </ol>
      )}
    </article>
  </SiteLayout>
);

// A flat black mark in the style of the analysis page's video icon: three
// spines on a shelf.
const LibraryIcon: FC = () => (
  <svg class="analysis-icon" viewBox="0 0 32 24" role="img" aria-label="Library">
    <path fill="currentColor" d="M2 0h6a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2Zm11 0h6a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2Zm11 4h6a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
  </svg>
);
