import { describe, expect, it } from "vitest";
import { createDefaultCampaign, createDefaultUi } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import { CountAuditor } from "../src/debug/count-auditor";
import { createPerformanceStage } from "../src/debug/performance-lab";
import { CanvasRenderer } from "../src/rendering/canvas-renderer";

describe("Animation count integrity", () => {
  it("keeps 800 vs 800 as 1,600 logical and rendered soldiers across quality levels", () => {
    const campaign = createDefaultCampaign();
    campaign.armyRoster = { swordsman: 320, phalanx: 240, archer: 240 };
    const engine = new BattleEngine(campaign, createPerformanceStage(800), "standard", { isPerformance: true });
    const renderer = createRenderer();
    const openingCreated = engine.store.createdCount;
    for (const quality of ["low", "medium", "high"] as const) {
      engine.setAnimationQuality(quality);
      const ui = createDefaultUi();
      ui.animationQuality = quality;
      renderer.render({ campaign, ui, battle: engine.battle, soldierStore: engine.store, interpolation: 0 });
      expect(engine.store.createdCount).toBe(openingCreated);
      expect(engine.store.getAliveCount()).toBe(1600);
      expect(renderer.getRenderedSoldierCount()).toBe(1600);
      expect(new CountAuditor().audit(engine.battle, engine.store, renderer.getRenderedSoldierCount()).ok).toBe(true);
    }
  });

  it("advances an 800 vs 800 battle without aggregating, deleting or hiding logical identities", () => {
    const campaign = createDefaultCampaign(1600);
    campaign.armyRoster = { swordsman: 320, phalanx: 240, archer: 240 };
    const engine = new BattleEngine(campaign, createPerformanceStage(800), "standard", {
      isPerformance: true,
      animationQuality: "low"
    });
    const openingCreated = engine.store.createdCount;
    for (let tick = 0; tick < 240 && !engine.battle.result; tick += 1) engine.step(0.05);

    const renderer = createRenderer();
    const ui = createDefaultUi();
    ui.animationQuality = "low";
    renderer.render({ campaign, ui, battle: engine.battle, soldierStore: engine.store, interpolation: 0 });

    expect(openingCreated).toBe(1600);
    expect(engine.store.createdCount).toBe(1600);
    expect(engine.store.countAlive() + engine.store.countDying() + engine.store.countDead()).toBe(1600);
    expect(renderer.getRenderedSoldierCount()).toBe(engine.store.countAlive());
    expect(renderer.getRenderedRemainsCount()).toBe(engine.store.countDead());
    expect(new CountAuditor().audit(
      engine.battle,
      engine.store,
      renderer.getRenderedSoldierCount()
    ).ok).toBe(true);
  });
});

function createRenderer(): CanvasRenderer {
  const renderer = new CanvasRenderer();
  const values: Record<PropertyKey, unknown> = {};
  const context = new Proxy(values, {
    get(target, property) {
      if (Reflect.has(target, property)) return Reflect.get(target, property);
      return () => undefined;
    },
    set(target, property, value) {
      return Reflect.set(target, property, value);
    }
  }) as unknown as CanvasRenderingContext2D;
  const canvas = { width: 1200, height: 1600, style: {}, getContext: () => context } as unknown as HTMLCanvasElement;
  renderer.initialize(canvas);
  return renderer;
}
