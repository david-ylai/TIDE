/* global process, console, window, document, localStorage, innerWidth, innerHeight */
import assert from "node:assert/strict";
import { chromium } from "playwright";
const url = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:5176/";
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});
const read = (page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("tidefront.expedition.v3")),
  );
async function click(locator) {
  await locator.scrollIntoViewIfNeeded();
  assert.ok(await locator.isEnabled());
  assert.ok(
    await locator.evaluate((e) => {
      const r = e.getBoundingClientRect(),
        target = document.elementFromPoint(
          r.x + r.width / 2,
          r.y + r.height / 2,
        );
      return (
        r.width > 0 &&
        r.height > 0 &&
        r.top >= 0 &&
        r.bottom <= innerHeight &&
        e.contains(target)
      );
    }),
    "Control must be visible and unobscured",
  );
  await locator.click();
}
async function fits(page) {
  assert.deepEqual(
    await page.evaluate(() => ({
      horizontal: document.documentElement.scrollWidth > innerWidth,
      vertical: document.documentElement.scrollHeight > innerHeight,
    })),
    { horizontal: false, vertical: false },
  );
}
async function pixels(locator) {
  return locator.evaluate((canvas) => {
    const data = canvas
      .getContext("2d")
      .getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0,
      hash = 0;
    const colors = new Set();
    for (let i = 0; i < data.length; i += 16)
      if (data[i + 3]) {
        count++;
        colors.add(data[i] + "," + data[i + 1] + "," + data[i + 2]);
        hash = (hash * 31 + data[i] * 3 + data[i + 1] * 5 + data[i + 2]) >>> 0;
      }
    return { count, colors: colors.size, hash };
  });
}
try {
  for (const [width, height] of [
    [1366, 768],
    [1440, 900],
    [1920, 1080],
    [390, 844],
    [430, 932],
    [768, 1024],
    [1024, 768],
    [740, 390],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < 768,
    });
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    await click(page.locator('[data-action="begin"]'));
    await fits(page);
    assert.equal(await page.locator("[data-board-slot]").count(), 50);
    assert.equal(
      await page
        .locator(
          "[data-regiment-preview],.tf-kill-progress,.tf-intel,.tf-command",
        )
        .count(),
      0,
    );
    assert.equal(
      await page.locator(".tf-regiment-manpower").first().textContent(),
      "24",
    );
    const portrait = page.locator("[data-leader-portrait]").first();
    assert.equal(await portrait.getAttribute("data-drawn"), "1");
    assert.ok((await pixels(portrait)).colors > 5);
    const boardBounds = await page.locator(".tf-battle").boundingBox();
    assert.ok(boardBounds.width >= width * 0.98);
    await click(page.locator(".tf-roster-toggle"));
    await click(
      page.locator('[data-action="regiment-buy"][data-kind="infantry"]'),
    );
    let save = await read(page),
      g = save.run.regiments.at(-1);
    assert.equal(g.memberSoldierIds.length, 10);
    assert.equal(await page.locator(".tf-army-drawer").count(), 0);
    await click(page.locator('[data-action="regiment-add"]'));
    save = await read(page);
    g = save.run.regiments.at(-1);
    assert.equal(g.memberSoldierIds.length, 15);
    assert.equal(save.run.gold, 0);
    assert.ok(await page.locator('[data-action="regiment-add"]').isDisabled());
    assert.equal(
      await page
        .locator(
          '[data-board-slot="' + g.slotIndex + '"] .tf-regiment-manpower',
        )
        .textContent(),
      "15",
    );
    page.once("dialog", (d) => d.accept());
    await click(page.locator('[data-action="regiment-sell"]'));
    assert.equal((await read(page)).run.regiments.length, 3);
    if (width >= 1200) {
      await page
        .locator('[data-regiment-drag="regiment-0"]')
        .dragTo(page.locator('[data-regiment-drag="regiment-1"]'));
    } else {
      await click(page.locator('[data-action="board-wing"][data-wing="left"]'));
      await click(page.locator('[data-action="regiment-slot"][data-slot="4"]'));
      await click(
        page.locator('[data-action="board-wing"][data-wing="right"]'),
      );
      await click(page.locator('[data-action="regiment-slot"][data-slot="5"]'));
    }
    assert.equal((await read(page)).run.regiments[0].slotIndex, 5);
    await click(
      page.locator('[data-action="board-zoom"][data-direction="in"]'),
    );
    await click(
      page.locator('[data-action="board-zoom"][data-direction="reset"]'),
    );
    await fits(page);
    await click(page.locator('[data-action="fight"]'));
    await page.waitForFunction(() => window.tidefrontDiagnostics.seconds > 0.2);
    await click(page.locator('[data-action="pause"]'));
    const canvas = page.locator("[data-battle-canvas]"),
      battle = await canvas.boundingBox();
    assert.equal(battle.width, width);
    assert.equal(battle.height, height);
    assert.equal(await page.locator(".tf-intel,.tf-command").count(), 0);
    const audit = (await page.evaluate(() => window.tidefrontDiagnostics))
      .audit;
    assert.equal(audit.liveSoldiers, audit.drawnSoldiers);
    const before = (await pixels(canvas)).hash;
    await click(page.locator('[data-action="camera-in"]'));
    await page.waitForTimeout(80);
    assert.notEqual((await pixels(canvas)).hash, before);
    await page.mouse.move(width * 0.5, height * 0.5);
    await page.mouse.down();
    await page.mouse.move(width * 0.5 + 50, height * 0.5 + 40, { steps: 3 });
    await page.mouse.up();
    await click(page.locator('[data-action="speed"]'));
    assert.equal(
      (await page.evaluate(() => window.tidefrontDiagnostics)).speed,
      2,
    );
    await fits(page);
    // UI fixture uses normal campaign transactions, not a battle simulation or save migration shortcut.
    await page.evaluate(async () => {
      const {
        newProgress,
        newRegimentRun,
        beginBattle,
        settleBattle,
        nextStage,
      } = await import("/src/expedition/campaign/progress.ts");
      const { selectRunUpgrade } =
        await import("/src/expedition/campaign/rewards.ts");
      const p = newProgress();
      p.run = newRegimentRun(p.profile, "warrior", "map-ui-audit");
      beginBattle(p.run);
      settleBattle(p, {
        victory: true,
        reason: "victory",
        deadRosterIds: [],
        kills: 0,
        casualties: 0,
        seconds: 1,
      });
      nextStage(p.run);
      selectRunUpgrade(
        p.run,
        p.run.pendingOffer.offerId,
        p.run.pendingOffer.candidates[0],
      );
      localStorage.setItem("tidefront.expedition.v3", JSON.stringify(p));
    });
    await page.reload();
    assert.equal(
      await page.locator(".tf-intel,.tf-command,.tf-route-order").count(),
      0,
    );
    const mapPixels = await pixels(page.locator("[data-campaign-art]"));
    assert.ok(mapPixels.colors > 12);
    const graph = await page.evaluate(async () => {
      const { campaignMap } =
        await import("/src/expedition/campaign/routes.ts");
      return campaignMap(
        JSON.parse(localStorage.getItem("tidefront.expedition.v3")).run.route
          .mapSeed,
      );
    });
    assert.equal(
      await page.locator(".tf-map-node").count(),
      graph.nodes.length,
    );
    assert.equal(
      await page.locator(".tf-map-roads path").count(),
      graph.edges.length,
    );
    const snapshot = JSON.stringify(await read(page));
    await page.locator(".tf-map-scroll").evaluate((e) => {
      e.scrollTop = 18;
    });
    const scroll = await page
      .locator(".tf-map-scroll")
      .evaluate((e) => e.scrollTop);
    await click(page.locator(".tf-map-node.available").first());
    assert.equal(JSON.stringify(await read(page)), snapshot);
    assert.equal(
      await page.locator(".tf-map-scroll").evaluate((e) => e.scrollTop),
      scroll,
    );
    await click(page.locator('[data-action="route-dismiss"]'));
    assert.equal(await page.locator(".tf-route-order").count(), 0);
    await click(page.locator(".tf-map-node.available").first());
    await click(page.locator('[data-action="route-enter"]'));
    assert.equal((await read(page)).run.stage, 1);
    assert.equal((await read(page)).version, 7);
    assert.equal(await page.locator("[data-board-slot]").count(), 50);
    // A migrated-slot fixture verifies the farthest existing cell without simulating a campaign.
    await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem("tidefront.expedition.v3"));
      if (!p.run.legacyUnlockedSlots.includes(49))
        p.run.legacyUnlockedSlots.push(49);
      localStorage.setItem("tidefront.expedition.v3", JSON.stringify(p));
    });
    await page.reload();
    await click(page.locator(".tf-roster-toggle"));
    await click(
      page.locator(
        '[data-action="regiment-focus"][data-regiment="regiment-0"]',
      ),
    );
    await click(page.locator('[data-action="board-wing"][data-wing="right"]'));
    await click(page.locator('[data-action="regiment-slot"][data-slot="49"]'));
    assert.equal((await read(page)).run.regiments[0].slotIndex, 49);
    assert.equal((await read(page)).run.stage, 1);
    assert.ok(
      (await page.locator('[data-board-slot="49"] canvas').boundingBox())
        .height >= 64,
    );
    assert.ok(await page.locator('[data-action="fight"]').isVisible());
    await fits(page);
    assert.deepEqual(errors, []);
    console.info(
      JSON.stringify({
        viewport: [width, height],
        board: true,
        portrait: true,
        recruit: true,
        addFive: true,
        sell: true,
        swap: true,
        fullBattle: true,
        drawn: audit.drawnSoldiers,
        mapNodes: graph.nodes.length,
        mapColors: mapPixels.colors,
        mapProgress: true,
        lastSlot: 49,
        bodyOverflow: false,
        errors,
      }),
    );
    await context.close();
  }
} finally {
  await browser.close();
}
