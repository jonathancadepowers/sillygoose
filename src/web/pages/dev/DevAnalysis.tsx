import type { FC } from "hono/jsx";
import { DevLayout } from "./DevLayout.js";
import type { analyses, analysisItems, sources } from "../../../db/schema.js";
import { hms } from "../../../analysis/prompts.js";

type Props = {
  analysis: typeof analyses.$inferSelect;
  source: typeof sources.$inferSelect;
  items: (typeof analysisItems.$inferSelect)[];
};

const SECTIONS = [
  { key: "tool", title: "Tools, platforms, and models" },
  { key: "term", title: "Technical terms" },
  { key: "argument", title: "Key arguments and opinions" },
] as const;

export const DevAnalysis: FC<Props> = ({ analysis, source, items }) => {
  const running = analysis.status !== "complete" && analysis.status !== "failed";
  const videoUrl = (t: number) => `https://www.youtube.com/watch?v=${source.externalId}&t=${Math.floor(t)}s`;
  const usage = analysis.usage ?? {};

  return (
    <DevLayout title={source.title ?? source.externalId}>
      <h1>{source.title ?? source.externalId}</h1>
      <p class="muted">
        {source.channelName ?? "unknown channel"}
        {source.durationSeconds ? ` · ${hms(source.durationSeconds)}` : ""} ·{" "}
        <a href={source.url} target="_blank" rel="noreferrer">
          open on YouTube
        </a>
      </p>
      <p class="mono">
        status: <b id="status">{analysis.status}</b>
        {analysis.model ? ` · model: ${analysis.model}` : ""}
        {usage.totalTokens ? ` · tokens: ${usage.inputTokens} in / ${usage.outputTokens} out` : ""}
        {" · "}
        <a href={`/api/analyses/${analysis.id}`}>json</a>
      </p>
      {analysis.error && <p class="err">{analysis.error}</p>}
      {running && (
        <p class="muted">
          Working. This page refreshes itself every 3 seconds.
          <script
            dangerouslySetInnerHTML={{
              __html: `setInterval(async()=>{const r=await fetch('/api/analyses/${analysis.id}');const j=await r.json();document.getElementById('status').textContent=j.status;if(j.status==='complete'||j.status==='failed')location.reload();},3000);`,
            }}
          />
        </p>
      )}

      {analysis.status === "complete" && (
        <>
          <p>
            <b>Summary.</b> {analysis.summary}
          </p>
          <p class="muted">
            Intermediate and novice explanations are both shown below. Yellow blocks mark content the model added
            from outside the video.
          </p>
          {SECTIONS.map((s) => {
            const rows = items.filter((i) => i.section === s.key);
            return (
              <section>
                <h2>
                  {s.title} <span class="muted">({rows.length})</span>
                </h2>
                {rows.length === 0 && <p class="muted">None found.</p>}
                {rows.map((it) => (
                  <details>
                    <summary>
                      <a class="mono ts" href={videoUrl(it.timestampSeconds)} target="_blank" rel="noreferrer">
                        {hms(it.timestampSeconds)}
                      </a>{" "}
                      <b>{it.name}</b>
                      {it.speaker ? <span class="muted"> — {it.speaker}</span> : null}
                    </summary>
                    <dl>
                      <dt>Intermediate</dt>
                      <dd>{it.intermediate}</dd>
                      <dt>Novice</dt>
                      <dd>{it.novice}</dd>
                      <dt>Example</dt>
                      <dd class={it.exampleFromVideo ? "" : "added"}>
                        {it.example}
                        {!it.exampleFromVideo && <div class="muted mono">not from the video</div>}
                      </dd>
                      {s.key === "tool" && (
                        <>
                          <dt>Link</dt>
                          <dd class="added muted">{it.link ?? "pending enrichment"}</dd>
                          <dt>Standing</dt>
                          <dd class="added muted">{it.standing ?? "pending enrichment"}</dd>
                        </>
                      )}
                      {s.key === "term" && (
                        <>
                          <dt>Link</dt>
                          <dd class="added muted">{it.link ?? "pending enrichment"}</dd>
                        </>
                      )}
                      {s.key === "argument" && (
                        <>
                          <dt>Assessment</dt>
                          <dd class="added muted">{it.assessment ?? "pending enrichment"}</dd>
                        </>
                      )}
                    </dl>
                  </details>
                ))}
              </section>
            );
          })}
          <details>
            <summary class="muted">Raw extraction JSON</summary>
            <pre class="mono" style="white-space: pre-wrap">{JSON.stringify(analysis.rawExtraction, null, 2)}</pre>
          </details>
        </>
      )}
      <p>
        <form method="post" action="/analyze">
          <input type="hidden" name="url" value={source.externalId} />
          <input type="hidden" name="force" value="1" />
          <button type="submit">Re-run analysis</button>
        </form>
      </p>
    </DevLayout>
  );
};
