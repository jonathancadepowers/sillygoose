import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import type { analyses, ItemSection, sources } from "../../../db/schema.js";
import type { PageItem, SummaryLink } from "../../routes/analyses.js";
import { itemAnchor, momentUrl, Timeline } from "./Timeline.js";
import { formatTime } from "../../../shared/timeline.js";

type Props = {
  source: typeof sources.$inferSelect;
  analysis: typeof analyses.$inferSelect | null;
  counts: Record<ItemSection, number>;
  moments: PageItem[];
  mentions: SummaryLink[];
  costUsd: number | null;
};

// One chip per kind of extracted item, in page order.
const COUNT_CHIPS: { section: ItemSection; one: string; many: string; color: string; tip: string }[] = [
  { section: "tool", one: "tool", many: "tools", color: "blue", tip: "Software, services and AI models the video mentions. Jumps to the list." },
  { section: "term", one: "term", many: "terms", color: "orange", tip: "Jargon the video uses, explained in plain words. Jumps to the list." },
  { section: "argument", one: "take", many: "takes", color: "green", tip: "Arguments and opinions made in the video, fact checked. Jumps to the list." },
  { section: "tip", one: "tip", many: "tips", color: "grey", tip: "Practical advice the video gives. Jumps to the list." },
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

// PLACEHOLDER. The pipeline does not produce tags yet, so these are made up
// to show what three one-word tags per tool look like. Tools we know get
// hand-picked tags; any other gets three from a pool, chosen by its name so
// they stay the same from one page load to the next.
const SAMPLE_TAGS: Record<string, [string, string, string]> = {
  "dall-e": ["image", "generative", "openai"],
  midjourney: ["image", "art", "diffusion"],
  google: ["company", "research", "search"],
  chatgpt: ["chatbot", "assistant", "llm"],
  "gpt-2": ["model", "text", "legacy"],
  "gpt-3": ["model", "text", "api"],
  python: ["language", "programming", "opensource"],
  patreon: ["membership", "creators", "funding"],
};
const TAG_POOL = ["model", "platform", "app", "api", "image", "video", "audio", "text", "agent", "coding", "search", "research", "opensource", "mobile", "creative", "productivity", "automation", "hardware"];
const TERM_TAG_POOL = ["concept", "math", "architecture", "training", "inference", "data", "language", "vectors", "probability", "layers", "memory", "tuning", "theory", "numbers", "structure", "sampling", "encoding", "output"];
function sampleTags(name: string, pool: string[] = TAG_POOL): string[] {
  const known = SAMPLE_TAGS[name.trim().toLowerCase()];
  if (known) return known;
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  // Steps of 7 through a pool of 18 never repeat within three picks.
  return [0, 1, 2].map((i) => pool[(h + i * 7) % pool.length]!);
}

// The four sections of the page, in order. Tools and terms are things with a
// name: a row has the name, its explanation, tags, and a chip to its page.
// Arguments and tips are sentences ("claims"): a row has the sentence, its
// explanation, and the web check's verdict where there is one.
type SectionDef = {
  section: ItemSection;
  id: string;
  color: string;
  title: string;
  what: (noun: string) => string;
  one: string;
  many: string;
  claims: boolean;
  tagPool?: string[];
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
  return typeof id === "string" && /^[\w-]{10,40}$/.test(id) ? `https://www.youtube.com/channel/${id}` : null;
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
// and its site or verdict.
export const AnalysisPage: FC<Props> = ({ source, analysis, counts, moments, mentions, costUsd }) => {
  const title = source.title ?? "Untitled";
  const noun = source.kind === "youtube" ? "video" : "source";
  const views = viewsOf(source.metadata);
  const channelUrl = channelUrlOf(source);
  const openTitle = source.kind === "youtube" ? "Watch the video on YouTube" : "Open the source";
  // The page plays the video itself unless we know its owner does not allow
  // that. Then there is no player here, and timestamps open the video where
  // it lives instead.
  const playable = analysis?.status === "complete" && source.kind === "youtube" && source.embeddable !== false;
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
    <SiteLayout title={title}>
      <article class="analysis">
        <div class="analysis-head">
          <SourceIcon kind={source.kind} />
          <h1 class="analysis-title">{title}</h1>
        </div>
        <ul class="chips" aria-label="About this video">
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
          {analysis?.status === "complete" &&
            COUNT_CHIPS.map((c) => (
              <li class={`chip chip-${c.color}`} data-kind={c.section} style={`view-transition-name:chip-${c.section}`} data-tip={c.tip}>
                {/* Each count jumps to its section of the page. */}
                <a class="chip-link" href={`#${c.many}`}>
                  {counts[c.section]} {counts[c.section] === 1 ? c.one : c.many}
                </a>
              </li>
            ))}
          {costUsd != null && (
            <li class="chip chip-cost" style="view-transition-name:chip-cost" data-tip="What the AI model and web searches cost to make this analysis.">
              {formatCost(costUsd)} cost
            </li>
          )}
          {analysis?.status === "complete" && (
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
        </ul>
        {analysis?.summary && (
          <p class="analysis-summary">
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
        )}
        <Timeline source={source} moments={moments} />

        {analysis?.status === "complete" &&
          SECTIONS.map((def, at) => {
            // The moments are already in time order, so each section lists its entries in the order they come up.
            const rows = moments.filter((m) => m.section === def.section);
            if (rows.length === 0) return null;
            return (
              <section class={`block block-${def.color}`} id={def.id} aria-labelledby={`${def.id}-heading`} style={`--link-x:${linkAt[at]}%`}>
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
                  <span class="block-count">
                    {rows.length}
                    <span class="sr-only"> {rows.length === 1 ? def.one : def.many}</span>
                  </span>
                  <span class="block-accent">
                    <def.Icon />
                  </span>
                </summary>
                <div class="block-body">
                  <ol class="items">
                    {rows.map((t) => {
                      const site = t.link ? siteOf(t.link) : null;
                      const verdict = def.claims ? verdictOf(t.verdict) : null;
                      const noteId = `verdict-${t.id}`;
                      const contextId = `context-${t.id}`;
                      return (
                        <li class={def.claims ? "item item-claim" : "item"} id={itemAnchor(t.id)}>
                          <div class="item-main">
                            <h3 class="item-name">{t.name}</h3>
                            <p class="item-novice">{t.novice}</p>
                            {(!def.claims || t.context) && (
                              <ul class="item-tags">
                                {/* Where in the video this came up; the note opens from the chip. */}
                                {t.context && (
                                  <li class="tip">
                                    <button type="button" class="chip chip-plain chip-context" aria-describedby={contextId}>
                                      <InfoIcon />
                                      Context
                                    </button>
                                    <span class="pop" role="tooltip" id={contextId}>
                                      <span class="pop-in">
                                        <b class="pop-label">Why it came up</b>
                                        {t.context}
                                      </span>
                                    </span>
                                  </li>
                                )}
                                {/* Placeholder tags: see sampleTags. */}
                                {!def.claims &&
                                  sampleTags(t.name, def.tagPool).map((tag) => (
                                    <li class="tag">
                                      <TagIcon />
                                      {tag}
                                    </li>
                                  ))}
                              </ul>
                            )}
                          </div>
                          <div class="item-side">
                            <div class="item-chips">
                              <a class="chip chip-plain chip-time" href={momentUrl(source, t.seconds)} target="_blank" rel="noopener noreferrer" data-t={playable ? Math.floor(t.seconds) : undefined}>
                                <span>
                                  <span class="sr-only">Watch the </span>Mention<span class="sr-only"> at</span>
                                </span>
                                <span>{formatTime(t.seconds)}</span>
                              </a>
                              {def.claims ? (
                                // What the web check made of it; the reasoning opens from the chip.
                                verdict && (
                                  <span class="tip">
                                    <button type="button" class="chip chip-plain chip-verdict" aria-describedby={t.assessment ? noteId : undefined}>
                                      <verdict.Icon />
                                      {verdict.label}
                                    </button>
                                    {t.assessment && (
                                      <span class="pop" role="tooltip" id={noteId}>
                                        <span class="pop-in">
                                          <b class="pop-label">Web check: {verdict.label}</b>
                                          {t.assessment}
                                        </span>
                                      </span>
                                    )}
                                  </span>
                                )
                              ) : site ? (
                                <a class="chip chip-plain chip-site" href={t.link!} target="_blank" rel="noopener noreferrer">
                                  <LinkIcon />
                                  {site}
                                </a>
                              ) : (
                                // No verified site for this one: offer a search for its name instead.
                                <a class="chip chip-plain chip-search" href={`https://www.google.com/search?q=${encodeURIComponent(t.name)}`} target="_blank" rel="noopener noreferrer">
                                  <SearchIcon />
                                  Search Google
                                </a>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
                </details>
              </section>
            );
          })}

        {/* The video itself, floating in the corner of the window and playing
            without sound. A timestamp chip brings it to the middle of the
            window at that moment, with sound (see site.ts); "enablejsapi" is
            what lets the page tell the player to do that. Only YouTube sources
            have one. The "nocookie" host is YouTube's privacy-enhanced player. */}
        {/* Until it is asked for, the video is not loaded at all: a small
            television stands in the corner instead, showing colour bars in the
            chips' colours. Pressing it (or any Mention chip) loads the video,
            which then plays on the television's own screen. */}
        {/* The AI prompt, opened by its chip above. site.ts fetches the text
            (it carries the whole transcript) the first time this opens. */}
        {analysis?.status === "complete" && (
          <dialog class="prompt" aria-labelledby="prompt-title" data-src={`/a/${source.publicId}/prompt`}>
            <div class="prompt-head">
              <div>
                <h2 class="prompt-title" id="prompt-title">
                  Discuss this video with AI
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
              <button type="button" class="prompt-copy" disabled>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                    <rect class="prompt-copy-a" x="5.5" y="5.5" width="8" height="8" rx="1.2" />
                    <path class="prompt-copy-a" d="M3.5 10.500h-1v-8h8v1" />
                    <path class="prompt-copy-b" d="M3 8.500l3.500 3.500L13 5" />
                  </g>
                </svg>
                <span class="prompt-copy-label">Copy prompt</span>
              </button>
            </div>
          </dialog>
        )}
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
              title="The video, playing without sound"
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

// Tips: a light bulb.
const TipsIcon: FC = () => (
  <svg class="block-icon" viewBox="0 0 32 32" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 20.500a8.5 8.5 0 1 1 8 0v3h-8z" />
      <line x1="13" y1="28.3" x2="19" y2="28.3" />
    </g>
  </svg>
);

// Verdict icons, drawn like the other chip icons.
const chipIcon = (d: string): FC => () => (
  <svg class="chip-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
const CheckIcon = chipIcon("M4 12.500l5.5 5.500L20 6.5");
const AlertIcon = chipIcon("M12 4v10M12 19.500v.01");
const OpinionIcon = chipIcon("M4 5h16v11h-8l-5 4v-4H4z");
const InfoIcon = chipIcon("M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5.5M12 7.5v.01");
const ClockIcon = chipIcon("M12 3.500a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.500V12l3 2");

// The web check's one-word verdict as a chip: its label and a matching icon.
// A verdict we have no icon for still shows, with the alert mark.
const VERDICT_ICONS: Record<string, FC> = {
  supported: CheckIcon,
  sound: CheckIcon,
  contested: AlertIcon,
  risky: AlertIcon,
  opinion: OpinionIcon,
  outdated: ClockIcon,
};
function verdictOf(verdict: string | null): { label: string; Icon: FC } | null {
  const v = verdict?.trim().toLowerCase();
  if (!v) return null;
  return { label: v.charAt(0).toUpperCase() + v.slice(1), Icon: VERDICT_ICONS[v] ?? AlertIcon };
}

const SECTIONS: SectionDef[] = [
  { section: "tool", id: "tools", color: "blue", title: "Tools", what: (n) => `The software, services and AI models mentioned in the ${n}.`, one: "tool", many: "tools", claims: false, Icon: ToolsIcon },
  { section: "term", id: "terms", color: "orange", title: "Terms", what: (n) => `The jargon used in the ${n}, explained in plain words.`, one: "term", many: "terms", claims: false, tagPool: TERM_TAG_POOL, Icon: TermsIcon },
  { section: "argument", id: "takes", color: "green", title: "Takes", what: (n) => `The arguments and opinions made in the ${n}, fact checked.`, one: "take", many: "takes", claims: true, Icon: ArgumentsIcon },
  { section: "tip", id: "tips", color: "grey", title: "Tips", what: (n) => `The practical advice given in the ${n}.`, one: "tip", many: "tips", claims: true, Icon: TipsIcon },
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
