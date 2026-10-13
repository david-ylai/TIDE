import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createDefaultCampaign, createDefaultUi } from "../src/app/game-state";
import type { CampaignState } from "../src/app/game-types";
import { BattleEngine } from "../src/battle/battle-engine";
import { FixedTimestep } from "../src/battle/fixed-timestep";
import { balance } from "../src/data/balance";
import { CountAuditor } from "../src/debug/count-auditor";
import { createPerformanceRoster, createPerformanceStage } from "../src/debug/performance-lab";
import { CanvasRenderer } from "../src/rendering/canvas-renderer";
import { selectLod } from "../src/rendering/lod-controller";

interface CountSnapshot {
  label: string;
  tick: number;
  playerAlive: number;
  enemyAlive: number;
  storePlayerAlive: number;
  storeEnemyAlive: number;
  battleStatsPlayerAlive: number;
  battleStatsEnemyAlive: number;
  playerDeaths: number;
  enemyDeaths: number;
  groupLogicalAlive: number;
  storeAlive: number;
  rendered: number;
  lod: number;
  auditOk: boolean;
  auditMessage: string;
}

interface ScenarioResult {
  requestedPerSide: number;
  initializationMs: number;
  firstRenderMs: number;
  opening: CountSnapshot;
  during: CountSnapshot;
  afterDeath: CountSnapshot;
  deathObserved: boolean;
  paused: {
    tickBefore: number;
    tickAfter: number;
    aliveBefore: number;
    aliveAfter: number;
    stable: boolean;
    snapshot: CountSnapshot;
  };
  speedChanges: Array<{
    speed: 1 | 2 | 4;
    fixedTimestepStepsFor100ms: number;
    countSnapshot: CountSnapshot;
  }>;
}

interface ScaleProbe {
  requestedPerSide: number;
  totalCreated: number;
  totalAlive: number;
  rendered: number;
  lod: number;
  initializationMs: number;
  renderMs: number;
  heapUsedBytes: number | null;
  auditOk: boolean;
}

const outputPath = resolve(process.argv[2] ?? "review_output/soldier-check.json");
const renderer = createRenderer();
const scenarios = [100, 400, 800, 1000].map(count => runScenario(count, renderer));
const scaleProbes = [100, 400, 800, 1000, 2500].map(count => runScaleProbe(count, renderer));
const report = {
  generatedAt: new Date().toISOString(),
  runtime: {
    node: process.version,
    platform: process.platform,
    architecture: process.arch,
    simulationHz: balance.simulationHz,
    browserFpsMeasured: false
  },
  methodology: {
    engine: "BattleEngine",
    store: "SoldierStore",
    renderer: "CanvasRenderer with a no-op CanvasRenderingContext2D",
    renderedDefinition: "CanvasRenderer.getRenderedSoldierCount() after the actual per-soldier render loop",
    limitation: "This deterministic Node probe measures initialization and one-frame render time, not browser FPS or GPU frame time."
  },
  scenarios,
  scaleProbes
};

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify({
  scenarios: scenarios.map(item => ({
    requestedPerSide: item.requestedPerSide,
    openingAudit: item.opening.auditOk,
    afterDeathAudit: item.afterDeath.auditOk,
    deathObserved: item.deathObserved,
    pausedStable: item.paused.stable
  })),
  scaleProbes: scaleProbes.map(item => ({
    requestedPerSide: item.requestedPerSide,
    rendered: item.rendered,
    auditOk: item.auditOk
  }))
}, null, 2));

function runScenario(requestedPerSide: number, sharedRenderer: CanvasRenderer): ScenarioResult {
  const campaign = createCampaign(requestedPerSide);
  const initializationStarted = performance.now();
  const engine = new BattleEngine(campaign, createPerformanceStage(requestedPerSide), "standard");
  const initializationMs = performance.now() - initializationStarted;

  const firstRenderStarted = performance.now();
  const opening = snapshot("opening", engine, campaign, sharedRenderer);
  const firstRenderMs = performance.now() - firstRenderStarted;

  for (let tick = 0; tick < 60 && !engine.battle.result; tick += 1) engine.step(1 / balance.simulationHz);
  const during = snapshot("during", engine, campaign, sharedRenderer);

  const openingAlive = opening.storeAlive;
  let guard = 0;
  while (engine.store.getAliveCount() === openingAlive && !engine.battle.result && guard < 2400) {
    engine.step(1 / balance.simulationHz);
    guard += 1;
  }
  const afterDeath = snapshot("after-first-death", engine, campaign, sharedRenderer);
  const deathObserved = afterDeath.storeAlive < openingAlive;

  engine.battle.paused = true;
  const tickBefore = engine.battle.simulationTick;
  const aliveBefore = engine.store.getAliveCount();
  engine.step(1 / balance.simulationHz);
  const tickAfter = engine.battle.simulationTick;
  const aliveAfter = engine.store.getAliveCount();
  const pausedSnapshot = snapshot("paused", engine, campaign, sharedRenderer);
  engine.battle.paused = false;

  const speedChanges = ([1, 2, 4] as const).map(speed => {
    engine.battle.speed = speed;
    const fixedTimestep = new FixedTimestep(1 / balance.simulationHz);
    let steps = 0;
    fixedTimestep.consume(0.1, speed, () => {
      steps += 1;
    });
    return {
      speed,
      fixedTimestepStepsFor100ms: steps,
      countSnapshot: snapshot(`speed-${speed}x`, engine, campaign, sharedRenderer)
    };
  });

  return {
    requestedPerSide,
    initializationMs: round(initializationMs),
    firstRenderMs: round(firstRenderMs),
    opening,
    during,
    afterDeath,
    deathObserved,
    paused: {
      tickBefore,
      tickAfter,
      aliveBefore,
      aliveAfter,
      stable: tickBefore === tickAfter && aliveBefore === aliveAfter,
      snapshot: pausedSnapshot
    },
    speedChanges
  };
}

function runScaleProbe(requestedPerSide: number, sharedRenderer: CanvasRenderer): ScaleProbe {
  const campaign = createCampaign(requestedPerSide);
  const initStarted = performance.now();
  const engine = new BattleEngine(campaign, createPerformanceStage(requestedPerSide), "standard");
  const initializationMs = performance.now() - initStarted;
  const renderStarted = performance.now();
  sharedRenderer.render({
    campaign,
    ui: createDefaultUi(),
    battle: engine.battle,
    soldierStore: engine.store,
    interpolation: 0
  });
  const renderMs = performance.now() - renderStarted;
  const rendered = sharedRenderer.getRenderedSoldierCount();
  const audit = new CountAuditor().audit(engine.battle, engine.store, rendered);
  return {
    requestedPerSide,
    totalCreated: engine.store.createdCount,
    totalAlive: engine.store.getAliveCount(),
    rendered,
    lod: selectLod(engine.store.getAliveCount()),
    initializationMs: round(initializationMs),
    renderMs: round(renderMs),
    heapUsedBytes: typeof process.memoryUsage === "function" ? process.memoryUsage().heapUsed : null,
    auditOk: audit.ok
  };
}

function snapshot(label: string, engine: BattleEngine, campaign: CampaignState, sharedRenderer: CanvasRenderer): CountSnapshot {
  sharedRenderer.render({
    campaign,
    ui: createDefaultUi(),
    battle: engine.battle,
    soldierStore: engine.store,
    interpolation: 0
  });
  const rendered = sharedRenderer.getRenderedSoldierCount();
  const audit = new CountAuditor().audit(engine.battle, engine.store, rendered);
  const playerAlive = engine.battle.playerGroups.reduce((sum, group) => sum + group.aliveCount, 0);
  const enemyAlive = engine.battle.enemyGroups.reduce((sum, group) => sum + group.aliveCount, 0);
  let storePlayerAlive = 0;
  let storeEnemyAlive = 0;
  for (let id = 0; id < engine.store.createdCount; id += 1) {
    if (!engine.store.aliveFlags[id]) continue;
    if (engine.store.sideIds[id] === 0) storePlayerAlive += 1;
    else storeEnemyAlive += 1;
  }
  const battleStatsPlayerAlive = engine.battle.battleStatistics.alivePlayerSoldiers;
  const battleStatsEnemyAlive = engine.battle.battleStatistics.aliveEnemySoldiers;
  const fullAuditOk = audit.ok
    && playerAlive === storePlayerAlive
    && enemyAlive === storeEnemyAlive
    && playerAlive === battleStatsPlayerAlive
    && enemyAlive === battleStatsEnemyAlive;
  return {
    label,
    tick: engine.battle.simulationTick,
    playerAlive,
    enemyAlive,
    storePlayerAlive,
    storeEnemyAlive,
    battleStatsPlayerAlive,
    battleStatsEnemyAlive,
    playerDeaths: engine.battle.battleStatistics.playerDeaths,
    enemyDeaths: engine.battle.battleStatistics.enemyDeaths,
    groupLogicalAlive: playerAlive + enemyAlive,
    storeAlive: engine.store.getAliveCount(),
    rendered,
    lod: selectLod(engine.store.getAliveCount()),
    auditOk: fullAuditOk,
    auditMessage: fullAuditOk
      ? "group, BattleState statistics, SoldierStore and renderer counts match"
      : `${audit.message}; sides groups=${playerAlive}/${enemyAlive}, store=${storePlayerAlive}/${storeEnemyAlive}, stats=${battleStatsPlayerAlive}/${battleStatsEnemyAlive}`
  };
}

function createCampaign(requestedPerSide: number): CampaignState {
  const campaign = createDefaultCampaign(20260716 + requestedPerSide);
  campaign.armyRoster = createPerformanceRoster(requestedPerSide);
  return campaign;
}

function createRenderer(): CanvasRenderer {
  const renderer = new CanvasRenderer();
  const context = createContext();
  const canvas = {
    width: balance.battleWidth,
    height: balance.battleHeight,
    style: {},
    getContext: () => context
  } as unknown as HTMLCanvasElement;
  renderer.initialize(canvas);
  return renderer;
}

function createContext(): CanvasRenderingContext2D {
  const values: Record<PropertyKey, unknown> = {};
  return new Proxy(values, {
    get(target, property) {
      if (Reflect.has(target, property)) return Reflect.get(target, property);
      return () => undefined;
    },
    set(target, property, value) {
      return Reflect.set(target, property, value);
    }
  }) as unknown as CanvasRenderingContext2D;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
