import type { FC, PropsWithChildren } from "hono/jsx";
import { Navbar, type SitePage } from "./Navbar.js";
import { asset } from "../../assets.js";
import type { Viewer } from "../../auth/session.js";

// Shell for the real UI: page background, navbar, then the page content.
// "current" tells the navbar's menu which of its pages this is; "viewer" is
// the person signed in, if anyone, for its account corner.
export const SiteLayout: FC<PropsWithChildren<{ title?: string; current?: SitePage; viewer?: Viewer | null }>> = ({ title, current, viewer, children }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      {/* Marks that scripts run here, before first paint, so the stylesheet can
          hold the timeline's entrance until the client script has fitted it to
          the real column width. If that script has not arrived after four
          seconds the hold is released. Without JavaScript nothing is held. */}
      <script
        dangerouslySetInnerHTML={{
          __html: 'document.documentElement.classList.add("js");setTimeout(function(){document.documentElement.classList.add("js-late")},4000)',
        }}
      />
      <title>{title ? `${title} · Silly Goose` : "Silly Goose"}</title>
      <link rel="stylesheet" href={asset("site.css")} />
    </head>
    <body>
      <Navbar current={current} viewer={viewer} />
      <main>{children}</main>
      <script type="module" src={asset("site.js")}></script>
    </body>
  </html>
);
