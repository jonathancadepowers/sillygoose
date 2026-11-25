import type { FC } from "hono/jsx";
import type { sources } from "../../../db/schema.js";
import { formatTime } from "../../../shared/timeline.js";
import { momentUrl } from "./Timeline.js";
import type { BestMoment } from "../../routes/analyses.js";

// The Best Three Moments (src/analysis/best.ts), before the video's tools,
// terms and tips: three cards, each with why it is worth the time and a press
// to play it here. "Watch the Three Moments" opens the viewer below: the video
// on this page with the three as columns under it, and the reader moves from
// one to the next when they choose (src/client/best.ts).

const KIND: Record<string, { word: string; color: string }> = {
  tool: { word: "Tool", color: "blue" },
  term: { word: "Term", color: "orange" },
  argument: { word: "Tip", color: "green" },
};

const StarIcon: FC = () => (
  <svg class="block-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linejoin="round"
    />
  </svg>
);

export const BestMoments: FC<{
  best: BestMoment[];
  source: typeof sources.$inferSelect;
  playable: boolean;
}> = ({ best, source, playable }) => (
  <section
    class="block block-yellow best"
    id="best"
    aria-labelledby="best-heading"
  >
    <div class="block-head best-head">
      <div class="block-title">
        <h2 id="best-heading">Best Three Moments</h2>
        <p class="block-what">
          The three parts of this video most worth your time, and why.
        </p>
      </div>
      {playable && (
        <button type="button" class="best-watch">
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
          </svg>
          Watch the Three Moments
        </button>
      )}
      <span class="block-accent">
        <StarIcon />
      </span>
    </div>
    <div class="block-body best-body">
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
            <h3 class="best-title">{m.title}</h3>
            <p class="best-why">{m.why}</p>
            <p class="best-from">From: {m.name}</p>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

// The viewer, kept at the end of the page (between the sections it would break the line joining them).
export const BestViewer: FC<{
  best: BestMoment[];
  source: typeof sources.$inferSelect;
}> = ({ best, source }) => (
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
        </li>
      ))}
    </ol>
    <div class="bv-nav">
      <button type="button" class="bv-prev" disabled>
        ← Previous Moment
      </button>
      <span class="bv-where">Moment 1 of {best.length}</span>
      <button type="button" class="bv-next">
        Next Moment →
      </button>
    </div>
  </dialog>
);
