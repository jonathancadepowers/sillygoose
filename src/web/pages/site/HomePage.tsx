import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { Goose } from "./Goose.js";
import { ago } from "../../../shared/ago.js";
import type { Viewer } from "../../auth/session.js";

// The homepage, for someone who has never been here: the goose, then three
// boxes, one for each thing the site does, saying what it is for rather than
// showing any of it. Field Notes (the fortnightly report), the Library (every
// video analysed), and a box to paste a YouTube link of your own.
//
// Sending a link does not leave the page at once. For the few seconds it
// takes to find the video and read its transcript, the page changes shape
// (src/client/home.ts drives it; what it needs is already in the markup here,
// out of sight): the other two boxes fold away, the paste box takes the middle
// and becomes a status line, and the video's title and first chips appear in
// it, as the analysis page shows them. Then the analysis page opens, filling
// itself in. Without JavaScript the form simply posts and the server redirects.
export type FollowedChannel = { id: string; name: string; handle: string; videos: number };
export type LatestVideo = { publicId: string; youtubeId: string; title: string; channel: string | null; handle: string; at: Date };

export const HomePage: FC<{ viewer?: Viewer | null; channels: number; followed: FollowedChannel[]; report: { videos: number; channels: number } | null; library: number; latest: LatestVideo | null }> = ({ viewer, channels, followed, report, library, latest }) => (
  <SiteLayout current="home" viewer={viewer}>
    <article class="home" data-state="idle">
      {/* The hero: what the site is for, in as few words as will carry it, and
          the goose in flight. While a pasted video is being found, only the
          goose stays, above the paste box. */}
      <header class="hero">
        <div class="hero-words">
          <h1 class="hero-head">
            AI videos,
            <br class="hero-br" /> turned into <span class="hero-hl">actionable notes.</span>
          </h1>
          <p class="hero-sub">We follow AI’s most thoughtful YouTube creators and pull out the tools, terms and tips they mention. No news, no hype: just what people are actually using and talking about. Jump right to the moment they said it. Share the best ones. Send your AI learning curve vertical.</p>
          {/* On a phone the box to analyze a video is far below: this goes straight to it. */}
          <a class="hero-ask" href="#ask-url">
            Analyze any AI video
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M12 4v15M5.5 12.5L12 19l6.5-6.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </a>
        </div>
        <div class="hero-art" aria-hidden="true">
          <span class="hero-streaks">
            <i></i>
            <i></i>
            <i></i>
          </span>
          <span class="hero-fly">
            <Goose class="home-goose" />
          </span>
        </div>
        {/* Proof it's live: the newest video analyzed from a channel we follow,
            one click from its notes, and beside it how many channels and how often. */}
        <div class="hero-status">
          {latest && (
            <a class="hs-card" href={`/a/${latest.publicId}`} aria-label={`Analyzed ${ago(latest.at)}: ${latest.title}, from @${latest.handle}`}>
              <img class="hs-thumb" src={`/thumb/${encodeURIComponent(latest.youtubeId)}.jpg`} alt="" loading="lazy" />
              <span class="hs-words">
                <span class="hs-when">
                  <i class="hero-dot" aria-hidden="true"></i>
                  Analyzed{" "}
                  <time class="hero-ago" datetime={latest.at.toISOString()}>
                    {ago(latest.at)}
                  </time>
                </span>
                <span class="hs-from">From @{latest.handle}</span>
              </span>
            </a>
          )}
          {channels > 0 && (
            <p class="hs-text">
              {/* A hand-drawn arrow back to the card: to the left beside it, up when it sits below (a phone). */}
              {latest && (
                <>
                  <svg class="hs-arrow hs-arrow-side" viewBox="0 0 44 30" aria-hidden="true" focusable="false">
                    <path d="M42 15.5 C30 14.6, 16 15.4, 4 15" />
                    <path d="M3.5 15 L10 10.5 M3.5 15 L10.5 19.5" />
                  </svg>
                  <svg class="hs-arrow hs-arrow-up" viewBox="0 0 34 30" aria-hidden="true" focusable="false">
                    <path d="M15 28 C15.6 19, 14.6 11, 15 3" />
                    <path d="M15 2.5 L10.5 8.5 M15 2.5 L19.5 8.5" />
                  </svg>
                </>
              )}
              {latest ? "One of " : "We scan "}
              <button type="button" class="hero-channels" aria-haspopup="dialog">
                {channels} AI channels
              </button>
              {latest ? " we scan for new videos every three hours" : " for new videos every three hours"}
            </p>
          )}
        </div>
      </header>

      {/* Where to go next: three cards, each one link, and under them the box
          for a video of your own (home.ts runs it; while it works, the cards
          fold away and the box takes the middle). */}
      <div class="home-boxes">
        <nav class="hg-cards" aria-label="Explore Silly Goose">
          <Folder href="/report" label="Field Notes" color="var(--yellow)" tilt={-1.2} title="Our bi-weekly report on the state of AI." icon={<NotesIcon />} />
          <Folder href="/library" label="The Library" color="var(--blue)" tilt={0.8} title="Every video we’ve ever analyzed." icon={<LibraryIcon />} />
          <Folder href="/trends" label="Trends" color="var(--purple)" tilt={-0.4} title="Trends and patterns of what is being discussed." icon={<TrendsIcon />} />
        </nav>

        <section class="hb-own" aria-labelledby="hb-own">
          <div class="own-words">
            <label class="hb-head" id="hb-own" for="ask-url">
              Analyze any AI video
              <svg viewBox="0 0 34 22" aria-hidden="true">
                <path d="M2 11h28M21 3l9 8-9 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square" stroke-linejoin="miter" />
              </svg>
            </label>
          </div>
        <form class="ask" method="post" action="/analyze">
          <label class="sr-only" for="ask-url">
            YouTube link
          </label>
          <input class="ask-input" id="ask-url" name="url" type="text" inputmode="url" enterkeyhint="go" placeholder="Paste YouTube link..." autocomplete="off" autocapitalize="off" spellcheck={false} required />
          {/* While working, the box reads out what is being done. */}
          <p class="ask-status" aria-live="polite">
            <span class="ask-stage"></span>
            <span class="ask-clock" aria-hidden="true"></span>
          </p>
          {/* On a touch screen: fills the box from the clipboard (home.ts shows it where the browser can). */}
          <button class="ask-paste" type="button" hidden>
            Paste
          </button>
          <button class="ask-go" type="submit" aria-label="Break this video down">
            <svg class="ask-arrow" viewBox="0 0 32 32" aria-hidden="true">
              <path d="M5 16h21M18 7.5l8.5 8.5-8.5 8.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span class="ask-spin" aria-hidden="true"></span>
            <svg class="ask-check" viewBox="0 0 32 32" aria-hidden="true">
              <path d="M6 17l7 7L26 9" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </form>
        <p class="ask-error" role="alert" hidden></p>

        {/* The analysis page's header, assembling as its first facts arrive. */}
        <div class="found">
          <h1 class="found-title"></h1>
          <ul class="chips found-chips" aria-label="About this video"></ul>
        </div>
        </section>
      </div>
      <ChannelsBox followed={followed} />
    </article>
  </SiteLayout>
);

// Every channel we follow, from "26 AI channels" under the headline: each
// with a link to it, how many of its videos are on the site, and YouTube's
// own Subscribe. It ends by saying, plainly, that these creators have
// nothing to do with Silly Goose.
const ChannelsBox: FC<{ followed: FollowedChannel[] }> = ({ followed }) => (
  <dialog class="prompt about channels-box" aria-labelledby="channels-title">
    <div class="prompt-head">
      <div>
        <h2 class="prompt-title" id="channels-title">
          The {followed.length} AI Channels We Follow
        </h2>
      </div>
      <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        </svg>
      </button>
    </div>
    <div class="about-body">
      <p>Every insight on Silly Goose comes from the YouTube creators below. We check their channels every three hours and analyze each new video.</p>
      <table class="ch-table">
        <thead>
          <tr>
            <th scope="col">Channel</th>
            <th scope="col" class="ch-n">
              Videos Analyzed
            </th>
            <th scope="col" class="ch-sub">
              Subscribe
            </th>
          </tr>
        </thead>
        <tbody>
          {followed.map((c) => (
            <tr>
              <td>
                <a class="ch-name" href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noopener noreferrer">
                  {c.name}
                </a>
              </td>
              <td class="ch-n">{c.videos}</td>
              <td class="ch-sub">
                {/* YouTube's own "Subscribe to this channel?" prompt, in a new tab (as Subscribe.tsx). */}
                <a class="ch-bell" href={`https://www.youtube.com/channel/${c.id}?sub_confirmation=1`} target="_blank" rel="noopener noreferrer" aria-label={`Subscribe to ${c.name} on YouTube`} title={`Subscribe to ${c.name} on YouTube`}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20.5a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="ch-disclaimer">
        <strong>These creators aren’t involved with Silly Goose, and they don’t endorse it.</strong> We follow their public videos, credit them on everything we pull out, and link back to their channels. If you find their work useful, subscribe to them.
      </p>
    </div>
  </dialog>
);

// A card on the homepage drawn as a paper file folder: a tab on top with a
// dot of its colour and its name, ruled paper with a margin line, the title,
// and at the top right a black disc with an icon for what the card leads to.
// Each sits at a slight angle of its own. The whole folder is the link.
const Folder: FC<{ href: string; label: string; color: string; tilt: number; title: string; icon: unknown }> = ({ href, label, color, tilt, title, icon }) => (
  <a class="fd" href={href} style={`--fd-dot: ${color}; transform: rotate(${tilt}deg)`}>
    <span class="fd-tab">
      <i aria-hidden="true"></i>
      {label}
    </span>
    <span class="fd-paper">
      <span class="fd-title">{title}</span>
      <span class="fd-go" aria-hidden="true">
        {icon as never}
      </span>
    </span>
  </a>
);

const ICON = { fill: "none", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round" } as const;
// Field Notes: a written report, its pages ruled.
const NotesIcon: FC = () => (
  <svg viewBox="0 0 24 24">
    <path d="M6 3h9l4 4v14H6z" {...ICON} />
    <path d="M15 3v4h4M9 11h7M9 14.5h7M9 18h4.5" {...ICON} />
  </svg>
);
// The Library: videos, stacked.
const LibraryIcon: FC = () => (
  <svg viewBox="0 0 24 24">
    <rect x="3" y="7" width="15" height="11" rx="2" {...ICON} />
    <path d="M6 4h13a2 2 0 0 1 2 2v9" {...ICON} />
    <path d="M9 10v5l4.5-2.5z" fill="currentColor" stroke="none" />
  </svg>
);
// Trends: a line that climbs.
const TrendsIcon: FC = () => (
  <svg viewBox="0 0 24 24">
    <path d="M3 17l5.5-5.5 4 4L20 8" {...ICON} />
    <path d="M14.5 8H20v5.5" {...ICON} />
  </svg>
);
