/* global process, console, document, window, localStorage, innerWidth, innerHeight */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
const url = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:5175/";
const boardOnly = process.argv.includes("--board-only");
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});
const rows = [],
  errors = [];
async function layout(page) {
  return page.evaluate(() => ({
    bodyW: document.body.scrollWidth,
    bodyH: document.body.scrollHeight,
    width: innerWidth,
    height: innerHeight,
  }));
}
async function fits(page) {
  const m = await layout(page);
  assert.ok(m.bodyW <= m.width && m.bodyH <= m.height, JSON.stringify(m));
  return m;
}
async function wing(page, slot) {
  const control = page.locator(
    `[data-action="board-wing"][data-wing="${slot % 10 < 5 ? "left" : "right"}"]`,
  );
  if (await control.isVisible()) await control.click();
}
async function reachable(locator) {
  await locator.scrollIntoViewIfNeeded();
  assert.ok(await locator.isEnabled());
  assert.ok(
    await locator.evaluate((el) => {
      const r = el.getBoundingClientRect(),
        x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      return (
        x >= 0 &&
        y >= 0 &&
        x < innerWidth &&
        y < innerHeight &&
        el.contains(document.elementFromPoint(x, y))
      );
    }),
  );
}
try {
  for (const [width, height] of boardOnly
    ? []
    : [
        [390, 844],
        [430, 932],
        [768, 1024],
        [1024, 768],
        [1366, 768],
        [1440, 900],
        [1920, 1080],
        [740, 390],
      ]) {
    const context = await browser.newContext({
        viewport: { width, height },
        hasTouch: width < 768,
      }),
      page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("dialog", (d) => d.accept());
    await page.goto(url);
    await page.locator('[data-action="begin"]').click();
    await reachable(page.locator('[data-action="fight"]'));
    assert.equal(await page.locator('[data-action="tab"]').count(), 0);
    assert.equal(await page.locator("[data-board-slot]").count(), 50);
    assert.equal(await page.locator('[data-action="regiment-add"]').count(), 3);
    assert.equal(
      await page
        .locator("[data-battle-canvas]")
        .evaluate((c) => Number(c.dataset.drawn ?? 0)),
      0,
    );
    await page
      .locator('[data-action="regiment-buy"][data-kind="infantry"]')
      .click();
    assert.equal(await page.locator('[data-bind="army"]').innerText(), "50");
    await page.locator('[data-action="regiment-sell"]').click();
    assert.equal(await page.locator('[data-bind="army"]').innerText(), "40");
    await wing(page, 4);
    await page
      .locator('[data-action="regiment-add"][data-regiment="regiment-0"]')
      .click();
    assert.equal(await page.locator('[data-bind="army"]').innerText(), "45");
    await wing(page, 6);
    await page.locator('[data-action="regiment-slot"][data-slot="6"]').click();
    assert.ok(
      await page
        .locator('[data-board-slot="6"] [data-regiment="regiment-0"]')
        .count(),
    );
    // Clear the selection, then use two taps to swap with a different occupied cell.
    for (const slot of [6, 6, 5]) {
      await wing(page, slot);
      const cell = page.locator(
        `[data-action="regiment-slot"][data-slot="${slot}"]`,
      );
      if (width < 768) await cell.tap();
      else await cell.click();
    }
    assert.ok(
      await page
        .locator('[data-board-slot="5"] [data-regiment="regiment-0"]')
        .count(),
    );
    if (width >= 1200) {
      await page
        .locator('[data-regiment-drag="regiment-0"]')
        .dragTo(page.locator('[data-action="regiment-slot"][data-slot="4"]'));
      assert.ok(
        await page
          .locator('[data-board-slot="4"] [data-regiment="regiment-0"]')
          .count(),
      );
    }
    await page.reload();
    assert.equal(await page.locator('[data-bind="army"]').innerText(), "45");
    assert.ok(await page.locator('[data-action="fight"]').isVisible());
    const board = await page
      .locator("[data-regiment-board]")
      .evaluate((el) => ({ width: el.clientWidth, scroll: el.scrollWidth }));
    assert.ok(board.scroll <= board.width);
    const metrics = await fits(page);
    await page.locator('[data-action="fight"]').click();
    await page.waitForFunction(() => window.tidefrontDiagnostics.seconds > 1);
    await page.locator('[data-action="pause"]').click();
    await fits(page);
    const rendered = await page.evaluate(() => {
      const c = document.querySelector("[data-battle-canvas]"),
        d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data,
        s = new Set();
      for (let i = 0; i < d.length; i += 400)
        s.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
      return { drawn: +c.dataset.drawn, live: +c.dataset.live, colors: s.size };
    });
    assert.equal(rendered.drawn, rendered.live);
    assert.ok(rendered.live > 0 && rendered.colors > 12);
    rows.push({
      ...metrics,
      ...rendered,
      board: true,
      buySellAddFive: true,
      tapSwap: true,
      drag: width >= 1200,
    });
    console.info(JSON.stringify(rows.at(-1)));
    await context.close();
  }
  // Real first battle and persisted reward -> map -> preparation, without settlement injection.
  for (const width of boardOnly ? [] : [1366, 390]) {
    const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 768 },
      }),
      page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(url);
    await page.locator('[data-action="hero"][data-kind="mage"]').click();
    await page.locator('[data-action="begin"]').click();
    await page
      .locator('[data-action="regiment-add"][data-regiment="regiment-0"]')
      .click();
    await page.locator('[data-action="fight"]').click();
    await page.locator('[data-action="speed"]').click();
    await page.locator('[data-action="speed"]').click();
    for (let i = 0; i < 140; i++) {
      if (await page.locator('[data-action="next"]').count()) break;
      if (await page.locator('[data-action="skill"]').count()) {
        try {
          await page
            .locator('[data-action="skill"]')
            .click({ force: true, timeout: 1000 });
        } catch (e) {
          if (!(await page.locator('[data-action="next"]').count())) throw e;
        }
      }
      await page.waitForTimeout(500);
    }
    await page.locator('[data-action="next"]').click();
    assert.equal(await page.locator('[data-action="reward"]').count(), 3);
    await page.reload();
    await page
      .locator('[data-action="reward"][data-upgrade="basic-health"]')
      .click();
    await page.waitForSelector('[data-screen="map"]');
    await fits(page);
    assert.ok((await page.locator(".tf-map-roads path").count()) > 30);
    const save = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("tidefront.expedition.v3")),
    );
    await page.reload();
    await page
      .locator('[data-action="route-peek"][data-node="1:center"]')
      .click();
    await page.locator('[data-action="route-enter"]').click();
    await page.waitForSelector('[data-screen="preparation"]');
    await page.reload();
    await page.waitForSelector('[data-screen="preparation"]');
    const restored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("tidefront.expedition.v3")),
    );
    assert.equal(restored.run.gold, save.run.gold);
    assert.deepEqual(restored.run.runUpgrades, save.run.runUpgrades);
    assert.equal(restored.run.stage, 1);
    rows.push({
      width,
      flow: "battle-result-reward-map-preparation",
      reloadStable: true,
    });
    console.info(JSON.stringify(rows.at(-1)));
    await context.close();
  }
  // A valid late-game UI fixture verifies all 50 cells; it is not battle-completion evidence.
  for (const width of [390, 1366]) {
    const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 768 },
      }),
      page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(url);
    await page.evaluate(async () => {
      const { newProgress, newRegimentRun } =
        await import("/src/expedition/campaign/progress.ts");
      const { buyRegiment } =
        await import("/src/expedition/campaign/regiments.ts");
      const { migrateExpeditionSave } =
        await import("/src/expedition/platform/storage.ts");
      const p = newProgress(),
        r = newRegimentRun(p.profile, "warrior", "late-board");
      p.run = r;
      r.stage = 14;
      r.rewardStartStage = 14;
      r.gold = 100000;
      r.route.currentMapNodeId = "14:center";
      r.route.visitedNodeIds = Array.from(
        { length: 14 },
        (_, i) => `${i}:center`,
      );
      while (r.regiments.length < 50)
        if (!buyRegiment(r, "infantry"))
          throw Error("Cannot fill board fixture");
      migrateExpeditionSave(p);
      localStorage.setItem("tidefront.expedition.v3", JSON.stringify(p));
    });
    await page.reload();
    await page.waitForSelector('[data-screen="preparation"]');
    assert.equal(
      await page.locator('[data-action="regiment-add"]').count(),
      50,
    );
    for (let slot = 0; slot < 50; slot++) {
      await wing(page, slot);
      await reachable(
        page.locator(`[data-action="regiment-slot"][data-slot="${slot}"]`),
      );
    }
    await wing(page, 49);
    const add = page.locator(
      '[data-board-slot="49"] [data-action="regiment-add"]',
    );
    await reachable(add);
    await add.click();
    await reachable(page.locator('[data-action="regiment-sell"]'));
    await reachable(page.locator('[data-action="fight"]'));
    await fits(page);
    rows.push({
      width,
      allFiftyCellsReachable: true,
      lastCellAddAndSell: true,
      fixedStart: true,
    });
    console.info(JSON.stringify(rows.at(-1)));
    await context.close();
  }
  const p = await browser.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(`${url}?version=2`);
  await p.waitForSelector(".game-shell");
  assert.ok(!(await p.locator("body").innerText()).includes("遊戲啟動失敗"));
  await p.close();
  assert.deepEqual(errors, []);
  await mkdir("docs/audit-data", { recursive: true });
  await writeFile(
    `docs/audit-data/v31-preparation-${boardOnly ? "full-board" : "ui"}.json`,
    JSON.stringify({ rows, errors, mediaCaptured: false }, null, 2),
  );
} finally {
  await browser.close();
}
