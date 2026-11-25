import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { FRONTIER_LABS, type analyses, type FrontierLab, type ItemSection, type sources } from "../../../db/schema.js";
import type { BestMoment, PageItem, SummaryLink } from "../../routes/analyses.js";
import { BestMoments, BestViewer } from "./BestMoments.js";
import type { Progress } from "../../progress.js";
import type { Viewer } from "../../auth/session.js";
import { itemAnchor, momentUrl, Timeline } from "./Timeline.js";
import { formatTime } from "../../../shared/timeline.js";
import { MarkButtons } from "./MarkButtons.js";
import { searchUrl } from "../../searchQuery.js";
import type { Marks } from "../../notebook.js";

type Props = {
  source: typeof sources.$inferSelect;
  analysis: typeof analyses.$inferSelect | null;
  counts: Record<ItemSection, number>;
  moments: PageItem[];
  // Insights about things the person signed in has hidden (never in `moments`).
  hiddenItems?: PageItem[];
  // Tools that are a frontier lab's models: listed apart, in the Tools section's fold.
  modelItems?: PageItem[];
  mentions: SummaryLink[];
  costUsd: number | null;
  progress: Progress;
  // Set while a finished run is being played back (see src/web/replay.ts).
  replaying?: string | null;
  // The person signed in, if anyone, and which of these insights they have
  // pinned. Signed out, there is no pin button.
  viewer?: Viewer | null;
  marks?: Marks | null;
  // The Best Three Moments, once chosen (only analyses from 2026-11-25 on have them).
  best?: BestMoment[];
};

// One chip per kind of extracted item, in page order.
const COUNT_CHIPS: { section: ItemSection; id: string; one: string; many: string; color: string; tip: string }[] = [
  { section: "tool", id: "tools", one: "tool", many: "tools", color: "blue", tip: "Software, services and AI models the video mentions. Jumps to the list." },
  { section: "term", id: "terms", one: "term", many: "terms", color: "orange", tip: "Jargon the video uses, explained in plain words. Jumps to the list." },
  { section: "argument", id: "takes", one: "tip & take", many: "tips & takes", color: "green", tip: "Advice the video gives and opinions it argues. Jumps to the list." },
];

// "27:14" or "1:02:05". Unlike a timestamp, a length has no leading "0:".
function formatLength(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

// "https://www.openai.com/dall-e-3" becomes "openai.com": the site alone,
// with no "www" and nothing after the domain.
function siteOf(link: string): string | null {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

// The four sections of the page, in order. Tools and terms are things with a
// name: a row has the name, its explanation, and a chip to its page.
// Tips and takes are sentences ("claims"): a row has the sentence and
// its explanation, and no link. Every row ends with the item's three tags,
// once they have been chosen (src/analysis/tags.ts).
export type SectionDef = {
  section: ItemSection;
  id: string;
  color: string;
  title: string;
  what: (noun: string) => string;
  one: string;
  many: string;
  claims: boolean;
  Icon: FC;
};


// How many times the source has been viewed, when its provider reports it.
// The figure is stored with the source and refreshed about hourly.
function viewsOf(metadata: Record<string, unknown> | null): number | null {
  const v = metadata?.viewCount;
  if (typeof v !== "number" && typeof v !== "string") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

// The creator's channel on YouTube, when the stored metadata names it.
function channelUrlOf(source: Props["source"]): string | null {
  if (source.kind !== "youtube") return null;
  const id = (source.metadata?.channel as { id?: unknown } | undefined)?.id;
  if (typeof id === "string" && /^[\w-]{10,40}$/.test(id)) return `https://www.youtube.com/channel/${id}`;
  // Until the channel's id is known, the address YouTube itself gave for it.
  const given = source.metadata?.authorUrl;
  return typeof given === "string" && /^https:\/\/www\.youtube\.com\/[^?#\s]+$/.test(given) ? given : null;
}

// "$0.44". Anything under half a cent reads "<$0.01" rather than "$0.00".
const formatCost = (usd: number): string => (usd < 0.005 ? "<$0.01" : `$${usd.toFixed(2)}`);

// The summary cut into plain text and the names it mentions, each name with
// where it leads: the page the web check verified for it, or, until there is
// one, a search for the name. A name is linked where it first appears.
function summaryParts(summary: string, mentions: SummaryLink[]): (string | { text: string; href: string })[] {
  const spots = mentions
    .map((m) => ({ at: m.text ? summary.indexOf(m.text) : -1, m }))
    .filter((spot) => spot.at >= 0)
    .sort((a, b) => a.at - b.at || b.m.text.length - a.m.text.length);
  const parts: (string | { text: string; href: string })[] = [];
  let from = 0;
  for (const { at, m } of spots) {
    if (at < from) continue; // inside the name before it
    if (at > from) parts.push(summary.slice(from, at));
    parts.push({ text: m.text, href: m.link ?? `https://www.google.com/search?q=${encodeURIComponent(m.text)}` });
    from = at + m.text.length;
  }
  if (from < summary.length) parts.push(summary.slice(from));
  return parts;
}

// 11707544 becomes "11.7M"; 999 stays "999".
const formatCount = (n: number): string => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);

// The analysis page: title, chips (who made it, with a way to subscribe; how
// long it is; how many items of each kind were extracted; what it cost to
// make), the summary with the names in it linked, the timeline, then the four
// sections. A row has the item's name and plain-words explanation, a Context
// chip for where in the video it came up, and chips for when it is mentioned
// and, for a tool or term, its site.
//
// The page can be shown while the analysis is still being made. It is built
// from parts (the chips, the summary, the timeline, each section), each of
// which can be drawn in a waiting state and carries a stamp of its content
// (data-v). While more is coming the browser asks /a/:id/live for the parts
// whose stamp has changed and puts them in place (src/client/live.ts), so
// the page fills in without ever reloading. A pill in the corner says how
// far the work has got.

export type PageData = Props;
export type PartName = "chips" | "summary" | "timeline" | "tools" | "terms" | "takes";

// A short stamp of some content: different content, different stamp.
const stamp = (text: string): string => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
// A tag as one safe word, for the row's data-tags and the filter that reads it.
const tagSlug = (tag: string): string => tag.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tag";
// What a row shows of the web check: still waiting, a link, or nothing found.
// "a": the analysis is finished, so the row has its Ask My AI box.
const rowStamp = (t: PageItem, askable: boolean): string => (t.waiting ? "w" : t.link ? "r" : "n") + (t.role ?? "") + (t.hidden ? "h" : "") + (askable ? "a" : "") + t.novice.length + t.tags.join(",");
const hiddenOf = (d: PageData, section: ItemSection): PageItem[] => (d.hiddenItems ?? []).filter((m) => m.section === section);
const rowsOf = (d: PageData, section: ItemSection): PageItem[] => d.moments.filter((m) => m.section === section);
// The frontier labs' models a video names, lab by lab and then in the order they come up.
const LAB_NAME: Record<FrontierLab, string> = { openai: "OpenAI", anthropic: "Anthropic", google: "Google" };
const modelsOf = (d: PageData, section: ItemSection): PageItem[] =>
  (d.modelItems ?? []).filter((m) => m.section === section && m.lab).sort((a, b) => FRONTIER_LABS.indexOf(a.lab!) - FRONTIER_LABS.indexOf(b.lab!) || a.seconds - b.seconds);
// A section is on the page while it has rows, or may yet get some.
const sectionShown = (d: PageData, section: ItemSection): boolean => {
  const piece = d.progress.pieces[section];
  return rowsOf(d, section).length > 0 || hiddenOf(d, section).length > 0 || modelsOf(d, section).length > 0 || piece === "wait" || piece === "working";
};
const playableOf = (d: PageData): boolean => !!d.analysis && d.analysis.status !== "failed" && d.source.kind === "youtube" && d.source.embeddable !== false;

// The stamp of every part, as the page would draw it now. "gone" marks a part that is not on the page.
export function partVersions(d: PageData): Record<PartName, string> {
  const complete = d.analysis?.status === "complete";
  const section = (s: ItemSection) =>
    sectionShown(d, s)
      ? stamp(
          `${d.progress.pieces[s]}|${playableOf(d)}|${[...rowsOf(d, s), ...hiddenOf(d, s), ...modelsOf(d, s)]
            .map((t) => t.id + rowStamp(t, d.analysis?.status === "complete"))
            .join("")}`,
        )
      : "gone";
  return {
    chips: stamp([d.source.channelName, d.source.durationSeconds, viewsOf(d.source.metadata), complete, d.counts.tool, d.counts.term, d.counts.argument, d.costUsd?.toFixed(2)].join("|")),
    summary: stamp(`${d.progress.pieces.summary}|${d.analysis?.summary ?? ""}|${d.mentions.map((m) => m.link ?? "").join("|")}`),
    timeline: d.moments.length > 0 || d.progress.live ? stamp(`${d.source.durationSeconds}|${d.moments.map((m) => m.id).join("")}`) : "gone",
    tools: section("tool"),
    terms: section("term"),
    takes: section("argument"),
  };
}

// The chips under the title.
export const Chips: FC<PageData & { v: string }> = ({ source, analysis, counts, costUsd, v }) => {
  const views = viewsOf(source.metadata);
  const channelUrl = channelUrlOf(source);
  const openTitle = source.kind === "youtube" ? "Watch the video on YouTube" : "Open the source";
  const complete = analysis?.status === "complete";
  return (
    <ul class="chips" id="live-chips" data-v={v} aria-label="About this video">
      {source.channelName && (
        // Who made it leads to their channel; joined to it, a way to subscribe to them.
        <li class="chip-pair" style="view-transition-name:chip-channel">
          <span class="chip chip-yellow" data-tip={channelUrl ? `Who made the video. Opens ${source.channelName}'s channel on YouTube.` : `Who made the video. ${openTitle}.`}>
            <a class="chip-link" href={channelUrl ?? source.url} target="_blank" rel="noopener noreferrer">
              <span class="sr-only">By </span>
              {source.channelName}
            </a>
          </span>
          {channelUrl && (
            <span class="chip chip-ink" data-tip={`Subscribe to ${source.channelName} on YouTube.`}>
              <a class="chip-link chip-sub" href={`${channelUrl}?sub_confirmation=1`} target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M6 1.5v9M1.5 6h9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
                </svg>
                Subscribe
                <span class="sr-only"> to {source.channelName}</span>
              </a>
            </span>
          )}
        </li>
      )}
      {source.durationSeconds != null && (
        <li class="chip chip-pink" style="view-transition-name:chip-length" data-tip={`How long the video is. ${openTitle}.`}>
          <a class="chip-link" href={source.url} target="_blank" rel="noopener noreferrer">
            <span class="sr-only">Length </span>
            {formatLength(source.durationSeconds)}
          </a>
        </li>
      )}
      {views != null && (
        <li class="chip chip-purple" data-tip={`${views.toLocaleString("en")} ${views === 1 ? "view" : "views"} on YouTube so far.`}>
          {formatCount(views)} {views === 1 ? "view" : "views"}
        </li>
      )}
      {/* A count appears with its first item, and goes up as more are found. */}
      {COUNT_CHIPS.filter((c) => complete || counts[c.section] > 0).map((c) => (
        <li class={`chip chip-${c.color}`} data-kind={c.section} style={`view-transition-name:chip-${c.section}`} data-tip={c.tip}>
          {/* Each count jumps to its section of the page. */}
          <a class="chip-link" href={`#${c.id}`}>
            {counts[c.section]} {counts[c.section] === 1 ? c.one : c.many}
          </a>
        </li>
      ))}
      {costUsd != null && (
        <li class="chip chip-cost" style="view-transition-name:chip-cost" data-tip="What it cost Silly Goose to produce this analysis.">
          {formatCost(costUsd)} cost
        </li>
      )}
      {complete && (
        // Opens a ready-made prompt for talking the video over with an AI assistant (see the dialog below).
        <li class="chip chip-ink" data-tip="Get a ready-made prompt, with the full transcript, for discussing this video with any AI assistant.">
          <button type="button" class="chip-link chip-sub chip-prompt" aria-haspopup="dialog">
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M1.5 2h9v6.5H6L3.5 10.5v-2h-2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            AI prompt
          </button>
        </li>
      )}
      {complete && source.kind === "youtube" && (
        // Shares the whole video with the three moments you'd point to (share.ts starts the picking).
        <li class="chip chip-ink" data-tip="Share the whole video, with the three moments you'd point to.">
          <button type="button" class="chip-link chip-sub chip-btn vs-go">
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 7.5V1.5M3.5 4L6 1.5 8.5 4M2 7v2.5a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            Share
          </button>
        </li>
      )}
    </ul>
  );
};

// The summary, or, until it is written, a few soft lines where it will be.
export const Summary: FC<PageData & { v: string }> = ({ analysis, mentions, progress, v }) => {
  if (analysis?.summary) {
    return (
      <p class="analysis-summary" id="live-summary" data-v={v}>
        {summaryParts(analysis.summary, mentions).map((part) =>
          typeof part === "string" ? (
            part
          ) : (
            <a href={part.href} target="_blank" rel="noopener noreferrer">
              {part.text}
            </a>
          ),
        )}
      </p>
    );
  }
  const coming = progress.pieces.summary === "wait" || progress.pieces.summary === "working";
  return (
    <p class={coming ? "analysis-summary is-wait" : "analysis-summary"} id="live-summary" data-v={v} hidden={!coming} aria-label={coming ? "The summary is being written" : undefined}>
      {coming && [0, 1, 2].map(() => <i></i>)}
    </p>
  );
};

// One section: its header and its rows. `linkX` is where its connector to the next section sits.
export const Section: FC<{ data: PageData; def: SectionDef; v: string; linkX?: number }> = ({ data, def, v, linkX }) => {
  const { source, progress, marks } = data;
  if (!sectionShown(data, def.section)) return null;
  // The moments are already in time order, so each section lists its entries in the order they come up.
  const rows = rowsOf(data, def.section);
  const piece = progress.pieces[def.section];
  const noun = source.kind === "youtube" ? "video" : "source";
  const playable = playableOf(data);
  const hidden = hiddenOf(data, def.section);
  const models = modelsOf(data, def.section);
  // The tags this section's rows carry most, most used first: the bar offers
  // as many of them as it has room for, each a filter on the list.
  const tally = new Map<string, number>();
  for (const t of rows) for (const tag of t.tags) tally.set(tag, (tally.get(tag) ?? 0) + 1);
  const topTags = [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 16);
  // The prompt needs a finished analysis (see chatPrompt.ts).
  const askable = data.analysis?.status === "complete";
  const row = (t: PageItem) => {
              const site = t.link ? siteOf(t.link) : null;
              const contextId = `context-${t.id}`;
              return (
                <li class={`item${def.claims ? " item-claim" : ""}${t.role === "key" ? " item-key" : t.role === "sponsor" ? " item-sponsor" : ""}`} id={itemAnchor(t.id)} data-v={rowStamp(t, askable)} data-tags={t.tags.map(tagSlug).join(" ") || undefined}>
                  <div class="item-main">
                    {/* The row's number is drawn before the name (see .item-name). */}
                    <h3 class="item-name">
                      <span class="item-title">{t.name}</span>
                      {/* A row the video is about is marked "key" in the data, for the trends and the report; it is not flagged here. */}
                      {t.role === "sponsor" && <span class="item-flag">Sponsor</span>}
                    </h3>
                    <p class="item-novice">{t.novice}</p>
                    {t.tags.length > 0 && (
                      <ul class="item-tags" aria-label="Tags">
                        {t.tags.map((tag) => (
                          <li class="tag">
                            <TagIcon />
                            {tag}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {/* Beside the text, past a hairline: boxes of one width. The
                      moment in the video; for a tool or term, its link; and a
                      strip of small switches: why it came up, and for someone
                      signed in the pin. */}
                  <div class="item-side">
                    <a class="side-box chip-time" href={momentUrl(source, t.seconds)} target="_blank" rel="noopener noreferrer" data-t={playable ? Math.floor(t.seconds) : undefined} data-item={t.id} data-tip={playable ? "Play this moment" : "Watch this moment"}>
                      <PlayIcon />
                      <span class="side-label">
                        <span class="sr-only">Watch the </span>Mention<span class="sr-only"> at</span>
                      </span>
                      <span class="side-time">{formatTime(t.seconds)}</span>
                    </a>
                    {/* Opens the AI prompt panel with a prompt about this one
                        insight, to take to an assistant (site.ts). */}
                    {askable && (
                      <button type="button" class="side-box chip-ask" data-ask={t.id} data-kind={def.one} data-tip="A ready-made prompt about this">
                        <RobotIcon />
                        <span class="side-text">Ask My AI</span>
                      </button>
                    )}
                    {def.claims ? null : site ? (
                      <a class="side-box chip-site" href={t.link!} target="_blank" rel="noopener noreferrer" data-tip="Visit the site">
                        <LinkIcon />
                        <span class="side-text">{site}</span>
                      </a>
                    ) : t.waiting ? (
                      <span class="side-box chip-wait">Finding link</span>
                    ) : (
                      // A term, or a tool with no verified site: a web search for it. (A tip or a take has neither.)
                      <a class="side-box chip-search" href={searchUrl(t)} target="_blank" rel="noopener noreferrer" data-tip="Search the web for this">
                        <SearchIcon />
                        <span class="side-text">Search Google</span>
                      </a>
                    )}
                    <div class="item-acts">
                        {/* Where in the video this came up; pressing the three dots opens the note. */}
                        {t.context && (
                          <span class="tip tip-press">
                            <button type="button" class="act-btn chip-context" aria-label="Context" aria-describedby={contextId} aria-expanded="false" data-tip="Context">
                              <DotsIcon />
                              <span class="act-word">Context</span>
                            </button>
                            <span class="pop" role="tooltip" id={contextId}>
                              <span class="pop-in">
                                <b class="pop-label">Why it came up</b>
                                {t.context}
                              </span>
                            </span>
                          </span>
                        )}
                        {/* Signed out, they are drawn the same, and a press offers an account (site.ts). */}
                        <MarkButtons id={t.id} name={t.name} pinned={marks?.pin.has(t.id) ?? false} hidden={t.hidden ?? false} tips noun={def.section === "argument" ? "tip" : def.one} share />
                      </div>
                  </div>
                </li>
              );
  };
  return (
    <section class={`block block-${def.color}`} id={def.id} data-v={v} data-state={piece} aria-labelledby={`${def.id}-heading`} style={linkX == null ? undefined : `--link-x:${linkX}%`}>
      {/* Each section opens and closes from its header, and starts closed.
          Following a link to the section or to one of its rows opens it (site.ts). */}
      <details class="block-fold">
        <summary class="block-head">
          <svg class="block-chevron" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <div class="block-title">
            <h2 id={`${def.id}-heading`}>{def.title}</h2>
            <p class="block-what">{def.what(noun)}</p>
          </div>
          {/* The count goes up as items are found; a dot beats beside it until the section is finished. */}
          <span class="block-count">
            {rows.length > 0 || piece === "done" ? rows.length : ""}
            <span class="sr-only"> {rows.length === 1 ? def.one : def.many}</span>
          </span>
          <span class="block-accent">
            <def.Icon />
          </span>
        </summary>
        <div class="block-body">
          {(models.length > 0 || hidden.length > 0 || topTags.length > 0) && (
            // Tabs across the top of the list: the list itself, the frontier
            // labs' models the video names (tools only), and what the reader
            // has hidden. A press shows that view in the list's place
            // (site.ts sets data-view on the body; site.css does the rest).
            // Between them, the section's most used tags: a press keeps only
            // the rows that carry that tag.
            <div class="views-bar" role="tablist" aria-label={`${def.title}: what to show`}>
              <button type="button" class="views-tab" role="tab" data-view="list" aria-selected="true">
                {def.title}
                <span class="views-count">{rows.length}</span>
              </button>
              {models.length > 0 && (
                <button type="button" class="views-tab" role="tab" data-view="models" aria-selected="false">
                  <ModelsMark />
                  Frontier models
                  <span class="views-count">{models.length}</span>
                </button>
              )}
              {topTags.length > 0 && (
                // One line of them: those that do not fit wrap out of sight.
                <div class="views-tags" role="group" aria-label="Filter by tag">
                  {topTags.map(([tag, n]) => (
                    <button type="button" class="views-tag" data-tag={tagSlug(tag)} aria-pressed="false">
                      {tag}
                      <span class="views-tag-n">{n}</span>
                    </button>
                  ))}
                </div>
              )}
              {hidden.length > 0 && (
                <button type="button" class="views-tab views-tab-hidden" role="tab" data-view="hidden" aria-selected="false">
                  Hidden
                  <span class="views-count">{hidden.length}</span>
                </button>
              )}
            </div>
          )}
          {models.length > 0 && (
            // One line per model: why it came up, and the moment.
            <ul class="models-list">
              {models.map((t) => (
                <li class="models-row" id={itemAnchor(t.id)}>
                  <span class="models-lab">{LAB_NAME[t.lab!]}</span>
                  <div class="models-main">
                    <span class="models-name">{t.name}</span>
                    <span class="models-why">{t.context ?? t.novice}</span>
                  </div>
                  <a class="chip-time models-at" href={momentUrl(source, t.seconds)} target="_blank" rel="noopener noreferrer" data-t={playable ? Math.floor(t.seconds) : undefined} data-item={t.id}>
                    <PlayIcon />
                    <span class="sr-only">Watch the mention at </span>
                    {formatTime(t.seconds)}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <ol class="items">
            {rows.map(row)}
          </ol>
          {/* What the reader has hidden. Each row's Hide switch is on;
              pressing it brings the row back. */}
          {hidden.length > 0 && <ol class="hidden-items">{hidden.map(row)}</ol>}
        </div>
      </details>
    </section>
  );
};

// Sharing the whole video with three moments from it (share.ts runs it).
// The Share chip (in the chip row above) starts picking: a band says what to do, every insight
// gets a tick box, and a bar at the foot of the window counts to three.
// It is always three: the bar's button works only then. Opened from a video
// share's "Swap for another" (?pick=<share>&keep=<two items>), the same
// picking saves the share's three moments instead of making a new share.
const VideoSharePicker: FC = () => (
  <div class="vs-pick">
    <div class="vs-band" hidden>
      <div>
        <p class="vs-band-h">Share the whole video, with the 3 moments you’d point to</p>
        <p class="vs-band-p">Tick three tools, terms or tips. They’ll get the full video, with these three marked.</p>
      </div>
      <button type="button" class="vs-cancel">
        Cancel
      </button>
    </div>
  </div>
);
const VideoShareBar: FC = () => (
  <div class="vs-bar" role="region" aria-label="Your picks" hidden>
    <div class="vs-bar-in">
      <span class="vs-slots" aria-hidden="true">
        <i></i>
        <i></i>
        <i></i>
      </span>
      <div class="vs-bar-words" aria-live="polite">
        <p class="vs-count">0 of 3 picked</p>
        <p class="vs-msg">Pick three moments.</p>
      </div>
      <button type="button" class="vs-make" aria-disabled="true">
        Make the share page →
      </button>
    </div>
  </div>
);

// The progress pill, in the corner opposite the television, where it stays
// in view as the page is scrolled. On top, one sentence for someone who has
// never seen the site on what is going on, with an "i" that opens a few
// sentences more. Under it, one line on what is being done now, and about
// how long is left.
// src/client/live.ts keeps it current and puts it away once everything is
// finished.
export const Pill: FC<{ progress: Progress }> = ({ progress }) => (
  <aside class="pill" id="live-pill" data-state={progress.failed ? "failed" : progress.done ? "done" : "live"} data-remaining={progress.remaining ?? undefined} aria-label="Progress">
    {!progress.failed && (
      <div class="pill-about">
        <div class="pill-lede">
          <p>Analysis in process. This page hydrates automagically.</p>
          <button type="button" class="pill-info" aria-label="More about what is happening" aria-expanded="false" aria-controls="pill-more">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <circle cx="10" cy="10" r="8.2" />
                <line x1="10" y1="9.4" x2="10" y2="14" />
                <line x1="10" y1="6.1" x2="10" y2="6.1" />
              </g>
            </svg>
          </button>
        </div>
        <p class="pill-more" id="pill-more" hidden>
          Silly Goose reads the video's transcript and pulls out its tools, terms, and tips and takes. Each one appears on this page as soon as it is found, so you can start reading right away. Then links are added to the tools and terms. It all takes a minute or two, and there is no need to refresh.
        </p>
      </div>
    )}
    <p class="pill-main">
      <i class="pill-dot" aria-hidden="true"></i>
      <span class="pill-text" aria-live="polite">
        {progress.text}
      </span>
      <span class="pill-clock" aria-hidden="true"></span>
    </p>
    {progress.failed && (
      <p class="pill-note">
        {progress.failed} <a href="/">Back to the start</a>
      </p>
    )}
  </aside>
);

export const AnalysisPage: FC<Props> = (data) => {
  const { source, analysis, moments, progress } = data;
  const title = source.title ?? "Untitled";
  const v = partVersions(data);
  // The page plays the video itself unless we know its owner does not allow
  // that. Then there is no player here, and timestamps open the video where
  // it lives instead.
  const playable = playableOf(data);
  // Where the connector under each section sits along its width: picked
  // afresh on every page load, and never close to the one before it.
  const linkAt: number[] = [];
  for (const _ of SECTIONS) {
    let x = 0;
    do x = Math.round(4 + Math.random() * 88);
    while (linkAt.length > 0 && Math.abs(x - linkAt[linkAt.length - 1]!) < 15);
    linkAt.push(x);
  }
  return (
    <SiteLayout title={title} viewer={data.viewer}>
      {/* While more is coming, data-live says where to ask for it. */}
      <article class="analysis" data-refresh={`/a/${source.publicId}/live`} data-live={progress.live ? `/a/${source.publicId}/live${data.replaying ? `?${data.replaying}` : ""}` : undefined}>
        <div class="analysis-head">
          <SourceIcon kind={source.kind} />
          <h1 class="analysis-title">{title}</h1>
        </div>
        <Chips {...data} v={v.chips} />
        {analysis?.status === "complete" && source.kind === "youtube" && <VideoSharePicker />}
        <Summary {...data} v={v.summary} />
        <Timeline source={source} moments={moments} live={progress.live} v={v.timeline} />

        {data.best && data.best.length > 0 && <BestMoments best={data.best} source={source} playable={playable} />}
        {SECTIONS.map((def, at) => (
          <Section data={data} def={def} v={v[def.id as PartName]} linkX={linkAt[at]} />
        ))}

        {(progress.live || progress.failed) && <Pill progress={progress} />}
        {data.best && data.best.length > 0 && playable && <BestViewer best={data.best} source={source} />}
        {analysis?.status === "complete" && source.kind === "youtube" && <VideoShareBar />}

        {/* The AI prompt, opened by its chip above. site.ts fetches the text
            (it carries the whole transcript) the first time this opens. */}
        {analysis && analysis.status !== "failed" && (
          <dialog class="prompt" aria-labelledby="prompt-title" data-src={`/a/${source.publicId}/prompt`}>
            <div class="prompt-head">
              <div>
                <h2 class="prompt-title" id="prompt-title">
                  Discuss This Video with AI
                </h2>
                <p class="prompt-what">A ready-made prompt with the video's details and its full transcript. Edit it if you like, then paste it into ChatGPT, Claude, Gemini or any other assistant.</p>
              </div>
              <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
                <svg viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
                </svg>
              </button>
            </div>
            <textarea class="prompt-text" aria-label="The prompt" spellcheck={false} placeholder="Putting the prompt together..."></textarea>
            <div class="prompt-foot">
              <span class="prompt-size"></span>
              {/* Opens a new chat in Claude with the prompt (site.ts): in its
                  app or in the browser, as the person chooses. */}
              <button type="button" class="prompt-copy prompt-claude" disabled>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M6 3.5H3a.5.5 0 0 0-.5.5v9a.5.5 0 0 0 .5.5h9a.5.5 0 0 0 .5-.5v-3" />
                  </g>
                </svg>
                <span class="prompt-claude-label">Open in Claude</span>
              </button>
              <button type="button" class="prompt-copy" disabled>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                    <rect class="prompt-copy-a" x="5.5" y="5.5" width="8" height="8" rx="1.2" />
                    <path class="prompt-copy-a" d="M3.5 10.5h-1v-8h8v1" />
                    <path class="prompt-copy-b" d="M3 8.5l3.5 3.5L13 5" />
                  </g>
                </svg>
                <span class="prompt-copy-label">Copy prompt</span>
              </button>
            </div>
          </dialog>
        )}

        {/* The video itself. Until it is asked for it is not loaded at all: a
            small television stands in the corner instead, showing colour bars
            in the chips' colours. Pressing it (or any Mention chip) loads the
            video, which then plays on the television's own screen; a Mention
            chip brings it to the middle of the window at that moment, with
            sound (see site.ts). Only YouTube sources have one. The "nocookie"
            host is YouTube's privacy-enhanced player. */}
        {playable && (
          <button type="button" class="tv" aria-label="Play the video" title="Play the video">
            <TvSet />
          </button>
        )}
        {playable && (
          <aside class="pip" aria-label="Video" hidden>
            {/* Two knobs on the television while it plays. The upper one, an
                arrow outwards, brings the video to the middle of the window
                at full size. */}
            <button type="button" class="pip-knob pip-full" aria-label="Watch the video large, in the middle of the window" title="Enlarge">
              <svg viewBox="0 0 12 12" aria-hidden="true">
                <path d="M9.5 9.5L3 3M2.5 8V2.5H8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            {/* The lower one: an arrow into the corner, for shrinking the set back to its small self. */}
            <button type="button" class="pip-knob pip-close" aria-label="Shrink the video back into the small TV" title="Shrink">
              <svg viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2.5 2.5l6.5 6.5M9.5 4v5.5H4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            {/* Shown while the video is brought forward: what this moment is
                about. site.ts fills it in from the row whose timestamp was
                pressed. */}
            <div class="pip-bar">
              <div class="pip-what">
                <p class="pip-head">
                  <b class="pip-name"></b>
                  <button type="button" class="pip-at chip chip-pink" title="Play again from here"></button>
                  {/* To the entry's own site, when it has one (site.ts sets where). */}
                  <a class="pip-site" target="_blank" rel="noopener noreferrer" hidden>
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M9.5 2.5h4v4M13.5 2.5L7.5 8.5" />
                        <path d="M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3" />
                      </g>
                    </svg>
                  </a>
                </p>
                <p class="pip-text"></p>
                {/* Shown when the browser would not let the page switch the sound
                    on by itself. A press on this is a press the browser accepts. */}
                <button type="button" class="pip-quiet chip chip-orange" hidden>
                  Sound is off. Turn it on
                </button>
              </div>
              <button type="button" class="pip-min" aria-label="Minimize the video" title="Minimize">
                <svg viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
                </svg>
              </button>
            </div>
            <iframe
              class="pip-frame"
              data-src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(source.externalId)}?autoplay=1&mute=1&playsinline=1&rel=0&enablejsapi=1`}
              title="The video"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              referrerpolicy="strict-origin-when-cross-origin"
            ></iframe>
            {/* Over the screen until the first picture arrives (site.ts). */}
            <div class="pip-wait" aria-hidden="true">
              <i></i>
              <span>Loading video</span>
            </div>
          </aside>
        )}
      </article>
    </SiteLayout>
  );
};

// The television: a flat drawing in the page's charcoal, with a test card of
// seven bars in the colours of the chips at the top of the page, in the same
// order. The stylesheet makes the bars flicker faintly.
const TV_BARS = ["yellow", "pink", "purple", "blue", "orange", "green", "grey"];
// It is drawn at the size it has while the video plays: the screen is then
// exactly 160 by 90, at (12, 46), and the video sits on top of it (the
// stylesheet places it; the two must agree). At rest the whole set is shown smaller.
export const TvSet: FC = () => (
  <svg class="tv-set" viewBox="0 0 232 162" aria-hidden="true">
    <defs>
      <clipPath id="tv-screen">
        <rect x="12" y="46" width="160" height="90" rx="10" />
      </clipPath>
    </defs>
    <path d="M104 37L70 9M128 37L166 6" fill="none" stroke="var(--block-head-bg)" stroke-width="4.5" stroke-linecap="round" />
    <circle cx="70" cy="9" r="6.5" fill="var(--orange)" />
    <circle cx="166" cy="6" r="6.5" fill="var(--orange)" />
    <path d="M94 38a22 11 0 0 1 44 0z" fill="var(--block-head-bg)" />
    <path d="M48 146l-11 12M184 146l11 12" fill="none" stroke="var(--block-head-bg)" stroke-width="9" stroke-linecap="round" />
    <rect x="0" y="34" width="232" height="114" rx="16" fill="var(--block-head-bg)" />
    <g clip-path="url(#tv-screen)">
      <rect class="tv-dark" x="12" y="46" width="160" height="90" fill="#000" />
      <g class="tv-bars">
        {TV_BARS.map((c, i) => (
          <rect x={12 + (i * 160) / 7} y="46" width="23.5" height="90" fill={`var(--${c})`} />
        ))}
      </g>
      <rect class="tv-glow" x="12" y="46" width="160" height="90" fill="#fff" />
      <rect class="tv-line" x="12" y="46" width="160" height="10" fill="#fff" />
    </g>
    {/* Across the bars while the set is waiting to be pressed. */}
    <text class="tv-label" text-anchor="middle">
      <tspan x="92" y="88">PLAY</tspan>
      <tspan x="92" y="116">VIDEO</tspan>
    </text>
    <g fill="none" stroke="var(--block-head-ink)" stroke-width="3.5" stroke-linecap="round" opacity="0.8">
      <circle class="tv-knob" cx="202" cy="68" r="11" />
      <path class="tv-knob" d="M202 61v7" />
      <path d="M189 121h26M189 130h26" />
    </g>
  </svg>
);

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

// Terms: an open book.
const TermsIcon: FC = () => (
  <svg class="block-icon" viewBox="0 0 32 32" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M16 9c-3-2.4-7-3-11.5-3v18c4.5 0 8.5.6 11.5 3 3-2.4 7-3 11.5-3V6C23 6 19 6.6 16 9z" />
      <line x1="16" y1="9" x2="16" y2="27" />
    </g>
  </svg>
);

// Arguments: a speech bubble.
const ArgumentsIcon: FC = () => (
  <svg class="block-icon" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M5 6h22v15H15l-6.5 5.500V21H5z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);

// Three steps: the mark of the frontier models' tab, small.
const ModelsMark: FC = () => (
  <svg class="models-mark" viewBox="0 0 32 24" aria-hidden="true">
    <path fill="currentColor" d="M0 2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2Zm11 7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2Zm11 7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2Z" />
  </svg>
);

// The small triangle on a Mention box: it plays the video from that moment.
const PlayIcon: FC = () => (
  <svg class="side-play" viewBox="0 0 10 10" aria-hidden="true">
    <path d="M2 1.2v7.6L8.6 5z" fill="currentColor" />
  </svg>
);
// A robot's head: "ask an AI assistant about this".
const RobotIcon: FC = () => (
  <svg class="chip-icon" viewBox="0 0 24 24" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="4" y="8" width="16" height="12" rx="3" />
      <path d="M12 8V4.5M2 13v3M22 13v3M9.5 16.5h5" />
      <path d="M9 12.5h.01M15 12.5h.01" stroke-width="3" />
      <circle cx="12" cy="3.5" r="1" fill="currentColor" stroke="none" />
    </g>
  </svg>
);
// Three dots: "there is more on this one" (the note on why it came up).
const DotsIcon: FC = () => (
  <svg class="chip-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" />
  </svg>
);

export const SECTIONS: SectionDef[] = [
  { section: "tool", id: "tools", color: "blue", title: "Tools", what: (n) => `The software, services and AI models mentioned in the ${n}.`, one: "tool", many: "tools", claims: false, Icon: ToolsIcon },
  { section: "term", id: "terms", color: "orange", title: "Terms", what: (n) => `The jargon used in the ${n}, explained in plain words.`, one: "term", many: "terms", claims: false, Icon: TermsIcon },
  { section: "argument", id: "takes", color: "green", title: "Tips & Takes", what: (n) => `The advice given and the opinions argued in the ${n}.`, one: "tip & take", many: "tips & takes", claims: true, Icon: ArgumentsIcon },
];

// Row icons follow the section icons: black line drawings, one stroke weight.
// Tag: a luggage label with its eyelet.
const TagIcon: FC = () => (
  <svg class="tag-icon" viewBox="0 0 24 24" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 3h8.5L21 12.5 12.5 21 3 11.5z" />
      <circle cx="7.75" cy="7.75" r="1.1" />
    </g>
  </svg>
);

// Search: a magnifying glass.
const SearchIcon: FC = () => (
  <svg class="chip-icon" viewBox="0 0 24 24" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21" />
    </g>
  </svg>
);

// Link: two joined links of a chain.
const LinkIcon: FC = () => (
  <svg class="chip-icon" viewBox="0 0 24 24" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </g>
  </svg>
);

export const NotFoundPage: FC<{ viewer?: Viewer | null }> = ({ viewer }) => (
  <SiteLayout title="Not found" viewer={viewer}>
    <article class="analysis">
      {/* The title takes its size from .analysis-head, as on a real page. */}
      <div class="analysis-head">
        <h1 class="analysis-title">Nothing here.</h1>
      </div>
    </article>
  </SiteLayout>
);
