// Shuffle (ShufflePage.tsx): one insight at a time.
//
// Each card's video is YouTube's player, started ten seconds before the moment
// with the sound off. The next card's player is loaded, paused, while this one
// plays, so Next is instant. The page's own address follows the card, and the
// browser's back and forward walk the cards seen here.
//
// Keys: ↓ or J next, ↑ or K previous, M sound, P pin, S share, A the full
// analysis, G the moment itself. On a phone, swipe up for next and down for previous.

import { postedAgo } from "../shared/ago.js";

type Card = {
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
  pinned: boolean;
};

const PLAYER = "https://www.youtube-nocookie.com";
const PIN_LATER = "sg:sf-pin"; // a Pin pressed before signing in, to go through after

// One card's YouTube player. Commands wait until the player has answered.
class Player {
  frame: HTMLIFrameElement;
  ready = false;
  time = 0;
  duration = 0;
  state = -1;
  failed = false;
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
  begin(sound: boolean): void {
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
  const root = document.querySelector<HTMLElement>(".sf");
  if (!root) return;
  const $ = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const $$ = <T extends Element = HTMLElement>(sel: string) => Array.from(root.querySelectorAll<T>(sel));
  const frames = $(".sf-frames");
  const col = $(".sf-col");
  const data = JSON.parse($("script.sf-data").textContent || "{}") as { card: Card | null };

  // The cards seen on this page, in order, and which one is showing.
  const seen: Card[] = [];
  let at = -1;
  let player: Player | null = null;
  // The card after the last one seen, already loading (null: being fetched, or none left).
  let waiting: { card: Card; player: Player } | null = null;
  let fetching: Promise<void> | null = null;
  let none = false;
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
  const tick = () => {
    const p = player;
    if (!p) return;
    const c = p.card;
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
    $(".sf-video-title").textContent = c.video ? `· ${c.video}` : "";
    $(".sf-posted").textContent = c.posted ? `· ${postedAgo(new Date(c.posted))}` : "";
    const chip = $(".sf-chip");
    chip.className = `chip chip-${c.color} sf-chip`;
    chip.textContent = c.kind;
    $(".sf-title-text").textContent = c.title;
    $(".sf-desc").textContent = c.description;
    const why = $(".sf-why");
    why.hidden = !c.context;
    $(".sf-why-text").textContent = c.context ?? "";
    for (const b of $$<HTMLElement>(".mark[data-item]")) b.dataset.item = c.id;
    for (const b of $$<HTMLElement>('.mark[data-mark="pin"]')) b.setAttribute("aria-pressed", String(c.pinned));
    for (const w of $$(".sf-pin-word")) w.textContent = c.pinned ? "Pinned" : "Pin";
    for (const a of $$<HTMLAnchorElement>(".sf-open")) a.href = c.page;
    document.title = `${c.title} · Shuffle · Silly Goose`;
    $<HTMLButtonElement>(".sf-prev").disabled = at <= 0;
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
    root.dataset.state = "card";
    root.dataset.moment = "before";
    fill(c);
    tick();
  };

  // Fetches the card after the last one seen and starts its player, paused.
  const fetchNext = (seenId: string | null): Promise<void> => {
    fetching = (async () => {
      const exclude = seen.map((c) => c.id);
      const r = await post("/shuffle/next", { seen: seenId, exclude });
      const card = (r?.card as Card | null | undefined) ?? null;
      if (r && typeof r.channels === "number") $(".sf-channels").textContent = String(r.channels);
      waiting?.player.drop();
      waiting = null;
      none = !card && !!r;
      if (card) {
        const p = new Player(card, false);
        frames.append(p.frame);
        waiting = { card, player: p };
      }
    })().finally(() => {
      fetching = null;
    });
    return fetching;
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
      history.pushState({ sf: seen[at]!.id }, "", `/shuffle/${seen[at]!.id}`);
      return;
    }
    busy = true;
    try {
      if (!waiting && fetching) await fetching;
      if (!waiting && !none) await fetchNext(null);
      if (!waiting) {
        if (none) end();
        return;
      }
      const { card, player: p } = waiting;
      waiting = null;
      seen.push(card);
      go(1);
      show(seen.length - 1, p);
      history.pushState({ sf: card.id }, "", `/shuffle/${card.id}`);
      void fetchNext(card.id);
    } finally {
      busy = false;
    }
  }

  const prev = () => {
    if (at <= 0) return;
    go(-1);
    show(at - 1);
    history.pushState({ sf: seen[at]!.id }, "", `/shuffle/${seen[at]!.id}`);
  };

  const end = () => {
    player?.drop();
    player = null;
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

  // Buttons.
  $(".sf-next").addEventListener("click", () => void next());
  $(".sf-prev").addEventListener("click", prev);
  for (const b of $$(".sf-sound")) b.addEventListener("click", () => setSound(!sound));
  $(".sf-hit").addEventListener("click", () => player?.toggle());
  for (const b of $$(".sf-moment")) b.addEventListener("click", () => player?.moment());
  $(".sf-restart").addEventListener("click", async () => {
    await post("/shuffle/reset", {});
    location.assign("/shuffle");
  });
  // The rail's pin word follows the pin (site.ts presses it).
  document.addEventListener("sg:mark", (e) => {
    const d = (e as CustomEvent).detail as { item: string; kind: string; on: boolean };
    const c = seen.find((x) => x.id === d.item);
    if (c && d.kind === "pin") c.pinned = d.on;
    if (c === seen[at]) for (const w of $$(".sf-pin-word")) w.textContent = d.on ? "Pinned" : "Pin";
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
    else if (key === "s") press('.sf-rail .mark[data-mark="share"]');
    else if (key === "a") press(".sf-rail .sf-open");
    else if (key === "g") player?.moment();
    else return;
    e.preventDefault();
  });

  // Swipes on a phone: the card follows the finger, then goes or snaps back.
  let from: { y: number; x: number } | null = null;
  col.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1 || (e.target as Element).closest("a, button:not(.sf-hit)")) return;
      from = { y: e.touches[0]!.clientY, x: e.touches[0]!.clientX };
    },
    { passive: true },
  );
  col.addEventListener(
    "touchmove",
    (e) => {
      if (!from) return;
      const dy = e.touches[0]!.clientY - from.y;
      const dx = e.touches[0]!.clientX - from.x;
      if (Math.abs(dx) > Math.abs(dy)) return;
      // Only when the page itself has nowhere to scroll that way.
      const page = document.scrollingElement!;
      const canScroll = dy < 0 ? page.scrollTop + innerHeight < page.scrollHeight - 2 : page.scrollTop > 2;
      if (canScroll) return;
      col.style.transform = `translateY(${dy * 0.6}px)`;
      col.style.opacity = String(Math.max(0.4, 1 - Math.abs(dy) / 600));
    },
    { passive: true },
  );
  col.addEventListener("touchend", (e) => {
    if (!from) return;
    const dy = (e.changedTouches[0]?.clientY ?? from.y) - from.y;
    const moved = col.style.transform !== "";
    from = null;
    col.style.transform = "";
    col.style.opacity = "";
    if (!moved) return;
    if (dy < -70) void next();
    else if (dy > 70) prev();
  });

  // The first card: the one this page was opened on.
  if (data.card) {
    seen.push(data.card);
    show(0, new Player(data.card, true));
    history.replaceState({ sf: data.card.id }, "", location.href);
    void fetchNext(null);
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
