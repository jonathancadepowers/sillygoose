import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { Goose } from "./Goose.js";
import { asset } from "../../assets.js";
import type { Viewer } from "../../auth/session.js";
import { KIND_OF, NOTE_MAX, type Share } from "../../shares.js";
import { formatTime } from "../../../shared/timeline.js";

// A shared insight (/s/<id>): who shared it, the video large and ready at the
// moment, the insight, the sharer's note, and ways to pass it on. The sharer
// (and an administrator) also gets a bar to copy the link or delete the share,
// and can edit the note. src/client/site.ts does the pressing.
//
// The video starts as our own copy of its thumbnail: nothing is fetched from
// YouTube until the visitor presses play (the privacy page promises this).
// It plays from three seconds before the moment, so the lead-in is heard.

export const LEAD_IN = 3;
export const startOf = (s: Share): number => Math.max(0, Math.floor(s.seconds) - LEAD_IN);
const youtubeAt = (s: Share, t: number): string => `https://www.youtube.com/watch?v=${encodeURIComponent(s.video.externalId)}&t=${t}s`;
const playable = (s: Share): boolean => s.video.kind === "youtube" && s.video.embeddable !== false;

// The embed code's height: the card's own height at 640 wide, worked out
// from how many lines its title, description and note take there (measured
// against the real card), with a little room to spare. Narrower, the video
// shrinks faster than the text grows, so this height still holds it.
const lines = (text: string, perLine: number): number => text.split("\n").reduce((n, part) => n + Math.max(1, Math.ceil(part.length / perLine)), 0);
export const embedHeight = (s: Share): number => {
  const fixed = 360 + 34 + 22 + 49 + 2; // video, padding, chip line, footer, borders
  const title = lines(s.title, 52) * 25.2 + 10;
  const desc = lines(s.description, 82) * 22.5 + 10;
  const note = s.note ? lines(s.note, 66) * 26.4 + 12 : 0;
  return Math.ceil((fixed + title + desc + note + 12) / 10) * 10;
};
export const embedCode = (s: Share, origin: string): string =>
  `<iframe src="${origin}/s/${s.publicId}/embed" width="640" height="${embedHeight(s)}" style="border:0;max-width:100%" title="Silly Goose: ${s.title.replace(/[<>&"]/g, "")}" loading="lazy"></iframe>`;

// The video: our thumbnail with a play button, or, for a video its maker
// will not let other sites play, a link to it on YouTube at the moment.
export const ShareVideo: FC<{ share: Share; size?: "big" | "card" }> = ({ share, size = "big" }) => {
  const t = startOf(share);
  const thumb = `/thumb/${encodeURIComponent(share.video.externalId)}.jpg`;
  if (!playable(share)) {
    return (
      <a class={`sh-video sh-out sh-${size}`} href={youtubeAt(share, t)} target="_blank" rel="noopener noreferrer">
        <img src={thumb} alt="" />
        <span class="sh-shade"></span>
        <span class="sh-mid">
          <span class="sh-watch">Watch on YouTube from {formatTime(t)} ↗</span>
        </span>
        {size === "big" && <span class="sh-quiet">The creator doesn’t allow this video to play on other sites</span>}
      </a>
    );
  }
  return (
    <div class={`sh-video sh-${size}`} data-yt={share.video.externalId} data-start={t}>
      <button type="button" class="sh-play" aria-label={`Play from ${formatTime(t)}. Loads YouTube.`}>
        <img src={thumb} alt="" />
        <span class="sh-shade"></span>
        <span class="sh-mid">
          <span class="sh-ball">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
            </svg>
          </span>
          <span class="sh-from">Play from {formatTime(t)}</span>
        </span>
        {size === "big" && <span class="sh-quiet">Plays on YouTube, once you press play</span>}
      </button>
    </div>
  );
};

const Chip: FC<{ share: Share }> = ({ share }) => <span class={`chip chip-${KIND_OF[share.section].color} sh-kind`}>{KIND_OF[share.section].word}</span>;

// The link-preview tags (X, Bluesky, chat apps) and the oEmbed address, for the page's <head>.
export const ShareHead: FC<{ share: Share; origin: string }> = ({ share, origin }) => {
  const url = `${origin}/s/${share.publicId}`;
  const said = share.note ? `“${share.note}” ${share.sharer}` : share.description;
  return (
    <>
      <meta name="description" content={share.description} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content="article" />
      <meta property="og:site_name" content="Silly Goose" />
      <meta property="og:title" content={share.title} />
      <meta property="og:description" content={said} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={`${origin}/thumb/${encodeURIComponent(share.video.externalId)}.jpg`} />
      <meta name="twitter:card" content="summary_large_image" />
      <link rel="alternate" type="application/json+oembed" href={`${origin}/oembed?format=json&url=${encodeURIComponent(url)}`} title={share.title} />
    </>
  );
};

export const SharePage: FC<{ share: Share; viewer: Viewer | null; origin: string }> = ({ share, viewer, origin }) => {
  const owner = viewer?.id === share.userId;
  const admin = !!viewer?.admin;
  const url = `${origin}/s/${share.publicId}`;
  const postText = `${share.title}`;
  return (
    <SiteLayout title={share.title} viewer={viewer} head={<ShareHead share={share} origin={origin} />}>
      {(owner || admin) && (
        <div class="sh-own">
          <div class="sh-own-in">
            <p>{owner ? "This is your share. Only you see these controls." : `Shared by ${share.sharer}. As an administrator you can delete it.`}</p>
            <div class="sh-own-acts">
              <button type="button" class="sh-btn sh-btn-ink sh-del-open">
                Delete share
              </button>
            </div>
          </div>
          <div class="sh-own-in sh-confirm" role="alertdialog" aria-labelledby="sh-del-h" hidden>
            <div>
              <p class="sh-confirm-h" id="sh-del-h">
                Delete this share?
              </p>
              <p class="sh-confirm-p">The link will stop working for anyone you’ve sent it to. The video’s analysis stays as it is.</p>
            </div>
            <div class="sh-own-acts">
              <button type="button" class="sh-btn sh-btn-line sh-del-keep">
                Keep it
              </button>
              <button type="button" class="sh-btn sh-btn-red sh-del" data-share={share.publicId}>
                Delete share
              </button>
            </div>
          </div>
        </div>
      )}
      <article class="sh" data-share={share.publicId}>
        <p class="sh-who">
          <strong>{share.sharer}</strong> found a portion of this video especially insightful and wants to share it with you. {playable(share) ? "Clicking play jumps to the exact location." : "The link opens YouTube at the exact location."}
          {owner && (
            <>
              {" "}
              <button type="button" class="sh-rename" data-name={share.sharer}>
                Change name
              </button>
            </>
          )}
        </p>

        <div class="sh-watchbox">
          <ShareVideo share={share} />
          <div class="sh-under">
            <p class="sh-vtitle">
              <a href={`/a/${share.video.publicId}`}>
                <strong>{share.video.title ?? "The video"}</strong>
              </a>
              {share.video.channel && <span> · {share.video.channel}</span>}
            </p>
            <span class="sh-said">Said at {formatTime(Math.floor(share.seconds))}</span>
          </div>
        </div>

        <section class="sh-insight" aria-labelledby="sh-title">
          <Chip share={share} />
          <h1 class="sh-title" id="sh-title">
            {share.title}
          </h1>
          <p class="sh-desc">{share.description}</p>
        </section>

        {(share.note || owner) && (
          <figure class="sh-note">
            {share.note && <blockquote class="sh-note-text">{share.note}</blockquote>}
            <figcaption class="sh-note-cap">
              {owner ? (
                <>
                  {share.note ? "Your note" : "Add a note on why you shared it (optional)"}
                  <button type="button" class="sh-link sh-note-edit">
                    {share.note ? "Edit" : "Write a note"}
                  </button>
                  {share.note && (
                    <button type="button" class="sh-link sh-link-red sh-note-del">
                      Delete note
                    </button>
                  )}
                </>
              ) : (
                <>{share.sharer}, on why they shared it</>
              )}
            </figcaption>
          </figure>
        )}
        {owner && (
          <form class="sh-note-form" hidden>
            <label for="sh-note-in">
              Why you shared it <span>(optional)</span>
            </label>
            <textarea id="sh-note-in" rows={3} maxlength={NOTE_MAX}>
              {share.note ?? ""}
            </textarea>
            <div class="sh-note-row">
              <span class="sh-count" aria-live="polite">
                {(share.note ?? "").length} / {NOTE_MAX}
              </span>
              <div class="sh-own-acts">
                <button type="button" class="sh-btn sh-btn-line sh-note-cancel">
                  Cancel
                </button>
                <button type="submit" class="sh-btn sh-btn-ink">
                  Save note
                </button>
              </div>
            </div>
            <p class="sh-err" role="alert" hidden></p>
          </form>
        )}

        <section class="sh-pass" aria-labelledby="sh-pass-h">
          <h2 class="sh-label" id="sh-pass-h">
            Pass it on
          </h2>
          <button type="button" class="sh-btn sh-btn-orange sh-native" data-url={url} data-title={share.title} hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            Share…
          </button>
          <div class="sh-pass-row">
            <a class="sh-btn sh-btn-ink" href={`https://x.com/intent/post?text=${encodeURIComponent(postText)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
              Post on X
            </a>
            <a class="sh-btn sh-btn-ink" href={`https://bsky.app/intent/compose?text=${encodeURIComponent(`${postText}\n\n${url}`)}`} target="_blank" rel="noopener noreferrer">
              Post on Bluesky
            </a>
            <button type="button" class="sh-btn sh-btn-line sh-copy" data-url={url}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2" />
                <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" stroke-width="2" />
              </svg>
              Copy link
            </button>
            <button type="button" class="sh-btn sh-btn-line sh-embed-open" aria-expanded="false" aria-controls="sh-embed">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M8 7l-5 5 5 5M16 7l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              Embed
            </button>
          </div>
          <div class="sh-embed" id="sh-embed" hidden>
            <label for="sh-embed-code">Put this on your own site</label>
            <textarea id="sh-embed-code" readonly rows={3}>
              {embedCode(share, origin)}
            </textarea>
            <div class="sh-embed-row">
              <p>Shows the video, the insight and {owner ? "your" : "the"} note in a card that links back here. The video only loads from YouTube when a reader presses play.</p>
              <button type="button" class="sh-btn sh-btn-ink sh-copy-code">
                Copy code
              </button>
            </div>
          </div>
        </section>

        <div class="sh-more">
          <a class="sh-card" href={`/a/${share.video.publicId}`}>
            <span class="sh-label">This video, broken down</span>
            <span class="sh-card-big">See every tool, term and tip from it →</span>
          </a>
          <a class="sh-card sh-card-ink" href="/">
            <span class="sh-label">New here? This is Silly Goose</span>
            <span class="sh-card-big">Less watching. More knowing. Try it on any video →</span>
          </a>
        </div>
      </article>
    </SiteLayout>
  );
};

// No such share (never made, or deleted).
export const ShareGonePage: FC<{ viewer: Viewer | null }> = ({ viewer }) => (
  <SiteLayout title="Share not found" viewer={viewer}>
    <article class="sh sh-gone">
      <h1 class="sh-title">This share isn’t here.</h1>
      <p class="sh-desc">It may have been removed by the person who shared it.</p>
      <div class="sh-more">
        <a class="sh-card sh-card-ink" href="/">
          <span class="sh-label">This is Silly Goose</span>
          <span class="sh-card-big">Less watching. More knowing. →</span>
        </a>
      </div>
    </article>
  </SiteLayout>
);

// The card other sites show in an iframe (/s/<id>/embed). A page of its own:
// no navbar, no sign-in, no cookies. Every link opens the share page in a new
// tab. Narrow (under about 420 wide) it leaves out the description and note.
export const EmbedPage: FC<{ share: Share | null; origin: string }> = ({ share, origin }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="robots" content="noindex" />
      <title>{share ? `Silly Goose: ${share.title}` : "Silly Goose"}</title>
      <link rel="stylesheet" href={asset("embed.css")} />
    </head>
    <body>
      {share ? (
        <div class="em">
          <ShareVideo share={share} size="card" />
          <a class="em-body" href={`${origin}/s/${share.publicId}`} target="_blank" rel="noopener">
            <span class="em-meta">
              <Chip share={share} />
              <span>
                {share.video.channel ?? "YouTube"} · at {formatTime(Math.floor(share.seconds))}
              </span>
            </span>
            <span class="em-title">{share.title}</span>
            <span class="em-desc">{share.description}</span>
            {share.note && <span class="em-note">{share.note}</span>}
          </a>
          <div class="em-foot">
            <span>
              Shared by <strong>{share.sharer}</strong>
            </span>
            <a href={`${origin}/s/${share.publicId}`} target="_blank" rel="noopener">
              <Goose class="em-goose" />
              Silly Goose ↗
            </a>
          </div>
        </div>
      ) : (
        <div class="em em-gone">
          <p>This share was removed.</p>
          <a href={`${origin}/`} target="_blank" rel="noopener">
            <Goose class="em-goose" />
            Silly Goose ↗
          </a>
        </div>
      )}
      <script type="module" src={asset("embed.js")}></script>
    </body>
  </html>
);
