import type { FC } from "hono/jsx";
import type { sources } from "../../../db/schema.js";
import { formatTime } from "../../../shared/timeline.js";
import { momentUrl } from "./Timeline.js";
import type { BestMoment } from "../../routes/analyses.js";
import type { Marks } from "../../notebook.js";
import { MarkButtons } from "./MarkButtons.js";
import { chipName, definition, type Persona } from "../../../analysis/personas.js";
import { PersonaIcon } from "./PersonaIcons.js";

// The tl;dr box, before the video's tools, terms and tips. First, under "Who
// It's For", a chip for each persona the video is for, most fitting first
// (src/analysis/personas.ts), its persona's icon before its name
// (PersonaIcons.tsx): a button, not a link, whose note (the first
// sentence of the persona's description) shows when it is pointed at, tabbed
// to or tapped (src/client/site.ts). Then, under "Only Watch This Video If…",
// the line saying who the video is worth watching for (src/analysis/watchIf.ts);
// then, under "Best Three Moments", the three moments (src/analysis/best.ts):
// three cards, each with why it is worth the time and a press to play it here.
// "Watch All 3" opens the viewer below: the video on this page with the three
// as columns under it, and the reader moves from one to the next when they
// choose (src/client/best.ts). A video without one of the three parts shows
// only the others, in the same order.

const KIND: Record<string, { word: string; color: string }> = {
  tool: { word: "Tool", color: "blue" },
  term: { word: "Term", color: "orange" },
  argument: { word: "Tip", color: "green" },
};

export const BestMoments: FC<{
  best: BestMoment[];
  watchIf: string | null;
  personas?: Persona[];
  source: typeof sources.$inferSelect;
  playable: boolean;
}> = ({ best, watchIf, personas = [], source, playable }) => (
  <section
    class="block block-yellow best"
    id="best"
    aria-labelledby="best-heading"
  >
    {/* Opens and closes from its header like the other sections, but starts open. */}
    <details class="block-fold" open>
      <summary class="block-head best-head">
        <svg class="block-chevron" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M3.5 6l4.5 4.5L12.5 6"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <div class="block-title">
          <h2 id="best-heading">tl;dr</h2>
        </div>
        {playable && best.length > 0 && (
          <button type="button" class="best-watch">
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
            </svg>
            Watch All 3
          </button>
        )}
      </summary>
      <div class="block-body best-body">
        {personas.length > 0 && (
          <div class="tldr-part tldr-who-part">
            <h3 class="tldr-label">Who It’s For</h3>
            <ul class="tldr-who">
              {personas.map((p) => (
                <li>
                  <button type="button" class="chip chip-yellow who-chip" aria-describedby={`who-${p.id}`}>
                    <PersonaIcon id={p.id} />
                    {chipName(p)}
                  </button>
                  <span class="who-note" role="tooltip" id={`who-${p.id}`}>
                    {definition(p)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {watchIf && (
          <div class="tldr-part tldr-if-part">
            <h3 class="tldr-label">Only Watch This Video If…</h3>
            <p class="tldr-if">{watchIf}</p>
          </div>
        )}
        {best.length > 0 && (
          <div class="tldr-part tldr-best-part">
            <h3 class="tldr-label">Best Three Moments</h3>
            <ol class="best-list">
              {best.map((m, i) => (
                <li class="best-one">
                  <div class="best-top">
                    <span class="best-n">{i + 1}</span>
                    <span class={`chip chip-${KIND[m.section]?.color ?? "blue"}`}>
                      {KIND[m.section]?.word ?? "Tool"}
                    </span>
                    <a
                      class="chip chip-time best-at"
                      href={momentUrl(source, m.seconds)}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-t={playable ? Math.floor(m.seconds) : undefined}
                      data-item={m.itemId}
                    >
                      ▶ {formatTime(m.seconds)}
                    </a>
                  </div>
                  <h4 class="best-title">{m.title}</h4>
                  <p class="best-why">{m.why}</p>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </details>
  </section>
);

// The viewer, kept at the end of the page (between the sections it would break the line joining them).
// Each moment has its pin and heart, the same buttons as on its row in the page
// (site.ts and profile.ts keep every copy in step).
export const BestViewer: FC<{
  best: BestMoment[];
  source: typeof sources.$inferSelect;
  marks: Marks | null;
}> = ({ best, source, marks }) => (
  <dialog
    class="best-view"
    aria-labelledby="bv-title"
    data-yt={source.externalId}
    data-video={source.title ?? ""}
  >
    <div class="bv-top">
      <div>
        <h2 id="bv-title">Best Three Moments</h2>
        <p class="bv-video">
          {source.channelName ? <strong>{source.channelName}</strong> : null}
          {source.channelName ? " · " : ""}
          {source.title ?? ""}
        </p>
      </div>
      <button type="button" class="bv-close" aria-label="Close">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            d="M6 6l12 12M18 6L6 18"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </div>
    <div class="bv-player">
      <div class="bv-frames" />
      <button type="button" class="bv-hit" aria-label="Pause or play the video" />
      {/* Shuffle's countdown to the moment (src/client/best.ts runs it); it goes once the moment comes. */}
      <span class="sf-count bv-count" aria-live="off">
        <svg class="sf-ring" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
          <circle cx="13" cy="13" r="10" fill="none" stroke="rgba(243,240,234,0.25)" stroke-width="3" />
          <circle class="sf-ring-left" cx="13" cy="13" r="10" fill="none" stroke="#f3743a" stroke-width="3" stroke-dasharray="62.8" stroke-dashoffset="0" transform="rotate(-90 13 13)" />
        </svg>
        <span class="sf-count-text"></span>
      </span>
    </div>
    <ol class="bv-cols">
      {best.map((m, i) => (
        <li>
          <button
            type="button"
            class="bv-col"
            data-i={i}
            data-t={Math.floor(m.seconds)}
            aria-current={i === 0 ? "true" : undefined}
          >
            <span class="bv-n">
              Moment {i + 1} · {formatTime(m.seconds)}
            </span>
            <span class="bv-title">{m.title}</span>
            <span class="bv-why">{m.why}</span>
          </button>
          <span class="bv-marks">
            <MarkButtons id={m.itemId} name={m.title} pinned={marks?.pin.has(m.itemId) ?? false} hearted={marks?.heart.has(m.itemId) ?? false} tips />
          </span>
        </li>
      ))}
    </ol>
    <div class="bv-nav">
      <button type="button" class="bv-prev" disabled>
        ← Previous<span class="bv-word"> Moment</span>
      </button>
      <span class="bv-where">Moment 1 of {best.length}</span>
      <button type="button" class="bv-next">
        Next<span class="bv-word"> Moment</span> →
      </button>
    </div>
  </dialog>
);
