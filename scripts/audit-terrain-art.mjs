/* global process, console, window, document, innerWidth, innerHeight */
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
const output = path.resolve("artifacts/fixes/terrain-art");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel:
    process.env.PLAYWRIGHT_CHANNEL ??
    (process.platform === "win32" ? "msedge" : undefined),
});
const rows = [],
  errors = [];
try {
  const context = await browser.newContext({
    viewport: { width: 960, height: 1120 },
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("**/__terrain-audit", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><html><body></body></html>",
    }),
  );
  await page.goto(`${base}__terrain-audit`);
  for (const kind of ["plains", "bridge", "swamp", "forest", "highland"]) {
    const stats = await page.evaluate(async (kind) => {
      const { createTerrainArt } =
        await import("/src/expedition/rendering/terrain-art.ts");
      const canvas = createTerrainArt(kind);
      canvas.dataset.terrainAudit = kind;
      canvas.style.cssText =
        "display:block;width:960px;height:1120px;max-width:none;max-height:none";
      document.body.style.cssText =
        "margin:0;padding:0;width:960px;height:1120px;overflow:hidden";
      document.body.replaceChildren(canvas);
      const pixels = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height).data;
      let transparent = 0;
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 4) {
        transparent += Number(pixels[i + 3] !== 255);
        if (i % 64 === 0)
          colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
      }
      return {
        width: canvas.width,
        height: canvas.height,
        transparent,
        colors: colors.size,
      };
    }, kind);
    assert.equal(stats.transparent, 0);
    assert.ok(stats.colors > 40);
    await page
      .locator("[data-terrain-audit]")
      .screenshot({ path: path.join(output, `${kind}.png`) });
    rows.push({ kind, ...stats });
  }
  await context.close();
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
  ]) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(
      `${base}?trial=menu&showcase=1&loadout=line&hero=warrior&seed=1`,
    );
    await page.locator('[data-trial-action="choose"][data-id="C"]').click();
    await page.waitForFunction(
      () => window.tidefrontDiagnostics.metrics.durationSeconds >= 6,
      undefined,
      { timeout: 20000 },
    );
    await page.locator('[data-trial-action="pause"]').click();
    const check = await page.evaluate(() => ({
      audit: window.tidefrontDiagnostics.audit,
      bodyWidth: document.body.scrollWidth,
      bodyHeight: document.body.scrollHeight,
      width: innerWidth,
      height: innerHeight,
    }));
    assert.equal(check.audit.liveSoldiers, check.audit.drawnSoldiers);
    assert.ok(check.bodyWidth <= width && check.bodyHeight <= height);
    await page.screenshot({
      path: path.join(output, `battle-${width}x${height}.png`),
    });
    rows.push(check);
    await context.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(output, "terrain-browser.json"),
    JSON.stringify({ rows, errors }, null, 2),
  );
  console.log(JSON.stringify({ rows, errors }, null, 2));
} finally {
  await browser.close();
}
