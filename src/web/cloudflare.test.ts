import { test } from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { isCloudflare, makeCloudflareOnly } from "./cloudflare.js";

function appWith(enforce: boolean) {
  const app = new Hono();
  app.use(makeCloudflareOnly({ enforce, home: "https://sillygoose.tv" }));
  app.get("/", (c) => c.text("home"));
  app.get("/a/:id", (c) => c.text("page"));
  app.get("/health", (c) => c.text("ok"));
  app.post("/analyze", (c) => c.text("started"));
  return app;
}
const viaCloudflare = { "x-forwarded-for": "198.51.100.7, 104.23.113.60" };
const direct = { "x-forwarded-for": "198.51.100.7" };
// Someone who puts a Cloudflare address in the header themselves: Heroku still appends their own.
const forged = { "x-forwarded-for": "104.23.113.60, 198.51.100.7" };

test("Cloudflare's addresses are recognised, and others are not", () => {
  for (const ip of ["104.16.0.1", "104.23.113.60", "172.70.94.196", "172.69.135.42", "162.159.255.255", "173.245.48.0", "2606:4700:10::6816:1", "2a06:98c7::1"]) {
    assert.equal(isCloudflare(ip), true, ip);
  }
  for (const ip of ["203.0.113.9", "104.15.255.255", "172.72.0.0", "8.8.8.8", "2a06:98c8::1", "2001:db8::1", "not an address"]) {
    assert.equal(isCloudflare(ip), false, ip);
  }
});

test("requests that came through Cloudflare are served", async () => {
  const app = appWith(true);
  assert.equal((await app.request("/", { headers: viaCloudflare })).status, 200);
  assert.equal((await app.request("/analyze", { method: "POST", headers: viaCloudflare })).status, 200);
});

test("a page asked for directly is sent to the real address, path and query kept", async () => {
  const app = appWith(true);
  for (const headers of [direct, forged, {}]) {
    const res = await app.request("/a/abc23456?x=1", { headers });
    assert.equal(res.status, 301);
    assert.equal(res.headers.get("location"), "https://sillygoose.tv/a/abc23456?x=1");
  }
});

test("a submission sent directly is refused", async () => {
  const app = appWith(true);
  for (const headers of [direct, forged, {}]) assert.equal((await app.request("/analyze", { method: "POST", headers })).status, 403);
});

test("the health check stays open, and nothing is enforced when switched off", async () => {
  assert.equal((await appWith(true).request("/health", { headers: direct })).status, 200);
  const open = appWith(false);
  assert.equal((await open.request("/", { headers: direct })).status, 200);
  assert.equal((await open.request("/analyze", { method: "POST" })).status, 200);
});
