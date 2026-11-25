import type { FC } from "hono/jsx";

// The Library has two views, one menu entry: every analysed video in full
// (/library), or one insight at a time (/shuffle). Two picture tiles, the same
// width, at the top right of both pages move between them; the one showing
// has a dark border and a hard drop edge (Design: "Library view switch",
// Option 3). Each is a link; aria-current says which view this is.
// It sits in a holder at the very top of the page, so it is in the same spot on both.
export const LibrarySwitch: FC<{ on: "videos" | "shuffle" }> = ({ on }) => (
  <div class="lib-switch-at">
    <nav class="lib-tiles" aria-label="How to browse the Library">
      <a class="lib-tile" href="/library" aria-current={on === "videos" ? "page" : undefined}>
        {/* Videos: a grid of colour blocks. */}
        <span class="lt-pic lt-grid" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        <span class="lt-words">
          <span class="lt-title">Full Videos</span>
          <span class="lt-desc">Every analysis, newest first</span>
        </span>
      </a>
      <a class="lib-tile" href="/shuffle" aria-current={on === "shuffle" ? "page" : undefined}>
        {/* Shuffle: a stack of cards, the front one with a green chip. */}
        <span class="lt-pic lt-stack" aria-hidden="true">
          <i class="lt-back" />
          <i class="lt-mid" />
          <i class="lt-front" />
        </span>
        <span class="lt-words">
          <span class="lt-title">Shuffle Insights</span>
          <span class="lt-desc">One insight at a time</span>
        </span>
      </a>
    </nav>
  </div>
);
