import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { randomBytes } from "node:crypto";
import { config, isProduction } from "../../config.js";
import { googleSignInUrl, readGoogleToken } from "../auth/google.js";
import { appleSignInUrl, readAppleToken } from "../auth/apple.js";
import { safeNext, SignInRefused } from "../auth/shared.js";
import { endSession, SESSION_COOKIE, SESSION_SECONDS, signIn, startSession, viewerOf, type Viewer } from "../auth/session.js";
import { SiteLayout } from "../pages/site/SiteLayout.js";

// Signing in and out. The same three steps serve each provider (Google,
// Apple):
//
//   GET  /auth/<provider>            off to the provider, remembering where to come back to
//   POST /auth/<provider>/callback   the provider sends the browser back here with its answer
//   POST /auth/<provider>/finish     the answer is checked and the browser signed in
//   POST /auth/logout
//
// Why two steps on the way back: the sign-in is tied to the browser that
// began it by a cookie, and browsers do not send that cookie with a form
// posted from another site (the provider's). So the callback only hands the
// provider's answer to a form of our own, which posts it again from this
// site, cookie and all.

export const authRoutes = new Hono();

// The person signed in on this request, if anyone.
export const viewerFrom = (c: Context): Promise<Viewer | null> => viewerOf(getCookie(c, SESSION_COOKIE));

type Asked = { clientId: string; redirectUri: string; state: string; nonce: string };
type Provider = {
  name: string;
  clientId: string;
  // Apple takes only public https addresses to return to.
  publicOnly?: boolean;
  url: (asked: Asked) => string;
  read: (token: string, opts: { clientId: string; nonce: string }) => Promise<{ subject: string; email: string | null }>;
  // What the provider answers when the visitor backs out.
  cancelled: string[];
};
const PROVIDERS: Record<"google" | "apple", Provider> = {
  google: { name: "Google", clientId: config.GOOGLE_CLIENT_ID, url: googleSignInUrl, read: readGoogleToken, cancelled: ["access_denied"] },
  apple: { name: "Apple", clientId: config.APPLE_CLIENT_ID, publicOnly: true, url: appleSignInUrl, read: readAppleToken, cancelled: ["user_cancelled_authorize", "access_denied"] },
};
const providerOf = (c: Context): (Provider & { key: "google" | "apple" }) | null => {
  const key = c.req.param("provider");
  return key === "google" || key === "apple" ? { ...PROVIDERS[key], key } : null;
};

const PENDING_COOKIE = "sg_signin";
const originOf = (c: Context): string => (isProduction ? config.PUBLIC_ORIGIN.replace(/\/$/, "") : new URL(c.req.url).origin);

authRoutes.get("/auth/:provider", (c) => {
  const provider = providerOf(c);
  if (!provider) return c.notFound();
  if (!provider.clientId) return c.text(`Signing in with ${provider.name} is not set up yet.`, 503);
  // Back to where the visitor was: the page named, or the one they came from.
  const next = safeNext(c.req.query("next") ?? c.req.header("referer"), originOf(c));
  if (provider.publicOnly && !isProduction) {
    return c.html(<SignInFailedPage title={`${provider.name} sign-in is not available here.`} why={`${provider.name} only returns people to a public https address, so it works on sillygoose.tv and not on a local copy.`} next={next} />, 400);
  }
  const state = randomBytes(16).toString("base64url");
  const nonce = randomBytes(16).toString("base64url");
  setCookie(c, PENDING_COOKIE, JSON.stringify({ provider: provider.key, state, nonce, next }), { httpOnly: true, sameSite: "Lax", secure: isProduction, path: "/auth", maxAge: 600 });
  return c.redirect(provider.url({ clientId: provider.clientId, redirectUri: `${originOf(c)}/auth/${provider.key}/callback`, state, nonce }));
});

authRoutes.post("/auth/:provider/callback", async (c) => {
  const provider = providerOf(c);
  if (!provider) return c.notFound();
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
        <form method="post" action={`/auth/${provider.key}/finish`} style="padding:40px 20px;text-align:center">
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

authRoutes.post("/auth/:provider/finish", async (c) => {
  const provider = providerOf(c);
  if (!provider) return c.notFound();
  const body = await c.req.parseBody();
  const field = (name: string) => (typeof body[name] === "string" ? (body[name] as string) : "");
  let pending: { provider?: string; state?: string; nonce?: string; next?: string } = {};
  try {
    pending = JSON.parse(getCookie(c, PENDING_COOKIE) ?? "{}");
  } catch {
    // An unreadable cookie is the same as none.
  }
  deleteCookie(c, PENDING_COOKIE, { path: "/auth" });
  const next = safeNext(pending.next);
  // The visitor backed out at the provider: nothing happened, so say nothing.
  if (provider.cancelled.includes(field("error"))) return c.redirect(next, 303);
  try {
    if (pending.provider !== provider.key || !pending.state || !pending.nonce || field("state") !== pending.state) {
      throw new SignInRefused("That sign-in did not start in this browser, or took too long. Please try again.");
    }
    if (field("error") || !field("id_token")) throw new SignInRefused(`${provider.name} did not complete the sign-in.`);
    const who = await provider.read(field("id_token"), { clientId: provider.clientId, nonce: pending.nonce });
    const userId = await signIn({ provider: provider.key, subject: who.subject, email: who.email });
    setCookie(c, SESSION_COOKIE, await startSession(userId), { httpOnly: true, sameSite: "Lax", secure: isProduction, path: "/", maxAge: SESSION_SECONDS });
    return c.redirect(next, 303);
  } catch (err) {
    if (!(err instanceof SignInRefused)) console.error("[auth] sign-in failed:", err);
    const why = err instanceof SignInRefused ? err.message : "Something went wrong on our side. Please try again.";
    return c.html(<SignInFailedPage title="Could not sign you in." why={why} next={next} retry={{ href: `/auth/${provider.key}?next=${encodeURIComponent(next)}`, label: `Try again with ${provider.name}` }} />, 400);
  }
});

authRoutes.post("/auth/logout", async (c) => {
  await endSession(getCookie(c, SESSION_COOKIE));
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.redirect(safeNext(c.req.header("referer"), originOf(c)), 303);
});

const SignInFailedPage = ({ title, why, next, retry }: { title: string; why: string; next: string; retry?: { href: string; label: string } }) => (
  <SiteLayout title="Sign-in">
    <article class="analysis">
      <div class="analysis-head">
        <h1 class="analysis-title">{title}</h1>
      </div>
      <p class="analysis-summary">
        {why}{" "}
        {retry ? (
          <>
            <a href={retry.href}>{retry.label}</a>, or <a href={next}>go back</a>.
          </>
        ) : (
          <a href={next}>Go back</a>
        )}
      </p>
    </article>
  </SiteLayout>
);
