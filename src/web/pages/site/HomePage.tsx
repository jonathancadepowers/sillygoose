import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { Goose } from "./Goose.js";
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
export const HomePage: FC<{ viewer?: Viewer | null; channels: number; report: { videos: number; channels: number } | null; library: number }> = ({ viewer, channels, report, library }) => (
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
          <p class="hero-sub">We follow AI’s most thoughtful creators and pull out the tools, terms and tips they mention. No news, no hype: just what people are actually using and talking about. Jump right to the moment they said it. Share the best ones. Take your AI learning curve vertical.</p>
          {channels > 0 && (
            <p class="hero-meta">
              <i class="hero-dot" aria-hidden="true"></i>
              Following {channels} AI channels, checked every three hours
            </p>
          )}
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
      </header>

      <div class="home-boxes">
        <section class="hb hb-notes" aria-labelledby="hb-notes">
          <div class="hb-body">
            <p class="hb-label">Field Notes</p>
            <h2 class="hb-head" id="hb-notes">A report on AI, every two weeks.</h2>
            <p class="hb-text">
              Every other Friday we publish a report on what the AI world was focused on over the past two weeks. It’s built from every video posted in that time by the {channels > 0 ? `${channels} ` : ""}YouTube channels we follow, run by people who make videos about AI
              {report ? ` (${report.videos} videos in the latest report)` : ""}. We analyze what those creators said and pull out the tools, techniques and ideas that came up most. Every point credits the creator and links to the moment in their video where they said it.
            </p>
            <a class="hb-go" href="/report">Read the latest report →</a>
          </div>
        </section>

        <section class="hb hb-library" aria-labelledby="hb-library">
          <div class="hb-body">
            <p class="hb-label">The Library</p>
            <h2 class="hb-head" id="hb-library">Every video we’ve analyzed.</h2>
            <p class="hb-text">
              A list of YouTube videos about AI, made by other creators, that we’ve analyzed{library > 0 ? `, ${library.toLocaleString("en-US")} so far` : ""}, newest first. Each one has its own page listing the tools, terms and tips the creator talked about, every one linked to the exact moment they said it, so you can jump straight to that part of their video.
            </p>
            <a class="hb-go" href="/library">Browse the Library →</a>
          </div>
        </section>

        <section class="hb hb-own" aria-labelledby="hb-own">
          <div class="hb-body">
            <p class="hb-label">Your own video</p>
            <h2 class="hb-head" id="hb-own">Analyze any AI video yourself.</h2>
            <p class="hb-text">Paste a link to any YouTube video that talks about AI, and Silly Goose builds the same kind of page for it: the tools, terms and tips the creator talked about, each linked to the moment they said it.</p>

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
          </div>
        </section>
      </div>
    </article>
  </SiteLayout>
);
