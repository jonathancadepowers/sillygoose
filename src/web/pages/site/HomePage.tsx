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

export const HomePage: FC<{ viewer?: Viewer | null; channels: number; followed: FollowedChannel[]; report: { videos: number; channels: number } | null; library: number; latest: LatestVideo | null; thumbs: string[] }> = ({ viewer, channels, followed, report, library, latest, thumbs }) => (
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
          <Folder href="/report" label="Field Notes" color="var(--yellow)" tilt={-1.2} title="Our bi-weekly report on the state of AI.">
            <ReportPages />
          </Folder>
          <Folder href="/library" label="The Library" color="var(--blue)" tilt={0.8} title="Every video we’ve ever analyzed.">
            <span class="fp-thumbs" aria-hidden="true">
              {thumbs.slice(0, 12).map((id, i) => (
                <img src={`/thumb/${encodeURIComponent(id)}.jpg`} alt="" loading="lazy" style={`transform: rotate(${THUMB_TILTS[i % THUMB_TILTS.length]}deg)`} />
              ))}
            </span>
          </Folder>
          <Folder href="/trends" label="Trends" color="var(--purple)" tilt={-0.4} title="Trends and patterns of what is being discussed.">
            <TrendLines />
          </Folder>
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
          <input class="ask-input" id="ask-url" name="url" type="text" inputmode="url" placeholder="Paste YouTube link..." autocomplete="off" autocapitalize="off" spellcheck={false} required />
          {/* While working, the box reads out what is being done. */}
          <p class="ask-status" aria-live="polite">
            <span class="ask-stage"></span>
            <span class="ask-clock" aria-hidden="true"></span>
          </p>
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
// dot of its colour and its name, ruled paper with a margin line, a black
// arrow at the top right, the title, and a picture along the bottom. Each
// sits at a slight angle of its own. The whole folder is the link.
const Folder: FC<{ href: string; label: string; color: string; tilt: number; title: string; children: unknown }> = ({ href, label, color, tilt, title, children }) => (
  <a class="fd" href={href} style={`--fd-dot: ${color}; transform: rotate(${tilt}deg)`}>
    <span class="fd-tab">
      <i aria-hidden="true"></i>
      {label}
    </span>
    <span class="fd-paper">
      <span class="fd-title">{title}</span>
      <span class="fd-pic">{children as never}</span>
      <span class="fd-go" aria-hidden="true">
        <svg viewBox="0 0 32 32">
          <path d="M7 16h17M17 9l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square" stroke-linejoin="miter" />
        </svg>
      </span>
    </span>
  </a>
);

const THUMB_TILTS = [-2, 1.5, -1, 2, 1, -1.5, 2, -0.5, -2, 1, -1, 1.5];

// Field Notes' picture: four small report pages, each with two pages behind
// it, a label line, two headline bars (one with a yellow highlighter stroke)
// and a few lines of text, each a little different.
const PAGES = [
  { tilt: -5, lift: 0, w1: 88, w2: 60, w3: 55, hl: 1 },
  { tilt: 3, lift: 8, w1: 72, w2: 84, w3: 70, hl: 2 },
  { tilt: -2, lift: 2, w1: 94, w2: 48, w3: 40, hl: 1 },
  { tilt: 5, lift: 10, w1: 66, w2: 78, w3: 62, hl: 2 },
];
const ReportPages: FC = () => (
  <span class="fp-pages" aria-hidden="true">
    {PAGES.map((p) => (
      <span class="fp-page" style={`transform: rotate(${p.tilt}deg); margin-bottom: ${p.lift}px`}>
        <span class="fp-sheet fp-back2"></span>
        <span class="fp-sheet fp-back1"></span>
        <span class="fp-sheet fp-front">
          <i class="fp-kicker"></i>
          <i class={`fp-head${p.hl === 1 ? " fp-hl" : ""}`} style={`width: ${p.w1}%`}></i>
          <i class={`fp-head${p.hl === 2 ? " fp-hl" : ""}`} style={`width: ${p.w2}%`}></i>
          <i class="fp-line" style="width: 100%; margin-top: 4px"></i>
          <i class="fp-line" style="width: 90%"></i>
          <i class="fp-line" style="width: 95%"></i>
          <i class="fp-line" style={`width: ${p.w3}%`}></i>
        </span>
      </span>
    ))}
  </span>
);

// Trends' picture: an illustrative line chart, not real figures. Two grey
// lines wander in their own bands; a black one zigzags low, then climbs past
// both to a purple point at the top right.
const TrendLines: FC = () => (
  <svg class="fp-chart" viewBox="-2 -10 434 178" aria-hidden="true">
    <line x1="0" y1="20" x2="430" y2="20" stroke="#e2ddd2" stroke-width="1" />
    <line x1="0" y1="60" x2="430" y2="60" stroke="#e2ddd2" stroke-width="1" />
    <line x1="0" y1="100" x2="430" y2="100" stroke="#e2ddd2" stroke-width="1" />
    <line x1="0" y1="140" x2="430" y2="140" stroke="#e2ddd2" stroke-width="1" />
    <line x1="0" y1="164" x2="430" y2="164" stroke="#c9c3b7" stroke-width="1" />
    <polyline points="0,90 22,70 45,104 67,60 90,96 112,52 135,88 157,64 180,110 202,58 225,94 247,48 270,86 292,56 315,100 337,62 360,92 382,50 405,84 420,66" fill="none" stroke="#c9c3b7" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
    <polyline points="0,128 22,112 45,140 67,104 90,132 112,118 135,146 157,100 180,130 202,114 225,142 247,96 270,126 292,108 315,138 337,98 360,124 382,90 405,118 420,104" fill="none" stroke="#a39d92" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
    <polyline points="0,150 22,128 45,156 67,120 90,146 112,112 135,140 157,106 180,134 202,98 225,126 247,86 270,112 292,72 315,96 337,48 360,70 382,26 405,40 420,0" fill="none" stroke="#1c1c1c" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
    <circle cx="420" cy="0" r="6" fill="#b9a5f0" stroke="#1c1c1c" stroke-width="2" />
  </svg>
);
