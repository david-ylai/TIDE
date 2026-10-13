/* global window, document, performance, requestAnimationFrame */
import { chromium } from "playwright";
import { writeFile, mkdir, readFile } from "node:fs/promises";
import { URL } from "node:url";
import process from "node:process";
import assert from "node:assert/strict";
const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
const output =
  process.argv[2] ?? "docs/rework/baseline-perf-after-feel-pass.json";
const presentationEnabled = process.env.TIDEFRONT_FEEL_PRESENTATION !== "0";
const audioUnlocked = process.env.TIDEFRONT_PERF_AUDIO === "1";
const population = Number(process.env.TIDEFRONT_PERF_POPULATION ?? 1000);
assert.ok(
  Number.isInteger(population) &&
    population > 0 &&
    population <= 1200 &&
    population % 4 === 0,
);
assert.ok(
  presentationEnabled || !audioUnlocked,
  "Unlocked audio requires presentation enabled",
);
const compareIndex = process.argv.indexOf("--compare");
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});
const samples = [],
  errors = [];
try {
  for (let sample = 0; sample < 3; sample++) {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 },
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.route("**/__feel-perf", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<html><body style="margin:0;background:#182d25"><canvas id="battle" style="display:block;height:768px;width:auto"></canvas><button id="unlock" style="position:absolute;top:10px;right:10px">Audio</button></body></html>',
      }),
    );
    await page.goto(new URL("/__feel-perf", base).href);
    const measuring = page.evaluate(
      async ({ presentationEnabled, audioUnlocked, population }) => {
        const { BattleEngine } =
          await import("/src/expedition/battle/engine.ts");
        const { BattleRenderer } =
          await import("/src/expedition/rendering/renderer.ts");
        const { BattleClock } =
          await import("/src/expedition/app/battle-clock.ts");
        const { trialSetup } = await import("/src/expedition/trials/setup.ts");
        const { unitKinds } = await import("/src/expedition/model.ts");
        const { SkillPresentation } =
          await import("/src/expedition/app/skill-presentation.ts");
        const { BattleAudio } =
          await import("/src/expedition/app/battle-audio.ts");
        const engine = new BattleEngine({
          ...trialSetup("A", "warrior", 1, { showcase: true, loadout: "line" }),
          roster: Array.from({ length: population }, (_, id) => ({
            id,
            kind: unitKinds[id % 4],
            wounded: false,
          })),
          enemies: unitKinds.map((kind) => ({ kind, count: population / 4 })),
          enemyScale: 1,
          runUpgrades: {},
        });
        const renderer = new BattleRenderer(document.querySelector("#battle"));
        const feedback = presentationEnabled ? new SkillPresentation() : null;
        feedback?.attach(engine.events, engine.hero.id);
        const audio = presentationEnabled ? new BattleAudio() : null;
        if (audioUnlocked) {
          await new Promise((resolve) => {
            document.querySelector("#unlock").addEventListener(
              "click",
              () => {
                audio.unlock();
                resolve();
              },
              { once: true },
            );
            window.feelUnlockReady = true;
          });
          for (let i = 0; i < 100 && audio.diagnostics.state !== "running"; i++)
            await new Promise(requestAnimationFrame);
          if (audio.diagnostics.state !== "running")
            throw new Error("Native AudioContext did not unlock");
        }
        const lods = [];
        for (let lod = 0; lod < 5; lod++) {
          renderer.render(engine.view, true, lod);
          lods.push({ ...renderer.audit });
        }
        const clock = new BattleClock(),
          sim = [],
          draw = [];
        let peakVoices = 0;
        const run = (seconds) =>
          new Promise((resolve) => {
            let previous = 0,
              start = 0;
            const frame = (now) => {
              if (!start) start = now;
              const elapsed = previous
                ? Math.min(0.25, (now - previous) / 1000)
                : 0;
              previous = now;
              feedback?.advance(elapsed, false, false, clock.speed);
              clock.advance(elapsed, () => {
                const begin = performance.now();
                engine.step();
                sim.push(performance.now() - begin);
                return !engine.result;
              });
              const begin = performance.now();
              const presentation = feedback?.frame(
                engine.time,
                engine.combat.skillReadyAt,
                engine.hero.hp > 0,
                true,
              );
              audio?.consume(engine.view, false, clock.speed, {
                active: true,
                signals: feedback.drainAudioSignals(),
              });
              peakVoices = Math.max(peakVoices, audio?.diagnostics.voices ?? 0);
              renderer.render(engine.view, false, undefined, {
                elapsed,
                shake: false,
                feedback: presentation,
              });
              draw.push(performance.now() - begin);
              if (engine.time >= seconds || engine.result)
                resolve((now - start) / 1000);
              else requestAnimationFrame(frame);
            };
            requestAnimationFrame(frame);
          });
        await run(10);
        const report = (values) => {
          const sorted = [...values].sort((a, b) => a - b);
          return {
            mean: values.reduce((a, b) => a + b, 0) / values.length,
            p95: sorted[Math.floor(sorted.length * 0.95)],
            count: values.length,
          };
        };
        const simulationMs = report(sim),
          renderingMs = report(draw);
        const audit = { ...renderer.audit };
        sim.length = 0;
        draw.length = 0;
        clock.speed = 4;
        const secondsAt = engine.time;
        const wallSeconds = await run(secondsAt + 12);
        window.feelPerf = { engine, renderer };
        const audioReport = audio?.diagnostics;
        feedback?.dispose();
        audio?.dispose();
        return {
          simulationMs,
          renderingMs,
          audit,
          lods,
          secondsAt,
          effectiveSpeed: (engine.time - secondsAt) / wallSeconds,
          fastAudit: { ...renderer.audit },
          audio: audioReport,
          peakVoices,
        };
      },
      { presentationEnabled, audioUnlocked, population },
    );
    if (audioUnlocked) {
      await page.waitForFunction(() => window.feelUnlockReady === true);
      await page.locator("#unlock").click();
    }
    const result = await measuring;
    for (const audit of [result.audit, result.fastAudit, ...result.lods])
      assert.equal(audit.drawnSoldiers, audit.liveSoldiers);
    assert.equal(result.lods[0].liveSoldiers, population * 2);
    assert.ok(result.peakVoices <= 24);
    if (audioUnlocked) assert.equal(result.audio.state, "running");
    samples.push(result);
    await context.close();
  }
  assert.deepEqual(errors, []);
  const mean = (key) =>
    samples.reduce((sum, value) => sum + value[key].mean, 0) / samples.length;
  const report = {
    format: 1,
    presentationEnabled,
    audioUnlocked,
    population,
    method: `3 independent real-rAF ${population}-vs-${population} samples; 10 simulation seconds at 1x followed by 12 simulation seconds requested at 4x; warmed five LODs; audio ${audioUnlocked ? "unlocked by real click" : "locked"}; no screenshots`,
    aggregate: {
      simulationMean: mean("simulationMs"),
      renderingMean: mean("renderingMs"),
      renderingP95: Math.max(...samples.map((s) => s.renderingMs.p95)),
      effectiveSpeed:
        samples.reduce((n, s) => n + s.effectiveSpeed, 0) / samples.length,
    },
    samples,
    errors,
  };
  if (compareIndex >= 0) {
    assert.ok(
      process.argv[compareIndex + 1],
      "--compare requires a baseline path",
    );
    const before = JSON.parse(
      await readFile(process.argv[compareIndex + 1], "utf8"),
    ).aggregate;
    const after = report.aggregate;
    report.comparison = {
      simulationChangePercent:
        (after.simulationMean / before.simulationMean - 1) * 100,
      renderingChangeMs: after.renderingMean - before.renderingMean,
      renderingP95Ms: after.renderingP95,
      effectiveSpeed: after.effectiveSpeed,
    };
  }
  await mkdir("docs/rework", { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + "\n");
  if (report.comparison) {
    assert.ok(
      Math.abs(report.comparison.simulationChangePercent) <= 5,
      JSON.stringify(report.comparison),
    );
    assert.ok(
      report.comparison.renderingChangeMs <= 1.5,
      JSON.stringify(report.comparison),
    );
    assert.ok(
      report.comparison.renderingP95Ms <= 10,
      JSON.stringify(report.comparison),
    );
    assert.ok(
      report.comparison.effectiveSpeed >= 3.2,
      JSON.stringify(report.comparison),
    );
  }
  process.stdout.write(JSON.stringify(report.aggregate) + "\n");
} finally {
  await browser.close();
}
