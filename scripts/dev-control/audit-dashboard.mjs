/* global process */
import assert from "node:assert/strict";
import { URL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("../../DEV_DASHBOARD.html", import.meta.url).href);
  assert.match(await page.locator("#baseline").textContent(), /正式基準 · 174 節點/);
  const snapshot = JSON.parse(await page.locator("#snapshot").textContent());
  const rates = [
    snapshot.rows.filter((row) => row.implementation === "IMPLEMENTED").length,
    snapshot.rows.filter((row) => row.testing === "PASSED").length,
    snapshot.rows.filter((row) => row.approved).length,
  ].map((count) => (100 * count / 174).toFixed(1) + "%");
  assert.deepEqual(await page.locator("#metrics small").allTextContents(), rates);
  assert.equal(await page.locator("#rows button").count(), 174);
  await page.getByLabel("階段", { exact: true }).selectOption("PHASE 01");
  assert.equal(await page.locator("#rows button").count(), 18);
  await page.locator("#query").fill("R009");
  assert.equal(await page.locator("#rows button").count(), 1);
  await page.getByRole("button", { name: /R009/ }).click();
  assert.match(await page.locator("#detail").textContent(), /R009-A.*R009-B.*BattleSimulation/);
  await page.getByLabel("實作", { exact: true }).selectOption("NOT_STARTED");
  assert.equal(await page.locator("#rows button").count(), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
