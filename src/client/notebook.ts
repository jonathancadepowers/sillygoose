// The Notebook page (src/web/pages/site/NotebookPage.tsx). The server draws
// every row; this narrows the table to a tab and a search, sorts it
// by a column, keeps the tabs' counts right as hearts and pins are switched,
// and runs the panel a row opens.

type Tab = "all" | "pin" | "love" | "played" | "videos" | "hidden";
type TableName = "insights" | "videos" | "hidden";
const tableOf = (t: Tab): TableName => (t === "videos" || t === "hidden" ? t : "insights");
type Mark = "love" | "pin" | "played";

const TAB_OF_HASH: Record<string, Tab> = { all: "all", pinned: "pin", loved: "love", played: "played", videos: "videos", hidden: "hidden" };
const HASH_OF_TAB: Record<Tab, string> = { all: "", pin: "pinned", love: "loved", played: "played", videos: "videos", hidden: "hidden" };
const TIME_OF_TAB: Record<Tab, string> = { all: "at", pin: "atPin", love: "atLove", played: "atPlayed", videos: "at", hidden: "at" };
const EMPTY: Record<Tab, string> = {
  all: "Nothing here yet. Love or pin an insight on any analysis page, or play its moment in the video, and it lands here.",
  pin: "Nothing pinned yet. Press the pin on any insight to keep it here.",
  love: "Nothing loved yet. Press the heart on any insight you like.",
  played: "Nothing played yet. Press an insight's Mention chip to watch that moment.",
  videos: "No videos yet. Open any analysis while signed in and it is listed here.",
  hidden: "Nothing hidden. Press the eye on any insight to hide it.",
};
const TEXT_SORTS = new Set(["name", "kind", "video", "channel"]);

export function startNotebook(root: HTMLElement): void {
  const insights = root.querySelector<HTMLTableElement>(".nb-insights");
  const videos = root.querySelector<HTMLTableElement>(".note-videos");
  const box = root.querySelector<HTMLDialogElement>(".note-box");
  const search = root.querySelector<HTMLInputElement>(".nb-search");
  const none = root.querySelector<HTMLElement>(".note-empty");
  const hidden = root.querySelector<HTMLTableElement>(".note-hidden");
  if (!insights || !videos || !hidden || !box || !search || !none) return; // signed out

  const insightRows = Array.from(insights.tBodies[0]!.rows);
  const videoRows = Array.from(videos.tBodies[0]!.rows);
  let hiddenRows = Array.from(hidden.tBodies[0]!.rows);
  const tables = { insights, videos, hidden };
  const count = (t: Tab): number => (t === "videos" ? videoRows.length : t === "hidden" ? hiddenRows.length : insightRows.filter((row) => has(row, t)).length);
  const tabs = Array.from(root.querySelectorAll<HTMLElement>(".nb-tab"));

  let tab: Tab = TAB_OF_HASH[location.hash.slice(1)] ?? "all";
  // What each table is sorted by. "at" is "when": on a tab, when that was done.
  const sorts: Record<TableName, { by: string; down: boolean }> = { insights: { by: "at", down: true }, videos: { by: "at", down: true }, hidden: { by: "at", down: true } };
  // The insight rows on show, in order: what the panel steps through.
  let shown: HTMLTableRowElement[] = [];

  const has = (row: HTMLElement, t: Tab): boolean => t === "all" || !!row.dataset[TIME_OF_TAB[t]];
  const sortRows = (rows: HTMLTableRowElement[], sort: { by: string; down: boolean }, timeKey: string): HTMLTableRowElement[] => {
    const text = TEXT_SORTS.has(sort.by);
    const key = sort.by === "at" ? timeKey : sort.by;
    const sign = sort.down ? -1 : 1;
    return rows.slice().sort((a, b) => {
      const x = a.dataset[key] ?? "";
      const y = b.dataset[key] ?? "";
      return sign * (text ? x.localeCompare(y, undefined, { sensitivity: "base" }) : Number(x) - Number(y));
    });
  };

  const draw = () => {
    root.dataset.tab = tab;
    const q = search.value.trim().toLowerCase();
    for (const button of tabs) {
      const t = button.dataset.tab as Tab;
      button.querySelector("b")!.textContent = String(count(t));
      button.setAttribute("aria-pressed", String(t === tab));
    }

    const which = tableOf(tab);
    const table = tables[which];
    const sort = sorts[which];
    const all = which === "videos" ? videoRows : which === "hidden" ? hiddenRows : insightRows.filter((row) => has(row, tab));
    const matching = all.filter((row) => {
      if (!q) return true;
      return `${row.dataset.name} ${row.dataset.video ?? ""} ${row.dataset.channel ?? ""} ${row.dataset.kind ?? ""}`.toLowerCase().includes(q);
    });
    const rows = sortRows(matching, sort, TIME_OF_TAB[tab]);
    // Rows not on show are taken out of the table, so the banding stays even.
    table.tBodies[0]!.replaceChildren(...rows);
    if (which === "insights") shown = rows;
    table.querySelectorAll<HTMLElement>("th").forEach((th) => {
      const by = th.querySelector<HTMLElement>(".nb-sort")?.dataset.sort;
      if (by === sort.by) th.setAttribute("aria-sort", sort.down ? "descending" : "ascending");
      else th.removeAttribute("aria-sort");
    });
    table.tHead!.hidden = rows.length === 0;
    none.hidden = rows.length > 0;
    none.textContent = all.length === 0 ? EMPTY[tab] : "Nothing matches. Try another word.";
  };

  root.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    const tabButton = target?.closest<HTMLElement>(".nb-tab");
    if (tabButton) {
      tab = tabButton.dataset.tab as Tab;
      history.replaceState(null, "", HASH_OF_TAB[tab] ? `#${HASH_OF_TAB[tab]}` : location.pathname + location.search);
      draw();
      return;
    }
    const head = target?.closest<HTMLElement>(".nb-sort");
    if (head) {
      const sort = sorts[head.closest(".note-videos") ? "videos" : head.closest(".note-hidden") ? "hidden" : "insights"];
      const by = head.dataset.sort!;
      // The same column again turns it round. A new one starts A to Z, or latest (longest) first.
      sort.down = sort.by === by ? !sort.down : !TEXT_SORTS.has(by);
      sort.by = by;
      draw();
      return;
    }
    // Unpin or Unlove on a row: the server is told, and the row leaves the
    // tabs it no longer belongs on (and the table, with nothing left on it).
    const unmark = target?.closest<HTMLButtonElement>(".nb-unmark");
    const marked = unmark?.closest<HTMLTableRowElement>(".note-row");
    if (unmark && marked) {
      const mark = unmark.dataset.mark === "pin" ? "pin" : "love";
      unmark.disabled = true;
      void fetch(`/me/items/${encodeURIComponent(marked.dataset.item!)}/${mark}`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ on: false }) }).then(
        (res) => {
          unmark.disabled = false;
          if (!res.ok) return;
          marked.dataset[mark === "pin" ? "atPin" : "atLove"] = "";
          if (!marked.dataset.atPin && !marked.dataset.atLove && !marked.dataset.atPlayed) insightRows.splice(insightRows.indexOf(marked), 1);
          draw();
        },
        () => void (unmark.disabled = false),
      );
      return;
    }
    // An insight's row opens its panel, unless the press was on its heart or pin.
    const row = target?.closest<HTMLTableRowElement>(".note-row");
    if (!row || target?.closest(".mark") || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    open(row);
  });
  search.addEventListener("input", draw);
  // A link to a tab (#pinned, say) followed while the page is already open.
  window.addEventListener("hashchange", () => {
    tab = TAB_OF_HASH[location.hash.slice(1)] ?? "all";
    draw();
  });

  // A heart or pin was switched (site.ts does the switching): the row
  // remembers when, and the tabs count again. The row stays where it is
  // until the table is next narrowed, so a slip can be undone on the spot.
  document.addEventListener("sg:mark", (e) => {
    const { item, kind: mark, on } = (e as CustomEvent<{ item: string; kind: Mark; on: boolean }>).detail;
    const row = insightRows.find((r) => r.dataset.item === item);
    if (!row) return;
    const now = String(Date.now());
    row.dataset[mark === "pin" ? "atPin" : "atLove"] = on ? now : "";
    if (on) row.dataset.at = now;
    row.querySelector(`.mark[data-mark="${mark}"]`)?.setAttribute("aria-pressed", String(on));
    for (const button of tabs) {
      const t = button.dataset.tab as Tab;
      button.querySelector("b")!.textContent = String(count(t));
    }
  });
  // A hidden thing was shown again (site.ts tells the server): its row goes.
  document.addEventListener("sg:unhide", (e) => {
    const row = (e as CustomEvent<{ row: HTMLTableRowElement }>).detail.row;
    hiddenRows = hiddenRows.filter((r) => r !== row);
    draw();
  });

  // The panel. Its arrows, or the arrow keys, step through the rows on show.
  const part = <T extends HTMLElement>(selector: string) => box.querySelector<T>(selector)!;
  let current: HTMLTableRowElement | null = null;
  const open = (row: HTMLTableRowElement) => {
    current = row;
    const d = row.dataset;
    box.style.setProperty("--block-color", `var(--${d.color})`);
    const chip = part(".note-kind");
    chip.className = `chip note-kind chip-${d.color}`;
    chip.textContent = d.kind ?? "";
    part(".prompt-title").textContent = d.name ?? "";
    part(".note-novice").textContent = d.novice ?? "";
    part(".note-context").hidden = !d.context;
    part(".note-context span").textContent = d.context ?? "";
    part(".note-from span").textContent = d.video ?? "";
    const moment = part<HTMLAnchorElement>(".note-moment");
    moment.href = d.moment ?? "#";
    moment.dataset.item = d.item;
    part(".note-time").textContent = d.time ?? "";
    part<HTMLAnchorElement>(".note-go").href = d.href ?? "#";
    box.querySelectorAll<HTMLElement>(".mark").forEach((button) => {
      const pin = button.dataset.mark === "pin";
      button.dataset.item = d.item;
      button.setAttribute("aria-pressed", String(!!d[pin ? "atPin" : "atLove"]));
      button.setAttribute("aria-label", `${pin ? "Pin" : "Love"}: ${d.name ?? ""}`);
    });
    const at = shown.indexOf(row);
    part(".note-pos").textContent = shown.length > 1 ? `${at + 1} of ${shown.length}` : "";
    part<HTMLButtonElement>(".note-prev").disabled = at <= 0;
    part<HTMLButtonElement>(".note-next").disabled = at < 0 || at >= shown.length - 1;
    if (!box.open) box.showModal();
  };
  const step = (by: number) => {
    const to = current ? shown[shown.indexOf(current) + by] : undefined;
    if (to) open(to);
  };
  part(".note-prev").addEventListener("click", () => step(-1));
  part(".note-next").addEventListener("click", () => step(1));
  part(".prompt-close").addEventListener("click", () => box.close());
  box.addEventListener("click", (e) => {
    if (e.target === box) box.close();
  });
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "ArrowRight") step(1);
  });

  draw();
}
