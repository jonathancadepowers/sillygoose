import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { Goose } from "./Goose.js";
import { TvSet } from "./AnalysisPage.js";

// The homepage: nothing but the goose and, under it, one box to paste a
// YouTube link into. No navbar. The box is drawn like a section header on an
// analysis page: a charcoal bar closed off at its right end by a block of
// accent colour, which here is the button that sends the link.
//
// Sending a link does not leave the page. The same screen changes shape
// (src/client/home.ts drives it; everything it needs is already in the markup
// here, out of sight):
//   - the box becomes the status line: what is being done now, and for how long
//   - four steps under it tick off as the work passes them
//   - the page's own header assembles under that as facts come in: the
//     video's title, then its chips, exactly as the analysis page shows them
//   - below, a short lesson on the site, one idea at a time
// When the work is done the goose flies up into the navbar, the title and
// chips slide to their places, and the analysis page is there.
// Without JavaScript the form simply posts and the server redirects.

const STEPS = ["Find video", "Read transcript", "Extract insights", "Check facts"];

// One idea per card, in the order a new reader needs them.
const LESSONS: { head: string; text: string; art: "kinds" | "timeline" | "section" | "mention" | "context" | "verdict" | "tv" }[] = [
  { art: "kinds", head: "What is Silly Goose?", text: "It watches a video for you and pulls out what is worth knowing: the tools, terms, takes and tips." },
  { art: "timeline", head: "Start with the timeline", text: "Every ring is one insight, placed where it comes up in the video. Click a ring to jump to it." },
  { art: "section", head: "Four sections", text: "Tools, Terms, Takes and Tips. Each one opens to a list, explained in plain words." },
  { art: "mention", head: "Jump to the moment", text: "Press a Mention chip and the video plays from just before that moment." },
  { art: "context", head: "See why it came up", text: "Each insight has a Context chip. Point at it to see what was being discussed at that moment." },
  { art: "verdict", head: "Takes are fact checked", text: "Each take and tip is checked against the web. Point at its verdict to see why." },
  { art: "tv", head: "The little TV", text: "It waits in the corner. Press it to watch the video without leaving the page." },
];

export const HomePage: FC = () => (
  <SiteLayout bare>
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

      <ol class="steps" aria-label="Progress">
        {STEPS.map((label) => (
          <li class="step">
            <i class="step-dot" aria-hidden="true"></i>
            {label}
          </li>
        ))}
      </ol>

      {/* The analysis page's header, assembling as its facts arrive. */}
      <div class="found">
        <h1 class="found-title"></h1>
        <ul class="chips found-chips" aria-label="About this video"></ul>
        <a class="found-skip" hidden>
          Open it now
        </a>
      </div>

      <section class="learn" aria-label="How Silly Goose works">
        <p class="learn-label">
          While you wait <span class="learn-count"></span>
        </p>
        <div class="learn-stage">
          {LESSONS.map((l) => (
            <div class="lesson">
              <div class="lesson-art">
                <LessonArt kind={l.art} />
              </div>
              <h2 class="lesson-head">{l.head}</h2>
              <p class="lesson-text">{l.text}</p>
            </div>
          ))}
        </div>
        <div class="learn-dots">
          {LESSONS.map((l, i) => (
            <button type="button" class="learn-dot" aria-label={`${i + 1} of ${LESSONS.length}: ${l.head}`}></button>
          ))}
        </div>
      </section>
    </article>
  </SiteLayout>
);

// A small drawing for each lesson, made from the analysis page's own parts.
const LessonArt: FC<{ kind: (typeof LESSONS)[number]["art"] }> = ({ kind }) => {
  if (kind === "kinds")
    return (
      <span class="art-row">
        <span class="chip chip-blue">Tools</span>
        <span class="chip chip-orange">Terms</span>
        <span class="chip chip-green">Takes</span>
        <span class="chip chip-grey">Tips</span>
      </span>
    );
  if (kind === "timeline")
    return (
      <svg class="art-timeline" viewBox="0 0 220 50" aria-hidden="true">
        <g fill="none" stroke-width="2.5">
          <path d="M14 45a22 22 0 0 1 44 0" stroke="var(--blue)" />
          <path d="M24 45a12 12 0 0 1 24 0" stroke="var(--orange)" />
          <path d="M66 45a16 16 0 0 1 32 0" stroke="var(--green)" />
          <path d="M104 45a30 30 0 0 1 60 0" stroke="var(--orange)" />
          <path d="M114 45a20 20 0 0 1 40 0" stroke="var(--blue)" />
          <path d="M124 45a10 10 0 0 1 20 0" stroke="var(--grey)" />
          <path d="M172 45a17 17 0 0 1 34 0" stroke="var(--blue)" />
        </g>
        <path d="M4 45.5h212" stroke="var(--ink)" stroke-width="1" opacity="0.5" />
      </svg>
    );
  if (kind === "section")
    return (
      <span class="art-section">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <b>Tools</b>
        <i>8</i>
        <span></span>
      </span>
    );
  if (kind === "mention")
    return (
      <span class="art-row">
        <span class="chip chip-blue art-chip">
          <span>Mention</span>
          <span>2:17</span>
        </span>
      </span>
    );
  if (kind === "context")
    return (
      <span class="art-row">
        <span class="chip art-chip art-plain">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5.5M12 7.5v.01" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          Context
        </span>
      </span>
    );
  if (kind === "verdict")
    return (
      <span class="art-row">
        <span class="chip art-chip art-plain">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 12.5l5.5 5.5L20 6.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          Supported
        </span>
      </span>
    );
  return (
    <span class="art-tv">
      <TvSet />
    </span>
  );
};
