import { describe, expect, it } from "vitest";
import { createDefaultCampaign } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import { createBattlePresentation, updateBattlePresentation } from "../src/battle/battle-presentation";
import { createPerformanceStage } from "../src/debug/performance-lab";

describe("Task 02 battle presentation", () => {
  it("keeps presentation phases separate from the application phase machine", () => {
    const state = createBattlePresentation();
    expect(state.phase).toBe("DEPLOYMENT");
    expect(state.bannerText).toBe("軍團列陣");
  });

  it("moves from deployment to advance and clash from battle evidence", () => {
    const campaign = createDefaultCampaign();
    const engine = new BattleEngine(campaign, createPerformanceStage(24), "standard");
    engine.battle.elapsedTime = 2;
    engine.battle.presentation!.phaseElapsed = 2;
    updateBattlePresentation(engine.battle, 0.1);
    expect(engine.battle.presentation?.phase).toBe("ADVANCE");
    for (const group of engine.battle.playerGroups) group.engaged = true;
    engine.battle.presentation!.phaseElapsed = 2;
    updateBattlePresentation(engine.battle, 0.1);
    expect(["CLASH", "PRESSURE"]).toContain(engine.battle.presentation?.phase);
  });

  it("marks a badly depleted side as routing", () => {
    const campaign = createDefaultCampaign();
    campaign.armyRoster = { swordsman: 100, phalanx: 0, archer: 0 };
    const engine = new BattleEngine(campaign, createPerformanceStage(100), "standard");
    engine.battle.elapsedTime = 8;
    engine.battle.playerGroups[0].aliveCount = 30;
    engine.battle.battleStatistics.alivePlayerSoldiers = 30;
    engine.battle.presentation!.phaseElapsed = 2;
    updateBattlePresentation(engine.battle, 0.1);
    expect(engine.battle.presentation?.phase).toBe("ROUT");
    expect(engine.battle.presentation?.routingSide).toBe("player");
    expect(engine.battle.playerGroups.every(group => group.routing)).toBe(true);
  });

  it("routes an extremely depleted side even when both armies have taken heavy losses", () => {
    const campaign = createDefaultCampaign();
    campaign.armyRoster = { swordsman: 100, phalanx: 0, archer: 0 };
    const engine = new BattleEngine(campaign, createPerformanceStage(100), "standard");
    engine.battle.elapsedTime = 8;
    engine.battle.playerGroups[0].aliveCount = 14;
    engine.battle.enemyGroups[0].aliveCount = 34;
    engine.battle.presentation!.phaseElapsed = 2;

    updateBattlePresentation(engine.battle, 0.1);

    expect(engine.battle.presentation?.routingSide).toBe("player");
    expect(engine.battle.playerGroups[0].routing).toBe(true);
  });
});
