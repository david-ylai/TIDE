import { describe, expect, it } from "vitest";
import type { BattleState } from "../src/app/game-types";
import { createDefaultCampaign, createDefaultUi } from "../src/app/game-state";
import { createArmyGroup } from "../src/army/army-group";
import { SoldierStore } from "../src/army/soldier-store";
import { BattleEngine } from "../src/battle/battle-engine";
import { createBattleStatistics } from "../src/battle/battle-state";
import { createPerformanceStage } from "../src/debug/performance-lab";
import { CountAuditor } from "../src/debug/count-auditor";
import { CanvasRenderer } from "../src/rendering/canvas-renderer";

describe("Rendering pipeline", () => {
  it("actually renders all 1,600 soldiers in the 800 vs 800 lab", () => {
    const campaign = createDefaultCampaign();
    campaign.armyRoster = { swordsman: 800, phalanx: 0, archer: 0 };
    const engine = new BattleEngine(campaign, createPerformanceStage(800), "standard");
    const renderer = createRenderer();
    renderer.render({ campaign, ui: createDefaultUi(), battle: engine.battle, soldierStore: engine.store, interpolation: 0 });
    expect(engine.store.getAliveCount()).toBe(1600);
    expect(renderer.getRenderedSoldierCount()).toBe(1600);
    expect(new CountAuditor().audit(engine.battle, engine.store, renderer.getRenderedSoldierCount()).ok).toBe(true);
  });

  it("renders a selected hero separately from the soldier count", () => {
    const campaign = createDefaultCampaign();
    campaign.selectedHeroId = "warrior";
    const engine = new BattleEngine(campaign, createPerformanceStage(20), "standard");
    const renderer = createRenderer();
    renderer.render({ campaign, ui: createDefaultUi(), battle: engine.battle, soldierStore: engine.store, interpolation: 0 });
    expect(renderer.getRenderedHeroCount()).toBe(1);
    expect(renderer.getRenderedSoldierCount()).toBe(44);
  });

  it("keeps one rendered soldier per logical soldier across all LOD bands", () => {
    const renderer = createRenderer();
    const campaign = createDefaultCampaign();
    for (const count of [100, 101, 301, 801, 2001]) {
      const store = new SoldierStore(count);
      store.createBatch(1, 0, "player", count, 600, 800, Array.from({ length: count }, () => ({ x: 0, y: 0 })));
      const battle = createBattle(count);
      renderer.render({ campaign, ui: createDefaultUi(), battle, soldierStore: store, interpolation: 0 });
      expect(renderer.getRenderedSoldierCount()).toBe(count);
    }
  });
});

function createRenderer(): CanvasRenderer {
  const renderer = new CanvasRenderer();
  const context = createContext();
  const canvas = {
    width: 1200,
    height: 1600,
    style: {},
    getContext: () => context
  } as unknown as HTMLCanvasElement;
  renderer.initialize(canvas);
  return renderer;
}

function createBattle(count: number): BattleState {
  const stage = createPerformanceStage(1);
  return {
    battleId: `lod-${count}`,
    stageId: "lod-test",
    stage: { ...stage, id: "lod-test", enemyGroups: [] },
    seed: 1,
    beforeBattleRoster: { swordsman: count, phalanx: 0, archer: 0 },
    selectedHeroId: null,
    elapsedTime: 0,
    simulationTick: 0,
    paused: false,
    speed: 1,
    result: null,
    resultFinalized: false,
    isPerformance: true,
    playerGroups: [createArmyGroup(1, "player", "swordsman", count, 600, 800, "standard")],
    enemyGroups: [],
    hero: null,
    attackEvents: [],
    animationQuality: "medium",
    animationLabMode: "mixed",
    animationMetrics: {
      activeFullAnimations: 0,
      simplifiedAnimations: 0,
      idleSoldiers: count,
      frontlineSoldiers: 0,
      animationUpdateMs: 0,
      memoryEstimateBytes: 0
    },
    projectiles: [],
    effects: [],
    battleStatistics: createBattleStatistics(count, 0)
  };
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
