// サーバーを実際に起動して、ページが返るかを確かめる。BRouter や Claude API にはつながない
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { after, before, test } from "node:test";

const PORT = 5100 + Math.floor(Math.random() * 800);
const base = `http://127.0.0.1:${PORT}`;
let server;

before(async () => {
  server = spawn(process.execPath, ["server.js"], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", ANTHROPIC_API_KEY: "dummy", BROUTER_URL: "http://127.0.0.1:9" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  server.stderr.on("data", (d) => (log += d));
  let timer;
  await new Promise((resolve, reject) => {
    server.stdout.on("data", (d) => String(d).includes(String(PORT)) && resolve());
    server.on("exit", (code) => reject(new Error(`サーバーが起動しませんでした (終了コード ${code})\n${log}`)));
    timer = setTimeout(() => reject(new Error(`サーバーが10秒で起動しませんでした\n${log}`)), 10_000);
  }).finally(() => clearTimeout(timer));
});

after(() => server?.kill());

for (const path of ["/", "/flyover.html", "/terms.html", "/privacy.html", "/credits.html", "/kan.css", "/fit.js", "/vendor/leaflet/leaflet.js"]) {
  test(`${path} が返る`, async () => {
    const res = await fetch(base + path);
    assert.equal(res.status, 200);
    assert.ok((await res.text()).length > 0);
  });
}

test("ないページは 404", async () => {
  assert.equal((await fetch(`${base}/no-such-page.html`)).status, 404);
});
