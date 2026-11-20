import { createRemoteJWKSet, jwtVerify } from "jose";
import { SignInRefused } from "./shared.js";

// Sign in with Apple. It works as Google's does (see google.ts): the browser
// goes to Apple with a one-time value, and comes back with an identity
// token signed by Apple and made out to this site (the Services ID), which
// is checked against Apple's published keys. Asking for "code id_token"
// makes Apple hand the token straight back, so no client secret (which for
// Apple would mean keeping a private key) is needed.
//
// Only "email" is asked for. A person may choose Apple's "Hide My Email",
// in which case the address is one Apple makes up for this site and relays
// from: it is still theirs, and is what their account here is known by.
//
// Apple accepts only public https return addresses, so this cannot be tried
// on a local copy of the site.

const APPLE_AUTH = "https://appleid.apple.com/auth/authorize";
const APPLE_KEYS = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
const APPLE_ISSUER = "https://appleid.apple.com";

export function appleSignInUrl(opts: { clientId: string; redirectUri: string; state: string; nonce: string }): string {
  const q = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code id_token",
    response_mode: "form_post",
    scope: "email",
    state: opts.state,
    nonce: opts.nonce,
  });
  // Apple wants spaces as %20, not "+".
  return `${APPLE_AUTH}?${q.toString().replace(/\+/g, "%20")}`;
}

// Checks an identity token and says who it is for. The address may be
// missing on a later sign-in; the account is then found by Apple's id alone.
export async function readAppleToken(token: string, opts: { clientId: string; nonce: string }): Promise<{ subject: string; email: string | null }> {
  let claims;
  try {
    ({ payload: claims } = await jwtVerify(token, APPLE_KEYS, { issuer: APPLE_ISSUER, audience: opts.clientId }));
  } catch {
    throw new SignInRefused("Apple's answer could not be verified.");
  }
  if (claims.nonce !== opts.nonce) throw new SignInRefused("That sign-in did not start in this browser.");
  if (typeof claims.sub !== "string") throw new SignInRefused("Apple did not say which account that was.");
  const email = typeof claims.email === "string" && claims.email ? claims.email : null;
  // Apple sends this as true or as the word "true".
  if (email && claims.email_verified !== true && claims.email_verified !== "true") throw new SignInRefused("That Apple account's email address has not been verified.");
  return { subject: claims.sub, email };
}
