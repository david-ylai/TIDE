/* global process, document */
import assert from "node:assert/strict";
import { log } from "node:console";
import { URL } from "node:url";
import { chromium } from "playwright";

const url = process.env.IDLEARMY_URL ?? "http://127.0.0.1:5177/?version=4";
const expectedCommit = process.env.IDLEARMY_EXPECTED_SHA;
const integrated = "v4-engagement-tactics-1", impact = "v4-engagement-impact-line-1";
const bows = "v4-engagement-bow-ascent-1";
const mounted = "v4-engagement-mounted-envelope-1";
const footprint = "v4-engagement-mounted-footprint-1";
const routing = "v4-engagement-mounted-routing-1";
const routingCases = ["M1R","K6R"];
const footprintCases = ["K1F","K3F","M1F","K13F","K6F"];
const mountedCases = ["K1M","K13","S13","KX","K3M","K5M"];
const bowCases = ["G1","R4D","BA","R5"];
const arms = [
  ["M1R","五兵種混戰：騎兵索敵",150], ["K6R","騎兵窄橋：橋頭列隊",42],
  ["K1F","騎兵對劍士：友軍碰撞",37], ["K3F","騎兵側翼攻弓：衝後補位",74],
  ["M1F","五兵種混戰：騎兵續戰",150], ["K13F","騎兵一對三：包圍與補位",104], ["K6F","騎兵窄橋通行",42],
  ["K1M","騎兵對劍士：衝後近戰",37], ["K13","騎兵一對三：錐形衝撞",104], ["S13","劍士一對三：包圍對照",104],
  ["KX","騎兵橫向衝撞",52], ["K3M","騎兵側翼攻擊弓兵",74], ["K5M","騎兵對長槍兵",37],
  ["G1","特殊入口固守",97], ["R4D","高低地弓兵互射",37], ["BA","沿坡道重新接戰",27], ["R5","弓兵重新接敵",48],
  ["K1", "騎兵對劍士", 37], ["KW","寬戰線衝撞",49], ["K2","騎兵對弓箭手",37], ["K3", "騎兵側翼攻擊弓箭手", 74],
  ["R4", "高地 A：後方坡道", 37], ["R4B", "高地 B：正面斜坡", 37],
  ["M1", "五兵種共存", 150], ["screen", "盾槍掩護",132], ["cavalry","騎兵機動",132], ["concentration","方陣戰線",132],
];
const latest = "v4-engagement-local-rejoin-1", baseline = "v4-engagement-continuous-frontage-1";
const cases = [
  ["A", "單方陣對戰", 52],
  ["E", "25 強兵對 75 弱兵", 104],
  ["elite", "精銳方陣連續突破", 126],
];
const meleeRules = "v4-engagement-melee-trial-1";
const meleeCases = [
  ["C1", "劍士對盾兵", 42],
  ["C2", "劍士對長槍兵", 42],
  ["C3", "盾兵與長槍兵協同", 58],
  ["C4", "三兵種混合對戰", 102],
];
const browser = await chromium.launch({ headless: true, channel: process.platform === "win32" ? "msedge" : undefined });
const portrait = { width: 390, height: 844 };
const viewports = process.env.IDLEARMY_SMOKE_ALL_VIEWPORTS === "1"
  ? [{ width: 320, height: 568 }, portrait, { width: 568, height: 320 }]
  : [portrait];
try {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const failures = [];
    const resources = new Set();
    page.on("pageerror", error => failures.push(error.message));
    page.on("requestfailed", request => failures.push(`${request.url()}: ${request.failure()?.errorText}`));
    page.on("response", response => {
      if (!["script", "stylesheet", "font", "image"].includes(response.request().resourceType())) return;
      if (!response.ok() && response.status() !== 304) failures.push(`${response.url()}: ${response.status()}`);
      resources.add(response.request().resourceType());
    });
    assert.ok((await page.goto(url))?.ok());
    const status = page.locator("[data-status]");
    const selector = page.locator("[data-scenario]");
    const action = name => page.locator(`[data-action="${name}"]`);
    await status.filter({ hasText: routing }).waitFor();
    assert.equal(await selector.inputValue(), "M1R");
    assert.deepEqual(await selector.locator("option").allTextContents(), arms.map(row => row[1]));
    assert.equal(await page.locator("[data-comparison]").isVisible(), true);
    if (expectedCommit) assert.ok((await status.textContent()).includes(expectedCommit));
    const release = await page.locator("[data-playtest-version]").textContent();
    assert.match(release, /^試玩 \d{10}$/);
    if (expectedCommit && new URL(url).pathname.includes("idlearmy-v4-playtest")) {
      const releaseUrl = new URL("playtest-build.json", url);
      releaseUrl.search = new URL(url).search;
      const manifest = await context.request.get(releaseUrl.href);
      assert.ok(manifest.ok());
      const build = await manifest.json();
      assert.equal(build.commit, expectedCommit);
      assert.equal(build.branch, "nightly/idlearmy-v4-v01");
      assert.equal(build.rulesVersion, routing);
      assert.match(build.completedAt, /\+08:00$/);
      assert.equal(release, `試玩 ${build.playtestVersion}`);
    }
    const field = await page.locator("canvas").boundingBox();
    assert.ok(field.height >= Math.min(120, viewport.height * .45));
    const checkedArms = viewports.length > 1 ? arms : arms.filter(([key]) => routingCases.includes(key) || key === "BA");
    for (const [key, , count] of checkedArms) {
      await selector.selectOption(key);
      const text = await status.textContent();
      assert.ok(text.includes(routingCases.includes(key) ? routing : footprintCases.includes(key) ? footprint :
        mountedCases.includes(key) ? mounted : bowCases.includes(key) ? bows :
        key==="KW" || key==="K2" ? impact : integrated));
      assert.ok(text.includes(`繪製 ${count} 人`));
      assert.equal(await status.getAttribute("data-attack-percent"), "140");
      assert.equal(await action("speed").textContent(), "1×");
      assert.equal(await page.locator("[data-comparison]").isVisible(), true);
      {
        if (routingCases.includes(key)) assert.ok((await action("rule-latest").textContent()).includes(release.slice(3)));
        await action("rule-baseline").tap();
        assert.equal(await action("rule-baseline").getAttribute("aria-pressed"), "true");
        assert.ok((await status.textContent()).includes(`繪製 ${count} 人`));
        const before = routingCases.includes(key) ? footprint : footprintCases.includes(key) ? mounted : mountedCases.includes(key) ? bows :
          bowCases.includes(key) ? integrated : key.startsWith("R") ? "formation-terrain-1" :
          ["screen","cavalry","concentration"].includes(key)?integrated:"wedge-1";
        assert.ok((await status.textContent()).includes(before));
        await action("rule-latest").tap();
        assert.equal(await action("rule-latest").getAttribute("aria-pressed"), "true");
      }
    }
    if (viewport.width === 390) {
      await selector.selectOption("M1R");
      await action("play").tap();
      await page.waitForFunction(() => parseFloat(document.querySelector("[data-status]").textContent) >= 2);
      await action("play").tap();
      await selector.selectOption("K6R");
      await page.locator("[data-diagnostics] summary").tap();
      await page.waitForFunction(() => document.querySelector("[data-diagnostics] pre").textContent.startsWith("{"));
      const read = async () => JSON.parse(await page.locator("[data-diagnostics] pre").textContent());
      const starting = (await read()).units.filter(u => u.charge && u.armyId === "blue");
      await action("play").tap();
      await page.waitForFunction(() => JSON.parse(document.querySelector("[data-diagnostics] pre").textContent).tick >= 80);
      await action("play").tap();
      const sample = await read(), orders = new Map(sample.passageOrders);
      const staged = sample.units.filter(u => starting.some(origin => origin.id === u.id && origin.y - u.y > 25) &&
        orders.get(u.id)?.phase === "queue").length;
      assert.ok(staged > 0, `K6 moved no riders toward the crossing at 1× (tick ${sample.tick})`);
      log(`K6R: ${staged} riders advanced >25 while waiting for passage at tick ${sample.tick}; M1R runs at 1×`);
    }
    log(`${viewport.width}×${viewport.height}: ${checkedArms.length} rule comparisons, ${release}, 1× default verified`);
    await page.locator('[data-review-entry="rejoin"]').tap();
    await status.filter({ hasText: latest }).waitFor();
    assert.equal(await status.getAttribute("data-configuration"), "prototype-v42-b51-rejoin-140");
    assert.equal(await selector.inputValue(), "A");
    assert.deepEqual(await selector.locator("option").allTextContents(), cases.map(c => c[1]));
    assert.equal(await action("rule-latest").getAttribute("aria-pressed"), "true");
    assert.equal(await action("rule-baseline").getAttribute("aria-pressed"), "false");
    assert.equal(await status.getAttribute("data-attack-percent"), "140");
    assert.equal(await action("speed").textContent(), "1×");
    for (const actionName of ["tick", "finish", "officer", "replay"]) assert.equal(await action(actionName).count(), 0);
    assert.match(await status.textContent(), /Git [a-f0-9]{40}/);
    if (expectedCommit) assert.ok((await status.textContent()).includes(expectedCommit));
    assert.equal(await page.locator("[data-diagnostics]").getAttribute("open"), null);
    await page.locator("canvas").waitFor();
    const stage = await page.locator("canvas").boundingBox();
    assert.ok(stage.height >= Math.min(120, viewport.height * .45), JSON.stringify({ viewport, stage }));
    const nonblank = await page.locator("canvas").evaluate(canvas => {
      const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      const colors = new Set();
      for (let offset = 0; offset < data.length && colors.size < 12; offset += 92)
        colors.add(data.slice(offset, offset + 3).join());
      return colors.size >= 12;
    });
    assert.ok(nonblank);
    for (const control of [selector, action("rule-latest"), action("rule-baseline"), action("play"), action("speed"), action("load")]) {
      const bounds = await control.boundingBox();
      assert.ok(bounds.width >= 44 && bounds.height >= 44);
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= viewport.width + 1 &&
        bounds.y >= 0 && bounds.y + bounds.height <= viewport.height + 1);
    }
    await action("speed").tap();
    assert.equal(await action("speed").textContent(), "2×");
    await action("speed").tap();
    assert.equal(await action("speed").textContent(), "4×");
    await action("play").tap();
    await page.waitForFunction(() => parseFloat(document.querySelector("[data-status]").textContent) >= 4);
    await action("rule-baseline").tap();
    assert.ok((await status.textContent()).includes(baseline));
    assert.ok(parseFloat(await status.textContent()) < 2);
    assert.equal(await action("speed").textContent(), "1×");
    assert.equal(await action("play").textContent(), "暫停");
    await action("play").tap();
    const paused = await status.textContent();
    await page.waitForTimeout(280);
    assert.equal(await status.textContent(), paused);
    await action("load").tap();
    assert.match(await status.textContent(), /^0\.0 \/ /);
    assert.equal(await action("speed").textContent(), "1×");

    for (const [key, , count] of cases) {
      await selector.selectOption(key);
      for (const [version, rules] of [["latest", latest], ["baseline", baseline]]) {
        await action(`rule-${version}`).tap();
        const text = await status.textContent();
        assert.ok(text.includes(rules) && text.includes(`繪製 ${count} 人`));
        assert.equal(await selector.inputValue(), key);
        assert.match(text, /^0\.0 \/ /);
        assert.equal(await status.getAttribute("data-attack-percent"), "140");
        assert.equal(await action("speed").textContent(), "1×");
      }
    }
    if (viewport.width === 390) {
      await selector.selectOption("E");
      await action("rule-latest").tap();
      assert.equal(await action("speed").textContent(), "1×");
      const canvas = page.locator("canvas");
      const signature = () => canvas.evaluate(node => {
        const bytes = node.getContext("2d").getImageData(0, 0, node.width, node.height).data;
        let hash = 0;
        for (let index = 0; index < bytes.length; index += 92) hash = (hash * 33 + bytes[index]) | 0;
        return hash;
      });
      const still = await signature();
      await action("play").tap();
      await page.waitForFunction(() => parseFloat(document.querySelector("[data-status]").textContent) >= 2, null, { timeout: 10000 });
      assert.equal(await action("speed").textContent(), "1×");
      assert.notEqual(await signature(), still);
      await action("play").tap();
      log("Historical E still advances at 1× and changes the canvas");
    }
    await page.locator("[data-diagnostics] summary").tap();
    await action("overlay").tap();
    assert.equal(await action("overlay").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("[data-frontline-legend]").isVisible(), true);
    assert.equal(await page.evaluate(() =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth), false);
    assert.ok(resources.has("script"));
    if (expectedCommit) assert.ok(resources.has("stylesheet"), "production stylesheet was not requested");
    assert.deepEqual(failures, []);
    const oldLink = new URL(url);
    oldLink.searchParams.set("preset", "frontageB");
    await page.goto(oldLink.href);
    await status.filter({ hasText: routing }).waitFor();
    assert.equal(await selector.inputValue(), "M1R");
    assert.equal(await selector.locator("option").count(), arms.length);
    log(`${viewport.width}×${viewport.height}: canvas ${Math.round(stage.width)}×${Math.round(stage.height)}, three rejoin cases, equal 140% rules and touch controls passed`);
    await page.locator('[data-review-entry="melee"]').tap();
    await status.filter({ hasText: meleeRules }).waitFor();
    assert.equal(await selector.inputValue(), "C1");
    const meleeStage = await page.locator("canvas").boundingBox();
    assert.ok(meleeStage.height >= Math.min(120, viewport.height * .45), JSON.stringify({ viewport, meleeStage }));
    assert.deepEqual(await selector.locator("option").allTextContents(), meleeCases.map(row => row[1]));
    if (expectedCommit) assert.ok((await status.textContent()).includes(expectedCommit));
    for (const [key, , count] of meleeCases) {
      await selector.selectOption(key);
      for (const variant of ["baseline", "latest"]) {
        await action(`rule-${variant}`).tap();
        assert.equal(await selector.inputValue(), key);
        assert.match(await status.textContent(), /^0\.0 \/ /);
        assert.ok((await status.textContent()).includes(`繪製 ${count} 人`));
        assert.equal(await status.getAttribute("data-attack-percent"), "140");
      }
    }
    await page.locator('[data-review-entry="arms"]').tap();
    await status.filter({ hasText: routing }).waitFor();
    assert.equal(await selector.inputValue(), "M1R");
    assert.deepEqual(failures, []);
    log(`${viewport.width}×${viewport.height}: historical C.1 deployments and return to the current review verified`);
    await context.close();
  }
} finally {
  await browser.close();
}
