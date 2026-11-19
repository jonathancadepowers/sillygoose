import type { FC } from "hono/jsx";
import { Goose } from "./Goose.js";

// Alignment: both corner icons are drawn in the same 32-unit box with the
// same stroke. The bars' ink starts at 1 and the question mark's ends at 31,
// so each sits the same distance from its edge of the page. The bars are as
// tall as the wordmark's capital letters (6.73 to 25.27), so they line up
// with the tops and baselines of the letters. The question mark is 19px
// tall, a little taller than that, centred on the same line, same stroke.
// Left corner: the menu button, the usual three bars. It will open a
// dropdown of navigation items; for now it is only the button.
// Right corner: a question mark drawn in the same line style as the bars.
// A button, not wired to anything yet.
// Centre: SILLY [goose] GOOSE, with the goose at the horizontal centre of the page.
// The two Os of GOOSE are set as slashed zeros (see .nav-zero); the link's
// aria-label carries the real name.
export const Navbar: FC = () => (
  <header class="nav">
    <button class="nav-corner nav-menu" type="button" aria-label="Menu" aria-haspopup="true" aria-expanded="false">
      <svg class="nav-bars" viewBox="0 0 32 32" aria-hidden="true">
        <g stroke="currentColor" stroke-width="3" stroke-linecap="round">
          <line x1="2.5" y1="8.23" x2="29.5" y2="8.23" />
          <line x1="2.5" y1="16" x2="29.5" y2="16" />
          <line x1="2.5" y1="23.77" x2="29.5" y2="23.77" />
        </g>
      </svg>
    </button>
    <a class="nav-brand" href="/" aria-label="Silly Goose home">
      <span class="nav-word">Silly</span>
      <Goose class="nav-logo" />
      <span class="nav-word">
        G<span class="nav-zero">0</span>
        <span class="nav-zero">0</span>se
      </span>
    </a>
    <button class="nav-corner nav-help" type="button" aria-label="Help">
      <svg class="nav-question" viewBox="0 0 32 32" aria-hidden="true">
        <g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
          <path d="M17.94 12.02A5.78 5.78 0 1 1 26.61 17.03Q23.72 18.64 23.72 20.4" />
          <line x1="23.72" y1="25.76" x2="23.72" y2="25.76" />
        </g>
      </svg>
    </button>
  </header>
);
