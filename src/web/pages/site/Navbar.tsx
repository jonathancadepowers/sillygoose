import type { FC } from "hono/jsx";
import { Goose } from "./Goose.js";
import type { Viewer } from "../../auth/session.js";
import { config } from "../../../config.js";

// Alignment: both corner icons are drawn in the same 32-unit box with the
// same stroke. The bars' ink starts at 1 and the question mark's ends at 31,
// so each sits the same distance from its edge of the page. The bars are as
// tall as the wordmark's capital letters (6.73 to 25.27), so they line up
// with the tops and baselines of the letters. The question mark is 19px
// tall, a little taller than that, centred on the same line, same stroke.
// Left corner: the usual three bars, which open the site's menu under them:
// the homepage, the library of every video analysed so far (which is
// linked from nowhere else), the Notebook of whoever is signed in, and the privacy policy. The menu is a <details>, so it opens and closes
// without any script; site.ts adds closing it with Escape or a press
// elsewhere. `current` marks the page being shown.
// Right corner: a question mark drawn in the same line style as the bars.
// It opens a small panel about the site (the dialog below; site.ts opens it).
// Far right: the account. Signed out, the outline of a person, and under it
// when pressed the ways in: Google, Apple, and a link sent by email (signing
// up and logging in are the same step; a new address simply gets an account). Signed in, the first
// letter of the address in a disc, and under it who that is and the way out.
// It is a <details> like the menu, and site.ts treats the two alike.
// Centre: SILLY [goose] GOOSE, with the goose at the horizontal centre of the page.
// The two Os of GOOSE are set as slashed zeros (see .nav-zero); the link's
// aria-label carries the real name.
export type SitePage = "home" | "report" | "library" | "trends" | "shuffle" | "notebook" | "privacy" | "admin";
// "mine": shown only to someone signed in (their Notebook). "admin": shown
// only to an administrator.
const MENU: { key: SitePage; href: string; label: string; mine?: boolean; admin?: boolean }[] = [
  { key: "report", href: "/report", label: "Bi-Weekly Report" },
  { key: "library", href: "/library", label: "Library" },
  { key: "trends", href: "/trends", label: "Trends" },
  { key: "notebook", href: "/notebook", label: "My Notebook", mine: true },
  { key: "admin", href: "/admin", label: "Admin", admin: true },
];

// The marks on the "Continue with" buttons, in the account menu and the sign-up box.
const GoogleMark: FC = () => (
  <svg viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
);
const AppleMark: FC = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#000"
                    d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"
                  />
                </svg>
);

export const Navbar: FC<{ current?: SitePage; viewer?: Viewer | null }> = ({ current, viewer }) => (
  <>
    <header class="nav">
      <details class="nav-menu">
        <summary class="nav-menu-btn" aria-label="Menu">
          <svg class="nav-bars" viewBox="0 0 32 32" aria-hidden="true">
            <g stroke="currentColor" stroke-width="3" stroke-linecap="round">
              <line x1="2.5" y1="8.23" x2="29.5" y2="8.23" />
              <line x1="2.5" y1="16" x2="29.5" y2="16" />
              <line x1="2.5" y1="23.77" x2="29.5" y2="23.77" />
            </g>
          </svg>
        </summary>
        <nav class="nav-drop" aria-label="Site">
          {MENU.filter((item) => (!item.mine || viewer) && (!item.admin || viewer?.admin)).map((item) => (
            <a href={item.href} aria-current={item.key === current ? "page" : undefined}>
              {item.label}
            </a>
          ))}
        </nav>
      </details>
      <a class="nav-brand" href="/" aria-label="Silly Goose home">
        <span class="nav-word">Silly</span>
        <Goose class="nav-logo" />
        <span class="nav-word">
          G<span class="nav-zero">0</span>
          <span class="nav-zero">0</span>se
        </span>
      </a>
      <button class="nav-corner nav-help" type="button" aria-label="About Silly Goose" aria-haspopup="dialog">
        <svg class="nav-question" viewBox="0 0 32 32" aria-hidden="true">
          <g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17.94 12.02A5.78 5.78 0 1 1 26.61 17.03Q23.72 18.64 23.72 20.4" />
            <line x1="23.72" y1="25.76" x2="23.72" y2="25.76" />
          </g>
        </svg>
      </button>
      <details class="nav-menu nav-account">
        <summary class="nav-menu-btn" aria-label={viewer ? `Account: ${viewer.username}` : "Sign up or log in"}>
          {viewer ? (
            <span class="nav-initial" aria-hidden="true">
              {viewer.username.charAt(0)}
            </span>
          ) : (
            <svg class="nav-person" viewBox="0 0 32 32" aria-hidden="true">
              <g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
                <circle cx="16" cy="11.2" r="5.6" />
                <path d="M4.6 27.6a11.4 11.4 0 0 1 22.8 0" />
              </g>
            </svg>
          )}
        </summary>
        {viewer ? (
          <div class="nav-panel">
            <p class="acct-label">Signed in as</p>
            <p class="acct-name">{viewer.username}</p>
            {/* Their public profile (/profile goes to their own address, making it if need be). */}
            <a class="acct-profile" href="/profile">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 20.5s-8-4.8-8-10.4A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 8 2.7c0 5.6-8 10.4-8 10.4z" />
              </svg>
              My Public Profile
            </a>
            <button type="button" class="acct-out acct-settings" aria-haspopup="dialog">
              Settings
            </button>
            <form method="post" action="/auth/logout">
              <button type="submit" class="acct-out">
                Log out
              </button>
            </form>
          </div>
        ) : (
          <div class="nav-panel">
            <p class="acct-label">Sign up or log in</p>
            <a class="acct-with" href="/auth/google" rel="nofollow">
              <GoogleMark />
              Continue with Google
            </a>
            {config.APPLE_CLIENT_ID && (
              <a class="acct-with" href="/auth/apple" rel="nofollow">
                <AppleMark />
                Continue with Apple
              </a>
            )}
            {(config.NODE_ENV !== "production" || config.RESEND_API_KEY) && (
              <>
                <button type="button" class="acct-with acct-email-open">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <g fill="none" stroke="#1f1f1f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="2.5" y="5" width="19" height="14" rx="2" />
                      <path d="M3.5 7l8.5 6.5L20.5 7" />
                    </g>
                  </svg>
                  Continue with email
                </button>
                {/* The email form. It is answered only when sent by site.ts; the
                    "comment" field is a trap no person can see or reach. */}
                <form class="acct-email" method="post" action="/auth/email" hidden>
                  <label class="sr-only" for="acct-email">
                    Email address
                  </label>
                  <input class="acct-input" id="acct-email" name="email" type="email" placeholder="you@example.com" autocomplete="email" autocapitalize="off" spellcheck={false} required />
                  <input class="acct-hp" name="comment" type="text" tabindex={-1} autocomplete="off" aria-hidden="true" />
                  <button type="submit" class="acct-send">
                    Email me a sign-in link
                  </button>
                  <p class="acct-msg" role="status" hidden></p>
                </form>
              </>
            )}
            <p class="acct-note">
              No password needed. New here? This creates your account. <a href="/privacy">Privacy Policy</a>
            </p>
          </div>
        )}
      </details>
    </header>
    {/* About the site: the same kind of panel as the AI prompt, only smaller.
        What it does (follows AI channels and breaks their videos down), the
        three ways to read that (Library, Trends, Field Notes), pasting a video
        of your own, how finished it is, and who made it. */}
    <dialog class="prompt about" aria-labelledby="about-title">
      <div class="prompt-head">
        <div>
          <h2 class="prompt-title" id="about-title">
            About Silly Goose
          </h2>
          <p class="about-stage chip chip-orange">Early research preview</p>
        </div>
        <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
          <svg viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
        </button>
      </div>
      <div class="about-body">
        <p>Silly Goose follows a hand-picked list of AI channels on YouTube. Every three hours it checks for new videos and maps each one: the tools mentioned, the jargon explained in plain words, and the tips and takes, each tied to the moment it comes up so you can jump straight there.</p>
        <p>
          You can read it at three sizes. The <a href="/library">Library</a> has every video, each as a page you can skim in a few minutes. <a href="/trends">Trends</a> shows what the channels as a whole keep coming back to, over the past week, fortnight or month. And every other Friday, <a href="/report">Field Notes</a> gathers the fortnight into one read about what actually mattered.
        </p>
        <p>You can also paste any YouTube link of your own and get the same breakdown for it.</p>
        <p>It is in early research preview: still very experimental, and missing a lot of the features we plan to build into it.</p>
        <p>
          Created by{" "}
          <a href="https://jpowers.io" target="_blank" rel="noopener noreferrer">
            Jonathan Powers
          </a>
          . Thoughts, feedback or questions about the site? Email <a href="mailto:jp@jpowers.io">jp@jpowers.io</a>.
        </p>
      </div>
    </dialog>
    {/* For someone not signed in who presses Pin or Hide: what an account is
        for, and the free ways to make one. Email opens the account menu's own
        email form, so there is only one of those. */}
    {!viewer && (
      <dialog class="prompt about join" aria-labelledby="join-title">
        <div class="prompt-head">
          <div>
            <h2 class="prompt-title" id="join-title">
              Make Silly Goose Yours
            </h2>
          </div>
          <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
            <svg viewBox="0 0 10 10" aria-hidden="true">
              <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            </svg>
          </button>
        </div>
        <div class="about-body">
          <p>Sign up to pin the insights worth coming back to, hide the tools, terms and tips you don’t care about, and share the moments worth passing on.</p>
          <div class="join-with">
            <a class="acct-with" href="/auth/google" rel="nofollow">
              <GoogleMark />
              Continue with Google
            </a>
            {config.APPLE_CLIENT_ID && (
              <a class="acct-with" href="/auth/apple" rel="nofollow">
                <AppleMark />
                Continue with Apple
              </a>
            )}
            {(config.NODE_ENV !== "production" || config.RESEND_API_KEY) && (
              <button type="button" class="acct-with join-email">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <g fill="none" stroke="#1f1f1f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="2.5" y="5" width="19" height="14" rx="2" />
                    <path d="M3.5 7l8.5 6.5L20.5 7" />
                  </g>
                </svg>
                Continue with email
              </button>
            )}
          </div>
          <p class="acct-note">No password needed. Already have an account? These sign you in.</p>
        </div>
      </dialog>
    )}
    {/* The first time someone shares: the name their shares will show. A
        made-up one is filled in (site.ts), so one press accepts it. Also
        opened by "Change name" on a share page. */}
    {viewer && (
      <dialog class="prompt about name-box" aria-labelledby="name-title">
        <div class="prompt-head">
          <div>
            <h2 class="prompt-title" id="name-title">
              Your Shares Need a Name
            </h2>
          </div>
          <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
            <svg viewBox="0 0 10 10" aria-hidden="true">
              <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            </svg>
          </button>
        </div>
        <form class="about-body name-form" novalidate>
          <p class="name-lede">It goes on every page you share. We made one up for you. Keep it, or type your own.</p>
          <label class="name-label" for="name-in">
            Shown on your shares as
          </label>
          <div class="name-row">
            <input id="name-in" class="name-input" type="text" maxlength={40} autocomplete="off" spellcheck={false} />
            <button type="button" class="name-again" aria-label="Make up another name" title="Make up another name">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </div>
          <p class="name-small">Change it any time in Settings. Your email is never shown.</p>
          <p class="name-msg" role="alert" hidden></p>
          <div class="name-acts">
            <button type="submit" class="name-go">
              Share as <span class="name-echo"></span>
            </button>
            <button type="button" class="name-later">
              Not now
            </button>
          </div>
        </form>
      </dialog>
    )}
    {/* The signed-in person's own settings: the same kind of panel. Each
        setting is a title and its choices; they are kept in this browser
        (site.ts), since what suits a phone need not suit a laptop. */}
    {viewer && (
      <dialog class="prompt about settings" aria-labelledby="settings-title">
        <div class="prompt-head">
          <div>
            <h2 class="prompt-title" id="settings-title">
              Settings
            </h2>
          </div>
          <button type="button" class="pip-min prompt-close" aria-label="Close" title="Close">
            <svg viewBox="0 0 10 10" aria-hidden="true">
              <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            </svg>
          </button>
        </div>
        <div class="about-body">
          <form class="set-name" novalidate>
            <label for="set-name-in">Name on your shares</label>
            <div class="name-row">
              <input id="set-name-in" class="name-input" type="text" maxlength={40} autocomplete="nickname" value={viewer.displayName ?? ""} placeholder="Not set until you first share" />
              <button type="submit" class="name-save">
                Save
              </button>
            </div>
            <p class="name-msg" role="status" hidden></p>
          </form>
          <fieldset class="set-one" data-setting="claude-open">
            <legend>Open Claude in</legend>
            <label>
              <input type="radio" name="claude-open" value="app" /> <span class="set-app-word">Desktop app</span>
            </label>
            <label>
              <input type="radio" name="claude-open" value="browser" /> Browser
            </label>
            <label>
              <input type="radio" name="claude-open" value="" /> Ask each time
            </label>
          </fieldset>
        </div>
      </dialog>
    )}
  </>
);
