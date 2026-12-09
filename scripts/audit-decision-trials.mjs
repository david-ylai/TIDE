/* global process, console, window, document, localStorage, innerWidth, innerHeight */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";
const url = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:5176/";
const seed = 310031,
  key = `tidefront.decision-trial.v1.${seed}.tidefront.expedition.v3`;
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});
const rows = [];
const action = (p, a) => p.locator(`[data-action="${a}"]`);
const read = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
async function click(l) {
  await l.scrollIntoViewIfNeeded();
  assert.ok(await l.isEnabled());
  assert.ok(
    await l.evaluate((e) => {
      const r = e.getBoundingClientRect(),
        t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return (
        r.width > 0 &&
        r.height > 0 &&
        r.top >= 0 &&
        r.bottom <= innerHeight &&
        e.contains(t)
      );
    }),
    `Obscured control: ${await l.getAttribute("data-action")}`,
  );
  await l.click();
}
async function fits(p) {
  assert.deepEqual(
    await p.evaluate(() => ({
      x: document.documentElement.scrollWidth > innerWidth,
      y: document.documentElement.scrollHeight > innerHeight,
    })),
    { x: false, y: false },
  );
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
  ]) {
    const context = await browser.newContext({
        viewport: { width, height },
        hasTouch: width < 768,
      }),
      p = await context.newPage(),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(url + "?trial=campaign&seed=" + seed);
    await p.evaluate(() =>
      localStorage.setItem("tidefront.expedition.v3", "real-save-sentinel"),
    );
    await click(action(p, "begin"));
    await fits(p);
    assert.equal(await p.locator("[data-board-slot]").count(), 50);
    assert.match(await p.locator(".tf-decision-intel").textContent(), /360/);
    await click(p.locator(".tf-roster-toggle"));
    await click(
      p.locator('[data-action="regiment-buy"][data-kind="infantry"]'),
    );
    await click(action(p, "regiment-add"));
    assert.equal((await read(p)).run.gold, 240);
    const draft = await read(p);
    await p.reload();
    assert.deepEqual(await read(p), draft);
    if (width === 1366 || width === 390) {
      for (let round = 0; round < 3; round++) {
        await click(action(p, "fight"));
        await p.waitForFunction(
          () => window.tidefrontDiagnostics.seconds > 0.1,
        );
        await click(action(p, "pause"));
        const d = await p.evaluate(() => window.tidefrontDiagnostics);
        assert.equal(d.audit.liveSoldiers, d.audit.drawnSoldiers);
        assert.equal(await p.locator("[data-decision-skill]").count(), 1);
        if (d.speed === 1) {
          await click(action(p, "speed"));
          await click(action(p, "speed"));
        }
        await click(action(p, "pause"));
        await p
          .locator('[data-action="trial-replay"]')
          .waitFor({ timeout: 90000 });
        await fits(p);
        assert.ok(
          (await read(p)).run.result.victory,
          "Trial must finish naturally",
        );
        assert.ok(await action(p, "trial-rebuild").isVisible());
        if (round === 0) {
          const result = await read(p);
          await click(action(p, "trial-replay"));
          assert.deepEqual(await read(p), draft);
          await click(action(p, "fight"));
          await action(p, "trial-replay").waitFor({ timeout: 90000 });
          assert.deepEqual((await read(p)).run.result, result.run.result);
        }
        if (round < 2) {
          await click(action(p, "next"));
          assert.equal(await action(p, "reward").count(), 3);
          await p.reload();
          await action(p, "reward").first().waitFor();
          assert.equal(await action(p, "reward").count(), 3);
          await click(action(p, "reward").first());
          if (round === 0) {
            assert.equal(
              await p
                .locator(".tf-decision-routes [data-action='route-peek']")
                .count(),
              2,
            );
            await click(p.locator('.tf-decision-routes [data-node="1:east"]'));
            assert.ok(await action(p, "route-enter").isVisible());
            await click(p.locator('.tf-decision-routes [data-node="1:west"]'));
            await click(action(p, "route-enter"));
          }
        } else {
          assert.equal(await p.locator("[data-decision-feedback]").count(), 1);
          await action(p, "trial-feedback").scrollIntoViewIfNeeded();
          assert.ok(await action(p, "trial-feedback").isVisible());
          assert.equal(
            (await p.evaluate(() => window.tidefrontDiagnostics)).decisionTrial
              .feedback,
            null,
          );
          await click(action(p, "trial-rebuild"));
          assert.equal((await read(p)).run.phase, "preparation");
        }
      }
    }
    await fits(p);
    assert.equal(
      await p.evaluate(() => localStorage.getItem("tidefront.expedition.v3")),
      "real-save-sentinel",
    );
    assert.deepEqual(errors, []);
    rows.push({
      viewport: [width, height],
      bodyOverflow: false,
      isolated: true,
      shop: true,
      addFive: true,
      reload: true,
      continuousFlow: width === 1366 || width === 390,
      errors,
    });
    console.info(JSON.stringify(rows.at(-1)));
    await context.close();
  }
  writeFileSync(
    "docs/audit-data/decision-trial-ui.json",
    JSON.stringify(rows, null, 2),
  );
} finally {
  await browser.close();
}
