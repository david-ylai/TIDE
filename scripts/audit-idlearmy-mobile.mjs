/* global process, document */
import assert from "node:assert/strict";
import { log } from "node:console";
import { URL } from "node:url";
import { chromium } from "playwright";

const url = process.env.IDLEARMY_URL ?? "http://127.0.0.1:5177/?version=4";
const expectedCommit = process.env.IDLEARMY_EXPECTED_SHA;
const latest = "v4-engagement-regiment-tactics-1", baseline = "v4-engagement-contact-wrap-1";
const cases = [
  ["A", "單方陣對戰", 52],
  ["E", "25 強兵對 75 弱兵", 104],
  ["reinforce", "多方陣突破及支援", 118],
  ["layout", "不同布陣對照", 126],
  ["narrow", "狹窄地形", 84],
];
const browser = await chromium.launch({ headless: true, channel: process.platform === "win32" ? "msedge" : undefined });
try {
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 568, height: 320 }]) {
    const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const failures = [];
    const resources = new Set();
    page.on("pageerror", error => failures.push(error.message));
    page.on("requestfailed", request => failures.push(`${request.url()}: ${request.failure()?.errorText}`));
    page.on("response", response => {
      if (!["script", "stylesheet", "font", "image"].includes(response.request().resourceType())) return;
      if (!response.ok() && response.status() !== 304) failures.push(`${response.url()}: ${response.status()}`);
      resources.add(response.request().resourceType());
    });
    assert.ok((await page.goto(url))?.ok());
    const status = page.locator("[data-status]");
    const selector = page.locator("[data-scenario]");
    const action = name => page.locator(`[data-action="${name}"]`);
    await status.filter({ hasText: latest }).waitFor();
    assert.equal(await status.getAttribute("data-configuration"), "prototype-v42-regiment-tactics-1");
    assert.equal(await selector.inputValue(), "A");
    assert.deepEqual(await selector.locator("option").allTextContents(), cases.map(c => c[1]));
    assert.equal(await action("rule-latest").getAttribute("aria-pressed"), "true");
    assert.equal(await action("rule-baseline").getAttribute("aria-pressed"), "false");
    assert.equal(await action("cadence").getAttribute("aria-pressed"), "false");
    assert.equal(await action("speed").textContent(), "1×");
    for (const actionName of ["tick", "finish", "officer", "replay"]) assert.equal(await action(actionName).count(), 0);
    assert.match(await status.textContent(), /Git [a-f0-9]{40}/);
    if (expectedCommit) assert.ok((await status.textContent()).includes(expectedCommit));
    assert.equal(await page.locator("[data-diagnostics]").getAttribute("open"), null);
    await page.locator("canvas").waitFor();
    const stage = await page.locator("canvas").boundingBox();
    assert.ok(stage.height >= Math.min(120, viewport.height * .45), JSON.stringify({ viewport, stage }));
    const nonblank = await page.locator("canvas").evaluate(canvas => {
      const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      const colors = new Set();
      for (let offset = 0; offset < data.length && colors.size < 12; offset += 92)
        colors.add(data.slice(offset, offset + 3).join());
      return colors.size >= 12;
    });
    assert.ok(nonblank);
    for (const control of [selector, action("rule-latest"), action("rule-baseline"), action("cadence"), action("play"), action("speed"), action("load")]) {
      const bounds = await control.boundingBox();
      assert.ok(bounds.width >= 44 && bounds.height >= 44);
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= viewport.width + 1 &&
        bounds.y >= 0 && bounds.y + bounds.height <= viewport.height + 1);
    }
    await action("speed").tap();
    assert.equal(await action("speed").textContent(), "2×");
    await action("speed").tap();
    assert.equal(await action("speed").textContent(), "4×");
    await action("play").tap();
    await page.waitForFunction(() => parseFloat(document.querySelector("[data-status]").textContent) >= 4);
    await action("rule-baseline").tap();
    assert.ok((await status.textContent()).includes(baseline));
    assert.ok(parseFloat(await status.textContent()) < 2);
    assert.equal(await action("speed").textContent(), "1×");
    assert.equal(await action("play").textContent(), "暫停");
    await action("play").tap();
    const paused = await status.textContent();
    await page.waitForTimeout(280);
    assert.equal(await status.textContent(), paused);
    await action("load").tap();
    assert.match(await status.textContent(), /^0\.0 \/ /);
    assert.equal(await action("speed").textContent(), "1×");

    for (const [key, , count] of cases) {
      await selector.selectOption(key);
      assert.equal(await page.locator("[data-review-layout]").isVisible(), key === "layout");
      if (key === "layout") {
        const deployment = page.locator("[data-review-layout]");
        assert.equal(await deployment.locator("option").count(), 4);
        await deployment.selectOption("wings");
        assert.equal(await deployment.inputValue(), "wings");
      }
      for (const [version, rules] of [["latest", latest], ["baseline", baseline]]) {
        await action(`rule-${version}`).tap();
        const text = await status.textContent();
        assert.ok(text.includes(rules) && text.includes(`繪製 ${count} 人`));
        assert.equal(await selector.inputValue(), key);
        assert.match(text, /^0\.0 \/ /);
        const normal = await status.getAttribute("data-configuration");
        await action("cadence").tap();
        assert.equal(await status.getAttribute("data-configuration"), normal + "-fast");
        assert.equal(await action("cadence").getAttribute("aria-pressed"), "true");
        assert.equal(await action("speed").textContent(), "1×");
        await action("cadence").tap();
        assert.equal(await status.getAttribute("data-configuration"), normal);
        if (key === "layout") assert.equal(await page.locator("[data-review-layout]").inputValue(), "wings");
      }
    }
    if (viewport.width === 390) {
      await selector.selectOption("E");
      await action("rule-latest").tap();
      assert.equal(await action("speed").textContent(), "1×");
      const canvas = page.locator("canvas");
      const signature = () => canvas.evaluate(node => {
        const bytes = node.getContext("2d").getImageData(0, 0, node.width, node.height).data;
        let hash = 0;
        for (let index = 0; index < bytes.length; index += 92) hash = (hash * 33 + bytes[index]) | 0;
        return hash;
      });
      const still = await signature();
      await action("play").tap();
      await page.waitForFunction(() => parseFloat(document.querySelector("[data-status]").textContent) >= 8, null, { timeout: 20000 });
      assert.equal(await action("speed").textContent(), "1×");
      assert.notEqual(await signature(), still);
      await action("play").tap();
      log("E: continuous 1× battle advanced at least 8s and changed the canvas");
    }
    await page.locator("[data-diagnostics] summary").tap();
    await action("overlay").tap();
    assert.equal(await action("overlay").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("[data-frontline-legend]").isVisible(), true);
    assert.equal(await page.evaluate(() =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth), false);
    assert.ok(resources.has("script"));
    if (expectedCommit) assert.ok(resources.has("stylesheet"), "production stylesheet was not requested");
    assert.deepEqual(failures, []);
    const oldLink = new URL(url);
    oldLink.searchParams.set("preset", "frontageB");
    await page.goto(oldLink.href);
    await status.filter({ hasText: latest }).waitFor();
    assert.equal(await selector.inputValue(), "A");
    assert.equal(await selector.locator("option").count(), cases.length);
    log(`${viewport.width}×${viewport.height}: canvas ${Math.round(stage.width)}×${Math.round(stage.height)}, five cases, separate rule/cadence switching and touch controls passed`);
    await context.close();
  }
} finally {
  await browser.close();
}
