import { describe, expect, it } from "vitest";
import { createDefaultCampaign, createDefaultUi } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import { createPerformanceStage } from "../src/debug/performance-lab";
import { CameraController, calculateLivingBounds } from "../src/rendering/camera-controller";

describe("Task 02 camera controller", () => {
  it("fits both armies into a finite deployment camera", () => {
    const campaign = createDefaultCampaign();
    campaign.armyRoster = { swordsman: 420, phalanx: 180, archer: 100 };
    const engine = new BattleEngine(campaign, createPerformanceStage(700), "standard");
    const camera = new CameraController();
    const view = camera.update(1, engine.battle, engine.store, 1366, 768, createDefaultUi());
    expect(view.x).toBeGreaterThan(0);
    expect(view.y).toBeGreaterThan(0);
    expect(view.zoom).toBeGreaterThanOrEqual(0.52);
    expect(view.zoom).toBeLessThanOrEqual(1.85);
    expect(view.scale).toBeGreaterThan(0);
  });

  it("supports bounded manual zoom, pan and reset", () => {
    const camera = new CameraController();
    const ui = createDefaultUi();
    const initial = camera.update(1, null, null, 1200, 800, ui);
    camera.zoomBy(-500);
    camera.panBy(80, -40, initial);
    const moved = camera.update(1, null, null, 1200, 800, ui);
    expect(moved.zoom).toBeGreaterThan(initial.zoom);
    expect(moved.x).not.toBe(initial.x);
    camera.reset();
    const reset = camera.snapshot();
    expect(reset.x).toBeGreaterThan(0);
    expect(reset.y).toBeGreaterThan(0);
  });

  it("calculates living bounds without dropping soldiers", () => {
    const campaign = createDefaultCampaign();
    const engine = new BattleEngine(campaign, createPerformanceStage(40), "standard");
    const bounds = calculateLivingBounds(engine.store, engine.battle);
    expect(bounds.maxX).toBeGreaterThan(bounds.minX);
    expect(bounds.maxY).toBeGreaterThan(bounds.minY);
    expect(engine.store.getAliveCount()).toBe(64);
  });
});
