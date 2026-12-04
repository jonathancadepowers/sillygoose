// Once, when the two-minute rule ships (src/ingest/length.ts): takes off the site every video under
// two minutes that the site found itself, with its page, its insights, and any saves, shares and
// viewing history attached to it (all of them go with the video's row). Kept: a video a person
// asked for (some run of it has a requester, recorded since 20 Nov 2026), one first analysed before
// the site began following channels (22 Nov 2026), one a report links to, and one whose length is
// not known. A removed video comes back only if someone pastes its link.
// Lists what it would remove and changes nothing, unless told --remove.
//   locally:     npx tsx src/worker/short-clearout.ts [--remove]
//   production:  node dist/worker/short-clearout.js [--remove]
import { inArray, sql } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { sources } from "../db/schema.js";
import { clearOutVerdict, MIN_VIDEO_SECONDS, type ClearOut } from "../ingest/length.js";
import { formatTime } from "../shared/timeline.js";
import { editions } from "../web/editions.js";

const remove = process.argv.includes("--remove");

// Every video page any report links to, so that none of its links stops opening.
const inReport = new Set<string>();
for (const e of await editions()) {
  for (const id of [
    ...e.corpus.map((v) => v.publicId),
    ...e.threads.flatMap((t) => [...t.videos, ...t.voices.map((v) => v.publicId)]),
    ...e.tools.map((t) => t.publicId),
    ...e.tips.map((t) => t.publicId),
    ...e.radar.map((r) => r.publicId).filter((id): id is string => !!id),
    ...[...JSON.stringify(e).matchAll(/v:([a-z0-9]+)/g)].map((m) => m[1]!),
  ])
    inReport.add(id);
}

type Row = { id: string; public_id: string; title: string | null; channel: string | null; seconds: number | null; by_person: boolean; first_analysed: Date | null };
const rows = ((await db.execute(sql`
  select s.id, s.public_id, s.title, s.channel_name as channel, s.duration_seconds as seconds,
    coalesce(bool_or(a.requester is not null), false) as by_person, min(a.created_at) as first_analysed
  from sources s left join analyses a on a.source_id = s.id
  where s.kind = 'youtube' and s.duration_seconds > 0 and s.duration_seconds < ${MIN_VIDEO_SECONDS}
  group by s.id
  order by s.duration_seconds, s.title`)) as unknown as { rows: Row[] }).rows;
const { unknown } = ((await db.execute(sql`select count(*)::int as unknown from sources where kind = 'youtube' and (duration_seconds is null or duration_seconds <= 0)`)) as unknown as { rows: { unknown: number }[] }).rows[0]!;

const line = (r: Row) => `  ${formatTime(r.seconds ?? 0).padStart(5)}  ${r.title ?? "(no title)"} | ${r.channel ?? "?"} | /a/${r.public_id}`;
const verdicts = rows.map((r) => ({ r, why: clearOutVerdict({ publicId: r.public_id, seconds: r.seconds, byPerson: r.by_person, firstAnalysed: r.first_analysed ? new Date(r.first_analysed) : null }, inReport) }));
const gone = verdicts.filter((v) => v.why === "remove").map((v) => v.r);
const kept = verdicts.filter((v) => v.why !== "remove");

console.log(`[short-clearout] ${rows.length} videos under two minutes; ${gone.length} found by the site itself, to be removed:`);
for (const r of gone) console.log(line(r));
if (kept.length) {
  console.log(`[short-clearout] kept, ${kept.length}:`);
  const reasons: Partial<Record<ClearOut, string>> = { "by a person": "a person asked for it", "before following began": "first analysed before the site followed channels", "in a report": "a report links to it" };
  for (const { r, why } of kept) console.log(`${line(r)}  (${reasons[why] ?? why})`);
}
console.log(`[short-clearout] ${unknown} videos whose length is not known are left alone`);

if (!remove) {
  console.log(`[short-clearout] dry run: nothing removed. Run again with --remove to remove the ${gone.length} listed.`);
} else if (gone.length) {
  // Its analyses, insights, transcript, saves, shares and viewing history go with it (each refers to it, on delete cascade).
  const removed = await db.delete(sources).where(inArray(sources.id, gone.map((r) => r.id))).returning({ publicId: sources.publicId });
  const done = new Set(removed.map((r) => r.publicId));
  console.log(`[short-clearout] removed ${removed.length}:`);
  for (const r of gone.filter((r) => done.has(r.public_id))) console.log(line(r));
} else console.log("[short-clearout] nothing to remove");

await pool.end();
process.exit(0);
