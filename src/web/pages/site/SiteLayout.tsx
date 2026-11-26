import type { Child, FC, PropsWithChildren } from "hono/jsx";
import { Navbar, type SitePage } from "./Navbar.js";
import { asset } from "../../assets.js";
import type { Viewer } from "../../auth/session.js";

// Shell for the real UI: page background, navbar, then the page content.
// "current" tells the navbar's menu which of its pages this is; "viewer" is
// the person signed in, if anyone, for its account corner.
// "head": anything more for the page's <head> (a shared insight's link-preview tags).
export const SiteLayout: FC<PropsWithChildren<{ title?: string; current?: SitePage; viewer?: Viewer | null; head?: Child }>> = ({ title, current, viewer, head, children }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content" />
      <meta name="theme-color" content="#f3f0ea" />
      <link rel="icon" type="image/svg+xml" href="/img/goose.svg" />
      <link rel="apple-touch-icon" href="/img/icon-180.png" />
      <link rel="manifest" href="/img/manifest.json" />
      {/* Marks that scripts run here, before first paint, so the stylesheet can
          hold the timeline's entrance until the client script has fitted it to
          the real column width. If that script has not arrived after four
          seconds the hold is released. Without JavaScript nothing is held. */}
      <script
        dangerouslySetInnerHTML={{
          __html:
            'document.documentElement.classList.add("js");setTimeout(function(){document.documentElement.classList.add("js-late")},4000);' +
            'if(/(^|; )sg_preview=shut/.test(document.cookie))document.documentElement.classList.add("preview-shut")',
        }}
      />
      <title>{title ? `${title} · Silly Goose` : "Silly Goose"}</title>
      <link rel="stylesheet" href={asset("site.css")} />
      {head}
    </head>
    <body>
      <Navbar current={current} viewer={viewer} />
      <main>{children}</main>
      {/* The corner where toasts stack, at the bottom left. The preview toast
          is in it until it is put away: for good on an account, for the
          browser session (a cookie) when signed out. */}
      <div class="toast-stack">
        {!viewer?.previewShut && (
          <aside class="pv-toast" aria-label="Early research preview" data-signed-in={viewer ? "1" : undefined}>
            <div class="pv-toast-words">
              <strong>Silly Goose is in early research preview.</strong>
              <p>
                This site has no idea what it wants to be when it grows up. It may also have bugs.{" "}
                <button type="button" class="pv-toast-feedback">Got feedback?</button>
              </p>
            </div>
            <button type="button" class="pv-toast-shut" aria-label="Dismiss">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" /></svg>
            </button>
          </aside>
        )}
      </div>
      <script type="module" src={asset("site.js")}></script>
    </body>
  </html>
);
