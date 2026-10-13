/* global process, console, window, document, innerWidth, innerHeight */
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

const output = path.resolve("artifacts/rework/step-5");
const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
await mkdir(output, { recursive: true });
process.env.TIDEFRONT_MARCH_OUTPUT = path.join(output, "regression");
await import("./audit-rework-step3.mjs");

const browser = await chromium.launch({
  headless: true,
  channel:
    process.env.PLAYWRIGHT_CHANNEL ??
    (process.platform === "win32" ? "msedge" : undefined),
});
const errors = [],
  comparisons = [],
  layouts = [];
const action = (page, name) => page.locator(`[data-trial-action="${name}"]`);
const snapshot = (page) => page.evaluate(() => window.tidefrontDiagnostics);
async function check(page) {
  const bounds = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    bodyWidth: document.body.scrollWidth,
    bodyHeight: document.body.scrollHeight,
    overlaps: [
      ...document.querySelectorAll(".trial-controls button, [data-feedback]"),
    ].map((b) => {
      const r = b.getBoundingClientRect(),
        hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return {
        text: b.getAttribute("aria-label"),
        visible:
          r.top >= 0 &&
          r.bottom <= innerHeight &&
          r.left >= 0 &&
          r.right <= innerWidth,
        clickable: b === hit || b.contains(hit),
      };
    }),
  }));
  assert.ok(
    bounds.bodyWidth <= bounds.width && bounds.bodyHeight <= bounds.height,
    JSON.stringify(bounds),
  );
  assert.ok(
    bounds.overlaps.every((b) => b.visible && b.clickable),
    JSON.stringify(bounds),
  );
  const d = await snapshot(page);
  assert.equal(d.audit.liveSoldiers, d.audit.drawnSoldiers);
  return bounds;
}
async function beginPaused(page, id, loadout, hero) {
  await page.goto(
    `${base}?trial=menu&showcase=1&loadout=${loadout}&hero=${hero}&seed=1`,
  );
  await page.locator(`[data-trial-action="choose"][data-id="${id}"]`).click();
  await action(page, "pause").click();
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
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await beginPaused(page, "B", "flank", "warrior");
    await action(page, "skill").click();
    assert.match(
      await page.locator('[data-trial-bind="feedback"]').innerText(),
      /暫停/,
    );
    const before = await snapshot(page);
    await page.waitForTimeout(100);
    assert.equal((await snapshot(page)).tick, before.tick);
    assert.equal(
      await page
        .locator('[data-feedback="shake"]')
        .getAttribute("aria-pressed"),
      "false",
    );
    await action(page, "shake").click();
    await action(page, "shake").click();
    await action(page, "sound").click();
    await action(page, "sound").click();
    await action(page, "pause").click();
    await action(page, "skill").click();
    assert.match(
      await page.locator('[data-trial-bind="feedback"]').innerText(),
      /無目標/,
    );
    assert.equal((await snapshot(page)).actions.at(-1).accepted, false);
    layouts.push(await check(page));
    await page.screenshot({
      path: path.join(output, `showcase-${width}x${height}.png`),
    });
    await context.close();
  }
  // Each pair has the same hero, roster, budget, seed, formation and terrain. Only skill actions differ.
  for (const [id, loadout, hero] of [
    ["A", "line", "warrior"],
    ["B", "flank", "ranger"],
    ["C", "pike", "mage"],
  ]) {
    for (const skills of [false, true]) {
      const name = `${id}-${hero}-${skills ? "skill" : "no-skill"}`;
      const context = await browser.newContext({
        viewport: { width: 1366, height: 768 },
        recordVideo: {
          dir: path.join(output, "recordings"),
          size: { width: 1366, height: 768 },
        },
      });
      const page = await context.newPage();
      page.on("pageerror", (e) => errors.push(String(e)));
      await beginPaused(page, id, loadout, hero);
      const initial = await snapshot(page);
      assert.equal(initial.budget.spent, 1000);
      assert.equal(initial.budget.remaining, 0);
      await page.screenshot({ path: path.join(output, `${name}-opening.png`) });
      await action(page, "speed").click();
      await action(page, "speed").click();
      await action(page, "pause").click();
      if (skills) {
        let cast = false;
        for (let i = 0; i < 80 && !(await snapshot(page)).result; i++) {
          await page.waitForTimeout(150);
          if (
            id === "C" &&
            (await snapshot(page)).metrics.cavalry[1].bracedStops === 0
          )
            continue;
          await action(page, "skill").click();
          if ((await snapshot(page)).actions.some((a) => a.accepted)) {
            cast = true;
            break;
          }
        }
        assert.ok(cast, `${name}: hero must have a real target`);
        await action(page, "skill").click();
        assert.match(
          await page.locator('[data-trial-bind="feedback"]').innerText(),
          /冷卻/,
        );
        await page.screenshot({
          path: path.join(output, `${name}-windup.png`),
        });
        await page.waitForFunction(
          () => window.tidefrontDiagnostics.skills.hits > 0,
          undefined,
          { timeout: 10000 },
        );
        await page.screenshot({
          path: path.join(output, `${name}-impact.png`),
        });
      }
      await page.waitForFunction(
        () => window.tidefrontDiagnostics.result !== null,
        undefined,
        { timeout: 65000 },
      );
      await page.waitForFunction(
        () => document.querySelector('[data-trial-action="pause"]').disabled,
      );
      await check(page);
      const report = await snapshot(page);
      if (id === "C")
        assert.ok(
          report.metrics.cavalry[1].bracedStops > 0,
          "Real enemy cavalry must be stopped by pikes",
        );
      await page.screenshot({
        path: path.join(output, `${name}-terminal.png`),
      });
      comparisons.push({ id, loadout, hero, skills, ...report });
      const video = page.video();
      await context.close();
      await video.saveAs(path.join(output, `${name}.webm`));
      console.log(
        `${name}: ${report.result.reason} ${report.result.seconds.toFixed(2)}s, skill hits ${report.skills.hits}, pike stops ${report.metrics.cavalry[1].bracedStops}`,
      );
    }
  }
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(output, "showcase-browser.json"),
    JSON.stringify({ layouts, comparisons, errors }, null, 2),
  );
} finally {
  await browser.close();
}
