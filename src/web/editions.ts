import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

// An edition of the report: where AI was focused over one window, drawn from
// every video the followed channels published in it. Each edition is one JSON
// file in content/editions, kept in the repository: it is written once (by
// an AI model from the window's data, in its own voice and openly so, then
// edited by a person), and
// from then on it does not change, whatever later happens to the analyses it
// was drawn from. The file is the freeze.
//
// In prose, a link is written [words](v:PUBLICID) for a video's analysis
// page, or [words](https://...) for anywhere else; **words** are set bold.

const Voice = z.object({
  claim: z.string(), // the point, in the analysis's words (not a quotation)
  channel: z.string(),
  publicId: z.string(), // the video's page here
  youtubeId: z.string(),
  seconds: z.number(), // where in the video it is said
});
const Thing = z.object({
  name: z.string(),
  kind: z.enum(["tool", "model", "company", "term"]),
  channels: z.number(), // how many of the followed channels raised it in the window
  link: z.string().nullable().optional(),
});
const Thread = z.object({
  id: z.string(), // for the address: /report/…#id
  title: z.string(),
  standfirst: z.string(),
  channels: z.number(), // how many channels' videos are behind this thread
  videos: z.array(z.string()), // their public ids
  body: z.array(z.string()), // paragraphs
  things: z.array(Thing),
  voices: z.array(Voice),
});
// A tool worth trying: not the ones everyone already knows.
const Pick = z.object({ name: z.string(), what: z.string(), link: z.string().nullable(), channel: z.string(), publicId: z.string() });
// A piece of advice from a video, with the moment it is given.
const Tip = z.object({ tip: z.string(), why: z.string(), channel: z.string(), publicId: z.string(), youtubeId: z.string(), seconds: z.number() });
const CorpusVideo = z.object({ publicId: z.string(), youtubeId: z.string(), title: z.string(), channel: z.string(), publishedAt: z.string(), durationSeconds: z.number().nullable() });
export const Edition = z.object({
  slug: z.string(),
  number: z.number(),
  status: z.enum(["draft", "published"]),
  headline: z.string(),
  // Who made it, in a line under the headline. The report is written by an AI and says so.
  byline: z.string().nullable().default(null),
  lede: z.string(),
  window: z.object({ from: z.string(), to: z.string() }),
  threads: z.array(Thread),
  tools: z.array(Pick).default([]),
  tips: z.array(Tip).default([]),
  // The one place the edition speaks for itself: a short opinion, marked as one.
  opinion: z.object({ title: z.string(), body: z.array(z.string()) }).nullable().default(null),
  radar: z.array(z.object({ title: z.string(), note: z.string(), publicId: z.string().nullable() })),
  corpus: z.array(CorpusVideo),
  channels: z.array(z.object({ name: z.string(), beat: z.string(), videos: z.number() })),
  missing: z.array(z.object({ title: z.string(), channel: z.string(), why: z.string() })),
  method: z.array(z.string()),
});
export type Edition = z.infer<typeof Edition>;
export type EditionThread = z.infer<typeof Thread>;

let kept: Edition[] | null = null;
// Every edition, the newest first. Read once: an edition does not change while the site runs.
export function editions(): Edition[] {
  if (kept) return kept;
  const dir = join(process.cwd(), "content", "editions");
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    files = [];
  }
  kept = files
    .flatMap((f) => {
      const read = Edition.safeParse(JSON.parse(readFileSync(join(dir, f), "utf8")));
      if (!read.success) console.error(`[editions] ${f} is not a valid edition: ${read.error.message.slice(0, 300)}`);
      return read.success ? [read.data] : [];
    })
    .sort((a, b) => b.window.to.localeCompare(a.window.to));
  return kept;
}
export const editionBySlug = (slug: string): Edition | null => editions().find((e) => e.slug === slug) ?? null;
// What a visitor sees: published editions, and for an administrator the drafts too.
export const latestEdition = (drafts: boolean): Edition | null => editions().find((e) => drafts || e.status === "published") ?? null;
