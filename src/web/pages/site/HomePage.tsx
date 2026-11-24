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
export const HomePage: FC<{ viewer?: Viewer | null; channels: number }> = ({ viewer, channels }) => (
  <SiteLayout current="home" viewer={viewer}>
    <article class="home" data-state="idle">
      {/* The hero: what the site is for, in as few words as will carry it, and
          the goose in flight. While a pasted video is being found, only the
          goose stays, above the paste box. */}
      <header class="hero">
        <div class="hero-words">
          <h1 class="hero-head">
            <span class="hero-line">Get more out of</span> <span class="hero-line hero-hl">every AI video.</span>
          </h1>
          <p class="hero-sub">Silly Goose pulls the tools, terms and tips out of AI videos on YouTube and links each one to the moment it’s said, so you can jump straight to the parts you care about, and share them.</p>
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
            <h2 class="hb-head" id="hb-notes">The fortnight in AI, in one read.</h2>
            <p class="hb-text">Every other Friday, we gather what the AI channels covered into one read: the tools, techniques and tips worth knowing. Every point links to the moment it was said.</p>
            <a class="hb-go" href="/report">Read Field Notes →</a>
          </div>
        </section>

        <section class="hb hb-library" aria-labelledby="hb-library">
          <div class="hb-body">
            <p class="hb-label">The Library</p>
            <h2 class="hb-head" id="hb-library">Every video, mapped.</h2>
            <p class="hb-text">Each video becomes a page of its tools, jargon and claims, each linked to its moment. Jump straight to the parts you care about.</p>
            <a class="hb-go" href="/library">Browse the Library →</a>
          </div>
        </section>

        <section class="hb hb-own" aria-labelledby="hb-own">
          <div class="hb-body">
            <p class="hb-label">Your own video</p>
            <h2 class="hb-head" id="hb-own">Try it on any video.</h2>
            <p class="hb-text">Paste any YouTube link and get the same map of its tools, terms and tips, each a click from its moment.</p>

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
