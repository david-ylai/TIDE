/* global process, console, document, window */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { URL } from "node:url";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.argv[2] ?? "/TIDE/";
assert.match(base, /^\/(?:[^?#]*\/)?$/);
const root = path.resolve("dist");
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(
      new URL(request.url, "http://localhost").pathname,
    );
    if (pathname === "/favicon.ico") {
      response.writeHead(204).end();
      return;
    }
    if (!pathname.startsWith(base)) {
      response.writeHead(404).end();
      return;
    }
    const file = path.resolve(
      root,
      pathname.slice(base.length) || "index.html",
    );
    if (!file.startsWith(root + path.sep)) {
      response.writeHead(403).end();
      return;
    }
    const body = await readFile(file);
    response.writeHead(200, {
      "Content-Type": types[path.extname(file)] ?? "application/octet-stream",
    });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});
let browser;
const errors = [];
try {
  browser = await chromium.launch({
    headless: true,
    channel:
      process.env.PLAYWRIGHT_CHANNEL ??
      (process.platform === "win32" ? "msedge" : undefined),
  });
  const url = `http://127.0.0.1:${server.address().port}${base}`;
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 390, height: 844 },
  ]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("response", (response) => {
      if (response.status() >= 400)
        errors.push(`${response.status()} ${response.url()}`);
    });
    await page.goto(url);
    await page.locator('[data-action="begin"]').click();
    await page.locator('[data-action="batch"][data-count="1"]').click();
    await page.locator('[data-action="recruit"][data-kind="infantry"]').click();
    assert.equal(await page.locator('[data-bind="army"]').innerText(), "41");
    await page.reload();
    assert.equal(await page.locator('[data-bind="army"]').innerText(), "41");
    await page.locator('[data-action="fight"]').click();
    await page.waitForFunction(() => window.tidefrontDiagnostics.seconds > 1);
    await page.locator('[data-action="pause"]').click();
    const pixels = await page.evaluate(() => {
      const canvas = document.querySelector("[data-battle-canvas]");
      const data = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      for (let i = 0; i < data.length; i += 400)
        colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      return {
        colors: colors.size,
        drawn: Number(canvas.dataset.drawn),
        live: Number(canvas.dataset.live),
        overflow:
          document.body.scrollWidth > window.innerWidth ||
          document.body.scrollHeight > window.innerHeight,
      };
    });
    assert.ok(pixels.colors > 12);
    assert.ok(pixels.live > 0);
    assert.equal(pixels.drawn, pixels.live);
    assert.equal(pixels.overflow, false);
    console.info(JSON.stringify({ base, viewport, ...pixels }));
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}
