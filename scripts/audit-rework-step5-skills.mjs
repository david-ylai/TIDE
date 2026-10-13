/* global process, console, window, document */
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

const output = path.resolve("artifacts/rework/step-5");
const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});
const errors = [],
  reports = [];
const snapshot = (page) => page.evaluate(() => window.tidefrontDiagnostics);
const action = (page, name) => page.locator(`[data-trial-action="${name}"]`);
try {
  for (const [id, loadout, hero] of [
    ["A", "line", "warrior"],
    ["B", "flank", "ranger"],
    ["C", "pike", "mage"],
  ]) {
    const name = `${id}-${hero}-detail`;
    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 },
      recordVideo: {
        dir: path.join(output, "details"),
        size: { width: 1366, height: 768 },
      },
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(
      `${base}?trial=menu&showcase=1&loadout=${loadout}&hero=${hero}&seed=1`,
    );
    await page.locator(`[data-trial-action="choose"][data-id="${id}"]`).click();
    let cast = false;
    for (let i = 0; i < 100; i++) {
      await page.waitForTimeout(120);
      const d = await snapshot(page);
      assert.equal(d.result, null);
      if (id === "C" && d.metrics.cavalry[1].bracedStops === 0) continue;
      await action(page, "skill").click();
      if ((await snapshot(page)).skills.casts > 0) {
        cast = true;
        break;
      }
    }
    assert.ok(cast, `${name}: needs a real target`);
    await action(page, "pause").click();
    const windup = await snapshot(page);
    assert.equal(windup.speed, 1);
    assert.equal(
      windup.skills.hits,
      0,
      `${name}: screenshot must precede actual damage`,
    );
    await page.screenshot({ path: path.join(output, `${name}-windup.png`) });
    await page.waitForTimeout(2100);
    assert.equal((await snapshot(page)).tick, windup.tick);
    assert.equal(
      await page.locator('[data-trial-bind="feedback"]').innerText(),
      "",
    );
    await action(page, "pause").click();
    await page.waitForFunction(
      () => window.tidefrontDiagnostics.skills.hits > 0,
      undefined,
      { timeout: 5000 },
    );
    await action(page, "pause").click();
    const impact = await snapshot(page);
    assert.ok(impact.skills.hits > 0);
    assert.ok(impact.skills.damage > 0);
    assert.equal(impact.audit.liveSoldiers, impact.audit.drawnSoldiers);
    const castTick = impact.actions.find((a) => a.accepted).tick;
    assert.ok(
      impact.tick - castTick <= 40,
      "Capture must be near the real impact, not a late terminal frame",
    );
    await page.screenshot({ path: path.join(output, `${name}-impact.png`) });
    await page.waitForTimeout(200);
    assert.equal((await snapshot(page)).tick, impact.tick);
    const pixels = await page.evaluate(() => {
      const canvas = document.querySelector("[data-trial-canvas]"),
        ctx = canvas.getContext("2d");
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let purple = 0;
      for (let i = 0; i < data.length; i += 4)
        if (
          data[i + 2] > 170 &&
          data[i] > 135 &&
          data[i + 1] < data[i + 2] - 15
        )
          purple++;
      return { purple };
    });
    if (hero === "mage")
      assert.ok(
        pixels.purple > 50,
        "Magic impact must produce visible purple pixels",
      );
    reports.push({
      id,
      loadout,
      hero,
      windupTick: windup.tick,
      impactTick: impact.tick,
      castTick,
      skills: impact.skills,
      pixels,
    });
    const video = page.video();
    await context.close();
    await video.saveAs(path.join(output, `${name}.webm`));
    console.log(
      `${name}: windup tick ${windup.tick}, impact tick ${impact.tick}, hits ${impact.skills.hits}`,
    );
  }
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(output, "skill-detail-browser.json"),
    JSON.stringify(
      {
        reports,
        errors,
        method:
          "Normal AI at 1x; explicit UI pause for windup/impact inspection, not an outcome comparison",
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
