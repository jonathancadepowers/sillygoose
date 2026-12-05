// Writing an issue of the report from a window's data (gather.ts), with a Claude model, and
// checking every video, count, link and moment it cites against that data before it is kept.
//
// The model is given the data in a compact form: each video by its public id, each row of its
// analysis by a number within the video (3 is the third row), and each tool or term by a short
// code (T12). It answers in the same terms, and the job puts in everything that can be looked up:
// a thread's channel count, each thing's count and link, the channel, video and moment behind every
// line under "What was said", every tool and every tip, the list of videos, the channels and what
// could not be included. So none of those can be wrong. What the model writes itself (the words,
// and the links inside them) is checked, and a draft that fails goes back once to be put right.
import { z } from "zod";
import { Edition, type EditionData } from "../web/editions.js";
import { segments } from "../web/editionText.js";
import type { WindowData, WindowItem, WindowVideo } from "./gather.js";

export const DEFAULT_MODEL = "claude-fable-5-2";

// ---- The data, numbered for the model ----

type Thing = { code: string; id: string; name: string; kind: "tool" | "model" | "company" | "term"; channels: number; videos: number; link: string | null };
export type Prepared = {
  data: WindowData;
  videos: Map<string, WindowVideo>; // by public id
  items: Map<string, { video: WindowVideo; item: WindowItem; n: number }>; // by "<public id>#<n>"
  things: Map<string, Thing>; // by code
  codeOf: Map<string, string>; // a thing's code, by its id
  links: Set<string>; // every outside address in the data
  counted: number; // channels with a video in the window
};

const thingKind = (i: WindowItem): Thing["kind"] => (i.section === "term" ? "term" : i.kind === "model" ? "model" : i.kind === "company" ? "company" : "tool");

export function prepare(data: WindowData): Prepared {
  const videos = new Map(data.videos.map((v) => [v.publicId, v]));
  const items: Prepared["items"] = new Map();
  for (const v of data.videos) v.items.forEach((item, i) => items.set(`${v.publicId}#${i + 1}`, { video: v, item, n: i + 1 }));
  // Each tool and term once, however many rows and videos raise it: the most channels first.
  const byThing = new Map<string, { names: Map<string, number>; kind: Thing["kind"]; channels: Set<string>; videos: Set<string>; link: string | null }>();
  for (const v of data.videos)
    for (const i of v.items) {
      if (!i.thing || (i.section !== "tool" && i.section !== "term")) continue;
      const t = byThing.get(i.thing) ?? { names: new Map(), kind: thingKind(i), channels: new Set(), videos: new Set(), link: null };
      t.names.set(i.name, (t.names.get(i.name) ?? 0) + 1);
      t.channels.add(v.channel);
      t.videos.add(v.publicId);
      t.link ??= i.link;
      byThing.set(i.thing, t);
    }
  const ordered = [...byThing.entries()].sort((a, b) => b[1].channels.size - a[1].channels.size || b[1].videos.size - a[1].videos.size);
  const things = new Map<string, Thing>();
  ordered.forEach(([id, t], i) => {
    const name = [...t.names.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    things.set(`T${i + 1}`, { code: `T${i + 1}`, id, name, kind: t.kind, channels: t.channels.size, videos: t.videos.size, link: t.link });
  });
  const links = new Set(data.videos.flatMap((v) => v.items.map((i) => i.link).filter((l): l is string => !!l)));
  const codeOf = new Map([...things.values()].map((t) => [t.id, t.code]));
  return { data, videos, items, things, codeOf, links, counted: data.channels.filter((c) => c.videos > 0).length };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// "November 20", the way the method notes must give a day of the window.
export const longDay = (iso: string): string => {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};
const isoDay = (d: Date | string): string => new Date(d).toISOString().slice(0, 10);

// The window's data as the model reads it: the facts for the method notes, every tool and term,
// then every video with its rows. A row's context (what was going on around the point) is given for
// the points made and the things a video was about, not for passing mentions, so that a full
// fortnight (Issue 01's was 200 videos) fits well inside the model's window; were it still too
// much, the contexts go altogether.
const TOO_MUCH = 2_400_000; // characters: about 650,000 tokens
export function dataText(p: Prepared, model: { id: string; name: string }): string {
  const full = dataTextWith(p, model, (i) => i.section === "argument" || i.role === "key");
  return full.length <= TOO_MUCH ? full : dataTextWith(p, model, () => false);
}
function dataTextWith(p: Prepared, model: { id: string; name: string }, context: (i: WindowItem) => boolean): string {
  const { data } = p;
  const facts = {
    window: { from: data.window.from, to: data.window.to, written: `${longDay(data.window.from)} to ${longDay(data.window.to)}`, timezone: "UTC, both days included" },
    videos: data.videos.length,
    channelsWithVideos: p.counted,
    channelsFollowed: data.channels.length,
    hoursOfVideo: Math.round(data.videos.reduce((n, v) => n + (v.durationSeconds ?? 0), 0) / 3600),
    writtenBy: model,
    channels: data.channels.map((c) => ({ name: c.name, beat: c.beat, followedFrom: isoDay(c.followedFrom), videos: c.videos })),
    notIncluded: data.missing.map((m) => ({ title: m.title, channel: m.channel, published: isoDay(m.publishedAt), why: m.why })),
  };
  const things = [...p.things.values()].map((t) => `${t.code}\t${t.name}\t${t.kind}\t${t.channels} channels\t${t.videos} videos`);
  const videos = data.videos.map((v) =>
    JSON.stringify({
      v: v.publicId,
      title: v.title,
      channel: v.channel,
      beat: v.beat,
      published: isoDay(v.publishedAt),
      minutes: v.durationSeconds == null ? null : Math.round(v.durationSeconds / 60),
      summary: v.summary,
      rows: v.items.map((i, n) => {
        const code = i.thing ? p.codeOf.get(i.thing) : undefined;
        return {
          n: n + 1,
          section: i.section,
          name: i.name,
          what: i.what,
          ...(i.context && context(i) ? { context: i.context } : {}),
          at: i.seconds,
          ...(code ? { thing: code } : {}),
          ...(i.role ? { role: i.role } : {}),
          ...(i.tag ? { tag: i.tag } : {}),
          ...(i.link ? { link: i.link } : {}),
          ...(i.hidden ? { hiddenForEveryone: true } : {}),
        };
      }),
    }),
  );
  return [`FACTS\n${JSON.stringify(facts, null, 1)}`, `TOOLS AND TERMS (code, name, kind, how many channels and videos raised it)\n${things.join("\n")}`, `VIDEOS (one a line)\n${videos.join("\n")}`].join("\n\n");
}

// ---- What the model writes ----

const Ref = z.string().regex(/^[a-z0-9]+#\d+$/, "a row is written <video id>#<row number>, like ab12cd34#7");
export const Written = z.object({
  headline: z.string().min(1),
  byline: z.string().min(1),
  lede: z.string().min(1),
  threads: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z][a-z0-9-]{1,30}$/, "a thread's id is a short lower-case word, like fable"),
        title: z.string().min(1),
        standfirst: z.string().min(1),
        videos: z.array(z.string()).min(1),
        body: z.array(z.string().min(1)).min(1),
        things: z.array(z.string()),
        voices: z.array(z.object({ claim: z.string().min(1), from: Ref })).min(1),
      }),
    )
    .min(1),
  tools: z.array(z.object({ name: z.string().min(1), what: z.string().min(1), from: Ref })),
  tips: z.array(z.object({ tip: z.string().min(1), why: z.string().min(1), from: Ref })),
  opinion: z.object({ title: z.string().min(1), body: z.array(z.string().min(1)).min(1) }).nullable(),
  radar: z.array(z.object({ title: z.string().min(1), note: z.string().min(1), video: z.string().nullable() })),
  method: z.array(z.string().min(1)).min(1),
});
export type Written = z.infer<typeof Written>;

// The model's answer, as JSON: the first "{" to the last "}", fences and all left outside.
export function readAnswer(text: string): { written: Written } | { problems: string[] } {
  const from = text.indexOf("{");
  const to = text.lastIndexOf("}");
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(from, to + 1));
  } catch {
    return { problems: ["The answer was not one JSON object."] };
  }
  const read = Written.safeParse(raw);
  if (read.success) return { written: read.data };
  return { problems: read.error.issues.slice(0, 30).map((i) => `${i.path.join(".") || "the answer"}: ${i.message}`) };
}

// ---- Checking it, and making the issue ----

const RESERVED = new Set(["radar", "review", "sources", "take", "tips", "tools"]);

// Every [words](target) in a piece of prose, checked, and turned into the form the page reads
// (a row by its number becomes the row's own id). `where` says where it is, for the problem list.
function proseOf(text: string, where: string, p: Prepared, problems: string[]): string {
  const out = text.replace(/\[([^\]]*)\]\(([^)]*)\)/g, (whole, words: string, to: string) => {
    const row = to.match(/^v:([a-z0-9]+)#item-(\d+)$/);
    if (row) {
      const hit = p.items.get(`${row[1]}#${row[2]}`);
      if (!p.videos.has(row[1]!)) problems.push(`${where}: the link "${whole}" is to a video that is not in this window's data.`);
      else if (!hit) problems.push(`${where}: the link "${whole}" is to row ${row[2]} of ${row[1]}, which has no such row.`);
      return hit ? `[${words}](v:${row[1]}#item-${hit.item.id})` : whole;
    }
    const page = to.match(/^v:([a-z0-9]+)$/);
    if (page) {
      if (!p.videos.has(page[1]!)) problems.push(`${where}: the link "${whole}" is to a video that is not in this window's data.`);
      return whole;
    }
    if (/^https:\/\//.test(to)) {
      if (!p.links.has(to)) problems.push(`${where}: the link "${whole}" is not an address found in the data. Link only to a video here, a row of one, or an address a row gives.`);
      return whole;
    }
    problems.push(`${where}: "${whole}" is not a link this page can follow. Write [words](v:<video id>), [words](v:<video id>#item-<row number>) or [words](https://<an address from the data>).`);
    return whole;
  });
  if (!words(out)) problems.push(`${where}: it is empty.`);
  // What is left over once the links and bold are taken out must be plain words.
  for (const s of segments(out)) if (!s.href && /\]\(|\*\*|\[[^\]]*\]\(/.test(s.t)) problems.push(`${where}: some markup is broken near "${s.t.slice(0, 60)}".`);
  return out;
}
const words = (s: string): boolean => s.trim().length > 0;

export type Assembled = { edition: Omit<EditionData, "slug" | "status" | "number"> | null; problems: string[] };

export function assemble(w: Written, p: Prepared, model: { id: string; name: string }): Assembled {
  const problems: string[] = [];
  const prose = (text: string, where: string) => proseOf(text, where, p, problems);
  const row = (ref: string, where: string) => {
    const hit = p.items.get(ref);
    if (!hit) problems.push(`${where}: "${ref}" is not a row of a video in this window (a row is <video id>#<row number>).`);
    return hit ?? null;
  };

  const ids = new Set<string>();
  const threads = w.threads.map((t, ti) => {
    const at = `threads[${ti}] (${t.id})`;
    if (ids.has(t.id)) problems.push(`${at}: the id "${t.id}" is used by another thread.`);
    if (RESERVED.has(t.id)) problems.push(`${at}: "${t.id}" is taken by another part of the page; choose another id.`);
    ids.add(t.id);
    const videos = [...new Set(t.videos)];
    if (videos.length !== t.videos.length) problems.push(`${at}: a video is listed twice in "videos".`);
    for (const v of videos) if (!p.videos.has(v)) problems.push(`${at}: "${v}" in "videos" is not a video in this window.`);
    const known = videos.filter((v) => p.videos.has(v));
    const things = t.things.flatMap((code) => {
      const thing = p.things.get(code);
      if (!thing) problems.push(`${at}: "${code}" in "things" is not a tool or term code from the data.`);
      return thing ? [{ name: thing.name, kind: thing.kind, channels: thing.channels, link: thing.link }] : [];
    });
    const voices = t.voices.flatMap((v, vi) => {
      const hit = row(v.from, `${at}.voices[${vi}]`);
      if (hit && !videos.includes(hit.video.publicId)) problems.push(`${at}.voices[${vi}]: ${v.from} is from a video that is not in this thread's "videos".`);
      return hit ? [{ claim: prose(v.claim, `${at}.voices[${vi}].claim`), channel: hit.video.channel, publicId: hit.video.publicId, youtubeId: hit.video.youtubeId, seconds: hit.item.seconds }] : [];
    });
    return {
      id: t.id,
      title: prose(t.title, `${at}.title`),
      standfirst: prose(t.standfirst, `${at}.standfirst`),
      // The number of different channels among its videos: counted, never written.
      channels: new Set(known.map((v) => p.videos.get(v)!.channel)).size,
      videos: known,
      body: t.body.map((b, bi) => prose(b, `${at}.body[${bi}]`)),
      things,
      voices,
    };
  });

  const tools = w.tools.flatMap((t, i) => {
    const hit = row(t.from, `tools[${i}]`);
    if (hit && hit.item.section !== "tool") problems.push(`tools[${i}]: ${t.from} is a ${hit.item.section} row, not a tool.`);
    return hit ? [{ name: prose(t.name, `tools[${i}].name`), what: prose(t.what, `tools[${i}].what`), link: hit.item.link, channel: hit.video.channel, publicId: hit.video.publicId, seconds: hit.item.seconds, item: hit.item.id }] : [];
  });
  const tips = w.tips.flatMap((t, i) => {
    const hit = row(t.from, `tips[${i}]`);
    return hit ? [{ tip: prose(t.tip, `tips[${i}].tip`), why: prose(t.why, `tips[${i}].why`), link: null, channel: hit.video.channel, publicId: hit.video.publicId, youtubeId: hit.video.youtubeId, seconds: hit.item.seconds, item: hit.item.id }] : [];
  });
  const radar = w.radar.map((r, i) => {
    if (r.video != null && !p.videos.has(r.video)) problems.push(`radar[${i}]: "${r.video}" is not a video in this window.`);
    return { title: prose(r.title, `radar[${i}].title`), note: prose(r.note, `radar[${i}].note`), publicId: r.video != null && p.videos.has(r.video) ? r.video : null };
  });
  const method = w.method.map((m, i) => prose(m, `method[${i}]`));

  // The method notes carry this window's own facts and name the model that wrote it.
  const said = method.join(" ");
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A count must be a count of videos or of channels ("200 videos", "26 followed channels"), not the day in a date.
  const counted = (n: number, of: string) => new RegExp(`(^|[^0-9.,])${n}(\\s+[\\w’'-]+){0,2}\\s+${of}`, "i");
  const facts: [RegExp, string][] = [
    [counted(p.data.videos.length, "videos?\\b"), `the number of videos, as "${p.data.videos.length} videos"`],
    [counted(p.counted, "channels?\\b"), `the number of channels with a video in the window, as "${p.counted} channels"`],
    [new RegExp(`${esc(longDay(p.data.window.from))}(?![0-9])`), `the first day of the window, written "${longDay(p.data.window.from)}"`],
    [new RegExp(`${esc(longDay(p.data.window.to))}(?![0-9])`), `the last day of the window, written "${longDay(p.data.window.to)}"`],
    [new RegExp(esc(model.name)), `the name of the model that wrote this issue, "${model.name}"`],
  ];
  for (const [pattern, what] of facts) if (!pattern.test(said)) problems.push(`method: the method notes must state ${what}.`);

  const data = p.data;
  const edition = {
    headline: prose(w.headline, "headline"),
    byline: prose(w.byline, "byline"),
    lede: prose(w.lede, "lede"),
    window: { ...data.window },
    threads,
    tools,
    tips,
    opinion: w.opinion ? { title: prose(w.opinion.title, "opinion.title"), body: w.opinion.body.map((b, i) => prose(b, `opinion.body[${i}]`)) } : null,
    radar,
    corpus: data.videos.map((v) => ({ publicId: v.publicId, youtubeId: v.youtubeId, title: v.title, channel: v.channel, publishedAt: new Date(v.publishedAt).toISOString(), durationSeconds: v.durationSeconds })),
    channels: data.channels.map((c) => ({ name: c.name, beat: c.beat, videos: c.videos })),
    missing: data.missing.map((m) => ({ title: m.title, channel: m.channel, why: m.why })),
    method,
  };
  // Last, the whole of it as the page reads an edition.
  const whole = Edition.safeParse({ ...edition, slug: "check", status: "draft", number: 0 });
  if (!whole.success) problems.push(...whole.error.issues.slice(0, 10).map((i) => `${i.path.join(".")}: ${i.message}`));
  return { edition: problems.length ? null : edition, problems };
}
