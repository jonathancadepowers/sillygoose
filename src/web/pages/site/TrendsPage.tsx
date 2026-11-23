import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { itemAnchor } from "./Timeline.js";
import { HideMark } from "./MarkButtons.js";
import type { Viewer } from "../../auth/session.js";
import type { TrendGroup, TrendRow, Trends } from "../../trends.js";

// Trends: what every analysed video, taken together, is talking about. Four
// ranked lists in the analysis page's own frame: tools, the frontier labs'
// models, companies, and terms. A row is a thing: its name, how many videos
// and channels bring it up, a bar for its share of the videos, and, opened,
// the videos themselves, each a link to the row about it on that video's
// page. See src/web/trends.ts for what is counted and what is left out.

const GROUPS: { key: TrendGroup; title: string; what: string; color: string }[] = [
  { key: "tools", title: "Tools", what: "The products, apps and libraries most videos bring up.", color: "blue" },
  { key: "models", title: "Models", what: "The AI models that come up most, from every maker.", color: "blue" },
  { key: "companies", title: "Companies", what: "The companies and labs talked about most.", color: "blue" },
  { key: "terms", title: "Terms", what: "The jargon that keeps coming up.", color: "orange" },
];

const tagSlug = (tag: string): string => tag.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tag";
// The tags a list's rows carry, the most used first, with how many rows each.
const tagsOf = (rows: TrendRow[]): [string, number][] => {
  const n = new Map<string, number>();
  for (const r of rows) if (r.tag) n.set(r.tag, (n.get(r.tag) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const TrendsPage: FC<{ trends: Trends; viewer?: Viewer | null }> = ({ trends, viewer }) => (
  <SiteLayout title="Trends" current="trends" viewer={viewer}>
    <article class="analysis trends">
      <div class="analysis-head">
        <TrendsIcon />
        <h1 class="analysis-title">Trends</h1>
      </div>
      {trends.videos === 0 ? (
        <p class="analysis-summary">No videos have been analysed yet.</p>
      ) : (
        <>
          <p class="analysis-summary">
            What {plural(trends.videos, "analysed video", "analysed videos")} from {plural(trends.channels, "channel", "channels")} talk about, ranked by how many different channels bring each thing up. Only what at least one video is really about is listed.
          </p>
          {GROUPS.filter((g) => trends.groups[g.key].length > 0).map((g) => (
            <section class="block trend-block" id={g.key} style={`--block-color: var(--${g.color})`}>
              <div class="trend-head">
                <h2 class="trend-title">{g.title}</h2>
                <p class="trend-what">{g.what}</p>
              </div>
              {/* A press on a tag narrows the list to it; a second press shows all again (src/client/site.ts). */}
              {tagsOf(trends.groups[g.key]).length > 1 && (
                <div class="trend-tags" role="group" aria-label="Filter by tag">
                  {tagsOf(trends.groups[g.key]).map(([tag, n]) => (
                    <button type="button" class="trend-tag" data-tag={tagSlug(tag)} aria-pressed="false">
                      {tag}
                      <span class="views-tag-n">{n}</span>
                    </button>
                  ))}
                </div>
              )}
              <ol class="trend-list">
                {trends.groups[g.key].map((r) => (
                  <Row row={r} of={trends.videos} canHide={!!viewer} />
                ))}
              </ol>
            </section>
          ))}
        </>
      )}
    </article>
  </SiteLayout>
);

// `canHide`: someone is signed in, so the row carries the hide switch (the same one, with the same
// choices for an administrator, as on an analysis page; src/client/site.ts takes the row away).
const Row: FC<{ row: TrendRow; of: number; canHide: boolean }> = ({ row, of, canHide }) => (
  <li class="trend-row" data-tag={row.tag ? tagSlug(row.tag) : undefined}>
    <details>
      <summary class="trend-sum">
        <span class="trend-name">{row.name}</span>
        <span class="trend-tagged">{row.tag && <span class="tag">{row.tag}</span>}</span>
        <span class="trend-bar" aria-hidden="true">
          <span style={`width: ${Math.max(2, Math.round((row.videos / Math.max(1, of)) * 100))}%`}></span>
        </span>
        <span class="trend-count">
          {plural(row.videos, "video", "videos")} <span class="trend-dim">· {plural(row.channels, "channel", "channels")}</span>
        </span>
        {canHide && row.in[0] && <HideMark id={row.in[0].itemId} name={row.name} hidden={false} tips />}
      </summary>
      <div class="trend-more">
        {row.link &&
          (row.link.startsWith("/") ? (
            <a class="trend-site" href={row.link}>
              Frontier Models
            </a>
          ) : (
            <a class="trend-site" href={row.link} target="_blank" rel="noopener noreferrer">
              {row.link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "")}
            </a>
          ))}
        <ul class="trend-videos">
          {row.in.map((v) => (
            <li>
              <a href={`/a/${v.publicId}#${itemAnchor(v.itemId)}`}>{v.title}</a>
              {v.channel && <span class="trend-dim"> · {v.channel}</span>}
            </li>
          ))}
        </ul>
      </div>
    </details>
  </li>
);

// A rising line of three bars.
const TrendsIcon: FC = () => (
  <svg class="analysis-icon" viewBox="0 0 32 24" role="img" aria-label="Trends">
    <path fill="currentColor" d="M2 14h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Zm11-7h6a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm11-7h6a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2Z" />
  </svg>
);
