import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import type { EntityKind } from "../../../db/schema.js";
import type { Viewer } from "../../auth/session.js";
import type { Defaults, FoundThing } from "../../admin.js";

// The site's settings (/admin), for administrators. It is laid out like any
// settings page: the sections listed down the left, in groups, and the one
// that is open on the right. Each section is a page of its own
// (/admin/<id>), made of "settings": a title, a line on what it does, and
// its controls. To add a section, add it to ADMIN_SECTIONS and give it a
// body below; the list at the left and the routes follow.
//
// Nothing here needs scripts: every control is a form that posts and comes
// back with a line saying what was done (src/web/routes/admin.tsx).

export const ADMIN_SECTIONS = [{ id: "hidden", group: "Accounts", title: "Default hide list", what: "What every new account starts with hidden." }] as const;
export type AdminSectionId = (typeof ADMIN_SECTIONS)[number]["id"];

const KIND: Record<EntityKind, { word: string; color: string }> = {
  tool: { word: "Tool", color: "blue" },
  term: { word: "Term", color: "orange" },
  argument: { word: "Take", color: "green" },
  tip: { word: "Tip", color: "grey" },
  person: { word: "Person", color: "grey" },
};
const formatDay = (d: Date): string => d.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

type HiddenData = { defaults: Defaults; q: string; found: FoundThing[] };

export const AdminPage: FC<{ viewer: Viewer; section: AdminSectionId; note: string | null; hidden: HiddenData }> = ({ viewer, section, note, hidden }) => {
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
              <p>{open.what}</p>
            </header>
            {note && (
              <p class="adm-note" role="status">
                {note}
              </p>
            )}
            {section === "hidden" && <HiddenSection {...hidden} />}
          </div>
        </div>
      </article>
    </SiteLayout>
  );
};

// One setting: what it is at the left of its head, and its controls under it.
const Setting: FC<{ title: string; what: string; children?: unknown }> = ({ title, what, children }) => (
  <section class="adm-set">
    <h3>{title}</h3>
    <p class="adm-what">{what}</p>
    {children}
  </section>
);

// A small form that is one button.
const Do: FC<{ action: string; id?: string; label: string; fields?: Record<string, string>; quiet?: boolean; confirm?: string }> = ({ action, id, label, fields, quiet, confirm }) => (
  <form method="post" action={`/admin/hidden/${action}`} class="adm-do" data-confirm={confirm}>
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
  const exact = found.some((t) => t.name.toLowerCase() === q.toLowerCase());
  return (
    <>
      <Setting title="Add to the list" what="Find a tool, term, take or tip the site already knows, or add a tool or term by name before any video has mentioned it.">
        <form method="get" action="/admin/hidden" class="adm-find">
          <input type="search" name="q" value={q} placeholder="Name, such as Google" aria-label="Find a thing to add" autocomplete="off" spellcheck={false} />
          <button type="submit" class="adm-btn">
            Find
          </button>
        </form>
        {q && (
          <div class="nb-panel adm-panel">
            <table class="note-table adm-table">
              <tbody>
                {found.map((t) => (
                  <tr>
                    <td class="note-name">{t.name}</td>
                    <td class="note-col-kind">
                      <span class={`chip chip-${KIND[t.kind].color}`}>{KIND[t.kind].word}</span>
                    </td>
                    <td class="adm-col-acts">{t.listed ? <span class="adm-dim">On the list</span> : <Do action="add" id={t.id} label="Add" />}</td>
                  </tr>
                ))}
                {!exact && (
                  <tr>
                    <td class="note-name">
                      {q} <span class="note-aka">New to the site</span>
                    </td>
                    <td class="note-col-kind"></td>
                    <td class="adm-col-acts">
                      <Do action="create" label="Add as tool" fields={{ name: q, kind: "tool" }} />
                      <Do action="create" label="Add as term" fields={{ name: q, kind: "term" }} />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {defaults.mine > 0 && (
          <p class="adm-aside">
            <Do action="mine" label={`Add everything I have hidden (${defaults.mine})`} quiet />
          </p>
        )}
      </Setting>

      <Setting
        title={`On the list (${defaults.rows.length})`}
        what={`A new account starts with these hidden, and its owner can unhide any of them in their Notebook. Push hides an entry for the ${defaults.accounts} ${defaults.accounts === 1 ? "account" : "accounts"} that already exist, including any that unhid it. Removing an entry does not unhide it for anyone.`}
      >
        {defaults.rows.length === 0 ? (
          <p class="adm-empty">Nothing on the list. New accounts start with nothing hidden.</p>
        ) : (
          <div class="nb-panel adm-panel">
            <table class="note-table adm-table">
              <thead>
                <tr>
                  <th scope="col">Thing</th>
                  <th scope="col" class="note-col-kind">Kind</th>
                  <th scope="col" class="adm-col-n">Hidden for</th>
                  <th scope="col" class="adm-col-acts">
                    <span class="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {defaults.rows.map((r) => (
                  <tr class={r.active ? undefined : "adm-off"}>
                    <td class="note-name">
                      {r.name}
                      {r.names.length > 0 && <span class="note-aka">Also: {r.names.slice(0, 3).join(" · ")}</span>}
                    </td>
                    <td class="note-col-kind">
                      <span class={`chip chip-${KIND[r.kind].color}`}>{KIND[r.kind].word}</span>
                    </td>
                    <td class="adm-col-n" title={r.pushedAt ? `Last pushed ${formatDay(r.pushedAt)}` : "Never pushed"}>
                      {r.hiddenFor} of {defaults.accounts}
                    </td>
                    <td class="adm-col-acts">
                      <Do action="active" id={r.entityId} label={r.active ? "On for new accounts" : "Off for new accounts"} fields={{ on: r.active ? "0" : "1" }} quiet={!r.active} />
                      <Do action="push" id={r.entityId} label="Push" confirm={`Hide "${r.name}" for every existing account?`} />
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
