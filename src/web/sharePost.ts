import type { ItemSection } from "../db/schema.js";

// The words a shared insight goes out with: on X, on Bluesky, in "Copy link"
// and the phone's share sheet. All about the content, nothing about the site:
// the sharer's own note (when it is they who post), what the insight is or
// says, and where in which video to watch it, then the link.
//
//   My note, if I wrote one.
//
//   NVIDIA GB300: Nvidia's next AI server platform, ...
//
//   Watch at 12:04 in Matt Wolfe's "AI News: This Is The Make or Break Week!!":
//   https://sillygoose.tv/s/u8g7zjwg
//
// Posts have a length limit (X: 280, with any link counted as 23; Bluesky:
// 300, the link in full), so what does not fit is shortened, a long video
// title first, then the description, then the note, at a word, with "…".

export type PostInput = {
  section: ItemSection;
  title: string;
  description: string;
  seconds: number; // where the video starts
  video: string | null;
  channel: string | null;
  note?: string | null;
};

const clock = (total: number): string => {
  const s = Math.max(0, Math.floor(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

// Cut to at most n characters, at a word, ending in "…".
export function shorten(text: string, n: number): string {
  const t = text.trim();
  if (t.length <= n) return t;
  if (n <= 1) return "";
  const cut = t.slice(0, n - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > n * 0.4 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, "")}…`;
}

const sentence = (t: string): string => (/[.!?…”"]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);

function compose(p: PostInput, desc: string, video: string, note: string): string {
  const name = p.title.charAt(0).toUpperCase() + p.title.slice(1);
  const what =
    p.section === "tool"
      ? `${name}: ${desc}`
      : p.section === "term"
        ? `${name}, in plain words: ${desc}`
        : `“${p.title.replace(/[.]$/, "")}”${desc ? `\n${desc}` : ""}`;
  const where = video ? (p.channel ? `Watch at ${clock(p.seconds)} in ${p.channel}’s “${video}”:` : `Watch at ${clock(p.seconds)} in “${video}”:`) : `Watch at ${clock(p.seconds)}:`;
  return [note, what, where].filter(Boolean).join("\n\n");
}

// The post's text, without the link, fitted into `room` characters.
export function postText(p: PostInput, room = Infinity): string {
  let desc = p.description ? sentence(p.description) : "";
  let video = (p.video ?? "").trim();
  let note = (p.note ?? "").trim();
  let text = compose(p, desc, video, note);
  const over = () => text.length - room;
  // A long video title gives way first (to about 40 characters), then the description.
  if (over() > 0 && video.length > 40) {
    video = shorten(video, Math.max(40, video.length - over()));
    text = compose(p, desc, video, note);
  }
  if (over() > 0 && desc) {
    desc = shorten(desc, Math.max(0, desc.length - over()));
    text = compose(p, desc, video, note);
  }
  if (over() > 0 && note) {
    note = shorten(note, Math.max(0, note.length - over()));
    text = compose(p, desc, video, note);
  }
  return over() > 0 ? shorten(text, room) : text;
}

// X: the link goes after the text and counts as 23, with a space before it.
export const forX = (p: PostInput): string => postText(p, 280 - 24);
// Bluesky: the link is part of the text, in full, on a line of its own.
export const forBluesky = (p: PostInput, url: string): string => `${postText(p, 300 - url.length - 1)}\n${url}`;
// Copy link and the share sheet: no limit.
export const forCopy = (p: PostInput, url: string): string => `${postText(p)}\n${url}`;
