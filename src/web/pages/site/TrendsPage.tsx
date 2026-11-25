import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { HideMark } from "./MarkButtons.js";
import type { Viewer } from "../../auth/session.js";
import type { HiddenName } from "../../admin.js";
import { KINDS, RANGES, ofKind, type Board, type Kind, type Range, type Said, type Thing } from "../../trends.js";

// Trends: what every analysed video, taken together, is talking about (the numbers: src/web/trends.ts).
// Kept short on purpose: the title and the range; the most talked-about tool; three lists of five
// (tools picking up, new tools, words to know); four ideas going around; and a way into what is
// hidden. Each thing has a page of its own (TrendPage, below): what every video said about it, a
// link to each moment, and what comes up with it.
// The kinds never share a list. What is hidden, for everyone or by the person looking, is already
// gone from the board this is given.

const COLOR: Record<Kind, string> = { tools: "blue", models: "purple", companies: "pink", platforms: "grey", terms: "orange" };
const ONE: Record<Kind, string> = Object.fromEntries(KINDS.map((k) => [k.key, k.one])) as Record<Kind, string>;
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const clock = (s: number): string => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};
const day = (d: Date): string => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
// The range in words: "the past 2 weeks", and the length alone ("2 weeks") for "the 2 weeks before".
const SPAN: Record<string, string> = { "7d": "week", "14d": "2 weeks", "30d": "month" };
const inRange = (r: Range): string => (r.days == null ? "so far" : `in the past ${SPAN[r.key]}`);
// A thing's page, in the same range.
let rangeKey = "14d";
const pageOf = (t: Thing): string => `/trends/${encodeURIComponent(t.id)}?range=${rangeKey}`;
// The one switch for the whole page: every number on it is counted over the range chosen here.
const RangeBar: FC<{ range: Range; path: string }> = ({ range, path }) => (
  <nav class="tr-range" aria-label="Time range">
    <span class="tr-range-label">Showing</span>
    <span class="tr-range-opts">
      {RANGES.map((r) => (
        <a href={`${path}?range=${r.key}`} aria-current={r.key === range.key ? "true" : undefined}>
          <span class="tr-long">{r.label}</span>
          <span class="tr-short" aria-hidden="true">{r.short}</span>
        </a>
      ))}
    </span>
  </nav>
);
const moment = (publicId: string, seconds: number): string => `/a/${publicId}#t=${seconds}`;

// A section's heading: a dark strip with the kind's colour at its end.
const Head: FC<{ title: string; what?: string; color?: string; id?: string }> = ({ title, what, color = "yellow", id }) => (
  <div class="tr-head" style={`--tr-tab: var(--${color})`}>
    <div>
      <h2 class="tr-title" id={id}>
        {title}
      </h2>
      {what && <p class="tr-what">{what}</p>}
    </div>
  </div>
);
// A bar for a share: `n` out of `of`.
const Bar: FC<{ n: number; of: number }> = ({ n, of }) => (
  <span class="tr-bar" aria-hidden="true">
    <span style={`width: ${Math.max(3, Math.round((n / Math.max(1, of)) * 100))}%`}></span>
  </span>
);
// The moment in a video, as a dark button: it opens the video's page there, playing.
const Moment: FC<{ s: Said | { publicId: string; seconds: number } }> = ({ s }) => (
  <a class="tr-moment" href={moment(s.publicId, s.seconds)} aria-label={`Watch from ${clock(s.seconds)}`}>
    <svg viewBox="0 0 10 10" aria-hidden="true">
      <path d="M2 1l7 4-7 4z" fill="currentColor" />
    </svg>
    {clock(s.seconds)}
  </a>
);

// One short list: a kind's colour, a heading with a rule under it, five names
// each with a muted count (the first count says what it counts, the rest are bare).
const Column: FC<{ title: string; color: string; rows: { thing: Thing; n: string }[] }> = ({ title, color, rows }) => (
  <section class="ts-col">
    <h2 class="ts-h">
      <i style={`background: var(--${color})`} aria-hidden="true"></i>
      {title}
    </h2>
    <ol class="ts-list">
      {rows.map((r) => (
        <li>
          <a href={pageOf(r.thing)}>{r.thing.name}</a>
          <span class="ts-n">{r.n}</span>
        </li>
      ))}
    </ol>
  </section>
);

export const TrendsPage: FC<{ board: Board; spotlight: { thing: Thing; said: Said[] } | null; viewer?: Viewer | null; hiddenLists?: { everyone: HiddenName[]; mine: HiddenName[] | null } }> = ({ board, spotlight, viewer, hiddenLists }) => {
  rangeKey = board.range.key;
  const r = board.range;
  const tools = ofKind(board, "tools");
  const since = r.days == null ? null : Date.now() - r.days * 864e5;
  // What is picking up, and what is new, only mean something against a stretch of time.
  const rising =
    since == null
      ? []
      : tools
          .filter((t) => t.videos > t.before)
          .sort((a, b) => b.videos - b.before - (a.videos - a.before) || b.videos - a.videos || b.channels - a.channels)
          .slice(0, 5);
  const fresh = since == null ? [] : tools.filter((t) => t.first.getTime() >= since).slice(0, 5);
  const terms = ofKind(board, "terms").slice(0, 5);
  const spot = spotlight?.thing ?? null;
  return (
    <SiteLayout title="Trends" current="trends" viewer={viewer}>
      <article class="analysis trends ts">
        {/* The title, and the one switch for the whole page: every number is counted over this range. */}
        <div class="ts-top">
          <h1 class="ts-title">Trends</h1>
          <RangeBar range={r} path="/trends" />
        </div>
        {board.videos === 0 ? (
          <p class="analysis-summary">No videos came out {inRange(r)}. Try a longer range.</p>
        ) : (
          <>
            {spot && (
              // The most talked-about tool: what it is, how many of the channels bring it up, and its page.
              <section class="ts-spot">
                <div>
                  <p class="ts-kicker">Most talked about</p>
                  <p class="ts-spot-name">
                    <a href={pageOf(spot)}>{spot.name}</a>
                    <span class={`chip chip-${COLOR[spot.kind]}`}>{ONE[spot.kind]}</span>
                  </p>
                  {spot.what && <p class="ts-spot-what">{spot.what}</p>}
                </div>
                <div class="ts-spot-side">
                  <p class="ts-spot-n">
                    {spot.channels} <span>of {board.channels} channels</span>
                  </p>
                  <p class="ts-dots" aria-hidden="true" style={`grid-template-columns: repeat(${board.channels}, minmax(0, 1fr))`}>
                    {Array.from({ length: board.channels }, (_, i) => (
                      <i class={i < spot.channels ? "is-on" : undefined}></i>
                    ))}
                  </p>
                  <a class="ts-spot-go" href={pageOf(spot)}>
                    See all {plural(spot.videos, "video", "videos")} →
                  </a>
                </div>
              </section>
            )}

            <div class="ts-cols">
              {since == null ? (
                <p class="ts-note">Choose a week, 2 weeks or a month to see which tools are picking up and which are new.</p>
              ) : (
                <>
                  <Column title="Tools picking up" color="blue" rows={rising.map((t, i) => ({ thing: t, n: i === 0 ? `+${t.videos - t.before} videos` : `+${t.videos - t.before}` }))} />
                  <Column title="New tools" color="blue" rows={fresh.map((t, i) => ({ thing: t, n: i === 0 ? plural(t.channels, "channel", "channels") : String(t.channels) }))} />
                </>
              )}
              <Column title="Words to know" color="orange" rows={terms.map((t, i) => ({ thing: t, n: i === 0 ? plural(t.channels, "channel", "channels") : String(t.channels) }))} />
            </div>

            {board.takes.length > 0 && (
              <section class="ts-col ts-ideas">
                <h2 class="ts-h">
                  <i style="background: var(--green)" aria-hidden="true"></i>
                  Ideas going around
                </h2>
                <ol class="ts-list">
                  {board.takes.slice(0, 4).map((t) => (
                    <li>
                      <Moment s={t} />
                      <a class="ts-take" href={moment(t.publicId, t.seconds)}>
                        {t.text}
                      </a>
                      <span class="ts-n ts-who">{t.channels.join(", ")}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </>
        )}
        {hiddenLists && hiddenLists.everyone.length + (hiddenLists.mine?.length ?? 0) > 0 && (
          <p class="ts-foot">
            {/* The way into the list of what is left out on purpose (site.ts opens it). */}
            <a href="#what-is-hidden" class="tr-hidden-open" role="button" aria-haspopup="dialog">
              What’s hidden from Trends
            </a>
          </p>
        )}
      </article>
      {hiddenLists && <HiddenBox lists={hiddenLists} signedIn={!!viewer} />}
    </SiteLayout>
  );
};

// One thing: what it is, how widely it comes up, what every video said about it (each opening the
// video at that moment), the things of its own kind the same videos name, and the video to start with.
export const TrendPage: FC<{ thing: Thing; board: Board; said: Said[]; withs: { thing: Thing; n: number }[]; asked: Range; viewer?: Viewer | null }> = ({ thing, board, said, withs, asked, viewer }) => {
  rangeKey = board.range.key;
  const r = board.range;
  const rank = ofKind(board, thing.kind).findIndex((t) => t.id === thing.id) + 1;
  const start = said.find((s) => s.key) ?? said[0];
  return (
    <SiteLayout title={`${thing.name} · Trends`} current="trends" viewer={viewer}>
      <article class="analysis trends tr-thing">
        <a class="tr-back" href={`/trends?range=${r.key}`}>
          ← Trends
        </a>
        <RangeBar range={asked} path={`/trends/${encodeURIComponent(thing.id)}`} />
        {asked.key !== r.key && <p class="tr-note">{thing.name} was not talked about {inRange(asked)}. Showing all time instead.</p>}
        <div class="tr-thing-head">
          <span class={`chip chip-${COLOR[thing.kind]}`}>{ONE[thing.kind]}</span>
          <h1 class="tr-thing-name">{thing.name}</h1>
          {thing.what && <p class="tr-spot-what">{thing.what}</p>}
          {/* A tool's own site, up front: it is the first thing someone reading about a tool wants. */}
          {thing.kind !== "terms" && thing.link && (
            <a class="tr-visit" href={thing.link} target="_blank" rel="noopener noreferrer">
              Visit {siteName(thing.link)}
              <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>
        <div class="tr-stats">
          <p>
            <b>
              {thing.channels}
              <small> / {board.channels}</small>
            </b>
            Channels
          </p>
          <p>
            <b>{thing.videos}</b>Videos
          </p>
          {rank > 0 && (
            <p>
              <b>#{rank}</b>Of all {KINDS.find((k) => k.key === thing.kind)!.title.toLowerCase()}
            </p>
          )}
          {r.days != null && (
            <p>
              <b>{thing.before}</b>Videos, the {SPAN[r.key]} before
            </p>
          )}
        </div>
        <div class="tr-thing-cols">
          <section class="tr-box tr-thing-said">
            <Head title="What the videos said" what={`${r.days == null ? "Every video" : `The videos ${inRange(r)}`}, newest first. Each opens the video at the moment it comes up.`} color={COLOR[thing.kind]} />
            <ol class="tr-said">
              {said.map((s) => (
                <li>
                  <Moment s={s} />
                  <div>
                    <p>{s.context}</p>
                    <p class="tr-from">
                      <b>{s.channel}</b> · <a href={`/a/${s.publicId}`}>{s.title}</a> · {day(s.at)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <aside class="tr-thing-side">
            {withs.length > 0 && (
              <section class="tr-box">
                <Head title="Comes up with" what={`Of the videos that name ${thing.name}, how many also name these ${KINDS.find((k) => k.key === thing.kind)!.title.toLowerCase()}`} color={COLOR[thing.kind]} />
                <ol class="tr-rows">
                  {withs.map((w) => (
                    <li class="tr-with">
                      <a href={pageOf(w.thing)}>{w.thing.name}</a>
                      <Bar n={w.n} of={thing.videos} />
                      <span class="tr-n">{w.n}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {start && (
              <section class="tr-box">
                <Head title="Start here" what={start.key ? "A video about it" : "The latest video to name it"} color="green" />
                <div class="tr-start">
                  <a href={moment(start.publicId, start.seconds)}>{start.title}</a>
                  <p class="tr-dim">
                    {start.channel} · from {clock(start.seconds)}
                  </p>
                </div>
              </section>
            )}
            {thing.kind === "terms" && thing.link && (
              <a class="tr-site" href={thing.link} target="_blank" rel="noopener noreferrer">
                {thing.link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")} ↗
              </a>
            )}
          </aside>
        </div>
      </article>
    </SiteLayout>
  );
};

// "blender.org" from "https://www.blender.org/download/": the site, not the page.
const siteName = (link: string): string => {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
};

// What is left off the board, read-only, from the line under the intro: what is
// hidden for everyone (the obvious and the everywhere: YouTube, ChatGPT...),
// and, for someone signed in, what they hid themselves.
const HIDDEN_WORD: Record<string, { word: string; color: string }> = {
  tool: { word: "Tool", color: "blue" },
  term: { word: "Term", color: "orange" },
  argument: { word: "Tip", color: "green" },
  person: { word: "Person", color: "grey" },
};
const HiddenList: FC<{ items: HiddenName[] }> = ({ items }) => (
  <table class="tr-hidden-table">
    <thead>
      <tr>
        <th scope="col">Name</th>
        <th scope="col">Kind</th>
      </tr>
    </thead>
    <tbody>
      {items.map((h) => (
        <tr>
          <td class="tr-hidden-name">{h.name}</td>
          <td>{HIDDEN_WORD[h.kind]?.word ?? h.kind}</td>
        </tr>
      ))}
    </tbody>
  </table>
);
const HiddenBox: FC<{ lists: { everyone: HiddenName[]; mine: HiddenName[] | null }; signedIn: boolean }> = ({ lists, signedIn }) => (
  <dialog class="prompt about tr-hidden-box" aria-labelledby="tr-hidden-title">
    <div class="prompt-head">
      <div>
        <h2 class="prompt-title" id="tr-hidden-title">
          What’s Hidden from Trends
        </h2>
      </div>
      <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        </svg>
      </button>
    </div>
    <div class="about-body">
      <h3 class="tr-hidden-h">
        Hidden for everyone <b>{lists.everyone.length}</b>
      </h3>
      <HiddenList items={lists.everyone} />
      <h3 class="tr-hidden-h">
        Hidden by you {lists.mine && <b>{lists.mine.length}</b>}
      </h3>
      {!signedIn || !lists.mine ? (
        <p class="tr-hidden-p">Sign in to hide tools, terms and tips just for yourself.</p>
      ) : lists.mine.length === 0 ? (
        <p class="tr-hidden-p">Nothing yet. Press the eye on any insight to hide it for yourself.</p>
      ) : (
        <>
          <p class="tr-hidden-p">
            Hidden only for you. Show any of them again in your <a href="/notebook#hidden">Notebook</a>.
          </p>
          <HiddenList items={lists.mine} />
        </>
      )}
    </div>
  </dialog>
);
