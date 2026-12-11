/* global process, document */
import assert from "node:assert/strict";
import { log } from "node:console";
import { performance } from "node:perf_hooks";
import { chromium } from "playwright";

const quality = process.argv.includes("--quality");
const secondPass = process.argv.includes("--second-pass");
const phaseA = process.argv.includes("--phase-a");
const firstPreset = phaseA ? "experimentA" : secondPass ? "frontageA" : quality ? "qualityLine" : "frontline";
const url = process.env.IDLEARMY_URL ?? `http://127.0.0.1:5177/?version=4&sandbox=dev&preset=${firstPreset}`;
const rules = phaseA ? "v4-engagement-experiment-1" : secondPass ? "v4-frontline-v3" : quality ? "v4-frontline-v2" : "v4-frontline-v1";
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
    await status.filter({ hasText: rules }).waitFor();
    assert.equal(await presets.inputValue(), firstPreset);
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
    if (!quality && !secondPass && !phaseA) { await click("speed"); await click("speed"); }
    assert.equal(await page.locator('[data-action="speed"]').textContent(), quality || secondPass || phaseA ? "1×" : "4×");
    await click("play");
    await status.filter({ hasNotText: /^0\.0 \/ / }).waitFor();
    await click("play");
    const paused = await status.textContent(), after = await signature();
    assert.notEqual(still.hash, after.hash);
    await page.waitForTimeout(250);
    assert.equal(await status.textContent(), paused);
    if (secondPass || phaseA) {
      assert.match(await status.textContent(), /Git [a-f0-9]{40}/);
      const debug = page.locator("[data-diagnostics] summary");
      const overlay = page.locator('[data-action="overlay"]');
      const needsDebug = !await overlay.isVisible();
      if (needsDebug) await debug.click();
      await click("overlay");
      assert.equal(await overlay.getAttribute("aria-pressed"), "true");
      assert.equal(await page.locator("[data-frontline-legend]").isVisible(), true);
      await click("overlay");
      assert.equal(await page.locator("[data-frontline-legend]").isVisible(), false);
      if (needsDebug) await debug.click();
    }
    const fixtures = phaseA ? [["experimentA", 52], ["experimentB", 63], ["experimentC", 79], ["experimentD", 52],
      ["experimentAv3", 52], ["experimentBv3", 63], ["experimentCv3", 79], ["experimentDv3", 52]] :
      secondPass ? [["frontageAv2", 52], ["frontageB", 52], ["frontageC", 68],
      ["frontageD", 131], ["frontageE", 48], ["frontageF", 68], ["frontageG", 52], ["frontageH", 89]] :
      quality ? [["qualityOpen", 52], ["qualityLane", 52], ["qualityPikes", 48],
      ["qualityDeep", 63], ["qualityLoss", 94], ["qualityMulti", 85]] :
      [["frontlineSupport", 94], ["frontlineLoss", 94], ["frontlineNarrow", 52], ["frontlineWide", 104]];
    for (const [preset, count] of fixtures) {
      await presets.selectOption(preset);
      await click("load");
      const fixtureRules = phaseA && preset.endsWith("v3") ? "v4-frontline-v3" :
        secondPass && preset.endsWith("v2") ? "v4-frontline-v2" : rules;
      assert.match(await status.textContent(), new RegExp(`繪製 ${count} 人.*${fixtureRules}`));
      assert.equal(await page.locator('[data-action="speed"]').textContent(), "1×");
      if (phaseA && !preset.endsWith("v3")) {
        const start = performance.now();
        const before = await signature();
        await click("play");
        await page.waitForFunction(() => Number.parseFloat(document.querySelector("[data-status]").textContent) >= 6,
          null, { timeout: 16000 });
        await click("play");
        const played = Number.parseFloat(await status.textContent());
        assert.notEqual(before.hash, (await signature()).hash);
        log(`${viewport.width}×${viewport.height} ${preset}: 1× simulation ${played}s / ${((performance.now() - start) / 1000).toFixed(2)}s wall including clicks/readback`);
      } else await click("tick");
      if (quality && preset === "qualityPikes") {
        await click("play");
        await page.waitForFunction(() => Number.parseFloat(document.querySelector("[data-status]").textContent) >= 9,
          null, { timeout: 18000 });
        await click("play");
        await click("load");
        assert.match(await status.textContent(), /^0\.0 \/ /);
      }
    }
    await page.locator("[data-diagnostics] summary").click();
    await page.locator("[data-diagnostics] pre").filter({ hasText: "contactLine" }).waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    assert.equal(overflow, false);
    assert.deepEqual(errors, []);
    log(`${rules} ${viewport.width}×${viewport.height}: ${phaseA ? fixtures.length : fixtures.length + 1} presets, ${quality || secondPass || phaseA ? "1×" : "4×"} playback, draw counts, canvas movement, pause, reset and diagnostics passed`);
    await context.close();
  }
} finally {
  await browser.close();
}
