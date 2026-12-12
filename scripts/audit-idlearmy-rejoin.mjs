/* global process */
import assert from "node:assert/strict";
import { log } from "node:console";
import { chromium } from "playwright";

const mode = process.argv[2] ?? "b5";
const preset = mode === "b5" ? "b5:elite:play" : "b51:elite:play";
const base = "http://127.0.0.1:5177";
const browser = await chromium.launch({ headless: true, channel: process.platform === "win32" ? "msedge" : undefined });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.goto(`${base}/?version=4&preset=${preset}`);
  const status = page.locator("[data-status]");
  const play = page.locator('[data-action="play"]');
  const expectedRules = mode === "b5" ? "v4-engagement-continuous-frontage-1" : "v4-engagement-local-rejoin-1";
  await status.filter({ hasText: expectedRules }).waitFor();
  assert.equal(await page.locator("[data-scenario]").inputValue(), "elite");
  assert.match(await status.textContent(), /攻速 140%/);
  assert.equal(await page.locator('[data-action="speed"]').textContent(), "1×");
  const start = Date.now();
  await play.tap();
  await play.filter({ hasText: "暫停" }).waitFor();
  try {
    await status.filter({ hasText: "一方陣亡" }).waitFor({ timeout: 40000 });
  } catch (error) {
    throw new Error(`1x settlement not observed: ${await status.textContent()}`, { cause: error });
  }
  const text = await status.textContent();
  const renderedSeconds = parseFloat(text);
  log("EDGE_UI", JSON.stringify({ mode, renderedSeconds, realSeconds: (Date.now() - start) / 1000, status: text }));
  const result = await page.evaluate(async preset => {
    const { auditFront } = await import("/tests/fixtures/idlearmy-front-audit.ts");
    const { sandboxScenario } = await import("/src/idlearmy/data/sandbox.ts");
    const { impacts, ...summary } = auditFront(sandboxScenario(preset), 2400, true);
    return { ...summary, hits: impacts.length };
  }, preset);
  assert.ok(Math.abs(result.tick / 20 - renderedSeconds) <= .051);
  log("EDGE_WITNESSES", JSON.stringify(result));
} finally {
  await browser.close();
}
