import { test } from "node:test";
import assert from "node:assert/strict";
import { googleSignInUrl, safeNext } from "./google.js";

test("after signing in, only a path on this site is gone to", () => {
  assert.equal(safeNext("/a/abc123?x=1"), "/a/abc123?x=1");
  assert.equal(safeNext(undefined), "/");
  assert.equal(safeNext("https://evil.example/a"), "/");
  assert.equal(safeNext("//evil.example"), "/");
  assert.equal(safeNext("/\\evil.example"), "/");
  assert.equal(safeNext("javascript:alert(1)"), "/");
  // The page the visitor came from, when it is ours.
  assert.equal(safeNext("https://sillygoose.tv/library", "https://sillygoose.tv"), "/library");
  assert.equal(safeNext("https://other.example/library", "https://sillygoose.tv"), "/");
  // Never back into the sign-in steps themselves.
  assert.equal(safeNext("/auth/google"), "/");
});

test("the sign-in address asks Google for an id and an email, nothing more", () => {
  const url = new URL(googleSignInUrl({ clientId: "client", redirectUri: "http://localhost:3000/auth/google/callback", state: "s", nonce: "n" }));
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("scope"), "openid email");
  assert.equal(url.searchParams.get("response_type"), "id_token");
  assert.equal(url.searchParams.get("response_mode"), "form_post");
  assert.equal(url.searchParams.get("nonce"), "n");
  assert.equal(url.searchParams.get("state"), "s");
});
