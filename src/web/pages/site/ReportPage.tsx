import { Goose } from "./Goose.js";
import { Subscribe } from "./Subscribe.js";
import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { HeartMark } from "./MarkButtons.js";
import type { ReportHearts, RowHeart } from "../../editionHearts.js";
import type { Viewer } from "../../auth/session.js";
import { blockText, type Edition, type EditionNote, type Neighbour } from "../../editions.js";
import { REVIEW_MOST, REVIEW_QUESTIONS, type Review } from "../../editionReview.js";
import { markNotes, plainOf, type Seg } from "../../editionText.js";
import { config } from "../../../config.js";
import { costLine, dollars, modelName } from "../../../edition/answer.js";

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
// "Nov 16 – 23, 2026", or "Nov 28 – Dec 11, 2026". Admin's list of drafts writes a window the same way.
export const windowSpan = (from: string, to: string): string => {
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
    <a href={s.href} target="_blank" rel="noopener">{inner}</a>
  );
};
// The exchanges under a paragraph or a title: kept out of sight in the page, and shown in the note box (site.ts).
const Exchanges: FC<{ notes: EditionNote[]; ctx: Ctx }> = ({ notes: mine, ctx }) => (
  <>
      {mine.map((note) => (
        <aside
          class="rp-noted"
          id={`note-${note.id}`}
          data-n={ctx.n.get(note.id)}
          data-live={note.live ? "true" : undefined}
          data-waiting={note.turns.at(-1)?.who === "editor" ? "true" : undefined}
          data-state={ctx.editor && note.turns.at(-1)?.who === "editor" ? (note.state ?? "stuck") : undefined}
          hidden
        >
          <blockquote class="rp-noted-quote">{note.quote}</blockquote>
          <ol class="rp-noted-turns">
            {note.turns.map((t) => (
              <li class={t.who === "editor" ? "is-editor" : "is-ai"}>
                <span class="rp-noted-who">{t.who === "editor" ? EDITOR_NAME : AI_NAME}</span>
                <p>{t.text}</p>
                {ctx.editor && t.fixes && t.fixes.length > 0 && <small class="rp-noted-fixes">Typos fixed: {t.fixes.join(", ")}</small>}
                {ctx.editor && t.model && t.costUsd != null && <Meta model={t.model} costUsd={t.costUsd} />}
              </li>
            ))}
          </ol>
        </aside>
      ))}
  </>
);
// Under each of the model's replies, for the editor alone: the model that wrote it and what it cost.
const Meta: FC<{ model: string; costUsd: number }> = ({ model, costUsd }) => (
  <small class="rp-noted-meta">
    {modelName(model)} · {costLine(costUsd)}
  </small>
);
// What the editor is told of a reply that is not being written, in place of the "Waiting" line,
// with "Try again". `what`: "note" or "review". The limit is the one set (REPLY_DAILY_USD).
export const stuckWords = (why: "failed" | "limit" | "stuck", what: string, limit: string): string =>
  why === "failed" ? `The AI’s reply failed. Your ${what} is saved.` : why === "limit" ? `Today’s ${limit} limit for AI replies is reached. Your ${what} is saved.` : "No reply has been written yet.";

// A note on a whole tool or tip is on its title: the numbered bubble goes to the right of the title.
// (The editor makes one from the title's own menu, a right press: site.ts.)
const TitleBubble: FC<{ where: string; ctx: Ctx }> = ({ where, ctx }) => (
  <>
    {ctx.notes
      .filter((x) => x.where === where)
      .map((note) => (
        <button type="button" class="rp-mark-n" data-note={note.id} aria-haspopup="dialog" aria-label={`Editor's note ${ctx.n.get(note.id) ?? ""}: show the exchange`}>
          {ctx.n.get(note.id)}
        </button>
      ))}
  </>
);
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
      <Exchanges notes={mine} ctx={ctx} />
    </>
  );
};

// A followed channel's page on YouTube, by its name as the edition gives it (null if it is not
// one of ours). Addressed by the channel's id, which does not change when it renames itself.
// The ids are every channel ever followed (src/ingest/followed.ts), given by the route.
let channelIds = new Map<string, string>();
const channelUrl = (name: string): string | null => {
  const id = channelIds.get(name);
  return id ? `https://www.youtube.com/channel/${id}` : null;
};
// Where a tool or tip with no link of its own points: a web search for it, in a new tab.
const searchFor = (q: string): string => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

// A moment of a video, played in the site's own player on that video's page (site.ts reads #t=).
const momentHere = (publicId: string, seconds: number): string => `/a/${publicId}#t=${Math.floor(seconds)}`;

// An issue's number as the nameplate prints it: two digits at least (Issue 01).
// Who speaks in an editor's note: the human editor, and the model that wrote the issue.
const EDITOR_NAME = "Jonathan";
const AI_NAME = "AI";

const issueNo = (n: number): string => String(n).padStart(2, "0");
// Where the nameplate gives the issue's number, a draft (not yet published, so not yet numbered)
// says "Draft". It is the only mark of a draft on the page.
const issueOf = (e: Edition): string => (e.status === "draft" ? "Draft" : `Issue ${issueNo(e.number)}`);

// The line under the nameplate: the issue before this one, on the left, and the one after, on the right.
// A direction with no issue is not in the page at all; with neither, there is no line.
const Turn: FC<{ turn: { previous: Neighbour | null; next: Neighbour | null } }> = ({ turn: { previous, next } }) => {
  if (!previous && !next) return null;
  const says = (n: Neighbour, which: string) => `${which} issue: Issue ${issueNo(n.number)}, covering ${windowSpan(n.window.from, n.window.to)}`;
  return (
    <nav class="rp-turn" aria-label="Other issues">
      {previous && (
        <a class="rp-turn-prev" href={`/report/${previous.slug}`} aria-label={says(previous, "Previous")}>
          <span aria-hidden="true">←</span>Issue {issueNo(previous.number)}
        </a>
      )}
      {next && (
        <a class="rp-turn-next" href={`/report/${next.slug}`} aria-label={says(next, "Next")}>
          Issue {issueNo(next.number)}
          <span aria-hidden="true">→</span>
        </a>
      )}
    </nav>
  );
};

// The heart at the end of a Tools or Tips row (see editionHearts.ts). `heart` is undefined when
// the page was given no hearts at all, and null for a row whose insight could not be found: that
// row has no heart, and on a wide screen keeps its space so the timestamps stay in a line.
const RowHeartMark: FC<{ heart: RowHeart | undefined; name: string }> = ({ heart, name }) => {
  if (heart === undefined) return null;
  if (heart === null) return <span class="rp-pick-heart-none" />;
  return <HeartMark id={heart.item} name={name} hearted={heart.on} class="rp-pick-heart" />;
};

export const ReportPage: FC<{ edition: Edition; review?: Review | null; channels: Map<string, string>; viewer?: Viewer | null; turn?: { previous: Neighbour | null; next: Neighbour | null }; hearts?: ReportHearts }> = ({ edition: e, review, channels, viewer, turn, hearts }) => {
  channelIds = channels;
  const titleOf = new Map(e.corpus.map((v) => [v.publicId, v]));
  const most = Math.max(1, ...e.threads.map((t) => t.channels));
  const followed = e.channels.length;
  // The notes are numbered in the order a reader meets them.
  const order = ["lede", ...e.threads.flatMap((t) => [`thread:${t.id}:title`, `thread:${t.id}:standfirst`, ...t.body.map((_, i) => `thread:${t.id}:body:${i}`), ...t.voices.map((_, i) => `thread:${t.id}:voice:${i}`)]), ...e.tools.flatMap((_, i) => [`tool:${i}:name`, `tool:${i}`]), ...e.tips.flatMap((_, i) => [`tip:${i}:name`, `tip:${i}`]), "opinion:title", ...(e.opinion?.body ?? []).map((_, i) => `opinion:${i}`), ...e.radar.flatMap((_, i) => [`radar:${i}:title`, `radar:${i}`]), ...e.method.map((_, i) => `method:${i}`)];
  const placed = [...e.notes].sort((a, b) => order.indexOf(a.where) - order.indexOf(b.where) || plainOf(blockText(e, a.where) ?? "").indexOf(a.quote) - plainOf(blockText(e, b.where) ?? "").indexOf(b.quote));
  const ctx: Ctx = { notes: e.notes, n: new Map(placed.map((x, i) => [x.id, i + 1])), editor: viewer?.admin === true };
  return (
    <SiteLayout title={`${e.headline} · Silly Goose Field Notes, ${issueOf(e)}`} current="report" viewer={viewer}>
      <article class="report" data-edition={e.slug} data-limit={ctx.editor ? dollars(config.REPLY_DAILY_USD) : undefined}>
        {/* The nameplate: what this is, which one, and when. */}
        <header class="rp-top">
          <div class="rp-plate">
            <span class="rp-name">Field Notes</span>
            <span class="rp-issue">{issueOf(e)}</span>
            <span class="rp-dates">Covers videos from {windowSpan(e.window.from, e.window.to)}</span>
          </div>
          {turn && e.status === "published" && <Turn turn={turn} />}
          <p class="rp-kicker">
            {/* A hand-drawn arrow from this line, curving out to the left, to the headline. */}
            <svg class="rp-kicker-arrow" viewBox="0 0 48 70" preserveAspectRatio="none" aria-hidden="true" focusable="false">
              <path d="M44 16 C31 9, 11 13, 8 31 C5 49, 19 67, 45 70" />
              <path d="M37.5 63.5 Q42 67 46 70 Q41 73.5 38.5 77" />
            </svg>
            An AI summary... Of humans talking about AI... And then a human critiques the AI summary.{"\u202f"}
            <button type="button" class="rp-huh" aria-haspopup="dialog">
              Huh?
            </button>
          </p>
          <h1 class="rp-headline">{e.headline}</h1>
          <Para text={e.lede} where="lede" ctx={ctx} cls="rp-lede" />
          <ul class="chips rp-facts">
            <li class="chip chip-pink">
              {e.corpus.length} videos
            </li>
            <li class="chip chip-blue">
              {e.channels.filter((c) => c.videos > 0).length} channels
            </li>
            <li class="chip chip-yellow">{hours(e)} hours of video analyzed</li>
            {/* A contents line for the sections after the topics: each chip jumps to its section. */}
            {e.tools.length > 0 && (
              <li class="chip chip-green">
                <a class="chip-link" href="#tools">
                  {e.tools.length} {e.tools.length === 1 ? "tool" : "tools"}
                </a>
              </li>
            )}
            {e.tips.length > 0 && (
              <li class="chip chip-purple">
                <a class="chip-link" href="#tips">
                  {e.tips.length} {e.tips.length === 1 ? "tip" : "tips"}
                </a>
              </li>
            )}
            {e.opinion && (
              <li class="chip chip-orange">
                <a class="chip-link" href="#take">
                  1 hot robot take
                </a>
              </li>
            )}
            {e.notes.length > 0 && (
              <li class="chip rp-notes-chip">
                <button type="button" class="chip-link" data-notes-first aria-haspopup="dialog">
                  {e.notes.length} {e.notes.length === 1 ? "editor's note" : "editor's notes"}
                </button>
              </li>
            )}
            {/* The editor's review at the foot of the page: there for a reader once it is answered, and for the editor always. */}
            {(review || ctx.editor) && (
              <li class="chip chip-ink">
                <a class="chip-link" href="#review">
                  1 survey
                </a>
              </li>
            )}
          </ul>
        </header>

        {/* The whole fortnight at a glance: each thread, and how many of the channels it ran through. */}
        <nav class="rp-brief" aria-label="AI’s loudest topics over the past two weeks">
          <h2 class="rp-label">AI’s <strong>loudest</strong> topics over the past two weeks</h2>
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
                    {t.channels} of {followed} followed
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
              <div class="rp-thread-words">
                <h2 class="rp-thread-title" data-where={`thread:${t.id}:title`}>
                  {t.title}
                  <TitleBubble where={`thread:${t.id}:title`} ctx={ctx} />
                </h2>
                <Exchanges notes={ctx.notes.filter((n) => n.where === `thread:${t.id}:title`)} ctx={ctx} />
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
                          <a href={`/a/${id}`} target="_blank" rel="noopener">{v.title}</a>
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
                {t.voices.length > 0 && (
                  <div class="rp-card">
                    <h3 class="rp-label">What was said <span class="rp-nowrap">(as paraphrased by a robot)</span></h3>
                    <ul class="rp-voices">
                      {t.voices.map((v, k) => (
                        <li>
                          <Para text={v.claim} where={`thread:${t.id}:voice:${k}`} ctx={ctx} cls="rp-claim" />
                          <p class="rp-who">
                            <a href={channelUrl(v.channel) ?? `/a/${v.publicId}`} target="_blank" rel="noopener noreferrer">{v.channel}</a>
                            <a class="rp-moment" href={momentHere(v.publicId, v.seconds)} target="_blank" rel="noopener" aria-label={`Watch this moment at ${clock(v.seconds)}`}>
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
              {e.tools.length} Tools Worth a Look
            </h2>
            <p class="rp-section-what">Lesser-known things that a video in this issue mentioned that seemed cool-ish.</p>
            <ol class="rp-picks">
              {e.tools.map((x, i) => (
                <li>
                  <span class="rp-pick-n">{two(i + 1)}</span>
                  <div class="rp-pick-main">
                    <h3 data-where={`tool:${i}:name`}>
                      <a href={x.link ?? searchFor(x.name)} target="_blank" rel="noopener noreferrer">
                        {x.name}
                      </a>
                      <TitleBubble where={`tool:${i}:name`} ctx={ctx} />
                    </h3>
                    <Exchanges notes={ctx.notes.filter((n) => n.where === `tool:${i}:name`)} ctx={ctx} />
                    <Para text={x.what} where={`tool:${i}`} ctx={ctx} />
                  </div>
                  <span class="rp-pick-from">
                    <a href={channelUrl(x.channel) ?? `/a/${x.publicId}`} target="_blank" rel="noopener noreferrer">{x.channel}</a>
                    {x.seconds != null && (
                      <a class="rp-moment" href={momentHere(x.publicId, x.seconds)} target="_blank" rel="noopener" aria-label={`Watch this moment at ${clock(x.seconds)}`}>
                        <svg viewBox="0 0 10 10" aria-hidden="true">
                          <path d="M2 1l7 4-7 4z" fill="currentColor" />
                        </svg>
                        {clock(x.seconds)}
                      </a>
                    )}
                    <RowHeartMark heart={hearts?.tools[i]} name={x.name} />
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {e.tips.length > 0 && (
          <section class="rp-list" id="tips" style="--thread: var(--green)">
            <h2 class="rp-section-title">
              {e.tips.length} Tips Worth Stealing
            </h2>
            <p class="rp-section-what">Tips and takes offered in a video that seemed worth thinking about.</p>
            <ol class="rp-picks">
              {e.tips.map((x, i) => (
                <li>
                  <span class="rp-pick-n">{two(i + 1)}</span>
                  <div class="rp-pick-main">
                    <h3 data-where={`tip:${i}:name`}>
                      <a href={x.link ?? searchFor(x.tip)} target="_blank" rel="noopener noreferrer">
                        {x.tip}
                      </a>
                      <TitleBubble where={`tip:${i}:name`} ctx={ctx} />
                    </h3>
                    <Exchanges notes={ctx.notes.filter((n) => n.where === `tip:${i}:name`)} ctx={ctx} />
                    <Para text={x.why} where={`tip:${i}`} ctx={ctx} />
                  </div>
                  <span class="rp-pick-from">
                    <a href={channelUrl(x.channel) ?? `/a/${x.publicId}`} target="_blank" rel="noopener noreferrer">{x.channel}</a>
                    <a class="rp-moment" href={momentHere(x.publicId, x.seconds)} target="_blank" rel="noopener" aria-label={`Watch this moment at ${clock(x.seconds)}`}>
                      <svg viewBox="0 0 10 10" aria-hidden="true">
                        <path d="M2 1l7 4-7 4z" fill="currentColor" />
                      </svg>
                      {clock(x.seconds)}
                    </a>
                    <RowHeartMark heart={hearts?.tips[i]} name={x.tip} />
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {e.opinion && (
          <section class="rp-opinion" id="take">
            <p class="rp-opinion-kicker">A hot take from a robot about the current state of robots</p>
            <h2 class="rp-opinion-title" data-where="opinion:title">
              {e.opinion.title}
              <TitleBubble where="opinion:title" ctx={ctx} />
            </h2>
            <Exchanges notes={ctx.notes.filter((n) => n.where === "opinion:title")} ctx={ctx} />
            {e.opinion.body.map((p, k) => (
              <Para text={p} where={`opinion:${k}`} ctx={ctx} />
            ))}
            <p class="rp-opinion-sign">An opinion, from the AI that wrote this issue. Everything else on this page reports what others said.</p>
          </section>
        )}

        {e.radar.length > 0 && (
          <section class="rp-radar" id="radar">
            <h2 class="rp-section-title">Also Talked About</h2>
            <ul class="rp-radar-grid">
              {e.radar.map((r, k) => (
                <li>
                  <h3 data-where={`radar:${k}:title`}>
                    {r.publicId ? <a href={`/a/${r.publicId}`} target="_blank" rel="noopener">{r.title}</a> : r.title}
                    <TitleBubble where={`radar:${k}:title`} ctx={ctx} />
                  </h3>
                  <Exchanges notes={ctx.notes.filter((n) => n.where === `radar:${k}:title`)} ctx={ctx} />
                  <Para text={r.note} where={`radar:${k}`} ctx={ctx} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* "Huh?" in the line above the headline opens this: what the page is. */}
        <dialog class="prompt rp-huh-box" aria-labelledby="rp-huh-title">
          <div class="rp-huh-hero">
            <Goose class="rp-huh-logo" />
            <h2 class="rp-huh-title" id="rp-huh-title">
              Yeah, It's a Bit Weird. Can I Explain?
            </h2>
            <button type="button" class="pip-min prompt-close rp-huh-close" aria-label="Close" title="Close">
              <svg viewBox="0 0 10 10" aria-hidden="true">
                <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
              </svg>
            </button>
          </div>
          {/* In the page's own face; the one sentence in the handwritten face shows what the
              editor's writing looks like. */}
          <div class="about-body rp-huh-body">
            <p>So here's how it works:</p>
            <ol>
              <li>
                Every other week, Silly Goose grabs the transcript of new videos from a{" "}
                <a href="#sources" class="rp-huh-to">curated list of YouTubers</a> who (I think) say the smartest, most interesting things about AI.
                That's 200-ish videos.
              </li>
              <li>
                For each video, Gemini 3.8 Flash extracts what's being discussed and organizes it into a{" "}
                <a href="/library" target="_blank" rel="noopener">nice little summary</a>.
              </li>
              <li>
                Fable 5.2 reviews every summary, then writes up where the AI world's focus was over the past two weeks. It's less
                about news, more about where people's attention went and why.
              </li>
              <li>
                I (<a href="https://jpowers.io/" target="_blank" rel="noopener">a real live human</a>)
                read the report and push back on Fable wherever it's confusing, boring, bullshit or just lazy AI slop.
              </li>
            </ol>
            {/* A key to the page: the two voices, and the marks where the editor pushed back. */}
            <div class="rp-huh-key">
              <p class="rp-huh-hand">
                <span>Anything in this font is written by a human.</span>
              </p>
              <p>
                <span>Anything in this font is written by AI.</span>
              </p>
              <p>
                <span>
                Anything{" "}
                <button type="button" class="rp-huh-demo" aria-haspopup="dialog" aria-label="Marked like this: show an example note">
                  <span class="rp-huh-mark">marked like this</span>
                  <span class="rp-huh-n" aria-hidden="true">1</span>
                </button>{" "}
                is where I chimed in. Click it to read our conversation.
                </span>
              </p>
            </div>
            <p>The feedback I give Fable in our conversations is taken into account when the next issue is written. Maybe it gets better and better?</p>
            <p>I do this mostly to keep myself up-to-date, but maybe other humans will enjoy it. 🤷🏻‍♂️</p>
          </div>
        </dialog>

        {/* Where an editor's note is read: the phrase, then the exchange about it. For the editor
            it is also where a note is written and argued on: what is typed here is answered, on
            this page, by the model that wrote the edition (src/web/editionNotes.ts). */}
        {/* A made-up exchange, shown when the example mark in the "Huh?" key is clicked. */}
        <aside class="rp-noted rp-noted-demo" hidden>
          <blockquote class="rp-noted-quote">a quote from the report, as written by AI</blockquote>
          <ol class="rp-noted-turns">
            <li class="is-editor">
              <span class="rp-noted-who">{EDITOR_NAME}</span>
              <p>Slop slop slop.</p>
            </li>
            <li class="is-ai">
              <span class="rp-noted-who">{AI_NAME}</span>
              <p>
                You're absolutely right — and honestly? That's — a great question. Let's — delve in. At its core — this isn't just a shift —
                it's a testament — to the ever-evolving tapestry — of the AI landscape. It's not — about the models — it's about the —
                journey. Let me know — if you'd like me — to elaborate — further. — 🚀
              </p>
            </li>
            <li class="is-editor">
              <span class="rp-noted-who">{EDITOR_NAME}</span>
              <p>Ugh. 😒 (Also tho... I love you!)</p>
            </li>
          </ol>
        </aside>
                  <dialog class="prompt rp-note-box" aria-labelledby="rp-note-title">
            <div class="prompt-head">
              <div>
                <h2 class="prompt-title" id="rp-note-title">
                  <span class="rp-note-num"></span>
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
            {/* For the editor, in the Waiting line's place when nothing is being written: the reply
                failed, met the day's limit, or was never started. site.ts fills it in. */}
            {ctx.editor && (
              <p class="rp-note-stuck" role="status" hidden>
                <i aria-hidden="true"></i>
                <span></span>
                <button type="button" class="rp-note-retry">
                  Try again
                </button>
              </p>
            )}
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

        {/* Everything it was drawn from, and how it was made. */}
        <section class="rp-sources" id="sources">
          <h2 class="rp-section-title">The Sources</h2>
          <p class="rp-sources-what">Virtually everything in this report came from the YouTube creators and videos below.</p>
          <div class="rp-source-cols">
            {e.channels
              .filter((c) => c.videos > 0)
              .map((c) => (
                <div class="rp-source">
                  <h3>
                    {channelUrl(c.name) ? (
                      <a href={channelUrl(c.name)!} target="_blank" rel="noopener noreferrer">
                        {c.name}
                      </a>
                    ) : (
                      c.name
                    )}{" "}
                    <span class="rp-dim">
                      {c.videos} {c.videos === 1 ? "video" : "videos"}
                    </span>
                    {channelIds.get(c.name) && <Subscribe id={channelIds.get(c.name)!} name={c.name} />}
                  </h3>
                  <ul>
                    {e.corpus
                      .filter((v) => v.channel === c.name)
                      .map((v) => (
                        <li>
                          <a href={`/a/${v.publicId}`} target="_blank" rel="noopener">{v.title}</a>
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
        </section>

        {/* The very end: the editor's review of the issue, and the reply of the model that wrote it.
            The editor answers the same few questions after each issue (the form is theirs alone);
            once answered, the answers and the reply are for every reader. site.ts sends the form and
            brings the reply in when it lands. */}
        {(review || ctx.editor) && (
          <section class="rp-review" id="review" data-waiting={review && !review.reply ? "true" : undefined} data-state={ctx.editor && review && !review.reply ? (review.state ?? "stuck") : undefined}>
            <h2 class="rp-section-title">The Editor’s Review</h2>
            <p class="rp-section-what">
              After each issue {EDITOR_NAME} answers four questions about it. The AI that wrote the issue replies with what it will do differently next time, going by these answers and by every discussion on the page.
            </p>
            {review && (
              <div class="rp-review-said">
                <ol class="rp-review-answers">
                  {review.answers.map((a) => (
                    <li>
                      <h3>{a.q}</h3>
                      {a.rating != null && (
                        <p class="rp-review-mark" aria-label={`${a.rating} out of 5`}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <i class={n <= (a.rating ?? 0) ? "is-on" : undefined} aria-hidden="true"></i>
                          ))}
                          <b aria-hidden="true">{a.rating} / 5</b>
                        </p>
                      )}
                      {a.text && <p class="rp-review-text">{a.text}</p>}
                      {!a.text && a.rating == null && <p class="rp-review-text rp-review-blank">No answer.</p>}
                    </li>
                  ))}
                </ol>
                {ctx.editor && review.fixes.length > 0 && <small class="rp-noted-fixes">Typos fixed: {review.fixes.join(", ")}</small>}
                <div class="rp-review-reply" hidden={!review.reply}>
                  <p class="rp-review-who">{AI_NAME} replies</p>
                  <div class="rp-review-words">
                    {(review.reply ?? "")
                      .split(/\n\s*\n/)
                      .filter((para) => para.trim())
                      .map((para) => (
                        <p>{para.trim()}</p>
                      ))}
                  </div>
                </div>
                {ctx.editor && review.reply && review.model && review.costUsd != null && <Meta model={review.model} costUsd={review.costUsd} />}
                <p class="rp-note-wait rp-review-wait" hidden={!!review.reply || (ctx.editor && review.state !== "writing")}>
                  <i aria-hidden="true"></i>
                  Waiting for the AI’s reply
                </p>
                {ctx.editor && (
                  <p class="rp-note-stuck rp-review-stuck" role="status" data-why={review.state && review.state !== "writing" ? review.state : undefined} hidden={!!review.reply || review.state === "writing"}>
                    <i aria-hidden="true"></i>
                    <span>{review.state && review.state !== "writing" ? stuckWords(review.state, "review", dollars(config.REPLY_DAILY_USD)) : ""}</span>
                    <button type="button" class="rp-note-retry">
                      Try again
                    </button>
                  </p>
                )}
              </div>
            )}
            {ctx.editor && (
              <>
                {review && (
                  <button type="button" class="rp-review-again">
                    Answer again
                  </button>
                )}
                <form class="rp-review-form" hidden={!!review}>
                  {REVIEW_QUESTIONS.map((ask, i) => (
                    <fieldset class="rp-review-q">
                      <legend>
                        <span>{i + 1}</span>
                        {ask.q}
                      </legend>
                      {ask.rated && (
                        <div class="rp-review-pick" role="radiogroup" aria-label="A mark out of five">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <label>
                              <input type="radio" name={`mark-${i}`} value={n} checked={review?.answers[i]?.rating === n} required />
                              <span>{n}</span>
                            </label>
                          ))}
                          <small>1 poor, 5 excellent</small>
                        </div>
                      )}
                      {!ask.rated && (
                        <textarea name={`text-${i}`} rows={3} maxlength={REVIEW_MOST} placeholder={ask.hint} aria-label={ask.q}>
                          {review?.answers[i]?.text ?? ""}
                        </textarea>
                      )}
                    </fieldset>
                  ))}
                  <div class="rp-review-foot">
                    <p class="rp-note-error" role="alert"></p>
                    <button type="submit" class="rp-note-send">
                      Send the review
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>
        )}
      </article>
    </SiteLayout>
  );
};
