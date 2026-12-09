/* global document,performance,setTimeout,crypto,TextEncoder,process,console */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { cpus, platform, release } from "node:os";
import { chromium } from "playwright";

const scenarios = [
  { id: "1000v1000", friendly: 1000, enemy: 1000, seed: 3101000 },
  { id: "2500v5040", friendly: 2500, enemy: 5040, seed: 3107540 },
  { id: "settlement-control", friendly: 40, enemy: 6, seed: 3100040 },
];

// Runs through the production engine. Only timing boundaries and index rebuilds
// are observed; no alternate step, collision or damage implementation is used.
async function measureScene(config) {
  const {
    newProgress,
    newRegimentRun,
    battleSetup,
    beginBattle,
    settleBattle,
  } = await import("/src/expedition/campaign/progress.ts");
  const { buyRegiment, reinforceRegiment, expandRegiment } =
    await import("/src/expedition/campaign/regiments.ts");
  const { BattleEngine } = await import("/src/expedition/battle/engine.ts");
  const { BattleRenderer } =
    await import("/src/expedition/rendering/renderer.ts");
  const { unitKinds } = await import("/src/expedition/model.ts");
  const progress = newProgress();
  const run = newRegimentRun(progress.profile, "warrior", "performance");
  progress.run = run;
  run.stage = config.friendly >= 1000 ? 14 : 0;
  run.gold = 1000000;
  if (config.friendly >= 1000) {
    for (const g of run.regiments) {
      while (g.capacity < 50) {
        if (!expandRegiment(run, g.regimentId))
          throw new Error("Cannot expand benchmark regiment");
      }
      reinforceRegiment(run, g.regimentId, 50);
    }
    let index = 0;
    while (run.roster.length < config.friendly) {
      if (!buyRegiment(run, unitKinds[index++ % 4]))
        throw new Error("Cannot recruit benchmark regiment");
      const g = run.regiments.at(-1);
      while (g.capacity < 50 && run.roster.length < config.friendly) {
        if (!expandRegiment(run, g.regimentId))
          throw new Error("Cannot fill benchmark regiment");
      }
      reinforceRegiment(
        run,
        g.regimentId,
        Math.min(40, config.friendly - run.roster.length),
      );
    }
  }
  const enemies =
    config.friendly < 1000
      ? [{ kind: "infantry", count: config.enemy }]
      : [
          { kind: "infantry", count: Math.round(config.enemy * 0.5) },
          { kind: "spearman", count: Math.round(config.enemy * 0.2) },
          { kind: "archer", count: Math.round(config.enemy * 0.2) },
          {
            kind: "cavalry",
            count:
              config.enemy -
              Math.round(config.enemy * 0.5) -
              Math.round(config.enemy * 0.2) * 2,
          },
        ];
  const battle = new BattleEngine({
    ...battleSetup(run),
    terrain: "plains",
    highlandId: undefined,
    seed: config.seed,
    enemies,
  });
  if (!beginBattle(run)) throw new Error("Cannot begin benchmark battle");
  const renderer = new BattleRenderer(document.querySelector("canvas"));
  await renderer.cache.ready;
  const canonical = (value) =>
    JSON.stringify(value, (key, v) =>
      key === "sessionId" || key === "eventId"
        ? undefined
        : v instanceof Map
          ? [...v]
          : v instanceof Set
            ? [...v]
            : v,
    );
  const hash = async (value) =>
    [
      ...new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(canonical(value)),
        ),
      ),
    ]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("");
  const state = () => ({
    units: battle.store.units,
    squads: battle.squads,
    commands: battle.regimentalFormation.commands,
    alive: battle.store.alive,
    dead: battle.store.dead,
    impacts: battle.combat.impacts,
    statistics: battle.statistics,
    result: battle.result,
    tick: battle.tick,
  });
  const counts = [0, 1].map((team) => ({
    ordinary: battle.store.units.filter(
      (u) => u.team === team && !u.hero && !u.leader,
    ).length,
    leaders: battle.store.units.filter((u) => u.team === team && u.leader)
      .length,
    heroes: battle.store.units.filter((u) => u.team === team && u.hero).length,
  }));
  const lodAudit = async () => {
    const before = await hash(state());
    const expected = battle.store.units
      .filter((u) => u.hp > 0)
      .map((u) => u.id)
      .sort((a, b) => a - b);
    const rows = [];
    const original = renderer.cache.draw.bind(renderer.cache);
    let ids = [];
    renderer.cache.draw = (...args) => {
      if (args[1].hp > 0) ids.push(args[1].id);
      return original(...args);
    };
    try {
      for (let lod = 0; lod <= 4; lod++) {
        ids = [];
        renderer.render(battle.view, false, lod);
        if (
          JSON.stringify(ids.sort((a, b) => a - b)) !== JSON.stringify(expected)
        )
          throw new Error("Live draw IDs mismatch at LOD " + lod);
        const audit = { ...renderer.audit };
        if (audit.liveSoldiers !== audit.drawnSoldiers)
          throw new Error("Draw count mismatch");
        rows.push({
          ...audit,
          uniqueLiveIds: new Set(ids).size,
          liveIdHash: await hash(ids),
        });
      }
    } finally {
      renderer.cache.draw = original;
    }
    if (before !== (await hash(state())))
      throw new Error("Renderer mutated battle state");
    return rows;
  };
  const initialLods = await lodAudit(),
    initialState = await hash(state());
  let firstMeleeAt = null,
    meleeHits = 0,
    phase = null,
    phaseAt = 0;
  let elapsed = {},
    nestedIndex = 0;
  const facts = [],
    frames = [],
    checkpoints = [];
  battle.events.subscribe((event) => {
    facts.push(event);
    if (
      event.type === "damage" &&
      event.observation &&
      !event.observation.source.hero &&
      event.observation.source.kind !== "archer"
    ) {
      firstMeleeAt ??= battle.time;
      meleeHits++;
    }
  });
  const observer = {
    begin(next) {
      const now = performance.now();
      if (phase) elapsed[phase] = (elapsed[phase] ?? 0) + now - phaseAt;
      phase = next;
      phaseAt = now;
    },
    end() {
      const now = performance.now();
      elapsed[phase] = (elapsed[phase] ?? 0) + now - phaseAt;
      phase = null;
    },
  };
  const rebuild = battle.index.rebuild.bind(battle.index);
  battle.index.rebuild = (...args) => {
    const start = performance.now();
    const value = rebuild(...args);
    if (phase === "collision") nestedIndex += performance.now() - start;
    return value;
  };
  for (let tick = 0; tick < 300 && !battle.result; tick++) {
    elapsed = {};
    nestedIndex = 0;
    const start = performance.now();
    battle.step(false, observer);
    const stepped = performance.now();
    renderer.render(battle.view);
    const rendered = performance.now();
    if (tick >= 20)
      frames.push({
        time: battle.time,
        movement: elapsed.movement,
        spatial: elapsed.spatial + nestedIndex,
        collision: Math.max(0, elapsed.collision - nestedIndex),
        motion: elapsed.motion,
        combat: elapsed.combat,
        result: elapsed.result,
        simulation: stepped - start,
        rendering: rendered - stepped,
      });
    if ((tick + 1) % 100 === 0 || battle.result)
      checkpoints.push({ tick: battle.tick, state: await hash(state()) });
    if (tick % 20 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const summarize = (list) => {
    const values = [...list].sort((a, b) => a - b);
    return {
      meanMs: values.reduce((n, v) => n + v, 0) / values.length,
      p95Ms: values[Math.ceil(values.length * 0.95) - 1],
    };
  };
  const metrics = (selected) =>
    Object.fromEntries(
      [
        "movement",
        "spatial",
        "collision",
        "motion",
        "combat",
        "result",
        "simulation",
        "rendering",
      ].map((key) => [key, summarize(selected.map((f) => f[key]))]),
    );
  const finalLods = await lodAudit();
  const finalState = await hash(state());
  let settlement = { status: "notCompletedWithin15Seconds" };
  if (battle.result) {
    if (!settleBattle(progress, battle.result))
      throw new Error("Settlement rejected");
    settlement = {
      status: "settled",
      result: battle.result,
      progress: await hash(progress),
      recovered: run.result.recoveredRosterIds?.length ?? 0,
      gold: run.gold,
      roster: run.roster.length,
      leaders: run.regiments.length,
    };
  }
  const contact = frames.filter(
    (f) => firstMeleeAt !== null && f.time >= firstMeleeAt,
  );
  return {
    ...config,
    counts,
    created: battle.store.units.length,
    uniqueIds: new Set(battle.store.units.map((u) => u.id)).size,
    seconds: battle.time,
    ticks: battle.tick,
    firstMeleeAt,
    meleeHits,
    live: [...battle.store.alive],
    dead: [...battle.store.dead],
    result: battle.result,
    settlement,
    sampleFrames: frames.length,
    contactFrames: contact.length,
    wholeWindow: metrics(frames),
    contact: contact.length ? metrics(contact) : null,
    initialLods,
    finalLods,
    fingerprints: {
      initial: initialState,
      checkpoints,
      final: finalState,
      events: await hash(facts),
    },
    eventCount: facts.length,
  };
}

export async function runProfileAudit(url, label) {
  assert.ok(["before", "after"].includes(label), "Use --profile before|after");
  const baseline =
    label === "after"
      ? JSON.parse(
          await readFile("docs/audit-data/v31-performance-before.json", "utf8"),
        )
      : null;
  const browser = await chromium.launch({
    headless: true,
    channel: process.platform === "win32" ? "msedge" : undefined,
  });
  const rows = [];
  try {
    for (const config of scenarios) {
      const context = await browser.newContext({
        viewport: { width: 1366, height: 768 },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      await page.route("**/?isolated-performance", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><html><body style="margin:0"><canvas style="width:100vw;height:100vh"></canvas></body></html>',
        }),
      );
      await page.goto(`${url}?isolated-performance`);
      const row = await page.evaluate(measureScene, config);
      assert.equal(row.counts[0].ordinary, config.friendly);
      assert.equal(row.counts[1].ordinary, config.enemy);
      assert.equal(row.counts[0].heroes, 1);
      assert.equal(row.uniqueIds, row.created);
      for (const team of [0, 1])
        assert.equal(
          row.live[team] + row.dead[team],
          row.counts[team].ordinary + row.counts[team].leaders,
        );
      if (config.friendly >= 1000) {
        assert.equal(row.ticks, 300);
        assert.ok(
          row.contactFrames > 0 && row.meleeHits > 0,
          "Must include actual front contact",
        );
      } else
        assert.equal(
          row.settlement.status,
          "settled",
          "Control must naturally settle within the window",
        );
      if (baseline) {
        const old = baseline.rows.find((r) => r.id === row.id);
        for (const key of [
          "counts",
          "created",
          "uniqueIds",
          "seconds",
          "ticks",
          "firstMeleeAt",
          "meleeHits",
          "live",
          "dead",
          "result",
          "settlement",
          "initialLods",
          "finalLods",
          "fingerprints",
          "eventCount",
        ])
          assert.deepEqual(
            row[key],
            old[key],
            `${config.id}: ${key} behavior changed`,
          );
        row.matchesBaseline = true;
      }
      rows.push(row);
      console.info(
        JSON.stringify({
          id: row.id,
          label,
          simulation: row.contact?.simulation,
          phases: row.contact,
          firstMeleeAt: row.firstMeleeAt,
          dead: row.dead,
          live: row.live,
          matchesBaseline: row.matchesBaseline,
          settlement: row.settlement.status,
        }),
      );
      await context.close();
    }
    const sourceHashes = {};
    for (const file of (await readdir("src/expedition/battle")).filter((f) =>
      f.endsWith(".ts"),
    ))
      sourceHashes[file] = createHash("sha256")
        .update(await readFile(`src/expedition/battle/${file}`))
        .digest("hex");
    await mkdir("docs/audit-data", { recursive: true });
    await writeFile(
      `docs/audit-data/v31-performance-${label}.json`,
      JSON.stringify(
        {
          format: 1,
          label,
          environment: {
            os: `${platform()} ${release()}`,
            cpu: cpus()[0].model,
            browser: browser.version(),
            viewport: [1366, 768],
            dpr: 1,
            concurrentValidation: false,
          },
          method: {
            fixedHz: 20,
            maxSeconds: 15,
            warmupTicks: 20,
            seeded: true,
            skills: false,
            spatial:
              "All index rebuilds, including collision-owned rebuilds; query cost stays in caller phase",
            collision:
              "Exclusive of nested index rebuilds; all three existing passes",
            contact:
              "First real non-hero melee damage through the end of the 15-second window",
            fingerprints:
              "Exact unit/squad/command/impact snapshots and full gameplay events; session IDs excluded",
            settlement:
              "Large windows may not finish; a separate small natural victory checks settlement",
            mediaCaptured: false,
          },
          sourceHashes,
          rows,
          target: {
            id: "1000v1000",
            contactSimulationP95LimitMs: 50,
            met: rows[0].contact.simulation.p95Ms <= 50,
          },
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await browser.close();
  }
}
