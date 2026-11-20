import { test } from "node:test";
import assert from "node:assert/strict";

// emailLink.ts reads the config, which wants these to exist.
process.env.DATABASE_URL ??= "postgres://localhost/test";
process.env.GEMINI_API_KEY ??= "test";
const { LINK_LIMITS, linkMail, networkOf, overLimit, validEmail } = await import("./emailLink.js");

test("an email address is checked for shape before anything is sent to it", () => {
  assert.equal(validEmail("someone@example.com"), true);
  assert.equal(validEmail("some.one+tag@mail.example.co.uk"), true);
  for (const bad of ["", "someone", "someone@", "@example.com", "someone@example", "some one@example.com", "a@b.c", "x@example.com, y@example.com", "<x@example.com>"]) assert.equal(validEmail(bad), false, bad);
});

test("neighbouring addresses count as one network", () => {
  assert.equal(networkOf("2.26.150.153"), "2.26.150.0/24");
  assert.equal(networkOf("2.26.150.158"), "2.26.150.0/24");
  assert.notEqual(networkOf("2.26.151.153"), networkOf("2.26.150.153"));
  assert.equal(networkOf("2001:db8:85a3::8a2e:370:7334"), "2001:db8:85a3::/48");
  assert.equal(networkOf("2001:0db8:85a3:0001:0000:0000:0000:0001"), "2001:db8:85a3::/48");
  assert.equal(networkOf("::1"), "0:0:0::/48");
  assert.equal(networkOf("not an address"), null);
});

test("a link is refused once an address, a network or the site has had its share", () => {
  assert.equal(overLimit({ toEmail: 0, fromNetwork: 0, bySite: 0 }), null);
  assert.equal(overLimit({ toEmail: LINK_LIMITS.perEmail - 1, fromNetwork: LINK_LIMITS.perNetwork - 1, bySite: LINK_LIMITS.site - 1 }), null);
  assert.equal(overLimit({ toEmail: LINK_LIMITS.perEmail, fromNetwork: 0, bySite: 5 }), "email");
  assert.equal(overLimit({ toEmail: 0, fromNetwork: LINK_LIMITS.perNetwork, bySite: 10 }), "network");
  assert.equal(overLimit({ toEmail: 0, fromNetwork: 0, bySite: LINK_LIMITS.site }), "site");
});

test("the email carries the link, as text and as a button", () => {
  const mail = linkMail("someone@example.com", "https://sillygoose.tv/auth/email/verify/abc");
  assert.equal(mail.subject, "Your Silly Goose sign-in link");
  assert.ok(mail.text.includes("https://sillygoose.tv/auth/email/verify/abc"));
  assert.ok(mail.html.includes('href="https://sillygoose.tv/auth/email/verify/abc"'));
});
