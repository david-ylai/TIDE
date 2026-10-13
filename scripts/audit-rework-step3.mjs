/* global process, console, window, document, localStorage, innerWidth, innerHeight */
import { chromium } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

const output = path.resolve(
  process.env.TIDEFRONT_MARCH_OUTPUT ?? "artifacts/rework/step-3",
);
const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
const key = "tidefront.expedition.v3";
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
  rows = [];
const diagnostics = (page) => page.evaluate(() => window.tidefrontDiagnostics);
const stored = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
async function layout(page) {
  const bounds = await page.evaluate(() => {
    const canvas = document.querySelector("[data-battle-canvas]");
    const box = canvas.getBoundingClientRect();
    const data = canvas
      .getContext("2d")
      .getImageData(0, 0, canvas.width, canvas.height).data;
    const colors = new Set();
    for (let i = 0; i < data.length; i += 400)
      colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    return {
      width: innerWidth,
      height: innerHeight,
      scrollWidth: document.body.scrollWidth,
      scrollHeight: document.body.scrollHeight,
      top: box.top,
      bottom: box.bottom,
      colors: colors.size,
    };
  });
  assert.ok(
    bounds.scrollWidth <= bounds.width && bounds.scrollHeight <= bounds.height,
    JSON.stringify(bounds),
  );
  assert.ok(bounds.top >= 0 && bounds.bottom <= bounds.height);
  assert.ok(bounds.colors > 12);
  const d = await diagnostics(page);
  assert.equal(d.audit.drawnSoldiers, d.audit.liveSoldiers);
  return bounds;
}
try {
  for (const [width, height] of sizes) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(base);
    await page.locator('[data-action="begin"]').click();
    const roster = (await stored(page)).run.roster;
    for (const id of ["standard", "shieldWall", "archerGuard"]) {
      await page.locator("[data-formation-choice]").selectOption(id);
      assert.deepEqual((await stored(page)).run.roster, roster);
      await layout(page);
      if (width === 1366)
        await page.screenshot({ path: path.join(output, `prep-${id}.png`) });
    }
    await page.locator('[data-action="batch"][data-count="1"]').click();
    for (const kind of ["infantry", "spearman", "archer", "cavalry"])
      await page
        .locator(`[data-action="recruit"][data-kind="${kind}"]`)
        .click();
    await page.locator('[data-action="tab"][data-tab="army"]').click();
    await page.locator('[data-action="tab"][data-tab="recruit"]').click();
    await page.locator('[data-action="fight"]').click();
    await page.locator('[data-action="pause"]').click();
    const gold = (await stored(page)).run.gold;
    for (const id of ["shieldWall", "standard", "archerGuard"]) {
      const before = await diagnostics(page);
      await page.locator("[data-formation-choice]").selectOption(id);
      const after = await diagnostics(page);
      assert.equal(after.sessionId, before.sessionId);
      assert.equal(after.seconds, before.seconds);
      assert.deepEqual(after.positions, before.positions);
      assert.equal(after.selectedFormation, id);
      assert.equal((await stored(page)).run.gold, gold);
      await layout(page);
    }
    await page.screenshot({
      path: path.join(output, `battle-${width}x${height}.png`),
    });
    await page.locator('[data-action="pause"]').click();
    await page.waitForFunction(
      () => window.tidefrontDiagnostics.seconds >= 2.5,
    );
    const before = await diagnostics(page);
    await page.locator("[data-formation-choice]").selectOption("shieldWall");
    assert.equal((await diagnostics(page)).sessionId, before.sessionId);
    await page.waitForFunction(
      () => window.tidefrontDiagnostics.seconds >= 3.5,
    );
    await page.locator('[data-action="pause"]').click();
    const after = await diagnostics(page);
    assert.equal(after.selectedFormation, "shieldWall");
    assert.equal(after.soldiers, before.soldiers);
    assert.ok(after.seconds > before.seconds);
    await layout(page);
    if (width === 1366)
      await page.screenshot({
        path: path.join(output, "live-reformation.png"),
      });
    const checkpoint = await stored(page);
    await page.reload();
    await page.locator('[data-action="fight"]').waitFor();
    assert.equal((await diagnostics(page)).screen, "preparation");
    assert.equal((await diagnostics(page)).selectedFormation, "shieldWall");
    assert.deepEqual(await stored(page), checkpoint);
    rows.push({
      width,
      height,
      noBodyScroll: true,
      prepFormationChoices: 3,
      liveFormationChoices: 3,
      noTeleportOrReset: true,
      buttonsClickable: true,
      reloadNoRewards: true,
    });
    console.log(
      `${width}x${height}: live formation, controls, pixels and one-to-one verified`,
    );
    await context.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(output, "formation-browser.json"),
    JSON.stringify({ rows, errors }, null, 2),
  );
} finally {
  await browser.close();
}

process.env.TIDEFRONT_URL = base;
process.env.TIDEFRONT_UI_OUTPUT = path.join(output, "campaign");
await import("./audit-expedition-ui.mjs");
process.env.TIDEFRONT_REWORK_OUTPUT = path.join(output, "trials");
await import("./audit-rework-step1.mjs");
const old = JSON.parse(
  await readFile("artifacts/rework/step-1/baseline.json", "utf8"),
);
const current = JSON.parse(
  await readFile(path.join(output, "trials/baseline.json"), "utf8"),
);
const comparison = current.rows.map((row) => {
  const previous = old.rows.find(
    (r) => r.options.trialId === row.options.trialId,
  );
  assert.deepEqual(row.options, previous.options);
  assert.equal(row.metrics.peakLiveSoldiers, previous.metrics.peakLiveSoldiers);
  return {
    trial: row.options.trialId,
    previous: {
      result: previous.result.reason,
      seconds: previous.metrics.durationSeconds,
      gaps: previous.metrics.gaps.medianSeconds,
      reversalRate: previous.metrics.reversalRate,
      hash: previous.metrics.damageTraceHash,
    },
    current: {
      result: row.result.reason,
      seconds: row.metrics.durationSeconds,
      gaps: row.metrics.gaps.medianSeconds,
      reversalRate: row.metrics.reversalRate,
      hash: row.metrics.damageTraceHash,
    },
  };
});
await writeFile(
  path.join(output, "baseline-comparison.json"),
  JSON.stringify(comparison, null, 2),
);
console.log(JSON.stringify(comparison, null, 2));
