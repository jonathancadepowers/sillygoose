import type { FC } from "hono/jsx";
import { SiteLayout } from "../site/SiteLayout.js";
import { Timeline } from "../site/Timeline.js";
import { TIMELINE_CASES } from "../../../shared/timeline.fixtures.js";
import { formatTime } from "../../../shared/timeline.js";

const CHIPS = [
  { section: "tool", label: "tools", color: "blue" },
  { section: "term", label: "terms", color: "orange" },
  { section: "argument", label: "arguments", color: "green" },
  { section: "tip", label: "tips", color: "grey" },
] as const;

// Dev only: the real timeline component drawn with synthetic data that the
// analysed videos do not cover. Each case sits in its own article with its
// own count chips, exactly as on an analysis page.
export const TimelineLab: FC = () => (
  <SiteLayout title="Timeline lab">
    {TIMELINE_CASES().map((c) => (
      <article class="analysis" data-case={c.key} style="padding-top:32px;padding-bottom:24px">
        <div class="analysis-head">
          <h1 class="analysis-title">{c.title}</h1>
        </div>
        <ul class="chips">
          <li class="chip chip-pink">{c.durationSeconds == null ? "length unknown" : formatTime(c.durationSeconds)}</li>
          {CHIPS.map((k) => (
            <li class={`chip chip-${k.color}`} data-kind={k.section}>
              {c.items.filter((i) => i.section === k.section).length} {k.label}
            </li>
          ))}
        </ul>
        <p class="analysis-summary">{c.note}</p>
        <Timeline
          source={{ kind: "youtube", externalId: "dQw4w9WgXcQ", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", durationSeconds: c.durationSeconds }}
          moments={c.items.map((i) => ({ id: i.id, section: i.section as "tool" | "term" | "argument" | "tip", name: i.name, seconds: i.t }))}
        />
      </article>
    ))}
  </SiteLayout>
);
