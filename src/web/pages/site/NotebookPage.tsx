import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { itemAnchor, momentUrl } from "./Timeline.js";
import { MarkButtons } from "./MarkButtons.js";
import { formatTime } from "../../../shared/timeline.js";
import type { EntityKind, ItemSection } from "../../../db/schema.js";
import type { Viewer } from "../../auth/session.js";
import type { Notebook, NoteHidden, NoteItem, NoteVideo } from "../../notebook.js";

// The Notebook: one signed-in person's own page, reached from the navbar's
// menu. It is one working table of every insight they have loved, pinned or
// played, a row an insight, each listed once however much was done with it.
// Above the table, one quiet line: tabs set as plain words that narrow it
// (All, Pinned, Loved, Played; a fifth, Videos, swaps in the table of the
// videos they have opened; a sixth, Hidden, the table of the things they
// have hidden from every analysis), and a search box. There is no filter by kind:
// the Kind column sorts, and the search finds "tool" or "take".
// The column heads sort. A press on a row opens a panel with the rest (its
// heart and pin, the explanation, why it came up, its moment in the
// video, the way to it on its analysis page), and the panel steps to the
// next and previous rows.
// The server draws every row; src/client/notebook.ts does the narrowing,
// sorting and the panel. Nobody else can see this page.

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
const ms = (d: Date | null): string => (d ? String(d.getTime()) : "");

export const NotebookPage: FC<{ viewer: Viewer | null; notebook: Notebook | null }> = ({ viewer, notebook }) => (
  <SiteLayout title="Notebook" current="notebook" viewer={viewer}>
    <article class="analysis notebook" data-tab="all">
      <div class="analysis-head">
        <NotebookIcon />
        <h1 class="analysis-title">Notebook</h1>
      </div>
      {!viewer || !notebook ? (
        <p class="analysis-summary">Sign in, from the person icon at the top right, to keep a notebook of the insights you love and pin, the videos you open and the moments you play.</p>
      ) : (
        <>
          <div class="nb-bar">
            <div class="nb-tabs" role="group" aria-label="Show">
              {(
                [
                  ["all", "All", notebook.items.length],
                  ["pin", "Pinned", notebook.items.filter((t) => t.times.pin).length],
                  ["love", "Loved", notebook.items.filter((t) => t.times.love).length],
                  ["played", "Played", notebook.items.filter((t) => t.times.played).length],
                  ["videos", "Videos", notebook.videos.length],
                  ["hidden", "Hidden", notebook.hidden.length],
                ] as [string, string, number][]
              ).map(([tab, label, n]) => (
                <button type="button" class="nb-tab" data-tab={tab} aria-pressed={tab === "all" ? "true" : "false"}>
                  {label} <b>{n}</b>
                </button>
              ))}
            </div>
            <input class="nb-search" type="search" placeholder="Search" aria-label="Search your notebook" autocomplete="off" spellcheck={false} />
          </div>

          <div class="nb-panel">
            <table class="note-table nb-insights">
              <thead>
                <tr>
                  <SortHead by="name" label="Insight" />
                  <SortHead by="kind" label="Kind" cls="note-col-kind" />
                  <SortHead by="video" label="Video" cls="note-col-b" />
                  <SortHead by="at" label="Saved" cls="note-col-d" sorted="descending" />
                  <th scope="col" class="note-col-unmark">
                    <span class="sr-only">Unpin and unlove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {notebook.items.map((t) => (
                  <InsightRow item={t} />
                ))}
              </tbody>
            </table>
            <table class="note-table note-videos">
              <thead>
                <tr>
                  <SortHead by="name" label="Video" />
                  <SortHead by="channel" label="Channel" cls="note-col-b" />
                  <SortHead by="length" label="Length" cls="note-col-c" />
                  <SortHead by="at" label="Opened" cls="note-col-d" sorted="descending" />
                </tr>
              </thead>
              <tbody>
                {notebook.videos.map((v) => (
                  <VideoRow video={v} />
                ))}
              </tbody>
            </table>
            {/* What they have hidden: things, not rows, so each stays off
                every analysis page under any of its names. */}
            <table class="note-table note-hidden">
              <thead>
                <tr>
                  <SortHead by="name" label="Hidden" />
                  <SortHead by="kind" label="Kind" cls="note-col-kind" />
                  <SortHead by="at" label="Since" cls="note-col-d" sorted="descending" />
                  <th scope="col" class="note-col-unhide">
                    <span class="sr-only">Show again</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {notebook.hidden.map((h) => (
                  <HiddenRow thing={h} />
                ))}
              </tbody>
            </table>
            <p class="note-empty" hidden={notebook.items.length > 0}>
              Nothing here yet. Love or pin an insight on any analysis page, or play its moment in the video, and it lands here.
            </p>
          </div>
          <NoteBox />
        </>
      )}
    </article>
  </SiteLayout>
);

// A column head that sorts its table when pressed.
const SortHead: FC<{ by: string; label: string; cls?: string; sorted?: "ascending" | "descending" }> = ({ by, label, cls, sorted }) => (
  <th scope="col" class={cls} aria-sort={sorted}>
    <button type="button" class="nb-sort" data-sort={by}>
      {label}
    </button>
  </th>
);

// An insight's row. Everything the panel shows, and everything the table is
// narrowed and sorted by, rides on it. The name is a link to the insight on
// its analysis page, which is where a press leads when scripts are off.
const InsightRow: FC<{ item: NoteItem }> = ({ item: t }) => {
  const kind = KIND[t.section];
  const video = t.source.title ?? "Untitled";
  const href = `/a/${t.source.publicId}#${itemAnchor(t.id)}`;
  return (
    <tr
      class="note-row"
      data-item={t.id}
      data-name={t.name}
      data-novice={t.novice}
      data-context={t.context ?? ""}
      data-section={t.section}
      data-kind={kind.word}
      data-color={kind.color}
      data-video={video}
      data-href={href}
      data-moment={momentUrl(t.source, t.seconds)}
      data-time={formatTime(t.seconds)}
      data-at={ms(t.at)}
      data-at-love={ms(t.times.love)}
      data-at-pin={ms(t.times.pin)}
      data-at-played={ms(t.times.played)}
    >
      <td class="note-name">
        <a href={href}>{t.name}</a>
      </td>
      <td class="note-col-kind">
        <span class={`chip chip-${kind.color}`}>{kind.word}</span>
      </td>
      <td class="note-col-b">{video}</td>
      <td class="note-col-d">{formatDay(t.at)}</td>
      {/* The way to take a pin or a heart off, shown for whichever it has
          (and on the Pinned and Loved tabs, only that tab's own). */}
      <td class="note-col-unmark">
        <button type="button" class="nb-unhide nb-unmark" data-mark="pin" aria-label={`Unpin: ${t.name}`}>
          Unpin
        </button>
        <button type="button" class="nb-unhide nb-unmark" data-mark="love" aria-label={`Unlove: ${t.name}`}>
          Unlove
        </button>
      </td>
    </tr>
  );
};

// A hidden thing: its name as it was when hidden, any other names it goes
// by, and the button that shows it again.
const HIDDEN_KIND: Record<EntityKind, { word: string; color: string }> = { ...KIND, person: { word: "Person", color: "grey" } };
const HiddenRow: FC<{ thing: NoteHidden }> = ({ thing: h }) => {
  const kind = HIDDEN_KIND[h.kind];
  return (
    <tr class="note-hidden-row" data-name={h.name} data-video={h.names.join(" ")} data-kind={kind.word} data-at={ms(h.at)}>
      <td class="note-name">
        <span>{h.name}</span>
        {h.names.length > 0 && <span class="note-aka">Also: {h.names.slice(0, 4).join(" · ")}{h.names.length > 4 ? ` · and ${h.names.length - 4} more` : ""}</span>}
      </td>
      <td class="note-col-kind">
        <span class={`chip chip-${kind.color}`}>{kind.word}</span>
      </td>
      <td class="note-col-d">{formatDay(h.at)}</td>
      <td class="note-col-unhide">
        <button type="button" class="nb-unhide" data-thing={h.entityId} aria-label={`Show again: ${h.name}`}>
          Unhide
        </button>
      </td>
    </tr>
  );
};

// A video's row leads straight to its analysis page.
const VideoRow: FC<{ video: NoteVideo }> = ({ video }) => (
  <tr class="note-video" data-name={video.title ?? "Untitled"} data-channel={video.channel ?? ""} data-length={String(video.durationSeconds ?? 0)} data-at={ms(video.at)}>
    <td class="note-name">
      <a href={`/a/${video.publicId}`}>{video.title ?? "Untitled"}</a>
    </td>
    <td class="note-col-b">{video.channel ?? ""}</td>
    <td class="note-col-c">{video.durationSeconds != null ? formatLength(video.durationSeconds) : ""}</td>
    <td class="note-col-d">{formatDay(video.at)}</td>
  </tr>
);

// The panel an insight's row opens: the same kind of panel as "About Silly
// Goose". It is empty here; notebook.ts fills it from the row that was
// pressed. The two arrows beside its X step through the rows on show.
const NoteBox: FC = () => (
  <dialog class="prompt note-box" aria-labelledby="note-title">
    <div class="prompt-head">
      <div>
        <p class="chip note-kind"></p>
        <h2 class="prompt-title" id="note-title"></h2>
      </div>
      <div class="note-nav">
        <span class="note-pos" aria-live="polite"></span>
        <button type="button" class="pip-min note-prev" aria-label="Previous insight" title="Previous">
          <svg viewBox="0 0 10 10" aria-hidden="true">
            <path d="M6.500 1.500L3 5l3.500 3.500" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <button type="button" class="pip-min note-next" aria-label="Next insight" title="Next">
          <svg viewBox="0 0 10 10" aria-hidden="true">
            <path d="M3.500 1.500L7 5 3.500 8.500" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
          <svg viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1.500 1.500l7 7M8.500 1.500l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </div>
    <div class="about-body">
      <p class="note-novice"></p>
      <p class="note-context">
        <b class="note-label">Why it came up</b>
        <span></span>
      </p>
      <p class="note-from">
        <b class="note-label">From</b>
        <span></span>
      </p>
    </div>
    <div class="prompt-foot">
      <div class="note-acts">
        <a class="chip chip-time note-moment" href="#" target="_blank" rel="noopener noreferrer">
          <span>
            <span class="sr-only">Watch the </span>Mention<span class="sr-only"> at</span>
          </span>
          <span class="note-time"></span>
        </a>
        <MarkButtons id="" name="" loved={false} pinned={false} />
      </div>
      <a class="prompt-copy note-go" href="#">
        Open in analysis
      </a>
    </div>
  </dialog>
);

// A flat black mark beside the title: a closed notebook with its binding.
const NotebookIcon: FC = () => (
  <svg class="analysis-icon" viewBox="0 0 26 24" role="img" aria-label="Notebook">
    <path fill="currentColor" d="M6 0h18a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H6zM0 4h4v3H0zm0 6.500h4v3H0zM0 17h4v3H0z" />
  </svg>
);
