import type { FC, PropsWithChildren } from "hono/jsx";
import { Navbar } from "./Navbar.js";
import { asset } from "../../assets.js";

// Shell for the real UI: page background, navbar, then the page content.
export const SiteLayout: FC<PropsWithChildren<{ title?: string }>> = ({ title, children }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{title ? `${title} · Silly Goose` : "Silly Goose"}</title>
      <link rel="stylesheet" href={asset("site.css")} />
    </head>
    <body>
      <Navbar />
      <main>{children}</main>
      <script type="module" src={asset("site.js")}></script>
    </body>
  </html>
);
