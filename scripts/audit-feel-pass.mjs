/* global window, document, localStorage, Storage */
import { chromium } from "playwright";
import { writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import process from "node:process";
const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
const output =
  process.env.TIDEFRONT_FEEL_OUTPUT ?? "artifacts/feel-pass/round-1";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});
const rows = [],
  errors = [];
const snapshot = (page) => page.evaluate(() => window.tidefrontDiagnostics);
try {
  for (const hero of ["warrior", "ranger", "mage"]) {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 },
    });
    await context.addInitScript(() => {
      window.feelStorageCalls = 0;
      const denied = () => {
        window.feelStorageCalls++;
        throw new Error("Trial attempted Storage");
      };
      for (const name of ["localStorage", "sessionStorage"])
        Object.defineProperty(window, name, {
          configurable: true,
          get: denied,
        });
      for (const name of ["getItem", "setItem", "removeItem", "clear", "key"])
        Storage.prototype[name] = denied;
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`${base}?trial=menu&showcase=1&hero=${hero}`);
    await page.locator('[data-trial-action="choose"][data-id="A"]').click();
    await page.waitForFunction(
      () => window.tidefrontDiagnostics.audio.state === "running",
    );
    const initial = await snapshot(page);
    assert.equal(initial.audio.enabled, true);
    assert.ok(initial.audio.buffers >= 10);
    await page.locator('[data-trial-action="damage-numbers"]').click();
    assert.equal((await snapshot(page)).presentation.damageNumbers, true);
    await page.locator('[data-trial-action="speed"]').click();
    let cast = false;
    for (let i = 0; i < 120; i++) {
      await page.locator('[data-trial-action="skill"]').click();
      if ((await snapshot(page)).skills.casts > 0) {
        cast = true;
        break;
      }
      await page.waitForTimeout(120);
    }
    assert.ok(cast, `${hero} must cast from its real legal range`);
    if (process.env.TIDEFRONT_FEEL_SCREENSHOT === "1" && hero !== "ranger") {
      await page.locator('[data-trial-action="pause"]').click();
      await page.waitForTimeout(80);
      await page.screenshot({ path: `${output}/${hero}-telegraph.png` });
      await page.locator('[data-trial-action="pause"]').click();
    }
    await page.waitForFunction(
      () => window.tidefrontDiagnostics.skills.hits > 0,
      { timeout: 10000 },
    );
    await page.waitForFunction(() =>
      document
        .querySelector('[data-trial-bind="skill-result"]')
        ?.textContent.includes("！擊倒"),
    );
    const hit = await snapshot(page);
    assert.ok(hit.presentation.particles <= 600);
    assert.ok(hit.audio.voices <= 24);
    assert.equal(hit.audit.drawnSoldiers, hit.audit.liveSoldiers);
    const banner = await page
      .locator('[data-trial-bind="skill-result"]')
      .innerText();
    assert.match(banner, new RegExp(`擊倒 ${hit.skills.last.kills}`));
    await page.locator('[data-trial-action="pause"]').click();
    await page.waitForTimeout(100);
    const paused = await snapshot(page);
    assert.equal(paused.audio.voices, 0);
    await page.waitForTimeout(100);
    assert.equal((await snapshot(page)).tick, paused.tick);
    await page.locator('[data-trial-action="sound"]').click();
    assert.equal((await snapshot(page)).audio.enabled, false);
    await page.locator('[data-trial-action="replay"]').click();
    await page.waitForTimeout(150);
    const replay = await snapshot(page);
    assert.equal(replay.skills.casts, 0);
    assert.equal(replay.audio.voices, 0);
    assert.equal(await page.evaluate(() => window.feelStorageCalls), 0);
    rows.push({ hero, initial, hit, banner, paused, replay, storageCalls: 0 });
    await context.close();
  }
  const reduced = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const reducedPage = await reduced.newPage();
  reducedPage.on("pageerror", (e) => errors.push(String(e)));
  await reducedPage.goto(`${base}?trial=A&showcase=1&hero=mage`);
  await reducedPage.waitForFunction(() => Boolean(window.tidefrontDiagnostics));
  assert.equal((await snapshot(reducedPage)).presentation.reducedMotion, true);
  await reducedPage.locator('[data-trial-action="sound"]').click();
  await reducedPage.locator('[data-trial-action="speed"]').click();
  for (let i = 0; i < 100 && !(await snapshot(reducedPage)).skills.casts; i++) {
    await reducedPage.locator('[data-trial-action="skill"]').click();
    await reducedPage.waitForTimeout(120);
  }
  await reducedPage.waitForFunction(
    () => window.tidefrontDiagnostics.skills.hits > 0,
  );
  assert.equal(await reducedPage.locator(".tf-ready-pulse").count(), 0);
  await reduced.close();
  const persistent = await browser.newContext({
    viewport: { width: 1366, height: 768 },
  });
  const page = await persistent.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(base);
  await page.locator('[data-action="begin"]').click();
  await page.locator('[data-action="fight"]').click();
  await page.locator('[data-action="sound"]').click();
  await page.locator('[data-action="damage-numbers"]').click();
  const preferences = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("tidefront.presentation.v1")),
  );
  assert.deepEqual(preferences, {
    sound: false,
    shake: true,
    damageNumbers: true,
  });
  await page.reload();
  await page.locator('[data-action="fight"]').waitFor();
  await page.locator('[data-action="fight"]').click();
  const restored = await snapshot(page);
  assert.equal(restored.audio.enabled, false);
  assert.equal(restored.presentation.damageNumbers, true);
  await persistent.close();
  if (process.env.TIDEFRONT_FEEL_SCREENSHOT === "1") {
    const visual = await browser.newContext({
      viewport: { width: 1366, height: 768 },
    });
    const battlefield = await visual.newPage();
    battlefield.on("pageerror", (e) => errors.push(String(e)));
    await battlefield.goto(`${base}?lab=1000`);
    await battlefield.waitForFunction(
      () => window.tidefrontDiagnostics?.seconds >= 3,
    );
    await battlefield.locator('[data-action="pause"]').click();
    await battlefield.waitForTimeout(100);
    await battlefield.screenshot({
      path: `${output}/final-battle-desktop.png`,
    });
    await visual.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    `${output}/presentation-audit.json`,
    JSON.stringify(
      {
        rows,
        reducedMotion: true,
        preferences,
        preferencesRestored: true,
        errors,
      },
      null,
      2,
    ) + "\n",
  );
  process.stdout.write(
    "PASS: 3 real hero casts, bounded feedback, pause/replay, zero trial Storage, reduced motion, separate persisted preferences\n",
  );
} finally {
  await browser.close();
}
