// A shared insight's video (SharePage.tsx): our own thumbnail until it is
// pressed, then YouTube's player in the same box, from three seconds before
// the moment (or wherever the sharer set it). Used on the share page and in
// the embed card.
//
// Once playing, the player is asked to report where it is: the box then
// carries `data-now` (whole seconds) and fires "sg:time", which the sharer's
// "Start where it's playing" uses. "sg:seek" (detail: seconds) moves it.
const PLAYER = "https://www.youtube-nocookie.com";

export function wireShareVideos(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>(".sh-video[data-yt]").forEach((box) => {
    const play = box.querySelector<HTMLButtonElement>(".sh-play");
    play?.addEventListener("click", () => {
      const id = box.dataset.yt!;
      const start = Number(box.dataset.start) || 0;
      const frame = document.createElement("iframe");
      // A phone will not start a video with sound from a press outside its
      // player: there it starts muted, with Tap for Sound over it.
      const touch = window.matchMedia("(pointer: coarse)").matches;
      frame.src = `${PLAYER}/embed/${encodeURIComponent(id)}?start=${start}&autoplay=1${touch ? "&mute=1" : ""}&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
      frame.title = "YouTube video player";
      frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      frame.allowFullscreen = true;
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      box.replaceChildren(frame);
      box.classList.add("is-playing");
      if (touch) {
        const loud = document.createElement("button");
        loud.type = "button";
        loud.className = "sh-loud";
        loud.textContent = "Tap for Sound";
        loud.addEventListener("click", () => {
          for (const [func, args] of [["unMute", []], ["setVolume", [100]], ["playVideo", []]] as const)
            frame.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), PLAYER);
          loud.remove();
        });
        box.append(loud);
      }
      let heard = false;
      frame.addEventListener("load", () => {
        let tries = 0;
        const ask = window.setInterval(() => {
          if (heard || ++tries > 12) window.clearInterval(ask);
          else frame.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), PLAYER);
        }, 500);
      });
      window.addEventListener("message", (e) => {
        if (e.origin !== PLAYER || e.source !== frame.contentWindow || typeof e.data !== "string") return;
        let report: { event?: string; info?: unknown };
        try {
          report = JSON.parse(e.data) as typeof report;
        } catch {
          return;
        }
        heard = true;
        const info = report.info as { currentTime?: unknown } | null;
        if ((report.event === "infoDelivery" || report.event === "initialDelivery") && info && typeof info.currentTime === "number") {
          const now = Math.floor(info.currentTime);
          if (box.dataset.now !== String(now)) {
            box.dataset.now = String(now);
            box.dispatchEvent(new CustomEvent("sg:time", { detail: now }));
          }
        }
      });
      box.addEventListener("sg:seek", (e) => {
        const t = Number((e as CustomEvent).detail);
        frame.contentWindow?.postMessage(JSON.stringify({ event: "command", func: "seekTo", args: [t, true] }), PLAYER);
      });
    });
  });
}
