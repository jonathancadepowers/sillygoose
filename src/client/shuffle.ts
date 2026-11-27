// Shuffle (ShufflePage.tsx): one insight at a time.
//
// Each card's video is YouTube's player, started ten seconds before the moment
// with the sound off. The next two cards' players are loaded, paused, while
// this one plays, so Next is instant. The page's own address follows the card, and the
// browser's back and forward walk the cards seen here.
//
// Keys: ↓ or J next, ↑ or K previous, M sound, P pin, S share, A the full
// analysis, G the moment itself. On a phone, swipe up for next and down for previous.
//
// On a phone (and any short landscape touch screen) the page is exactly one
// screen tall: the stylesheet lays it out, and this script adds the sheets
// (the filters, and More with Hide), the swipes, and More on a long description.

import { postedAgo } from "../shared/ago.js";

export type Card = {
  id: string;
  section: string;
  kind: string;
  color: string;
  title: string;
  description: string;
  context: string | null;
  seconds: number;
  start: number;
  yt: string;
  page: string;
  channel: string | null;
  video: string | null;
  posted: string | null;
  tags: string[];
  link: { href: string; label: string; hint: string; site: boolean } | null;
  pinned: boolean;
  hearted?: boolean;
};

const PLAYER = "https://www.youtube-nocookie.com";
const PIN_LATER = "sg:sf-pin"; // a Pin pressed before signing in, to go through after
const KINDS = ["tool", "term", "argument"];
const RANGE_DAYS: Record<string, number> = { day: 1, week: 7, month: 30 };
const RANGE_WORDS: Record<string, string> = { day: "the past day", week: "the past week", month: "the past month" };
const WORD: Record<string, string> = { tool: "tool", term: "term", argument: "tip" };
// "tool, term and tip", "tool and tip", "term": what the end says has all been seen.
const endWhat = (kinds: string[]): string => {
  const words = (kinds.length ? kinds : KINDS).map((k) => WORD[k]!);
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0]!;
};

// One card's YouTube player. Commands wait until the player has answered.
export class Player {
  frame: HTMLIFrameElement;
  ready = false;
  time = 0;
  duration = 0;
  state = -1;
  failed = false;
  started = false; // has played since it was shown
  onUpdate: (() => void) | null = null;
  onFail: (() => void) | null = null;
  private queue: [string, unknown[]][] = [];
  private listen = 0;

  constructor(
    readonly card: Card,
    autoplay: boolean,
  ) {
    const q = new URLSearchParams({
      start: String(card.start),
      autoplay: autoplay ? "1" : "0",
      mute: "1",
      controls: "0",
      rel: "0",
      playsinline: "1",
      enablejsapi: "1",
      iv_load_policy: "3",
      disablekb: "1",
      fs: "0",
      origin: location.origin,
    });
    const f = document.createElement("iframe");
    f.src = `${PLAYER}/embed/${encodeURIComponent(card.yt)}?${q}`;
    f.title = `Video: ${card.video ?? "YouTube video"}`;
    f.allow = "autoplay; encrypted-media; picture-in-picture";
    f.referrerPolicy = "strict-origin-when-cross-origin";
    f.tabIndex = -1;
    this.frame = f;
    f.addEventListener("load", () => {
      let tries = 0;
      window.clearInterval(this.listen);
      this.listen = window.setInterval(() => {
        if (this.ready || ++tries > 40) window.clearInterval(this.listen);
        else f.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), PLAYER);
      }, 250);
    });
    window.addEventListener("message", this.heard);
  }

  private heard = (e: MessageEvent): void => {
    if (e.origin !== PLAYER || e.source !== this.frame.contentWindow || typeof e.data !== "string") return;
    let m: { event?: string; info?: Record<string, unknown> | number | null };
    try {
      m = JSON.parse(e.data) as typeof m;
    } catch {
      return;
    }
    if (!this.ready) {
      this.ready = true;
      for (const [func, args] of this.queue.splice(0)) this.post(func, args);
    }
    if (m.event === "onError") {
      this.failed = true;
      this.onFail?.();
      return;
    }
    if (m.event === "onStateChange" && typeof m.info === "number") this.state = m.info;
    const info = m.info && typeof m.info === "object" ? m.info : null;
    if (info) {
      if (typeof info.currentTime === "number") this.time = info.currentTime;
      if (typeof info.duration === "number" && info.duration > 0) this.duration = info.duration;
      if (typeof info.playerState === "number") this.state = info.playerState;
    }
    if (this.state === 1 && this.shown) this.started = true;
    this.onUpdate?.();
  };

  private post(func: string, args: unknown[]): void {
    this.frame.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), PLAYER);
  }

  cmd(func: string, ...args: unknown[]): void {
    if (this.ready) this.post(func, args);
    else this.queue.push([func, args]);
  }

  // Shown: from ten seconds before the moment, sound as the person last left it.
  shown = false;
  begin(sound: boolean): void {
    this.shown = true;
    this.started = false;
    this.cmd("seekTo", this.card.start, true);
    this.cmd(sound ? "unMute" : "mute");
    if (sound) this.cmd("setVolume", 100);
    this.cmd("playVideo");
  }

  sound(on: boolean): void {
    this.cmd(on ? "unMute" : "mute");
    if (on) this.cmd("setVolume", 100);
  }

  // To the moment itself, ahead or back from wherever it is, and playing.
  back(seconds: number): void {
    this.cmd("seekTo", Math.max(0, this.time - seconds), true);
    this.cmd("playVideo");
  }

    moment(): void {
    this.cmd("seekTo", this.card.seconds, true);
    this.cmd("playVideo");
  }

  toggle(): void {
    this.cmd(this.state === 1 ? "pauseVideo" : "playVideo");
  }

  drop(): void {
    window.removeEventListener("message", this.heard);
    window.clearInterval(this.listen);
    this.frame.remove();
  }
}

const post = (url: string, body: unknown): Promise<Record<string, unknown> | null> =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) }).then(
    (r) => (r.ok ? (r.json() as Promise<Record<string, unknown>>) : null),
    () => null,
  );

const clock = (s: number): string => {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

export function startShuffle(signedIn: boolean): void {
  // An administrator's menu has the Admin link (as site.ts tells).
  const isAdmin = !!document.querySelector('.nav-drop a[href="/admin"]');
  const root = document.querySelector<HTMLElement>(".sf");
  if (!root) return;
  const $ = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const $$ = <T extends Element = HTMLElement>(sel: string) => Array.from(root.querySelectorAll<T>(sel));
  const frames = $(".sf-frames");
  // How far down the page Shuffle (with the sentence above it) starts, below the navbar, so the stylesheet can centre it in the rest of the window.
  const page = root.closest<HTMLElement>(".sf-page") ?? root;
  const measure = () => page.style.setProperty("--sf-top", `${Math.round(page.getBoundingClientRect().top + scrollY)}px`);
  measure();
  window.addEventListener("resize", measure);
  const col = $(".sf-col");
  const moreText = $<HTMLButtonElement>(".sf-more-text");
  const moreSheet = document.querySelector<HTMLDialogElement>(".sf-more-sheet")!;
  const hideSlot = $(".sf-hide-slot");
  const data = JSON.parse($("script.sf-data").textContent || "{}") as { card: Card | null; prefs: { kinds: string[]; range: string | null } | null };

  // The cards seen on this page, in order, and which one is showing.
  const seen: Card[] = [];
  let at = -1;
  let player: Player | null = null;
  // The next cards, already loading (paused) while this one plays.
  // On a phone, one: each waiting player is a whole YouTube page to load.
  const AHEAD = matchMedia("(max-width: 760px), (pointer: coarse)").matches ? 1 : 2;
  // The one-screen layout (shuffle.css): the page itself never scrolls.
  const oneScreen = matchMedia("(max-width: 760px), (orientation: landscape) and (max-height: 720px) and (pointer: coarse), (orientation: landscape) and (max-height: 500px)");
  const queue: { card: Card; player: Player }[] = [];
  let filling: Promise<void> | null = null;
  let none = false; // the server has no more cards for this person
  let toTell: string | null = null; // a card now shown that the server has not been told of
  let shownAt = 0;
  // The filters: which kinds (none chosen: all three) and how recent (null: any
  // time). Signed in, as last left on the account; signed out, none.
  let kinds: string[] = (data.prefs?.kinds ?? []).filter((k) => KINDS.includes(k));
  if (kinds.length === KINDS.length) kinds = [];
  let range: string | null = data.prefs?.range && data.prefs.range in RANGE_DAYS ? data.prefs.range : null;
  const filterKey = () => `${kinds.join(",")}|${range ?? ""}`;
  const wanted = (c: Card) =>
    (kinds.length === 0 || kinds.includes(c.section)) && (!range || !c.posted || Date.now() - new Date(c.posted).getTime() <= RANGE_DAYS[range]! * 86_400_000);
  let sound = false;
  let busy = false;

  const setSound = (on: boolean) => {
    sound = on;
    root.dataset.sound = on ? "on" : "off";
    for (const b of $$<HTMLButtonElement>(".sf-sound")) b.setAttribute("aria-label", on ? "Turn sound off" : "Turn sound on");
    for (const w of $$(".sf-sound-word")) w.textContent = on ? "Sound on" : "Sound off";
    for (const b of $$<HTMLElement>(".sf-rail .sf-sound")) b.dataset.tip = on ? "Sound on (M)" : "Sound off (M)";
    player?.sound(on);
  };

  // The countdown, the "here it is" and the line along the bottom.
  const ring = $<SVGCircleElement>(".sf-ring-left");
  const countText = $(".sf-count-text");
  const played = $(".sf-bar-played");
  const markAt = $(".sf-bar-mark");
  const loadingText = $(".sf-loading-text");
  const tick = () => {
    const p = player;
    if (!p || document.hidden) return;
    const c = p.card;
    // Until the video is playing, a loading screen over it; if it has not started after
    // a while (a phone that will not play by itself), a play mark: a tap on it starts it.
    root.dataset.loading = p.started ? "0" : Date.now() - shownAt > 6000 ? "tap" : "1";
    // Paused by a press: a phone covers YouTube's paused screen with its own.
    if (p.started && p.state === 2) root.dataset.paused = "";
    else delete root.dataset.paused;
    if (!p.started) loadingText.textContent = Date.now() - shownAt > 6000 ? "Tap the video to play it" : "Loading the video…";
    // Until the player answers, it is where it was asked to start.
    const now = p.ready && p.time > 0 ? p.time : c.start;
    const left = c.seconds - now;
    const lead = Math.max(1, c.seconds - c.start);
    if (left > 0.25) {
      root.dataset.moment = "before";
      countText.textContent = `Comes up in ${Math.max(1, Math.ceil(left))}`;
      ring.setAttribute("stroke-dashoffset", String(62.8 * (1 - Math.min(1, left / lead))));
    } else {
      root.dataset.moment = "after";
      countText.textContent = `Here it is · ${clock(c.seconds)}`;
    }
    if (p.duration > 0) {
      played.style.width = `${Math.min(100, (now / p.duration) * 100)}%`;
      markAt.style.left = `${Math.min(100, (c.seconds / p.duration) * 100)}%`;
      markAt.hidden = false;
    } else markAt.hidden = true;
  };
  window.setInterval(tick, 250);

  const fill = (c: Card) => {
    $(".sf-channel").textContent = c.channel ?? "";
    $(".sf-credit").title = `From ${c.channel ?? ""} · ${c.video ?? ""}`;
    $(".sf-video-title").textContent = c.video ? `· ${c.video}` : "";
    $(".sf-posted").textContent = c.posted ? `· ${postedAgo(new Date(c.posted))}` : "";
    $(".sf-by").textContent = (c.channel ?? "") + (c.posted ? ` · ${postedAgo(new Date(c.posted))}` : "");
    $(".sf-from-channel").textContent = c.channel ?? "";
    $(".sf-from-video").textContent = c.video ?? "";
    $(".sf-from-tags").textContent = c.tags?.length ? ` · Tagged ${c.tags.join(", ")}` : "";
    const chip = $(".sf-chip");
    chip.className = `chip chip-${c.color} sf-c sf-chip`;
    chip.textContent = c.kind;
    $(".sf-title-text").textContent = c.title;
    $(".sf-desc").textContent = c.description;
    const why = $(".sf-why");
    why.hidden = !c.context;
    $(".sf-why-text").textContent = c.context ?? "";
    // The tags, then the link, as chips to the right of the title.
    const side = $(".sf-side");
    const one = $<HTMLTemplateElement>("template.sf-tag-one");
    side.querySelectorAll(".sf-tag").forEach((t) => t.remove());
    const slot = $(".sf-link-slot");
    for (const tag of c.tags ?? []) {
      const li = (one.content.firstElementChild as HTMLElement).cloneNode(true) as HTMLElement;
      li.textContent = tag;
      slot.before(li);
    }
    const link = $<HTMLAnchorElement>(".sf-link");
    slot.hidden = !c.link;
    link.href = c.link?.href ?? "#";
    link.dataset.site = c.link?.site ? "1" : "0";
    link.title = c.link?.hint ?? "";
    $(".sf-link-text").textContent = c.link?.label ?? "";
    side.hidden = !c.link && !c.tags?.length;
    for (const b of $$<HTMLElement>(".mark[data-item]")) b.dataset.item = c.id;
    for (const b of $$<HTMLElement>('.mark[data-mark="pin"]')) b.setAttribute("aria-pressed", String(c.pinned));
    for (const b of $$<HTMLElement>('.mark[data-mark="heart"]')) b.setAttribute("aria-pressed", String(!!c.hearted));
    for (const a of $$<HTMLAnchorElement>(".sf-open")) a.href = c.page;
    document.title = `${c.title} · Shuffle · Silly Goose`;
    for (const b of $$<HTMLButtonElement>(".sf-prev, .sf-back")) b.disabled = at <= 0;
    // A phone: the card starts at its top, its description cut short (More
    // opens the rest, when there is more), and the credit closed.
    const cardBox = $(".sf-card");
    delete cardBox.dataset.more;
    cardBox.scrollTop = 0;
    delete $(".sf-credit").dataset.open;
    moreText.textContent = "More";
    moreText.setAttribute("aria-expanded", "false");
    requestAnimationFrame(() => {
      const d = $(".sf-desc");
      moreText.hidden = !(d.scrollHeight > d.clientHeight + 1 || !!c.context);
    });
    $(".sf-copy-word").textContent = "Copy the link to this insight";
    hideSlot.replaceChildren(...hideButtons(c));
  };

  // Shows card `i` of those seen, with this player (made now if not given).
  const show = (i: number, given?: Player) => {
    const c = seen[i]!;
    at = i;
    player?.drop();
    player = given ?? new Player(c, false);
    if (!player.frame.isConnected) frames.append(player.frame);
    player.frame.classList.add("is-on");
    player.onFail = () => void next();
    player.onUpdate = tick;
    player.begin(sound);
    shownAt = Date.now();
    root.dataset.state = "card";
    root.dataset.moment = "before";
    fill(c);
    tick();
    // If the page was scrolled down (to reach Next on a small screen), the new video comes back into view.
    const top = $(".sf-video").getBoundingClientRect().top;
    if (top < 0) window.scrollBy({ top: top - 12, behavior: "smooth" });
  };

  // Asks for one more card and starts its player, paused. Also tells the server
  // which card is now showing. False when nothing came (none left, or no answer).
  const fetchOne = async (): Promise<boolean> => {
    const told = toTell;
    toTell = null;
    const ahead = queue.map((q) => q.card.id);
    const asked = filterKey();
    const r = await post("/shuffle/next", { seen: told, exclude: [...seen.map((c) => c.id), ...ahead], ahead, kinds, range });
    if (!r) {
      toTell ??= told;
      return false;
    }
    if (typeof r.channels === "number") $(".sf-channels").textContent = String(r.channels);
    // The filters were changed while this was on its way: it is not wanted.
    if (asked !== filterKey()) return true;
    const card = (r.card as Card | null | undefined) ?? null;
    if (!card) {
      none = true;
      return false;
    }
    const p = new Player(card, false);
    frames.append(p.frame);
    queue.push({ card, player: p });
    return true;
  };

  // Keeps two cards waiting (and the server told of the one showing).
  const topUp = (): Promise<void> => {
    filling ??= (async () => {
      while ((queue.length < AHEAD && !none) || toTell) if (!(await fetchOne())) break;
    })().finally(() => {
      filling = null;
    });
    return filling;
  };

  const go = (dir: 1 | -1) => {
    // On a phone the card slides out the way it is going.
    col.dataset.go = dir === 1 ? "up" : "down";
    window.setTimeout(() => delete col.dataset.go, 260);
  };

  async function next(): Promise<void> {
    if (busy) return;
    // Back through cards seen here, then forward again, before anything new.
    if (at < seen.length - 1) {
      go(1);
      show(at + 1);
      history.replaceState({ sf: seen[at]!.id }, "", `/shuffle/${seen[at]!.id}`);
      return;
    }
    busy = true;
    root!.dataset.busy = "1";
    try {
      // Only if nothing is waiting yet (the first moments, or a slow answer).
      while (!queue.length && !none) {
        const before = queue.length;
        await topUp();
        if (queue.length === before && !none) break;
      }
      const first = queue.shift();
      if (!first) {
        if (none) end();
        return;
      }
      seen.push(first.card);
      go(1);
      show(seen.length - 1, first.player);
      history.replaceState({ sf: first.card.id }, "", `/shuffle/${first.card.id}`);
      toTell = first.card.id;
      void topUp();
    } finally {
      busy = false;
      delete root!.dataset.busy;
    }
  }

  const prev = () => {
    if (at <= 0) return;
    go(-1);
    show(at - 1);
    history.replaceState({ sf: seen[at]!.id }, "", `/shuffle/${seen[at]!.id}`);
  };

  const end = () => {
    player?.drop();
    player = null;
    $(".sf-end-what").textContent = endWhat(kinds) + (range ? ` from ${RANGE_WORDS[range]}` : "");
    $(".sf-all").hidden = kinds.length === 0 && !range;
    root.dataset.state = "end";
    document.title = "Shuffle · Silly Goose";
  };

  // The browser's back and forward: to that card, from here or from the site.
  window.addEventListener("popstate", async (e) => {
    const id = (e.state as { sf?: string } | null)?.sf ?? location.pathname.split("/")[2];
    if (!id) return;
    const i = seen.findIndex((c) => c.id === id);
    if (i >= 0) return show(i);
    const r = await fetch(`/shuffle/${id}.json`, { headers: { Accept: "application/json" } }).then((x) => (x.ok ? x.json() : null), () => null);
    if (r?.card) {
      seen.splice(at + 1, 0, r.card as Card);
      show(at + 1);
    }
  });

  // The filters. Kinds: any of tools, terms and tips, or All; a press turns
  // one on or off, and none on (or all three) is All. How recent: the past day,
  // week or month, or none; a press on the one chosen turns it off. On a
  // change the cards waiting, picked for the old filters, go, and a card
  // showing that no longer fits moves on. Signed in, the account keeps them.
  const showFilters = () => {
    for (const b of $$<HTMLButtonElement>(".sf-kind")) {
      const k = b.dataset.kind ?? "";
      b.setAttribute("aria-pressed", String(k === "" ? kinds.length === 0 : kinds.includes(k)));
    }
    for (const b of $$<HTMLButtonElement>(".sf-range")) b.setAttribute("aria-pressed", String(b.dataset.range === range));
    // The phone's filter button says what is chosen.
    const which = kinds.length ? kinds.map((k) => ({ tool: "Tools", term: "Terms", argument: "Tips" })[k]).join(", ") : "All";
    const when = range ? { day: "Past Day", week: "Past Week", month: "Past Month" }[range] : "Any Time";
    $(".sf-filter-say").textContent = `${which} · ${when}`;
    // A phone shows only the button: a dot on it when a filter is on.
    $(".sf-filter-btn").toggleAttribute("data-on", kinds.length > 0 || !!range);
    $(".sf-filter-now").textContent = `${which} · ${when}`;
    // On a phone the filters are inside More: a dot on More says one is on.
    $(".sf-more").toggleAttribute("data-on", kinds.length > 0 || !!range);
  };
  const setFilters = (chosen: string[], within: string | null) => {
    let k = KINDS.filter((x) => chosen.includes(x));
    if (k.length === KINDS.length) k = [];
    const before = filterKey();
    kinds = k;
    range = within && within in RANGE_DAYS ? within : null;
    if (filterKey() === before) return;
    showFilters();
    if (signedIn) void post("/shuffle/prefs", { kinds, range });
    for (const q of queue.splice(0)) q.player.drop();
    none = false;
    const current = seen[at];
    if (root.dataset.state === "end" || (current && !wanted(current))) {
      seen.splice(at + 1);
      if (root.dataset.state === "end") root.dataset.state = "card";
      void next();
    } else void topUp();
  };
  showFilters();
  for (const b of $$<HTMLButtonElement>(".sf-kind"))
    b.addEventListener("click", () => {
      const k = b.dataset.kind ?? "";
      if (k === "") setFilters([], range);
      else setFilters(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k], range);
    });
  for (const b of $$<HTMLButtonElement>(".sf-range"))
    b.addEventListener("click", () => setFilters(kinds, b.dataset.range === range ? null : (b.dataset.range ?? null)));
  $(".sf-all").addEventListener("click", () => setFilters([], null));

  // Hide, as buttons: the right-click menu on the video and the More sheet
  // both offer them. Signed out, the same Hide switch as on a video's page
  // (site.ts presses it: the sign-up box). Signed in, hidden at once; an
  // administrator first chooses just for them or for everyone.
  function hideButtons(c: Card): HTMLButtonElement[] {
    const noun = c.kind.toLowerCase();
    const item = (label: string) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "menuitem");
      b.textContent = label;
      return b;
    };
    if (!signedIn) {
      const hide = item(`Hide this ${noun} from future analyses`);
      hide.className = "mark";
      hide.dataset.mark = "hide";
      hide.dataset.item = c.id;
      hide.setAttribute("aria-pressed", "false");
      return [hide];
    }
    const choices: [string, string | undefined][] = isAdmin
      ? [
          [`Hide this ${noun} just for me`, "me"],
          [`Hide this ${noun} for everyone`, "all"],
        ]
      : [[`Hide this ${noun} from future analyses`, undefined]];
    return choices.map(([label, scope]) => {
      const b = item(label);
      b.addEventListener("click", async () => {
        closeMenu();
        const r = await post(`/me/items/${encodeURIComponent(c.id)}/hide`, scope ? { on: true, scope } : { on: true });
        if (r) document.dispatchEvent(new CustomEvent("sg:hidden", { detail: { item: c.id, on: true } }));
      });
      return b;
    });
  }

  // A right-click on the video: a small menu with Hide.
  let menu: HTMLElement | null = null;
  const closeMenu = () => {
    menu?.remove();
    menu = null;
  };
  $(".sf-hit").addEventListener("contextmenu", (e) => {
    const c = seen[at];
    if (!c) return;
    e.preventDefault();
    closeMenu();
    menu = document.createElement("div");
    menu.className = "sf-menu";
    menu.setAttribute("role", "menu");
    menu.append(...hideButtons(c));
    document.body.append(menu);
    // At the pointer, kept on the screen.
    menu.style.left = `${Math.max(8, Math.min(e.clientX, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(e.clientY, innerHeight - menu.offsetHeight - 8))}px`;
    menu.querySelector<HTMLButtonElement>("button")?.focus();
  });
  // A press anywhere else, Escape, or scrolling puts it away. (A press on its
  // Hide is left to site.ts, which may open the who-for choice beside it.)
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (menu && !menu.contains(e.target as Node) && !(e.target as Element).closest?.(".hide-menu")) closeMenu();
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenu();
  });
  window.addEventListener("scroll", closeMenu, true);
  // Hidden (here or anywhere on the page): the cards waiting may be about the
  // same thing, so they go, and the next card comes.
  document.addEventListener("sg:hidden", (e) => {
    const d = (e as CustomEvent).detail as { item: string; on: boolean };
    closeMenu();
    moreSheet.close();
    if (!d.on || seen[at]?.id !== d.item) return;
    for (const q of queue.splice(0)) q.player.drop();
    none = false;
    seen.splice(at, 1);
    at -= 1;
    void next();
  });

  // Buttons.
  for (const b of $$(".sf-next, .sf-go")) b.addEventListener("click", () => void next());
  for (const b of $$(".sf-prev, .sf-back")) b.addEventListener("click", prev);
  // The countdown skips straight to the moment.
  $(".sf-count").addEventListener("click", () => player?.moment());
  // A tap on the credit shows the video's whole title (a phone cuts it short).
  $(".sf-credit").addEventListener("click", () => {
    const credit = $(".sf-credit");
    if (credit.dataset.open !== undefined) delete credit.dataset.open;
    else credit.dataset.open = "";
  });
  moreText.addEventListener("click", () => {
    const cardBox = $(".sf-card");
    const open = cardBox.dataset.more === undefined;
    if (open) cardBox.dataset.more = "";
    else delete cardBox.dataset.more;
    moreText.textContent = open ? "Less" : "More";
    moreText.setAttribute("aria-expanded", String(open));
  });
  for (const b of $$(".sf-sound")) b.addEventListener("click", () => setSound(!sound));
  $(".sf-hit").addEventListener("click", () => player?.toggle());
  for (const b of $$(".sf-moment"))
    b.addEventListener("click", () => {
      moreSheet.close();
      player?.moment();
    });
  $(".sf-restart").addEventListener("click", async () => {
    await post("/shuffle/reset", {});
    location.assign("/shuffle");
  });
  // The rail's pin word follows the pin (site.ts presses it).
  document.addEventListener("sg:mark", (e) => {
    const d = (e as CustomEvent).detail as { item: string; kind: string; on: boolean };
    const c = seen.find((x) => x.id === d.item);
    if (c && d.kind === "pin") c.pinned = d.on;
    if (c && d.kind === "heart") c.hearted = d.on;
  });
  // Not signed in, Pin opens the sign-up box (site.ts); once signed in, the pin goes through.
  if (!signedIn)
    for (const b of $$<HTMLElement>('.mark[data-mark="pin"]'))
      b.addEventListener("click", () => {
        try {
          sessionStorage.setItem(PIN_LATER, b.dataset.item ?? "");
        } catch {
          /* no storage: the pin is just not kept */
        }
      });

  // Keys, unless someone is typing or a box is open.
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector("dialog[open]")) return;
    if (root.dataset.state !== "card") return;
    const key = e.key.toLowerCase();
    const press = (sel: string) => $<HTMLElement>(sel).click();
    if (key === "arrowdown" || key === "j") void next();
    else if (key === "arrowup" || key === "k") prev();
    else if (key === "m") setSound(!sound);
    else if (key === "p") press('.sf-rail .mark[data-mark="pin"]');
    else if (key === "h") press('.sf-rail .mark[data-mark="heart"]');
    else if (key === "s") press('.sf-rail .mark[data-mark="share"]');
    else if (key === "a") press(".sf-rail .sf-open");
    else if (key === "g") player?.moment();
    else return;
    e.preventDefault();
  });

  // Swipes on a phone: up for the next insight, down for the one before. The
  // column follows the finger (unless motion is turned down), then goes or
  // snaps back; a quick flick counts as well as a long drag. On the video a
  // drag is always a swipe; on the insight, only once it has nothing more to
  // scroll that way; on the wide layout, only when the page cannot scroll.
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let drag: { y: number; x: number; t: number; dy: number; on: boolean; inCard: boolean } | null = null;
  const stage = $(".sf-stage");
  stage.addEventListener(
    "touchstart",
    (e) => {
      drag = null;
      const t = e.target as Element;
      if (e.touches.length !== 1 || t.closest("a, input, .sf-row, button:not(.sf-hit):not(.sf-more-text)")) return;
      drag = { y: e.touches[0]!.clientY, x: e.touches[0]!.clientX, t: performance.now(), dy: 0, on: false, inCard: !!t.closest(".sf-card") };
    },
    { passive: true },
  );
  stage.addEventListener(
    "touchmove",
    (e) => {
      if (!drag) return;
      const dy = e.touches[0]!.clientY - drag.y;
      const dx = e.touches[0]!.clientX - drag.x;
      if (!drag.on) {
        if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
        if (Math.abs(dx) > Math.abs(dy)) return void (drag = null);
        if (drag.inCard) {
          const box = $(".sf-card");
          if (dy < 0 ? box.scrollTop + box.clientHeight < box.scrollHeight - 1 : box.scrollTop > 0) return void (drag = null);
        }
        if (!oneScreen.matches) {
          const page = document.scrollingElement!;
          if (dy < 0 ? page.scrollTop + innerHeight < page.scrollHeight - 2 : page.scrollTop > 2) return void (drag = null);
        }
        drag.on = true;
        col.style.transition = "none";
      }
      if (e.cancelable) e.preventDefault();
      drag.dy = dy;
      if (!still.matches) {
        col.style.transform = `translateY(${dy * 0.6}px)`;
        col.style.opacity = String(Math.max(0.4, 1 - Math.abs(dy) / 600));
      }
    },
    { passive: false },
  );
  const letGo = (counts: boolean) => {
    const d = drag;
    drag = null;
    if (!d?.on) return;
    col.style.transition = "";
    col.style.transform = "";
    col.style.opacity = "";
    if (!counts) return;
    const speed = d.dy / Math.max(1, performance.now() - d.t); // px per ms
    if (d.dy < -70 || (d.dy < -24 && speed < -0.4)) {
      swiped();
      void next();
    } else if (d.dy > 70 || (d.dy > 24 && speed > 0.4)) prev();
  };
  stage.addEventListener("touchend", () => letGo(true));
  stage.addEventListener("touchcancel", () => letGo(false));

  // The first time on a phone, a word on swiping, over the video for a few seconds.
  const HINT = "sg:sf-swiped";
  const swiped = () => {
    try {
      localStorage.setItem(HINT, "1");
    } catch {
      /* not kept */
    }
  };
  let hinted = false;
  try {
    hinted = !!localStorage.getItem(HINT);
  } catch {
    hinted = true;
  }
  if (!hinted && oneScreen.matches && matchMedia("(pointer: coarse)").matches)
    window.setTimeout(() => {
      const hint = $(".sf-swipe-hint");
      hint.hidden = false;
      swiped();
      window.setTimeout(() => (hint.hidden = true), 3400);
    }, 2500);

  // The sheets. Filters: the same buttons as on a wide screen, moved into the
  // sheet while it is open and back after. More: the moment, the full
  // analysis (in this tab), the card's link, and Hide.
  const filterSheet = document.querySelector<HTMLDialogElement>(".sf-filter-sheet")!;
  const filters = $(".sf-filters");
  const filtersHome = filters.nextElementSibling;
  const openFilters = () => {
    moreSheet.close();
    filterSheet.querySelector(".sf-sheet-body")!.append(filters);
    filterSheet.showModal();
  };
  $(".sf-filter-btn").addEventListener("click", openFilters);
  $(".sf-filter-open").addEventListener("click", openFilters);
  filterSheet.addEventListener("close", () => filtersHome?.before(filters));
  $(".sf-more").addEventListener("click", () => moreSheet.showModal());
  for (const sheet of [filterSheet, moreSheet]) {
    sheet.querySelector(".prompt-close")?.addEventListener("click", () => sheet.close());
    // A press on the dimmed page around the sheet lands on the dialog itself.
    sheet.addEventListener("click", (e) => {
      if (e.target === sheet) sheet.close();
    });
  }
  // Signed out, Hide opens the sign-up box: the sheet makes way for it.
  hideSlot.addEventListener("click", () => {
    if (!signedIn) moreSheet.close();
  });
  // Back, from the sheet: the sheet goes as the card changes.
  moreSheet.querySelector(".sf-back")?.addEventListener("click", () => moreSheet.close());
  $(".sf-back10").addEventListener("click", () => {
    moreSheet.close();
    player?.back(10);
  });
  $(".sf-copy").addEventListener("click", async () => {
    const c = seen[at];
    if (!c) return;
    const word = $(".sf-copy-word");
    try {
      await navigator.clipboard.writeText(`${location.origin}/shuffle/${c.id}`);
      word.textContent = "Copied";
    } catch {
      word.textContent = "Could not copy: the address bar has it";
    }
  });

  // The first card: the one this page was opened on.
  if (data.card && !wanted(data.card)) {
    root.dataset.state = "card";
    void next();
  } else if (data.card) {
    seen.push(data.card);
    show(0, new Player(data.card, true));
    history.replaceState({ sf: data.card.id }, "", location.href);
    void topUp();
    // A Pin pressed before signing in.
    if (signedIn) {
      let later: string | null = null;
      try {
        later = sessionStorage.getItem(PIN_LATER);
        sessionStorage.removeItem(PIN_LATER);
      } catch {
        /* none kept */
      }
      if (later === data.card.id && !data.card.pinned) $<HTMLElement>('.sf-rail .mark[data-mark="pin"]').click();
    }
  } else end();
}
