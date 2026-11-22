import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import type { EntityKind } from "../../../db/schema.js";
import type { Viewer } from "../../auth/session.js";
import type { Defaults, FoundThing } from "../../admin.js";
import type { LibraryRow } from "../../routes/analyses.js";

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
  { id: "hidden", group: "Accounts", title: "Default hide list" },
  { id: "rerun", group: "Analyses", title: "Rerun an analysis" },
] as const;
export type AdminSectionId = (typeof ADMIN_SECTIONS)[number]["id"];

const KIND: Record<EntityKind, { word: string; color: string }> = {
  tool: { word: "Tool", color: "blue" },
  term: { word: "Term", color: "orange" },
  argument: { word: "Tip & Take", color: "green" },
  person: { word: "Person", color: "grey" },
};

type HiddenData = { defaults: Defaults; q: string; found: FoundThing[] };

export const AdminPage: FC<{ viewer: Viewer; section: AdminSectionId; note: string | null; hidden: HiddenData; videos: LibraryRow[] }> = ({ viewer, section, note, hidden, videos }) => {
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
            {section === "hidden" && <HiddenSection {...hidden} />}
            {section === "rerun" && <RerunSection videos={videos} />}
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
  const exact = found.some((t) => t.name.toLowerCase() === q.toLowerCase());
  return (
    <>
      <Setting title="Add to the list">
        <form method="get" action="/admin/hidden" class="adm-find">
          <input type="search" name="q" value={q} placeholder="Search" aria-label="Find a thing to add" autocomplete="off" spellcheck={false} />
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
                      {q}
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
      </Setting>

      <Setting title={`On the list (${defaults.rows.length})`}>
        {defaults.rows.length === 0 ? (
          <p class="adm-empty">Nothing on the list.</p>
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
