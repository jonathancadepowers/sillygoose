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

// Where a ring leads: the source itself, opened at that moment when the
// provider supports it.
function momentUrl(source: Source, seconds: number): string {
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
// is a real link, in time order. src/client/timeline.ts adds pointing,
// touch, the link to the count chips, and an exact refit at other widths.
export const Timeline: FC<{ source: Source; moments: Moment[] }> = ({ source, moments }) => {
  if (moments.length === 0) return null;
  const items = moments.map((m) => ({ id: m.id, section: m.section, name: m.name, t: m.seconds }));
  const wide = layoutTimeline(items, source.durationSeconds, WIDE);
  const narrow = layoutTimeline(items, source.durationSeconds, NARROW);
  const n = wide.rings.length;
  if (n === 0) return null;
  // Ids for this strip's hidden note and its end, unique when a page holds several.
  const uid = wide.rings[0]!.id;
  const noteId = `rp-note-${uid}`;
  const endId = `rp-end-${uid}`;
  const noun = source.kind === "youtube" ? "video" : "source";

  return (
    <div
      class="rp"
      role="group"
      aria-label={`Timeline: ${n} item${n === 1 ? "" : "s"} across ${formatTime(wide.duration)}`}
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
              <a
                class="rp-ring"
                href={momentUrl(source, r.t)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${kind} at ${r.time}: ${r.name}`}
                aria-describedby={noteId}
              ></a>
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
        Opens the {noun} at this moment in a new tab.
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
  );
};
