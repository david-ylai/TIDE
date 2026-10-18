/* global process,console,document,window */
import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const url = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:5175/";
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("**/?assault-pixels", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<html><body style="margin:0"><canvas style="width:100vw;height:100vh;object-fit:contain"></canvas></body></html>',
    }),
  );
  await page.goto(`${url}?assault-pixels`);
  const report = await page.evaluate(async () => {
    const { UnitFrameCache } =
      await import("/src/expedition/rendering/unit-cache.ts");
    const { unitKinds } = await import("/src/expedition/model.ts");
    const cache = new UnitFrameCache();
    await cache.ready;
    const equipment = [];
    for (const kind of unitKinds)
      for (let lod = 0; lod <= 4; lod++) {
        const hashes = [];
        for (let tier = 1; tier <= 3; tier++) {
          const frame = cache.get(kind, 0, "idle", lod, 0, 0, tier),
            bytes = frame.getContext("2d").getImageData(0, 0, 64, 64).data;
          let hash = 2166136261;
          for (const v of bytes) hash = Math.imul(hash ^ v, 16777619);
          hashes.push(hash >>> 0);
        }
        equipment.push({ kind, lod, hashes });
      }
    const { regimentBattle } =
      await import("/tests/fixtures/regiment-battle.ts");
    const { BattleEngine } = await import("/src/expedition/battle/engine.ts");
    const { BattleRenderer } =
      await import("/src/expedition/rendering/renderer.ts");
    const scenes = [];
    for (const count of [400, 800]) {
      const groups = unitKinds.map((kind) => ({ kind, count: count / 4 }));
      const b = new BattleEngine({
        ...regimentBattle(groups, groups),
        terrain: "highland",
        highlandId: "twin-rear",
      });
      const renderer = new BattleRenderer(document.querySelector("canvas")),
        lods = [];
      for (let lod = 0; lod <= 4; lod++) {
        renderer.render(b.view, false, lod);
        lods.push({ ...renderer.audit });
      }
      for (let tick = 0; tick < 120 && !b.result; tick++) b.step();
      renderer.render(b.view);
      scenes.push({
        count,
        lods,
        after: { ...renderer.audit },
        live: [...b.store.alive],
        dead: [...b.store.dead],
        created: b.store.units.length,
        searches: b.terrain.navigation.searches,
        guards: b.store.units.filter((u) => u.garrison).length,
      });
    }
    return { equipment, scenes };
  });
  for (const row of report.equipment)
    assert.equal(new Set(row.hashes).size, 3, `${row.kind} LOD ${row.lod}`);
  for (const row of report.scenes) {
    assert.equal(row.created, row.count * 2 + 1);
    assert.equal(row.guards, 100);
    for (const lod of row.lods) assert.equal(lod.drawnSoldiers, row.count * 2);
    assert.equal(row.after.drawnSoldiers, row.live[0] + row.live[1]);
    assert.equal(row.live[0] + row.dead[0], row.count);
    assert.equal(row.live[1] + row.dead[1], row.count);
  }
  // Exercise actual controller actions and canvas gestures in a separate saved-game context.
  await page.goto(url);
  await page.locator('[data-action="begin"]').click();
  await page.locator('[data-action="fight"]').click();
  await page.locator('[data-action="pause"]').click();
  const before = await page.evaluate(() => window.tidefrontDiagnostics);
  await page.locator('[data-action="camera-in"]').click();
  const canvas = page.locator("[data-battle-canvas]"),
    box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.55, {
    steps: 5,
  });
  await page.mouse.up();
  await page.locator('[data-action="camera-out"]').click();
  await page.locator('[data-action="camera-reset"]').click();
  const after = await page.evaluate(() => window.tidefrontDiagnostics);
  assert.equal(before.seconds, after.seconds);
  assert.equal(before.live, after.live);
  assert.deepEqual(errors, []);
  await mkdir("docs/audit-data", { recursive: true });
  await writeFile(
    "docs/audit-data/v31-assault-pixels.json",
    JSON.stringify(
      { ...report, errors, mediaCaptured: false, cameraControls: true },
      null,
      2,
    ),
  );
  console.info(
    JSON.stringify({
      equipment: report.equipment.length,
      scenes: report.scenes,
      errors,
      mediaCaptured: false,
      cameraControls: true,
    }),
  );
} finally {
  await browser.close();
}
