import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { itemAnchor, momentUrl } from "./Timeline.js";
import { HEART, MarkButtons, PIN_BODY, PIN_POINT } from "./MarkButtons.js";
import { formatTime } from "../../../shared/timeline.js";
import type { ItemSection } from "../../../db/schema.js";
import type { Viewer } from "../../auth/session.js";
import type { Notebook, NoteItem, NoteVideo } from "../../notebook.js";

// The Notebook: one signed-in person's own page, reached from the navbar's
// menu. Four sections, drawn like the sections of an analysis page: the
// insights they pinned, the insights they loved, the videos they opened, and
// the insights whose moment in the video they played. Newest first in each.
// Nobody else can see it.

const KIND: Record<ItemSection, { word: string; color: string }> = {
  tool: { word: "Tool", color: "blue" },
  term: { word: "Term", color: "orange" },
  argument: { word: "Take", color: "green" },
  tip: { word: "Tip", color: "grey" },
};

const formatDay = (d: Date): string => d.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
function formatLength(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

type Part = { id: string; color: string; title: string; what: string; empty: string; many: string; one: string; Icon: FC };
const PARTS: Record<"pinned" | "loved" | "videos" | "played", Part> = {
  pinned: { id: "pinned", color: "yellow", title: "Pinned", what: "The insights you want to come back to.", empty: "Nothing pinned yet. Press the pin on any insight to keep it here.", one: "pinned", many: "pinned", Icon: () => <PinIcon /> },
  loved: { id: "loved", color: "pink", title: "Loved", what: "The insights you liked.", empty: "Nothing loved yet. Press the heart on any insight you like.", one: "loved", many: "loved", Icon: () => <HeartIcon /> },
  videos: { id: "watched", color: "purple", title: "Watched", what: "Every video you have opened.", empty: "No videos yet. Open any analysis while signed in and it is listed here.", one: "video", many: "videos", Icon: () => <ScreenIcon /> },
  played: { id: "played", color: "blue", title: "Played", what: "The insights whose moment in the video you played.", empty: "Nothing played yet. Press an insight's Mention chip to watch that moment.", one: "played", many: "played", Icon: () => <PlayIcon /> },
};

export const NotebookPage: FC<{ viewer: Viewer | null; notebook: Notebook | null }> = ({ viewer, notebook }) => (
  <SiteLayout title="Notebook" current="notebook" viewer={viewer}>
    <article class="analysis notebook">
      <div class="analysis-head">
        <NotebookIcon />
        <h1 class="analysis-title">Notebook</h1>
      </div>
      {!viewer || !notebook ? (
        <p class="analysis-summary">Sign in, from the person icon at the top right, to keep a notebook of the insights you love and pin, the videos you open and the moments you play.</p>
      ) : (
        <>
          <ul class="chips" aria-label="In your notebook">
            {(
              [
                [PARTS.pinned, notebook.pinned.length],
                [PARTS.loved, notebook.loved.length],
                [PARTS.videos, notebook.videos.length],
                [PARTS.played, notebook.played.length],
              ] as [Part, number][]
            ).map(([part, n]) => (
              <li class={`chip chip-${part.color}`}>
                <a class="chip-link" href={`#${part.id}`}>
                  {n} {n === 1 ? part.one : part.many}
                </a>
              </li>
            ))}
          </ul>
          <p class="analysis-summary">Yours alone: what you pinned, what you loved, the videos you opened and the moments you played. Newest first.</p>
          <Insights part={PARTS.pinned} rows={notebook.pinned} />
          <Insights part={PARTS.loved} rows={notebook.loved} />
          <Block part={PARTS.videos} count={notebook.videos.length}>
            {notebook.videos.length > 0 && (
              <ol class="lib">
                {notebook.videos.map((v) => (
                  <VideoRow video={v} />
                ))}
              </ol>
            )}
          </Block>
          <Insights part={PARTS.played} rows={notebook.played} />
        </>
      )}
    </article>
  </SiteLayout>
);

// A section in the analysis page's own frame; these start open.
const Block: FC<{ part: Part; count: number; children?: unknown }> = ({ part, count, children }) => (
  <section class={`block block-${part.color}`} id={part.id} aria-labelledby={`${part.id}-heading`}>
    <details class="block-fold" open>
      <summary class="block-head">
        <svg class="block-chevron" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <div class="block-title">
          <h2 id={`${part.id}-heading`}>{part.title}</h2>
          <p class="block-what">{part.what}</p>
        </div>
        <span class="block-count">{count}</span>
        <span class="block-accent">
          <part.Icon />
        </span>
      </summary>
      <div class="block-body">{count > 0 ? children : <p class="note-empty">{part.empty}</p>}</div>
    </details>
  </section>
);

// A list of insights. A row is the analysis page's row: the name (a link to
// the insight on its own page), its explanation, and under it what kind of
// insight it is and the video it is from. At its end, its moment in the
// video and the love and pin buttons.
const Insights: FC<{ part: Part; rows: NoteItem[] }> = ({ part, rows }) => (
  <Block part={part} count={rows.length}>
    <ol class="items">
      {rows.map((t) => {
        const kind = KIND[t.section];
        const href = `/a/${t.source.publicId}#${itemAnchor(t.id)}`;
        return (
          <li class="item note-item" style={`--block-color:var(--${kind.color})`}>
            <div class="item-main">
              <h3 class="item-name">
                <a href={href}>{t.name}</a>
              </h3>
              <p class="item-novice">{t.novice}</p>
              <p class="lib-meta note-meta">
                <span>{kind.word}</span>
                <span>{t.source.title ?? "Untitled"}</span>
              </p>
            </div>
            <div class="item-side">
              <div class="item-chips">
                <a class="chip chip-plain chip-time" href={momentUrl(t.source, t.seconds)} target="_blank" rel="noopener noreferrer" data-item={t.id}>
                  <span>
                    <span class="sr-only">Watch the </span>Mention<span class="sr-only"> at</span>
                  </span>
                  <span>{formatTime(t.seconds)}</span>
                </a>
                <MarkButtons id={t.id} name={t.name} loved={t.loved} pinned={t.pinned} />
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  </Block>
);

const VideoRow: FC<{ video: NoteVideo }> = ({ video }) => (
  <li class="lib-row">
    <a class="lib-link" href={`/a/${video.publicId}`}>
      <div class="lib-main">
        <h3 class="lib-title">{video.title ?? "Untitled"}</h3>
        <p class="lib-meta">
          {video.channel && <span>{video.channel}</span>}
          {video.durationSeconds != null && (
            <span>
              <span class="sr-only">Length </span>
              {formatLength(video.durationSeconds)}
            </span>
          )}
          <span>Opened {formatDay(video.at)}</span>
        </p>
      </div>
    </a>
  </li>
);

// Icons, in the section icons' line style.
const line = { fill: "none", stroke: "currentColor", "stroke-linecap": "round", "stroke-linejoin": "round" } as const;
const HeartIcon: FC = () => (
  <svg class="block-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={HEART} {...line} stroke-width="2.55" />
  </svg>
);
const PinIcon: FC = () => (
  <svg class="block-icon" viewBox="0 0 24 24" aria-hidden="true">
    <g {...line} stroke-width="2.55" transform="rotate(35 12 12)">
      <path d={PIN_BODY} />
      <path d={PIN_POINT} />
    </g>
  </svg>
);
const ScreenIcon: FC = () => (
  <svg class="block-icon" viewBox="0 0 32 32" aria-hidden="true">
    <g {...line} stroke-width="3.4">
      <rect x="4" y="7" width="24" height="16" rx="1.5" />
      <line x1="11" y1="28" x2="21" y2="28" />
    </g>
  </svg>
);
const PlayIcon: FC = () => (
  <svg class="block-icon" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M10 6.5v19l15-9.500z" {...line} stroke-width="3.4" />
  </svg>
);
// A flat black mark beside the title: a closed notebook with its binding.
const NotebookIcon: FC = () => (
  <svg class="analysis-icon" viewBox="0 0 26 24" role="img" aria-label="Notebook">
    <path fill="currentColor" d="M6 0h18a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H6zM0 4h4v3H0zm0 6.500h4v3H0zM0 17h4v3H0z" />
  </svg>
);
