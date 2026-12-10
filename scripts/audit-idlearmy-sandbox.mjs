/* global process, document, localStorage */
import assert from "node:assert/strict";
import { log } from "node:console";
import { chromium } from "playwright";

const url = process.env.IDLEARMY_URL ?? "http://127.0.0.1:5176/?version=4";
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});

try {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem("tidefront.expedition.v3", "preserved"));
    await page.goto(url);
    const status = page.locator("[data-status]");
    const click = (action) => page.locator(`[data-action="${action}"]`).click();
    const speed = page.locator('[data-action="speed"]');
    await status.waitFor();
    assert.match(await status.textContent(), /繪製 44 人/);
    const colors = await page.locator("canvas").evaluate((canvas) => {
      const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 64)
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
      return colors.size;
    });
    assert.ok(colors > 5);
    assert.equal(await speed.textContent(), "1×");
    await click("speed");
    assert.equal(await speed.textContent(), "2×");
    await click("speed");
    assert.equal(await speed.textContent(), "4×");
    await click("play");
    await status.filter({ hasNotText: /^0\.0 \/ / }).waitFor();
    await click("play");
    const paused = await status.textContent();
    await page.waitForTimeout(300);
    assert.equal(await status.textContent(), paused);
    await click("play");
    await status.filter({ hasNotText: paused }).waitFor();
    await click("load");
    assert.equal(await speed.textContent(), "1×");
    await click("officer");
    assert.match(await status.textContent(), /我方：2 方陣，20 士兵＋1 士官.*繪製 43 人/);
    await click("load");
    assert.match(await status.textContent(), /我方：2 方陣，20 士兵＋2 士官.*繪製 44 人/);
    await page.locator("[data-scenario]").selectOption("timeLimit");
    await click("load");
    await click("finish");
    await status.filter({ hasText: "達時限：我方勝利" }).waitFor();
    assert.match(await status.textContent(), /120\.0 \/ 120 秒.*戰力 22\.00.*戰力 11\.00/);
    assert.equal(await page.locator('[data-action="play"]').isDisabled(), true);
    assert.equal(await speed.isDisabled(), true);
    await page.locator("[data-scenario]").selectOption("movement");
    await click("load");
    assert.match(await status.textContent(), /繪製 44 人/);
    assert.equal(await page.locator('[data-action="play"]').isEnabled(), true);
    await click("play");
    await status.filter({ hasNotText: /^0\.0 \/ / }).waitFor();
    await click("play");
    const untouched = await page.evaluate(() => ({
      save: localStorage.getItem("tidefront.expedition.v3"),
      entries: localStorage.length,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }));
    assert.deepEqual(untouched, { save: "preserved", entries: 1, overflow: false });
    assert.deepEqual(errors, []);
    log(`Sandbox ${viewport.width}x${viewport.height}: 1×/2×/4×, pause/resume, 120s settlement and V4.1 movement preset passed`);
    await context.close();
  }
} finally {
  await browser.close();
}
