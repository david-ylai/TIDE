/* global process, console, window, document, performance */
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import path from "node:path";
import { URL } from "node:url";
const output = path.resolve("artifacts/rework/step-6/effects");
await mkdir(output, { recursive: true });
const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});
const errors = [],
  scenes = [];
try {
  const context = await browser.newContext({
    viewport: { width: 960, height: 1120 },
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("**/__step6-effects", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<html><body style="margin:0;background:#1d302e"><canvas id="battle" style="width:960px;height:1120px"></canvas></body></html>',
    }),
  );
  for (const kind of ["pierce", "reform", "stress"]) {
    await page.goto(new URL("/__step6-effects", base).href);
    const result = await page.evaluate(async (kind) => {
      const { BattleEngine } = await import("/src/expedition/battle/engine.ts");
      const { BattleRenderer } =
        await import("/src/expedition/rendering/renderer.ts");
      const { trialSetup } = await import("/src/expedition/trials/setup.ts");
      const { unitKinds } = await import("/src/expedition/model.ts");
      const setup = trialSetup(kind === "reform" ? "B" : "A", "warrior", 1, {
        showcase: true,
        loadout: kind === "reform" ? "flank" : "line",
      });
      const engine = new BattleEngine({
        ...setup,
        ...(kind === "stress"
          ? {
              roster: Array.from({ length: 1000 }, (_, id) => ({
                id,
                kind: unitKinds[id % 4],
                wounded: false,
              })),
              enemies: unitKinds.map((kind) => ({ kind, count: 250 })),
            }
          : {}),
        runUpgrades:
          kind === "reform"
            ? { "rider-reform": 1, breakthrough: 1 }
            : kind === "stress"
              ? { "shield-cover": 2, "combined-arms": 1, "focused-volley": 1 }
              : { "piercing-arrows": 1 },
      });
      const renderer = new BattleRenderer(document.querySelector("#battle"));
      const lods = [];
      for (let lod = 0; lod < 5; lod++) {
        renderer.render(engine.view, true, lod);
        lods.push({ ...renderer.audit });
      }
      let found = false,
        maximumAuraQueries = 0;
      const sim = [],
        draw = [];
      for (
        let t = 0;
        t < (kind === "stress" ? 200 : 700) && !engine.result;
        t++
      ) {
        const start = performance.now();
        engine.step();
        sim.push(performance.now() - start);
        maximumAuraQueries = Math.max(
          maximumAuraQueries,
          engine.combat.guards.queriesLastTick,
        );
        if (
          kind === "pierce" &&
          engine.combat.impacts.some(
            (i) => i.projectilePath?.hitIds.length === 1,
          )
        )
          found = true;
        if (
          kind === "reform" &&
          engine.store.units.some((u) => u.recharge && u.moving)
        )
          found = true;
        if (found && kind !== "stress") break;
        if (t % 5 === 0) {
          const startDraw = performance.now();
          renderer.render(engine.view, false, undefined, { shake: false });
          draw.push(performance.now() - startDraw);
        }
      }
      renderer.render(engine.view, false, undefined, { shake: false });
      window.step6Fixture = { engine, renderer };
      const report = (values) => {
        const sorted = [...values].sort((a, b) => a - b);
        return {
          mean: values.reduce((a, b) => a + b, 0) / Math.max(1, values.length),
          p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
        };
      };
      const pixels = renderer.canvas
        .getContext("2d")
        .getImageData(0, 0, 960, 1120).data;
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 400)
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
      return {
        kind,
        seconds: engine.time,
        found,
        lods,
        audit: { ...renderer.audit },
        pixels: colors.size,
        maximumAuraQueries,
        simulationMs: report(sim),
        renderingMs: report(draw),
        charges: engine.statistics.cavalry[0],
        activePiercingPaths: engine.combat.impacts
          .filter((i) => i.projectilePath)
          .map((i) => ({
            origin: [i.originX, i.originY],
            target: [i.x, i.y],
            hits: i.projectilePath.hitIds.length,
          })),
      };
    }, kind);
    assert.ok(result.pixels > 12);
    assert.equal(result.audit.liveSoldiers, result.audit.drawnSoldiers);
    for (const lod of result.lods)
      assert.equal(lod.liveSoldiers, lod.drawnSoldiers);
    if (kind === "stress") {
      assert.equal(result.lods[0].liveSoldiers, 2000);
      assert.ok(result.maximumAuraQueries <= 256);
    } else assert.ok(result.found, JSON.stringify(result));
    await page.screenshot({ path: path.join(output, `${kind}.png`) });
    scenes.push(result);
  }
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(output, "audit.json"),
    JSON.stringify({ scenes, errors }, null, 2),
  );
  console.log(JSON.stringify({ scenes, errors }));
  await context.close();
} finally {
  await browser.close();
}
