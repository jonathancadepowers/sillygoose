import type { FC, PropsWithChildren } from "hono/jsx";

// Throwaway development UI. Deliberately unstyled beyond readability.
// The real front end replaces everything under pages/dev.
export const DevLayout: FC<PropsWithChildren<{ title?: string }>> = ({ title, children }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{title ? `${title} · dev` : "Silly Goose dev"}</title>
      <style>{`
        body { font: 15px/1.5 -apple-system, system-ui, sans-serif; max-width: 960px; margin: 2rem auto; padding: 0 1rem; color: #111; }
        h1 { font-size: 1.6rem; } h2 { margin-top: 2.5rem; border-bottom: 2px solid #111; padding-bottom: .25rem; }
        code, .mono { font-family: ui-monospace, Menlo, monospace; font-size: .85em; }
        input[type=text] { width: 100%; font-size: 1.1rem; padding: .6rem; box-sizing: border-box; }
        button { font-size: 1rem; padding: .5rem 1rem; margin-top: .5rem; }
        .muted { color: #666; } .err { color: #c00; } .ok { color: #080; }
        details { border: 1px solid #ddd; padding: .5rem .75rem; margin: .5rem 0; }
        summary { cursor: pointer; } summary .ts { display: inline-block; min-width: 5.5em; }
        dl { display: grid; grid-template-columns: 9em 1fr; gap: .3rem 1rem; margin: .75rem 0 0; }
        dt { font-weight: 600; color: #444; } dd { margin: 0; }
        .added { background: #fff8e1; border-left: 3px solid #ffc400; padding: .25rem .5rem; }
        .pill { display: inline-block; padding: 0 .4em; border-radius: 3px; background: #eee; font-size: .8em; }
      `}</style>
    </head>
    <body>
      <p class="mono muted">
        <a href="/dev">Silly Goose · dev console</a>
      </p>
      {children}
    </body>
  </html>
);
