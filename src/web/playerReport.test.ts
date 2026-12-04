import { test } from "node:test";
import assert from "node:assert/strict";
import { makePlayerReports, playerReportLine } from "./playerReport.js";

const VIDEO = "uClZwJ-BoSc";
const BROWSER = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";

function appWith(opts: { production?: boolean } = {}) {
  const lines: string[] = [];
  const app = makePlayerReports({ production: opts.production ?? false, publicOrigin: "https://sillygoose.tv", log: (l) => lines.push(l) });
  const send = (body: unknown, headers: Record<string, string> = {}) =>
    app.request("http://localhost:8151/player-error", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": BROWSER, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  return { lines, send };
}

test("each report puts one line in the log: the code, the video, first or second, and the browser", async () => {
  const { lines, send } = appWith();
  for (const [code, attempt] of [[100, "first"], [101, "second"], [150, "first"], [153, "second"]] as const) {
    assert.equal((await send({ code, video: VIDEO, attempt })).status, 204);
  }
  assert.equal(lines.length, 4);
  assert.equal(lines[0], `[player] cannot play code=100 video=${VIDEO} attempt=first browser=${JSON.stringify(BROWSER)}`);
  assert.match(lines[3]!, /code=153 video=uClZwJ-BoSc attempt=second browser=/);
});

test("a report that is not one of the player's cannot-play codes, or not about a video, is refused and logs nothing", async () => {
  const { lines, send } = appWith();
  for (const bad of [
    { code: 2, video: VIDEO, attempt: "first" },
    { code: "153", video: VIDEO, attempt: "first" },
    { code: 153, video: "short", attempt: "first" },
    { code: 153, video: "uClZwJ-BoSc\n[web] forged", attempt: "first" },
    { code: 153, video: VIDEO, attempt: "third" },
    { code: 153, video: VIDEO },
    null,
    [],
  ]) assert.equal((await send(bad as never)).status, 400, JSON.stringify(bad));
  assert.equal((await send("not json")).status, 400);
  assert.deepEqual(lines, []);
});

test("a browser name cannot add lines or run on without end to the log", () => {
  const line = playerReportLine({ code: 153, video: VIDEO, attempt: "first" }, `Evil\n[web] forged line\r\n${"x".repeat(1000)}`)!;
  assert.equal(line.split("\n").length, 1);
  assert.ok(line.length < 330, `${line.length}`);
  assert.match(playerReportLine({ code: 153, video: VIDEO, attempt: "first" }, undefined)!, /browser="unknown"$/);
});

test("only this site's own script may send one", async () => {
  const dev = appWith();
  assert.equal((await dev.send({ code: 153, video: VIDEO, attempt: "first" }, { Origin: "http://localhost:8151" })).status, 204);
  assert.equal((await dev.send({ code: 153, video: VIDEO, attempt: "first" }, { Origin: "https://example.com" })).status, 403);
  assert.equal((await dev.send({ code: 153, video: VIDEO, attempt: "first" }, { "Content-Type": "text/plain" })).status, 400);
  const prod = appWith({ production: true });
  assert.equal((await prod.send({ code: 153, video: VIDEO, attempt: "first" }, { Origin: "https://sillygoose.tv" })).status, 204);
  assert.equal((await prod.send({ code: 153, video: VIDEO, attempt: "first" }, { Origin: "http://localhost:8151" })).status, 403);
  assert.equal(dev.lines.length + prod.lines.length, 2);
});

test("a report that is too long is refused", async () => {
  const { lines, send } = appWith();
  assert.equal((await send(JSON.stringify({ code: 153, video: VIDEO, attempt: "first", pad: "x".repeat(2000) }))).status, 400);
  assert.deepEqual(lines, []);
});
