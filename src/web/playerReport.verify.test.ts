import { test } from "node:test";
import assert from "node:assert/strict";
import { makePlayerReports } from "./playerReport.js";
import { playableOf } from "./pages/site/AnalysisPage.js";

// Verify J051: acceptance criteria 6 and 8, from the spec.
const BROWSER = "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15";
const site = (production = false) => {
  const lines: string[] = [];
  const app = makePlayerReports({ production, publicOrigin: "https://sillygoose.tv", log: (line) => lines.push(line) });
  const send = (body: unknown, headers: Record<string, string> = {}) =>
    app.request("http://localhost:8151/player-error", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": BROWSER, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  return { lines, send };
};

test("criterion 6: each cannot-play code puts one line in the log with the code, the video, first or second, and the browser", async () => {
  for (const code of [100, 101, 150, 153]) {
    for (const attempt of ["first", "second"]) {
      const { lines, send } = site();
      const res = await send({ code, video: "uClZwJ-BoSc", attempt });
      assert.ok(res.status >= 200 && res.status < 300, `${code} ${attempt} accepted`);
      assert.equal(lines.length, 1, "one line");
      const line = lines[0]!;
      assert.ok(!line.includes("\n"), "a single line");
      assert.ok(line.includes(String(code)), "the code");
      assert.ok(line.includes("uClZwJ-BoSc"), "the video");
      assert.ok(line.includes(attempt), "first or second");
      assert.ok(line.includes(BROWSER), "the browser");
      assert.ok(!line.includes(attempt === "first" ? "second" : "first"), "only its own attempt");
    }
  }
});

test("criterion 6: what is not such a report logs nothing", async () => {
  const { lines, send } = site();
  const bad: unknown[] = [
    { code: 2, video: "uClZwJ-BoSc", attempt: "first" }, // not a cannot-play code
    { code: "153", video: "uClZwJ-BoSc", attempt: "first" },
    { code: 153, video: "uClZwJ-BoSc", attempt: "third" },
    { code: 153, video: "not a video id", attempt: "first" },
    { code: 153, video: "abc\n[player] cannot play code=100", attempt: "first" },
    { code: 153, attempt: "first" },
    "not json",
    [],
    null,
  ];
  for (const body of bad) {
    const res = await send(body);
    assert.ok(res.status >= 400 && res.status < 500, `refused: ${JSON.stringify(body)}`);
  }
  assert.deepEqual(lines, []);
});

test("criterion 6: a browser's name cannot add lines of its own, and a missing one still logs", async () => {
  const a = site();
  await a.send({ code: 150, video: "uClZwJ-BoSc", attempt: "second" }, { "User-Agent": "Evil\tAgent" });
  assert.equal(a.lines.length, 1);
  assert.ok(!/[\n\r\t]/.test(a.lines[0]!));
  const b = site();
  const res = await b.send({ code: 150, video: "uClZwJ-BoSc", attempt: "second" }, { "User-Agent": "" });
  assert.ok(res.status < 300);
  assert.equal(b.lines.length, 1);
});

test("criterion 6: a report from another site is refused, from the page's own site is taken, locally and in production", async () => {
  const local = site();
  assert.equal((await local.send({ code: 153, video: "uClZwJ-BoSc", attempt: "first" }, { Origin: "https://elsewhere.example" })).status, 403);
  assert.ok((await local.send({ code: 153, video: "uClZwJ-BoSc", attempt: "first" }, { Origin: "http://localhost:8151" })).status < 300);
  assert.equal(local.lines.length, 1);
  const live = site(true);
  assert.equal((await live.send({ code: 153, video: "uClZwJ-BoSc", attempt: "first" }, { Origin: "https://elsewhere.example" })).status, 403);
  assert.ok((await live.send({ code: 153, video: "uClZwJ-BoSc", attempt: "first" }, { Origin: "https://sillygoose.tv" })).status < 300);
  assert.equal(live.lines.length, 1);
});

test("criterion 8: a video the server marks as not embeddable has no player; one it does not mark has", () => {
  const page = (embeddable: boolean | null) => ({ analysis: { status: "complete" }, source: { kind: "youtube", embeddable } }) as unknown as Parameters<typeof playableOf>[0];
  assert.equal(playableOf(page(false)), false);
  assert.equal(playableOf(page(true)), true);
  assert.equal(playableOf(page(null)), true);
});
