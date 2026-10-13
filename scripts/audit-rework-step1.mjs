/* global process, console, document, window, innerWidth, innerHeight, getComputedStyle, Storage */
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";

const output = path.resolve(
  process.env.TIDEFRONT_REWORK_OUTPUT ?? "artifacts/rework/step-1",
);
const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel:
    process.env.PLAYWRIGHT_CHANNEL ??
    (process.platform === "win32" ? "msedge" : undefined),
});
const errors = [],
  rows = [],
  viewports = [];
const action = (page, name) => page.locator(`[data-trial-action="${name}"]`);
const diagnostics = (page) => page.evaluate(() => window.tidefrontDiagnostics);
async function checkLayout(page) {
  const result = await page.evaluate(() => {
    const canvas = document.querySelector("[data-trial-canvas]"),
      rect = canvas.getBoundingClientRect();
    const pixels = canvas
      .getContext("2d")
      .getImageData(0, 0, canvas.width, canvas.height).data;
    const colors = new Set();
    for (let i = 0; i < pixels.length; i += 400)
      colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
    return {
      bodyWidth: document.body.scrollWidth,
      bodyHeight: document.body.scrollHeight,
      width: innerWidth,
      height: innerHeight,
      objectFit: getComputedStyle(canvas).objectFit,
      colors: colors.size,
      canvas: { top: rect.top, bottom: rect.bottom },
      drawn: Number(canvas.dataset.drawn),
      live: Number(canvas.dataset.live),
    };
  });
  assert.ok(
    result.bodyWidth <= result.width && result.bodyHeight <= result.height,
    JSON.stringify(result),
  );
  assert.equal(result.objectFit, "contain");
  assert.equal(result.drawn, result.live);
  assert.ok(result.colors > 12);
  assert.ok(result.canvas.top >= 0 && result.canvas.bottom <= result.height);
  for (const control of await page.locator(".trial-controls button").all()) {
    const bounds = await control.boundingBox();
    assert.ok(
      bounds && bounds.y >= 0 && bounds.y + bounds.height <= result.height,
      JSON.stringify(bounds),
    );
    if (await control.isEnabled()) await control.click({ trial: true });
  }
  return result;
}
async function selectPaused(page, id) {
  const choice = page.locator(`[data-trial-action="choose"][data-id="${id}"]`);
  await choice.waitFor();
  await choice.click({ trial: true });
  await page.evaluate((id) => {
    document
      .querySelector(`[data-trial-action="choose"][data-id="${id}"]`)
      .click();
    document.querySelector('[data-trial-action="pause"]').click();
  }, id);
  assert.equal((await diagnostics(page)).tick, 0);
}
async function setFour(page) {
  await action(page, "speed").click();
  await action(page, "speed").click();
  assert.equal((await diagnostics(page)).speed, 4);
}
try {
  for (const [width, height] of [
    [390, 844],
    [430, 932],
    [768, 1024],
    [1024, 768],
    [1366, 768],
    [1440, 900],
    [1920, 1080],
    [740, 390],
  ]) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    // Any trial access to real storage fails loudly, including reads.
    await page.addInitScript(() => {
      Storage.prototype.getItem = () => {
        throw new Error("trial read real save");
      };
      Storage.prototype.setItem = () => {
        throw new Error("trial wrote real save");
      };
    });
    await page.goto(`${base}?trial=menu`);
    await action(page, "choose").first().waitFor();
    await page.locator('[data-trial-action="hero"][data-hero="mage"]').click();
    await page
      .locator('[data-trial-action="hero"][data-hero="warrior"]')
      .click();
    await page.screenshot({
      path: path.join(output, `menu-${width}x${height}.png`),
    });
    await checkLayout(page);
    for (const id of ["A", "B", "C"]) {
      await selectPaused(page, id);
      const at = (await diagnostics(page)).tick;
      await page.waitForTimeout(100);
      assert.equal((await diagnostics(page)).tick, at);
      await setFour(page);
      await checkLayout(page);
      await action(page, "replay").click();
      await action(page, "menu").click();
    }
    await selectPaused(page, "B");
    await page.screenshot({
      path: path.join(output, `battle-${width}x${height}.png`),
    });
    viewports.push(await checkLayout(page));
    await context.close();
    console.log(`Viewport ${width}x${height}: controls and canvas verified`);
  }
  for (const id of ["A", "B", "C"]) {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 },
      ...(id === "B"
        ? {
            recordVideo: {
              dir: path.join(output, "recordings"),
              size: { width: 1366, height: 768 },
            },
          }
        : {}),
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`${base}?trial=menu&hero=warrior&seed=1`);
    await selectPaused(page, id);
    await page.screenshot({ path: path.join(output, `${id}-opening.png`) });
    await checkLayout(page);
    await setFour(page);
    await action(page, "pause").click();
    await page.waitForFunction(
      () => window.tidefrontDiagnostics.metrics.firstHitSeconds !== null,
      undefined,
      { timeout: 15000 },
    );
    await action(page, "pause").click();
    await page.screenshot({ path: path.join(output, `${id}-contact.png`) });
    await checkLayout(page);
    await action(page, "pause").click();
    await page.waitForFunction(
      () => window.tidefrontDiagnostics.result !== null,
      undefined,
      { timeout: 65000 },
    );
    // Logical completion can precede the throttled HUD refresh by one frame.
    await page.waitForFunction(
      () => document.querySelector('[data-trial-action="pause"]').disabled,
    );
    await page.screenshot({ path: path.join(output, `${id}-terminal.png`) });
    await checkLayout(page);
    const report = await diagnostics(page);
    rows.push({ id, ...report });
    console.log(
      `${id}: ${report.result.reason}, ${report.metrics.durationSeconds.toFixed(2)}s, actual riders hitting archers ${report.metrics.cavalryHittingArchers}`,
    );
    // Browser replay, no skills: complete to terminal again and compare exact simulation metrics.
    await action(page, "replay").click();
    await setFour(page);
    await page.waitForFunction(
      () => window.tidefrontDiagnostics.result !== null,
      undefined,
      { timeout: 65000 },
    );
    const replay = await diagnostics(page);
    assert.deepEqual(replay.metrics, report.metrics);
    assert.deepEqual(replay.result, report.result);
    const video = page.video();
    await context.close();
    if (video) await video.saveAs(path.join(output, "B-continuous.webm"));
  }
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(output, "baseline.json"),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        baseURL: base,
        hardware: {
          platform: os.platform(),
          release: os.release(),
          cpu: os.cpus()[0]?.model,
          logicalCpus: os.cpus().length,
          memoryGiB: os.totalmem() / 2 ** 30,
          browser: browser.version(),
          node: process.version,
        },
        conditions: {
          hero: "warrior",
          seed: 1,
          skillActions: [],
          speed: 4,
          fixedHz: 20,
          saveAccess: "forbidden in isolated viewport contexts",
        },
        viewports,
        rows,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
