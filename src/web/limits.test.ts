import { test } from "node:test";
import assert from "node:assert/strict";

// limits.ts reads the config when it is imported, and the config insists on
// these two. The tests below touch neither a database nor a model.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { isCloudflare, refusalFor, visitorAddress, visitorKey } = await import("./limits.js");

test("a visitor under the limit may start a new analysis", () => {
  assert.equal(refusalFor(0, 5), null);
  assert.equal(refusalFor(4, 5), null);
});

test("a visitor at the limit is refused, and told the limit", () => {
  assert.match(refusalFor(5, 5) ?? "", /limit of 5 new videos a day/);
  assert.match(refusalFor(9, 5) ?? "", /limit of 5 new videos a day/);
  assert.match(refusalFor(1, 1) ?? "", /limit of 1 new video a day/);
});

test("Cloudflare's addresses are recognised, and others are not", () => {
  for (const ip of ["104.16.0.1", "172.71.22.9", "162.159.255.255", "173.245.48.0", "2606:4700:10::6816:1", "2a06:98c7::1"]) assert.equal(isCloudflare(ip), true, ip);
  for (const ip of ["203.0.113.9", "104.15.255.255", "172.72.0.0", "8.8.8.8", "2a06:98c8::1", "2001:db8::1", "not an address"]) assert.equal(isCloudflare(ip), false, ip);
});

test("behind Cloudflare the visitor is the one Cloudflare names; elsewhere that header is ignored", () => {
  // Through Cloudflare: Heroku saw a Cloudflare address, so the header is believed.
  assert.equal(visitorAddress("198.51.100.7, 172.71.22.9", "198.51.100.7"), "198.51.100.7");
  // Straight to Heroku with a made-up header: Heroku saw the sender, and that is who counts.
  assert.equal(visitorAddress("203.0.113.9", "1.2.3.4"), "203.0.113.9");
  // Through Cloudflare but with no header: fall back to what Heroku saw.
  assert.equal(visitorAddress("172.71.22.9", undefined), "172.71.22.9");
  assert.equal(visitorKey("198.51.100.7, 172.71.22.9", "198.51.100.7"), visitorKey("198.51.100.7"));
});

test("the visitor is the last address in X-Forwarded-For, never one the client supplied", () => {
  assert.equal(visitorKey(undefined), null);
  assert.equal(visitorKey(""), null);
  const real = visitorKey("203.0.113.9");
  assert.equal(visitorKey("1.2.3.4, 203.0.113.9"), real);
  assert.notEqual(visitorKey("203.0.113.9, 1.2.3.4"), real);
  assert.doesNotMatch(real ?? "", /203/); // a hash, not the address
});
