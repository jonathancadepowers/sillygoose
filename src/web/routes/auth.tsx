import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { randomBytes } from "node:crypto";
import { config, isProduction } from "../../config.js";
import { googleSignInUrl, readGoogleToken } from "../auth/google.js";
import { appleSignInUrl, readAppleToken } from "../auth/apple.js";
import { safeNext, SignInRefused } from "../auth/shared.js";
import { consumeLink, issueLink, LINK_MINUTES, linkMail, networkKey, peekLink, validEmail } from "../auth/emailLink.js";
import { sendMail } from "../auth/mail.js";
import { visitorAddress } from "../limits.js";
import { eq } from "drizzle-orm";
import { db } from "../../db/client.js";
import { users } from "../../db/schema.js";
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
// Signing in by email has steps of its own (see auth/emailLink.ts):
//
//   POST /auth/email                  asks for a sign-in link to be sent
//   GET  /auth/email/verify/<token>   the link in the email: a page with one button
//   POST /auth/email/verify/<token>   the button: the link is spent and the browser signed in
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

// Whether email sign-in is on offer: always on a local copy (where the email
// is printed to the log), and on the live site once it can really send.
export const emailSignInOn = (): boolean => !isProduction || !!config.RESEND_API_KEY;

const signedInCookie = async (c: Context, userId: string) =>
  setCookie(c, SESSION_COOKIE, await startSession(userId), { httpOnly: true, sameSite: "Lax", secure: isProduction, path: "/", maxAge: SESSION_SECONDS });

// Asks for a sign-in link. Only the page's own script is answered for real:
// it sends JSON, which a form on another site cannot, and which the simple
// bots that fill in forms do not. Everything else gets a page that looks
// like success and sends nothing. So does a request that fills in the field
// no person can see, and one over a limit: nothing is learned by probing.
authRoutes.post("/auth/email", async (c) => {
  if (!emailSignInOn()) return c.text("Signing in by email is not set up yet.", 503);
  const next = safeNext(c.req.header("referer"), originOf(c));
  if (!(c.req.header("content-type") ?? "").includes("application/json")) {
    return c.html(<AuthPage title="Check your inbox." next={next}>If that address can receive mail, a sign-in link is on its way.</AuthPage>);
  }
  const from = c.req.header("origin");
  if (from && from !== originOf(c)) return c.json({ error: "That request did not come from this site." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { email?: unknown; comment?: unknown };
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!validEmail(email)) return c.json({ error: "Enter a valid email address." }, 400);
  const sent = { ok: true, message: `Check your inbox at ${email}.` };
  if (String(body.comment ?? "") !== "") return c.json(sent);

  const token = await issueLink({ email, next, network: networkKey(visitorAddress(c.req.header("x-forwarded-for"), c.req.header("cf-connecting-ip"))) });
  if (!token) return c.json(sent);
  try {
    await sendMail(linkMail(email, `${originOf(c)}/auth/email/verify/${token}`));
  } catch (err) {
    console.error("[auth] sign-in link not sent:", err);
    return c.json({ error: "We couldn't send the email just now. Please try again." }, 502);
  }
  const known = await db.query.users.findFirst({ where: eq(users.email, email), columns: { id: true } });
  return c.json(known ? { ok: true, message: `That email already has a Silly Goose account. We sent a sign-in link to ${email}. Open it to log back in.` } : sent);
});

const EXPIRED = `Sign-in links work once and expire after ${LINK_MINUTES === 60 ? "an hour" : `${LINK_MINUTES} minutes`}. Head back and ask for a fresh one.`;

// The link in the email. Opening it does not spend it (mail scanners open
// every link before the reader does): it shows one button, which does.
authRoutes.get("/auth/email/verify/:token", async (c) => {
  if (!(await peekLink(c.req.param("token")))) return c.html(<AuthPage title="This link has expired." next="/">{EXPIRED}</AuthPage>, 410);
  return c.html(
    <AuthPage title="Sign in to Silly Goose">
      <form method="post" action={`/auth/email/verify/${c.req.param("token")}`} class="auth-go">
        <button type="submit" class="auth-btn">
          Sign in
        </button>
      </form>
    </AuthPage>,
  );
});

authRoutes.post("/auth/email/verify/:token", async (c) => {
  const link = await consumeLink(c.req.param("token"));
  if (!link) return c.html(<AuthPage title="This link has expired." next="/">{EXPIRED}</AuthPage>, 410);
  await signedInCookie(c, await signIn({ provider: "email", subject: link.email, email: link.email }));
  return c.redirect(safeNext(link.next), 303);
});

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
    await signedInCookie(c, userId);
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

// A small page in the site's frame for the email steps: a title, a line or a
// button under it, and (when there is somewhere to go) a way back.
const AuthPage = ({ title, next, children }: { title: string; next?: string; children?: unknown }) => (
  <SiteLayout title="Sign-in">
    <article class="analysis">
      <div class="analysis-head">
        <h1 class="analysis-title">{title}</h1>
      </div>
      <div class="analysis-summary">
        {children}
        {next && (
          <>
            {" "}
            <a href={next}>Go back</a>.
          </>
        )}
      </div>
    </article>
  </SiteLayout>
);
