import type { FC } from "hono/jsx";

// The Library has two views, one menu entry: every analysed video in full
// (/library), or one insight at a time (/shuffle). This switch, at the top
// right of both pages, moves between them.
// It sits in a holder at the very top of the page, so it is in the same spot on both.
export const LibrarySwitch: FC<{ on: "videos" | "shuffle" }> = ({ on }) => (
  <div class="lib-switch-at">
    <nav class="lib-switch" aria-label="How to browse the Library">
      <a href="/library" aria-current={on === "videos" ? "page" : undefined}>
        Full Videos
      </a>
      <a href="/shuffle" aria-current={on === "shuffle" ? "page" : undefined}>
        Shuffle Insights
      </a>
    </nav>
  </div>
);
