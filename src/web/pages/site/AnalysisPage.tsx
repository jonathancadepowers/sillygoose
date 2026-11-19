import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import type { analyses, ItemSection, sources } from "../../../db/schema.js";
import type { Moment } from "../../routes/analyses.js";
import { Timeline } from "./Timeline.js";

type Props = {
  source: typeof sources.$inferSelect;
  analysis: typeof analyses.$inferSelect | null;
  counts: Record<ItemSection, number>;
  moments: Moment[];
};

// One chip per kind of extracted item, in page order.
const COUNT_CHIPS: { section: ItemSection; one: string; many: string; color: string }[] = [
  { section: "tool", one: "tool", many: "tools", color: "blue" },
  { section: "term", one: "term", many: "terms", color: "orange" },
  { section: "argument", one: "argument", many: "arguments", color: "green" },
  { section: "tip", one: "tip", many: "tips", color: "grey" },
];

// "27:14" or "1:02:05". Unlike a timestamp, a length has no leading "0:".
function formatLength(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

// The real analysis page, built up in parts. So far: title, chips for who
// made it, how long it is, and how many items of each kind were extracted,
// the summary, the timeline, then the first section's container and header.
export const AnalysisPage: FC<Props> = ({ source, analysis, counts, moments }) => {
  const title = source.title ?? "Untitled";
  return (
    <SiteLayout title={title}>
      <article class="analysis">
        <div class="analysis-head">
          <SourceIcon kind={source.kind} />
          <h1 class="analysis-title">{title}</h1>
        </div>
        <ul class="chips" aria-label="About this video">
          {source.channelName && (
            <li class="chip chip-yellow">
              <span class="sr-only">By </span>
              {source.channelName}
            </li>
          )}
          {source.durationSeconds != null && (
            <li class="chip chip-pink">
              <span class="sr-only">Length </span>
              {formatLength(source.durationSeconds)}
            </li>
          )}
          {analysis?.status === "complete" &&
            COUNT_CHIPS.map((c) => (
              <li class={`chip chip-${c.color}`} data-kind={c.section}>
                {counts[c.section]} {counts[c.section] === 1 ? c.one : c.many}
              </li>
            ))}
        </ul>
        {analysis?.summary && <p class="analysis-summary">{analysis.summary}</p>}
        <Timeline source={source} moments={moments} />

        {analysis?.status === "complete" && (
          <section class="block block-blue" aria-labelledby="tools-heading">
            <header class="block-head">
              <h2 id="tools-heading">Tools, Platforms, and Models</h2>
              <span class="block-accent">
                <ToolsIcon />
              </span>
            </header>
            <div class="block-body"></div>
          </section>
        )}
      </article>
    </SiteLayout>
  );
};

// A flat black mark for what kind of thing was analysed. Only video exists
// today: a solid screen with the play triangle cut out of it.
const SourceIcon: FC<{ kind: string }> = ({ kind }) => (
  <svg class="analysis-icon" viewBox="0 0 32 24" role="img" aria-label={kind === "youtube" ? "Video" : kind}>
    <path
      fill="currentColor"
      fill-rule="evenodd"
      d="M4 0h24a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4Zm9 6.2v11.6a.8.8 0 0 0 1.2.7l9.6-5.8a.8.8 0 0 0 0-1.4l-9.6-5.8a.8.8 0 0 0-1.2.7Z"
    />
  </svg>
);

// Section icons are black line drawings in the same style as the navbar's
// menu bars and question mark: one stroke weight, rounded ends, no fill.
// Tools: a wrench, an open C-shaped jaw on a straight diagonal handle. (A
// line-drawn screwdriver was tried first and read as a magnifying glass.)
const ToolsIcon: FC = () => (
  <svg class="block-icon" viewBox="0 0 32 32" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M27.41 9.46A6 6 0 1 1 22.54 4.59" />
      <line x1="17.26" y1="14.74" x2="4.6" y2="27.4" />
    </g>
  </svg>
);

export const NotFoundPage: FC = () => (
  <SiteLayout title="Not found">
    <article class="analysis">
      {/* The title takes its size from .analysis-head, as on a real page. */}
      <div class="analysis-head">
        <h1 class="analysis-title">Nothing here.</h1>
      </div>
    </article>
  </SiteLayout>
);
