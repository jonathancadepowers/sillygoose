import type { FC } from "hono/jsx";
import type { sources } from "../../../db/schema.js";
import type { Moment } from "../../routes/analyses.js";
import {
  cssText,
  formatTime,
  frac,
  layoutTimeline,
  NARROW,
  nestVars,
  ringVars,
  rootVars,
  WIDE,
  type Layout,
} from "../../../shared/timeline.js";

// Only what the timeline reads from a source, so it can be drawn for anything that has these.
type Source = Pick<typeof sources.$inferSelect, "kind" | "externalId" | "url" | "durationSeconds">;

const KIND_LABEL: Record<string, string> = { tool: "Tool", term: "Term", argument: "Argument", tip: "Tip" };

// The id of an item's entry on the page: what a ring jumps to. The page gives
// the same id to the entry's row.
export const itemAnchor = (id: string): string => `item-${id}`;

// The source itself, opened at a moment when the provider supports it. The
// entries' timestamp chips link here.
export function momentUrl(source: Pick<Source, "kind" | "externalId" | "url">, seconds: number): string {
  if (source.kind === "youtube") {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(source.externalId)}&t=${Math.floor(seconds)}s`;
  }
  return source.url;
}

// One ink tick under the waterline where each nest sits, and a "+N" at the
// heart of any nest too tall to draw in full.
const Drops: FC<{ layout: Layout; variant: "w" | "n" }> = ({ layout, variant }) => (
  <div class={`rp-drops rp-drops-${variant}`} aria-hidden="true">
    {layout.moments.map((m) => (
      <>
        <i style={cssText(nestVars(m, layout))}></i>
        {m.folded > 0 && (
          <b class="rp-more" style={`--x:${frac(m.x, layout.width)}`}>
            +{m.folded}
          </b>
        )}
      </>
    ))}
  </div>
);

// The timeline: the source as a waterline, with one semicircular ring rising
// from it for every extracted item, at the moment it comes up. Items that
// share a moment nest as concentric rings.
//
// The geometry is computed here for two reference widths (a desktop column and
// a phone) and written into the markup as CSS custom properties; a media query
// picks between them, so the strip is correct without any script. Every ring
// is a real link, in time order, to that item's entry further down the page. src/client/timeline.ts adds pointing,
// touch, the link to the count chips, and an exact refit at other widths.
//
// The strip sits in a panel of its own, a part of the page like the section
// boxes below it, under a small label that says what it is.
//
// While an analysis is still being made (`live`) the strip is drawn even with
// nothing on it yet, and rings are added as insights are found: the browser
// swaps in a fresh copy each time (`still` draws that copy without replaying
// the entrance). `v` is the stamp the page uses to tell when it has changed.
export const Timeline: FC<{ source: Source; moments: Moment[]; live?: boolean; still?: boolean; v?: string }> = ({ source, moments, live, still, v }) => {
  if (moments.length === 0 && !live) return null;
  const items = moments.map((m) => ({ id: m.id, section: m.section, name: m.name, t: m.seconds }));
  const wide = layoutTimeline(items, source.durationSeconds, WIDE);
  const narrow = layoutTimeline(items, source.durationSeconds, NARROW);
  const n = wide.rings.length;
  if (n === 0 && !live) return null;
  // Ids for this strip's title, hidden note and end, unique when a page holds several.
  const uid = wide.rings[0]?.id ?? "live";
  const titleId = `rp-title-${uid}`;
  const infoId = `rp-info-${uid}`;
  const noun = source.kind === "youtube" ? "video" : "source";
  const noteId = `rp-note-${uid}`;
  const endId = `rp-end-${uid}`;

  return (
    <section class="rp-panel" id={v ? "live-timeline" : undefined} data-v={v} aria-labelledby={titleId}>
      {/* The label: a small heading that says what this is. At the row's far
          end, a small "i" opens a note on how to read the strip (the note is
          the page's own .tip and .pop, as on an entry's example). */}
      <div class="rp-label">
        {/* The label says what the strip holds: how many insights, and in what. */}
        <h2 class="rp-title" id={titleId}>
          {n === 0 ? (
            <>Finding this {noun}'s insights</>
          ) : (
            <>
              This {noun} contains <span class="rp-count">{n}</span> insight{n === 1 ? "" : "s"}
            </>
          )}
        </h2>
        <span class="tip rp-info">
          <button type="button" class="rp-info-btn" aria-label="About this timeline" aria-describedby={infoId}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.3" />
              <path d="M8 7.3v3.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
              <circle cx="8" cy="4.8" r="0.95" fill="currentColor" />
            </svg>
          </button>
          <span class="pop" role="tooltip" id={infoId}>
            <span class="pop-in">
              <b class="pop-label">About the timeline</b>
              Each ring is one insight, placed where it comes up in the {noun}. Click a ring to jump to it.
            </span>
          </span>
        </span>
      </div>
      <div
        class={still || n === 0 ? "rp rp-still rp-js" : "rp"}
        role="group"
        aria-label={`${n} item${n === 1 ? "" : "s"} across ${formatTime(wide.duration)}`}
        data-duration={wide.duration}
        style={cssText(rootVars(wide, narrow))}
      >
        {/* One link per item is many tab stops, so the first is a way past them. */}
        <a class="rp-skip" href={`#${endId}`}>
          Skip the timeline
        </a>
        <ol class="rp-list">
          {wide.rings.map((r, i) => {
            const m = narrow.rings[i]!;
            const kind = KIND_LABEL[r.section] ?? "Item";
            return (
              <li
                class={`rp-item rp-${r.section}${r.folded ? " rp-fold" : ""}${m.folded ? " rp-fold-n" : ""}`}
                data-kind={r.section}
                data-t={r.t}
                style={cssText(ringVars(r, m, wide, narrow))}
              >
                <a class="rp-ring" href={`#${itemAnchor(r.id)}`} aria-label={`${kind} at ${r.time}: ${r.name}`} aria-describedby={noteId}></a>
                <i class="rp-stem" aria-hidden="true"></i>
                <span class="rp-cap" aria-hidden="true">
                  <span class="rp-cap-in">
                    <b class="rp-kind">{kind}</b>
                    <span class="rp-time">{r.time}</span>
                    <span class="rp-name">{r.name}</span>
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
        <span class="sr-only" id={noteId}>
          Jumps to its entry on this page.
        </span>
        <div class="rp-base" aria-hidden="true"></div>
        <Drops layout={wide} variant="w" />
        <Drops layout={narrow} variant="n" />
        {/* 0:00 and the length, placed at the true ends of the time axis by the
            stylesheet, each beside a fine end mark. */}
        <div class="rp-ends" aria-hidden="true">
          <span>0:00</span>
          <span>{formatTime(wide.duration)}</span>
        </div>
        <span class="rp-end" id={endId} tabindex={-1}></span>
      </div>
    </section>
  );
};
