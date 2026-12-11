/* global process, document */
import assert from "node:assert/strict";
import { log } from "node:console";
import { chromium } from "playwright";

const url = process.env.IDLEARMY_URL ?? "http://127.0.0.1:5177/?version=4&preset=frontline";
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});

try {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 600 });
    const page = await context.newPage(), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(url);
    const status = page.locator("[data-status]"), presets = page.locator("[data-scenario]");
    const click = action => page.locator(`[data-action="${action}"]`).click();
    await status.filter({ hasText: "v4-frontline-v1" }).waitFor();
    assert.equal(await presets.inputValue(), "frontline");
    assert.match(await status.textContent(), /繪製 52 人/);
    const canvas = page.locator("canvas");
    const signature = async () => canvas.evaluate(c => {
      const p = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      const pixels = new Set();
      let hash = 0;
      for (let i = 0; i < p.length; i += 44) {
        const value = (p[i] << 16) | (p[i + 1] << 8) | p[i + 2];
        pixels.add(value);
        hash = (Math.imul(hash, 31) + value) | 0;
      }
      return { count: pixels.size, hash };
    });
    const still = await signature();
    assert.ok(still.count > 5);
    await click("speed"); await click("speed");
    assert.equal(await page.locator('[data-action="speed"]').textContent(), "4×");
    await click("play");
    await status.filter({ hasNotText: /^0\.0 \/ / }).waitFor();
    await click("play");
    const paused = await status.textContent(), after = await signature();
    assert.notEqual(still.hash, after.hash);
    await page.waitForTimeout(250);
    assert.equal(await status.textContent(), paused);
    for (const [preset, count] of [["frontlineSupport", 94], ["frontlineLoss", 94], ["frontlineNarrow", 52], ["frontlineWide", 104]]) {
      await presets.selectOption(preset);
      await click("load");
      assert.match(await status.textContent(), new RegExp(`繪製 ${count} 人.*v4-frontline-v1`));
      assert.equal(await page.locator('[data-action="speed"]').textContent(), "1×");
      await click("tick");
    }
    await page.locator("[data-diagnostics] summary").click();
    await page.locator("[data-diagnostics] pre").filter({ hasText: "contactLine" }).waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    assert.equal(overflow, false);
    assert.deepEqual(errors, []);
    log(`V4.2 ${viewport.width}×${viewport.height}: direct frontline load, all five presets, draw counts, canvas movement, pause, reset and diagnostics passed`);
    await context.close();
  }
} finally {
  await browser.close();
}
