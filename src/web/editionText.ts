// The small markup an edition's prose is written in, taken apart:
// [words](v:ID) is a video's page here (v:ID#item-... a row of it), [words](https://...) anywhere else,
// **words** are bold. Shared by the page that draws it and by the check that
// an editor's note still points at words that are there.

export type Seg = { t: string; href?: string; ext?: boolean; b?: boolean; note?: string; last?: boolean };

export function segments(text: string): Seg[] {
  return text
    .split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g)
    .filter(Boolean)
    .map((p): Seg => {
      const link = p.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (link) {
        const [, words, to] = link;
        if (to!.startsWith("v:")) return { t: words!, href: `/a/${to!.slice(2)}` };
        if (/^https:\/\//.test(to!)) return { t: words!, href: to, ext: true };
        return { t: words! };
      }
      const bold = p.match(/^\*\*([^*]+)\*\*$/);
      return bold ? { t: bold[1]!, b: true } : { t: p };
    });
}

// The words alone, as a reader sees them.
export const plainOf = (text: string): string => segments(text).map((s) => s.t).join("");

// The same segments, cut where each noted phrase starts and stops, and the
// pieces inside a phrase marked with its note's id (`last` on the final
// piece). A phrase that is not in the words, or that runs into one already
// marked, is left out: `missed` says which.
export function markNotes(text: string, notes: { id: string; quote: string }[]): { segs: Seg[]; missed: string[] } {
  const base = segments(text);
  const plain = base.map((s) => s.t).join("");
  const ranges: { id: string; from: number; to: number }[] = [];
  const missed: string[] = [];
  for (const n of notes) {
    const from = plain.indexOf(n.quote);
    if (from < 0 || !n.quote || ranges.some((r) => from < r.to && from + n.quote.length > r.from)) {
      missed.push(n.id);
      continue;
    }
    ranges.push({ id: n.id, from, to: from + n.quote.length });
  }
  ranges.sort((a, b) => a.from - b.from);
  const out: Seg[] = [];
  let at = 0;
  for (const seg of base) {
    const end = at + seg.t.length;
    let cut = at;
    for (const r of ranges) {
      if (r.to <= cut || r.from >= end) continue;
      const from = Math.max(r.from, cut);
      const to = Math.min(r.to, end);
      if (from > cut) out.push({ ...seg, t: seg.t.slice(cut - at, from - at) });
      out.push({ ...seg, t: seg.t.slice(from - at, to - at), note: r.id, last: to === r.to });
      cut = to;
    }
    if (cut < end) out.push({ ...seg, t: seg.t.slice(cut - at) });
    at = end;
  }
  return { segs: out, missed };
}
