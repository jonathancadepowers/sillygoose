import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import type { EntityKind } from "../../../db/schema.js";
import type { Viewer } from "../../auth/session.js";
import type { Defaults, FoundThing } from "../../admin.js";
import type { LibraryRow } from "../../routes/analyses.js";
import type { Thing } from "../../names.js";
import { GROUPS, type Followed } from "../../../ingest/followed.js";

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
  { id: "channels", group: "Field Notes", title: "YouTube channels" },
  { id: "hidden", group: "Accounts", title: "Hidden for everyone" },
  { id: "rerun", group: "Analyses", title: "Rerun an analysis" },
  { id: "names", group: "Analyses", title: "Names and nicknames" },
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

export const AdminPage: FC<{ viewer: Viewer; section: AdminSectionId; note: string | null; hidden: HiddenData; videos: LibraryRow[]; names: NamesData | null; channels?: ChannelsData | null }> = ({ viewer, section, note, hidden, videos, names, channels }) => {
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
            <header class="adm-head">
              <h2>{open.title}</h2>
            </header>
            {note && (
              <p class="adm-note" role="status">
                {note}
              </p>
            )}
            {section === "channels" && channels && <ChannelsSection {...channels} />}
            {section === "hidden" && <HiddenSection {...hidden} />}
            {section === "rerun" && <RerunSection videos={videos} />}
            {section === "names" && names && <NamesSection {...names} />}
          </div>
        </div>
      </article>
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
const groupName = (g: string): string => GROUPS.find((x) => x.key === g)?.label ?? g;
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
                  <th scope="col" class="adm-col-group">Group</th>
                  <th scope="col" class="adm-col-since">Since</th>
                  <th scope="col" class="adm-col-n">Videos</th>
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
                    <td class="adm-col-group">{groupName(c.group)}</td>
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
                    <td class="adm-col-group">{groupName(c.group)}</td>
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
