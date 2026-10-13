/* global process, console, window, document, localStorage, innerWidth, innerHeight */
import { chromium } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

const output = path.resolve("artifacts/rework/step-2");
const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
const saveKey = "tidefront.expedition.v3";
const sizes = [
  [390, 844],
  [430, 932],
  [768, 1024],
  [1024, 768],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [740, 390],
];
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel:
    process.env.PLAYWRIGHT_CHANNEL ??
    (process.platform === "win32" ? "msedge" : undefined),
});
const errors = [],
  viewports = [];
const stored = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), saveKey);
const diagnostics = (page) => page.evaluate(() => window.tidefrontDiagnostics);
async function checkViewport(page) {
  const bounds = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    bodyWidth: document.body.scrollWidth,
    bodyHeight: document.body.scrollHeight,
  }));
  assert.ok(
    bounds.bodyWidth <= bounds.width && bounds.bodyHeight <= bounds.height,
    JSON.stringify(bounds),
  );
  const canvas = page.locator("[data-battle-canvas]");
  const rect = await canvas.boundingBox();
  assert.ok(rect.y >= 0 && rect.y + rect.height <= bounds.height);
  const d = await diagnostics(page);
  assert.equal(d.audit.drawnSoldiers, d.audit.liveSoldiers);
  return { ...bounds, canvas: rect, drawn: d.audit.drawnSoldiers };
}
try {
  for (const [width, height] of sizes) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.goto(base);
    await page.locator('[data-action="begin"]').click();
    const before = await stored(page);
    const select = page.locator("[data-formation-choice]");
    for (const formation of ["shieldWall", "archerGuard", "standard"]) {
      await select.selectOption(formation);
      const current = await stored(page);
      assert.equal(current.version, 2);
      assert.equal(current.run.selectedFormation, formation);
      assert.deepEqual(current.run.roster, before.run.roster);
      assert.equal(current.run.gold, before.run.gold);
      assert.equal(
        (await diagnostics(page)).soldiers,
        before.run.roster.length + 32,
      );
    }
    await select.selectOption("shieldWall");
    await page.reload();
    await select.waitFor();
    assert.equal(await select.inputValue(), "shieldWall");
    await page.locator('[data-action="batch"][data-count="1"]').click();
    for (const kind of ["infantry", "spearman", "archer", "cavalry"])
      await page
        .locator(`[data-action="recruit"][data-kind="${kind}"]`)
        .click();
    assert.equal((await stored(page)).run.roster.length, 44);
    await page.locator('[data-action="tab"][data-tab="army"]').click();
    await page.locator('[data-action="tab"][data-tab="recruit"]').click();
    await page.locator('[data-action="fight"]').click({ trial: true });
    const result = await checkViewport(page);
    await page.screenshot({
      path: path.join(output, `formation-prep-${width}x${height}.png`),
    });
    await page.locator('[data-action="fight"]').click();
    await page.locator('[data-action="pause"]').click();
    assert.equal((await stored(page)).run.phase, "battle");
    assert.equal(await select.isDisabled(), true);
    await checkViewport(page);
    await page.screenshot({
      path: path.join(output, `formation-battle-${width}x${height}.png`),
    });
    const checkpoint = await stored(page);
    await page.reload();
    await page.locator('[data-action="fight"]').waitFor();
    assert.equal((await diagnostics(page)).screen, "preparation");
    assert.equal((await diagnostics(page)).selectedFormation, "shieldWall");
    // Reload recovers only in memory. It must not resettle or overwrite the interrupted save.
    assert.deepEqual(await stored(page), checkpoint);
    viewports.push({
      ...result,
      formationChoices: 3,
      restoredFormation: "shieldWall",
      recruitmentClicks: 4,
      tabsClickable: true,
      battleClickable: true,
      interruptedNoRewards: true,
    });
    console.log(
      `${width}x${height}: formation, persistence, controls and one-to-one verified`,
    );
    await context.close();
  }
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(base);
  await page.locator('[data-action="begin"]').click();
  const v1 = await stored(page);
  v1.version = 1;
  delete v1.run.selectedFormation;
  v1.run.phase = "battle";
  v1.run.roster[0].wounded = true;
  await page.evaluate(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    { key: saveKey, value: v1 },
  );
  await page.reload();
  await page.locator('[data-action="fight"]').waitFor();
  assert.equal((await diagnostics(page)).selectedFormation, "standard");
  assert.equal((await diagnostics(page)).screen, "preparation");
  assert.deepEqual(await stored(page), v1);
  await page.locator("[data-formation-choice]").selectOption("archerGuard");
  const v2 = await stored(page);
  assert.equal(v2.version, 2);
  assert.equal(v2.run.phase, "preparation");
  assert.equal(v2.run.gold, v1.run.gold);
  assert.deepEqual(v2.profile, v1.profile);
  assert.deepEqual(v2.run.roster, v1.run.roster);
  for (const raw of ['{"version":999}', '{"version":']) {
    await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), {
      key: saveKey,
      raw,
    });
    await page.reload();
    await page.locator('[data-action="begin"]').click();
    await page.locator("[data-formation-choice]").selectOption("shieldWall");
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), saveKey),
      raw,
    );
    assert.ok(await page.locator(".tf-warning").isVisible());
  }
  await context.close();
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(output, "contracts-browser.json"),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        viewports,
        v1Migration: true,
        unknownAndCorruptProtected: true,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}

// Reuse existing broad regressions without replacing the archived Step 1 evidence.
process.env.TIDEFRONT_URL = base;
process.env.TIDEFRONT_UI_OUTPUT = path.join(output, "campaign");
await import("./audit-expedition-ui.mjs");
process.env.TIDEFRONT_REWORK_OUTPUT = path.join(output, "trials");
await import("./audit-rework-step1.mjs");
const before = JSON.parse(
  await readFile("artifacts/rework/step-1/baseline.json", "utf8"),
);
const after = JSON.parse(
  await readFile(path.join(output, "trials/baseline.json"), "utf8"),
);
for (const row of after.rows) {
  const archived = before.rows.find((item) => item.id === row.id);
  for (const key of ["metrics", "result", "living", "hero", "tick"])
    assert.deepEqual(row[key], archived[key]);
}
console.log(
  "Step 2: all archived A/B/C metrics and browser replay match Step 1 exactly",
);
