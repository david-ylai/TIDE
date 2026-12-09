/* global process,console,document,performance,setTimeout */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { runProfileAudit } from "./profile-v31-performance.mjs";
const url = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:5175/";
const profileIndex = process.argv.indexOf("--profile");
if (profileIndex >= 0) {
  await runProfileAudit(url, process.argv[profileIndex + 1]);
} else {
  const horde = process.argv.includes("--horde");
  const convergence = process.argv.includes("--convergence");
  const browser = await chromium.launch({
    headless: true,
    channel: process.platform === "win32" ? "msedge" : undefined,
  });
  const rows = [];
  try {
    for (const viewport of [
      { width: 1366, height: 768 },
      { width: 390, height: 844 },
    ]) {
      const context = await browser.newContext({ viewport }),
        page = await context.newPage();
      await page.route("**/?isolated-performance", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><html><body style="margin:0"><canvas style="width:100vw;height:100vh;object-fit:contain"></canvas></body></html>',
        }),
      );
      await page.goto(`${url}?isolated-performance`);
      for (const [friendly, enemy] of convergence
        ? [
            [800, 800],
            [1000, 1000],
          ]
        : horde
          ? [
              [400, 400],
              [800, 800],
              [2500, 5040],
            ]
          : [
              [200, 300],
              [800, 800],
              [800, 1200],
              [1000, 1000],
              [1000, 1500],
              [2500, 3750],
            ]) {
        const report = await page.evaluate(
          async ({ friendly, enemy, horde }) => {
            const { newProgress, newRegimentRun, battleSetup } =
              await import("/src/expedition/campaign/progress.ts");
            const { buyRegiment, reinforceRegiment, expandRegiment } =
              await import("/src/expedition/campaign/regiments.ts");
            const { BattleEngine } =
              await import("/src/expedition/battle/engine.ts");
            const { BattleRenderer } =
              await import("/src/expedition/rendering/renderer.ts");
            const { unitKinds } = await import("/src/expedition/model.ts");
            const run = newRegimentRun(
              newProgress().profile,
              "warrior",
              "performance",
            );
            run.stage = 14;
            run.gold = 1000000;
            for (const g of run.regiments) {
              while (g.capacity < 50) expandRegiment(run, g.regimentId);
              reinforceRegiment(run, g.regimentId, 50);
            }
            let index = 0;
            while (run.roster.length < friendly) {
              buyRegiment(run, unitKinds[index++ % 4]);
              const g = run.regiments.at(-1);
              while (g.capacity < 50 && run.roster.length < friendly)
                expandRegiment(run, g.regimentId);
              reinforceRegiment(
                run,
                g.regimentId,
                Math.min(40, friendly - run.roster.length),
              );
            }
            const battle = new BattleEngine({
              ...battleSetup(run),
              terrain: horde && enemy !== 5040 ? "highland" : "plains",
              highlandId: horde && enemy !== 5040 ? "twin-rear" : undefined,
              enemies: [
                { kind: "infantry", count: Math.round(enemy * 0.5) },
                { kind: "spearman", count: Math.round(enemy * 0.2) },
                { kind: "archer", count: Math.round(enemy * 0.2) },
                {
                  kind: "cavalry",
                  count:
                    enemy -
                    Math.round(enemy * 0.5) -
                    Math.round(enemy * 0.2) * 2,
                },
              ],
            });
            const renderer = new BattleRenderer(
                document.querySelector("canvas"),
              ),
              lodCounts = [];
            const counts = [0, 1].map((team) => ({
              ordinary: battle.store.units.filter(
                (u) => u.team === team && !u.hero && !u.leader,
              ).length,
              leaders: battle.store.units.filter(
                (u) => u.team === team && u.leader,
              ).length,
              heroes: battle.store.units.filter(
                (u) => u.team === team && u.hero,
              ).length,
            }));
            const uniqueIds = new Set(battle.store.units.map((u) => u.id)).size;
            for (let lod = 0; lod <= 4; lod++) {
              renderer.render(battle.view, false, lod);
              lodCounts.push({ ...renderer.audit });
            }
            const simulation = [],
              rendering = [];
            for (let t = 0; t < 220; t++) {
              const start = performance.now();
              battle.step();
              const mid = performance.now();
              renderer.render(battle.view);
              const end = performance.now();
              if (t >= 20) {
                simulation.push(mid - start);
                rendering.push(end - mid);
              }
              if (t % 20 === 0)
                await new Promise((resolve) => setTimeout(resolve, 0));
            }
            const summarize = (values) => {
              values.sort((a, b) => a - b);
              return {
                meanMs: values.reduce((a, b) => a + b, 0) / values.length,
                p95Ms: values[Math.floor(values.length * 0.95)],
              };
            };
            return {
              friendly,
              enemy,
              created: battle.store.units.length,
              counts,
              uniqueIds,
              lodCounts,
              simulation: summarize(simulation),
              rendering: summarize(rendering),
              live: [...battle.store.alive],
              dead: [...battle.store.dead],
              audit: { ...renderer.audit },
              sampleTicks: 200,
              simulationSeconds: battle.time,
              guards: battle.store.units.filter((u) => u.garrison).length,
            };
          },
          { friendly, enemy, horde },
        );
        assert.equal(report.counts[0].ordinary, friendly);
        assert.equal(report.counts[1].ordinary, enemy);
        assert.equal(report.counts[0].heroes, 1);
        assert.equal(report.counts[1].heroes, 0);
        const bodies =
          friendly +
          enemy +
          report.counts[0].leaders +
          report.counts[1].leaders;
        assert.equal(report.created, bodies + 1);
        assert.equal(report.uniqueIds, report.created);
        for (const lod of report.lodCounts) {
          assert.equal(lod.liveSoldiers, bodies);
          assert.equal(lod.drawnSoldiers, bodies);
          assert.equal(lod.drawnHero, 1);
        }
        assert.equal(
          report.audit.drawnSoldiers,
          report.live[0] + report.live[1],
        );
        assert.equal(
          report.live[0] + report.dead[0],
          friendly + report.counts[0].leaders,
        );
        assert.equal(
          report.live[1] + report.dead[1],
          enemy + report.counts[1].leaders,
        );
        rows.push({ viewport, ...report });
        console.info(JSON.stringify(rows.at(-1)));
      }
      await context.close();
    }
    await mkdir("docs/audit-data", { recursive: true });
    await writeFile(
      `docs/audit-data/v31-${convergence ? "convergence-" : horde ? "horde-" : ""}performance.json`,
      JSON.stringify(
        {
          environment:
            "Desktop Edge, desktop and phone-sized viewports; not a physical phone benchmark",
          scope:
            "First 11 simulation seconds, including initial advance; separate complete-battle audit checks resolution",
          mediaCaptured: false,
          rows,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
  }
}
