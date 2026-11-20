import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { Goose } from "./Goose.js";
import type { Viewer } from "../../auth/session.js";

// The homepage: under the same navbar as every other page, the goose and one
// box to paste a YouTube link into. The box is drawn like a section header on an
// analysis page: a charcoal bar closed off at its right end by a block of
// accent colour, which here is the button that sends the link.
//
// Sending a link does not leave the page at once. For the few seconds it
// takes to find the video and read its transcript, the same screen changes
// shape (src/client/home.ts drives it; what it needs is already in the
// markup here, out of sight): the box becomes a status line, and the video's
// title and first chips appear under it, exactly as the analysis page shows
// them. Then the title and chips slide to their places under the navbar,
// which stays where it is, and the analysis page is there, filling itself in.
// Without JavaScript the form simply posts and the server redirects.
export const HomePage: FC<{ viewer?: Viewer | null }> = ({ viewer }) => (
  <SiteLayout current="home" viewer={viewer}>
    <article class="home" data-state="idle">
      <Goose class="home-goose" />

      <form class="ask" method="post" action="/analyze">
        <label class="sr-only" for="ask-url">
          YouTube link
        </label>
        <input class="ask-input" id="ask-url" name="url" type="text" inputmode="url" placeholder="Paste YouTube link to get insights..." autocomplete="off" autocapitalize="off" spellcheck={false} required autofocus />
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
    </article>
  </SiteLayout>
);
