import type { TroopTypeId } from "../../src/app/game-types";
import { createDefaultCampaign } from "../../src/app/game-state";
import { BattleEngine } from "../../src/battle/battle-engine";
import { createPerformanceStage } from "../../src/debug/performance-lab";

export function createAnimationFixture(
  troopTypeId: TroopTypeId,
  attackerCount = 24,
  defenderCount = 24
): BattleEngine {
  const campaign = createDefaultCampaign(20260201);
  campaign.armyRoster = { swordsman: 0, phalanx: 0, archer: 0 };
  campaign.armyRoster[troopTypeId] = attackerCount;
  const stage = createPerformanceStage(1);
  stage.id = `animation-${troopTypeId}`;
  stage.enemyGroups = [{ troopTypeId, count: defenderCount, lane: "center" }];
  stage.startingPositions = { playerY: 900, enemyY: 700 };
  const engine = new BattleEngine(campaign, stage, "standard", { isPerformance: true, animationQuality: "high" });
  const attacker = engine.battle.playerGroups[0];
  const defender = engine.battle.enemyGroups[0];
  attacker.centerX = 600;
  attacker.centerY = 820;
  defender.centerX = 600;
  defender.centerY = 770;
  return engine;
}

