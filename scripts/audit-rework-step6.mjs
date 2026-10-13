/* global process, console, window, document, localStorage, innerWidth, innerHeight */
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
const output = path.resolve("artifacts/rework/step-6/browser");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});
const errors = [],
  rows = [];
const key = "tidefront.expedition.v3";
async function fit(page) {
  const result = await page.evaluate(() => {
    const canvas = document.querySelector("[data-battle-canvas]");
    return {
      w: innerWidth,
      h: innerHeight,
      bodyW: document.body.scrollWidth,
      bodyH: document.body.scrollHeight,
      drawn: Number(canvas.dataset.drawn),
      live: Number(canvas.dataset.live),
    };
  });
  assert.ok(
    result.bodyW <= result.w && result.bodyH <= result.h,
    JSON.stringify(result),
  );
  assert.equal(result.drawn, result.live);
  return result;
}
try {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(base);
  await page.locator('[data-action="begin"]').click();
  await page.locator('[data-action="fight"]').click();
  await page.locator('[data-action="speed"]').click();
  await page.locator('[data-action="speed"]').click();
  for (
    let i = 0;
    i < 100 && !(await page.locator('[data-action="next"]').count());
    i++
  ) {
    const skill = page.locator('[data-action="skill"]');
    if (await skill.count()) await skill.click();
    await page.waitForTimeout(400);
  }
  await page.waitForSelector('[data-action="next"]');
  await page.screenshot({ path: path.join(output, "natural-victory.png") });
  const gold = Number(await page.locator('[data-bind="gold"]').innerText());
  await page.locator('[data-action="next"]').click();
  await page.waitForSelector('[data-action="reward"]');
  const offer = await page.evaluate(
    () => window.tidefrontDiagnostics.pendingOffer,
  );
  const raw = await page.evaluate((key) => localStorage.getItem(key), key);
  await context.close();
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
    const c = await browser.newContext({ viewport: { width, height } });
    await c.addInitScript(
      ({ key, raw }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, raw);
      },
      { key, raw },
    );
    const p = await c.newPage();
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.goto(base);
    await p.waitForSelector('[data-action="reward"]');
    assert.equal(await p.locator('[data-action="reward"]').count(), 3);
    assert.deepEqual(
      await p.evaluate(() => window.tidefrontDiagnostics.pendingOffer),
      offer,
    );
    await fit(p);
    for (let i = 0; i < 3; i++)
      await p.locator('[data-action="reward"]').nth(i).click({ trial: true });
    await p.locator("[data-reward-card]").first().scrollIntoViewIfNeeded();
    await p.screenshot({
      path: path.join(output, `reward-${width}x${height}.png`),
    });
    const chosen = offer.candidates[rows.length % 3];
    await p.locator(`[data-action="reward"][data-upgrade="${chosen}"]`).click();
    await p.waitForSelector('[data-action="fight"]');
    assert.equal(
      Number(await p.locator('[data-bind="gold"]').innerText()),
      gold,
    );
    const state = await p.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      key,
    );
    assert.equal(state.run.stage, 1);
    assert.equal(state.run.rewardHistory.length, 1);
    assert.equal(state.run.runUpgrades[chosen], 1);
    await p.locator('[data-action="tab"][data-tab="abilities"]').click();
    await p.locator(`[data-owned-upgrade="${chosen}"]`).waitFor();
    await p.locator('[data-action="fight"]').click({ trial: true });
    await p.screenshot({
      path: path.join(output, `abilities-${width}x${height}.png`),
    });
    await p.locator('[data-action="tab"][data-tab="recruit"]').click();
    await p
      .locator('[data-action="recruit"][data-kind="archer"]')
      .click({ trial: true });
    await p.locator('[data-action="fight"]').click();
    await p.locator('[data-action="pause"]').click();
    await p.screenshot({
      path: path.join(output, `battle-${width}x${height}.png`),
    });
    rows.push({
      width,
      height,
      chosen,
      goldUnchanged: true,
      threeRewardsClickable: true,
      abilityTabClickable: true,
      startBattleClickable: true,
      ...(await fit(p)),
    });
    await c.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(output, "audit.json"),
    JSON.stringify({ offer, gold, rows, errors }, null, 2),
  );
  console.log(JSON.stringify({ offer, rows, errors }));
} finally {
  await browser.close();
}
