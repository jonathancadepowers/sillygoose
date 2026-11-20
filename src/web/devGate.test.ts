import { test } from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { DEV_GATED_PATHS, makeDevGate } from "./devGate.js";

function appWith(opts: { production: boolean; password: string }) {
  const app = new Hono();
  const gate = makeDevGate(opts);
  for (const path of DEV_GATED_PATHS) app.use(path, gate);
  app.get("/dev", (c) => c.text("console"));
  app.get("/dev/a/:id", (c) => c.text("dev analysis"));
  app.get("/dev/timeline", (c) => c.text("lab"));
  app.post("/analyze", (c) => c.text("started"));
  app.post("/analyses/:id/enrich", (c) => c.text("enriching"));
  app.get("/a/:id", (c) => c.text("public page"));
  app.get("/api/analyses/:id", (c) => c.text("status"));
  return app;
}
const GATED: [method: string, path: string][] = [
  ["GET", "/dev"],
  ["GET", "/dev/a/123"],
  ["GET", "/dev/timeline"],
  ["POST", "/analyses/123/enrich"],
];
const basic = (user: string, pass: string) => ({ Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}` });

test("in development everything is open", async () => {
  const app = appWith({ production: false, password: "" });
  for (const [method, path] of GATED) assert.equal((await app.request(path, { method })).status, 200, `${method} ${path}`);
});

test("in production with no password the dev routes do not exist", async () => {
  const app = appWith({ production: true, password: "" });
  for (const [method, path] of GATED) assert.equal((await app.request(path, { method })).status, 404, `${method} ${path}`);
  // Even with credentials: there is nothing to log in to.
  assert.equal((await app.request("/dev", { headers: basic("dev", "") })).status, 404);
});

test("in production with a password the dev routes ask for it", async () => {
  const app = appWith({ production: true, password: "s3cret-for-test" });
  for (const [method, path] of GATED) {
    assert.equal((await app.request(path, { method })).status, 401, `${method} ${path} without credentials`);
    assert.equal((await app.request(path, { method, headers: basic("dev", "wrong") })).status, 401, `${method} ${path} wrong password`);
    assert.equal((await app.request(path, { method, headers: basic("admin", "s3cret-for-test") })).status, 401, `${method} ${path} wrong user`);
    assert.equal((await app.request(path, { method, headers: basic("dev", "s3cret-for-test") })).status, 200, `${method} ${path} right password`);
  }
});

test("the public page, sending a link, and the status endpoint are never gated", async () => {
  for (const opts of [
    { production: true, password: "" },
    { production: true, password: "x" },
    { production: false, password: "" },
  ]) {
    const app = appWith(opts);
    assert.equal((await app.request("/a/abc23456")).status, 200);
    assert.equal((await app.request("/api/analyses/123")).status, 200);
    assert.equal((await app.request("/analyze", { method: "POST" })).status, 200);
  }
});
