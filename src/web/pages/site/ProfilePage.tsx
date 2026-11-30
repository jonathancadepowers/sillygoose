import type { FC } from "hono/jsx";
import type { Viewer } from "../../auth/session.js";
import { formatTime } from "../../../shared/timeline.js";
import { BIO_MAX, type Profile, type ProfileInsight, type ProfileVideo } from "../../profile.js";
import { SiteLayout } from "./SiteLayout.js";
import { Goose } from "./Goose.js";
import { linkify } from "../../../shared/linkify.js";
import { itemAnchor } from "./Timeline.js";

// The bio, with any web address in it a link (opened in a new tab, and not vouched for by the site).
const Bio: FC<{ text: string }> = ({ text }) => (
  <>
    {linkify(text).map((p) =>
      typeof p === "string" ? (
        p
      ) : (
        <a href={p.href} target="_blank" rel="nofollow ugc noopener noreferrer">
          {p.text}
        </a>
      ),
    )}
  </>
);

// A person's public profile (src/web/profile.ts; Design: "Your public profile:
// hearted insights and videos"). At the top, a little about them; under it,
// the whole videos they have hearted, then the insights, each with their
// comment. Its owner sees the same page with editing buttons: a bar saying it
// is public, "Edit name and bio", and under each thing "Add a comment" and
// "Unshare" (src/client/profile.ts).

const KIND: Record<string, { word: string; color: string; many: string }> = {
  argument: { word: "Tip", color: "green", many: "Tips" },
  term: { word: "Term", color: "orange", many: "Terms" },
  tool: { word: "Tool", color: "blue", many: "Tools" },
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const moment = (publicId: string, seconds: number) => `/a/${publicId}#t=${Math.floor(seconds)}`;
const initial = (name: string) => (name.trim()[0] ?? "?").toUpperCase();

export const HEART = "M12 20.5s-8-4.8-8-10.4A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 8 2.7c0 5.6-8 10.4-8 10.4z";
const PENCIL = "M4 20h4L19 9l-4-4L4 16z";

// The comment, and for the owner the two quiet buttons under it.
const Mine: FC<{ note: string | null; who: string; owner: boolean }> = ({ note, who, owner }) => (
  <>
    {(note || owner) && (
      <p class="pf-note" hidden={!note}>
        <span class="pf-mini" aria-hidden="true">
          {who}
        </span>
        <span class="pf-note-text">{note ?? ""}</span>
      </p>
    )}
    {owner && (
      <div class="pf-own">
        <button type="button" class="pf-comment">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={PENCIL} />
          </svg>
          <span>{note ? "Edit comment" : "Add a public comment"}</span>
        </button>
        <button type="button" class="pf-unshare">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={`${HEART}M4 4l16 16`} />
          </svg>
          Unshare
        </button>
      </div>
    )}
  </>
);

const Video: FC<{ v: ProfileVideo; who: string; owner: boolean }> = ({ v, who, owner }) => (
  <li class="pf-video" data-id={v.id} data-title={v.title}>
    <a class="lib-thumb pf-vthumb" href={`/a/${v.publicId}`} target="_blank" rel="noopener">
      {v.yt && <img src={`/thumb/${v.yt}.jpg`} alt="" width="320" height="180" loading="lazy" decoding="async" />}
      {v.seconds ? <span class="lib-len">{formatTime(v.seconds)}</span> : null}
    </a>
    <div>
      {v.channel && <p class="pf-vchan">{v.channel}</p>}
      <a class="pf-vtitle" href={`/a/${v.publicId}`} target="_blank" rel="noopener">
        {v.title}
      </a>
    </div>
    <Mine note={v.note} who={who} owner={owner} />
  </li>
);

const Insight: FC<{ it: ProfileInsight; who: string; owner: boolean }> = ({ it, who, owner }) => {
  const k = KIND[it.section] ?? KIND.tool!;
  const at = moment(it.publicId, it.at);
  // The insight itself: its row on the video's page, opened, put in the middle and lit (site.ts).
  const row = `/a/${it.publicId}#${itemAnchor(it.item)}`;
  return (
    <li class="pf-ins" data-id={it.id} data-section={it.section} data-title={it.name}>
      <a class="pf-ithumb" href={row} target="_blank" rel="noopener" tabindex={-1} aria-hidden="true">
        {it.yt && <img src={`/thumb/${it.yt}.jpg`} alt="" width="320" height="180" loading="lazy" decoding="async" />}
      </a>
      <div class="pf-ibody">
        <h3 class="pf-ititle">
          <span class={`chip chip-${k.color}`}>{k.word}</span>
          <a href={row} target="_blank" rel="noopener">
            {it.name}
          </a>
        </h3>
        {it.novice && <p class="pf-idesc">{it.novice}</p>}
        <p class="pf-from">
          <a class="pf-play" href={at} target="_blank" rel="noopener">
            <svg viewBox="0 0 10 10" aria-hidden="true">
              <path d="M2 1l7 4-7 4z" />
            </svg>
            <span class="sr-only">Watch it at </span>
            {formatTime(it.at)}
          </a>
          {it.channel && <b>{it.channel}</b>}
          <a class="pf-from-title" href={`/a/${it.publicId}`} target="_blank" rel="noopener">
            {it.title}
          </a>
        </p>
        <Mine note={it.note} who={who} owner={owner} />
      </div>
    </li>
  );
};

export const ProfilePage: FC<{ viewer: Viewer | null; profile: Profile; owner: boolean }> = ({ viewer, profile, owner }) => {
  const { user, videos, insights } = profile;
  const who = initial(user.name);
  const kinds = (["argument", "term", "tool"] as const).map((s) => ({ s, n: insights.filter((i) => i.section === s).length })).filter((k) => k.n > 0);
  const empty = videos.length === 0 && insights.length === 0;
  return (
    <SiteLayout title={user.name} viewer={viewer}>
      {owner && (
        <div class="pf-bar">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2.2 12c2.3-4.2 5.7-6.3 9.8-6.3s7.5 2.1 9.8 6.3c-2.3 4.2-5.7 6.3-9.8 6.3S4.5 16.2 2.2 12z" />
            <circle cx="12" cy="12" r="2.6" />
          </svg>
          <p>
            <b>This is your public profile.</b> Anyone with the link can see it. Only you see the editing buttons.
          </p>
          <button type="button" class="pf-copy">
            Copy link
          </button>
        </div>
      )}
      <article class="pf" data-owner={owner ? "1" : undefined} data-handle={user.handle} data-who={who}>
        <section class="pf-about">
          <span class="pf-face" aria-hidden="true">
            {who}
          </span>
          <div class="pf-about-words">
            <h1 class="pf-name">{user.name}</h1>
            <p class="pf-at">sillygoose.tv/@{user.handle}</p>
            {(user.bio || owner) && (
              <p class="pf-bio" hidden={!user.bio}>
                <Bio text={user.bio ?? ""} />
              </p>
            )}
            <p class="pf-stats">
              <span>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={HEART} />
                </svg>
                <span class="pf-counts">
                  {plural(insights.length, "insight", "insights")} · {plural(videos.length, "video", "videos")}
                </span>
              </span>
            </p>
          </div>
          {owner && (
            <button type="button" class="pf-edit-open" aria-haspopup="dialog">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={`${PENCIL}M13.5 6.5l4 4`} />
              </svg>
              Edit name and bio
            </button>
          )}
        </section>

        {empty && (
          <p class="pf-empty">
            {owner ? (
              <>
                Nothing here yet. Press the heart on any insight, or <b>Share</b> under any video’s title, and it shows up here for anyone with your link. <a href="/library">Find something in the Library</a>.
              </>
            ) : (
              <>{user.name} hasn’t added anything yet.</>
            )}
          </p>
        )}

        {videos.length > 0 && (
          <section class="pf-sec-wrap" aria-labelledby="pf-videos">
            <h2 class="pf-sec" id="pf-videos">
              Videos <span class="pf-n">{videos.length}</span>
            </h2>
            <ul class="pf-vgrid">
              {videos.map((v) => (
                <Video v={v} who={who} owner={owner} />
              ))}
            </ul>
          </section>
        )}

        {insights.length > 0 && (
          <section class="pf-sec-wrap pf-insights" aria-labelledby="pf-insights">
            <h2 class="pf-sec" id="pf-insights">
              Insights <span class="pf-n">{insights.length}</span>
            </h2>
            {kinds.length > 1 && (
              // One press shows only that kind; All shows them all again (profile.ts).
              <div class="pf-pills" role="group" aria-label="Show">
                <button type="button" class="pf-pill" data-kind="" aria-pressed="true">
                  All <span>{insights.length}</span>
                </button>
                {kinds.map((k) => (
                  <button type="button" class="pf-pill" data-kind={k.s} aria-pressed="false">
                    <i class={`pf-dot chip-${KIND[k.s]!.color}`} aria-hidden="true"></i>
                    {KIND[k.s]!.many} <span>{k.n}</span>
                  </button>
                ))}
              </div>
            )}
            <ol class="pf-list">
              {insights.map((it) => (
                <Insight it={it} who={who} owner={owner} />
              ))}
            </ol>
          </section>
        )}

        {!owner && (
          <aside class="pf-invite">
            <Goose class="pf-goose" />
            <p>
              <b>Silly Goose maps every AI video worth watching</b>: the tools, the jargon in plain words, and the tips, each at the moment it comes up.
            </p>
            {viewer ? (
              <a class="pf-make" href="/profile">
                Make your own profile
              </a>
            ) : (
              <button type="button" class="pf-make pf-join">
                Make your own profile
              </button>
            )}
          </aside>
        )}
      </article>

      {owner && (
        <dialog class="prompt about pf-edit" aria-labelledby="pf-edit-title">
          <div class="prompt-head">
            <div>
              <h2 class="prompt-title" id="pf-edit-title">
                Edit Name and Bio
              </h2>
            </div>
            <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
              <svg viewBox="0 0 10 10" aria-hidden="true">
                <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
              </svg>
            </button>
          </div>
          <form class="about-body pf-edit-form" novalidate>
            <label class="pf-label" for="pf-name-in">
              Your name
            </label>
            <input id="pf-name-in" class="name-input" name="name" type="text" maxlength={40} autocomplete="nickname" value={user.name} />
            <label class="pf-label" for="pf-handle-in">
              Your address
            </label>
            <div class="pf-handle-row">
              <span>sillygoose.tv/@</span>
              <input id="pf-handle-in" class="name-input" name="handle" type="text" maxlength={30} autocomplete="off" autocapitalize="off" spellcheck={false} value={user.handle} />
            </div>
            <p class="pf-hint">Lower-case letters, numbers and dashes. Links you’ve already sent stop working if you change it.</p>
            <label class="pf-label" for="pf-bio-in">
              A line about you <span class="pf-optional">(optional)</span>
            </label>
            <input id="pf-bio-in" class="name-input" name="bio" type="text" maxlength={BIO_MAX} autocomplete="off" value={user.bio ?? ""} />
            <p class="name-msg" role="alert" hidden></p>
            <div class="name-acts">
              <button type="submit" class="name-go">
                Save
              </button>
              <button type="button" class="name-later pf-edit-cancel">
                Cancel
              </button>
            </div>
          </form>
        </dialog>
      )}
    </SiteLayout>
  );
};
