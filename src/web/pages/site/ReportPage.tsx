import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import type { Viewer } from "../../auth/session.js";
import { blockText, type Edition, type EditionNote, type EditionThread } from "../../editions.js";
import { markNotes, plainOf, type Seg } from "../../editionText.js";

// The report: one edition of "where AI was focused", as a page to read. It
// keeps the site's own materials (the paper, the charcoal bands, the small
// tracked capitals, the six chip colours) and sets them as a publication: a
// nameplate, a headline, a short account of the window, then each thread of
// the fortnight as a piece of prose with, beside it, the things in focus and
// the points people made, each a link to the moment it was said. It ends, as
// it must, with every video it was drawn from.
//
// An edition is a file (see src/web/editions.ts). Nothing here is worked out
// at view time: the page shows what the edition says.

const COLORS = ["blue", "orange", "green", "yellow", "pink", "purple"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string): string => {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};
// "Nov 16 to 23, 2026", or "Nov 28 to Dec 11, 2026".
const span = (from: string, to: string): string => {
  const a = new Date(`${from}T12:00:00Z`);
  const b = new Date(`${to}T12:00:00Z`);
  const same = a.getUTCMonth() === b.getUTCMonth();
  return `${day(from)} – ${same ? b.getUTCDate() : day(to)}, ${b.getUTCFullYear()}`;
};
const clock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};
const hours = (e: Edition): number => Math.round(e.corpus.reduce((n, v) => n + (v.durationSeconds ?? 0), 0) / 3600);
const two = (n: number): string => String(n).padStart(2, "0");

// A paragraph of the edition, with any editor's notes on it. A noted phrase is
// highlighted and followed by a small numbered button; pressing either opens
// the exchange in a dialog over the page (src/client/site.ts), which can be
// stepped through note by note. Each exchange is written into the page beside
// its paragraph, out of sight, and the dialog shows a copy of it.
// `where` names the paragraph (see editions.ts), `n` gives each note its number.
// `editor`: the reader is the editor, who also sees what was put right in their own typing.
type Ctx = { notes: EditionNote[]; n: Map<string, number>; editor: boolean };
const piece = (s: Seg) => {
  const words = s.b ? <strong>{s.t}</strong> : <>{s.t}</>;
  const inner = s.note ? (
    <mark class="rp-mark" data-note={s.note}>
      {words}
    </mark>
  ) : (
    words
  );
  if (!s.href) return inner;
  return s.ext ? (
    <a href={s.href} target="_blank" rel="noopener noreferrer">
      {inner}
    </a>
  ) : (
    <a href={s.href}>{inner}</a>
  );
};
const Para: FC<{ text: string; where: string; ctx: Ctx; cls?: string }> = ({ text, where, ctx, cls }) => {
  const mine = ctx.notes.filter((x) => x.where === where);
  const { segs } = markNotes(text, mine);
  return (
    <>
      <p class={cls} data-where={where}>
        {segs.map((s) => (
          <>
            {piece(s)}
            {s.note && s.last && (
              <button type="button" class="rp-mark-n" data-note={s.note} aria-haspopup="dialog" aria-label={`Editor's note ${ctx.n.get(s.note) ?? ""}: show the exchange`}>
                {ctx.n.get(s.note)}
              </button>
            )}
          </>
        ))}
      </p>
      {mine.map((note) => (
        <aside class="rp-noted" id={`note-${note.id}`} data-n={ctx.n.get(note.id)} data-live={note.live ? "true" : undefined} data-waiting={note.turns.at(-1)?.who === "editor" ? "true" : undefined} hidden>
          <p class="rp-noted-kicker">The editor pushed back</p>
          <blockquote class="rp-noted-quote">{note.quote}</blockquote>
          <ol class="rp-noted-turns">
            {note.turns.map((t) => (
              <li class={t.who === "editor" ? "is-editor" : "is-ai"}>
                <span class="rp-noted-who">{t.who === "editor" ? "Editor" : "AI"}</span>
                <p>{t.text}</p>
                {ctx.editor && t.fixes && t.fixes.length > 0 && <small class="rp-noted-fixes">Typos fixed: {t.fixes.join(", ")}</small>}
              </li>
            ))}
          </ol>
        </aside>
      ))}
    </>
  );
};

const KIND_WORD: Record<EditionThread["things"][number]["kind"], string> = { tool: "Tool", model: "Model", company: "Company", term: "Term" };

export const ReportPage: FC<{ edition: Edition; viewer?: Viewer | null }> = ({ edition: e, viewer }) => {
  const titleOf = new Map(e.corpus.map((v) => [v.publicId, v]));
  const most = Math.max(1, ...e.threads.map((t) => t.channels));
  const followed = e.channels.length;
  // The notes are numbered in the order a reader meets them.
  const order = ["lede", ...e.threads.flatMap((t) => [`thread:${t.id}:standfirst`, ...t.body.map((_, i) => `thread:${t.id}:body:${i}`), ...t.voices.map((_, i) => `thread:${t.id}:voice:${i}`)]), ...e.tools.map((_, i) => `tool:${i}`), ...e.tips.map((_, i) => `tip:${i}`), ...(e.opinion?.body ?? []).map((_, i) => `opinion:${i}`), ...e.radar.map((_, i) => `radar:${i}`), ...e.method.map((_, i) => `method:${i}`)];
  const placed = [...e.notes].sort((a, b) => order.indexOf(a.where) - order.indexOf(b.where) || plainOf(blockText(e, a.where) ?? "").indexOf(a.quote) - plainOf(blockText(e, b.where) ?? "").indexOf(b.quote));
  const ctx: Ctx = { notes: e.notes, n: new Map(placed.map((x, i) => [x.id, i + 1])), editor: viewer?.admin === true };
  return (
    <SiteLayout title={`${e.headline} · The Fortnight No. ${e.number}`} current="report" viewer={viewer}>
      <article class="report" data-edition={e.slug}>
        {/* The nameplate: what this is, which one, and when. */}
        <header class="rp-top">
          <div class="rp-plate">
            <span class="rp-name">The Fortnight</span>
            <span class="rp-issue">
              No. {e.number}
              <i aria-hidden="true">·</i>
              {span(e.window.from, e.window.to)}
            </span>
          </div>
          <p class="rp-kicker">Where AI was focused</p>
          <h1 class="rp-headline">{e.headline}</h1>
          {e.byline && <p class="rp-byline">{e.byline}</p>}
          <Para text={e.lede} where="lede" ctx={ctx} cls="rp-lede" />
          <ul class="chips rp-facts">
            <li class="chip chip-pink">
              {e.corpus.length} videos
            </li>
            <li class="chip chip-blue">
              {e.channels.filter((c) => c.videos > 0).length} channels
            </li>
            <li class="chip chip-yellow">{hours(e)} hours of video</li>
            <li class="chip chip-green">{e.threads.length} topics</li>
            {e.status === "draft" && <li class="chip rp-draft">Draft</li>}
            {e.notes.length > 0 && (
              <li class="chip rp-notes-chip">
                <button type="button" class="chip-link" data-notes-first aria-haspopup="dialog">
                  {e.notes.length} {e.notes.length === 1 ? "editor's note" : "editor's notes"}
                </button>
              </li>
            )}
          </ul>
        </header>

        {/* The whole fortnight at a glance: each thread, and how many of the channels it ran through. */}
        <nav class="rp-brief" aria-label="In this edition">
          <h2 class="rp-label">In this edition</h2>
          <ol class="rp-brief-list">
            {e.threads.map((t, i) => (
              <li>
                <a class="rp-brief-row" href={`#${t.id}`} style={`--thread: var(--${COLORS[i % COLORS.length]})`}>
                  <span class="rp-brief-n">{two(i + 1)}</span>
                  <span class="rp-brief-title">{t.title}</span>
                  <span class="rp-brief-bar" aria-hidden="true">
                    <span style={`width: ${Math.round((t.channels / most) * 100)}%`}></span>
                  </span>
                  <span class="rp-brief-count">
                    {t.channels} of {followed} channels
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {e.threads.map((t, i) => (
          <section class="rp-thread" id={t.id} style={`--thread: var(--${COLORS[i % COLORS.length]})`}>
            <header class="rp-thread-head">
              <span class="rp-thread-n" aria-hidden="true">
                {two(i + 1)}
              </span>
              <div>
                <h2 class="rp-thread-title">{t.title}</h2>
                <p class="rp-thread-meta">
                  {t.videos.length} videos
                  <i aria-hidden="true">·</i>
                  {t.channels} channels
                </p>
              </div>
            </header>
            <div class="rp-cols">
              <div class="rp-prose">
                <Para text={t.standfirst} where={`thread:${t.id}:standfirst`} ctx={ctx} cls="rp-standfirst" />
                {t.body.map((p, k) => (
                  <Para text={p} where={`thread:${t.id}:body:${k}`} ctx={ctx} />
                ))}
                {/* What it was drawn from: the thread's videos, each a link to its page here. */}
                <details class="rp-from">
                  <summary>
                    Drawn from {t.videos.length} {t.videos.length === 1 ? "video" : "videos"}
                  </summary>
                  <ul>
                    {t.videos.map((id) => {
                      const v = titleOf.get(id);
                      return v ? (
                        <li>
                          <a href={`/a/${id}`}>{v.title}</a>
                          <span class="rp-dim">
                            {" "}
                            · {v.channel} · {day(v.publishedAt)}
                          </span>
                        </li>
                      ) : null;
                    })}
                  </ul>
                </details>
              </div>
              <aside class="rp-side">
                {t.things.length > 0 && (
                  <div class="rp-card">
                    <h3 class="rp-label">In focus</h3>
                    <ul class="rp-things">
                      {t.things.map((x) => (
                        <li>
                          <span class="rp-thing-name">
                            {x.link ? (
                              <a href={x.link} target="_blank" rel="noopener noreferrer">
                                {x.name}
                              </a>
                            ) : (
                              x.name
                            )}
                          </span>
                          <span class="rp-thing-kind">{KIND_WORD[x.kind]}</span>
                          <span class="rp-thing-n" title={`Raised by ${x.channels} channels`}>
                            {x.channels}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p class="rp-note">The number is how many channels raised it.</p>
                  </div>
                )}
                {t.voices.length > 0 && (
                  <div class="rp-card">
                    <h3 class="rp-label">What was said</h3>
                    <ul class="rp-voices">
                      {t.voices.map((v, k) => (
                        <li>
                          <Para text={v.claim} where={`thread:${t.id}:voice:${k}`} ctx={ctx} cls="rp-claim" />
                          <p class="rp-who">
                            <a href={`/a/${v.publicId}`}>{v.channel}</a>
                            <a class="rp-moment" href={`https://www.youtube.com/watch?v=${v.youtubeId}&t=${Math.floor(v.seconds)}s`} target="_blank" rel="noopener noreferrer" aria-label={`Watch this moment at ${clock(v.seconds)}`}>
                              <svg viewBox="0 0 10 10" aria-hidden="true">
                                <path d="M2 1l7 4-7 4z" fill="currentColor" />
                              </svg>
                              {clock(v.seconds)}
                            </a>
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </aside>
            </div>
          </section>
        ))}

        {e.tools.length > 0 && (
          <section class="rp-list" id="tools" style="--thread: var(--blue)">
            <h2 class="rp-section-title">
              {e.tools.length} tools worth a look
            </h2>
            <p class="rp-section-what">Lesser-known things that a video in this edition was actually about. Nobody here has tested them: each is what its video showed.</p>
            <ol class="rp-picks">
              {e.tools.map((x, i) => (
                <li>
                  <span class="rp-pick-n">{two(i + 1)}</span>
                  <div class="rp-pick-main">
                    <h3>
                      {x.link ? (
                        <a href={x.link} target="_blank" rel="noopener noreferrer">
                          {x.name}
                        </a>
                      ) : (
                        x.name
                      )}
                    </h3>
                    <Para text={x.what} where={`tool:${i}`} ctx={ctx} />
                  </div>
                  <a class="rp-pick-from" href={`/a/${x.publicId}`}>
                    {x.channel}
                  </a>
                </li>
              ))}
            </ol>
          </section>
        )}

        {e.tips.length > 0 && (
          <section class="rp-list" id="tips" style="--thread: var(--green)">
            <h2 class="rp-section-title">
              {e.tips.length} tips worth stealing
            </h2>
            <p class="rp-section-what">Specific advice from people doing the work, chosen for being less obvious than the usual. The time opens the video where it is said.</p>
            <ol class="rp-picks">
              {e.tips.map((x, i) => (
                <li>
                  <span class="rp-pick-n">{two(i + 1)}</span>
                  <div class="rp-pick-main">
                    <h3>{x.tip}</h3>
                    <Para text={x.why} where={`tip:${i}`} ctx={ctx} />
                  </div>
                  <span class="rp-pick-from">
                    <a href={`/a/${x.publicId}`}>{x.channel}</a>
                    <a class="rp-moment" href={`https://www.youtube.com/watch?v=${x.youtubeId}&t=${Math.floor(x.seconds)}s`} target="_blank" rel="noopener noreferrer" aria-label={`Watch this moment at ${clock(x.seconds)}`}>
                      <svg viewBox="0 0 10 10" aria-hidden="true">
                        <path d="M2 1l7 4-7 4z" fill="currentColor" />
                      </svg>
                      {clock(x.seconds)}
                    </a>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {e.opinion && (
          <section class="rp-opinion" id="take">
            <p class="rp-opinion-kicker">Hot take</p>
            <h2 class="rp-opinion-title">{e.opinion.title}</h2>
            {e.opinion.body.map((p, k) => (
              <Para text={p} where={`opinion:${k}`} ctx={ctx} />
            ))}
            <p class="rp-opinion-sign">An opinion, from the AI that wrote this edition. Everything else reports what others said.</p>
          </section>
        )}

        {e.radar.length > 0 && (
          <section class="rp-radar" id="radar">
            <h2 class="rp-section-title">Also talked about</h2>
            <ul class="rp-radar-grid">
              {e.radar.map((r, k) => (
                <li>
                  <h3>{r.publicId ? <a href={`/a/${r.publicId}`}>{r.title}</a> : r.title}</h3>
                  <Para text={r.note} where={`radar:${k}`} ctx={ctx} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Where an editor's note is read: the phrase, then the exchange about it. For the editor
            it is also where a note is written and argued on: what is typed here is answered, on
            this page, by the model that wrote the edition (src/web/editionNotes.ts). */}
        {(e.notes.length > 0 || ctx.editor) && (
          <dialog class="prompt rp-note-box" aria-labelledby="rp-note-title">
            <div class="prompt-head">
              <div>
                <h2 class="prompt-title" id="rp-note-title">
                  Editor's note <span class="rp-note-num"></span>
                </h2>
              </div>
              <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
                <svg viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
                </svg>
              </button>
            </div>
            <div class="rp-note-body"></div>
            <p class="rp-note-wait" role="status" hidden>
              <i aria-hidden="true"></i>
              <span>Waiting for the AI's reply. It will appear here.</span>
            </p>
            {ctx.editor && (
              <form class="rp-note-say">
                <textarea class="rp-note-field" name="text" rows={3} maxlength={4000} aria-label="Your note" placeholder="What do you make of it?"></textarea>
                <div class="rp-note-say-foot">
                  <span class="rp-note-error" role="alert"></span>
                  <button type="button" class="rp-note-remove" hidden>
                    Remove note
                  </button>
                  <button type="submit" class="rp-note-send">
                    Send
                  </button>
                </div>
              </form>
            )}
            <div class="prompt-foot rp-note-foot">
              <span class="prompt-size rp-note-pos"></span>
              <span class="rp-note-steps">
                <button type="button" class="rp-note-step" data-step="-1">
                  Previous
                </button>
                <button type="button" class="rp-note-step" data-step="1">
                  Next
                </button>
              </span>
            </div>
          </dialog>
        )}

        {/* Everything it was drawn from, and how it was made. */}
        <section class="rp-sources" id="sources">
          <h2 class="rp-section-title">The sources</h2>
          <p class="rp-sources-what">
            Every video the followed channels published from {day(e.window.from)} to {day(e.window.to)} that Silly Goose could analyse: {e.corpus.length} videos from{" "}
            {e.channels.filter((c) => c.videos > 0).length} channels. Each links to its full breakdown.
          </p>
          <div class="rp-source-cols">
            {e.channels
              .filter((c) => c.videos > 0)
              .map((c) => (
                <div class="rp-source">
                  <h3>
                    {c.name} <span class="rp-dim">{c.videos}</span>
                  </h3>
                  <ul>
                    {e.corpus
                      .filter((v) => v.channel === c.name)
                      .map((v) => (
                        <li>
                          <a href={`/a/${v.publicId}`}>{v.title}</a>
                          <span class="rp-dim"> {day(v.publishedAt)}</span>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
          </div>
          {e.missing.length > 0 && (
            <details class="rp-from rp-missing">
              <summary>
                {e.missing.length} {e.missing.length === 1 ? "video" : "videos"} in the window could not be included
              </summary>
              <ul>
                {e.missing.map((m) => (
                  <li>
                    {m.title}
                    <span class="rp-dim">
                      {" "}
                      · {m.channel} · {m.why}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div class="rp-method">
            <h3 class="rp-label">How this was made</h3>
            {e.method.map((p, k) => (
              <Para text={p} where={`method:${k}`} ctx={ctx} />
            ))}
            <p class="rp-method-more">
              <a href="/channels">The channels it reads, and the method in full</a>
            </p>
          </div>
        </section>
      </article>
    </SiteLayout>
  );
};
