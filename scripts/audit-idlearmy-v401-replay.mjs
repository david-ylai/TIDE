/* global process, document */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { log } from "node:console";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true, channel: process.platform === "win32" ? "msedge" : undefined });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(process.env.IDLEARMY_URL ?? "http://127.0.0.1:5194/?version=4&sandbox=dev");
  const click = action => page.locator(`[data-action="${action}"]`).click();
  const diagnostics = page.locator("[data-diagnostics] summary");
  if (!await page.locator('[data-action="tick"]').isVisible()) await diagnostics.click();
  await click("tick");
  await click("officer");
  if (!await page.locator("[data-diagnostics] pre").isVisible()) await diagnostics.click();
  await page.waitForFunction(() => document.querySelector("[data-diagnostics] pre")?.textContent?.includes('"tick": 1'));
  assert.match(await page.locator("[data-diagnostics] pre").textContent(), /"radius".*"hp"/s);
  const downloaded = page.waitForEvent("download");
  await click("replay");
  const download = await downloaded;
  const raw = await readFile(await download.path(), "utf8");
  const record = JSON.parse(raw);
  assert.equal(record.observedTick, 1);
  assert.equal(record.program.dirty, false);
  assert.match(record.program.commit, /^[\da-f]{40}$/);
  assert.equal(record.attempts[0].source, "manual");
  assert.equal(record.input.commands[0].expectedAccepted, true);
  assert.equal(record.summary.armies[0].dead, 1);
  await click("load");
  await page.waitForFunction(() => document.querySelector("[data-diagnostics] pre")?.textContent?.includes('"tick": 0'));
  assert.match(await page.locator("[data-status]").textContent(), /繪製 44 人/);
  assert.deepEqual(errors, []);
  if (process.env.IDLEARMY_REPLAY_OUTPUT) await writeFile(process.env.IDLEARMY_REPLAY_OUTPUT, raw + "\n");
  log(`Mobile Sandbox: opt-in diagnostic data, manual tick-1 export, clean source ${record.program.commit}, and reset verified.`);
} finally {
  await browser.close();
}
