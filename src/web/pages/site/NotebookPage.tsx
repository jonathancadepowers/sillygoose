import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { itemAnchor, momentUrl } from "./Timeline.js";
import { MarkButtons } from "./MarkButtons.js";
import { formatTime } from "../../../shared/timeline.js";
import type { EntityKind, ItemSection } from "../../../db/schema.js";
import type { Viewer } from "../../auth/session.js";
import type { Notebook, NoteHidden, NoteItem } from "../../notebook.js";
import { KIND_OF, type MyShare } from "../../shares.js";

// The Notebook: one signed-in person's own page, reached from the navbar's
// menu. Two tables, a tab each, set as plain words above them: Pinned, every
// insight they have pinned, a row an insight; and Hidden, the things they have
// hidden from every analysis. A line under the tabs says what the table on
// show holds, and there is a search box. There is no filter by kind:
// the Kind column sorts, and the search finds "tool" or "take".
// The column heads sort. A press on a row opens a panel with the rest (its
// pin, the explanation, why it came up, its moment in the
// video, the way to it on its analysis page), and the panel steps to the
// next and previous rows.
// The server draws every row; src/client/notebook.ts does the narrowing,
// sorting and the panel. Nobody else can see this page.

const KIND: Record<ItemSection, { word: string; color: string }> = {
  tool: { word: "Tool", color: "blue" },
  term: { word: "Term", color: "orange" },
  argument: { word: "Tip & Take", color: "green" },
};

// A day, as shortly as it can be said: 11/23/26.
const formatDay = (d: Date): string => d.toLocaleDateString("en-US", { month: "numeric", day: "numeric", year: "2-digit", timeZone: "UTC" });
const ms = (d: Date | null): string => (d ? String(d.getTime()) : "");

export const NotebookPage: FC<{ viewer: Viewer | null; notebook: Notebook | null; onProfile?: number }> = ({ viewer, notebook, onProfile }) => (
  <SiteLayout title="Notebook" current="notebook" viewer={viewer}>
    <article class="analysis notebook" data-tab="pin">
      <div class="analysis-head">
        <NotebookIcon />
        <h1 class="analysis-title">Notebook</h1>
        {viewer && (
          // The Notebook stays private; this is the way to the public page, with how much is on it.
          <a class="nb-profile" href="/profile">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 20.5s-8-4.8-8-10.4A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 8 2.7c0 5.6-8 10.4-8 10.4z" />
            </svg>
            My Public Profile <span>{onProfile ?? 0}</span>
          </a>
        )}
      </div>
      {!viewer || !notebook ? (
        <p class="analysis-summary">Sign in, from the person icon at the top right, to keep a notebook of the insights you pin and the things you hide.</p>
      ) : (
        <>
          <div class="nb-bar">
            <div class="nb-tabs" role="group" aria-label="Show">
              {(
                [
                  ["pin", "Pinned", notebook.items.filter((t) => t.times.pin).length],
                  ["hidden", "Hidden", notebook.hidden.length],
                  ["shared", "Shared", notebook.shares.length],
                ] as [string, string, number][]
              ).map(([tab, label, n]) => (
                <button type="button" class="nb-tab" data-tab={tab} aria-pressed={tab === "pin" ? "true" : "false"}>
                  {label} <b>{n}</b>
                </button>
              ))}
            </div>
          </div>

          {/* Right on top of the table: one line on what it holds (the one for the tab on show is
              the one seen), and the search, at the right. */}
          <div class="nb-sub">
            <p class="nb-what" data-for="pin">
              Insights you pinned on an analysis page, to come back to.
            </p>
            <p class="nb-what" data-for="hidden">
              Things you have hidden. They stay off every page until you show them again.
            </p>
            <p class="nb-what" data-for="shared">
              Insights you shared. Open one to change its note or where it starts, or to share it again.
            </p>
            <input class="nb-search" type="search" enterkeyhint="search" placeholder="Search" aria-label="Search your notebook" autocomplete="off" spellcheck={false} />
          </div>
          <div class="nb-panel">
            <table class="note-table nb-insights">
              <thead>
                <tr>
                  <SortHead by="name" label="Insight" />
                  <SortHead by="kind" label="Kind" cls="note-col-kind" />
                  <SortHead by="at" label="Pinned" cls="note-col-d" sorted="descending" />
                  <th scope="col" class="note-col-unmark">
                    <span class="sr-only">Unpin</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {notebook.items
                  .filter((t) => t.times.pin)
                  .map((t) => (
                    <InsightRow item={t} />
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
            {/* What they have shared: each row opens its share page, where it can be edited or passed on again. */}
            <table class="note-table note-shared">
              <thead>
                <tr>
                  <SortHead by="name" label="Insight" />
                  <SortHead by="kind" label="Kind" cls="note-col-kind" />
                  <SortHead by="views" label="Opens" cls="note-col-n" />
                  <SortHead by="at" label="Shared" cls="note-col-d" sorted="descending" />
                </tr>
              </thead>
              <tbody>
                {notebook.shares.map((s) => (
                  <ShareRow share={s} />
                ))}
              </tbody>
            </table>
            <p class="note-empty" hidden={notebook.items.some((t) => t.times.pin)}>
              Nothing pinned yet. Press the pin on any insight to keep it here.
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
      data-at-pin={ms(t.times.pin)}
      data-at-played={ms(t.times.played)}
    >
      <td class="note-name">
        <a href={href}>{t.name}</a>
      </td>
      <td class="note-col-kind">
        <span class={`chip chip-${kind.color}`}>{kind.word}</span>
      </td>
      <td class="note-col-d">{formatDay(t.times.pin ?? t.at)}</td>
      {/* The way to take a pin off, shown while it has one. */}
      <td class="note-col-unmark">
        <button type="button" class="nb-unhide nb-unmark" data-mark="pin" aria-label={`Unpin: ${t.name}`}>
          Unpin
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

// A shared insight: its title (a link to its share page), the video it is
// from, its kind, how often it has been opened, and when it was shared.
const ShareRow: FC<{ share: MyShare }> = ({ share: s }) => {
  const kind = KIND_OF[s.section];
  return (
    <tr class="note-share-row" data-name={s.title} data-video={`${s.video ?? ""} ${s.note ?? ""}`} data-channel={s.channel ?? ""} data-kind={kind.word} data-views={String(s.views)} data-at={ms(s.at)}>
      <td class="note-name">
        <a href={`/s/${s.publicId}`}>{s.title}</a>
      </td>
      <td class="note-col-kind">
        <span class={`chip chip-${kind.color}`}>{kind.word}</span>
      </td>
      <td class="note-col-n">{s.views}</td>
      <td class="note-col-d">{formatDay(s.at)}</td>
    </tr>
  );
};

// A video's row leads straight to its analysis page.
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
        <MarkButtons id="" name="" pinned={false} />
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
