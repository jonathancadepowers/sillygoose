import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { randomBytes } from "node:crypto";
import { config, isProduction } from "../../config.js";
import { googleSignInUrl, readGoogleToken, safeNext, SignInRefused } from "../auth/google.js";
import { endSession, SESSION_COOKIE, SESSION_SECONDS, signIn, startSession, viewerOf, type Viewer } from "../auth/session.js";
import { SiteLayout } from "../pages/site/SiteLayout.js";

// Signing in and out.
//
//   GET  /auth/google            off to Google, remembering where to come back to
//   POST /auth/google/callback   Google sends the browser back here with its answer
//   POST /auth/google/finish     the answer is checked and the browser signed in
//   POST /auth/logout
//
// Why two steps on the way back: the sign-in is tied to the browser that
// began it by a cookie, and browsers do not send that cookie with a form
// posted from another site (Google's). So the callback only hands Google's
// answer to a form of our own, which posts it again from this site, cookie
// and all.

export const authRoutes = new Hono();

// The person signed in on this request, if anyone.
export const viewerFrom = (c: Context): Promise<Viewer | null> => viewerOf(getCookie(c, SESSION_COOKIE));

const PENDING_COOKIE = "sg_signin";
const originOf = (c: Context): string => (isProduction ? config.PUBLIC_ORIGIN.replace(/\/$/, "") : new URL(c.req.url).origin);
const callbackOf = (c: Context): string => `${originOf(c)}/auth/google/callback`;

authRoutes.get("/auth/google", (c) => {
  if (!config.GOOGLE_CLIENT_ID) return c.text("Signing in with Google is not set up yet.", 503);
  const state = randomBytes(16).toString("base64url");
  const nonce = randomBytes(16).toString("base64url");
  // Back to where the visitor was: the page named, or the one they came from.
  const next = safeNext(c.req.query("next") ?? c.req.header("referer"), originOf(c));
  setCookie(c, PENDING_COOKIE, JSON.stringify({ state, nonce, next }), { httpOnly: true, sameSite: "Lax", secure: isProduction, path: "/auth", maxAge: 600 });
  return c.redirect(googleSignInUrl({ clientId: config.GOOGLE_CLIENT_ID, redirectUri: callbackOf(c), state, nonce }));
});

authRoutes.post("/auth/google/callback", async (c) => {
  const body = await c.req.parseBody();
  const field = (name: string) => (typeof body[name] === "string" ? (body[name] as string) : "");
  return c.html(
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>Signing you in · Silly Goose</title>
      </head>
      <body style="margin:0;background:#f3f0ea;color:#222;font:16px/1.4 system-ui,sans-serif">
        <form method="post" action="/auth/google/finish" style="padding:40px 20px;text-align:center">
          <input type="hidden" name="id_token" value={field("id_token")} />
          <input type="hidden" name="state" value={field("state")} />
          <input type="hidden" name="error" value={field("error")} />
          <p>Signing you in...</p>
          <noscript>
            <button type="submit">Continue</button>
          </noscript>
        </form>
        <script dangerouslySetInnerHTML={{ __html: "document.forms[0].submit()" }} />
      </body>
    </html>,
  );
});

authRoutes.post("/auth/google/finish", async (c) => {
  const body = await c.req.parseBody();
  const field = (name: string) => (typeof body[name] === "string" ? (body[name] as string) : "");
  let pending: { state?: string; nonce?: string; next?: string } = {};
  try {
    pending = JSON.parse(getCookie(c, PENDING_COOKIE) ?? "{}");
  } catch {
    // An unreadable cookie is the same as none.
  }
  deleteCookie(c, PENDING_COOKIE, { path: "/auth" });
  const next = safeNext(pending.next);
  // The visitor backed out at Google: nothing happened, so say nothing.
  if (field("error") === "access_denied") return c.redirect(next, 303);
  try {
    if (!pending.state || !pending.nonce || field("state") !== pending.state) throw new SignInRefused("That sign-in did not start in this browser, or took too long. Please try again.");
    if (field("error") || !field("id_token")) throw new SignInRefused("Google did not complete the sign-in.");
    const who = await readGoogleToken(field("id_token"), { clientId: config.GOOGLE_CLIENT_ID, nonce: pending.nonce });
    const userId = await signIn({ provider: "google", subject: who.subject, email: who.email });
    setCookie(c, SESSION_COOKIE, await startSession(userId), { httpOnly: true, sameSite: "Lax", secure: isProduction, path: "/", maxAge: SESSION_SECONDS });
    return c.redirect(next, 303);
  } catch (err) {
    if (!(err instanceof SignInRefused)) console.error("[auth] sign-in failed:", err);
    const why = err instanceof SignInRefused ? err.message : "Something went wrong on our side. Please try again.";
    return c.html(<SignInFailedPage why={why} next={next} />, 400);
  }
});

authRoutes.post("/auth/logout", async (c) => {
  await endSession(getCookie(c, SESSION_COOKIE));
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.redirect(safeNext(c.req.header("referer"), originOf(c)), 303);
});

const SignInFailedPage = ({ why, next }: { why: string; next: string }) => (
  <SiteLayout title="Sign-in">
    <article class="analysis">
      <div class="analysis-head">
        <h1 class="analysis-title">Could not sign you in.</h1>
      </div>
      <p class="analysis-summary">
        {why} <a href={`/auth/google?next=${encodeURIComponent(next)}`}>Try again with Google</a>, or <a href={next}>go back</a>.
      </p>
    </article>
  </SiteLayout>
);
