import type { MiddlewareHandler } from "hono";
import { basicAuth } from "hono/basic-auth";

// Guards the dev-only endpoints (re-running an analysis's web check).
// Sending a link (/analyze) is public: what it can cost is bounded by the
// daily limits in limits.ts, not by this gate.
//   development: open.
//   production, no password set: closed. The routes answer 404, as if absent.
//   production, password set: HTTP Basic auth, user "dev".
// It is closed by default so that a deploy can never expose them by accident.
export function makeDevGate(opts: { production: boolean; password: string }): MiddlewareHandler {
  if (!opts.production) return (_c, next) => next();
  if (!opts.password) return (c) => Promise.resolve(c.notFound());
  return basicAuth({ username: "dev", password: opts.password, realm: "Silly Goose dev console" });
}

// Everything the gate covers. /analyze and /api/analyses/:id (status by unguessable id) stay open.
export const DEV_GATED_PATHS = ["/dev", "/dev/*", "/analyses/*"] as const;
