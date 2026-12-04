import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import type { EntityKind } from "../../../db/schema.js";
import type { Viewer } from "../../auth/session.js";
import type { Defaults, FoundThing } from "../../admin.js";
import type { LibraryRow } from "../../routes/analyses.js";
import type { Thing } from "../../names.js";
import { GROUPS, type Followed } from "../../../ingest/followed.js";
import type { Check, VideoNow } from "../../../ingest/checks.js";
import type { Draft } from "../../editionDrafts.js";
import type { Job } from "../../editionJobs.js";
import { hintFor } from "../../../shared/draftDays.js";
import { windowSpan } from "./ReportPage.js";

// The site's settings (/admin), for administrators. It is laid out like any
// settings page: the sections listed down the left, in groups, and the one
// that is open on the right. Each section is a page of its own
// (/admin/<id>), made of "settings": a title and its controls, with no
// explanatory text. To add a section, add it to ADMIN_SECTIONS and give it a
// body below; the list at the left and the routes follow.
//
// Nothing here needs scripts: every control is a form that posts and comes
// back with a line saying what was done (src/web/routes/admin.tsx).

export const ADMIN_SECTIONS = [
  { id: "drafts", group: "Field Notes", title: "Drafts" },
  { id: "hidden", group: "Accounts", title: "Hidden for Everyone" },
  { id: "channels", group: "Analyses", title: "YouTube Channels" },
  { id: "checks", group: "Analyses", title: "Channel Checks" },
  { id: "rerun", group: "Analyses", title: "Rerun an Analysis" },
  { id: "names", group: "Analyses", title: "Names and Nicknames" },
] as const;
export type AdminSectionId = (typeof ADMIN_SECTIONS)[number]["id"];

const KIND: Record<EntityKind, { word: string; color: string }> = {
  tool: { word: "Tool", color: "blue" },
  term: { word: "Term", color: "orange" },
  argument: { word: "Tip & Take", color: "green" },
  person: { word: "Person", color: "grey" },
};

type HiddenData = { defaults: Defaults; q: string; found: FoundThing[] };
type NamesData = { q: string; things: Thing[] };
type ChannelsData = { channels: Followed[]; videos: Map<string, number> };
type ChecksData = { checks: Check[]; videos: Map<string, VideoNow> };
// The unpublished drafts, the number the next one published will get, the drafts being written or
// not written (the newest first), and what the New Draft box opens with: its two days, and today (UTC).
export type DraftsData = { drafts: Draft[]; next: number; jobs: Job[]; days: { from: string; to: string; today: string } };

export const AdminPage: FC<{ viewer: Viewer; section: AdminSectionId; note: string | null; hidden: HiddenData; videos: LibraryRow[]; names: NamesData | null; channels?: ChannelsData | null; checks?: ChecksData | null; drafts?: DraftsData | null }> = ({ viewer, section, note, hidden, videos, names, channels, checks, drafts }) => {
  const open = ADMIN_SECTIONS.find((s) => s.id === section)!;
  const groups = [...new Set(ADMIN_SECTIONS.map((s) => s.group))];
  return (
    <SiteLayout title="Admin" current="admin" viewer={viewer}>
      <article class="analysis admin">
        <div class="analysis-head">
          <GearIcon />
          <h1 class="analysis-title">Admin</h1>
        </div>
        <div class="adm">
          <nav class="adm-nav" aria-label="Settings">
            {groups.map((group) => (
              <div class="adm-group">
                <p class="adm-group-name">{group}</p>
                {ADMIN_SECTIONS.filter((s) => s.group === group).map((s) => (
                  <a href={`/admin/${s.id}`} aria-current={s.id === section ? "page" : undefined}>
                    {s.title}
                  </a>
                ))}
              </div>
            ))}
          </nav>
          <div class="adm-body">
            <header class={section === "drafts" ? "adm-head adm-head-acts" : "adm-head"}>
              <h2>{open.title}</h2>
              {section === "drafts" && drafts && (
                <button type="button" class="adm-btn adm-new" aria-haspopup="dialog" disabled={drafts.jobs.some((j) => j.status === "writing")} title={drafts.jobs.some((j) => j.status === "writing") ? "A draft is being written" : undefined} data-from={drafts.days.from} data-to={drafts.days.to} data-today={drafts.days.today}>
                  New draft
                </button>
              )}
            </header>
            {note && (
              <p class="adm-note" role="status">
                {note}
              </p>
            )}
            {section === "channels" && channels && <ChannelsSection {...channels} />}
            {section === "checks" && checks && <ChecksSection {...checks} />}
            {section === "drafts" && drafts && <DraftsList {...drafts} />}
            {section === "hidden" && <HiddenSection {...hidden} />}
            {section === "rerun" && <RerunSection videos={videos} />}
            {section === "names" && names && <NamesSection {...names} />}
          </div>
        </div>
      </article>
      {section === "drafts" && drafts && <NewDraftBox {...drafts.days} />}
    </SiteLayout>
  );
};

// One setting: its title, and its controls under it.
const Setting: FC<{ title: string; children?: unknown }> = ({ title, children }) => (
  <section class="adm-set">
    <h3>{title}</h3>
    {children}
  </section>
);

// A small form that is one button.
const Do: FC<{ action: string; id?: string; label: string; fields?: Record<string, string>; quiet?: boolean; confirm?: string; section?: AdminSectionId }> = ({ action, id, label, fields, quiet, confirm, section = "hidden" }) => (
  <form method="post" action={`/admin/${section}/${action}`} class="adm-do" data-confirm={confirm}>
    {id && <input type="hidden" name="id" value={id} />}
    {Object.entries(fields ?? {}).map(([name, value]) => (
      <input type="hidden" name={name} value={value} />
    ))}
    <button type="submit" class={quiet ? "adm-btn adm-btn-quiet" : "adm-btn"}>
      {label}
    </button>
  </form>
);

const HiddenSection: FC<HiddenData> = ({ defaults, q, found }) => {
  return (
    <>
      <Setting title="Hide a thing for everyone">
        <form method="get" action="/admin/hidden" class="adm-find">
          <input type="search" name="q" value={q} placeholder="Search" aria-label="Find a thing to add" autocomplete="off" spellcheck={false} />
          <button type="submit" class="adm-btn">
            Find
          </button>
        </form>
        {q && found.length > 0 && (
          <div class="nb-panel adm-panel">
            <table class="note-table adm-table">
              <tbody>
                {found.map((t) => (
                  <tr>
                    <td class="note-name">{t.name}</td>
                    <td class="note-col-kind">
                      <span class={`chip chip-${KIND[t.kind].color}`}>{KIND[t.kind].word}</span>
                    </td>
                    <td class="adm-col-acts">{t.listed ? <span class="adm-dim">Hidden for everyone</span> : <Do action="add" id={t.id} label="Hide for everyone" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Setting>

      <Setting title={`Hidden for everyone (${defaults.rows.length})`}>
        {defaults.rows.length === 0 ? (
          <p class="adm-empty">Nothing is hidden for everyone.</p>
        ) : (
          <div class="nb-panel adm-panel">
            <table class="note-table adm-table">
              <thead>
                <tr>
                  <th scope="col">Thing</th>
                  <th scope="col" class="note-col-kind">Kind</th>
                  <th scope="col" class="adm-col-acts">
                    <span class="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {defaults.rows.map((r) => (
                  <tr>
                    <td class="note-name">
                      {r.name}
                      {r.names.length > 0 && <span class="note-aka">Also: {r.names.slice(0, 3).join(" · ")}</span>}
                    </td>
                    <td class="note-col-kind">
                      <span class={`chip chip-${KIND[r.kind].color}`}>{KIND[r.kind].word}</span>
                    </td>
                    <td class="adm-col-acts">
                      <Do action="remove" id={r.entityId} label="Remove" quiet confirm={`Remove "${r.name}" from the list?`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Setting>
    </>
  );
};

// The YouTube channels the site follows: every new video on them is analysed by itself (every few
// hours), and the next issue of Field Notes is written from them. A channel added here counts from
// today; one taken off stays in the database, so the videos it gave keep their channel.
const shortDay = (d: Date): string => d.toLocaleDateString("en-US", { month: "numeric", day: "numeric", year: "2-digit", timeZone: "UTC" });
const ChannelsSection: FC<ChannelsData> = ({ channels, videos }) => {
  const on = channels.filter((c) => c.active);
  const off = channels.filter((c) => !c.active);
  return (
    <>
      <Setting title="Follow a channel">
        <p class="adm-what">Its new videos are analysed from today, and the next issue of Field Notes draws on them.</p>
        <form method="post" action="/admin/channels/add" class="adm-find adm-follow">
          <input type="text" name="channel" placeholder="YouTube address, @handle, or channel id" aria-label="The channel" autocomplete="off" spellcheck={false} required />
          <select name="group" aria-label="Group">
            {GROUPS.map((g) => (
              <option value={g.key}>{g.label}</option>
            ))}
          </select>
          <button type="submit" class="adm-btn">
            Follow
          </button>
        </form>
      </Setting>

      <Setting title={`Followed (${on.length})`}>
        {on.length === 0 ? (
          <p class="adm-empty">No channels are followed.</p>
        ) : (
          <div class="nb-panel adm-panel">
            <table class="note-table adm-table adm-channels">
              <thead>
                <tr>
                  <th scope="col">Channel</th>
                  <th scope="col" class="adm-col-since">Since</th>
                  <th scope="col" class="adm-col-n">Analyzed videos</th>
                  <th scope="col" class="adm-col-acts">
                    <span class="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {on.map((c) => (
                  <tr>
                    <td class="note-name">
                      <a href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noopener noreferrer">
                        {c.name}
                      </a>
                      {c.handle && <span class="note-aka">@{c.handle}</span>}
                      {c.lastError && (
                        <span class="adm-warn" title={c.lastError}>
                          Last look failed
                        </span>
                      )}
                    </td>
                    <td class="adm-col-since">{shortDay(c.from)}</td>
                    <td class="adm-col-n">{videos.get(c.id) ?? 0}</td>
                    <td class="adm-col-acts">
                      <Do section="channels" action="remove" id={c.id} label="Remove" quiet confirm={`Stop following ${c.name}? Its videos already analysed stay on the site.`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Setting>

      {off.length > 0 && (
        <Setting title={`Taken off (${off.length})`}>
          <div class="nb-panel adm-panel">
            <table class="note-table adm-table adm-channels">
              <tbody>
                {off.map((c) => (
                  <tr>
                    <td class="note-name">
                      <a href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noopener noreferrer">
                        {c.name}
                      </a>
                      {c.handle && <span class="note-aka">@{c.handle}</span>}
                    </td>
                    <td class="adm-col-acts">
                      <Do section="channels" action="back" id={c.id} label="Follow again" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Setting>
      )}
    </>
  );
};

// Every look at the followed channels for new videos, the latest first, for the last 14 days: when,
// what it found, and what it did. A look that did something opens to show each video, with where
// that video's analysis stands now.
const when = (d: Date): string => d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" }) + " UTC";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const CHECK_PARTS: { what: string; title: string }[] = [
  { what: "queued", title: "Queued for analysis" },
  { what: "retried", title: "Tried again (an earlier analysis had failed)" },
  { what: "held", title: "Held for the next check (the limit for one check was reached)" },
  { what: "unsure", title: "Left for the next check (YouTube would not say whether it is a Short)" },
  { what: "unknown", title: "Left for the next check (YouTube would not say how long it is)" },
];
const ChecksSection: FC<ChecksData> = ({ checks, videos }) => {
  const queued = checks.reduce((n, c) => n + (c.counts?.queued ?? 0), 0);
  return (
    <>
      <Setting title={`The last 14 days: ${plural(checks.length, "check", "checks")}, ${plural(queued, "video", "videos")} queued`}>
        {checks.length === 0 ? (
          <p class="adm-empty">No checks yet. The next one is at most 3 hours away.</p>
        ) : (
          <ol class="adm-checks">
            {checks.map((c) => {
              const k = c.counts;
              const did = [
                k?.queued ? plural(k.queued, "queued", "queued") : "",
                k?.retried ? `${k.retried} tried again` : "",
                k?.held ? `${k.held} held` : "",
                k?.failed ? plural(k.failed, "channel failed", "channels failed") : "",
              ].filter(Boolean);
              const head = (
                <>
                  <time class="adm-check-when" datetime={c.startedAt.toISOString()} data-local>
                    {when(c.startedAt)}
                  </time>
                  {c.trigger === "manual" && <span class="adm-check-tag">by hand</span>}
                  <span class={`adm-check-sum${c.error || k?.failed ? " is-bad" : did.length ? " is-did" : ""}`}>
                    {c.error ? "The check failed" : did.length ? did.join(" · ") : "Nothing new"}
                  </span>
                  <span class="adm-check-dim">
                    {k ? `${plural(k.channels, "channel", "channels")} · ${k.here} already here${k.shorts ? ` · ${plural(k.shorts, "Short", "Shorts")} skipped` : ""}${k.brief ? ` · ${k.brief} under 2 minutes skipped` : ""}` : ""}
                  </span>
                </>
              );
              if (!c.events.length && !c.error) return <li class="adm-check">{head}</li>;
              return (
                <li class="adm-check">
                  <details>
                    <summary>{head}</summary>
                    <div class="adm-check-body">
                      {c.error && <p class="adm-check-err">{c.error}</p>}
                      {CHECK_PARTS.map((part) => {
                        const these = c.events.filter((e) => e.what === part.what);
                        if (!these.length) return null;
                        return (
                          <>
                            <h4>{part.title}</h4>
                            <ul>
                              {these.map((e) => {
                                const now = e.videoId ? videos.get(e.videoId) : undefined;
                                return (
                                  <li>
                                    <span class="adm-check-ch">{e.channel}</span>
                                    {now ? <a href={`/a/${now.publicId}`}>{e.title}</a> : <a href={`https://www.youtube.com/watch?v=${e.videoId}`} target="_blank" rel="noopener noreferrer">{e.title}</a>}
                                    {now && part.what !== "held" && part.what !== "unsure" && part.what !== "unknown" && (
                                      <span class={`adm-check-now is-${now.status === "complete" ? "done" : now.status === "failed" ? "bad" : "busy"}`} title={now.error ?? undefined}>
                                        {now.status === "complete" ? "Analysed" : now.status === "failed" ? "Failed" : "In progress"}
                                      </span>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          </>
                        );
                      })}
                      {c.events.some((e) => e.what === "failed") && (
                        <>
                          <h4>Channels that could not be read</h4>
                          <ul>
                            {c.events
                              .filter((e) => e.what === "failed")
                              .map((e) => (
                                <li>
                                  <span class="adm-check-ch">{e.channel}</span>
                                  <span class="adm-check-err">{e.error}</span>
                                </li>
                              ))}
                          </ul>
                        </>
                      )}
                    </div>
                  </details>
                </li>
              );
            })}
          </ol>
        )}
      </Setting>
    </>
  );
};

// The issues of Field Notes the job has written and nobody has published yet, the newest first, with
// above them the drafts being written now and any that could not be written. The headline opens the
// draft's own page; Publish makes it public as the next issue, Delete takes it away with its notes.
// Both ask first. On a phone the window and the time it was made go under the headline instead of in
// columns of their own. A row being written has no link or button (it cannot be cancelled); one not
// written says why, and can be removed. This list is also what /admin/drafts/rows gives, for the page
// to bring itself up to date while a draft is being written (src/client/drafts.ts); `data-writing` says whether one is.
export const DraftsList: FC<DraftsData> = ({ drafts, next, jobs }) => (
  <section class="adm-set" data-writing={jobs.some((j) => j.status === "writing") ? "true" : "false"}>
    <h3>
      Unpublished (<span class="nd-count">{drafts.length}</span>)
    </h3>
    {drafts.length === 0 && jobs.length === 0 ? (
      <p class="adm-empty">No drafts.</p>
    ) : (
      <div class="nb-panel adm-panel">
        <table class="note-table adm-table adm-drafts">
          <thead>
            <tr>
              <th scope="col">Draft</th>
              <th scope="col" class="adm-col-covers">Covers</th>
              <th scope="col" class="adm-col-made">Made</th>
              <th scope="col" class="adm-col-acts">
                <span class="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => {
              const covers = windowSpan(j.from, j.to);
              const made = j.startedAt.toISOString();
              return (
                <tr data-row={j.status} data-job={j.id}>
                  <td class="note-name">
                    {j.status === "writing" ? (
                      <span class="adm-writing" role="status">
                        <i aria-hidden="true"></i>Being written
                      </span>
                    ) : (
                      <>
                        <span class="adm-failed">Not written</span>
                        <span class="adm-why">{j.reason}</span>
                      </>
                    )}
                    <span class="adm-draft-meta">
                      <span>{covers}</span> ·{" "}
                      {j.status === "writing" && "Started "}
                      <time datetime={made} data-local>
                        {when(j.startedAt)}
                      </time>
                    </span>
                  </td>
                  <td class="adm-col-covers">{covers}</td>
                  <td class="adm-col-made">
                    <time datetime={made} data-local>
                      {when(j.startedAt)}
                    </time>
                  </td>
                  <td class="adm-col-acts">{j.status === "failed" && <Do section="drafts" action="remove" id={j.id} label="Remove" quiet />}</td>
                </tr>
              );
            })}
            {drafts.map((d) => {
              const covers = windowSpan(d.window.from, d.window.to);
              const made = d.createdAt.toISOString();
              return (
                <tr>
                  <td class="note-name">
                    <a class="adm-link" href={`/report/${d.slug}`}>
                      {d.headline}
                    </a>
                    <span class="note-aka">/report/{d.slug}</span>
                    <span class="adm-draft-meta">
                      <span>{covers}</span> ·{" "}
                      <time datetime={made} data-local>
                        {when(d.createdAt)}
                      </time>
                    </span>
                  </td>
                  <td class="adm-col-covers">{covers}</td>
                  <td class="adm-col-made">
                    <time datetime={made} data-local>
                      {when(d.createdAt)}
                    </time>
                  </td>
                  <td class="adm-col-acts">
                    <Do section="drafts" action="publish" id={d.slug} label="Publish" confirm={`Publish “${d.headline}” as Issue ${String(next).padStart(2, "0")}? Everyone will be able to read it at once, and it cannot be unpublished.`} />
                    <Do section="drafts" action="delete" id={d.slug} label="Delete" quiet confirm={`Delete the draft “${d.headline}” (/report/${d.slug})? This cannot be undone.`} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )}
  </section>
);

// The box the New draft button opens: the first and last day to cover, filled in as the page gave
// them (the day after the latest published issue's coverage ends, and a fortnight on or yesterday,
// whichever is earlier). The two days are checked in the box (src/client/drafts.ts) and again by the
// site before anything is started; nothing is started until it is confirmed here.
const NewDraftBox: FC<{ from: string; to: string; today: string }> = ({ from, to, today }) => (
  <dialog class="prompt about nd" aria-labelledby="nd-title">
    <div class="prompt-head">
      <div>
        <h2 class="prompt-title" id="nd-title">
          New Draft
        </h2>
      </div>
      <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        </svg>
      </button>
    </div>
    <form class="about-body pf-edit-form nd-form" novalidate>
      <div class="nd-days">
        <div>
          <label class="pf-label" for="nd-from">
            First day
          </label>
          <input id="nd-from" class="name-input" name="from" type="date" value={from} max={today} />
        </div>
        <div>
          <label class="pf-label" for="nd-to">
            Last day
          </label>
          <input id="nd-to" class="name-input" name="to" type="date" value={to} max={today} />
        </div>
      </div>
      <p class="pf-hint nd-hint">{hintFor(from || null, to || null, today)}</p>
      <p class="name-msg" role="alert" hidden></p>
      <div class="name-acts">
        <button type="submit" class="name-go">
          Write the draft
        </button>
        <button type="button" class="name-later nd-cancel">
          Cancel
        </button>
      </div>
    </form>
  </dialog>
);

// Every video in the library, newest first, each with a button that
// analyses it again from scratch.
const RerunSection: FC<{ videos: LibraryRow[] }> = ({ videos }) => (
  <Setting title={`Videos (${videos.length})`}>
    {videos.length === 0 ? (
      <p class="adm-empty">No videos yet.</p>
    ) : (
      <div class="nb-panel adm-panel">
        <table class="note-table adm-table">
          <thead>
            <tr>
              <th scope="col">Video</th>
              <th scope="col" class="adm-col-acts">
                <span class="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {videos.map((v) => (
              <tr>
                <td class="note-name">
                  <a class="adm-link" href={`/a/${v.publicId}`}>
                    {v.title}
                  </a>
                  {v.channel && <span class="note-aka">{v.channel}</span>}
                </td>
                <td class="adm-col-acts">
                  {v.complete ? <Do section="rerun" action="run" id={v.publicId} label="Rerun" confirm={`Analyse "${v.title}" again from scratch?`} /> : <span class="adm-dim">Analysing now</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </Setting>
);

// What each tool and term is called: one list, edited in place. A row is a
// thing. Its name is a box (type the right name, press Enter: the old one
// becomes a nickname); beside it are its nicknames, each with an x that takes
// it off, and a box that adds one. Every control is a small form that comes
// back to the same row.
const NamesSection: FC<NamesData> = ({ q, things }) => {
  return (
    <section class="adm-set">
      <form method="get" action="/admin/names" class="adm-find">
        <input type="search" name="q" value={q} placeholder="Search" aria-label="Find a tool or term" autocomplete="off" spellcheck={false} />
        <button type="submit" class="adm-btn">
          Find
        </button>
      </form>
      {things.length > 0 && (
        <div class="nb-panel adm-panel adm-panel-under nm">
          <div class="nm-head">
            <span>Name shown</span>
            <span>Also called</span>
            <span class="nm-n">Mentions</span>
          </div>
          {things.map((t) => (
            <div class="nm-row" id={`t-${t.id}`}>
              <form method="post" action="/admin/names/rename" class="nm-name">
                <input type="hidden" name="id" value={t.id} />
                <input type="hidden" name="q" value={q} />
                <input type="text" name="name" value={t.name} aria-label={`Name shown for ${t.name}`} autocomplete="off" spellcheck={false} required maxlength={120} />
              </form>
              <div class="nm-also">
                {t.nicknames.map((n) => (
                  <form method="post" action="/admin/names/nick-remove" class="nm-nick">
                    <input type="hidden" name="id" value={n.id} />
                    <input type="hidden" name="q" value={q} />
                    <span>{n.name}</span>
                    <button type="submit" aria-label={`Remove the nickname ${n.name}`}>
                      <svg viewBox="0 0 10 10" aria-hidden="true">
                        <path d="M2 2l6 6M8 2l-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                      </svg>
                    </button>
                  </form>
                ))}
                <form method="post" action="/admin/names/nick-add" class="nm-add">
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="q" value={q} />
                  <input type="text" name="name" placeholder="Add" aria-label={`Add a nickname for ${t.name}`} autocomplete="off" spellcheck={false} required maxlength={120} />
                </form>
              </div>
              <span class="nm-n">{t.mentions}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

// A flat black gear beside the title.
const GearIcon: FC = () => (
  <svg class="analysis-icon" viewBox="0 0 24 24" role="img" aria-label="Admin">
    <path
      fill="currentColor"
      fill-rule="evenodd"
      d="M10.3 1h3.4l.6 3a8 8 0 0 1 1.9 1.100l2.9-1 1.7 2.9-2.3 2a8 8 0 0 1 0 2.200l2.3 2-1.7 2.9-2.9-1a8 8 0 0 1-1.9 1.100l-.6 3h-3.400l-.6-3a8 8 0 0 1-1.9-1.100l-2.9 1-1.7-2.9 2.3-2a8 8 0 0 1 0-2.200l-2.3-2 1.7-2.9 2.9 1A8 8 0 0 1 9.7 4zM12 8.500a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"
    />
  </svg>
);
