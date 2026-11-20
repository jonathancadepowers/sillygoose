import type { FC } from "hono/jsx";
import { Goose } from "./Goose.js";

// Alignment: both corner icons are drawn in the same 32-unit box with the
// same stroke. The bars' ink starts at 1 and the question mark's ends at 31,
// so each sits the same distance from its edge of the page. The bars are as
// tall as the wordmark's capital letters (6.73 to 25.27), so they line up
// with the tops and baselines of the letters. The question mark is 19px
// tall, a little taller than that, centred on the same line, same stroke.
// Left corner: the usual three bars, which open the site's menu under them:
// the homepage, and the library of every video analysed so far (which is
// linked from nowhere else). The menu is a <details>, so it opens and closes
// without any script; site.ts adds closing it with Escape or a press
// elsewhere. `current` marks the page being shown.
// Right corner: a question mark drawn in the same line style as the bars.
// It opens a small panel about the site (the dialog below; site.ts opens it).
// Centre: SILLY [goose] GOOSE, with the goose at the horizontal centre of the page.
// The two Os of GOOSE are set as slashed zeros (see .nav-zero); the link's
// aria-label carries the real name.
const MENU: { key: "home" | "library"; href: string; label: string }[] = [
  { key: "home", href: "/", label: "Home Page" },
  { key: "library", href: "/library", label: "Analysis Library" },
];

export const Navbar: FC<{ current?: "home" | "library" }> = ({ current }) => (
  <>
    <header class="nav">
      <details class="nav-menu">
        <summary class="nav-menu-btn" aria-label="Menu">
          <svg class="nav-bars" viewBox="0 0 32 32" aria-hidden="true">
            <g stroke="currentColor" stroke-width="3" stroke-linecap="round">
              <line x1="2.5" y1="8.23" x2="29.5" y2="8.23" />
              <line x1="2.5" y1="16" x2="29.5" y2="16" />
              <line x1="2.5" y1="23.77" x2="29.5" y2="23.77" />
            </g>
          </svg>
        </summary>
        <nav class="nav-drop" aria-label="Site">
          {MENU.map((item) => (
            <a href={item.href} aria-current={item.key === current ? "page" : undefined}>
              {item.label}
            </a>
          ))}
        </nav>
      </details>
      <a class="nav-brand" href="/" aria-label="Silly Goose home">
        <span class="nav-word">Silly</span>
        <Goose class="nav-logo" />
        <span class="nav-word">
          G<span class="nav-zero">0</span>
          <span class="nav-zero">0</span>se
        </span>
      </a>
      <button class="nav-corner nav-help" type="button" aria-label="About Silly Goose" aria-haspopup="dialog">
        <svg class="nav-question" viewBox="0 0 32 32" aria-hidden="true">
          <g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17.94 12.02A5.78 5.78 0 1 1 26.61 17.03Q23.72 18.64 23.72 20.4" />
            <line x1="23.72" y1="25.76" x2="23.72" y2="25.76" />
          </g>
        </svg>
      </button>
    </header>
    {/* About the site: the same kind of panel as the AI prompt, only smaller.
        What it is, what it is for, how finished it is, and who made it. */}
    <dialog class="prompt about" aria-labelledby="about-title">
      <div class="prompt-head">
        <div>
          <h2 class="prompt-title" id="about-title">
            About Silly Goose
          </h2>
          <p class="about-stage chip chip-orange">Early research preview</p>
        </div>
        <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
          <svg viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
        </button>
      </div>
      <div class="about-body">
        <p>Silly Goose turns a YouTube video into a breakdown you can read in a few minutes. Paste a link and it pulls out the tools mentioned, the jargon explained in plain words, the opinions argued (each checked against the web), and the practical tips, every one tied to the moment it comes up in the video.</p>
        <p>The aim is to let you learn what a long technology video has to teach without watching all of it, and to jump straight to the parts that matter to you.</p>
        <p>It is in early research preview: still very experimental, and missing a lot of the features we plan to build into it.</p>
        <p>
          Created by{" "}
          <a href="https://jpowers.io" target="_blank" rel="noopener noreferrer">
            Jonathan Powers
          </a>
          . Thoughts, feedback or questions about the site? Email <a href="mailto:jp@jpowers.io">jp@jpowers.io</a>.
        </p>
      </div>
    </dialog>
  </>
);
