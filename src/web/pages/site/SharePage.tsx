import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import { Goose } from "./Goose.js";
import { asset } from "../../assets.js";
import type { Viewer } from "../../auth/session.js";
import { KIND_OF, NOTE_MAX, type Share } from "../../shares.js";
import type { ItemSection } from "../../../db/schema.js";
import { formatTime } from "../../../shared/timeline.js";
import { forBluesky, forCopy, forX, postText, videoForBluesky, videoForCopy, videoForX, videoPostText } from "../../sharePost.js";

// A shared insight (/s/<id>): who shared it, the video large and ready at the
// moment, the insight, the sharer's note, and ways to pass it on. The sharer
// (and an administrator) also gets a bar to copy the link or delete the share,
// and can edit the note. src/client/site.ts does the pressing.
//
// The video starts as our own copy of its thumbnail: nothing is fetched from
// YouTube until the visitor presses play (the privacy page promises this).
// It plays from three seconds before the moment, so the lead-in is heard.

export const LEAD_IN = 3;
export const startOf = (s: Share): number => s.startSeconds ?? Math.max(0, Math.floor(s.seconds) - LEAD_IN);
const youtubeAt = (s: Share, t: number): string => `https://www.youtube.com/watch?v=${encodeURIComponent(s.video.externalId)}&t=${t}s`;
const playable = (s: Share): boolean => s.video.kind === "youtube" && s.video.embeddable !== false;

// The embed code's height: the card's own height at 640 wide, worked out
// from how many lines its title, description and note take there (measured
// against the real card), with a little room to spare. Narrower, the video
// shrinks faster than the text grows, so this height still holds it.
const lines = (text: string, perLine: number): number => text.split("\n").reduce((n, part) => n + Math.max(1, Math.ceil(part.length / perLine)), 0);
export const embedHeight = (s: Share): number => {
  if (s.kind === "video") {
    const rows = s.moments.reduce((n, m) => n + lines(m.title, 60) * 21 + 10, 0);
    const note = s.note ? lines(s.note, 66) * 26.4 + 12 : 0;
    return Math.ceil((360 + 34 + 22 + lines(s.video.title ?? "", 52) * 25.2 + 10 + rows + note + 49 + 2 + 16) / 10) * 10;
  }
  const fixed = 360 + 34 + 22 + 49 + 2; // video, padding, chip line, footer, borders
  const title = lines(s.title, 52) * 25.2 + 10;
  const desc = lines(s.description, 82) * 22.5 + 10;
  const note = s.note ? lines(s.note, 66) * 26.4 + 12 : 0;
  return Math.ceil((fixed + title + desc + note + 12) / 10) * 10;
};
export const embedCode = (s: Share, origin: string): string =>
  `<iframe src="${origin}/s/${s.publicId}/embed" width="640" height="${embedHeight(s)}" style="border:0;max-width:100%" title="Silly Goose: ${(s.kind === "video" ? (s.video.title ?? "") : s.title).replace(/[<>&"]/g, "")}" loading="lazy"></iframe>`;

// "46 minutes", "1 hour and 12 minutes": how long a video is, in words.
export const lengthInWords = (seconds: number | null): string | null => {
  if (!seconds || seconds < 30) return null;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  const mins = (n: number) => `${n} minute${n === 1 ? "" : "s"}`;
  if (!h) return mins(Math.max(1, m));
  return `${h} hour${h === 1 ? "" : "s"}${m ? ` and ${mins(m)}` : ""}`;
};

// The words after the sharer's name at the top, unless they changed them for this share.
export const usualIntro = (s: Share): string => {
  if (s.kind === "video") {
    const long = lengthInWords(s.video.duration);
    return long ? `says this whole video is worth your ${long}.` : "says this whole video is worth your time.";
  }
  return `found a portion of this video especially insightful and wants to share it with you. ${playable(s) ? "Clicking play jumps to the exact location." : "The link opens YouTube at the exact location."}`;
};

// The video: our thumbnail with a play button, or, for a video its maker
// will not let other sites play, a link to it on YouTube at the moment.
// `label`: what the play button says, in place of "Play from 0:44".
export const ShareVideo: FC<{ share: Share; size?: "big" | "card"; label?: string }> = ({ share, size = "big", label }) => {
  const t = startOf(share);
  const thumb = `/thumb/${encodeURIComponent(share.video.externalId)}.jpg`;
  if (!playable(share)) {
    return (
      <a class={`sh-video sh-out sh-${size}`} href={youtubeAt(share, t)} target="_blank" rel="noopener noreferrer">
        <img src={thumb} alt="" />
        <span class="sh-shade"></span>
        <span class="sh-mid">
          <span class="sh-watch">{t > 0 ? `Watch on YouTube from ${formatTime(t)}` : "Watch on YouTube"} ↗</span>
        </span>
        {size === "big" && <span class="sh-quiet">The creator doesn’t allow this video to play on other sites</span>}
      </a>
    );
  }
  return (
    <div class={`sh-video sh-${size}`} data-yt={share.video.externalId} data-start={t}>
      <button type="button" class="sh-play" aria-label={`${label ?? `Play from ${formatTime(t)}`}. Loads YouTube.`}>
        <img src={thumb} alt="" />
        <span class="sh-shade"></span>
        <span class="sh-mid">
          <span class="sh-ball">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
            </svg>
          </span>
          <span class="sh-from">{label ?? `Play from ${formatTime(t)}`}</span>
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
  const video = share.kind === "video";
  const title = video ? (share.video.title ?? "A video worth watching") : share.title;
  const about = video ? `Three moments to catch: ${share.moments.map((m) => `${formatTime(Math.floor(m.seconds))} ${m.title}`).join(" · ")}` : share.description;
  const said = share.note ? `“${share.note}” ${share.sharer}` : about;
  return (
    <>
      <meta name="description" content={about} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content="article" />
      <meta property="og:site_name" content="Silly Goose" />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={said} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={`${origin}/thumb/${encodeURIComponent(share.video.externalId)}.jpg`} />
      <meta name="twitter:card" content="summary_large_image" />
      <link rel="alternate" type="application/json+oembed" href={`${origin}/oembed?format=json&url=${encodeURIComponent(url)}`} title={title} />
    </>
  );
};

// The count chips under "Wanna see?", as the video's own page shows them.
const COUNTS: { section: ItemSection; one: string; many: string; color: string }[] = [
  { section: "tool", one: "tool", many: "tools", color: "blue" },
  { section: "term", one: "term", many: "terms", color: "orange" },
  { section: "argument", one: "tip & take", many: "tips & takes", color: "green" },
];

export const SharePage: FC<{ share: Share; viewer: Viewer | null; origin: string; counts: Record<ItemSection, number> }> = ({ share, viewer, origin, counts }) => {
  if (share.kind === "video") return <VideoSharePage share={share} viewer={viewer} origin={origin} counts={counts} />;
  const owner = viewer?.id === share.userId;
  const admin = !!viewer?.admin;
  const url = `${origin}/s/${share.publicId}`;
  // What the post says (sharePost.ts): the sharer's note leads only when it is the sharer posting.
  const post = { section: share.section, title: share.title, description: share.description, seconds: share.startSeconds ?? Math.floor(share.seconds), video: share.video.title, channel: share.video.channel, note: owner ? share.note : null };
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
        {owner ? (
          // The sharer can reword this line, for this share only (saved as they type, site.ts).
          <div class="sh-who-own">
            <p class="sh-who">
              <strong>{share.sharer}</strong>{" "}
              <span class="sh-intro-in" contenteditable="plaintext-only" role="textbox" aria-label="The line under your name on this share" spellcheck={true} data-usual={usualIntro(share)}>
                {share.intro ?? usualIntro(share)}
              </span>
            </p>
            <p class="sh-who-cap">
              <button type="button" class="sh-link sh-intro-reset" hidden={!share.intro}>
                Back to the usual line
              </button>
              <span class="sh-saved" aria-live="polite"></span>
            </p>
          </div>
        ) : (
          <p class="sh-who">
            <strong>{share.sharer}</strong> {share.intro ?? usualIntro(share)}
          </p>
        )}

        <div class="sh-watchbox">
          <ShareVideo share={share} />
          <div class="sh-under">
            <p class="sh-vtitle">
              <a href={`/a/${share.video.publicId}`}>
                <strong>{share.video.title ?? "The video"}</strong>
              </a>
              {share.video.channel && <span> · {share.video.channel}</span>}
            </p>
            {owner && playable(share) ? (
              // The sharer can move where the video starts (saved as it changes, site.ts).
              <div class="sh-start" data-max={share.video.duration ?? undefined}>
                <label class="sh-said" for="sh-start-in">
                  Starts at
                </label>
                <button type="button" class="sh-nudge" data-by="-1" aria-label="One second earlier">
                  −
                </button>
                <input id="sh-start-in" class="sh-start-in" type="text" inputmode="numeric" autocomplete="off" spellcheck={false} value={formatTime(startOf(share))} />
                <button type="button" class="sh-nudge" data-by="1" aria-label="One second later">
                  +
                </button>
                <button type="button" class="sh-here" hidden>
                  Start where it’s playing
                </button>
                <span class="sh-said sh-said-at">Said at {formatTime(Math.floor(share.seconds))}</span>
                <span class="sh-saved" aria-live="polite"></span>
              </div>
            ) : (
              <span class="sh-said">Said at {formatTime(Math.floor(share.seconds))}</span>
            )}
          </div>
        </div>

        <section class="sh-insight" aria-labelledby="sh-title">
          <Chip share={share} />
          <h1 class="sh-title" id="sh-title">
            {share.title}
          </h1>
          <p class="sh-desc">{share.description}</p>
        </section>

        {owner ? (
          // The sharer writes the note right here; it is saved as they type (site.ts).
          <figure class="sh-note sh-note-own">
            <textarea class="sh-note-in" rows={1} maxlength={NOTE_MAX} placeholder="Add a note on why you shared it (optional)" aria-label="Your note on why you shared it">
              {share.note ?? ""}
            </textarea>
            <figcaption class="sh-note-cap">
              <span>Your note. It saves as you type.</span>
              <span class="sh-count">
                {(share.note ?? "").length} / {NOTE_MAX}
              </span>
              <span class="sh-saved" aria-live="polite"></span>
            </figcaption>
          </figure>
        ) : (
          share.note && (
            <figure class="sh-note">
              <blockquote class="sh-note-text">{share.note}</blockquote>
              <figcaption class="sh-note-cap">{share.sharer}, on why they shared it</figcaption>
            </figure>
          )
        )}

        <section class="sh-pass" aria-labelledby="sh-pass-h">
          <h2 class="sh-label" id="sh-pass-h">
            Pass it on
          </h2>
          <button type="button" class="sh-btn sh-btn-orange sh-native" data-url={url} data-title={share.title} data-text={postText(post)} hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            Share…
          </button>
          <div class="sh-pass-row">
            <a class="sh-btn sh-btn-ink" href={`https://x.com/intent/post?text=${encodeURIComponent(forX(post))}&url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
              Post on X
            </a>
            <a class="sh-btn sh-btn-ink" href={`https://bsky.app/intent/compose?text=${encodeURIComponent(forBluesky(post, url))}`} target="_blank" rel="noopener noreferrer">
              Post on Bluesky
            </a>
            <button type="button" class="sh-btn sh-btn-line sh-copy" data-url={url} data-text={forCopy(post, url)}>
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
          <a class="sh-card sh-card-video" href={`/a/${share.video.publicId}`}>
            <span class="sh-card-big">Silly Goose has analyzed this entire video and extracted insights. Wanna see? →</span>
            <span class="chips sh-counts">
              {COUNTS.filter((c) => counts[c.section] > 0).map((c) => (
                <span class={`chip chip-${c.color}`}>
                  {counts[c.section]} {counts[c.section] === 1 ? c.one : c.many}
                </span>
              ))}
            </span>
          </a>
          <a class="sh-card sh-card-ink" href="/">
            <span class="sh-label">New here?</span>
            <span class="sh-card-big">Silly Goose extracts AI-related insights from videos: tools, terms, and tips.</span>
            <span class="sh-card-foot">
              <span class="chip chip-yellow">100% free, no ads</span>
              <span class="sh-card-go">Learn more →</span>
            </span>
          </a>
        </div>
      </article>
    </SiteLayout>
  );
};

// The parts the two kinds of share page have in common.
const OwnerBar: FC<{ share: Share; owner: boolean }> = ({ share, owner }) => (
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
);

const SharerLine: FC<{ share: Share; owner: boolean }> = ({ share, owner }) =>
  owner ? (
    <div class="sh-who-own">
      <p class="sh-who">
        <strong>{share.sharer}</strong>{" "}
        <span class="sh-intro-in" contenteditable="plaintext-only" role="textbox" aria-label="The line under your name on this share" spellcheck={true} data-usual={usualIntro(share)}>
          {share.intro ?? usualIntro(share)}
        </span>
      </p>
      <p class="sh-who-cap">
        <button type="button" class="sh-link sh-intro-reset" hidden={!share.intro}>
          Back to the usual line
        </button>
        <span class="sh-saved" aria-live="polite"></span>
      </p>
    </div>
  ) : (
    <p class="sh-who">
      <strong>{share.sharer}</strong> {share.intro ?? usualIntro(share)}
    </p>
  );

const Note: FC<{ share: Share; owner: boolean; ask: string }> = ({ share, owner, ask }) =>
  owner ? (
    <figure class="sh-note sh-note-own">
      <textarea class="sh-note-in" rows={1} maxlength={NOTE_MAX} placeholder={ask} aria-label="Your note on why you shared it">
        {share.note ?? ""}
      </textarea>
      <figcaption class="sh-note-cap">
        <span>Your note. It saves as you type.</span>
        <span class="sh-count">
          {(share.note ?? "").length} / {NOTE_MAX}
        </span>
        <span class="sh-saved" aria-live="polite"></span>
      </figcaption>
    </figure>
  ) : share.note ? (
    <figure class="sh-note">
      <blockquote class="sh-note-text">{share.note}</blockquote>
      <figcaption class="sh-note-cap">{share.sharer}, on why they shared it</figcaption>
    </figure>
  ) : null;

const PassItOn: FC<{ share: Share; origin: string; owner: boolean; x: string; bluesky: string; copy: string; text: string; title: string }> = ({ share, origin, owner, x, bluesky, copy, text, title }) => {
  const url = `${origin}/s/${share.publicId}`;
  return (
    <section class="sh-pass" aria-labelledby="sh-pass-h">
      <h2 class="sh-label" id="sh-pass-h">
        Pass it on
      </h2>
      <button type="button" class="sh-btn sh-btn-orange sh-native" data-url={url} data-title={title} data-text={text} hidden>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        Share…
      </button>
      <div class="sh-pass-row">
        <a class="sh-btn sh-btn-ink" href={`https://x.com/intent/post?text=${encodeURIComponent(x)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
          Post on X
        </a>
        <a class="sh-btn sh-btn-ink" href={`https://bsky.app/intent/compose?text=${encodeURIComponent(bluesky)}`} target="_blank" rel="noopener noreferrer">
          Post on Bluesky
        </a>
        <button type="button" class="sh-btn sh-btn-line sh-copy" data-url={url} data-text={copy}>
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
          <p>Shows the video, {share.kind === "video" ? "its three moments" : "the insight"} and {owner ? "your" : "the"} note in a card that links back here. The video only loads from YouTube when a reader presses play.</p>
          <button type="button" class="sh-btn sh-btn-ink sh-copy-code">
            Copy code
          </button>
        </div>
      </div>
    </section>
  );
};

const MoreCards: FC<{ share: Share; counts: Record<ItemSection, number> }> = ({ share, counts }) => (
  <div class="sh-more">
    <a class="sh-card sh-card-video" href={`/a/${share.video.publicId}`}>
      <span class="sh-card-big">Silly Goose has analyzed this entire video and extracted insights. Wanna see? →</span>
      <span class="chips sh-counts">
        {COUNTS.filter((c) => counts[c.section] > 0).map((c) => (
          <span class={`chip chip-${c.color}`}>
            {counts[c.section]} {counts[c.section] === 1 ? c.one : c.many}
          </span>
        ))}
      </span>
    </a>
    <a class="sh-card sh-card-ink" href="/">
      <span class="sh-label">New here?</span>
      <span class="sh-card-big">Silly Goose extracts AI-related insights from videos: tools, terms, and tips.</span>
      <span class="sh-card-foot">
        <span class="chip chip-yellow">100% free, no ads</span>
        <span class="sh-card-go">Learn more →</span>
      </span>
    </a>
  </div>
);

// A whole video, with the three moments its sharer would point to: the video
// large from the start, a strip marking where the three fall, the note, then
// a card for each moment that plays it in the big player. The sharer can
// swap a moment (back on the analysis page, with the other two still ticked),
// but never have fewer or more than three.
export const VideoSharePage: FC<{ share: Share; viewer: Viewer | null; origin: string; counts: Record<ItemSection, number> }> = ({ share, viewer, origin, counts }) => {
  const owner = viewer?.id === share.userId;
  const admin = !!viewer?.admin;
  const url = `${origin}/s/${share.publicId}`;
  const length = share.video.duration;
  const post = { video: share.video.title, channel: share.video.channel, length: lengthInWords(length), moments: share.moments.map((m) => ({ seconds: Math.floor(m.seconds), title: m.title })), note: owner ? share.note : null };
  // Where each marker sits on the strip, in percent; markers that would overlap are nudged apart.
  const spots: number[] = [];
  for (const m of share.moments) {
    const raw = length ? Math.min(97, Math.max(3, (m.seconds / length) * 100)) : 0;
    spots.push(spots.length && raw - spots[spots.length - 1]! < 4.5 ? spots[spots.length - 1]! + 4.5 : raw);
  }
  const swap = (n: number) => {
    const keep = share.moments.filter((m) => m.position !== n && m.itemId).map((m) => m.itemId);
    return `/a/${share.video.publicId}?pick=${share.publicId}&keep=${keep.join(",")}`;
  };
  return (
    <SiteLayout title={share.video.title ?? "A video worth watching"} viewer={viewer} head={<ShareHead share={share} origin={origin} />}>
      {(owner || admin) && <OwnerBar share={share} owner={owner} />}
      <article class="sh sh-vid" data-share={share.publicId}>
        <SharerLine share={share} owner={owner} />

        <div class="sh-watchbox">
          <ShareVideo share={share} label={length ? `Play from the start · ${formatTime(length)}` : "Play from the start"} />
          {length && (
            <div class="vs-strip" role="group" aria-label="The three moments in the video">
              {share.moments.map((m, i) => (
                <a class={`vs-dot vs-${m.section}`} href={`#m${m.position}`} style={`left:${spots[i]}%`} aria-label={`Moment ${m.position}, at ${formatTime(Math.floor(m.seconds))}`}>
                  {m.position}
                </a>
              ))}
            </div>
          )}
          <div class="sh-under">
            <p class="sh-vtitle">
              <a href={`/a/${share.video.publicId}`}>
                <strong>{share.video.title ?? "The video"}</strong>
              </a>
              {share.video.channel && <span> · {share.video.channel}</span>}
            </p>
          </div>
        </div>

        <Note share={share} owner={owner} ask="Why should they watch it? (optional)" />

        <section class="vs-moments" aria-labelledby="vs-h">
          <h1 class="vs-h" id="vs-h">
            If you only catch three moments, make it these
          </h1>
          {share.moments.map((m) => (
            <article class="vs-moment" id={`m${m.position}`}>
              <span class={`vs-n vs-${m.section}`}>{m.position}</span>
              <div class="vs-body">
                <div class="vs-top">
                  <span class={`chip chip-${KIND_OF[m.section].color} sh-kind`}>{KIND_OF[m.section].word}</span>
                  <button type="button" class="vs-jump" data-at={Math.max(0, Math.floor(m.seconds) - LEAD_IN)}>
                    ▶ Jump to {formatTime(Math.floor(m.seconds))}
                  </button>
                </div>
                <h2 class="vs-title">{m.title}</h2>
                <p class="vs-desc">{m.description}</p>
                {owner && (
                  <div class="vs-swap">
                    <a class="sh-btn sh-btn-line" href={swap(m.position)}>
                      Swap for another
                    </a>
                    <span>A share is always three moments, so you swap one rather than remove it.</span>
                  </div>
                )}
              </div>
            </article>
          ))}
        </section>

        <PassItOn share={share} origin={origin} owner={owner} x={videoForX(post)} bluesky={videoForBluesky(post, url)} copy={videoForCopy(post, url)} text={videoPostText(post)} title={share.video.title ?? ""} />
        <MoreCards share={share} counts={counts} />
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
          <span class="sh-card-big">Silly Goose extracts AI-related insights from videos: tools, terms, and tips. →</span>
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
      <title>{share ? `Silly Goose: ${share.kind === "video" ? (share.video.title ?? "A video") : share.title}` : "Silly Goose"}</title>
      <link rel="stylesheet" href={asset("embed.css")} />
    </head>
    <body>
      {share && share.kind === "video" ? (
        <div class="em">
          <ShareVideo share={share} size="card" label="Play from the start" />
          <a class="em-body" href={`${origin}/s/${share.publicId}`} target="_blank" rel="noopener">
            <span class="em-meta">
              <span>
                {share.video.channel ?? "YouTube"}
                {share.video.duration ? ` · ${formatTime(share.video.duration)}` : ""}
              </span>
            </span>
            <span class="em-title">{share.video.title ?? "A video worth watching"}</span>
            <span class="em-moments">
              {share.moments.map((m) => (
                <span class="em-m">
                  <span class="em-at">{formatTime(Math.floor(m.seconds))}</span>
                  <span class={`chip chip-${KIND_OF[m.section].color}`}>{KIND_OF[m.section].word}</span>
                  <span class="em-mt">{m.title}</span>
                </span>
              ))}
            </span>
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
      ) : share ? (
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
