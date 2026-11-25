import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { HideMark } from "./MarkButtons.js";
import type { Viewer } from "../../auth/session.js";
import type { HiddenName } from "../../admin.js";
import { KINDS, RANGES, ofKind, type Board, type Kind, type Range, type Said, type Thing } from "../../trends.js";

// Trends: what every analysed video, taken together, is talking about (the numbers: src/web/trends.ts).
// From the top: the most talked-about tool, with how it came up; the tools picking up and the new
// ones; the frontier labs' models side by side; the words to know; the full ranked board, a tab per
// kind; and the takes more than one channel makes. Each thing has a page of its own (TrendPage, below):
// what every video said about it, a link to each moment, and what comes up with it.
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
const LABS: { key: string; name: string }[] = [
  { key: "anthropic", name: "Anthropic" },
  { key: "openai", name: "OpenAI" },
  { key: "google", name: "Google" },
];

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
          .slice(0, 6);
  const most = Math.max(1, ...rising.map((t) => Math.max(t.videos, t.before)));
  const fresh = since == null ? [] : tools.filter((t) => t.first.getTime() >= since).slice(0, 6);
  const labs = LABS.map((l) => ({ ...l, models: board.labModels.filter((t) => t.lab === l.key).slice(0, 4) })).filter((l) => l.models.length);
  // Only the kinds there is something of get a tab.
  const kinds = KINDS.filter((k) => ofKind(board, k.key).length > 0);
  const terms = ofKind(board, "terms")
    .filter((t) => t.what)
    .slice(0, 8);
  return (
    <SiteLayout title="Trends" current="trends" viewer={viewer}>
      <article class="analysis trends">
        <div class="analysis-head">
          <TrendsIcon />
          <h1 class="analysis-title">Trends</h1>
        </div>
        <RangeBar range={r} path="/trends" />
        {board.videos === 0 ? (
          <p class="analysis-summary">No videos came out {inRange(r)}. Try a longer range.</p>
        ) : (
          <>
            <p class="tr-intro">
              What {r.days == null ? "all " : ""}{plural(board.videos, "video", "videos")} from {plural(board.channels, "channel", "channels")}{r.days == null ? "" : ` published ${inRange(r)}`} are talking about, ranked by how many different channels bring each thing up. Only what at least one video is about counts, not what they all mention in passing.
              {hiddenLists && hiddenLists.everyone.length > 0 && (
                <>
                  {" "}
                  {/* A link, not a button, so it wraps with the sentence (a button moves down whole). */}
                  (<a href="#what-is-hidden" class="tr-hidden-open" role="button" aria-haspopup="dialog">{hiddenLists.everyone.length} obvious and ubiquitous tools, terms, and tips were intentionally hidden.</a>)
                </>
              )}
            </p>

            {spotlight && (
              <section class="tr-spot">
                <div class="tr-spot-main">
                  <p class="tr-kicker">Most talked about {inRange(r)}</p>
                  <h2 class="tr-spot-name">
                    <a href={pageOf(spotlight.thing)}>{spotlight.thing.name}</a>
                  </h2>
                  <span class={`chip chip-${COLOR[spotlight.thing.kind]}`}>{ONE[spotlight.thing.kind]}</span>
                  {spotlight.thing.what && <p class="tr-spot-what">{spotlight.thing.what}</p>}
                  <p class="tr-spot-n">
                    <b>{spotlight.thing.channels}</b> of {board.channels} channels · {plural(spotlight.thing.videos, "video", "videos")}
                  </p>
                  <p class="tr-dots" aria-hidden="true">
                    {Array.from({ length: board.channels }, (_, i) => (
                      <i class={i < spotlight.thing.channels ? "is-on" : undefined}></i>
                    ))}
                  </p>
                </div>
                <div class="tr-spot-said">
                  <h3 class="tr-label">How it came up</h3>
                  <ol class="tr-said">
                    {spotlight.said.slice(0, 3).map((s) => (
                      <li>
                        <Moment s={s} />
                        <div>
                          <p>{s.context}</p>
                          <p class="tr-from">
                            <b>{s.channel}</b> · {s.title}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <a class="tr-more" href={pageOf(spotlight.thing)}>
                    All {plural(spotlight.thing.videos, "video", "videos")}, and what comes up with it →
                  </a>
                </div>
              </section>
            )}

            {since == null && <p class="tr-note">Choose a shorter range to see which tools are picking up and which are new.</p>}
            {(rising.length > 0 || fresh.length > 0) && (
              <div class="tr-pair">
                {rising.length > 0 && (
                  <section class="tr-box">
                    <Head title="Tools picking up" what={`Videos in the past ${SPAN[r.key]}, against the ${SPAN[r.key]} before`} color="blue" />
                    <ol class="tr-rows">
                      {rising.map((t) => (
                        <li class="tr-rise">
                          <a href={pageOf(t)}>{t.name}</a>
                          <span class="tr-spark" aria-hidden="true">
                            <i style={`height: ${Math.max(2, Math.round((t.before / most) * 24))}px`}></i>
                            <i class="is-now" style={`height: ${Math.max(2, Math.round((t.videos / most) * 24))}px`}></i>
                          </span>
                          <span class="tr-delta" aria-label={`${t.before} videos before, ${t.videos} in the past ${SPAN[r.key]}`}>
                            +{t.videos - t.before}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
                {fresh.length > 0 && (
                  <section class="tr-box">
                    <Head title="New tools on the radar" what={`First turned up in the past ${SPAN[r.key]}`} color="blue" />
                    <ol class="tr-rows">
                      {fresh.map((t) => (
                        <li class="tr-new">
                          <p>
                            <a href={pageOf(t)}>{t.name}</a>
                            <span class="tr-dim">
                              {day(t.first)} · {plural(t.channels, "channel", "channels")}
                            </span>
                          </p>
                          {t.what && <p class="tr-def">{t.what}</p>}
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
              </div>
            )}

            {labs.length > 0 && (
              <section class="tr-box tr-wide">
                <Head title="The model race" what={`Which of each frontier lab's models the channels bring up ${inRange(r)}`} color="purple" />
                <div class="tr-labs">
                  {labs.map((l) => (
                    <div class="tr-lab">
                      <h3>
                        {l.name}
                      </h3>
                      <ol>
                        {l.models.map((m) => (
                          <li>
                            {board.things.some((t) => t.id === m.id) ? <a href={pageOf(m)}>{m.name}</a> : <span>{m.name}</span>}
                            <Bar n={m.channels} of={board.channels} />
                            <span class="tr-n">{m.channels}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
                <p class="tr-foot">Bars are channels out of {board.channels}.</p>
              </section>
            )}

            {terms.length > 0 && (
              <section class="tr-box tr-wide">
                <Head title="Words to know" what={`The jargon the most channels used ${inRange(r)}, in plain words`} color="orange" />
                <dl class="tr-terms">
                  {terms.map((t) => (
                    <div>
                      <dt>
                        <a href={pageOf(t)}>{t.name}</a>
                        <span class="tr-dim">{plural(t.channels, "channel", "channels")}</span>
                      </dt>
                      <dd>{t.what}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            <section class="tr-box tr-wide tr-board" id="board" data-kind="tools">
              <Head title="The full board" what={`Everything ${inRange(r)}, ranked by how many channels bring it up. One kind at a time.`} color="yellow" />
              <div class="tr-tabs" role="group" aria-label="Kind">
                {kinds.map((k) => (
                  <button type="button" class="tr-tab" data-kind={k.key} aria-pressed={k.key === "tools" ? "true" : "false"}>
                    {k.title} <b>{ofKind(board, k.key).length}</b>
                  </button>
                ))}
              </div>
              {kinds.map((k) => (
                <table class="tr-table" data-kind={k.key}>
                  <thead>
                    <tr>
                      <th scope="col" class="tr-c-n">
                        #
                      </th>
                      <th scope="col">Name</th>
                      <th scope="col" class="tr-c-what">
                        What it is
                      </th>
                      <th scope="col" class="tr-c-ch">
                        Channels of {board.channels}
                      </th>
                      <th scope="col" class="tr-c-v">
                        Videos
                      </th>
                      <th scope="col" class="tr-c-hide">
                        <span class="sr-only">Hide</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {ofKind(board, k.key)
                      .slice(0, 40)
                      .map((t, i) => (
                        <tr class="trend-row">
                          <td class="tr-c-n">{i + 1}</td>
                          <td class="tr-c-name">
                            <a href={pageOf(t)}>{t.name}</a>
                          </td>
                          <td class="tr-c-what">{t.what}</td>
                          <td class="tr-c-ch">
                            <Bar n={t.channels} of={board.channels} />
                            <span class="tr-n">{t.channels}</span>
                          </td>
                          <td class="tr-c-v">{t.videos}</td>
                          <td class="tr-c-hide">
                            <HideMark id={t.item} name={t.name} hidden={false} tips noun={ONE[k.key].toLowerCase()} />
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              ))}
            </section>

            {board.takes.length > 0 && (
              <section class="tr-box tr-wide">
                <Head title="Ideas going around" what={`Tips and takes more than one channel made ${inRange(r)}`} color="green" />
                <ol class="tr-takes">
                  {board.takes.slice(0, 10).map((t) => (
                    <li>
                      <p>{t.text}</p>
                      <p class="tr-from">
                        <Moment s={t} />
                        <span>
                          {plural(t.channels.length, "channel", "channels")}: {t.channels.join(", ")}
                        </span>
                      </p>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </>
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

// A rising line of three bars.
const TrendsIcon: FC = () => (
  <svg class="analysis-icon" viewBox="0 0 32 24" role="img" aria-label="Trends">
    <path fill="currentColor" d="M2 14h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Zm11-7h6a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm11-7h6a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2Z" />
  </svg>
);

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
