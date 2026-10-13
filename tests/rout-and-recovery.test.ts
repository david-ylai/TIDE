import { describe, expect, it } from "vitest";
import { createDefaultCampaign } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import { updateBattlePresentation } from "../src/battle/battle-presentation";
import { balance } from "../src/data/balance";
import { createPerformanceStage } from "../src/debug/performance-lab";

describe("Rout resolution and recovery economy", () => {
  it("keeps routed formations in place instead of retreating across the map", () => {
    const campaign = createDefaultCampaign();
    const engine = new BattleEngine(campaign, createPerformanceStage(24), "standard");
    const player = engine.battle.playerGroups[0];
    const enemy = engine.battle.enemyGroups[0];
    player.routing = true;
    enemy.routing = true;
    const before = {
      playerX: player.centerX,
      playerY: player.centerY,
      enemyX: enemy.centerX,
      enemyY: enemy.centerY
    };

    engine.step(0.1);

    expect(player.centerX).toBe(before.playerX);
    expect(player.centerY).toBe(before.playerY);
    expect(enemy.centerX).toBe(before.enemyX);
    expect(enemy.centerY).toBe(before.enemyY);
  });

  it("settles a morale collapse quickly and grants low-gold defeat supply", () => {
    const campaign = createDefaultCampaign();
    campaign.gold = 0;
    campaign.armyRoster = { swordsman: 100, phalanx: 0, archer: 0 };
    const engine = new BattleEngine(campaign, createPerformanceStage(100), "standard");
    engine.battle.elapsedTime = 8;
    engine.battle.playerGroups[0].aliveCount = 30;
    engine.battle.battleStatistics.alivePlayerSoldiers = 30;
    engine.battle.presentation!.phaseElapsed = 2;
    updateBattlePresentation(engine.battle, 0.1);
    expect(engine.battle.presentation?.routingSide).toBe("player");

    engine.step(balance.routResolutionSeconds + 0.05);

    expect(engine.battle.result?.victor).toBe("enemy");
    expect(engine.battle.result?.statistics.goldEarned).toBe(balance.defeatSupplyMinimumGold);
    expect(engine.battle.elapsedTime).toBeLessThan(10);
  });
});
