import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { heartsOn } from "./profile.js";
import type { Edition } from "./editions.js";

// The heart on a report's Tools and Tips rows. A row is drawn from one row of a video's analysis,
// and the heart puts that insight on a reader's profile, the very heart the video's page has
// (profile.ts). So each row has to be tied to its insight:
//
//   - an issue written since the writer began to record it carries the row's id (`item`), which
//     counts only while that row is still in the video's newest finished analysis (the one its
//     page shows). If the video was analysed again, or removed, the id points at nothing: no heart;
//   - Issue 01, and any issue written before that, does not carry it: the row is found by its
//     video and its moment (the row's timestamp, rounded as the writer was given it), and for a
//     tool among the tool rows. A moment that more than one row shares is settled by the section
//     when that leaves one row, and otherwise left without a heart rather than guessed at.

export type RowItem = { id: string; publicId: string; section: string; seconds: number };
// What the report draws on one row: the insight's id and whether the reader has hearted it, or
// null for a row whose insight cannot be found, which has no heart.
export type RowHeart = { item: string; on: boolean } | null;
export type ReportHearts = { tools: RowHeart[]; tips: RowHeart[] };

type Located = { item?: string | null; publicId: string; seconds?: number | null };

// The analysis row each tool row and each tip row of an edition was drawn from, given the rows of
// the analyses the edition's videos have now.
export function matchRows(edition: Pick<Edition, "tools" | "tips">, rows: RowItem[]): { tools: (string | null)[]; tips: (string | null)[] } {
  const byId = new Set(rows.map((r) => r.id));
  const find = (x: Located, sections: string[] | null): string | null => {
    if (x.item) return byId.has(x.item) ? x.item : null;
    if (x.seconds == null) return null;
    const here = rows.filter((r) => r.publicId === x.publicId && r.seconds === Math.round(x.seconds!));
    const own = sections ? here.filter((r) => sections.includes(r.section)) : here;
    if (own.length === 1) return own[0]!.id;
    // A tip is drawn from a row of any section but is most often a point made (an "argument").
    const points = own.filter((r) => r.section === "argument");
    return !sections && points.length === 1 ? points[0]!.id : null;
  };
  return { tools: edition.tools.map((t) => find(t, ["tool"])), tips: edition.tips.map((t) => find(t, null)) };
}

// The rows of the newest finished analysis of each of some videos.
async function rowsOf(publicIds: string[]): Promise<RowItem[]> {
  if (publicIds.length === 0) return [];
  const result = await db.execute(sql`
    select s.public_id as "publicId", i.id, i.section, round(i.timestamp_seconds)::int as seconds
    from sources s
    join lateral (select x.id from analyses x where x.source_id = s.id and x.status = 'complete' order by x.created_at desc limit 1) a on true
    join analysis_items i on i.analysis_id = a.id
    where s.public_id in (${sql.join(
      publicIds.map((id) => sql`${id}`),
      sql`, `,
    )})`);
  return (result as unknown as { rows: RowItem[] }).rows;
}

// The heart on every Tools and Tips row of an edition for one reader (null signed out: every
// heart unfilled). A failure to look is not allowed to take the report down: the rows then have
// no heart, as if their insights could not be found.
export async function reportHearts(edition: Pick<Edition, "tools" | "tips">, userId: string | null): Promise<ReportHearts> {
  const none: ReportHearts = { tools: edition.tools.map(() => null), tips: edition.tips.map(() => null) };
  try {
    const publicIds = [...new Set([...edition.tools, ...edition.tips].map((x) => x.publicId))];
    const found = matchRows(edition, await rowsOf(publicIds));
    const ids = [...found.tools, ...found.tips].filter((x): x is string => x != null);
    const on = userId && ids.length ? (await heartsOn(userId, ids, null)).items : new Set<string>();
    const heart = (item: string | null): RowHeart => (item ? { item, on: on.has(item) } : null);
    return { tools: found.tools.map(heart), tips: found.tips.map(heart) };
  } catch (err) {
    console.warn("[report] hearts not looked up:", err);
    return none;
  }
}
