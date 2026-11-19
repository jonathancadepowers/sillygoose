import type { MiddlewareHandler } from "hono";
import { basicAuth } from "hono/basic-auth";

// Guards the dev console and the endpoints that start paid work (transcript
// and model calls).
//   development: open.
//   production, no password set: closed. The routes answer 404, as if absent.
//   production, password set: HTTP Basic auth, user "dev".
// It is closed by default so that a deploy can never expose them by accident.
export function makeDevGate(opts: { production: boolean; password: string }): MiddlewareHandler {
  if (!opts.production) return (_c, next) => next();
  if (!opts.password) return (c) => Promise.resolve(c.notFound());
  return basicAuth({ username: "dev", password: opts.password, realm: "Silly Goose dev console" });
}

// Everything the gate covers. /api/analyses/:id (status by unguessable id) stays open.
export const DEV_GATED_PATHS = ["/dev", "/dev/*", "/analyze", "/analyses/*"] as const;
