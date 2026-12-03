import type { FC } from "hono/jsx";
import type { Chapter, sources } from "../../../db/schema.js";
import type { Moment } from "../../routes/analyses.js";
import {
  cssText,
  formatTime,
  frac,
  layoutTimeline,
  NARROW,
  ringVars,
  rootVars,
  WIDE,
  type Layout,
} from "../../../shared/timeline.js";

// Only what the timeline reads from a source, so it can be drawn for anything that has these.
type Source = Pick<typeof sources.$inferSelect, "kind" | "externalId" | "url" | "durationSeconds">;

const KIND_LABEL: Record<string, string> = { tool: "Tool", term: "Term", argument: "Tip or take" };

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

// A "+N" at the heart of any nest too tall to draw in full.
const Drops: FC<{ layout: Layout; variant: "w" | "n" }> = ({ layout, variant }) => (
  <div class={`rp-drops rp-drops-${variant}`} aria-hidden="true">
    {layout.moments
      .filter((m) => m.folded > 0)
      .map((m) => (
        <b class="rp-more" style={`--x:${frac(m.x, layout.width)}`}>
          +{m.folded}
        </b>
      ))}
  </div>
);

// The chapters, as segments of the waterline. Each is placed by the fraction
// of the video where it starts (--s) and ends (--e), and its caption by its
// middle (--m); the stylesheet maps these onto the time axis, so they follow
// the axis wherever the browser refits it.
const Chapters: FC<{ source: Source; chapters: Chapter[]; duration: number; playable: boolean }> = ({ source, chapters, duration, playable }) => (
  <ol class="rp-chs">
    {chapters.map((c, i) => {
      const end = Math.min(chapters[i + 1]?.seconds ?? duration, duration);
      const s = Number((c.seconds / duration).toFixed(7));
      const e = Number((end / duration).toFixed(7));
      return (
        <li class="rp-ch-item" data-s={c.seconds} data-e={end} style={`--s:${s};--e:${e};--m:${Number(((s + e) / 2).toFixed(7))}`}>
          <a
            class="rp-ch"
            href={momentUrl(source, c.seconds)}
            target="_blank"
            rel="noopener noreferrer"
            data-t={playable ? Math.floor(c.seconds) : undefined}
            data-title={c.title}
            aria-label={`Chapter ${i + 1}, ${formatTime(c.seconds)} to ${formatTime(end)}: ${c.title}`}
          >
            <i class="rp-ch-bar" aria-hidden="true"></i>
          </a>
          <span class="rp-cap rp-ch-cap" aria-hidden="true">
            <span class="rp-cap-in">
              <b class="rp-kind rp-ch-kind">Chapter {i + 1}</b>
              <span class="rp-time">
                {formatTime(c.seconds)}–{formatTime(end)}
              </span>
              <i class="rp-ch-play"></i>
              <span class="rp-name">{c.title}</span>
            </span>
          </span>
        </li>
      );
    })}
  </ol>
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
//
// A video with chapters has its waterline cut into one segment per chapter, as
// YouTube's progress bar is. Each segment is a link that plays the video from
// the chapter's start (with the page's own player when `playable`, which
// site.ts handles; otherwise on YouTube), and its caption takes the place of
// the end labels while it is pointed at or focused. Its stretch of the strip
// below the waterline is where the pointer picks it (src/client/timeline.ts).
export const Timeline: FC<{ source: Source; moments: Moment[]; chapters?: Chapter[] | null; playable?: boolean; live?: boolean; still?: boolean; v?: string }> = ({ source, moments, chapters, playable, live, still, v }) => {
  if (moments.length === 0 && !live) return null;
  const items = moments.map((m) => ({ id: m.id, section: m.section, name: m.name, t: m.seconds }));
  const wide = layoutTimeline(items, source.durationSeconds, WIDE);
  const narrow = layoutTimeline(items, source.durationSeconds, NARROW);
  const n = wide.rings.length;
  if (n === 0 && !live) return null;
  // The chapters, one segment of the waterline each (drawn by <Chapters> below).
  const c = chapters?.length ?? 0;
  // Ids for this strip's title, hidden note and end, unique when a page holds several.
  const uid = wide.rings[0]?.id ?? "live";
  const titleId = `rp-title-${uid}`;
  const noun = source.kind === "youtube" ? "video" : "source";
  const noteId = `rp-note-${uid}`;
  const endId = `rp-end-${uid}`;

  return (
    <section class="rp-panel" id={v ? "live-timeline" : undefined} data-v={v} aria-labelledby={titleId}>
      {/* The label: a small heading that says what this is. At the row's far
          end, a small "i" opens a note on how to read the strip (the note is
          the page's own .tip and .pop, as on an entry's example). */}
      <div class="rp-label">
        {/* The label says what the strip holds: how many chapters (when the
            line is cut into any) and how many insights, and in what. Each
            count stays on one line with its word, and "and" with the count
            after it, so a phone wraps it only between those parts. */}
        <h2 class="rp-title" id={titleId}>
          {n === 0 ? (
            <>Finding this {noun}'s insights</>
          ) : c === 0 ? (
            <>
              This {noun} contains <span class="rp-count">{n}</span> insight{n === 1 ? "" : "s"}
            </>
          ) : (
            <>
              This {noun} contains{" "}
              <span class="rp-part">
                <span class="rp-count">{c}</span> chapter{c === 1 ? "" : "s"}
              </span>{" "}
              <span class="rp-part">
                and <span class="rp-count">{n}</span> insight{n === 1 ? "" : "s"}
              </span>
            </>
          )}
        </h2>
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
        {chapters && chapters.length > 0 && <Chapters source={source} chapters={chapters} duration={wide.duration} playable={!!playable} />}
        <span class="sr-only" id={noteId}>
          Jumps to its entry on this page.
        </span>
        <div class="rp-base" aria-hidden="true"></div>
        <Drops layout={wide} variant="w" />
        <Drops layout={narrow} variant="n" />
        {/* 0:00 and the length, placed at the true ends of the time axis by the
            stylesheet. */}
        <div class="rp-ends" aria-hidden="true">
          <span>0:00</span>
          <span>{formatTime(wide.duration)}</span>
        </div>
        <span class="rp-end" id={endId} tabindex={-1}></span>
      </div>
    </section>
  );
};
