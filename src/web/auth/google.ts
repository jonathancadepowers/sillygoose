import { createRemoteJWKSet, jwtVerify } from "jose";

// Sign in with Google, by OpenID Connect.
//
// The browser is sent to Google with a one-time value (the nonce). Google
// asks the person which account to use and sends the browser back with an
// "ID token": a short statement, signed by Google, of who they are, made out
// to this site (our client id) and carrying the nonce. The signature is
// checked against Google's published keys, so the token proves itself: no
// client secret is involved, and none is kept anywhere. Only "openid email"
// is asked for, so the token says an account id and an email address and
// nothing else (no name, no picture).

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

// Where to send the browser. Google posts the token back to `redirectUri`.
export function googleSignInUrl(opts: { clientId: string; redirectUri: string; state: string; nonce: string }): string {
  const q = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: "id_token",
    response_mode: "form_post",
    scope: "openid email",
    state: opts.state,
    nonce: opts.nonce,
    prompt: "select_account",
  });
  return `${GOOGLE_AUTH}?${q}`;
}

export class SignInRefused extends Error {}

// Checks an ID token and says who it is for. Throws SignInRefused, with a
// sentence fit to show, if it is not a good token for this sign-in.
export async function readGoogleToken(token: string, opts: { clientId: string; nonce: string }): Promise<{ subject: string; email: string }> {
  let claims;
  try {
    ({ payload: claims } = await jwtVerify(token, GOOGLE_KEYS, { issuer: GOOGLE_ISSUERS, audience: opts.clientId }));
  } catch {
    throw new SignInRefused("Google's answer could not be verified.");
  }
  if (claims.nonce !== opts.nonce) throw new SignInRefused("That sign-in did not start in this browser.");
  if (typeof claims.sub !== "string" || typeof claims.email !== "string" || !claims.email) throw new SignInRefused("Google did not say which account that was.");
  if (claims.email_verified !== true) throw new SignInRefused("That Google account's email address has not been verified.");
  return { subject: claims.sub, email: claims.email };
}

// Where to go after signing in or out: a path on this site and nothing else.
export function safeNext(next: string | undefined | null, origin?: string): string {
  if (!next) return "/";
  let path = next;
  // A whole address (the Referer header) counts only when it is this site's.
  if (/^https?:\/\//i.test(next)) {
    try {
      const url = new URL(next);
      if (!origin || url.origin !== origin) return "/";
      path = url.pathname + url.search;
    } catch {
      return "/";
    }
  }
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || path.startsWith("/auth/")) return "/";
  return path;
}
