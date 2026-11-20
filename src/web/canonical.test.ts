import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalAddress } from "./canonical.js";

const home = new URL("https://sillygoose.tv");
const get = (over: Partial<Parameters<typeof canonicalAddress>[0]>) => canonicalAddress({ host: "sillygoose.tv", proto: "https", method: "GET", pathAndQuery: "/library?x=1", ...over }, home);

test("the site has one address: https, without www", () => {
  assert.equal(get({}), null);
  assert.equal(get({ proto: "http" }), "https://sillygoose.tv/library?x=1");
  assert.equal(get({ host: "www.sillygoose.tv" }), "https://sillygoose.tv/library?x=1");
  assert.equal(get({ proto: "http", pathAndQuery: "/auth/google" }), "https://sillygoose.tv/auth/google");
  // A proxy chain lists the visitor's own protocol first.
  assert.equal(get({ proto: "http, https" }), "https://sillygoose.tv/library?x=1");
  // Nothing is said about how it arrived: leave it be.
  assert.equal(get({ proto: undefined }), null);
  // A form being posted is not bounced (its body would be lost).
  assert.equal(get({ proto: "http", method: "POST" }), null);
});
