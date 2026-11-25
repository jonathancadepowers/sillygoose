import type { FC } from "hono/jsx";
import { LibrarySwitch } from "./LibrarySwitch.js";
import { SiteLayout } from "./SiteLayout.js";
import type { LibraryRow } from "../../routes/analyses.js";
import type { ItemSection } from "../../../db/schema.js";
import type { Viewer } from "../../auth/session.js";
import type { Followed } from "../../../ingest/followed.js";
import { editions } from "../../editions.js";

// The library: every video that has been analysed, the newest first, as cards in rows: the
// video's thumbnail, its title and who made it, and under that what Silly Goose drew out of it,
// in the colours those kinds have everywhere else. The cards are grouped by the day they were
// analysed, so a visit shows at once what is new. The server groups by the day in UTC;
// site.ts groups them again by the reader's own day and calls the first two Today and
// Yesterday. Reached from the navbar's menu ("Analysis Library").

const COUNTS: { section: ItemSection; one: string; many: string; color: string }[] = [
  { section: "tool", one: "tool", many: "tools", color: "blue" },
  { section: "term", one: "term", many: "terms", color: "orange" },
  { section: "argument", one: "tip & take", many: "tips & takes", color: "green" },
];

// "27:14" or "1:02:05".
function formatLength(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
// "Monday, November 24", by the day in UTC (site.ts says it again in the reader's own time).
const dayName = (d: Date): string => d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

export const LibraryPage: FC<{ rows: LibraryRow[]; channels: Followed[]; viewer?: Viewer | null }> = ({ rows, channels, viewer }) => {
  // The newest issue of the report, which the line under the title points to.
  const latest = editions()[0];
  const days: { key: string; name: string; rows: LibraryRow[] }[] = [];
  for (const r of rows) {
    const key = dayKey(r.analysedAt);
    if (days.at(-1)?.key !== key) days.push({ key, name: dayName(r.analysedAt), rows: [] });
    days.at(-1)!.rows.push(r);
  }
  return (
    <SiteLayout title="Analysis Library" current="library" viewer={viewer}>
      <article class="analysis library">
        <div class="analysis-head">
          <LibraryIcon />
          <h1 class="analysis-title">Analysis Library</h1>
          <LibrarySwitch on="videos" />
        </div>
        <p class="lib-intro">
          Every video we’ve analyzed recently, and what we pulled out of each. Every three hours we check a <a href="#channels">hand-picked list of AI creators</a> for anything new. Once every other week, we gather it all into the{" "}
          {latest ? <a href={`/report/${latest.slug}`}>Silly Goose Field Notes report</a> : "Silly Goose Field Notes report"}.
        </p>
        {rows.length === 0 && <p class="analysis-summary">No videos have been analysed yet.</p>}
        <div class="lib-days">
          {days.map((d) => (
            <section class="lib-day">
              <h2 class="lib-day-head">
                <span class="lib-day-name">{d.name}</span>
                <span class="lib-day-n">{d.rows.length === 1 ? "1 video" : `${d.rows.length} videos`}</span>
              </h2>
              <ol class="lib-grid">
                {d.rows.map((r) => (
                  <Card row={r} admin={viewer?.admin === true} />
                ))}
              </ol>
            </section>
          ))}
        </div>
        {/* The channels the site follows (kept at /admin), by name, each a link to it on YouTube. */}
        {channels.length > 0 && (
          <section class="lib-channels" id="channels">
            <h2 class="lib-day-head">
              <span class="lib-day-name">The Channels We Follow</span>
              <span class="lib-day-n">{channels.length} channels</span>
            </h2>
            <ul>
              {[...channels]
                .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
                .map((c) => (
                  <li>
                    <a href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noopener noreferrer">
                      {c.name}
                    </a>
                  </li>
                ))}
            </ul>
          </section>
        )}
      </article>
    </SiteLayout>
  );
};

// One video: its thumbnail (with its length on it), its title, its channel, and what was drawn out of it.
// The cost of the analysis is for an administrator's eyes.
const Card: FC<{ row: LibraryRow; admin: boolean }> = ({ row: r, admin }) => (
  <li class="lib-card" data-at={r.analysedAt.toISOString()}>
    <a class="lib-link" href={`/a/${r.publicId}`}>
      <span class="lib-thumb">
        <img src={`/thumb/${r.youtubeId}.jpg`} alt="" width="320" height="180" loading="lazy" decoding="async" />
        {r.durationSeconds != null && (
          <span class="lib-len">
            <span class="sr-only">Length </span>
            {formatLength(r.durationSeconds)}
          </span>
        )}
      </span>
      <h3 class="lib-title">{r.title}</h3>
      {r.channel && <p class="lib-chan">{r.channel}</p>}
      {r.complete ? (
        <ul class="lib-counts" aria-label="What was drawn out of it">
          {COUNTS.filter((c) => r.counts[c.section] > 0).map((c) => (
            <li class={`chip chip-${c.color}`}>
              {r.counts[c.section]} {r.counts[c.section] === 1 ? c.one : c.many}
            </li>
          ))}
          {admin && r.costUsd != null && <li class="chip lib-cost">${r.costUsd.toFixed(2)}</li>}
        </ul>
      ) : (
        // Still being analysed: its page is filling in right now.
        <p class="lib-counts">
          <span class="chip lib-wait">Analysing now</span>
        </p>
      )}
    </a>
  </li>
);

// A flat black mark in the style of the analysis page's video icon: three
// spines on a shelf.
const LibraryIcon: FC = () => (
  <svg class="analysis-icon" viewBox="0 0 32 24" role="img" aria-label="Library">
    <path fill="currentColor" d="M2 0h6a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2Zm11 0h6a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2Zm11 4h6a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
  </svg>
);
