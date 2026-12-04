import { Hono } from "hono";

// The video player on an analysis page (client/site.ts) tells the site when
// YouTube's player says it cannot play the video, so the server log shows
// which code it was, for which video, whether it was the first or second in
// that visit, and in which browser. Nothing is stored: one log line each.
//
//   POST /player-error    body {"code": 153, "video": "uClZwJ-BoSc", "attempt": "first" | "second"}

// The player's "cannot play" codes (the same list as the page's).
export const CANNOT_PLAY_CODES = [100, 101, 150, 153];

// What goes in the log: a line made only of values that were checked, so
// nothing a visitor sends can add lines of its own. Null when the report is not understood.
export function playerReportLine(body: unknown, userAgent: string | undefined): string | null {
  if (typeof body !== "object" || body === null) return null;
  const { code, video, attempt } = body as { code?: unknown; video?: unknown; attempt?: unknown };
  if (typeof code !== "number" || !CANNOT_PLAY_CODES.includes(code)) return null;
  if (typeof video !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(video)) return null;
  if (attempt !== "first" && attempt !== "second") return null;
  // eslint-disable-next-line no-control-regex
  const browser = (userAgent ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 200);
  return `[player] cannot play code=${code} video=${video} attempt=${attempt} browser=${JSON.stringify(browser || "unknown")}`;
}

export function makePlayerReports(opts: { production: boolean; publicOrigin: string; log?: (line: string) => void }): Hono {
  const routes = new Hono();
  const log = opts.log ?? ((line: string) => console.log(line));
  routes.post("/player-error", async (c) => {
    // Sent only by the site's own script, from this site.
    if (!(c.req.header("content-type") ?? "").includes("application/json")) return c.json({ error: "Not understood." }, 400);
    const home = opts.production ? opts.publicOrigin.replace(/\/$/, "") : new URL(c.req.url).origin;
    const from = c.req.header("origin");
    if (from && from !== home) return c.json({ error: "That request did not come from this site." }, 403);
    const text = await c.req.text();
    if (text.length > 1000) return c.json({ error: "Not understood." }, 400);
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    const line = playerReportLine(body, c.req.header("user-agent"));
    if (!line) return c.json({ error: "Not understood." }, 400);
    log(line);
    return c.body(null, 204);
  });
  return routes;
}
