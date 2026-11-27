import type { FC } from "hono/jsx";
import { LibrarySwitch } from "./LibrarySwitch.js";
import { SiteLayout } from "./SiteLayout.js";
import type { Viewer } from "../../auth/session.js";
import { LEAD_SECONDS, type ShuffleCard, type ShufflePrefs } from "../../shuffle.js";
import { postedAgo } from "../../../shared/ago.js";

// Shuffle: one insight at a time, like Shorts (Direction B on the design
// canvas). A centred column: Previous, the creator, the video from ten
// seconds before the moment with a countdown, the insight, then Next. To the
// right, the card's own actions. The browser script (src/client/shuffle.ts)
// swaps cards in place, keeps the next one loading, and keeps the address
// in step, so every card has its own page too.

const PATHS = {
  muted: "M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6",
  loud: "M4 9h4l5-4v14l-5-4H4zM17 8.5a5 5 0 0 1 0 7M19.5 6a8.5 8.5 0 0 1 0 12",
  pin: "M9 4h6l-1 6 3 3H7l3-3zM12 13v7",
  heart: "M12 20.5s-8-4.8-8-10.4A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 8 2.7c0 5.6-8 10.4-8 10.4z",
  share: "M12 15V4M7.5 8.5L12 4l4.5 4.5M5 13v7h14v-7",
  open: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  moment: "M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  filter: "M4 6h16M7 12h10M10 18h4",
};

// The link mark, as on a video's page.
const LinkIcon: FC = () => (
  <svg class="sf-link-icon" viewBox="0 0 24 24" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </g>
  </svg>
);

const Icon: FC<{ d: string; size?: number; cls?: string }> = ({ d, size = 22, cls }) => (
  <svg class={cls} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter" />
  </svg>
);

const SoundIcons: FC = () => (
  <>
    <svg class="sf-ic-muted" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS.muted} fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
    </svg>
    <svg class="sf-ic-loud" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS.loud} fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
    </svg>
  </>
);

export const ShufflePage: FC<{ viewer: Viewer | null; card: ShuffleCard | null; prefs: ShufflePrefs | null; channels: number }> = ({ viewer, card, prefs, channels }) => (
  <SiteLayout title={card ? `${card.title} · Shuffle` : "Shuffle"} current="library" viewer={viewer}>
    {/* The sentence and Shuffle share the window under the navbar, the spare height spread evenly above, between and below them. */}
    <div class="sf-page">
    <LibrarySwitch on="shuffle" />
    <div class="sf" data-state={card ? "card" : "end"} data-loading="1" data-sound="off" data-named={viewer?.displayName ? "1" : undefined} data-lead={LEAD_SECONDS}>
      <script type="application/json" class="sf-data" dangerouslySetInnerHTML={{ __html: JSON.stringify({ card, prefs }).replace(/</g, "\\u003c") }} />
      <div class="sf-stage">
        <article class="sf-col">
          {/* The filters: which kinds, and how recent. Signed in, they are kept on the account. */}
          <div class="sf-filters">
            <div class="sf-kinds" role="group" aria-label="Which insights to show">
              <button type="button" class="sf-kind" data-kind="" aria-pressed="true">
                All
              </button>
              <button type="button" class="sf-kind" data-kind="tool" aria-pressed="false">
                Tools
              </button>
              <button type="button" class="sf-kind" data-kind="term" aria-pressed="false">
                Terms
              </button>
              <button type="button" class="sf-kind" data-kind="argument" aria-pressed="false">
                Tips
              </button>
            </div>
            <div class="sf-kinds sf-when" role="group" aria-label="How recent the videos are">
              <button type="button" class="sf-range" data-range="day" aria-pressed="false">
                Past Day
              </button>
              <button type="button" class="sf-range" data-range="week" aria-pressed="false">
                Past Week
              </button>
              <button type="button" class="sf-range" data-range="month" aria-pressed="false">
                Past Month
              </button>
            </div>
          </div>
          <div class="sf-top">
            {/* On a phone the filters fold into this one button, which opens them in a sheet. */}
            <button type="button" class="sf-filter-btn" aria-haspopup="dialog" aria-label="Choose which insights to show">
              <Icon d={PATHS.filter} size={16} />
              <span class="sf-filter-say">All · Any Time</span>
            </button>
            <p class="sf-credit" title={card ? `From ${card.channel ?? ""} · ${card.video ?? ""}` : undefined}>
              <span class="sf-from">From</span> <strong class="sf-channel">{card?.channel ?? ""}</strong> <span class="sf-video-title">· {card?.video ?? ""}</span>{" "}
              <span class="sf-posted">{card?.posted ? `· ${postedAgo(new Date(card.posted))}` : ""}</span>
            </p>
            <button type="button" class="sf-prev" aria-label="Previous insight" title="Previous (K)" disabled>
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" />
              </svg>
              <span class="sf-prev-word">Previous</span>
            </button>
          </div>
          <div class="sf-video">
            <div class="sf-frames" />
            <span class="sf-loading" aria-live="polite">
              <span class="sf-spin" aria-hidden="true" />
              <span class="sf-loading-text">Loading the video…</span>
            </span>
            <span class="sf-swipe-hint" aria-hidden="true" hidden>
              Swipe up for the next insight
            </span>
            {/* On a phone, paused: a plain cover with a play mark, in place of YouTube's own busy paused screen. */}
            <span class="sf-paused" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24">
                <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
              </svg>
            </span>
            {/* Over the player, so a press, a swipe or a key stays with this page: a press pauses or plays. */}
            <button type="button" class="sf-hit" aria-label="Pause or play the video" />
            <span class="sf-count" aria-live="off">
              <svg class="sf-ring" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
                <circle cx="13" cy="13" r="10" fill="none" stroke="rgba(243,240,234,0.25)" stroke-width="3" />
                <circle class="sf-ring-left" cx="13" cy="13" r="10" fill="none" stroke="#f3743a" stroke-width="3" stroke-dasharray="62.8" stroke-dashoffset="0" transform="rotate(-90 13 13)" />
              </svg>
              <svg class="sf-tick" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span class="sf-count-text">{card ? `Comes up in ${Math.round(card.seconds - card.start)}` : ""}</span>
            </span>
            <button type="button" class="sf-sound sf-sound-pill" aria-label="Turn sound on">
              <SoundIcons />
              <span class="sf-sound-word">Sound off</span>
            </button>
            <span class="sf-bar" aria-hidden="true">
              <span class="sf-bar-played" />
              <span class="sf-bar-mark" />
            </span>
          </div>
          <div class="sf-card">
            {/* The title, and the insight's link in the top right corner. */}
            <div class="sf-head">
              <h1 class="sf-title">
                <span class={`chip chip-${card?.color ?? "blue"} sf-c sf-chip`}>{card?.kind ?? ""}</span>
                <span class="sf-title-text" aria-live="polite">{card?.title ?? ""}</span>
              </h1>
              {/* On a phone the credit sits here, in the card, instead of a line of its own. */}
              <span class="sf-by">
                {card?.channel ?? ""}
                {card?.posted ? ` · ${postedAgo(new Date(card.posted))}` : ""}
              </span>
              <ul class="sf-side" aria-label="Tags and link">
                {(card?.tags ?? []).map((tag) => (
                  <li class="chip sf-c sf-tag">{tag}</li>
                ))}
                <li class="sf-link-slot" hidden={!card?.link}>
                  <a class="chip sf-c sf-link" href={card?.link?.href ?? "#"} target="_blank" rel="noopener noreferrer" title={card?.link?.hint}>
                    <LinkIcon />
                    <span class="sf-link-text">{card?.link?.label ?? ""}</span>
                  </a>
                </li>
              </ul>
            </div>
            <p class="sf-desc">{card?.description ?? ""}</p>
            <button type="button" class="sf-more-text" aria-expanded="false" hidden>
              More
            </button>
            <p class="sf-why" hidden={!card?.context}>
              <strong>Why it came up:</strong> <span class="sf-why-text">{card?.context ?? ""}</span>
            </p>
            {/* One tag, for the script to copy when the card changes. */}
            <template class="sf-tag-one">
              <li class="chip sf-c sf-tag" />
            </template>
          </div>
          {/* On a phone the card's actions sit in a bar at the bottom of the screen instead of the rail:
              Previous, Pin, Heart, Share, More (a sheet with the rest), and Next, the biggest. */}
          <div class="sf-row">
            <button type="button" class="sf-act sf-back" aria-label="Previous insight" disabled>
              <Icon d={PATHS.up} size={20} />
              <span class="sf-act-word">Back</span>
            </button>
            <button type="button" class="mark sf-act" data-mark="pin" data-item={card?.id ?? ""} aria-pressed={card?.pinned ? "true" : "false"} aria-label="Pin">
              <Icon d={PATHS.pin} size={20} />
              <span class="sf-act-word">Pin</span>
            </button>
            <button type="button" class="mark mark-heart sf-act" data-mark="heart" data-item={card?.id ?? ""} aria-pressed={card?.hearted ? "true" : "false"} aria-label="Add to your profile">
              <Icon d={PATHS.heart} size={20} />
              <span class="sf-act-word">Heart</span>
            </button>
            <button type="button" class="mark sf-act" data-mark="share" data-item={card?.id ?? ""} aria-label="Share">
              <Icon d={PATHS.share} size={20} />
              <span class="sf-act-word">Share</span>
            </button>
            <button type="button" class="sf-act sf-more" aria-haspopup="dialog" aria-label="More for this insight">
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <path d={PATHS.more} fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" />
              </svg>
              <span class="sf-act-word">More</span>
            </button>
            <button type="button" class="sf-act sf-go" aria-label="Next insight">
              <span class="sf-go-word">Next</span>
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <path d={PATHS.down} fill="none" stroke="#f3743a" stroke-width="2.8" stroke-linecap="square" />
              </svg>
            </button>
          </div>
          <button type="button" class="sf-next" aria-label="Next insight">
            Next Insight
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" fill="none" stroke="#f3743a" stroke-width="2.8" stroke-linecap="square" />
            </svg>
          </button>
        </article>
        <nav class="sf-rail" aria-label="Actions for this insight">
          <button type="button" data-word="Sound" class="sf-rail-btn sf-sound" aria-label="Turn sound on" data-tip="Sound off (M)">
            <span class="sf-disc">
              <SoundIcons />
            </span>
          </button>
          <button type="button" data-word="Moment" class="sf-rail-btn sf-moment" aria-label="Go to the moment it comes up" data-tip="Go to the moment (G)">
            <span class="sf-disc">
              <Icon d={PATHS.moment} />
            </span>
          </button>
          <button type="button" data-word="Pin" class="sf-rail-btn mark" data-mark="pin" data-item={card?.id ?? ""} aria-pressed={card?.pinned ? "true" : "false"} aria-label="Pin" data-tip="Pin (P)" data-tip-on="Pinned (P)">
            <span class="sf-disc">
              <Icon d={PATHS.pin} />
            </span>
          </button>
          {/* Puts the insight on their public profile (src/client/profile.ts does the press). */}
          <button type="button" data-word="Heart" class="sf-rail-btn mark mark-heart" data-mark="heart" data-item={card?.id ?? ""} aria-pressed={card?.hearted ? "true" : "false"} aria-label="Add to your profile" data-tip="Add to your profile (H)" data-tip-on="On your profile (H)">
            <span class="sf-disc">
              <Icon d={PATHS.heart} />
            </span>
          </button>
          <button type="button" data-word="Share" class="sf-rail-btn mark" data-mark="share" data-item={card?.id ?? ""} aria-label="Share" data-tip="Share (S)">
            <span class="sf-disc">
              <Icon d={PATHS.share} />
            </span>
          </button>
          <a data-word="Analysis" class="sf-rail-btn sf-open" href={card?.page ?? "/library"} target="_blank" rel="noopener" aria-label="Open the full analysis in a new tab" data-tip="Full analysis (A)">
            <span class="sf-disc">
              <Icon d={PATHS.open} />
            </span>
          </a>
        </nav>
      </div>
      {/* A phone's sheets: the filters (moved in from the column while open, shuffle.ts) and More. */}
      <dialog class="prompt about sf-sheet sf-filter-sheet" aria-labelledby="sf-filter-title">
        <div class="prompt-head">
          <h2 class="prompt-title" id="sf-filter-title">
            What to Show
          </h2>
          <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" />
            </svg>
          </button>
        </div>
        <div class="about-body sf-sheet-body">
          {/* On a phone the sentence above Shuffle moves in here. */}
          <LibrarySwitch on="shuffle" />
        </div>
      </dialog>
      <dialog class="prompt about sf-sheet sf-more-sheet" aria-labelledby="sf-more-title">
        <div class="prompt-head">
          <h2 class="prompt-title" id="sf-more-title">
            More for This Insight
          </h2>
          <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" />
            </svg>
          </button>
        </div>
        <div class="about-body sf-sheet-body">
          {/* The video this came from, and the insight's tags. */}
          <p class="sf-sheet-from">
            From <strong class="sf-from-channel">{card?.channel ?? ""}</strong>: <span class="sf-from-video">{card?.video ?? ""}</span>
            <span class="sf-from-tags">{card?.tags?.length ? ` · Tagged ${card.tags.join(", ")}` : ""}</span>
          </p>
          <button type="button" class="sf-sheet-row sf-back" disabled>
            <Icon d={PATHS.up} size={20} />
            Back to the previous insight
          </button>
          <button type="button" class="sf-sheet-row sf-moment">
            <Icon d={PATHS.moment} size={20} />
            Go to the moment it comes up
          </button>
          <button type="button" class="sf-sheet-row sf-back10">
            <Icon d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" size={20} />
            Back 10 seconds
          </button>
          <a class="sf-sheet-row sf-open" href={card?.page ?? "/library"}>
            <Icon d={PATHS.open} size={20} />
            Open the full analysis of the video
          </a>
          <button type="button" class="sf-sheet-row sf-copy">
            <LinkIcon />
            <span class="sf-copy-word">Copy the link to this insight</span>
          </button>
          <button type="button" class="sf-sheet-row sf-filter-open">
            <Icon d={PATHS.filter} size={20} />
            <span>
              What to show: <span class="sf-filter-now">All · Any Time</span>
            </span>
          </button>
          {/* Hide: filled in for each card (shuffle.ts), the same choices as a right-click on the video. */}
          <div class="sf-hide-slot" />
        </div>
      </dialog>
      <section class="sf-end" aria-labelledby="sf-end-title">
        <img src="/img/goose.svg" alt="" width="110" />
        <h1 id="sf-end-title">You’ve Seen Every Insight</h1>
        <p>
          That’s every <span class="sf-end-what">tool, term and tip</span> from every video here, so far. We check <span class="sf-channels">{channels}</span> AI channels for new videos every 3 hours, so there will be more soon.
        </p>
        <div class="sf-end-go">
          <a class="sf-end-library" href="/library">
            Browse the Library
          </a>
          <button type="button" class="sf-restart">
            Start Over From the Top
          </button>
          <button type="button" class="sf-all" hidden>
            Clear the Filters
          </button>
        </div>
      </section>
    </div>
    </div>
  </SiteLayout>
);
