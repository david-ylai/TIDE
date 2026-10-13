/* global process, console, document, window, localStorage, innerWidth, innerHeight, getComputedStyle */
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { chromium } = require(process.argv[2] || "playwright");
const output = path.resolve(process.env.TIDEFRONT_UI_OUTPUT ?? "artifacts/v3");
const baseURL = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:5174/";
const capture = (page, options) =>
  process.env.TIDEFRONT_CAPTURE_MEDIA === "0"
    ? Promise.resolve()
    : page.screenshot(options);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel:
    process.env.PLAYWRIGHT_CHANNEL ??
    (process.platform === "win32" ? "msedge" : undefined),
});
const rows = [],
  errors = [];
async function checkViewport(page) {
  const metrics = await page.evaluate(() => {
    const canvas = document.querySelector("[data-battle-canvas]");
    const rect = canvas.getBoundingClientRect(),
      parent = canvas.parentElement.getBoundingClientRect();
    const fit = Math.min(
      rect.width / canvas.width,
      rect.height / canvas.height,
    );
    const styles = getComputedStyle(canvas);
    const pixels = canvas
      .getContext("2d")
      .getImageData(0, 0, canvas.width, canvas.height).data;
    const colors = new Set();
    for (let i = 0; i < pixels.length; i += 400)
      colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
    return {
      bodyW: document.body.scrollWidth,
      bodyH: document.body.scrollHeight,
      viewportW: innerWidth,
      viewportH: innerHeight,
      objectFit: styles.objectFit,
      pixelColors: colors.size,
      drawn: Number(canvas.dataset.drawn),
      live: Number(canvas.dataset.live),
      field: { width: canvas.width * fit, height: canvas.height * fit },
      parent: { top: parent.top, bottom: parent.bottom },
    };
  });
  assert.ok(
    metrics.bodyW <= metrics.viewportW && metrics.bodyH <= metrics.viewportH,
    JSON.stringify(metrics),
  );
  assert.equal(metrics.objectFit, "contain");
  assert.equal(metrics.drawn, metrics.live);
  assert.ok(metrics.pixelColors > 12, JSON.stringify(metrics));
  assert.ok(
    metrics.parent.top >= 0 && metrics.parent.bottom <= metrics.viewportH,
  );
  return metrics;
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
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.goto(baseURL);
    await page.waitForSelector('[data-action="begin"]');
    await page.locator('[data-action="hero"][data-kind="mage"]').click();
    await page.locator('[data-action="hero"][data-kind="warrior"]').click();
    await capture(page, {
      path: path.join(output, `select-${width}x${height}.png`),
    });
    await checkViewport(page);
    await page.locator('[data-action="begin"]').click();
    await page.locator('[data-action="batch"][data-count="1"]').click();
    for (const kind of ["infantry", "spearman", "archer", "cavalry"])
      await page
        .locator(`[data-action="recruit"][data-kind="${kind}"]`)
        .click();
    assert.equal(await page.locator('[data-bind="army"]').innerText(), "44");
    await page.locator('[data-action="tab"][data-tab="army"]').click();
    await page.locator('[data-action="tab"][data-tab="recruit"]').click();
    const metrics = await checkViewport(page);
    await capture(page, {
      path: path.join(output, `prep-${width}x${height}.png`),
    });
    await page.locator('[data-action="fight"]').click();
    await page.locator('[data-action="pause"]').click();
    assert.equal(await page.locator('[data-bind="pause"]').innerText(), "繼續");
    const pausedAt = await page.evaluate(
      () => window.tidefrontDiagnostics.seconds,
    );
    for (const speed of [2, 4, 1, 2, 4]) {
      await page.locator('[data-action="speed"]').click();
      assert.equal(
        await page.locator('[data-bind="speed"]').innerText(),
        `${speed}×`,
      );
    }
    assert.equal(
      await page.evaluate(() => window.tidefrontDiagnostics.seconds),
      pausedAt,
    );
    await capture(page, {
      path: path.join(output, `battle-${width}x${height}.png`),
    });
    await checkViewport(page);
    rows.push({
      width,
      height,
      ...metrics,
      recruitmentClicks: 4,
      tabsClickable: true,
      battleClickable: true,
      speedCycleClickable: true,
    });
    await context.close();
  }
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(baseURL);
  await page.locator('[data-action="begin"]').click();
  await page.locator('[data-action="fight"]').click();
  await page.locator('[data-action="speed"]').click();
  let localWarriorSkill = false;
  for (let attempt = 0; attempt < 24; attempt++) {
    await page.waitForTimeout(250);
    await page.locator('[data-action="skill"]').click();
    if (
      (await page.locator('[data-bind="skill-cooldown"]').innerText()) !==
      "就緒"
    ) {
      localWarriorSkill = true;
      await page.locator('[data-action="pause"]').click();
      await capture(page, {
        path: path.join(output, "warrior-local-skill.png"),
      });
      await page.locator('[data-action="pause"]').click();
      break;
    }
  }
  assert.ok(
    localWarriorSkill,
    "Warrior must be able to cast after the army approaches melee range",
  );
  await page.waitForSelector('[data-action="next"]', { timeout: 45000 });
  await capture(page, { path: path.join(output, "victory.png") });
  await page.locator('[data-action="next"]').click();
  await page.waitForSelector('[data-action="reward"]');
  assert.equal(await page.locator('[data-action="reward"]').count(), 3);
  const persistedOffer = await page.evaluate(
    () => window.tidefrontDiagnostics.pendingOffer,
  );
  await capture(page, { path: path.join(output, "reward.png") });
  await page.reload();
  await page.waitForSelector('[data-action="reward"]');
  assert.deepEqual(
    await page.evaluate(() => window.tidefrontDiagnostics.pendingOffer),
    persistedOffer,
  );
  await page.locator('[data-action="reward"]').first().click();
  await page.reload();
  await page.waitForSelector('[data-action="fight"]');
  assert.match(await page.locator(".tf-hud-stage").innerText(), /2 \/ 15/);
  await page.locator('[data-action="recruit"][data-kind="infantry"]').click();
  await page.locator('[data-action="recruit"][data-kind="archer"]').click();
  await page.locator('[data-action="fight"]').click();
  await page.locator('[data-action="speed"]').click();
  await page.locator('[data-action="skill"]').click();
  await page.waitForSelector('[data-action="next"]', { timeout: 45000 });
  await page.locator('[data-action="next"]').click();
  await page.waitForSelector('[data-action="reward"]');
  await page.locator('[data-action="reward"]').first().click();
  page.on("dialog", (dialog) => dialog.accept());
  await page.locator('[data-action="retire"]').click();
  await page.locator('[data-action="meta"]').click();
  await capture(page, { path: path.join(output, "meta.png") });
  await page
    .locator('[data-action="meta-upgrade"][data-key="vitality"]')
    .click();
  const profile = await page.evaluate(
    () => JSON.parse(localStorage.getItem("tidefront.expedition.v3")).profile,
  );
  assert.equal(profile.upgrades.vitality, 1);
  assert.equal(profile.points, 0);
  await page.locator('[data-action="new-expedition"]').click();
  await page.locator('[data-action="begin"]').waitFor();
  await page.goto(`${baseURL}?lab=1000`);
  await page.waitForSelector('[data-action="skill"]');
  await page.waitForFunction(() => window.tidefrontDiagnostics?.seconds >= 10, {
    timeout: 45000,
  });
  const diagnostics = await page.evaluate(() => window.tidefrontDiagnostics);
  await checkViewport(page);
  await capture(page, { path: path.join(output, "1000-vs-1000.png") });
  assert.equal(diagnostics.soldiers, 2000);
  assert.equal(diagnostics.audit.drawnSoldiers, diagnostics.audit.liveSoldiers);
  await page.locator('[data-action="speed"]').click();
  await page.locator('[data-action="speed"]').click();
  const speedStart = await page.evaluate(
    () => window.tidefrontDiagnostics.seconds,
  );
  const wallStart = Date.now();
  await page.waitForTimeout(3000);
  const fastDiagnostics = await page.evaluate(
    () => window.tidefrontDiagnostics,
  );
  const effectiveSpeed =
    (fastDiagnostics.seconds - speedStart) / ((Date.now() - wallStart) / 1000);
  assert.equal(fastDiagnostics.speed, 4);
  assert.ok(fastDiagnostics.seconds > speedStart, "4x must keep simulating");
  await page.locator('[data-action="pause"]').click();
  await capture(page, { path: path.join(output, "1000-vs-1000-4x.png") });
  await page.goto(`${baseURL}?version=2`);
  await page.waitForTimeout(1500);
  assert.ok(!(await page.locator("body").innerText()).includes("遊戲啟動失敗"));
  assert.equal(errors.length, 0, errors.join("\n"));
  await writeFile(
    path.join(output, "browser-audit.json"),
    JSON.stringify(
      {
        rows,
        diagnostics,
        fastDiagnostics,
        effectiveSpeed,
        errors,
        lifecycle:
          "recruit -> fight -> victory -> next -> reload -> second victory -> retire -> meta upgrade -> new run",
        legacyBoot: true,
        localWarriorSkill,
      },
      null,
      2,
    ),
  );
  console.info(
    JSON.stringify(
      { sizes: rows.length, diagnostics, errors, output },
      null,
      2,
    ),
  );
  await context.close();
} finally {
  await browser.close();
}
