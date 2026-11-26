import type { FC } from "hono/jsx";

// The Library has two views, one menu entry: every analysed video in full
// (/library), or one insight at a time (/shuffle). At the top of both pages,
// centred, one sentence moves between them: "Show me full videos or one
// insight at a time". The view showing is set in heavy type on a yellow
// highlight; the other is an underlined link. aria-current says which view this is.
export const LibrarySwitch: FC<{ on: "videos" | "shuffle" }> = ({ on }) => (
  <div class="lib-switch-at">
    <nav class="lib-say" aria-label="How to browse the Library">
      Show me{" "}
      <a href="/library" aria-current={on === "videos" ? "page" : undefined}>
        full videos
      </a>{" "}
      or{" "}
      <a href="/shuffle" aria-current={on === "shuffle" ? "page" : undefined}>
        one insight at a time
      </a>
    </nav>
  </div>
);
