/* global process, console, window, document, innerWidth, innerHeight */
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

const output = path.resolve("artifacts/fixes/archer-support/browser");
const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel:
    process.env.PLAYWRIGHT_CHANNEL ??
    (process.platform === "win32" ? "msedge" : undefined),
});
const errors = [],
  rows = [];
try {
  for (const id of ["A", "B", "C"]) {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 },
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(
      `${base}?trial=menu&showcase=1&loadout=line&hero=warrior&seed=1`,
    );
    await page.locator(`[data-trial-action="choose"][data-id="${id}"]`).click();
    await page.locator('[data-trial-action="pause"]').click();
    await page.screenshot({ path: path.join(output, `${id}-opening.png`) });
    await page.locator('[data-trial-action="speed"]').click();
    await page.locator('[data-trial-action="speed"]').click();
    await page.locator('[data-trial-action="pause"]').click();
    await page.waitForFunction(
      () =>
        window.tidefrontDiagnostics.metrics.kinds.some(
          (r) => r.team === 0 && !r.hero && r.kind === "archer" && r.damage > 0,
        ),
      undefined,
      { timeout: 20000 },
    );
    await page.screenshot({
      path: path.join(output, `${id}-first-arrow-damage.png`),
    });
    await page.waitForFunction(
      () => window.tidefrontDiagnostics.metrics.durationSeconds >= 12,
      undefined,
      { timeout: 20000 },
    );
    await page.locator('[data-trial-action="pause"]').click();
    const evidence = await page.evaluate(() => {
      const d = window.tidefrontDiagnostics;
      const canvas = document.querySelector("[data-trial-canvas]");
      const pixels = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 400)
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
      return {
        seconds: d.metrics.durationSeconds,
        archers: d.metrics.kinds.filter((r) => !r.hero && r.kind === "archer"),
        audit: d.audit,
        bodyWidth: document.body.scrollWidth,
        bodyHeight: document.body.scrollHeight,
        width: innerWidth,
        height: innerHeight,
        pixelColors: colors.size,
      };
    });
    assert.ok(evidence.archers.find((r) => r.team === 0).damage > 0);
    assert.equal(evidence.audit.liveSoldiers, evidence.audit.drawnSoldiers);
    assert.ok(
      evidence.bodyWidth <= evidence.width &&
        evidence.bodyHeight <= evidence.height,
    );
    assert.ok(evidence.pixelColors > 12);
    await page.screenshot({
      path: path.join(output, `${id}-archer-support.png`),
    });
    rows.push({ id, ...evidence });
    await context.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(output, "archer-browser.json"),
    JSON.stringify({ rows, errors }, null, 2),
  );
  console.log(JSON.stringify({ rows, errors }, null, 2));
} finally {
  await browser.close();
}
