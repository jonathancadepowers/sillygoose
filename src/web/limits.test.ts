import { test } from "node:test";
import assert from "node:assert/strict";

// limits.ts reads the config when it is imported, and the config insists on
// these two. The tests below touch neither a database nor a model.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { refusalFor, visitorAddress, visitorKey } = await import("./limits.js");

const limits = { visitor: 5, site: 25 };

test("a new analysis may start while both counts are under their limits", () => {
  assert.equal(refusalFor({ byVisitor: 0, bySite: 0 }, limits), null);
  assert.equal(refusalFor({ byVisitor: 4, bySite: 24 }, limits), null);
});

test("a visitor at their limit is refused, and told the limit", () => {
  assert.match(refusalFor({ byVisitor: 5, bySite: 10 }, limits) ?? "", /limit of 5 new videos a day/);
  assert.match(refusalFor({ byVisitor: 1, bySite: 0 }, { visitor: 1, site: 25 }) ?? "", /limit of 1 new video a day/);
});

test("a full site refuses everyone, whatever their own count", () => {
  assert.match(refusalFor({ byVisitor: 0, bySite: 25 }, limits) ?? "", /all the new videos it can for today/);
  assert.match(refusalFor({ byVisitor: 5, bySite: 30 }, limits) ?? "", /all the new videos it can for today/);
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
