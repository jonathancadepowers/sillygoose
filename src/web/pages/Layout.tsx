import type { FC, PropsWithChildren } from "hono/jsx";

export const Layout: FC<PropsWithChildren<{ title?: string }>> = ({ title, children }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{title ? `${title} · Silly Goose` : "Silly Goose"}</title>
      <link rel="stylesheet" href="/assets/app.css" />
    </head>
    <body>
      {children}
      <script type="module" src="/assets/app.js"></script>
    </body>
  </html>
);
