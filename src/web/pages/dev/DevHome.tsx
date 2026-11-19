import type { FC } from "hono/jsx";
import { DevLayout } from "./DevLayout.js";
import type { analyses, sources } from "../../../db/schema.js";

type Recent = { analysis: typeof analyses.$inferSelect; source: typeof sources.$inferSelect };

export const DevHome: FC<{ recent: Recent[]; model: string }> = ({ recent, model }) => (
  <DevLayout>
    <h1>Analyze a YouTube video</h1>
    <form method="post" action="/analyze">
      <input type="text" name="url" placeholder="https://www.youtube.com/watch?v=..." autofocus required />
      <label class="muted">
        <input type="checkbox" name="force" value="1" /> Re-run even if a cached analysis exists
      </label>
      <br />
      <button type="submit">Analyze</button>
      <span class="muted mono"> model: {model}</span>
    </form>

    <h2>Recent</h2>
    {recent.length === 0 ? (
      <p class="muted">Nothing yet.</p>
    ) : (
      <ul>
        {recent.map(({ analysis, source }) => (
          <li>
            <a href={`/dev/a/${analysis.id}`}>{source.title ?? source.externalId}</a>{" "}
            <span class={`pill ${analysis.status === "complete" ? "ok" : analysis.status === "failed" ? "err" : ""}`}>{analysis.status}</span>{" "}
            <span class="muted mono">{analysis.createdAt.toISOString().slice(0, 16).replace("T", " ")}</span>
          </li>
        ))}
      </ul>
    )}
  </DevLayout>
);
