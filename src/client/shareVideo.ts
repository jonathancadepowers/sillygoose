// A shared insight's video (SharePage.tsx): our own thumbnail until it is
// pressed, then YouTube's player in the same box, from three seconds before
// the moment. Used on the share page and in the embed card.
export function wireShareVideos(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>(".sh-video[data-yt]").forEach((box) => {
    const play = box.querySelector<HTMLButtonElement>(".sh-play");
    play?.addEventListener("click", () => {
      const id = box.dataset.yt!;
      const start = Number(box.dataset.start) || 0;
      const frame = document.createElement("iframe");
      frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?start=${start}&autoplay=1&rel=0&playsinline=1`;
      frame.title = "YouTube video player";
      frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      frame.allowFullscreen = true;
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      box.replaceChildren(frame);
      box.classList.add("is-playing");
    });
  });
}
