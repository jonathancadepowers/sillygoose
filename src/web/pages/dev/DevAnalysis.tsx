import type { FC } from "hono/jsx";
import { DevLayout } from "./DevLayout.js";
import type { analyses, analysisItems, entities, sources, WebSource } from "../../../db/schema.js";
import { hms } from "../../../analysis/prompts.js";
import { addUsage, estimateCostUsd, formatUsd } from "../../../providers/llm/pricing.js";
import { config } from "../../../config.js";

type Props = {
  analysis: typeof analyses.$inferSelect;
  source: typeof sources.$inferSelect;
  items: (typeof analysisItems.$inferSelect)[];
  entityMap: Map<string, typeof entities.$inferSelect>;
};

const SECTIONS = [
  { key: "tool", title: "Tools, platforms, and models" },
  { key: "term", title: "Technical terms" },
  { key: "argument", title: "Key arguments and opinions" },
  { key: "tip", title: "Tips, tricks, and guidance" },
] as const;

export const DevAnalysis: FC<Props> = ({ analysis, source, items, entityMap }) => {
  const running = analysis.status !== "complete" && analysis.status !== "failed";
  const enriching = analysis.status === "complete" && (analysis.enrichmentStatus === "pending" || analysis.enrichmentStatus === "running");
  const videoUrl = (t: number) => `https://www.youtube.com/watch?v=${source.externalId}&t=${Math.floor(t)}s`;
  const usage = analysis.usage ?? {};
  const eUsage = analysis.enrichmentUsage ?? {};
  const enrichModel = config.ENRICHMENT_MODEL || analysis.model;
  const cost1 = estimateCostUsd(analysis.model, usage);
  const cost2 = eUsage.totalTokens ? estimateCostUsd(enrichModel, eUsage) : 0;
  const total = cost1 == null || cost2 == null ? null : cost1 + cost2;
  const sumUsage = addUsage(usage, eUsage);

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
        {" · enrichment: "}
        <b id="estatus">{analysis.enrichmentStatus}</b>
        {analysis.model ? ` · model: ${analysis.model}` : ""}
        {sumUsage.totalTokens ? ` · tokens: ${sumUsage.inputTokens} in / ${sumUsage.outputTokens} out` : ""}
        {sumUsage.searchQueries ? ` · searches: ${sumUsage.searchQueries}` : ""}
        {sumUsage.totalTokens ? ` · est. cost: ${total == null ? "unknown model price" : formatUsd(total)}` : ""}
        {cost1 != null && cost2 ? ` (pass 1 ${formatUsd(cost1)} + pass 2 ${formatUsd(cost2)})` : ""}
        {" · "}
        <a href={`/api/analyses/${analysis.id}`}>json</a>
        {" · "}
        <a href={`/a/${source.publicId}`}>real page</a>
      </p>
      {analysis.error && <p class="err">{analysis.error}</p>}
      {analysis.enrichmentError && <p class="err">enrichment: {analysis.enrichmentError}</p>}
      {(running || enriching) && (
        <p class="muted">
          {running ? "Working. " : "Breakdown ready; looking up links, standing, and assessments on the web. "}
          This page refreshes itself when the next stage finishes.
          <script
            dangerouslySetInnerHTML={{
              __html: `(()=>{const s0='${analysis.status}',e0='${analysis.enrichmentStatus}';setInterval(async()=>{const r=await fetch('/api/analyses/${analysis.id}');const j=await r.json();document.getElementById('status').textContent=j.status;document.getElementById('estatus').textContent=j.enrichmentStatus;if(j.status!==s0&&(j.status==='complete'||j.status==='failed'))location.reload();if(j.status==='complete'&&j.enrichmentStatus!==e0&&(j.enrichmentStatus==='complete'||j.enrichmentStatus==='failed'))location.reload();},3000);})();`,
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
                {rows.map((it) => {
                  const ent = it.entityId ? entityMap.get(it.entityId) : undefined;
                  return (
                    <details>
                      <summary>
                        <a class="mono ts" href={videoUrl(it.timestampSeconds)} target="_blank" rel="noreferrer">
                          {hms(it.timestampSeconds)}
                        </a>{" "}
                        <b>{it.name}</b>
                        {it.speaker ? <span class="muted"> — {it.speaker}</span> : null}
                        {ent?.standing ? <span class="mono muted"> · {ent.standing}</span> : null}
                        {it.assessmentVerdict ? <span class="mono muted"> · {it.assessmentVerdict}</span> : null}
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
                        {(s.key === "tool" || s.key === "term") && (
                          <>
                            <dt>Link</dt>
                            <dd class="added">
                              {ent?.link ? (
                                <>
                                  <a href={ent.link} target="_blank" rel="noreferrer">{ent.link}</a>
                                  <span class="muted mono"> ({ent.linkKind})</span>
                                </>
                              ) : ent?.enrichedAt ? (
                                <span class="muted">no verified link found</span>
                              ) : (
                                <span class="muted">pending enrichment</span>
                              )}
                            </dd>
                            <dt>Standing</dt>
                            <dd class="added">
                              {ent?.enrichedAt ? (
                                <>
                                  <b>{ent.standing}</b> — {ent.standingReason}
                                  {ent.name !== it.name && <div class="muted mono">canonical name: {ent.name}</div>}
                                  <Sources sources={ent.sources ?? []} />
                                  <div class="muted mono">checked {ent.enrichedAt.toISOString().slice(0, 10)}</div>
                                </>
                              ) : ent?.enrichmentError ? (
                                <span class="err">lookup failed: {ent.enrichmentError}</span>
                              ) : (
                                <span class="muted">pending enrichment</span>
                              )}
                            </dd>
                          </>
                        )}
                        {(s.key === "argument" || s.key === "tip") && (
                          <>
                            <dt>Assessment</dt>
                            <dd class="added">
                              {it.enrichedAt ? (
                                <>
                                  <b>{it.assessmentVerdict}</b> — {it.assessment}
                                  <Sources sources={it.assessmentSources ?? []} />
                                </>
                              ) : (
                                <span class="muted">pending enrichment</span>
                              )}
                            </dd>
                          </>
                        )}
                      </dl>
                    </details>
                  );
                })}
              </section>
            );
          })}
          <details>
            <summary class="muted">Raw extraction JSON</summary>
            <pre class="mono" style="white-space: pre-wrap">{JSON.stringify(analysis.rawExtraction, null, 2)}</pre>
          </details>
        </>
      )}
      <p style="display:flex;gap:8px">
        <form method="post" action="/analyze">
          <input type="hidden" name="url" value={source.externalId} />
          <input type="hidden" name="force" value="1" />
          <button type="submit">Re-run analysis</button>
        </form>
        {analysis.status === "complete" && (
          <form method="post" action={`/analyses/${analysis.id}/enrich`}>
            <button type="submit" disabled={enriching}>Re-run enrichment</button>
          </form>
        )}
      </p>
    </DevLayout>
  );
};

const Sources: FC<{ sources: WebSource[] }> = ({ sources }) => {
  if (!sources.length) return <div class="muted mono" style="margin-top:4px">no web sources: from model knowledge only, unverified</div>;
  return (
    <div class="muted mono" style="margin-top:4px">
      sources:{" "}
      {sources.map((s, i) => (
        <>
          {i > 0 ? ", " : ""}
          <a href={s.url} target="_blank" rel="noreferrer" title={s.url}>
            {s.title || hostOf(s.url)}
          </a>
        </>
      ))}
    </div>
  );
};

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
